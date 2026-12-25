// 경로 계산과 화면. 지도 그리기는 map.js, 시각 자료는 timetable.js, 길찾기 요청은 route.js에 있습니다.
const $ = i => document.getElementById(i);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const HOME = { n: '산내로 90', a: '산내마을12단지 디에트르 더클래스', p: [37.72852, 126.74064] };
const DEST = { n: '코너원스마트타워', a: '화성시 동탄영천로 131', p: [37.21405, 127.10193] };
const fmt = t => { const m = Math.round(t), h = ((Math.floor(m / 60) % 24) + 24) % 24; return String(h).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0'); };
const dur = m => { m = Math.max(0, Math.round(m)); return m < 60 ? m + '분' : Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : ''); };
const km = (a, b) => Math.hypot((a[1] - b[1]) * 88.3, (a[0] - b[0]) * 110.95);
const kst = () => ({ t: TT.now() });

// ---------- 노선 색 (실제 노선도와 버스 도색을 따름)
const LINE = { '1호선': '#0052a4', '2호선': '#00a84d', '3호선': '#ef7c1c', '4호선': '#00a5de', '5호선': '#996cac', '6호선': '#cd7c2f', '7호선': '#747f00', '8호선': '#e6186c', '9호선': '#bdb092', '경의중앙선': '#77c4a3', '공항철도': '#0090d2', '신분당선': '#d4003b', '수인분당선': '#fabe00', '경춘선': '#178c72', '경강선': '#0054a6', '서해선': '#8fc31f', 'GTX-A': '#9a4f93' };
function paint(L) {
  const c = L.sub ? LINE[L.names[0]] || '#4a5f8a' : /간선/.test(L.type) ? '#0068b7' : /광역|직행|급행|좌석/.test(L.type) || /^M/.test(L.names[0]) ? '#d0021b' : /공항/.test(L.type) ? '#6b4f9e' : '#23843a';
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return { color: c, ink: r * .2126 + g * .7152 + b * .0722 > .22 ? '#0b0e12' : '#ffffff' }; // 흰 글자가 흐려지는 밝은 노선 색에는 어두운 글자
}
const cv = L => `--c:${L.color};--t:${L.ink}`;

// ---------- 출발지·도착지
const TK = 'trip-v2', RK = 'recent-v1';
const okP = x => x && typeof x.n === 'string' && Array.isArray(x.p) && x.p.length === 2 && x.p.every(Number.isFinite) ? { n: x.n, a: typeof x.a === 'string' ? x.a : '', p: x.p } : null;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let trip = (v => ({ start: okP(v.start) || HOME, end: okP(v.end) || DEST }))(load(TK, load('trip-v1', {})));
let START = trip.start, END = trip.end, R = {}, V = null, busy = false, err = '', today = TT.day0();

function build() {
  START = trip.start; END = trip.end; R = {}; V = ROUTES.get(START.p, END.p); today = TT.day0();
  if (!V) return;
  // 카카오는 첫 도보와 마지막 도보를 주지 않습니다. 직선거리의 1.25배를 분속 67m로 걷는다고 봅니다.
  const onFoot = (a, b) => { const m = Math.round(km(a, b) * 1250); return { k: 'walk', m, min: Math.max(1, Math.round(m / 67)), guess: true }; };
  if (V.walk) { R.O0 = { nodes: [START, END], legs: [onFoot(START.p, END.p)], pay: 0 }; return; }
  V.paths.forEach((p, x) => {
    const nodes = [START], legs = []; let w = null, prev = null;
    const walk = (to, s) => {
      const L = w && w.m ? { k: 'walk', m: w.m, min: Math.max(1, w.min) } : !prev || !s ? onFoot(nodes.at(-1).p, to) : { k: 'walk', m: 0, min: 2 };
      const deep = prev?.c === 'gtx' ? (/^서울/.test(prev.to) ? 10 : 8) : s?.c === 'gtx' ? (/^서울/.test(s.from) ? 10 : 8) : 0; // GTX 승강장은 지하 깊이 있어 오르내리는 시간을 더 둡니다
      if (L.min < deep) { L.min = deep; L.deep = true; } legs.push(L); w = null;
    };
    for (const s of p.steps) {
      if (s.k === 'w') { w = w ? { min: w.min + s.min, m: w.m + s.m } : s; continue; }
      walk(s.fp, s); prev = s;
      const st = n => s.sub && !/역(\(.*\))?$/.test(n) ? n + '역' : n;
      nodes.push({ n: st(s.from), p: s.fp });
      legs.push({ k: 'ride', c: s.c, sub: s.sub, type: s.type, names: s.names, ride: s.min, via: s.via, stops: s.stops, s, gtx: s.c === 'gtx' ? TT.gtx(s.from, s.to) : null, ...paint(s) });
      nodes.push({ n: st(s.to), p: s.tp });
    }
    walk(END.p, null); nodes.push(END); R['O' + x] = { nodes, legs, pay: p.pay };
  });
}

// ---------- 다음 차: 실시간 > 시간표 > 어림
const S = { route: null, open: false, mode: 'go', at: '', tom: false, man: { leg: 0, f: 0 } };
const live = () => S.mode === 'go' && !S.at;
function t0() { const n = TT.now(); if (!S.at) return n; const [h, m] = S.at.split(':').map(Number), t = h * 60 + m + (S.tom ? 1440 : 0); return t < n - 1 ? t + 1440 : t; }
function known(L, past) { // 이 구간에 대해 아는 출발 시각 전부
  const out = []; let lim = -1e9;
  if (live() && L.live && TT.now() - L.live.at < 3) { out.push(...L.live.list.map(x => ({ ...x, src: 'live' }))); lim = out.at(-1).t + 1.5; }
  for (const x of L.gtx || (S.mode === 'go' ? L.tt : L.bk)?.list || []) if (x.t > lim) out.push({ ...x, src: x.e ? 'near' : 'plan' });
  if (past && lim > 0) for (const x of L.gtx || L.tt?.list || []) if (x.t < out[0]?.t - 2) out.unshift({ ...x, src: 'plan' });
  return out;
}
let soon = 0;
const redraw = () => { clearTimeout(soon); soon = setTimeout(render, 60); };
function want(L, t) { // 시간표가 없거나 그 시각을 덮지 못하면 받아 옵니다. 받는 중이면 true
  if (L.gtx || S.mode !== 'go') return false; // 도착 기준과 막차는 back()이 받아 둔 시간표를 씁니다
  const ok = v => v && t >= v.from && v.list.filter(x => x.t >= t).length > 2; if (ok(L.tt)) return false;
  const b = Math.floor(t / 30), A = L.asked ||= new Map(), old = [...A.values()].find(ok); if (old) { L.tt = old; return false; } // 시각을 바꿨다가 되돌리면 받아 둔 시간표를 다시 씁니다
  if (!A.has(b)) {
    A.set(b, 'wait');
    TT.plan(L.s, t).then(v => { const good = v && v.list.some(x => x.t >= t - 1); A.set(b, good ? v : null); if (good) L.tt = v; redraw(); });
  }
  const v = A.get(b); if (v && v !== 'wait') L.tt = v; else if (L.tt && t < L.tt.from) L.tt = null; // 다른 시각대의 시간표로 계산하지 않습니다
  return v === 'wait';
}
function plan(rk, st, t) { // wait: 시간표를 받는 중인 첫 구간. 그 뒤 시각은 임시값이라 화면에 내지 않습니다
  let wait = Infinity; const r = R[rk], segs = [], times = Array(r.nodes.length).fill(null); if (st.f < .04) times[st.leg] = t;
  for (let i = st.leg; i < r.legs.length; i++) {
    const L = r.legs[i], f = i === st.leg ? st.f : 0, o = { i, start: t };
    if (L.k === 'walk') t += L.min * (1 - f);
    else if (f > 0) { o.riding = true; o.dep = t - f * L.ride; t += L.ride * (1 - f); }
    else {
      const w = want(L, t); o.up = known(L).filter(x => x.t >= t - .25).slice(0, 4); if (w && !o.up.length && wait > i) wait = i;
      if (o.up.length) { o.dep = Math.max(t, o.up[0].t); o.src = o.up[0].src; o.name = o.up[0].n; }
      else { // 자료가 없을 때만 어림합니다. 낮 05:30~24:00 운행으로 봅니다.
        const d = ((t % 1440) + 1440) % 1440, first = d < 330 && d > 30 ? 330 - d : 0; o.src = 'guess'; o.hw = L.c === 'gtx' ? 10 : L.sub ? 6 : 15; o.dep = t + (first || o.hw / 2); o.name = L.names[0];
      }
      t = o.dep + L.ride;
    }
    o.end = t; segs.push(o); times[i + 1] = t;
  }
  return { segs, times, arr: t, wait };
}

// ---------- 도착 시각 기준과 막차: 끝에서부터 거꾸로, 그때까지 닿는 가장 늦은 차를 고릅니다
function back(rk, by) {
  let t = by, wait = false; const legs = R[rk].legs;
  for (let i = legs.length - 1; i >= 0; i--) {
    const L = legs[i]; if (L.k === 'walk') { t -= L.min; continue; }
    const last = t - L.ride; L.bk = null;
    if (!L.gtx) { const A = L.early ||= new Map(), k = Math.ceil(last); if (!A.has(k)) { A.set(k, 'wait'); TT.before(L.s, last).then(v => { A.set(k, v); redraw(); }); } const v = A.get(k); if (v === 'wait') { wait = true; break; } L.bk = v; }
    const up = (L.gtx || L.bk?.list || []).filter(x => x.t <= last + .25);
    if (up.length) t = Math.min(last, up.at(-1).t);
    else { const hw = L.c === 'gtx' ? 10 : L.sub ? 6 : 15, d = (((last - hw / 2) % 1440) + 1440) % 1440; t = last - hw / 2 - (d > 30 && d < 330 ? d - 30 : 0); } // 자료가 없으면 05:30~24:30 운행으로 어림합니다
  }
  return { t, wait };
}
function goal() { // 도착 기준: 고른 시각. 막차: 새벽 4시까지 닿는 마지막 차
  const n = TT.now(), d = S.tom ? 1440 : 0;
  if (S.mode === 'arr') { const [h, m] = S.at.split(':').map(Number), t = h * 60 + m + d; return t < n - 1 ? t + 1440 : t; }
  if (!d && n < 240) { const a = Object.keys(R).map(k => back(k, 240)); if (a.some(x => x.wait || x.t >= n - 1)) return 240; } // 자정이 지났어도 아직 막차가 남아 있으면 그 차를 찾습니다
  return 1680 + d;
}

// ---------- 내 위치와 경로 맞추기
const XY = p => [p[1] * 88.3, p[0] * 110.95];
const poly = (r, i) => [r.nodes[i].p, ...(r.legs[i].via || []), r.nodes[i + 1].p];
function locate(rk, lat, lon) {
  const r = R[rk], q = XY([lat, lon]); let best = { d: 1e9 };
  r.legs.forEach((L, i) => {
    const P = poly(r, i).map(XY), ls = P.slice(1).map((p, j) => Math.hypot(p[0] - P[j][0], p[1] - P[j][1])), tot = ls.reduce((a, b) => a + b, 0); let acc = 0;
    for (let j = 1; j < P.length; j++) {
      const a = P[j - 1], b = P[j], l = ls[j - 1], u = l ? Math.max(0, Math.min(1, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (l * l))) : 0, d = Math.hypot(q[0] - a[0] - u * (b[0] - a[0]), q[1] - a[1] - u * (b[1] - a[1]));
      if (d < best.d - .02) best = { d, leg: i, f: tot ? (acc + u * l) / tot : 0 }; acc += l;
    }
  });
  if (km([lat, lon], r.nodes.at(-1).p) < .12) best = { d: 0, leg: r.legs.length, f: 0 };
  return best;
}
function posOf(rk, st) {
  const r = R[rk]; if (st.leg >= r.legs.length) return r.nodes.at(-1).p;
  const P = poly(r, st.leg), ls = P.slice(1).map((p, j) => km(P[j], p)); let need = st.f * ls.reduce((a, b) => a + b, 0);
  for (let j = 1; j < P.length; j++) { if (need <= ls[j - 1] || j === P.length - 1) { const u = ls[j - 1] ? Math.min(1, need / ls[j - 1]) : 0; return P[j - 1].map((v, k) => v + u * (P[j][k] - v)); } need -= ls[j - 1]; }
}
let gps = null, gpsMsg = '', gpsOff = false, mem = null; // mem: 지금 타고 있거나 기다리는 구간
function stateOf(rk) {
  const r = R[rk], n = r.legs.length;
  if (!live()) return { leg: 0, f: 0 };
  if (!gps) return { leg: Math.min(S.man.leg, n), f: 0, man: true };
  const age = (Date.now() - gps.at) / 6e4, m = mem?.rk === rk ? mem : null, L = m && r.legs[m.leg];
  // 지하에서 신호가 끊기면 마지막 위치에서 열차 속도로 이어 갑니다. 버스는 막힐 수 있어 마지막 위치에 둡니다.
  if (L?.sub && age > .75) {
    const f = m.riding ? m.f + age / L.ride : m.dep && TT.now() > m.dep ? (TT.now() - m.dep) / L.ride : 0;
    if (f > 0) return { leg: m.leg, f: Math.min(.98, Math.max(.01, f)), est: true, d: 0 };
  }
  const b = locate(rk, gps.lat, gps.lon);
  if (b.d > Math.max(.4, gps.acc / 1000 * 1.5)) return { leg: 0, f: 0, off: b.d };
  if (b.leg < n && r.legs[b.leg].k === 'ride') {
    const on = m?.riding && m.leg === b.leg, near = km([gps.lat, gps.lon], r.nodes[b.leg].p), fast = gps.v > 3;
    if (!on && !fast && (near < .15 || b.f < .04)) return { leg: b.leg, f: 0, d: b.d }; // 정류장에서 기다리는 중
    if (b.f > .985) return { leg: b.leg + 1, f: 0, d: b.d };
    return { leg: b.leg, f: Math.max(.01, b.f), d: b.d, riding: true };
  }
  return b;
}
function remember(rk, st, exp) {
  const L = R[rk].legs[st.leg]; if (st.est || st.off) return;
  mem = gps && L?.k === 'ride' ? { rk, leg: st.leg, f: st.f, riding: st.f > 0, dep: exp.segs[0]?.dep } : null;
}

// ---------- 그리기
let LIVE = null;
const ICO = { clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', wave: 'M5 9a10 10 0 0 1 14 0M8 13a5.5 5.5 0 0 1 8 0M12 17.5v.01', next: 'M9 5l7 7-7 7', off: 'M12 6a6 6 0 0 1 6 6M8 7.5a6 6 0 0 0 8.5 8.5M12 2v4M12 18v4M2 12h4M18 12h4M4 4l16 16', pause: 'M8 5v14M16 5v14', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', phone: 'M7 2.5h10v19H7zM11 18.5h2', pin: 'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', out: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4', kick: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16.5 10h5' }, ICOF = { play: 'M7 4.5v15l12-7.5z', bolt: 'M13 2L5 14h6l-1 8 8-12h-6z' };
const ic = (n, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path d="${ICO[n] || ICOF[n]}" ${ICO[n] ? 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"' : 'fill="currentColor"'}/></svg>`;
const how = s => s === 'live' ? `<span class="how live">${ic('wave', 14)}실시간</span>` : s === 'plan' ? `<span class="how ico" role="img" aria-label="시간표" title="시간표">${ic('cal', 15)}</span>` : s === 'near' ? '<span class="how est">시간표로 추정</span>' : '<span class="how est">어림</span>';
const svg = d => `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">${d}</svg>`;
const BUS = '<path fill-rule="evenodd" fill="currentColor" d="M6 3h12a2 2 0 0 1 2 2v13h-1v2.5h-3V18H8v2.5H5V18H4V5a2 2 0 0 1 2-2zm.5 3v5.5h11V6zM7.5 13.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm9 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/>', RAIL = '<path fill-rule="evenodd" fill="currentColor" d="M8 2.5h8a3 3 0 0 1 3 3V15a3 3 0 0 1-2.5 3l2 3.5h-2.6L14.5 19h-5l-1.4 2.5H5.5l2-3.5A3 3 0 0 1 5 15V5.5a3 3 0 0 1 3-3zM7.5 6v5h9V6zm1.3 7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm6.4 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/>';
const big = m => dur(m).replace(/\d+/g, '<em>$&</em>');
const when = (t, base) => { const d = t - base; return live() && d < 60 ? (d < 1 ? '곧 도착' : Math.floor(d) + '분 뒤') : fmt(t); };
const stopName = L => L.s.from.replace(/\(.*?\)/g, '') + (L.sub ? '역' : '').replace(/^역$/, /역$/.test(L.s.from) ? '' : '역');
const leave = (rk, e) => { const i = e.segs.findIndex(o => R[rk].legs[o.i].k === 'ride'), o = e.segs[i]; return o && !o.riding && o.dep - o.start > 40 ? e.segs[0].start + o.dep - o.start : null; }; // 첫차까지 멀면 집에서 나설 시각을 알려 줍니다
const WALK = '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M12 9l-1.5 5.5 3 2.5 1 4.5M10.5 14.5L8 21M8 12l1-3 3-.5 2.5 3 2.5 1"/><circle cx="13" cy="4.5" r="2.2" fill="currentColor"/>', WAIT = '<path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
function strip(rk, exp) { // 노선도처럼 얇은 선. 위에는 무엇인지(노선 번호, 걷기, 대기), 아래에는 몇 분인지 적습니다. 길이는 시간에 비례하되 번호가 들어갈 만큼은 둡니다
  const lv = leave(rk, exp), legs = R[rk].legs; let cut = lv == null ? 0 : lv - exp.segs[0].start; const tot = exp.arr - exp.segs[0].start - cut || 1, W = ($('panel').clientWidth || 360) - 32, few = legs.filter(l => l.k === 'ride').length < 5;
  const cell = (m, c, top, st = '') => { const px = m / tot * W * (few ? .88 : .6), n = Math.round(m) + '분'; return m < .5 ? '' : `<span class="${c}" style="flex:${m.toFixed(1)} 1 0;${st}"><b>${c === 'r' || few && px > 13 ? top : ''}</b><i></i>${c === 'r' || px > n.length * 8 + 6 ? `<small>${n}</small>` : ''}</span>`; };
  return `<div class="strip${few ? '' : ' many'}" aria-hidden="true">` + exp.segs.map(o => {
    const L = legs[o.i]; if (L.k === 'walk') return cell(o.end - o.start, 'w', svg(WALK));
    const q = o.riding ? 0 : o.dep - o.start - cut; cut = 0; return cell(q, 'q', svg(WAIT)) + cell(o.riding ? o.end - o.start : L.ride, 'r', esc(o.name || L.names[0]), cv(L));
  }).join('') + '</div>';
}
function drawList(res, rk, fast) {
  const L = $('list');
  if (busy) return L.innerHTML = '<div class="msg busy" role="status"><p>경로를 찾는 중입니다.</p></div>';
  if (err || !Object.keys(R).length) return L.innerHTML = `<div class="msg${err ? ' err' : ''}"><p>${esc(err || '출발지와 도착지를 고르면 경로가 나옵니다.')}</p><button class="btn" data-act="find">다시 찾기</button></div>`;
  const go = S.mode === 'go', ks = Object.keys(R), calc = ks.some(k => res[k].exp.wait < Infinity); if (!calc) ks.sort(order(res));
  const gone = k => !go && !calc && res[k].t < TT.now() - 1, late = ks.length && ks.every(gone);
  L.innerHTML = (late ? `<div class="msg err"><p>${S.mode === 'arr' ? `지금 나서도 ${fmt(goal())}까지 도착할 수 없습니다.` : '오늘 막차가 모두 지났습니다.'}</p><button class="btn" data-act="tom">내일로 보기</button></div>` : '') + ks.map(k => {
    const t = res[k].t, r = R[k], e = res[k].exp, rides = e.segs.filter(o => r.legs[o.i].k === 'ride'), w = e.wait < Infinity, lv = w ? null : leave(k, e), idle = w ? 0 : rides.reduce((s, o) => s + (o.riding ? 0 : o.dep - o.start), 0) - (lv == null ? 0 : lv - e.segs[0].start), foot = e.segs.filter(o => r.legs[o.i].k === 'walk').reduce((s, o) => s + o.end - o.start, 0), n = r.legs.filter(l => l.k === 'ride').length, wait = Math.max(0, ...rides.slice(1).map(o => o.riding ? 0 : o.dep - o.start));
    return `<button class="rt" data-r="${k}"><span class="hd">${w ? '<strong class="calc">계산 중</strong>' : go ? `<strong>${big(e.arr - (lv ?? t))}</strong>` : `<strong><em>${fmt(t)}</em> 출발</strong>`}${gone(k) ? '<span class="fast gone">지난 시각</span>' : !calc && k === fast && ks.length > 1 ? `<span class="fast">${go ? ic('bolt', 14) + '가장 빠름' : S.mode === 'arr' ? '가장 여유 있음' : '가장 늦은 막차'}</span>` : ''}</span><span class="tm"><span>${go ? `${fmt(lv ?? t)} 출발${w ? '' : ` - <b>${fmt(e.arr)} 도착</b>`}` : w ? (S.mode === 'arr' ? `${fmt(goal())}까지 도착` : '막차 시각을 찾는 중입니다') : `<b>${fmt(e.arr)} 도착</b>, ${dur(e.arr - t)}`}</span>${r.pay ? `<span>${r.pay.toLocaleString()}원</span>` : ''}</span>${w ? '<div class="strip load" aria-hidden="true"></div>' : strip(k, e)}<ul class="rides">${rides.map(o => { const l = r.legs[o.i]; return `<li style="${cv(l)}"><span class="ty">${svg(l.sub ? RAIL : BUS)}${esc(l.sub ? l.names[0] : l.type || '버스')}</span><span class="st">${esc(stopName(l))}</span><span class="nx">${o.riding ? '타고 있음' : o.i >= e.wait ? '<span class="calc">계산 중</span>' : when(o.dep, t) + how(o.src)}</span>${l.sub ? '' : `<span class="no">${l.names.slice(0, 4).map(x => `<span>${esc(x)}</span>`).join('')}</span>`}</li>`; }).join('')}${rides.length ? `<li class="off"><span class="ty">하차</span><span class="st">${esc(r.nodes[rides.at(-1).i + 1].n)}</span></li>` : ''}</ul><span class="ft">${n > 1 ? `<span>환승 ${n - 1}번</span>` : ''}<span class="kw">${svg(WALK)}걷기 ${dur(foot)}</span>${idle >= 1 ? `<span class="kq">${svg(WAIT)}대기 ${dur(idle)}</span>` : ''}</span>${!w && wait > 90 ? `<span class="warn">중간에 ${dur(wait)} 기다려야 합니다.</span>` : ''}${!go && !w && rides.some(o => o.src !== 'plan') ? '<span class="warn">시간표가 없어 어림한 차가 있습니다. 여유 있게 나서세요.</span>' : ''}<span class="see">경로 보기${ic('next', 16)}</span></button>`;
  }).join('');
}
function board(L, o, t) { // 정류장에 닿은 뒤 탈 수 있는 차를 번호마다 한 줄로, 3대까지
  const by = new Map(); for (const x of known(L)) if (x.t >= o.start - .25) { const g = by.get(x.n) || by.set(x.n, []).get(x.n); if (g.length < 3) g.push(x); }
  if (!by.size) return `<p class="arr"><small>도착 자료가 없어 ${o.hw}분 간격으로 어림했습니다</small></p>`;
  return `<ul class="arr">${[...by].slice(0, 5).map(([n, g]) => `<li><span class="badge" style="${cv(L)}">${esc(n)}</span><span class="ts">${g.map((x, k) => `<b class="${x === o.up?.[0] || x.t === o.dep && n === o.name ? 'go' : ''}">${k ? when(x.t, t).replace('분 뒤', '분') : when(x.t, t)}</b>${x.src !== g[k + 1]?.src ? how(x.src) : ''}`).join(' ')}</span></li>`).join('')}</ul>`;
}
function drawDetail(rk, st, exp, t) {
  const r = R[rk], done = st.leg >= r.legs.length, D = $('detail'), opened = [...D.querySelectorAll('details[open]')].map(d => d.dataset.i);
  const nx = exp.segs.find(o => r.legs[o.i].k === 'ride' && !o.riding), cur = r.legs[st.leg], ridingNow = exp.segs[0]?.riding;
  let card = '';
  if (ridingNow) card = `<div class="nextcar"><div class="h"><span class="badge" style="${cv(cur)}">${esc(cur.names[0])}</span><h2>타고 가는 중</h2></div><div class="b"><p class="go">${esc(r.nodes[st.leg + 1].n)}에서 내리세요. ${dur(exp.segs[0].end - t)} 남았습니다.</p>${st.est ? '<p>위치 신호가 없어 열차 속도로 추정하고 있습니다.</p>' : ''}</div></div>`;
  const w = exp.wait < Infinity, lead = nx && nx.i < exp.wait && nx.src !== 'guess' && nx.i === st.leg + 1 && r.legs[st.leg].k === 'walk' && nx.dep - nx.start >= 2 ? fmt(t + nx.dep - nx.start) : ''; // 늦어도 이때 나서면 탈 수 있음
  let h = '';
  r.nodes.forEach((n, i) => {
    const past = i < st.leg || i === st.leg && st.f >= .04 && !done, here = i === st.leg && st.f < .04 && !st.off && live(), tm = exp.times[i], change = r.legs[i - 1]?.k === 'ride' && r.legs.slice(i).some(l => l.k === 'ride');
    h += `<li class="node${past ? ' past' : ''}"><time>${tm == null || i > exp.wait ? '' : fmt(tm)}</time><div class="rail"></div><div><b>${esc(n.n)}</b>${change ? '<span class="tf">환승</span>' : ''}${here ? '<span class="here">현재 위치</span>' : ''}</div></li>`;
    const L = r.legs[i]; if (!L) return;
    const o = exp.segs.find(s => s.i === i), on = i === st.leg && st.f >= .04 ? `<span class="here">${st.est ? '추정 위치' : '현재 위치'}</span>` : '';
    let b;
    if (L.k === 'walk') b = `${L.m ? `${L.m}m 걷기` : '갈아타기'} ${dur(o ? o.end - o.start : L.min)}${on}${lead && i === st.leg ? `<br><strong class="lead">${lead}까지 나서면 ${esc(nx.name)} 탑승</strong>` : ''}${L.deep ? '<br><small>깊은 GTX 승강장까지 오르내리는 시간을 넣었습니다</small>' : L.guess ? '<br><small>직선거리로 어림한 시간입니다</small>' : ''}`;
    else {
      const mid = (L.stops || []).slice(1, -1);
      b = i >= exp.wait ? `<span class="badge" style="${cv(L)}">${esc(L.names.join(', '))}</span> <span class="calc">계산 중</span><p class="span">${dur(L.ride)} 이동</p>` : `${o && !o.riding ? board(L, o, t) : `<span class="badge" style="${cv(L)}">${esc(L.names.join(', '))}</span>`}${on}<p class="span">${o ? `${o.riding ? '' : `<b>${fmt(o.dep)}</b> 출발, `}<b>${fmt(o.end)}</b> 도착, ` : ''}${dur(o?.riding ? o.end - o.start : L.ride)} ${o?.riding ? '남음' : '이동'}</p>${mid.length ? `<details data-i="${i}"${opened.includes('' + i) ? ' open' : ''}><summary>${mid.length + 1}개 ${L.sub ? '역' : '정류장'} 이동</summary>${mid.map(esc).join('<br>')}</details>` : ''}`;
    }
    h += `<li class="leg${L.k === 'walk' ? ' w' : ''}${i < st.leg ? ' past' : on ? ' cur' : ''}" style="${L.color ? cv(L) : ''}"><time></time><div class="rail"></div><div>${b}${!gps && live() && i >= st.leg && !(i === r.legs.length) ? `<button class="at" data-n="${i + 1}">${esc(r.nodes[i + 1].n)}까지 왔어요</button>` : ''}</div></li>`;
  });
  D.innerHTML = `<button class="back" data-act="back"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>경로 목록</button><div class="sum"><div><strong${w ? ' class="calc"' : ''}>${done ? '도착' : w ? '계산 중' : S.mode === 'go' ? fmt(exp.arr) : fmt(t) + ' <small>출발</small>'}</strong><p>${w ? '시간표를 불러와 계산하고 있습니다' : done ? esc(END.n) + '에 도착했습니다' : S.mode !== 'go' ? `${esc(END.n)} ${fmt(exp.arr)} 도착, ${dur(exp.arr - t)} 걸립니다` : `${esc(END.n)} ${leave(rk, exp) == null ? `도착까지 ${dur(exp.arr - t)}` : `도착, ${fmt(leave(rk, exp))}에 출발하세요`}`}</p></div></div>${w ? '<div class="strip load" aria-hidden="true"></div>' : strip(rk, exp)}${card}<ol id="tl">${h}</ol><div class="acts">${!gps && S.man.leg ? '<button class="btn" data-n="0">처음부터 다시</button>' : ''}${V?.url ? `<a class="btn" href="${esc(V.url)}" target="_blank" rel="noopener">카카오맵에서 보기</a>` : ''}</div>`;
}
function drawGeo(st) {
  const g = $('geo'); if (!live()) return g.innerHTML = '';
  if (!gps) return g.innerHTML = gpsMsg ? `${ic('off', 20)}<span>${esc(gpsMsg)}</span><button data-act="gps">${gpsOff ? '켜기' : '다시 시도'}</button>` : '';
  g.innerHTML = st?.off ? `${ic('pin', 20)}<span>지금 위치가 이 경로에서 ${st.off < 10 ? st.off.toFixed(1) : Math.round(st.off)}km 떨어져 있어 출발지에서 계산했어요</span><button data-act="fromhere">현재 위치에서 출발</button>` : '';
}
const order = res => (a, b) => S.mode === 'go' ? res[a].exp.arr - res[b].exp.arr : res[b].t - res[a].t;
function render() {
  if (TT.day0() !== today) { S.tom = false; build(); }
  TT.ready().then(c => { $('rt').textContent = c.bus && c.subway ? '' : `${[!c.bus && '버스', !c.subway && '지하철'].filter(Boolean).join('와 ')} 실시간 도착은 아직 연결되지 않아 시간표로 보여 줍니다.`; });
  $('tS').textContent = START.n; $('tE').textContent = END.n; const by = S.mode === 'go' ? t0() : goal();
  $('whenb').innerHTML = `${ic('clock')}<span>${S.mode === 'last' ? (S.tom ? '내일' : '오늘') : S.at ? `${by >= 1440 ? '내일' : '오늘'} ${fmt(by)}` : '지금'}</span> ${{ go: '출발', arr: '도착', last: '막차' }[S.mode]}`;
  const ks = Object.keys(R), res = {}; for (const k of ks) { const st = stateOf(k), b = S.mode === 'go' ? { t: by } : S.mode === 'last' && !R[k].legs.some(l => l.k === 'ride') ? { t: TT.now() } : back(k, by), exp = plan(k, st, b.t); if (b.wait) exp.wait = 0; res[k] = { st, exp, t: b.t }; }
  if (!ks.length) { LIVE = null; $('detail').hidden = true; $('list').hidden = false; drawList(res); drawGeo(); return window.kk?.sync(); }
  const fast = ks.slice().sort(order(res))[0], rk = R[S.route] ? S.route : fast, { st, exp, t } = res[rk];
  if (S.route) remember(rk, st, exp); else mem = null;
  LIVE = { rk, st, exp, t0: t, done: st.leg >= R[rk].legs.length };
  $('play').disabled = exp.wait < Infinity; const open = S.open && !!R[S.route]; $('list').hidden = open; $('detail').hidden = !open;
  const f = document.activeElement?.closest?.('#list,#detail') && document.activeElement, key = f && ['r', 'n', 'act'].find(x => f.dataset[x]), sel = key ? `[data-${key}="${f.dataset[key]}"]` : f?.tagName === 'SUMMARY' ? `details[data-i="${f.parentNode.dataset.i}"] summary` : '';
  if (open) drawDetail(rk, st, exp, t); else drawList(res, rk, fast);
  if (sel) (document.querySelector(`#panel section:not([hidden]) ${sel}`) || (open && document.querySelector('.back')) || $('list').querySelector('.rt'))?.focus({ preventScroll: true }); // 다시 그려도 키보드 위치를 지킵니다
  drawGeo(st); window.kk?.sync(); window.familyEta?.();
}

// ---------- 실시간 갱신: 화면에 보이고, 40분 안에 탈 차만
async function poll() {
  if (document.hidden || !live() || !LIVE) return;
  const c = await TT.ready(), got = new Map(), all = S.open ? [LIVE.rk] : Object.keys(R); let gtx = null;
  for (const k of all) for (const o of plan(k, stateOf(k), t0()).segs) {
    const L = R[k]?.legs[o.i]; if (!L || L.k !== 'ride' || o.riding || o.start - TT.now() > 40) continue;
    if (L.c === 'gtx') { if (c.subway) { gtx ||= TT.trains(); window.TRAINS = await gtx; L.live = TT.gtxLive(L.s.from, L.s.to, TRAINS); } continue; }
    const id = L.names + '|' + L.s.fp; if (!got.has(id)) got.set(id, await TT.live({ ...L.s, ids: L.tt?.ids })); // 여러 경로가 같은 차를 타면 한 번만 묻습니다
    if (got.get(id)) L.live = got.get(id);
  }
  redraw();
}

// ---------- 길찾기
async function find(force) {
  if (busy) return; build(); err = '';
  if (V && !force) return render();
  if (!ROUTES.ready()) { err = '길찾기 서버가 연결되어 있지 않습니다.'; return render(); }
  busy = true; const id = START.p + '|' + END.p; render();
  try { await ROUTES.find(START.p, END.p); } catch (e) { console.warn(e); err = e.message; }
  busy = false; if (id !== trip.start.p + '|' + trip.end.p) return find();
  build(); render(); window.kk?.fit();
}
function setTrip(a, b) { trip = { start: a, end: b }; store(TK, trip); Object.assign(S, { route: null, open: false, man: { leg: 0, f: 0 } }); mem = null; START = a; END = b; window.kk?.reset(); find().then(() => window.kk?.fit()); }
function setPlace(w, q) {
  const v = okP(q); if (!v) return;
  if (v.n !== '현재 위치') store(RK, [v, ...load(RK, []).filter(x => x.n !== v.n)].slice(0, 8));
  setTrip(w === 'start' ? v : trip.start, w === 'end' ? v : trip.end);
}
$('swap').onclick = () => { const b = $('swap'); b.classList.remove('turn'); void b.offsetWidth; b.classList.add('turn'); setTrip(trip.end, trip.start); };
$('again').onclick = () => find(true);

// ---------- 시간 설정: 출발, 도착, 막차
// 배터리 5칸: 네 칸부터 초록, 두세 칸은 노랑, 한 칸은 빨강
function battery(v) {
  const n = Math.min(5, Math.max(1, Math.ceil(v / 20))), e = document.createElement('span');
  e.className = 'bat ' + (n > 3 ? 'hi' : n > 1 ? 'mid' : 'low'); e.innerHTML = `<svg viewBox="0 0 32 15" width="32" height="15" aria-hidden="true"><rect x=".5" y=".5" width="28" height="14" rx="4" fill="none" stroke="#7d8896"/><path d="M30 5c1.200.3 2 1.200 2 2.500s-.8 2.200-2 2.500z" fill="#7d8896"/>${[0, 1, 2, 3, 4].map(i => `<rect x="${2.5 + i * 5}" y="2.500" width="4" height="10" rx="${i % 4 ? .8 : 1.600}" fill="${i < n ? 'currentColor' : '#ffffff1c'}"/>`).join('')}</svg>`; e.setAttribute('role', 'img'); e.setAttribute('aria-label', `배터리 ${Math.round(v)}%`); e.title = `배터리 ${Math.round(v)}%`;
  const w = document.createElement('span'), t = document.createElement('span'); w.className = 'btt'; t.textContent = Math.round(v) + '%'; t.setAttribute('aria-hidden', 'true'); w.append(e, t); return w;
}
function dotOr(st) { // 온라인은 채운 점, 오프라인은 빈 점, 나머지는 마지막 시간을 글로
  const e = document.createElement('small'); if (st !== '온라인' && st !== '오프라인') { e.textContent = st; return e; }
  e.className = 'onl' + (st === '온라인' ? ' on' : ''); e.setAttribute('role', 'img'); e.setAttribute('aria-label', st); e.title = st; return e;
}
function setAt(v, tom, mode = 'go') { S.mode = mode; S.at = v; S.tom = (!!v || mode === 'last') && !!tom; if (mode !== 'go') S.man = { leg: 0, f: 0 }; $('panel').scrollTop = 0; if (!$('pvbar').hidden) $('pvx').click(); render(); }
const ROW = 44, wheel = (id, items, change) => {
  const w = $(id), pos = () => Math.max(0, Math.min(items.length - 1, Math.round(w.scrollTop / ROW))); let at = -1;
  w.tabIndex = 0; w.setAttribute('role', 'spinbutton'); w.setAttribute('aria-valuemin', 0); w.setAttribute('aria-valuemax', items.length - 1);
  const kids = items.map((t, i) => { const d = document.createElement('div'); d.textContent = t; d.onclick = () => go(i, true); return d; }); w.append(...kids);
  const seen = () => { const i = pos(); if (i === at) return; kids[at]?.classList.remove('on'); kids[at = i].classList.add('on'); w.setAttribute('aria-valuenow', i); w.setAttribute('aria-valuetext', items[i]); change(); };
  const go = (i, smooth) => w.scrollTo({ top: Math.max(0, Math.min(items.length - 1, i)) * ROW, behavior: smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant' });
  w.onscroll = seen; w.onkeydown = e => { const d = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[e.key]; if (d) { e.preventDefault(); go(pos() + d); } };
  return { get: pos, set: i => { go(i); seen(); } };
};
let tmode = 'go'; const pickMode = m => { tmode = m; $('time').dataset.m = m; for (const b of $('tmode').children) b.setAttribute('aria-pressed', b.dataset.m === m); checkTime(); };
const W = {}, picked = () => W.d.get() * 1440 + W.a.get() * 720 + W.h.get() % 12 * 60 + W.m.get(), checkTime = () => { if (W.m) $('tmsg').textContent = tmode === 'last' ? '마지막 차를 타려면 몇 시에 나서야 하는지 찾습니다.' : picked() < TT.now() - 1 ? `이미 지난 시각이라 내일 ${tmode === 'arr' ? '도착' : '출발'}으로 찾습니다.`.replace('발으로', '발로') : tmode === 'arr' ? '이 시각까지 도착하는 가장 늦은 출발을 찾습니다.' : ''; };
W.d = wheel('wd', ['오늘', '내일'], checkTime); W.a = wheel('wa', ['오전', '오후'], checkTime);
W.h = wheel('wh', [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], checkTime); W.m = wheel('wm', [...Array(60).keys()].map(m => String(m).padStart(2, '0')), checkTime);
$('tmode').onclick = e => { const m = e.target.closest('button')?.dataset.m; if (m) pickMode(m); };
$('whenb').onclick = () => { $('time').showModal(); pickMode(S.mode); const t = S.mode === 'last' ? Math.floor(TT.now() % 1440) + (S.tom ? 1440 : 0) : Math.round(S.mode === 'arr' ? goal() : t0()), m = t % 1440; W.d.set(t >= 1440 ? 1 : 0); W.a.set(m >= 720 ? 1 : 0); W.h.set(Math.floor(m / 60) % 12); W.m.set(m % 60); checkTime(); };
$('tclose').onclick = () => $('time').close();
$('time').onclick = e => { const b = $('time').getBoundingClientRect(); if (e.target === $('time') && (e.clientY < b.top || e.clientX > b.right)) $('time').close(); };
$('tok').onclick = () => { const t = picked(); $('time').close(); if (tmode === 'last') setAt('', t >= 1440, 'last'); else setAt(fmt(t), t >= 1440, tmode); };
$('now').onclick = () => { $('time').close(); setAt(''); };
$('panel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const a = b.dataset.act;
  if (b.dataset.r) { S.route = b.dataset.r; S.open = true; render(); window.kk?.fit(); window.sheet?.('half'); $('panel').scrollTop = 0; }
  else if (b.dataset.n) { S.man = { leg: +b.dataset.n, f: 0 }; render(); }
  else if (a === 'tom') setAt(S.at, true, S.mode);
  else if (a === 'back') { S.open = false; render(); }
  else if (a === 'find') find(true);
  else if (a === 'gps') startGps(true);
  else if (a === 'fromhere') setTrip({ n: '현재 위치', a: '', p: [gps.lat, gps.lon] }, trip.end);
});

// ---------- 장소 검색
let ew = 'start', typing = 0, seq = 0;
const icon = d => { const i = document.createElement('i'); i.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${d}</svg>`; return i; };
const PIN = '<path fill-rule="evenodd" d="M12 22s7.5-7 7.5-12.5a7.5 7.5 0 0 0-15 0C4.5 15 12 22 12 22zm0-9.7a2.8 2.8 0 1 1 0-5.6 2.8 2.8 0 0 1 0 5.6z" fill="currentColor"/>', CLOCK = '<path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', LENS = '<path d="M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>', FILL = '<path d="M18 18L7 7M7 15V7h8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
function mark(t, q) { // 검색어와 같은 부분을 강조합니다
  const b = document.createElement('b'), k = q ? t.toLowerCase().indexOf(q.toLowerCase()) : -1; if (k < 0) { b.textContent = t; return b; }
  const m = document.createElement('mark'); m.textContent = t.slice(k, k + q.length); b.append(t.slice(0, k), m, t.slice(k + q.length)); return b;
}
function places(title, list, { clear, ic = PIN, q = '' } = {}) {
  if (!list.length) return; const h = document.createElement('h3'); h.append(title); if (q) h.className = 'sr';
  if (clear) { const b = document.createElement('button'); b.textContent = '모두 지우기'; b.onclick = () => { store(RK, []); suggest(); }; h.append(b); } $('pr').append(h);
  list.forEach((x, i) => {
    const b = document.createElement('button'), s = document.createElement('span'), far = gps && Array.isArray(x.p) ? km(x.p, [gps.lat, gps.lon]) : null; b.className = 'pl'; s.append(mark(x.n, q));
    for (const [c, t] of [['', x.a], ['ex', q ? [far == null ? '' : far < 1 ? Math.round(far * 100) * 10 + 'm' : (far < 10 ? far.toFixed(1) : Math.round(far)) + 'km', x.c].filter(Boolean).join(', ') : '']]) if (t) { const m = document.createElement('small'); m.className = c; m.textContent = t; s.append(m); }
    const n = icon(ic); if (q) { n.className = 'num'; n.textContent = i + 1; b.dataset.i = i; b.onpointerenter = b.onfocus = () => spot(i); }
    b.append(n, s); b.onclick = () => { $('find').close(); setPlace(ew, x); }; $('pr').append(b);
  });
}
function spot(i, scroll) { // 목록과 작은 지도에서 같은 장소를 짚습니다
  for (const b of $('pr').querySelectorAll('[data-i]')) { const on = +b.dataset.i === i; b.classList.toggle('on', on); if (on && scroll) b.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  window.kk?.focusPin(i);
}
function words(q, list) { // 결과에 실제로 있는 업종으로 이어서 찾을 검색어를 만듭니다
  const c = [...new Set(list.map(x => x.c).filter(c => c && !q.includes(c)))].slice(0, 3); if (!c.length || q.includes(' ')) return;
  const box = document.createElement('div'); box.className = 'ws';
  for (const w of c) {
    const t = q + ' ' + w, d = document.createElement('div'), a = document.createElement('button'), f = document.createElement('button'); d.className = 'wd'; a.append(icon(LENS), mark(t, q)); a.onclick = () => { $('pq').value = t; search(); };
    f.append(icon(FILL)); f.setAttribute('aria-label', t + ' 검색창에 넣기'); f.onclick = () => { $('pq').value = t + ' '; $('pq').focus(); }; d.append(a, f); box.append(d);
  }
  $('pr').append(box);
}
function suggest() { window.kk?.results([]); $('pclear').hidden = !$('pq').value; $('pr').replaceChildren(); $('pm').textContent = ''; places('저장된 장소', [HOME, DEST]); places('최근 검색', load(RK, []).map(okP).filter(x => x && x.n !== HOME.n && x.n !== DEST.n), { clear: true, ic: CLOCK }); }
function search() {
  const q = $('pq').value.trim(), my = ++seq; if (!q) return suggest(); $('pclear').hidden = false;
  if (!window.kk?.search) { $('pr').replaceChildren(); $('pm').textContent = '지금은 장소 검색을 쓸 수 없습니다. 지도에서 선택해 주세요.'; return; }
  kk.search(q, (r, bad) => { if (my !== seq || !$('find').open) return; $('pr').replaceChildren(); $('pm').textContent = r.length ? '' : bad ? '검색하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' : '결과가 없습니다. 다른 이름이나 도로명 주소로 찾아보세요.'; words(q, r); places('검색 결과', r, { q }); $('find').scrollTop = 0; kk.results(r, i => spot(i, true)); if (r.length) spot(0); });
}
$('pclear').onclick = () => { clearTimeout(typing); seq++; $('pq').value = ''; suggest(); $('pq').focus(); };
document.querySelectorAll('.field').forEach(b => b.onclick = () => { ew = b.dataset.w; $('find').dataset.w = ew; $('findt').textContent = ew === 'start' ? '출발' : '도착'; $('pq').value = ''; suggest(); $('find').showModal(); $('pq').focus(); });
$('pq').oninput = () => { clearTimeout(typing); typing = setTimeout(search, 250); };
$('pf').onsubmit = e => { e.preventDefault(); clearTimeout(typing); search(); };
$('pclose').onclick = () => $('find').close(); $('find').onclick = e => { const b = $('find').getBoundingClientRect(); if (e.target === $('find') && e.clientX > b.right) $('find').close(); }; // 넓은 화면에서 바깥을 누르면 닫힙니다
$('pmap').onclick = () => { if (!window.kk) return $('pm').textContent = '지도를 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요.'; $('find').close(); const w = ew; kk.pick(`지도에서 ${w === 'start' ? '출발지' : '도착지'}를 누르세요`, q => setPlace(w, q)); };
$('pgps').onclick = () => {
  const w = ew, use = p => { $('find').close(); setPlace(w, { n: '현재 위치', a: '', p }); }; if (gps && Date.now() - gps.at < 6e4) return use([gps.lat, gps.lon]);
  if (!navigator.geolocation) return $('pm').textContent = '이 브라우저는 위치 기능이 없습니다.'; $('pm').textContent = '위치를 확인하는 중입니다.';
  navigator.geolocation.getCurrentPosition(g => use([g.coords.latitude, g.coords.longitude]), () => $('pm').textContent = '위치를 잡지 못했습니다. 브라우저의 위치 권한을 켜 주세요.', { enableHighAccuracy: true, timeout: 20000 });
};

// ---------- 휴대폰 위치
let watch = null;
function onFix(c) {
  const at = Date.now(), p = [c.latitude, c.longitude]; let v = c.speed;
  if (!Number.isFinite(v)) { const dt = gps ? (at - gps.at) / 1000 : 0; v = dt > 4 && dt < 90 && c.accuracy < 60 ? km(p, [gps.lat, gps.lon]) * 1000 / dt : gps?.v || 0; }
  gps = { lat: p[0], lon: p[1], acc: c.accuracy || 50, v, at }; gpsMsg = ''; redraw();
}
function startGps(asked) { // asked: 켜기를 눌러 다시 물었는데도 막혀 있으면 어디서 푸는지 알려 줍니다
  if (!navigator.geolocation) { gpsMsg = '이 브라우저는 위치 기능이 없습니다.'; return render(); }
  if (watch != null) navigator.geolocation.clearWatch(watch); gpsMsg = ''; gpsOff = false;
  watch = navigator.geolocation.watchPosition(p => onFix(p.coords), e => { if (e.code === 1) { gps = null; gpsOff = !asked; gpsMsg = asked ? '사이트 설정에서 위치를 허용해 주세요' : '위치가 꺼져 출발지에서 계산했어요'; } else if (!gps) gpsMsg = '위치를 잡지 못해 출발지에서 계산했어요'; redraw(); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
navigator.permissions?.query({ name: 'geolocation' }).then(p => { p.onchange = () => { if (p.state === 'granted') startGps(); }; }).catch(() => {}); // 설정에서 허용하면 바로 다시 잡습니다
find(); startGps(); setInterval(render, 10000); setTimeout(poll, 4000); setInterval(poll, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); poll(); } });
