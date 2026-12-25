// WhereUat 길찾기 중계 서버 (Cloudflare Workers)
// 카카오 대중교통 경로 조회는 REST API 키가 필요하고 브라우저에서 직접 부를 수 없어, 이 서버가 대신 요청합니다.
// 키는 코드에 적지 말고 Worker 설정의 비밀 변수 KAKAO_REST_KEY에 넣습니다.
const SITES = ['https://koredin417-rgb.github.io'];
const inKorea = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p[0] > 32.5 && p[0] < 39.5 && p[1] > 124 && p[1] < 132;

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '', ok = SITES.includes(origin);
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Origin' };
    if (ok) Object.assign(headers, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' });
    const reply = (code, body) => new Response(body === null ? null : JSON.stringify(body), { status: code, headers });

    if (request.method === 'GET') return reply(200, { service: 'WhereUat', key: !!env.KAKAO_REST_KEY }); // 설치 확인용. 키 값은 내보내지 않습니다.
    if (!ok) return reply(403, { error: 'origin' });
    if (request.method === 'OPTIONS') return reply(204, null);
    if (request.method !== 'POST') return reply(405, { error: 'method' });
    if (!env.KAKAO_REST_KEY) return reply(500, { error: 'nokey' });

    let q;
    try { q = await request.json(); } catch (e) { return reply(400, { error: 'input' }); }
    if (!q || !inKorea(q.from) || !inKorea(q.to)) return reply(400, { error: 'input' });

    const url = 'https://dapi.kakao.com/v2/routing/publictraffic?' + new URLSearchParams({ start_y: q.from[0], start_x: q.from[1], end_y: q.to[0], end_x: q.to[1] });
    try {
      const r = await fetch(url, { headers: { Authorization: 'KakaoAK ' + env.KAKAO_REST_KEY.trim() } });
      const j = await r.json();
      return r.ok ? reply(200, j) : reply(502, { error: 'kakao', code: j.code ?? r.status, message: j.message || j.msg || '' });
    } catch (e) { return reply(502, { error: 'network' }); }
  }
};
