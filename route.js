// 카카오 대중교통 길찾기. 중계 서버(worker/route-proxy.js)를 거쳐 요청하고 결과를 브라우저에 저장합니다.
// 여기서는 요청과 변환만 합니다. 경로 조립은 app.js의 build()가 합니다.
window.ROUTES = (() => {
  const CACHE = 'route-v2', DAYS = 7;
  let held = {}; // 저장이 막힌 브라우저에서도 이번에 받은 답은 보여 줍니다
  const read = () => { try { return JSON.parse(localStorage.getItem(CACHE)) || {}; } catch (e) { return {}; } };
  const id = (a, b) => [...a, ...b].map(x => (+x).toFixed(4)).join(',');
  const dist = (a, b) => Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 88.5);

  async function ask(from, to) {
    let r, j;
    try { r = await fetch(window.APP_CONFIG.routeApi, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: from.map(Number), to: to.map(Number) }), signal: AbortSignal.timeout?.(20000) }); j = await r.json(); }
    catch (e) { throw Error('길찾기 서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'); }
    if (r.ok) return j;
    if (j.error === 'nokey') throw Error('길찾기 서버에 카카오 REST API 키가 아직 없습니다.');
    if (j.error === 'kakao') throw Error(j.code === -10 ? '오늘 카카오 길찾기 무료 한도를 다 썼습니다. 내일 다시 시도해 주세요.' : `카카오가 요청을 거절했습니다 (${j.code}). ${j.message}`);
    throw Error('길찾기 서버가 요청을 처리하지 못했습니다.');
  }

  function step(s) {
    const p = s.properties, min = Math.max(1, Math.round((p.time || 0) / 60));
    if (p.type === 'WALKING') return { k: 'w', min, m: Math.round(p.distance || 0) };
    const sub = p.type === 'SUBWAY', stops = (p.stops || []).map(x => x.name).filter(Boolean);
    const names = [...new Set((p.vehicles || []).map(v => String(v.name || '').replace(/^수도권 ?/, '')).filter(Boolean))].slice(0, 5);
    if (!names.length) names.push(sub ? '지하철' : '버스');
    const g = (s.path?.points || []).map(q => [+q[1], +q[0]]).filter(q => q.every(Number.isFinite));
    if (g.length < 2) return null;
    const every = Math.ceil(g.length / 150), n0 = names[0];
    const c = /GTX/i.test(n0) ? 'gtx' : sub ? (n0 === '3호선' ? 'l3' : n0 === '4호선' ? 'l4' : 'sub') : /^M\d/i.test(n0) || /광역|직행|급행/.test(p.vehicles?.[0]?.type || '') ? 'mbus' : 'bus';
    return { k: 't', c, sub, type: p.vehicles?.[0]?.type || '', names, min, n: Math.max(1, stops.length - 1), stops, from: stops[0] || '타는 곳', to: stops.at(-1) || '내리는 곳', fp: g[0], tp: g.at(-1), via: g.slice(1, -1).filter((_, i) => i % every === 0).map(q => q.map(x => +x.toFixed(5))) };
  }
  function convert(j) {
    const seen = new Set();
    return (j.routes || []).slice().sort((a, b) => a.properties.totalTime - b.properties.totalTime).flatMap(r => {
      const steps = r.steps.map(step), rides = steps.filter(s => s && s.k === 't');
      const sig = rides.map(s => s.names[0] + s.from).join('>');
      if (!rides.length || steps.includes(null) || seen.has(sig)) return [];
      seen.add(sig); return [{ pay: r.properties.fare?.value ?? r.properties.fare?.min, m: r.properties.totalDistance, steps }];
    }).slice(0, 4);
  }

  return {
    ready: () => !!window.APP_CONFIG?.routeApi,
    get(a, b) { const k = id(a, b), v = read()[k] || held[k]; return v && v.at > Date.now() - DAYS * 864e5 ? v : null; },
    async find(a, b) {
      const j = await ask(a, b), paths = j.status === 'OK' ? convert(j) : [], v = { at: Date.now(), paths };
      if (!paths.length) {
        if (dist(a, b) > 1.5) throw Error({ STARTNODES_NULL: '출발지 근처에 정류장이 없습니다.', ENDNODES_NULL: '도착지 근처에 정류장이 없습니다.' }[j.status] || '대중교통 경로를 찾지 못했습니다.');
        v.walk = true;
      }
      const url = j.properties?.landingURL; if (/^https:\/\/map\.kakao\.com\//.test(url || '')) v.url = url;
      const c = read(), k = id(a, b); c[k] = v; held = { [k]: v }; Object.keys(c).sort((x, y) => c[y].at - c[x].at).slice(6).forEach(x => delete c[x]);
      try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch (e) { console.warn(e); }
    }
  };
})();
