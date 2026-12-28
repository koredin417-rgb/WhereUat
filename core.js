// 경로 상태와 계산. 화면을 그리거나 요청을 보내는 일은 하지 않습니다(시각 자료는 TT에 부탁합니다).
// 여기서 만든 이름은 view.js, app.js, pick.js, map.js, family.js가 함께 씁니다. 전역 이름은 core.js, view.js 앞부분, app.js에만 있습니다. 새 코드는 되도록 (() => { ... })() 안에 두어 이름이 겹치지 않게 합니다.

// ---------- 공통 도구
const $ = i => document.getElementById(i);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mod = (a, n) => ((a % n) + n) % n;
const sum = l => l.reduce((a, b) => a + b, 0);
const two = n => String(n).padStart(2, '0');
const fmt = t => { const m = mod(Math.round(t), 1440); return two(Math.floor(m / 60)) + ':' + two(m % 60); };
const dur = m => { m = Math.max(0, Math.round(m)); return m < 60 ? m + '분' : Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : ''); };
const PHONE = matchMedia('(max-width:639px),(max-width:899px) and (min-height:561px),(pointer:coarse),(pointer:none)'); // 지도가 화면 전체이고 그 위에 칸이 떠 있는 배치. style.css의 조건과 같습니다
const showing = n => !document.hidden && (!PHONE.matches || $('app').dataset.tab === n); // 그 탭이 지금 눈에 보이는지. 넓은 화면은 늘 다 보입니다
function closeOutside(d) { // 창 바깥(어두운 곳)을 누르면 닫습니다
  d.addEventListener('click', e => { const b = d.getBoundingClientRect(); if (e.target === d && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)) d.close(); });
}
const XY = p => [p[1] * 88.3, p[0] * 110.95]; // 위도·경도를 km 평면으로
const km = (a, b) => Math.hypot((a[1] - b[1]) * 88.3, (a[0] - b[0]) * 110.95);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

// ---------- 노선 색 (실제 노선도와 버스 도색을 따름)
const LINE = { '1호선': '#0052a4', '2호선': '#00a84d', '3호선': '#ef7c1c', '4호선': '#00a5de', '5호선': '#996cac', '6호선': '#cd7c2f', '7호선': '#747f00', '8호선': '#e6186c', '9호선': '#bdb092', '경의중앙선': '#77c4a3', '공항철도': '#0090d2', '신분당선': '#d4003b', '수인분당선': '#fabe00', '경춘선': '#178c72', '경강선': '#0054a6', '서해선': '#8fc31f', 'GTX-A': '#9a4f93' };
function lineColor(L) {
  if (L.sub) return LINE[L.names[0]] || '#4a5f8a';
  if (/간선/.test(L.type)) return '#0068b7';
  if (/광역|직행|급행|좌석/.test(L.type) || /^M/.test(L.names[0])) return '#d0021b';
  return /공항/.test(L.type) ? '#6b4f9e' : '#23843a';
}
function paint(L) {
  const color = lineColor(L), [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(color.slice(i, i + 2), 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return { color, ink: r * .2126 + g * .7152 + b * .0722 > .22 ? '#0b0e12' : '#ffffff' }; // 흰 글자가 흐려지는 밝은 노선 색에는 어두운 글자
}

// ---------- 출발지·도착지
// 고른 출발지와 도착지는 이 기기에만 기억합니다. 공개된 코드에 주소를 넣지 않습니다.
const NONE = { n: '', a: '', p: [37.5665, 126.978] }; // 아직 고르지 않음. 좌표는 지도를 처음 펼칠 자리(서울시청)일 뿐입니다
const chosen = x => !!x?.n;
const TK = 'trip-v2';
const okP = x => x && typeof x.n === 'string' && Array.isArray(x.p) && x.p.length === 2 && x.p.every(Number.isFinite) ? { n: x.n, a: typeof x.a === 'string' ? x.a : '', p: x.p } : null;
let trip = (v => ({ start: okP(v?.start) || NONE, end: okP(v?.end) || NONE }))(load(TK, load('trip-v1', {})));

// ---------- 상태
// R: 경로 목록 { O0: { nodes, legs, pay } }, V: 받아 둔 길찾기 결과, LIVE: 지금 지도에 그리는 경로와 그 계산 결과
let START = trip.start, END = trip.end, R = {}, V = null, today = TT.day0(), LIVE = null;
const S = { on: false, route: null, open: false, mode: 'go', at: '', tom: false, man: { leg: 0, f: 0 } }; // on: 경로를 찾는 중인지(꺼져 있으면 가족 위치만 봅니다). mode: go 출발, arr 도착, last 막차. man: 위치 없이 직접 누른 진행 지점
let gps = null, mem = null; // gps: { lat, lon, acc, v, at }, mem: 지금 타고 있거나 기다리는 구간
const live = () => S.mode === 'go' && !S.at; // '지금 출발'로 보고 있는지
const isRide = L => L?.k === 'ride';

// ---------- 길찾기 결과를 지점(nodes)과 구간(legs)으로 조립
function build() {
  START = trip.start; END = trip.end; R = {}; V = S.on ? ROUTES.get(START.p, END.p) : null; today = TT.day0();
  if (!V) return;
  if (V.walk) R.O0 = { nodes: [START, END], legs: [onFoot(START.p, END.p)], pay: 0 };
  else V.paths.forEach((p, i) => { R['O' + i] = assemble(p); });
}
function onFoot(a, b) { // 카카오는 첫 도보와 마지막 도보를 주지 않습니다. 직선거리의 1.25배를 분속 67m로 걷는다고 봅니다
  const m = Math.round(km(a, b) * 1250); return { k: 'walk', m, min: Math.max(1, Math.round(m / 67)), guess: true };
}
function assemble(p) {
  const nodes = [START], legs = []; let w = null, prev = null;
  const deepAt = name => /^서울/.test(name) ? 10 : 8; // GTX 승강장은 지하 깊이 있어 오르내리는 시간을 더 둡니다
  const walk = (to, s) => {
    const L = w?.m ? { k: 'walk', m: w.m, min: Math.max(1, w.min) } : !prev || !s ? onFoot(nodes.at(-1).p, to) : { k: 'walk', m: 0, min: 2 };
    const deep = prev?.c === 'gtx' ? deepAt(prev.to) : s?.c === 'gtx' ? deepAt(s.from) : 0;
    if (L.min < deep) { L.min = deep; L.deep = true; }
    legs.push(L); w = null;
  };
  for (const s of p.steps) {
    if (s.k === 'w') { w = w ? { min: w.min + s.min, m: w.m + s.m } : s; continue; }
    const name = n => s.sub && !/역(\(.*\))?$/.test(n) ? n + '역' : n;
    walk(s.fp, s); prev = s;
    nodes.push({ n: name(s.from), p: s.fp });
    legs.push(rideLeg(s));
    nodes.push({ n: name(s.to), p: s.tp });
  }
  walk(END.p, null); nodes.push(END);
  const r = { nodes, legs, pay: p.pay }, c = canMove(r) && NEARER.get(nearKey(r));
  return c && !c.then ? moved(r, c) : r; // 앞서 찾아 둔 더 가까운 정류장이 있으면 처음부터 거기서 탑니다
}
const rideLeg = s => ({ k: 'ride', c: s.c, sub: s.sub, type: s.type, names: s.names, ride: s.min, via: s.via, stops: s.stops, s, gtx: s.c === 'gtx' ? TT.gtx(s.from, s.to) : null, ...paint(s) });

// ---------- 더 가까운 정류장: 길찾기가 고른 정류장보다 출발지에 가까운 곳을 같은 버스가 먼저 지나면 거기서 탑니다.
// 걷는 시간이 줄어드는 만큼이 버스를 더 타는 시간보다 1분 넘게 클 때만, 그리고 이 구간의 버스 번호가 모두 서는 정류장으로만 옮깁니다.
const NEARER = new Map(); // 출발지와 타는 정류장마다 한 번만 찾습니다. 값: 찾는 중(Promise), 옮길 정류장 { n, p, lead, mid, path }, 없음(null)
const canMove = r => !r.near && r.legs[0].guess && isRide(r.legs[1]) && !r.legs[1].sub && !r.legs[1].gtx;
const nearKey = r => [...r.nodes[0].p, ...r.legs[1].s.fp, r.legs[1].names].join();
const footMin = (a, b) => km(a, b) * 1250 / 67; // onFoot과 같은 어림
async function nearStop(r) {
  const L = r.legs[1], now = TT.now(), refs = new Map();
  for (const x of L.tt.list) if (x.t >= now - 1 && !refs.has(x.n)) refs.set(x.n, x); // 번호마다 곧 올 차 하나로 노선을 봅니다
  if (!refs.size || [...refs.values()].some(x => !x.id || x.e)) return null;
  const lists = await Promise.all([...refs.values()].map(x => TT.earlier(x, L.s.fp))); if (lists.some(l => !l)) return null;
  const walk = footMin(r.nodes[0].p, L.s.fp); let best = null;
  lists[0].forEach((c, i) => {
    if (c.lead > 12 || !lists.every(l => l.some(d => km(d.p, c.p) < .03))) return;
    const gain = walk - footMin(r.nodes[0].p, c.p) - c.lead;
    if (gain >= 1 && gain > (best?.gain ?? 0)) best = { ...c, gain, mid: lists[0].slice(0, i).reverse().map(d => d.n) };
  });
  return best;
}
function moved(r, c) { // 첫 버스를 c에서 타도록 고친 경로
  const L = r.legs[1], s = { ...L.s, fp: c.p, from: c.n, min: L.s.min + Math.round(c.lead), stops: [c.n, ...c.mid, ...L.s.stops], via: [...c.path, L.s.fp, ...L.s.via] };
  return { ...r, near: true, nodes: [r.nodes[0], { n: c.n, p: c.p }, ...r.nodes.slice(2)], legs: [onFoot(r.nodes[0].p, c.p), rideLeg(s), ...r.legs.slice(2)] };
}
function nearer(rk) { // 첫 버스의 시간표를 받은 뒤 경로마다 한 번 확인합니다
  const r = R[rk], k = nearKey(r); r.near = true;
  if (!NEARER.has(k)) NEARER.set(k, nearStop(r).catch(e => { console.warn(e); return null; }).then(c => { NEARER.set(k, c); return c; }));
  Promise.resolve(NEARER.get(k)).then(c => { if (c && R[rk] === r) { R[rk] = moved({ ...r, near: false }, c); redraw(); } });
}

// ---------- 다음 차: 실시간 > 시간표 > 어림
function clock() { const [h, m] = S.at.split(':').map(Number); return h * 60 + m + (S.tom ? 1440 : 0); } // 고른 시각. 이미 지난 시각을 고르면 setAt이 내일로 정합니다
const t0 = () => S.at ? clock() : TT.now();
const planned = L => L.gtx || (S.mode === 'go' ? L.tt : L.bk)?.list || [];
function running(L) { // 실시간으로 오는 차. 지하철은 내릴 역 전에 끝나거나 다른 가지로 가는 열차(시간표에서 확인된 행선지)를 빼고, 타는 시간(r)은 시간표에서 행선지가 같은 가장 가까운 열차의 것을 씁니다
  if (!L.tt?.no) return L.live.list;
  const h = x => x.h && TT.stn(x.h), loop = x => L.names[0] === '2호선' && h(x) === '성수'; // 순환 열차는 성수를 지나 계속 돕니다
  return L.live.list.filter(x => loop(x) || !L.tt.no.includes(h(x))).map(x => ({ ...x, r: L.tt.list.reduce((a, y) => h(y) !== h(x) || a && Math.abs(a.t - x.t) <= Math.abs(y.t - x.t) ? a : y, null)?.r }));
}
function known(L, past) { // 이 구간에 대해 아는 출발 시각 전부. past: 이미 떠난 차도 넣습니다
  const now = live() && L.live && TT.now() - L.live.at < 3 ? running(L).map(x => ({ ...x, src: 'live' })) : [], all = planned(L), out = [...now];
  const last = {}, first = now[0]?.t; for (const x of now) last[x.n] = Math.max(last[x.n] ?? -Infinity, x.t);
  const until = {}, soon = TT.now() + 5; // 실시간이 되는 정류장인데 5분 안에 온다는 차가 실시간에 없으면 오지 않는 차로 봅니다
  // 실시간으로 이미 보이는 차가 시간표로 한 번 더 나오지 않게, 번호마다 마지막 실시간 차에서 배차 간격의 절반까지는 뺍니다
  for (const n in last) { const l = all.filter(x => x.n === n), i = l.findIndex(x => x.t > last[n]), gap = i > 0 ? l[i].t - l[i - 1].t : 0; until[n] = last[n] + Math.max(1.5, Math.min(15, gap / 2)); }
  for (const x of all) {
    if (x.n in until ? x.t > until[x.n] : !now.length || x.t > soon) out.push({ ...x, src: x.e ? 'near' : 'plan' });
    else if (past && x.t < first - 2) out.push({ ...x, src: 'plan' });
  }
  return now.length ? out.sort((a, b) => a.t - b.t) : out;
}
function ask(A, k, get, done) { // A에 받는 중(wait), 결과, 실패(null)를 적어 두고 같은 요청을 거듭하지 않습니다
  const run = n => get().then(v => {
    A.set(k, v); if (v) done?.(v); if (v || !n) redraw();
    if (!v && n < 5) setTimeout(run, 61e3 * 2 ** n, n + 1); // 못 받으면 어림값을 보여 주면서 1, 2, 4, 8, 16분 뒤 조용히 다시 받습니다
  });
  if (!A.has(k)) { A.set(k, 'wait'); run(0); }
  return A.get(k);
}
function want(L, t) { // 시간표가 없거나 그 시각을 덮지 못하면 받아 옵니다. 받는 중이면 true
  if (L.gtx || S.mode !== 'go') return false; // 도착 기준과 막차는 back()이 받아 둔 시간표를 씁니다
  const ok = v => v && v !== 'wait' && t >= v.from && v.list.filter(x => x.t >= t).length > 2;
  if (ok(L.tt)) return false;
  const A = L.asked ||= new Map(), old = [...A.values()].find(ok);
  if (old) { L.tt = old; return false; } // 시각을 바꿨다가 되돌리면 받아 둔 시간표를 다시 씁니다
  const v = ask(A, Math.floor(t / 30), () => TT.plan(L.s, t).then(v => v?.list.some(x => x.t >= t - 1) ? v : null), v => { L.tt = v; });
  if (v && v !== 'wait') L.tt = v; else if (L.tt && t < L.tt.from) L.tt = null; // 다른 시각대의 시간표로 계산하지 않습니다
  return v === 'wait';
}
const rideOf = (L, x) => x?.r ?? L.ride; // 그 차를 타고 가는 시간(분). 완행과 급행이 섞인 노선은 열차마다 다릅니다
const headway = L => L.c === 'gtx' ? 10 : L.sub ? 6 : 15; // 자료가 없을 때 어림하는 배차 간격
function plan(rk, st, t) { // st에서 t에 떠났을 때의 구간별 시각. wait: 시간표를 받는 중인 첫 구간. 그 뒤 시각은 임시값이라 화면에 내지 않습니다
  const r = R[rk], segs = [], times = Array(r.nodes.length).fill(null); let wait = Infinity;
  if (st.f < .04) times[st.leg] = t;
  for (let i = st.leg; i < r.legs.length; i++) {
    const L = r.legs[i], f = i === st.leg ? st.f : 0, o = { i, start: t };
    if (L.k === 'walk') t += L.min * (1 - f);
    else if (f > 0) { o.riding = true; o.dep = t - f * L.ride; t += L.ride * (1 - f); }
    else {
      const w = want(L, t); o.up = known(L).filter(x => x.t >= t - .25).slice(0, 4);
      const end = x => x.t + rideOf(L, x); o.up = o.up.slice(o.up.reduce((a, x, k) => end(x) < end(o.up[a]) - .5 ? k : a, 0)); // 먼저 온 완행보다 뒤의 급행이 일찍 닿으면 급행을 탑니다
      if (i === 1 && L.tt && S.mode === 'go' && canMove(r)) nearer(rk);
      if (w && !o.up.length && wait > i) wait = i;
      if (o.up.length) { o.dep = Math.max(t, o.up[0].t); o.src = o.up[0].src; o.name = o.up[0].n; }
      else { // 자료가 없을 때만 어림합니다. 낮 05:30~24:30 운행으로 봅니다
        const d = mod(t, 1440); o.src = 'guess'; o.hw = headway(L); o.dep = t + (d < 330 && d > 30 ? 330 - d : o.hw / 2); o.name = L.names[0];
      }
      t = o.dep + rideOf(L, o.up[0]);
    }
    o.end = t; segs.push(o); times[i + 1] = t;
  }
  return { segs, times, arr: t, wait };
}
const leave = (rk, e) => { const o = e.segs.find(o => isRide(R[rk].legs[o.i])); return o && !o.riding && o.dep - o.start > 40 ? e.segs[0].start + o.dep - o.start : null; }; // 첫차까지 멀면 집에서 나설 시각

// ---------- 도착 시각 기준과 막차: 끝에서부터 거꾸로, 그때까지 닿는 가장 늦은 차를 고릅니다
function back(rk, by) {
  const legs = R[rk].legs; let t = by;
  for (const L of legs.slice().reverse()) {
    if (L.k === 'walk') { t -= L.min; continue; }
    const last = t - L.ride; L.bk = null;
    if (!L.gtx) {
      const v = ask(L.early ||= new Map(), Math.ceil(last), () => TT.before(L.s, last)); if (v === 'wait') return { t, wait: true };
      L.bk = v;
    }
    const by = t, up = planned(L).filter(x => x.t + rideOf(L, x) <= by + .25), hw = headway(L);
    if (up.length) t = Math.min(by - rideOf(L, up.at(-1)), up.at(-1).t);
    else { const d = mod(last - hw / 2, 1440); t = last - hw / 2 - (d > 30 && d < 330 ? d - 30 : 0); }
  }
  return { t, wait: false };
}
function goal() { // 도착 기준: 고른 시각. 막차: 새벽 4시까지 닿는 마지막 차
  const n = TT.now(); if (S.mode === 'arr') return clock();
  if (!S.tom && n < 240 && Object.keys(R).map(k => back(k, 240)).some(x => x.wait || x.t >= n - 1)) return 240; // 자정이 지났어도 아직 막차가 남아 있으면 그 차를 찾습니다
  return 1680 + (S.tom ? 1440 : 0);
}

// ---------- 내 위치와 경로 맞추기
const poly = (r, i) => [r.nodes[i].p, ...(r.legs[i].via || []), r.nodes[i + 1].p];
function track(L, r, i) { return L.track ||= (P => ({ P, ls: P.slice(1).map((p, j) => Math.hypot(p[0] - P[j][0], p[1] - P[j][1])) }))(poly(r, i).map(XY)); } // 구간 모양은 바뀌지 않아 한 번만 잽니다
function locate(rk, lat, lon) { // 그 지점에서 가장 가까운 구간과 진행 비율
  const r = R[rk], n = r.legs.length, q = XY([lat, lon]); if (km([lat, lon], r.nodes[n].p) < .12) return { d: 0, leg: n, f: 0 };
  let best = { d: 1e9 };
  r.legs.forEach((L, i) => {
    const { P, ls } = track(L, r, i), tot = sum(ls); let acc = 0;
    for (let j = 1; j < P.length; j++) {
      const a = P[j - 1], dx = P[j][0] - a[0], dy = P[j][1] - a[1], l = ls[j - 1], u = l ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (l * l))) : 0, d = Math.hypot(q[0] - a[0] - u * dx, q[1] - a[1] - u * dy);
      if (d < best.d - .02) best = { d, leg: i, f: tot ? (acc + u * l) / tot : 0 };
      acc += l;
    }
  });
  return best;
}
function posOf(rk, st) { // locate의 반대: 진행 비율을 지도 위 좌표로
  const r = R[rk]; if (st.leg >= r.legs.length) return r.nodes.at(-1).p;
  const { P, ls } = track(r.legs[st.leg], r, st.leg); let need = st.f * sum(ls), j = 1;
  while (j < P.length - 1 && need > ls[j - 1]) need -= ls[j++ - 1];
  const u = ls[j - 1] ? Math.min(1, need / ls[j - 1]) : 0, [x, y] = [0, 1].map(k => P[j - 1][k] + u * (P[j][k] - P[j - 1][k])); return [y / 110.95, x / 88.3];
}
function stateOf(rk) { // 이 경로에서 지금 어디까지 왔는지
  const r = R[rk], n = r.legs.length;
  if (!live()) return { leg: 0, f: 0 };
  if (!gps) return { leg: Math.min(S.man.leg, n), f: 0, man: true };
  const age = (Date.now() - gps.at) / 6e4, m = mem?.rk === rk ? mem : null, L = m && r.legs[m.leg];
  if (L?.sub && age > .75) { // 지하에서 신호가 끊기면 마지막 위치에서 열차 속도로 이어 갑니다. 버스는 막힐 수 있어 마지막 위치에 둡니다
    const f = m.riding ? m.f + age / L.ride : m.dep && TT.now() > m.dep ? (TT.now() - m.dep) / L.ride : 0;
    if (f > 0) return { leg: m.leg, f: Math.min(.98, Math.max(.01, f)), est: true, d: 0 };
  }
  const b = locate(rk, gps.lat, gps.lon);
  if (b.d > Math.max(.4, gps.acc / 1000 * 1.5)) return { leg: 0, f: 0, off: b.d };
  if (!isRide(r.legs[b.leg])) return b;
  const on = m?.riding && m.leg === b.leg, near = km([gps.lat, gps.lon], r.nodes[b.leg].p), fast = gps.v > 3;
  if (!on && !fast && (near < .15 || b.f < .04)) return { leg: b.leg, f: 0, d: b.d }; // 정류장에서 기다리는 중
  if (b.f > .985) return { leg: b.leg + 1, f: 0, d: b.d };
  return { leg: b.leg, f: Math.max(.01, b.f), d: b.d, riding: true };
}
function remember(rk, st, exp) {
  if (st.est || st.off) return;
  mem = gps && isRide(R[rk].legs[st.leg]) ? { rk, leg: st.leg, f: st.f, riding: st.f > 0, dep: exp.segs[0]?.dep } : null;
}
