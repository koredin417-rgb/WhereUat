// 차가 언제 오는지 알아내는 곳입니다. 정확한 순서대로 실시간 > 시간표 > 어림값을 씁니다.
// 시각은 모두 "오늘 0시(한국)부터 몇 분"입니다. 내일은 1440을 더한 값입니다.
window.TT = (() => {
  const hm = s => s.split(',').map(x => { const [h, m] = x.split(':').map(Number); return (h < 4 ? h + 24 : h) * 60 + m; });
  // GTX-A는 공개 시간표 데이터에 없어 역에 붙은 시간표를 옮겨 적었습니다 (서울역~운정중앙 2025-03-01, 수서~동탄 2026-09-01 개정).
  const GTX = [
    { at: { 운정중앙: 0, 킨텍스: 4.5, 대곡: 10, 연신내: 16, 서울역: 22 }, list: hm('05:30,05:40,05:50,06:00,06:06,06:12,06:18,06:25,06:31,06:37,06:43,06:50,06:56,07:02,07:08,07:15,07:21,07:27,07:33,07:40,07:46,07:52,07:58,08:05,08:11,08:17,08:23,08:30,08:36,08:42,08:48,08:55,09:03,09:11,09:19,09:27,09:35,09:43,09:51,10:00,10:10,10:20,10:30,10:40,10:50,11:00,11:10,11:20,11:30,11:40,11:50,12:00,12:10,12:20,12:30,12:40,12:50,13:00,13:10,13:20,13:30,13:40,13:48,13:56,14:04,14:12,14:20,14:28,14:36,14:44,14:52,15:00,15:08,15:16,15:24,15:32,15:40,15:48,15:56,16:04,16:12,16:20,16:27,16:34,16:40,16:46,16:52,16:59,17:05,17:11,17:17,17:24,17:30,17:36,17:42,17:49,17:55,18:01,18:07,18:14,18:20,18:26,18:32,18:39,18:45,18:51,18:57,19:04,19:10,19:16,19:22,19:29,19:37,19:45,19:53,20:01,20:09,20:17,20:25,20:33,20:41,20:49,20:57,21:05,21:13,21:21,21:30,21:40,21:50,22:00,22:10,22:20,22:30,22:45,23:00,23:15,23:30,23:45,00:00,00:18,00:38') },
    { at: { 수서: 0, 성남: 7, 구성: 14, 동탄: 21.5 }, list: hm('05:45,06:04,06:13,06:21,06:44,07:09,07:29,07:46,08:09,08:21,08:35,08:49,09:10,09:27,09:47,10:04,10:10,10:36,11:04,11:30,11:50,12:09,12:32,12:41,13:14,13:34,13:46,14:00,14:20,14:45,15:10,15:25,15:43,16:02,16:25,16:43,16:59,17:15,17:34,17:47,18:10,18:28,18:42,18:51,19:28,19:46,20:04,20:19,20:35,20:50,21:12,21:32,21:50,22:08,22:30,23:00,23:25,23:50,00:15,00:39') },
    { at: { 서울역: 0, 연신내: 6, 대곡: 12, 킨텍스: 17.5, 운정중앙: 22 }, list: hm('05:30,05:45,06:00,06:10,06:20,06:30,06:36,06:42,06:48,06:55,07:01,07:07,07:13,07:20,07:26,07:32,07:38,07:45,07:51,07:57,08:03,08:10,08:16,08:22,08:28,08:35,08:41,08:47,08:53,09:00,09:06,09:12,09:18,09:25,09:33,09:41,09:49,09:57,10:05,10:13,10:21,10:30,10:40,10:50,11:00,11:10,11:20,11:30,11:40,11:50,12:00,12:10,12:20,12:30,12:40,12:50,13:00,13:10,13:20,13:30,13:40,13:50,14:00,14:10,14:18,14:26,14:34,14:42,14:50,14:58,15:06,15:14,15:22,15:30,15:38,15:46,15:54,16:02,16:10,16:18,16:26,16:34,16:42,16:50,16:57,17:04,17:10,17:16,17:22,17:29,17:35,17:41,17:47,17:54,18:00,18:06,18:12,18:19,18:25,18:31,18:37,18:44,18:50,18:56,19:02,19:09,19:15,19:21,19:27,19:34,19:40,19:46,19:52,19:59,20:07,20:15,20:23,20:31,20:39,20:47,20:55,21:03,21:11,21:19,21:27,21:35,21:43,21:51,22:00,22:10,22:20,22:30,22:40,22:55,23:10,23:25,23:40,23:55,00:10,00:25,00:38') },
    { at: { 동탄: 0, 구성: 7, 성남: 14.5, 수서: 21.5 }, list: hm('05:30,05:49,06:09,06:26,06:43,07:02,07:22,07:36,07:55,08:14,08:28,08:44,09:00,09:18,09:30,09:50,10:14,10:30,10:50,11:12,11:36,12:05,12:32,12:55,13:12,13:22,13:47,14:09,14:24,14:43,15:10,15:28,15:38,15:58,16:10,16:33,16:49,17:07,17:26,17:44,18:06,18:19,18:43,19:00,19:15,19:29,19:46,20:00,20:35,20:47,21:00,21:17,21:31,21:44,22:15,22:37,23:12,23:39,00:06,00:27') }
  ];
  const day0 = () => { const d = Date.now() + 9 * 36e5; return d - d % 864e5 - 9 * 36e5; };
  const now = () => (Date.now() - day0()) / 6e4;
  const stn = s => { const n = String(s).replace(/\(.*\)/, '').replace(/역$/, ''); return n === '서울' ? '서울역' : n; };

  const run = (a, b) => GTX.find(x => a in x.at && x.at[b] > x.at[a]); // a에서 b로 가는 방향의 시간표
  function gtx(from, to) {
    const a = stn(from), g = run(a, stn(to));
    return g ? [-1440, 0, 1440].flatMap(d => g.list.map(t => ({ t: t + d + g.at[a], n: 'GTX-A' }))) : null;
  }

  // ---- 전국 버스·지하철 시간표: Transitous (국가교통DB 자료, 키 없음)
  const mem = new Map();
  const mins = s => (Date.parse(s) - day0()) / 6e4;
  async function board(where, t, radius, n, early, rail) { // where: 좌표 또는 정류장 ID, early: 그 시각 이전의 차, rail: 지하철만 (큰 역에서는 둘레의 버스만으로 n이 차서 열차가 몇 분 치밖에 안 옵니다)
    const q = new URLSearchParams({ ...(Array.isArray(where) ? { center: where.map(x => (+x).toFixed(6)).join() } : { stopId: where }), radius, n, time: new Date(day0() + Math.floor(t) * 6e4).toISOString(), ...(early && { direction: 'EARLIER' }), ...(rail && { mode: 'SUBWAY' }) });
    const r = await fetch('https://api.transitous.org/api/v5/stoptimes?' + q, { signal: AbortSignal.timeout?.(12000) }); // 답이 없으면 어림값으로 넘어갑니다
    if (!r.ok) throw Error('시간표 ' + r.status);
    return (await r.json()).stopTimes || [];
  }
  async function fetchLeg(s, t, early) {
    const hit = x => s.names.some(n => s.sub ? x.routeShortName === n || x.routeShortName.endsWith(n) : x.routeShortName === n), at = x => x.place.lat + ',' + x.place.lon;
    const both = rail => Promise.all([board(s.fp, t, s.sub ? 200 : 60, s.sub && !early ? 300 : 600, early, rail), board(s.tp, t + s.min * (early ? 1.8 : .4), s.sub ? 200 : 90, 600, early, rail)]);
    let [A, B] = await both(s.sub); if (s.sub && !A.some(hit)) [A, B] = await both(); // 지하철로 적혀 있지 않은 노선(경전철 등)은 예전처럼 모두에서 찾습니다
    const arr = new Map(B.filter(hit).map(x => [x.tripId, mins(x.place.scheduledArrival || x.place.arrival)]));
    let own = A.filter(x => hit(x) && x.place.scheduledDeparture), no; // no: 이 역에 서지만 내릴 역까지는 가지 않는 행선지 (지하철)
    // 내리는 곳에 같은 차가 알맞은 시각에 서는지로 방향을 가립니다. true 맞음, false 반대쪽, null 모름
    const way = x => { const a = arr.get(x.tripId), d = a - mins(x.place.scheduledDeparture); return a == null ? null : d > s.min * .5 && d < s.min * 1.8 + 4; };
    if (s.sub) {
      const heads = new Map(); for (const x of own) { const w = way(x), h = heads.get(x.headsign) || [0, 0]; if (w != null) h[w ? 0 : 1]++; heads.set(x.headsign, h); }
      no = [...heads].filter(([, [yes]]) => !yes).map(([h]) => stn(h));
      own = own.filter(x => way(x) ?? (heads.get(x.headsign)[0] > 0 && !heads.get(x.headsign)[1]));
    } else if (own.length) {
      // 버스는 정류장이 곧 방향입니다. 하차 정류장이 자료에 없는 새 정류장이면 가장 가까운 정류장을 고릅니다.
      const far = x => (x.place.lat - s.fp[0]) ** 2 + ((x.place.lon - s.fp[1]) * .8) ** 2, sure = own.filter(way), pick = (sure.length ? sure : own).reduce((a, b) => far(b) < far(a) ? b : a);
      if (own.filter(x => at(x) === at(pick)).length < 6) own = own.concat((await board(pick.place.stopId, t, 1, 600, early).catch(() => [])).filter(x => hit(x) && x.place.scheduledDeparture)); // 붐비는 정류장은 다른 노선에 밀려 몇 편만 옵니다
      own = own.filter(x => at(x) === at(pick) && way(x) !== false);
    }
    let back = 0;
    if (!s.sub && !own.length) { // 타는 정류장이 자료에 없으면 내리는 정류장 시각에서 거꾸로 셉니다
      const far = x => (x.place.lat - s.tp[0]) ** 2 + ((x.place.lon - s.tp[1]) * .8) ** 2, C = B.filter(x => hit(x) && x.place.scheduledDeparture);
      if (C.length) { const pick = C.reduce((a, b) => far(b) < far(a) ? b : a); own = C.filter(x => at(x) === at(pick)); back = s.min; }
    }
    const seen = new Set(), list = own.map(x => ({ e: back ? 1 : 0, t: mins(x.place.scheduledDeparture) - back, n: s.sub ? s.names[0] : x.routeShortName, h: x.headsign, id: x.tripId, r: s.sub && way(x) ? arr.get(x.tripId) - mins(x.place.scheduledDeparture) : null })).sort((a, b) => a.t - b.t).filter(r => { const k = r.n + Math.round(r.t); return !seen.has(k) && seen.add(k); });
    const ids = back ? [] : [...new Set(own.map(x => String(x.place.stopId).match(/_(\d{9})$/)?.[1]).filter(Boolean))].slice(0, 3); // 경기버스 실시간 조회에 쓰는 정류장 번호
    if (early) { const ok = list.filter(x => x.t <= t + .25), low = Math.min(...A.map(x => mins(x.place.scheduledDeparture || x.place.departure)).filter(Number.isFinite)); return { list: ok, ids, low }; }
    return list.length ? { list, ids, from: t, no } : null;
  }
  // ---- 차가 타는 정류장까지 오는 길: [위도, 경도, 타는 시각보다 몇 분 전]을 먼저 지나는 순서대로 돌려줍니다
  const AT = { 운정중앙: [37.71615, 126.72829], 킨텍스: [37.67, 126.748], 대곡: [37.6316, 126.811], 연신내: [37.619, 126.921], 서울역: [37.55542, 126.97259], 수서: [37.4856, 127.1044], 성남: [37.3947, 127.1207], 구성: [37.2989, 127.1057], 동탄: [37.2001, 127.0957] };
  const far = (a, b) => Math.hypot((a[1] - b[1]) * 88.3, (a[0] - b[0]) * 110.95);
  function shape(g) { // 지도에 그리는 선을 압축한 글자를 좌표로 풉니다
    const out = [], k = 10 ** (g?.precision ?? 6), s = g?.points || ''; let i = 0, p = [0, 0];
    while (i < s.length) { p = p.map(v => { let b, n = 0, m = 1; do { b = s.charCodeAt(i++) - 63; n += (b & 31) * m; m *= 32; } while (b >= 32); return v + (n % 2 ? -(n + 1) / 2 : n / 2); }); out.push([p[0] / k, p[1] / k]); }
    return out;
  }
  const halts = new Map(); // 차마다, 타는 정류장보다 먼저 서는 정류장 [{ n, p, lead: 몇 분 먼저 }]. 타는 곳에 가까운 정류장부터
  async function fetchWay(x, stop) {
    const r = await fetch('https://api.transitous.org/api/v5/trip?' + new URLSearchParams({ tripId: x.id }), { signal: AbortSignal.timeout?.(12000) }); if (!r.ok) throw Error('노선 ' + r.status);
    const L = (await r.json()).legs[0], line = shape(L.legGeometry), out = []; let at = 0;
    const all = [L.from, ...L.intermediateStops, L.to], T = all.map(z => mins(z.scheduledDeparture || z.scheduledArrival) - x.t), pt = z => [z.lat, z.lon];
    let me = T.findIndex(s => s > -.01); if (me < 0) me = all.length - 1; // 타는 정류장. 같은 분에 서는 정류장이 이어지면 타는 곳에 가까운 쪽입니다
    for (let j = me + 1; j < all.length && T[j] < .01; j++) if (far(pt(all[j]), stop) < far(pt(all[me]), stop)) me = j;
    halts.set(x.id, all.slice(0, me).map((z, j) => ({ n: z.name, p: pt(z), lead: Math.max(0, -T[j]) })).reverse());
    for (let j = 0; j <= me; j++) {
      const z = all[j], s = j === me ? 0 : Math.min(-.02, T[j]), p = j === me ? stop : pt(z), a = out.at(-1); let best = at, bd = 1e9, run = 0;
      if (a) { // 앞 정류장부터 이 정류장까지의 길을 따라가며 시간을 거리에 나눕니다
        for (let i = at; i < line.length && run < far(a, p) * 3 + .5; i++) { if (i > at) run += far(line[i - 1], line[i]); const d = far(line[i], p); if (d < bd) { bd = d; best = i; } }
        const seg = [a, ...(bd < .3 ? line.slice(at + 1, best) : []), p], ls = seg.slice(1).map((q, i) => far(seg[i], q)), tot = ls.reduce((m, n) => m + n, 0) || 1, end = Math.min(0, s); let acc = 0;
        for (let i = 1; i < seg.length; i++) { acc += ls[i - 1]; out.push([seg[i][0], seg[i][1], a[2] + (end - a[2]) * acc / tot]); }
        if (bd < .3) at = best;
      } else out.push([p[0], p[1], Math.min(0, s)]);
    }
    return out;
  }
  function way(x, stop, from, to) { // GTX-A는 역 위치와 역 사이 시간으로, 나머지는 시간표 자료의 실제 노선으로
    if (from) { const a = stn(from), b = stn(to), g = run(a, b); return Promise.resolve(g ? Object.keys(g.at).filter(n => g.at[n] <= g.at[a]).map(n => [...(n === a ? stop : AT[n]), g.at[n] - g.at[a]]) : null); }
    const k = 'way' + x.id; if (!mem.has(k)) mem.set(k, fetchWay(x, stop).catch(e => { console.warn(e); setTimeout(() => mem.delete(k), 6e4); return null; }));
    return mem.get(k);
  }
  // 이 차가 타는 정류장에 오기 전에 서는 정류장들. path는 그 정류장에서 타는 정류장까지 가는 길입니다. 못 받으면 null
  const earlier = (x, stop) => way(x, stop).then(w => w && (halts.get(x.id) || []).map(h => ({ ...h, path: w.filter(q => q[2] > -h.lead + .01 && q[2] < -.01).map(q => [q[0], q[1]]) })));
  function before(s, t) { // t까지 떠나는 차. 도착 시각 기준과 막차를 거꾸로 계산할 때 씁니다
    const t1 = Math.ceil(t), k = ['~', Math.floor(day0() / 864e5), t1, s.names.join(), ...s.fp, ...s.tp].join('|');
    const seek = async () => { let at = t1; for (let i = 0; i < 5; i++) { const v = await fetchLeg(s, at, true); if (v.list.length) return v; at = v.low < at - 1 ? v.low : at - 120; if (at < t1 - 1080) break; } return null; };
    if (!mem.has(k)) mem.set(k, seek().catch(e => { console.warn(e); setTimeout(() => mem.delete(k), 6e4); return null; }));
    return mem.get(k);
  }
  function plan(s, t) { // 같은 구간은 30분 단위로 한 번만 받습니다.
    const t1 = Math.floor((t - 15) / 30) * 30, k = [Math.floor(day0() / 864e5), t1, s.names.join(), ...s.fp, ...s.tp].join('|');
    if (!mem.has(k)) mem.set(k, fetchLeg(s, t1).catch(e => { console.warn(e); setTimeout(() => mem.delete(k), 6e4); return null; }));
    return mem.get(k);
  }

  // ---- 실시간 도착: 중계 서버에 공공데이터 키가 있을 때만
  let can = null;
  const api = () => window.APP_CONFIG?.routeApi;
  const post = async body => { // 중계 서버가 답하지 않아도 다음 갱신이 막히지 않게 10초만 기다립니다
    const r = await fetch(api(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout?.(10000) });
    if (!r.ok) throw Error('실시간 ' + r.status); return (await r.json()).list || [];
  };
  async function ready() {
    if (!can && api()) can = fetch(api(), { signal: AbortSignal.timeout?.(10000) }).then(r => r.json()).then(j => j.live || {}).catch(() => { setTimeout(() => { can = null; }, 6e4); return {}; }); // 못 받으면 1분 뒤에 다시 묻습니다. 그릴 때마다 묻지 않습니다
    return (await can) || {};
  }
  async function live(s) {
    const c = await ready();
    if (s.sub ? !c.subway : !c.bus) return null;
    try {
      const list = await post(s.sub ? { live: 'subway', line: s.names[0], station: stn(s.from), next: stn(s.stops[1] || s.to) } : { live: 'bus', ids: s.ids || [], at: s.fp, names: s.names }), n = now();
      return list.length ? { at: n, list: list.map(x => ({ t: n + x.sec / 60, n: x.name || s.names[0], left: x.left, h: x.head })).sort((a, b) => a.t - b.t) } : null;
    } catch (e) { console.warn(e); return null; }
  }
  // GTX-A 열차의 지금 위치 (역 단위)
  async function trains() { // 못 받으면 null
    try { const n = now(); return (await post({ live: 'gtx' })).map(x => ({ at: stn(x.at), to: stn(x.to), left: x.st === '2', t: n - x.age / 60 })); }
    catch (e) { console.warn(e); return null; }
  }
  function gtxLive(from, to, list) { // 이 역으로 오고 있는 열차의 도착 시각: 마지막으로 지난 역 + 역 사이 운행 시간
    const a = stn(from), b = stn(to), g = run(a, b); if (!g) return null;
    const out = list.filter(x => g.at[x.to] >= g.at[b] && (g.at[x.at] < g.at[a] || x.at === a && !x.left)).map(x => ({ t: Math.max(now(), x.t + g.at[a] - g.at[x.at]), n: 'GTX-A' })).sort((p, q) => p.t - q.t);
    return out.length ? { at: now(), list: out } : null;
  }
  return { stn, gtx, plan, before, way, earlier, live, ready, trains, gtxLive, now, day0 };
})();
