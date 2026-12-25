// ODsay 대중교통 길찾기. 무료 한도가 하루 30회라 결과를 브라우저에 저장해 재사용합니다.
// index.html보다 먼저 불러오며, 여기서는 요청과 변환만 합니다. 경로 조립은 index.html의 build()가 합니다.
window.OD = (() => {
  const API = 'https://api.odsay.com/v1/api/', KEY = 'odsayKey', CACHE = 'od-v1', COUNT = 'od-count', DAYS = 7;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const today = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const id = (a, b) => [...a, ...b].map(x => (+x).toFixed(4)).join(',');
  const key = () => window.APP_CONFIG?.odsayKey || read(KEY, '');
  const used = () => { const c = read(COUNT, {}); return c.d === today() ? c.n : 0; };

  async function call(path, q) {
    write(COUNT, { d: today(), n: used() + 1 });
    const k = key();
    let j;
    try {
      const r = await fetch(`${API}${path}?${new URLSearchParams(q)}&apiKey=${/%[0-9A-F]{2}/i.test(k) ? k : encodeURIComponent(k)}`);
      j = await r.json();
    } catch (e) { throw Error('ODsay에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'); }
    if (!j.error) return j.result;
    const e = Array.isArray(j.error) ? j.error[0] : j.error, code = String(e.code), text = e.message || e.msg || '';
    const err = Error(/ApiKeyAuthFailed/i.test(text) ? `ODsay가 키를 거절했습니다. 키를 다시 확인하고, ODsay 애플리케이션의 URI 플랫폼에 ${location.origin} 이 등록되어 있는지 봐 주세요.`
      : { '3': '출발지 근처에 정류장이 없습니다.', '4': '도착지 근처에 정류장이 없습니다.', '5': '출발지와 도착지 근처에 정류장이 없습니다.', '6': 'ODsay 서비스 지역이 아닙니다.', '-99': '대중교통 경로를 찾지 못했습니다.' }[code] || `ODsay 오류 ${code}: ${text}`);
    err.code = code; throw err;
  }

  const num = (...p) => p.map(Number), okP = p => p.every(Number.isFinite) && p[0] !== 0;
  function step(s) {
    if (s.trafficType === 3) return { k: 'w', min: +s.sectionTime || 0, m: +s.distance || 0 };
    const sub = s.trafficType === 1, lanes = s.lane || [], l = lanes[0] || {}, gtx = sub && (l.subwayCode === 91 || /GTX/i.test(l.name || ''));
    const names = lanes.map(x => String((sub ? x.name : x.busNo) || '').replace(/^수도권 /, '')).filter(Boolean).slice(0, 4);
    const c = gtx ? 'gtx' : sub ? (l.subwayCode === 3 ? 'l3' : l.subwayCode === 4 ? 'l4' : 'sub') : /^M/i.test(names[0] || '') || [4, 14].includes(l.type) ? 'mbus' : 'bus';
    const st = s.passStopList?.stations || [];
    return { k: 't', c, sub, names, min: +s.sectionTime || 1, iv: +s.intervalTime || 0, n: +s.stationCount || 0, way: s.way || '', door: s.door && s.door !== 'null' ? s.door : '',
      from: s.startName, fp: num(s.startY, s.startX), to: s.endName, tp: num(s.endY, s.endX), via: st.slice(1, -1).map(x => num(x.y, x.x)).filter(okP) };
  }
  function convert(res) {
    if (res.searchType) throw Error('기차나 고속버스를 타는 도시 간 경로는 아직 지원하지 않습니다.');
    const paths = (res.path || []).slice(0, 3).map(p => ({ pay: p.info.payment, map: p.info.mapObj, steps: p.subPath.map(step) })).filter(p => p.steps.some(s => s.k === 't'));
    if (!paths.length) throw Error('대중교통 경로를 찾지 못했습니다.');
    return paths;
  }
  const all = () => { const c = read(CACHE, {}), min = Date.now() - DAYS * 864e5; for (const k in c) if (c[k].at < min) delete c[k]; return c; };
  function save(k, v) { const c = all(); c[k] = v; const old = Object.keys(c).sort((a, b) => c[b].at - c[a].at).slice(8); old.forEach(x => delete c[x]); write(CACHE, c); }

  return {
    key, used, setKey: v => write(KEY, v),
    get: (a, b) => all()[id(a, b)] || null,
    async find(a, b) {
      let v;
      try { v = { at: Date.now(), paths: convert(await call('searchPubTransPathT', { SY: a[0], SX: a[1], EY: b[0], EX: b[1] })) }; }
      catch (e) { if (e.code !== '-98') throw e; v = { at: Date.now(), walk: true, paths: [] }; } // 700m 이내는 걷는 길만
      save(id(a, b), v); return v;
    },
    async shape(a, b, i) { // 실제 도로·선로 모양. 경로 하나에 한 번만 요청합니다.
      const v = this.get(a, b), p = v?.paths[i]; if (!p || p.shaped || !p.map) return false;
      const res = await call('loadLane', { mapObject: '0:0@' + p.map }), rides = p.steps.filter(s => s.k === 't');
      if (res.lane?.length === rides.length) rides.forEach((s, j) => {
        let g = res.lane[j].section.flatMap(x => x.graphPos).map(x => num(x.y, x.x)).filter(okP); if (g.length < 2) return;
        const d = q => Math.hypot(q[0] - s.fp[0], q[1] - s.fp[1]); if (d(g[0]) > d(g.at(-1))) g.reverse();
        const every = Math.ceil(g.length / 150); s.via = g.filter((_, n) => n % every === 0).map(q => q.map(x => +x.toFixed(5)));
      });
      p.shaped = true; save(id(a, b), v); return true;
    }
  };
})();
