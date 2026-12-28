// WhereUat 길찾기 중계 서버 (Cloudflare Workers)
// 카카오 대중교통 경로 조회는 REST API 키가 필요하고 브라우저에서 직접 부를 수 없어, 이 서버가 대신 요청합니다.
// 키는 코드에 적지 말고 Worker 설정의 비밀 변수에 넣습니다.
//   KAKAO_REST_KEY  길찾기 (필수)
//   SEOUL_KEY       서울 열린데이터광장 실시간 지하철 인증키: 지하철 도착, GTX-A 열차 위치 (선택)
//   DATA_GO_KR_KEY  공공데이터포털 인증키: 경기도 버스 도착정보 (선택)
const SITES = ['https://koredin417-rgb.github.io'];
const inKorea = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p[0] > 32.5 && p[0] < 39.5 && p[1] > 124 && p[1] < 132;

const get = (url, sec, o) => fetch(url, { signal: AbortSignal.timeout(sec * 1000), ...o }); // 답이 없는 곳을 끝없이 기다리지 않습니다. 화면은 실시간 10초, 길찾기 20초까지 기다립니다

// 하루 1,000번 한도를 아끼려고 같은 요청은 잠깐 기억해 둡니다.
const memo = new Map();
async function once(key, sec, fn) {
  const m = memo.get(key), n = Date.now(); if (m && m.until > n) return m.v;
  if (memo.size > 300) memo.clear();
  const v = fn(); memo.set(key, { until: n + sec * 1000, v }); v.catch(() => memo.delete(key)); return v;
}
const seoul = (env, path) => once(path, 25, async () => (await get(`http://swopenapi.seoul.go.kr/api/subway/${encodeURIComponent(env.SEOUL_KEY.trim())}/json/${path}`, 8)).json());
const age = s => Math.max(0, (Date.now() - Date.parse(String(s).replace(' ', 'T') + '+09:00')) / 1000) || 0; // 자료가 만들어진 뒤 흐른 시간(초)
// 남은 시간(초). 서울교통공사가 아닌 노선은 barvlDt가 0이라 "몇 번째 전역"과 도착 상태로 셉니다(역 사이 평균 2분 10초).
function left(x) {
  if (+x.barvlDt > 0) return +x.barvlDt;
  const n = /\[(\d+)\]번째 전역/.exec(x.arvlMsg2), c = { 0: 25, 1: 5, 3: 100, 4: 150, 5: 125 }[x.arvlCd];
  return n ? n[1] * 130 : c ?? NaN;
}
const LINES = { '1호선': 1001, '2호선': 1002, '3호선': 1003, '4호선': 1004, '5호선': 1005, '6호선': 1006, '7호선': 1007, '8호선': 1008, '9호선': 1009, '경의중앙선': 1063, '공항철도': 1065, '경춘선': 1067, '수인분당선': 1075, '신분당선': 1077, '경강선': 1081, '우이신설선': 1092, '서해선': 1093, 'GTX-A': 1032 };
const text = (s, n = 30) => typeof s === 'string' && s.length > 0 && s.length <= n && !/[/?#%\\]/.test(s);

async function live(q, env) {
  if (q.live === 'gtx' && env.SEOUL_KEY) {
    const j = await seoul(env, 'realtimePosition/0/40/GTX-A');
    return (j.realtimePositionList || []).map(x => ({ at: x.statnNm, to: x.statnTnm, st: x.trainSttus, age: Math.round(age(x.recptnDt)) })).filter(x => x.age < 900);
  }
  if (q.live === 'subway' && env.SEOUL_KEY && text(q.station) && text(q.next) && LINES[q.line]) {
    const st = q.station === '서울역' ? '서울' : q.station, j = await seoul(env, 'realtimeStationArrival/0/30/' + encodeURIComponent(st));
    return (j.realtimeArrivalList || []).filter(x => +x.subwayId === LINES[q.line] && String(x.trainLineNm).split(' - ')[1]?.replace(/\(.*?\)/g, '').replace(/방면.*/, '').trim() === q.next.replace(/\(.*?\)/g, ''))
      .map(x => ({ sec: left(x) - age(x.recptnDt), name: q.line, head: x.bstatnNm })).filter(x => x.sec > -20);
  }
  if (q.live === 'bus' && env.DATA_GO_KR_KEY && Array.isArray(q.ids) && q.ids.length <= 3 && q.ids.every(x => /^\d{9}$/.test(x)) && Array.isArray(q.names) && q.names.length <= 6) {
    const k = env.DATA_GO_KR_KEY.trim(), key = /%[0-9a-f]{2}/i.test(k) ? k : encodeURIComponent(k);
    for (const id of q.ids) {
      try {
      const j = await once('bus' + id, 25, async () => ({ got: Date.now(), ...(await (await get(`https://apis.data.go.kr/6410000/busarrivalservice/v2/getBusArrivalListv2?serviceKey=${key}&stationId=${id}&format=json`, 4)).json()) }));
      const rows = [].concat(j.response?.msgBody?.busArrivalList || []).filter(x => q.names.includes(String(x.routeName)));
      const out = rows.flatMap(x => [1, 2].map(n => ({ sec: (+x['predictTimeSec' + n] || +x['predictTime' + n] * 60) - (Date.now() - j.got) / 1000, name: String(x.routeName), left: +x['locationNo' + n] || null }))).filter(x => x.sec > 0);
      if (out.length) return out;
      } catch (e) { console.warn(e); } // 경기도 조회가 안 되면 서울시 자료로 넘어갑니다
    }
    // 서울 정류장은 서울시 버스정보에서 찾습니다. M버스처럼 경기도 노선도 서울 정류장에 서면 나올 수 있습니다.
    if (inKorea(q.at)) {
      const ws = (path) => once(path, 25, async () => { const v = await (await get(`http://ws.bus.go.kr/api/rest/stationinfo/${path}&resultType=json&serviceKey=${key}`, 4)).json(); return { got: Date.now(), rows: [].concat(v.msgBody?.itemList || []) }; });
      const near = (await ws(`getStationByPos?tmX=${q.at[1]}&tmY=${q.at[0]}&radius=60`)).rows.filter(x => /^\d{5}$/.test(x.arsId) && x.arsId !== '00000').sort((a, b) => a.dist - b.dist).slice(0, 2);
      for (const s of near) {
        const v = await ws('getStationByUid?arsId=' + s.arsId), out = v.rows.filter(x => q.names.includes(String(x.rtNm))).flatMap(x => [1, 2].map(n => ({ sec: +x['traTime' + n] - (Date.now() - v.got) / 1000, name: String(x.rtNm) }))).filter(x => x.sec > 0);
        if (out.length) return out;
      }
    }
  }
  return [];
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '', ok = SITES.includes(origin);
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Origin' };
    if (ok) Object.assign(headers, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' });
    const reply = (code, body) => new Response(body === null ? null : JSON.stringify(body), { status: code, headers });

    if (request.method === 'GET') return reply(200, { service: 'WhereUat', key: !!env.KAKAO_REST_KEY, live: { subway: !!env.SEOUL_KEY, bus: !!env.DATA_GO_KR_KEY } }); // 설치 확인용. 키 값은 내보내지 않습니다.
    if (!ok) return reply(403, { error: 'origin' });
    if (request.method === 'OPTIONS') return reply(204, null);
    if (request.method !== 'POST') return reply(405, { error: 'method' });

    let q;
    try { q = await request.json(); } catch (e) { return reply(400, { error: 'input' }); }
    if (q?.live) { try { return reply(200, { list: await live(q, env) }); } catch (e) { return reply(502, { error: 'live' }); } }
    if (!env.KAKAO_REST_KEY) return reply(500, { error: 'nokey' });
    if (!q || !inKorea(q.from) || !inKorea(q.to)) return reply(400, { error: 'input' });

    const url = 'https://dapi.kakao.com/v2/routing/publictraffic?' + new URLSearchParams({ start_y: q.from[0], start_x: q.from[1], end_y: q.to[0], end_x: q.to[1] });
    try {
      const r = await get(url, 15, { headers: { Authorization: 'KakaoAK ' + env.KAKAO_REST_KEY.trim() } });
      const j = await r.json();
      return r.ok ? reply(200, j) : reply(502, { error: 'kakao', code: j.code ?? r.status, message: j.message || j.msg || '' });
    } catch (e) { return reply(502, { error: 'network' }); }
  }
};
