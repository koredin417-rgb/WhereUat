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
  const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  return { color: c, ink: r * .299 + g * .587 + b * .114 > 165 ? '#1a2230' : '#ffffff' };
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
const S = { route: null, open: false, at: '', man: { leg: 0, f: 0 } };
const live = () => !S.at;
function t0() { const n = TT.now(); if (!S.at) return n; const [h, m] = S.at.split(':').map(Number), t = h * 60 + m; return t < n - 1 ? t + 1440 : t; }
function known(L, past) { // 이 구간에 대해 아는 출발 시각 전부
  const out = []; let lim = -1e9;
  if (live() && L.live && TT.now() - L.live.at < 3) { out.push(...L.live.list.map(x => ({ ...x, src: 'live' }))); lim = out.at(-1).t + 1.5; }
  for (const x of L.gtx || L.tt?.list || []) if (x.t > lim) out.push({ ...x, src: x.e ? 'near' : 'plan' });
  if (past && lim > 0) for (const x of L.gtx || L.tt?.list || []) if (x.t < out[0]?.t - 2) out.unshift({ ...x, src: 'plan' });
  return out;
}
let soon = 0;
const redraw = () => { clearTimeout(soon); soon = setTimeout(render, 60); };
function want(L, t) { // 시간표가 없거나 그 시각을 덮지 못하면 받아 옵니다
  if (L.gtx || L.tt && t >= L.tt.from && L.tt.list.filter(x => x.t >= t).length > 2) return;
  const b = Math.floor(t / 30); L.asked ||= new Map(); if (L.asked.has(b)) { const v = L.asked.get(b); if (v) L.tt = v; return; } L.asked.set(b, null); // 시각을 바꿨다가 되돌리면 받아 둔 시간표를 다시 씁니다
  L.loading = true; TT.plan(L.s, t).then(v => { L.loading = false; if (v && v.list.some(x => x.t >= t - 1)) { L.asked.set(b, v); L.tt = v; } redraw(); });
}
function plan(rk, st, t) {
  const r = R[rk], segs = [], times = Array(r.nodes.length).fill(null); if (st.f < .04) times[st.leg] = t;
  for (let i = st.leg; i < r.legs.length; i++) {
    const L = r.legs[i], f = i === st.leg ? st.f : 0, o = { i, start: t };
    if (L.k === 'walk') t += L.min * (1 - f);
    else if (f > 0) { o.riding = true; o.dep = t - f * L.ride; t += L.ride * (1 - f); }
    else {
      want(L, t); o.up = known(L).filter(x => x.t >= t - .25).slice(0, 4);
      if (o.up.length) { o.dep = Math.max(t, o.up[0].t); o.src = o.up[0].src; o.name = o.up[0].n; }
      else { // 자료가 없을 때만 어림합니다. 낮 05:30~24:00 운행으로 봅니다.
        const d = ((t % 1440) + 1440) % 1440, first = d < 330 && d > 30 ? 330 - d : 0; o.src = 'guess'; o.hw = L.c === 'gtx' ? 10 : L.sub ? 6 : 15; o.dep = t + (first || o.hw / 2); o.name = L.names[0];
      }
      t = o.dep + L.ride;
    }
    o.end = t; segs.push(o); times[i + 1] = t;
  }
  return { segs, times, arr: t };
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
let gps = null, gpsMsg = '', mem = null; // mem: 지금 타고 있거나 기다리는 구간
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
const how = s => s === 'live' ? '<span class="how live">실시간</span>' : s === 'plan' ? '<span class="how">시간표</span>' : s === 'near' ? '<span class="how">시간표로 추정</span>' : '<span class="how">어림</span>';
const when = (t, base) => { const d = t - base; return live() && d < 60 ? (d < 1 ? '곧 도착' : Math.floor(d) + '분 뒤') : fmt(t); };
const stopName = L => L.s.from.replace(/\(.*?\)/g, '') + (L.sub ? '역' : '').replace(/^역$/, /역$/.test(L.s.from) ? '' : '역');
const leave = (rk, e) => { const i = e.segs.findIndex(o => R[rk].legs[o.i].k === 'ride'), o = e.segs[i]; return o && !o.riding && o.dep - o.start > 40 ? e.segs[0].start + o.dep - o.start : null; }; // 첫차까지 멀면 집에서 나설 시각을 알려 줍니다
function strip(rk, exp) {
  const lv = leave(rk, exp), cut = lv == null ? 0 : lv - exp.segs[0].start; let once = cut;
  return '<div class="strip" aria-hidden="true">' + exp.segs.map(o => {
    const L = R[rk].legs[o.i], tot = exp.arr - exp.segs[0].start - cut || 1, cell = (m, c, st = '') => m < .5 ? '' : `<span class="${c}" style="flex:${m.toFixed(1)} 1 0;${st}">${m / tot > .07 && c !== 'q' ? Math.round(m) + '분' : ''}</span>`;
    return L.k === 'walk' ? cell(o.end - o.start, 'w') : cell(o.riding ? 0 : o.dep - o.start - (once && (once = 0, cut)), 'q') + cell(o.riding ? o.end - o.start : L.ride, 'r', cv(L));
  }).join('') + '</div>';
}
function drawList(res, rk, fast, t) {
  const L = $('list');
  if (busy) return L.innerHTML = '<div class="msg"><p>경로를 찾는 중입니다.</p></div>';
  if (err || !Object.keys(R).length) return L.innerHTML = `<div class="msg"><p>${esc(err || '출발지와 도착지를 고르면 경로가 나옵니다.')}</p><button class="btn" data-act="find">다시 찾기</button></div>`;
  const ks = Object.keys(R).sort((a, b) => res[a].exp.arr - res[b].exp.arr);
  L.innerHTML = ks.map(k => {
    const r = R[k], e = res[k].exp, rides = e.segs.filter(o => r.legs[o.i].k === 'ride'), lv = leave(k, e), foot = e.segs.filter(o => r.legs[o.i].k === 'walk').reduce((s, o) => s + o.end - o.start, 0), n = r.legs.filter(l => l.k === 'ride').length;
    return `<button class="rt" data-r="${k}"><span class="hd"><strong>${dur(e.arr - (lv ?? t))}</strong><span>${lv == null ? '' : fmt(lv) + ' 출발, '}${fmt(e.arr)} 도착</span>${k === fast && ks.length > 1 ? '<span class="fast">가장 빠름</span>' : ''}</span>${strip(k, e)}<ul class="rides">${rides.map(o => { const l = r.legs[o.i]; return `<li><span class="badge" style="${cv(l)}">${esc(o.name || l.names[0])}</span><span class="st">${esc(stopName(l))}</span><span class="nx">${o.riding ? '타고 있음' : when(o.dep, t) + how(o.src)}</span></li>`; }).join('')}</ul><span class="ft">${r.pay ? `<span>${r.pay.toLocaleString()}원</span>` : ''}${n > 1 ? `<span>환승 ${n - 1}번</span>` : ''}<span>걷기 ${dur(foot)}</span></span></button>`;
  }).join('');
}
function board(L, o, t) { // 못 타는 차 하나와 탈 수 있는 차들
  const miss = known(L).filter(x => x.t < o.start - .25 && x.t >= t).at(-1), items = [...(miss ? [{ ...miss, miss: 1 }] : []), ...(o.up || [])].slice(0, 4);
  return items.length ? `<ul class="deps">${items.map((x, i) => { const go = x === o.up?.[0]; return `<li class="${x.miss ? 'miss' : go ? 'go' : ''}">${fmt(x.t)}<small>${x.miss ? '못 타요' : go ? (x.t - o.start < 1 ? '바로 탑승' : dur(x.t - o.start) + ' 기다림') : '놓치면 +' + dur(x.t - o.up[0].t)}</small>${L.names.length > 1 ? `<small>${esc(x.n)}</small>` : ''}${x.src === 'live' ? '<small class="lv">실시간</small>' : ''}</li>`; }).join('')}</ul>` : '';
}
function drawDetail(rk, st, exp, t) {
  const r = R[rk], done = st.leg >= r.legs.length, D = $('detail'), opened = [...D.querySelectorAll('details[open]')].map(d => d.dataset.i);
  const nx = exp.segs.find(o => r.legs[o.i].k === 'ride' && !o.riding), cur = r.legs[st.leg], ridingNow = exp.segs[0]?.riding;
  let card = '';
  if (ridingNow) card = `<div class="nextcar"><div class="h"><span class="badge" style="${cv(cur)}">${esc(cur.names[0])}</span><h2>타고 가는 중</h2></div><div class="b"><p class="go">${esc(r.nodes[st.leg + 1].n)}에서 내리세요. ${dur(exp.segs[0].end - t)} 남았습니다.</p>${st.est ? '<p>위치 신호가 없어 열차 속도로 추정하고 있습니다.</p>' : ''}</div></div>`;
  if (nx) {
    const L = r.legs[nx.i], slack = nx.dep - nx.start, first = nx.i === st.leg + 1 && r.legs[st.leg]?.k === 'walk' && st.f < .04;
    const tip = nx.src === 'guess' ? `${L.loading ? '시간표를 불러오는 중입니다.' : `이 노선은 시간표 자료가 없어 ${nx.hw}분 간격으로 어림했습니다.`}` : nx.i === st.leg ? `${when(nx.dep, t)} ${esc(nx.name)} 출발` : first ? (slack >= 1 ? `${fmt(nx.dep - (nx.start - t))}까지 출발하면 ${fmt(nx.dep)} 차를 탑니다.` : `지금 바로 나서야 ${fmt(nx.dep)} 차를 탑니다.`) : `${fmt(nx.start)}에 도착해 ${fmt(nx.dep)} 차를 탑니다.`;
    card += `<div class="nextcar"><div class="h"><span class="badge" style="${cv(L)}">${esc(nx.name || L.names[0])}</span><h2>${esc(r.nodes[nx.i].n)}</h2></div><div class="b"><p class="go">${tip}${nx.src === 'guess' ? '' : how(nx.src)}</p>${board(L, nx, t)}</div></div>`;
  }
  let h = '';
  r.nodes.forEach((n, i) => {
    const past = i < st.leg || i === st.leg && st.f >= .04 && !done, here = i === st.leg && st.f < .04 && !st.off && live(), tm = exp.times[i];
    h += `<li class="node${past ? ' past' : ''}"><time>${tm == null ? '' : fmt(tm)}</time><div class="rail"></div><div><b>${esc(n.n)}</b>${here ? '<span class="here">현재 위치</span>' : ''}</div></li>`;
    const L = r.legs[i]; if (!L) return;
    const o = exp.segs.find(s => s.i === i), on = i === st.leg && st.f >= .04 ? `<span class="here">${st.est ? '추정 위치' : '현재 위치'}</span>` : '';
    let b;
    if (L.k === 'walk') b = `${L.m ? `${L.m}m 걷기` : '갈아타기'} ${dur(o ? o.end - o.start : L.min)}${on}${L.deep ? '<br><small>깊은 GTX 승강장까지 오르내리는 시간을 넣었습니다</small>' : L.guess ? '<br><small>직선거리로 어림한 시간입니다</small>' : ''}`;
    else {
      const mid = (L.stops || []).slice(1, -1);
      b = `<span class="badge" style="${cv(L)}">${esc(L.names.join(', '))}</span>${on}<p>${o && !o.riding ? `${fmt(o.dep)} 출발${how(o.src)} ` : ''}${dur(o?.riding ? o.end - o.start : L.ride)} ${o?.riding ? '남음' : '이동'}</p>${mid.length ? `<details data-i="${i}"${opened.includes('' + i) ? ' open' : ''}><summary>${mid.length + 1}개 ${L.sub ? '역' : '정류장'} 이동</summary>${mid.map(esc).join('<br>')}</details>` : ''}${o && nx && o !== nx && !o.riding && o.src !== 'guess' ? board(L, o, t) : ''}`;
    }
    h += `<li class="leg${L.k === 'walk' ? ' w' : ''}${i < st.leg ? ' past' : ''}" style="${L.color ? cv(L) : ''}"><time></time><div class="rail"></div><div>${b}${!gps && live() && i >= st.leg && !(i === r.legs.length) ? `<button class="at" data-n="${i + 1}">${esc(r.nodes[i + 1].n)}까지 왔어요</button>` : ''}</div></li>`;
  });
  D.innerHTML = `<button class="back" data-act="back">← 경로 목록</button><div class="sum"><div><strong>${done ? '도착' : fmt(exp.arr)}</strong><p>${done ? esc(END.n) + '에 도착했습니다' : `${esc(END.n)} ${leave(rk, exp) == null ? `도착까지 ${dur(exp.arr - t)}` : `도착, ${fmt(leave(rk, exp))}에 출발하세요`}`}</p></div></div>${strip(rk, exp)}${card}<ol id="tl">${h}</ol><div class="acts">${!gps && S.man.leg ? '<button class="btn" data-n="0">처음부터 다시</button>' : ''}${V?.url ? `<a class="btn" href="${esc(V.url)}" target="_blank" rel="noopener">카카오맵에서 보기</a>` : ''}</div>`;
}
function drawGeo(st) {
  const g = $('geo'); if (!live()) return g.innerHTML = '';
  if (!gps) return g.innerHTML = gpsMsg ? `<span>${esc(gpsMsg)}</span><button class="btn" data-act="gps">다시 시도</button>` : '';
  g.innerHTML = st?.off ? `<span>지금 위치가 이 경로에서 ${st.off < 10 ? st.off.toFixed(1) : Math.round(st.off)}km 떨어져 있어 출발지 기준으로 계산합니다.</span><button class="btn" data-act="fromhere">현재 위치에서 출발</button>` : '';
}
function render() {
  if (TT.day0() !== today) build();
  TT.ready().then(c => { $('rt').textContent = c.bus && c.subway ? '' : `${[!c.bus && '버스', !c.subway && '지하철'].filter(Boolean).join('와 ')} 실시간 도착은 아직 연결되지 않아 시간표로 보여 줍니다.`; });
  $('tS').textContent = START.n; $('tE').textContent = END.n; const t = t0();
  $('whenb').textContent = S.at ? `${t >= 1440 ? '내일' : '오늘'} ${S.at} 출발` : '지금 출발';
  const ks = Object.keys(R), res = {}; for (const k of ks) { const st = stateOf(k); res[k] = { st, exp: plan(k, st, t) }; }
  if (!ks.length) { LIVE = null; $('detail').hidden = true; $('list').hidden = false; drawList(res); drawGeo(); return window.kk?.sync(); }
  const fast = ks.slice().sort((a, b) => res[a].exp.arr - res[b].exp.arr)[0], rk = R[S.route] ? S.route : fast, { st, exp } = res[rk];
  if (S.route) remember(rk, st, exp); else mem = null;
  LIVE = { rk, st, exp, t0: t, done: st.leg >= R[rk].legs.length };
  const open = S.open && !!R[S.route]; $('list').hidden = open; $('detail').hidden = !open;
  if (open) drawDetail(rk, st, exp, t); else drawList(res, rk, fast, t);
  drawGeo(st); window.kk?.sync();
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
$('whenb').onclick = () => { const h = $('whenbox').hidden = !$('whenbox').hidden; $('whenb').setAttribute('aria-expanded', !h); if (!h && !S.at) $('at').value = fmt(TT.now()); };
$('at').oninput = e => { S.at = e.target.value; render(); };
$('now').onclick = () => { S.at = ''; $('whenbox').hidden = true; $('whenb').setAttribute('aria-expanded', false); render(); };
$('panel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const a = b.dataset.act;
  if (b.dataset.r) { S.route = b.dataset.r; S.open = true; render(); window.kk?.fit(); if (innerWidth >= 900) $('panel').scrollTop = 0; else $('maps').scrollIntoView({ block: 'start' }); }
  else if (b.dataset.n) { S.man = { leg: +b.dataset.n, f: 0 }; render(); }
  else if (a === 'back') { S.open = false; render(); }
  else if (a === 'find') find(true);
  else if (a === 'gps') startGps();
  else if (a === 'fromhere') setTrip({ n: '현재 위치', a: '', p: [gps.lat, gps.lon] }, trip.end);
});

// ---------- 장소 검색
let ew = 'start', typing = 0, seq = 0;
function places(title, list, clear) {
  if (!list.length) return; const h = document.createElement('h3'); h.append(title);
  if (clear) { const b = document.createElement('button'); b.textContent = '모두 지우기'; b.onclick = () => { store(RK, []); suggest(); }; h.append(b); } $('pr').append(h);
  for (const x of list) { const b = document.createElement('button'), m = document.createElement('small'); b.className = 'pl'; b.textContent = x.n; m.textContent = x.a || ''; b.append(m); b.onclick = () => { $('find').close(); setPlace(ew, x); }; $('pr').append(b); }
}
function suggest() { $('pr').replaceChildren(); $('pm').textContent = ''; places('저장된 장소', [HOME, DEST]); places('최근 검색', load(RK, []).map(okP).filter(x => x && x.n !== HOME.n && x.n !== DEST.n), true); }
function search() {
  const q = $('pq').value.trim(), my = ++seq; if (!q) return suggest();
  if (!window.kk?.search) { $('pr').replaceChildren(); $('pm').textContent = '지금은 장소 검색을 쓸 수 없습니다. 지도에서 선택해 주세요.'; return; }
  kk.search(q, (r, bad) => { if (my !== seq) return; $('pr').replaceChildren(); $('pm').textContent = r.length ? '' : bad ? '검색하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' : '결과가 없습니다. 다른 이름이나 도로명 주소로 찾아보세요.'; places('검색 결과', r); });
}
document.querySelectorAll('.field').forEach(b => b.onclick = () => { ew = b.dataset.w; $('findt').textContent = ew === 'start' ? '출발' : '도착'; $('pq').value = ''; suggest(); $('find').showModal(); $('pq').focus(); });
$('pq').oninput = () => { clearTimeout(typing); typing = setTimeout(search, 250); };
$('pf').onsubmit = e => { e.preventDefault(); clearTimeout(typing); search(); };
$('pclose').onclick = () => $('find').close();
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
function startGps() {
  if (!navigator.geolocation) { gpsMsg = '이 브라우저는 위치 기능이 없습니다.'; return render(); }
  if (watch != null) navigator.geolocation.clearWatch(watch); gpsMsg = '';
  watch = navigator.geolocation.watchPosition(p => onFix(p.coords), e => { if (e.code === 1) { gps = null; gpsMsg = '위치 권한이 꺼져 있어 출발지 기준으로 계산합니다.'; } else if (!gps) gpsMsg = '위치를 잡지 못했습니다.'; redraw(); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
find(); startGps(); setInterval(render, 10000); setTimeout(poll, 4000); setInterval(poll, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); poll(); } });
