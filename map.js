// 경로, 차량, 가족을 한 지도에 그립니다. 카카오맵이 안 열리면 같은 화면을 OpenStreetMap(Leaflet)으로 그립니다.
(() => {
const opened = () => { const b = $('boot'), a = b && MO.play(b, [{ opacity: 1 }, { opacity: 0 }], 180); if (a) a.onfinish = () => b.remove(); else b?.remove(); }; // 지도를 받는 동안만 보이던 로고를 거둡니다
let up = false, alt = false; // up: 지도가 열림, alt: 대체 지도를 받는 중
const key = window.APP_CONFIG?.kakaoKey;
if (!key || location.protocol === 'file:') osm();
else {
  const s = document.createElement('script'); s.src = 'https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey=' + encodeURIComponent(key);
  s.onload = () => { try { kakao.maps.load(() => init(kakao.maps)); } catch (e) { console.error(e); osm(); } };
  s.onerror = osm; setTimeout(osm, 12000); // 카카오가 답하지 않을 때도 빈 화면으로 두지 않습니다
  document.head.append(s);
}
function osm() {
  if (up || alt) return; alt = true;
  const B = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/', c = document.createElement('link'), j = document.createElement('script');
  c.rel = 'stylesheet'; c.href = B + 'leaflet.min.css'; j.src = B + 'leaflet.min.js';
  j.onload = () => { if (up) return; $('mapsrc').textContent = '(지금 배경은 OpenStreetMap)'; init(shim(window.L)); };
  j.onerror = () => { if (up) return; opened(); $('hint').hidden = false; $('hint').firstElementChild.textContent = '지도를 받지 못했습니다. 인터넷 연결을 확인해 주세요.'; };
  document.head.append(c, j);
}
function shim(L) { // 아래에서 쓰는 카카오 API만큼만 맞춥니다
  const ll = (a, b) => { const p = L.latLng(a, b); p.getLat = () => p.lat; p.getLng = () => p.lng; return p; };
  class Base { setMap(m) { m ? this.o.addTo(m.m) : this.o.remove(); } }
  return {
    LatLng: function (a, b) { return ll(a, b); },
    Map: class {
      constructor(e, o) { this.m = L.map(e, { zoomControl: false, center: o.center, zoom: 19 - o.level }); this.m.attributionControl.setPosition('bottomleft'); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(this.m); }
      getLevel() { return 19 - this.m.getZoom(); } setLevel(l) { this.m.setZoom(19 - l, { animate: false }); } setCenter(p) { this.m.setView(p, this.m.getZoom(), { animate: false }); } panTo(p) { this.m.panTo(p); } getProjection() { return { containerPointFromCoords: p => this.m.latLngToContainerPoint(p) }; } panBy(x, y) { this.m.panBy([x, y], { animate: false }); } relayout() { this.m.invalidateSize(); }
      setBounds(b, t, r, d, l) { this.m.fitBounds(b.b, { paddingTopLeft: [l, t], paddingBottomRight: [r, d], animate: false }); } getBounds() { const b = this.m.getBounds(), g = p => ll(p.lat, p.lng); return { contain: p => b.contains(p), getSouthWest: () => g(b.getSouthWest()), getNorthEast: () => g(b.getNorthEast()) }; } getCenter() { const c = this.m.getCenter(); return ll(c.lat, c.lng); }
    },
    Polyline: class extends Base { constructor(o) { super(); this.o = L.polyline(o.path, { weight: o.strokeWeight, color: o.strokeColor, opacity: o.strokeOpacity, dashArray: o.strokeStyle === 'shortdash' ? '6 6' : null, interactive: false }); if (o.map) this.setMap(o.map); } setPath(p) { this.o.setLatLngs(p); } },
    CustomOverlay: class extends Base { constructor(o) { super(); const w = document.createElement('div'); w.style.cssText = `width:max-content;transform:translate(${-(o.xAnchor ?? .5) * 100}%,${-(o.yAnchor ?? .5) * 100}%)`; w.append(o.content); this.o = L.marker(o.position || [37.5, 127], { icon: L.divIcon({ className: '', html: w, iconSize: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: (o.zIndex || 0) * 1000 }); if (o.map) this.setMap(o.map); } setPosition(p) { this.o.setLatLng(p); } setZIndex(z) { this.o.setZIndexOffset(z * 1000); } },
    LatLngBounds: class { constructor() { this.b = L.latLngBounds([]); } extend(p) { this.b.extend(p); } },
    event: { addListener(m, t, f) { m.m.on(t === 'zoom_changed' ? 'zoomend' : t, e => f(e.latlng ? { latLng: ll(e.latlng.lat, e.latlng.lng) } : e)); } }
  };
}
function init(K) {
if (up) return; up = true;
const LL = p => new K.LatLng(p[0], p[1]), box = $('kmap');
const el = (cls, html) => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html || ''; return e; };
function make(id, level) {
  const m = new K.Map($(id), { center: LL([37.47, 126.92]), level }), far = () => $(id).classList.toggle('far', m.getLevel() > 8);
  new ResizeObserver(() => m.relayout()).observe($(id)); K.event.addListener(m, 'zoom_changed', far); far(); return m;
}
const map = make('kmap', 10), calm = MO.calm, phone = PHONE;

// ---------- 노선
let shapes = [], drawn = null; // drawn: 지금 그려져 있는 경로
function draw() {
  const r = R[LIVE?.rk]; if (drawn === r) return;
  drawn = r; shapes.forEach(x => x.setMap(null)); shapes = []; if (!r) return;
  const mine = shapes, parts = []; let far = 0; // parts: 구간마다 { l: 선들, pts, at: 점마다 출발지부터의 거리(km) }
  const line = (path, strokeWeight, strokeColor, strokeStyle = 'solid') => { const x = new K.Polyline({ path, strokeWeight, strokeColor, strokeOpacity: 1, strokeStyle }); parts.at(-1).l.push(x); shapes.push(x); };
  r.legs.forEach((L, i) => {
    const pts = poly(r, i), path = pts.map(LL); parts.push({ l: [], path, pts, at: pts.map((p, k) => k ? far += km(p, pts[k - 1]) : far) }); if (!isRide(L)) return line(path, 4, '#2b7fe8', 'shortdash');
    line(path, 11, '#ffffff'); line(path, 7, L.color);
  });
  r.nodes.forEach((q, i) => {
    const last = i === r.nodes.length - 1, end = !i || last, content = end ? el(last ? 'kn e' : 'kn s', last ? '도착' : '출발') : el('ks');
    if (!end) content.style.setProperty('--c', r.legs[i].color || r.legs[i - 1].color || '#1a2230');
    shapes.push(new K.CustomOverlay({ map, position: LL(q.p), content, yAnchor: end ? 1 : .5, zIndex: end ? 5 : 3 })); if (end) MO.pop(content);
  });
  const all = p => p.l.forEach(x => { if (p.cut) x.setPath(p.path); x.setMap(map); }), t0 = performance.now(); if (calm.matches || !far || !parts[0].l[0]?.setPath) return parts.forEach(all);
  const grow = now => { // 선이 출발지에서 도착지로 0.7초 동안 뻗어 갑니다
    if (shapes !== mine) return; const u = Math.min(1, Math.max(0, now - t0) / 700), to = far * (1 - (1 - u) ** 2);
    while (parts.length && (u === 1 || parts[0].at.at(-1) <= to)) all(parts.shift());
    const p = parts[0]; if (!p) return; const k = p.at.findIndex(d => d > to);
    if (k > 0) { const a = p.pts[k - 1], b = p.pts[k], v = (to - p.at[k - 1]) / (p.at[k] - p.at[k - 1] || 1), path = [...p.path.slice(0, k), LL([0, 1].map(i => a[i] + v * (b[i] - a[i])))]; for (const x of p.l) { x.setPath(path); if (!p.cut) x.setMap(map); } p.cut = true; }
    requestAnimationFrame(grow);
  };
  requestAnimationFrame(grow);
}

// ---------- 보이는 범위
let follow = false; // 내 위치 따라가기
let auto = true; // 사용자가 지도를 움직이기 전까지는 크기가 바뀔 때 범위를 다시 맞춥니다
let wide = true, near = false; // wide: 전체 경로로 보기, near: 곧 탈 차에 맞춰 둠
let flight = 0; // 옮겨 가는 중. 다른 데로 옮기거나 지도를 만지면 그만둡니다
function glide(p, level, then) { // 보던 곳에서 이어서 그곳으로 미끄러져 갑니다. 5km 넘게 멀면 바로
  clearTimeout(flight); const c = map.getCenter(), land = () => { if (level && map.getLevel() !== level) map.setLevel(level); map.setCenter(LL(p)); then?.(); };
  if (calm.matches || km([c.getLat(), c.getLng()], p) >= 5) return land(); map.panTo(LL(p)); flight = setTimeout(land, 420);
}
function fit(m, pts, pad = [92, 64, 60, 24], exact) {
  clearTimeout(flight);
  if (!pts.length) return;
  if (pts.every(p => km(p, pts[0]) < .05)) { m.setLevel(4); return m.setCenter(LL(pts[0])); }
  const b = new K.LatLngBounds(); pts.forEach(p => b.extend(LL(p)));
  const k = exact ? 1 : Math.min(1, box.clientHeight * .62 / (pad[0] + pad[2]), box.clientWidth * .5 / (pad[1] + pad[3])); // 지도가 작으면 여백도 줄입니다
  m.setBounds(b, ...pad.map(v => Math.round(v * k)));
}
function fitFam() { // 경로를 찾지 않을 때: 가족이 다 보이게, 아직 아무도 없으면 내 위치로
  if (seen().length) { seeAll(); auto = true; } else if (gps) { map.setLevel(5); map.setCenter(LL([gps.lat, gps.lon])); }
}
const cover = () => phone.matches && $('app').dataset.tab === 'route' ? [[84, 64, $('sheet').offsetHeight + 52, 30], true] : []; // 휴대폰 경로 탭: 위의 한 줄과 아래 카드에 가리지 않게
function fitRoute() { if (!S.on) return fitFam(); auto = true; const r = R[LIVE?.rk]; fit(map, r ? r.legs.flatMap((L, i) => poly(r, i)) : [START.p, END.p], ...cover()); }
function area() { // 곧 탈 차가 오고 있으면 정류장과 그 차들이 들어오는 범위
  const now = TT.now(), l = cars.filter(c => c.next && !c.me && c.way && !c.idle && c.t - now < 75); if (!l.some(c => c.mine && c.t - now < 40)) return null;
  const stop = l[0].L.s.fp, me = myPos(LIVE); return [stop, ...l.map(c => c.at), ...(km(me, stop) < 5 ? [me] : [])];
}
function refit() { // 노선을 고르면 곧 탈 차가 보이게 맞추고, 전체 경로를 누르면 넓게 봅니다
  const a = !wide && area(); near = !!a; if (!a) return fitRoute();
  auto = true; fit(map, a, ...cover()); if (map.getLevel() < 4) map.setLevel(4);
}
let late = 0; // 이때까지는 늦게 온 가족도 보이게 다시 맞춥니다. 지도를 만지면 0
let panned = null; // 따라가며 마지막으로 옮긴 곳
function setFollow(v) { follow = v; panned = null; $('locme').setAttribute('aria-pressed', v); }
for (const e of ['pointerdown', 'wheel']) box.addEventListener(e, () => { auto = false; late = 0; clearTimeout(flight); }, { capture: true, passive: true });
let resized = 0; const sized = new ResizeObserver(() => { clearTimeout(resized); resized = setTimeout(() => { if (auto && !follow && box.clientHeight > 160 && (S.on || !phone.matches)) refit(); }, 260); }); sized.observe(box); sized.observe($('sheet')); // 아래 카드가 커지거나 작아져도 다시 맞춥니다

// ---------- 내 위치
const meE = el('kme'), meO = new K.CustomOverlay({ position: LL(START.p), content: meE, zIndex: 9 }); let meOn = false, rungAt = 0, rung = 0; // rung: 물결을 낸 위치를 받은 때
const myPos = x => gps && live() && !x.st.est ? [gps.lat, gps.lon] : posOf(x.rk, x.st);
function drawMe(x) {
  const p = x ? myPos(x) : gps && [gps.lat, gps.lon]; if (!p) return;
  meE.classList.toggle('est', !!x?.st.est); meO.setPosition(LL(p)); if (!meOn) { meO.setMap(map); meOn = true; }
  if (gps && gps.at !== rung && Date.now() - rungAt > 15000 && !x?.st.est && mapShown()) { rung = gps.at; rungAt = Date.now(); MO.play(meE, [{ transform: 'scale(.5)', opacity: 1 }, { transform: 'scale(2.6)', opacity: 0 }], 1200, { pseudoElement: '::before' }); } // 새 위치를 받으면 한 번 퍼집니다. 잦아도 15초에 한 번 (배터리)
  if (follow && !(panned && km(p, panned) < .002)) map.panTo(LL(panned = p)); // 2m도 안 움직였으면 그대로 둡니다. 배율은 건드리지 않습니다
}

// ---------- 차량: 고른 노선에서 탈 차와 그다음 두 대. 도착 시각(실시간, 없으면 시간표)과 노선 모양으로 지금 어디쯤인지 계산합니다
// 차 하나: { rk, i: 구간, L, n: 번호, t: 타는 시각, src, me: 내가 탄 차, mine: 탈 차, next: 처음 탈 구간의 차, way: 오는 길, s: 타는 시각에서 지난 분, idle: 아직 출발 전, at: 그린 위치, e, ov }
let cars = [];
function fleet(x, now) {
  if (!x || x.done || !S.open || !live()) return [];
  const out = [];
  for (const o of x.exp.segs) {
    const L = R[x.rk].legs[o.i]; if (!isRide(L) || o.i >= x.exp.wait) continue;
    const first = !out.length, l = o.riding ? behind(x, L, now) : (o.up || []).slice(0, 3);
    l.forEach((d, k) => out.push({ rk: x.rk, i: o.i, L, n: d.n, t: d.t, src: d.src, me: !!d.me, mine: !k, next: first }));
  }
  return out;
}
function behind(x, L, now) { // 내가 탄 차는 언제나 내 위치에 그리고, 시간표에서 같은 차를 뺀 뒤 뒤따라오는 두 대를 고릅니다
  const t = now - x.st.f * L.ride, all = known(L, true), same = all.length && all.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a);
  const after = same && Math.abs(same.t - t) < Math.max(12, L.ride * .3) ? Math.max(t, same.t) : t;
  return [{ t, n: L.names[0], me: true }, ...all.filter(d => d.t > after + .5).slice(0, 2)];
}
function wayOf(c) { // 번호마다 노선 모양을 한 번만 받습니다. 아직 없으면 null
  const L = c.L, W = L.ways ||= {}, n = c.n; if (n in W) return W[n];
  const ref = L.gtx ? {} : (L.tt?.list || []).filter(d => d.n === n && d.id).sort((a, b) => Math.abs(a.t - c.t) - Math.abs(b.t - c.t))[0]; if (!ref) return null;
  W[n] = null;
  TT.way(ref, L.s.fp, L.gtx && L.s.from, L.s.to).then(v => { if (v?.length) W[n] = v; else setTimeout(() => delete W[n], 6e4); update(); });
  return null;
}
function spot(c, s) { // 타는 시각에서 s분 지났을 때(음수는 그 전) 차가 있는 곳
  if (s >= 0) return posOf(c.rk, { leg: c.i, f: Math.min(1, s / c.L.ride) });
  const w = c.way; if (!w) return c.L.s.fp; if (s <= w[0][2]) return w[0];
  let a = 0, b = w.length - 1; while (b - a > 1) { const m = a + b >> 1; if (w[m][2] <= s) a = m; else b = m; }
  const u = (s - w[a][2]) / (w[b][2] - w[a][2] || 1); return [0, 1].map(k => w[a][k] + u * (w[b][k] - w[a][k]));
}
function takeOld(old, c) { // 자료가 바뀌어도 같은 차는 이어서 움직이도록 앞서 그린 차와 짝을 맞춥니다
  let j = -1, gap = 5;
  old.forEach((o, k) => { const d = Math.abs(o.t - c.t); if (o.rk === c.rk && o.i === c.i && o.n === c.n && o.me === c.me && d < gap) { gap = d; j = k; } });
  return j < 0 ? null : old.splice(j, 1)[0];
}
function setProps(e, p) { for (const k in p) if (e.style.getPropertyValue(k) !== '' + p[k]) e.style.setProperty(k, p[k]); }
function dress(c, o, stack, now) { // 차 표시 만들기 또는 고쳐 쓰기. 달라진 것만 고칩니다
  c.e = o?.e || el('kv', `<span class="tag"></span><span class="car"><i></i><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${c.L.sub ? RAIL : BUS}</svg></span>`);
  c.ov = o?.ov || new K.CustomOverlay({ content: c.e, yAnchor: .5, zIndex: 6 });
  c.cls = 'kv' + (c.mine ? ' mine' : '') + (c.idle ? ' idle' : '') + (c.mine && !c.me && c.t >= now && c.t - now <= 3 ? ' soon' : '') + (stack ? ' more' : ''); if (o?.cls !== c.cls) { c.e.className = c.cls; c.ov.setZIndex(c.mine ? 8 : 6); }
  setProps(c.e, { '--c': c.L.color, '--t': c.L.ink, '--k': stack }); c.stack = stack;
  const left = c.me ? ' 타는 중' : now >= c.t ? '' : ' ' + when(c.t, now).replace(' 뒤', '');
  c.lab = esc(c.n + left) + (c.src === 'live' ? ic('wave', 13) : c.src ? ic('cal', 13) : ''); if (o?.lab !== c.lab) c.e.firstChild.innerHTML = c.lab;
}
function roster(x, now) {
  const old = cars, waiting = new Map(); cars = [];
  for (const c of fleet(x, now)) {
    c.way = c.me ? null : wayOf(c); const s = now - c.t; c.idle = s < 0 && (!c.way || s <= c.way[0][2]);
    if (c.idle && !c.next && (!c.way || km(c.way[0], c.L.s.fp) > .5)) continue; // 나중에 탈 차가 먼 차고지에 있거나 어디 있는지 모르면 뺍니다
    let stack = 0; if (c.idle) { const g = c.i + c.n; stack = waiting.get(g) || 0; if (stack && !c.next) continue; waiting.set(g, stack + 1); } // 같은 곳에서 기다리는 차는 이름표만 위로 쌓습니다
    const o = takeOld(old, c); c.s = o && !!o.way === !!c.way ? o.s : s; dress(c, o, stack, now);
    c.at = c.me ? myPos(x) : spot(c, c.s); if (!o || o.at[0] !== c.at[0] || o.at[1] !== c.at[1]) c.ov.setPosition(LL(c.at)); if (!o) c.ov.setMap(map);
    cars.push(c);
  }
  old.forEach(o => o.ov.setMap(null)); drawTail();
}
let tail = null, tailK = '';
function drawTail() { // 곧 올 차들이 지나올 길
  const n = cars.filter(c => c.next && c.way && !c.idle && c.s < 0).sort((a, b) => a.s - b.s)[0], k = n ? [n.rk, n.i, n.n, Math.floor(n.t)].join() : ''; if (k === tailK) return;
  tailK = k; tail?.setMap(null);
  tail = n ? new K.Polyline({ map, path: [spot(n, n.s), ...n.way.filter(p => p[2] > n.s)].map(LL), strokeWeight: 5, strokeColor: n.L.color, strokeOpacity: .45, strokeStyle: 'solid' }) : null;
}
const rect = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, hit = (a, b) => a[0] < b[2] + 2 && b[0] < a[2] + 2 && a[1] < b[3] + 2 && b[1] < a[3] + 2;
function tidy() { // 이름표가 서로, 또는 버튼과 겹치면 차의 아래나 옆으로 옮기고, 자리가 없으면 다음 차 이름표부터 숨깁니다
  if (!cars.length) return;
  const far = box.classList.contains('far'), used = [...document.querySelectorAll('.mctl button')].map(rect);
  const l = cars.filter(c => c.mine || !far).map(c => { const t = c.e.firstChild; return { c, r: rect(c.e), w: t.offsetWidth, h: t.offsetHeight }; });
  for (const o of l.sort((a, b) => b.c.next - a.c.next || b.c.mine - a.c.mine || a.c.t - b.c.t)) {
    const { c, w, h, r: [x1, y1, x2, y2] } = o, x = (x1 + x2 - w) / 2, y = (y1 + y2 - h) / 2, at = { t: [x, y1 - 8 - c.stack * 24 - h], b: [x, y2 + 8], r: [x2 + 8, y], l: [x1 - 8 - w, y] };
    const place = p => [...at[p], at[p][0] + w, at[p][1] + h];
    const free = p => { const q = place(p); return !used.some(u => hit(u, q)) && !l.some(z => z !== o && !(z.c.idle && c.idle) && hit(z.r, q)); };
    const p = (c.stack ? ['t'] : ['t', 'b', 'r', 'l']).find(free) || (c.mine ? 't' : 'x');
    if (c.e.dataset.p !== p) c.e.dataset.p = p; if (p !== 'x') used.push(place(p));
  }
}
function move(dt) { // 새 도착 시각을 받으면 건너뛰지 않고 미끄러지듯 따라갑니다. 옮긴 차가 있으면 true
  const now = TT.now(), step = Math.max(.5, .13 * 2 ** (map.getLevel() - 1)) / 1000; let any = false; // step: 화면의 반 픽셀(km). 그보다 적게 움직인 것은 보이지 않습니다
  for (const c of cars) {
    if (c.me || !R[c.rk]?.legs[c.i]) continue;
    c.s += (now - c.t - c.s) * (calm.matches ? 1 : Math.min(1, dt * 1.5));
    const p = spot(c, c.s); if (km(p, c.at) <= step) continue;
    const q = spot(c, c.s + .15), east = (q[1] - p[1]) * 88.3, north = (q[0] - p[0]) * 110.95;
    if (Math.hypot(east, north) > .001) c.e.lastChild.firstChild.style.transform = `rotate(${(Math.atan2(east, north) * 180 / Math.PI).toFixed(0)}deg)`;
    c.ov.setPosition(LL(c.at = p)); any = true;
  }
  return any;
}

// ---------- 갱신. 그려진 차가 있고 지도가 보일 때만 움직임을 돌립니다
let ticking = false, tidying = 0, moved = 0, checked = 0, homed = false;
function update() {
  const x = LIVE && R[LIVE.rk] ? LIVE : null; checked = performance.now();
  draw(); roster(x, TT.now()); drawMe(x);
  if (!S.on && !homed && gps) { homed = true; if (!seen().length) fitFam(); } // 가족 위치를 아직 못 받았으면 먼저 내 위치를 보여 줍니다
  if (auto && !wide && !near && !follow && area()) refit();
  if (cars.length) tidying ||= requestAnimationFrame(() => { tidying = 0; tidy(); }); // 재는 일은 화면을 그리기 바로 앞에 한 번만
  if (cars.length && !ticking && mapShown()) { ticking = true; moved = checked; requestAnimationFrame(frame); }
}
const mapShown = () => !phone.matches || $('app').dataset.tab !== 'fam';
function frame(now) { // 차는 움직이는 동안 초마다 여러 번, 이름표와 내 위치는 1초마다 고칩니다. 화면이 꺼지면 브라우저가, 설정 탭에서는 여기서 멈춥니다
  if (!cars.length || !mapShown()) { ticking = false; return; } // 탭을 옮기면 update가 다시 켭니다
  if (now - checked > 1000) update();
  const any = move(Math.min(.25, (now - moved) / 1000)); moved = now;
  setTimeout(requestAnimationFrame, calm.matches ? 1000 : any ? 50 : 200, frame);
}

// ---------- 조작
const zoom = d => () => { auto = false; map.setLevel(map.getLevel() + d); };
$('zin').onclick = zoom(-1); $('zout').onclick = zoom(1);
$('fitall').onclick = () => { setFollow(false); wide = true; refit(); };
$('locme').onclick = () => {
  if (follow) return setFollow(false);
  if (!gps) startGps(true); setFollow(true);
  if (gps) glide([gps.lat, gps.lon], map.getLevel() > 6 && 5); update();
};
K.event.addListener(map, 'dragstart', () => setFollow(false));

// ---------- 지도에서 고르기
let picking = null; const [hintText, hintStop] = $('hint').children; hintStop.textContent = '취소';
function hint(t) { $('hint').hidden = !t; $('app').classList.toggle('picking', !!t); hintText.textContent = t || ''; if (!t) window.tab?.back(); }
hintStop.onclick = () => { const f = areaDone; picking = null; areaOff(); hint(''); f?.(null); };

// ---------- 지도에서 구역(원) 정하기. 원은 화면 가운데에 있고, 지도를 움직이고 확대·축소하거나 손잡이를 끌어 맞춥니다
const $area = $('area'), [ring, areaMsg, areaBar] = $area.children, grip = ring.firstElementChild, [areaFind, areaOk] = areaBar.children; let areaDone = null, ringR = 100;
const perPx = () => { const b = map.getBounds(), c = map.getCenter().getLat(); return km([c, b.getSouthWest().getLng()], [c, b.getNorthEast().getLng()]) * 1000 / box.clientWidth; }; // 화면 1픽셀이 몇 m인지
const ringMax = () => Math.min(box.clientWidth, box.clientHeight) / 2 - 28;
function drawRing(r) { // 재는 것을 먼저 하고 고칩니다. 거꾸로면 끄는 내내 배치를 두 번씩 셈합니다
  const px = perPx(); ringR = Math.max(36, Math.min(ringMax(), r)); ring.style.width = ring.style.height = ringR * 2 + 'px';
  const m = ringR * px, t = m < 200 ? '너무 좁습니다. 조금 넓혀 주세요' : m > 5000 ? '너무 넓습니다. 조금 좁혀 주세요' : ''; areaMsg.textContent = t; areaMsg.hidden = !t; areaOk.disabled = !!t;
}
function areaOff() { areaDone = null; $area.hidden = true; }
function pickArea(z, cb) { // z: 전에 정한 구역 { lat, lon, r }. cb에는 새 구역이나, 취소하면 null을 줍니다
  clearTimeout(flight); picking = null; areaDone = cb; hint('지도를 움직여 원에 맞추세요'); window.tab?.('map', true); $area.hidden = false; setFollow(false); auto = false;
  setTimeout(() => { if (areaDone !== cb) return; map.relayout(); // 탭이 바뀐 뒤 지도 크기가 정해지면
    const r = z?.r || 800; if (z?.lat != null) map.setCenter(LL([z.lat, z.lon])); else if (gps) map.setCenter(LL([gps.lat, gps.lon]));
    let l = 1; while (l < 12 && r / (.26 * 2 ** (l - 1)) > ringMax() * .8) l++; map.setLevel(l); if (l > 1 && r / perPx() < ringMax() * .42) map.setLevel(l - 1);
    drawRing(r / perPx()); MO.play(ring, [{ transform: 'translate(-50%,-50%) scale(0)' }, { transform: 'translate(-50%,-50%)' }], 320); MO.pop(grip, 'scale(0)', 'none', { duration: 300, delay: 240, fill: 'backwards' }); const was = ringR; setTimeout(() => { if (areaDone === cb && ringR === was) drawRing(r / perPx()); }, 300); }, 80); // 배율이 늦게 반영되는 지도에서도 크기가 맞게 한 번 더
}
let grab = 0; grip.onpointerdown = e => { grab = ringR - e.clientX; grip.setPointerCapture(e.pointerId); e.preventDefault(); };
grip.onpointermove = e => { if (grip.hasPointerCapture(e.pointerId)) drawRing(e.clientX + grab); };
grip.onkeydown = e => { const d = { ArrowRight: 8, ArrowLeft: -8 }[e.key]; if (d) { e.preventDefault(); drawRing(ringR + d); } };
K.event.addListener(map, 'zoom_changed', () => { if (!$area.hidden) drawRing(ringR); });
areaFind.innerHTML = $('seek').innerHTML; areaFind.setAttribute('aria-label', '장소 검색'); areaFind.title = '장소 검색';
areaFind.onclick = () => { const f = areaDone, r = ringR * perPx(); window.askPlace?.('pin', q => pickArea({ lat: q.p[0], lon: q.p[1], r }, f)); };
areaOk.onclick = () => { const f = areaDone, c = map.getCenter(), z = { lat: +c.getLat().toFixed(6), lon: +c.getLng().toFixed(6), r: Math.round(ringR * perPx()) }; areaOff(); hint(''); f?.(z); };
K.event.addListener(map, 'click', e => {
  if (!picking) return;
  const done = picking, p = [e.latLng.getLat(), e.latLng.getLng()], plain = { n: '지도에서 고른 곳', p }; picking = null; hint(''); if (!K.services) return done(plain);
  new K.services.Geocoder().coord2Address(p[1], p[0], (r, st) => {
    const a = st === 'OK' && r[0], road = a?.road_address; done({ n: road?.building_name || road?.address_name || a?.address?.address_name || plain.n, a: road?.address_name || '', p });
  });
});

// ---------- 장소 검색. 결과는 cb([{ n: 이름, a: 주소, c: 업종, p: 좌표 }], 실패했는지)
function kakaoSearch(q, cb) {
  const place = x => ({ n: x.place_name || x.address_name, a: x.road_address_name || x.address_name, c: (x.category_name || '').split(' > ').pop(), p: [+x.y, +x.x] });
  new K.services.Places().keywordSearch(q, (r, st) => {
    const out = st === 'OK' ? r.map(place) : []; if (out.length > 4) return cb(out.slice(0, 12));
    new K.services.Geocoder().addressSearch(q, (r2, st2) => cb([...(st2 === 'OK' ? r2.map(place) : []), ...out], st === 'ERROR' && st2 === 'ERROR'));
  });
}
async function spareSearch(q, cb, again) { // 카카오 검색을 쓸 수 없을 때는 시간표와 같은 Transitous에서 찾습니다. 내 위치는 보내지 않고 가까운 순서는 여기서 정합니다
  let out = [];
  try {
    const r = await fetch('https://api.transitous.org/api/v1/geocode?' + new URLSearchParams({ text: q, place: '37.5,127' }), { signal: AbortSignal.timeout?.(8000) }); if (!r.ok) throw Error('검색 ' + r.status);
    for (const x of await r.json()) {
      const p = [x.lat, x.lon], n = x.name + (x.type === 'ADDRESS' && x.houseNumber ? ' ' + x.houseNumber : ''), korea = x.lat > 33 && x.lat < 39 && x.lon > 124 && x.lon < 132;
      if (!korea || out.some(o => o.n === n && km(o.p, p) < .3)) continue;
      out.push({ n, a: (x.areas || []).map(a => a.name).filter(a => a !== '대한민국').slice(0, 3).join(' '), c: { STOP: '정류장', ADDRESS: '주소' }[x.type] || '', p });
    }
  } catch (e) { return again ? cb([], true) : setTimeout(spareSearch, 700, q, cb, true); } // 한 번은 다시 찾습니다
  const from = gps ? [gps.lat, gps.lon] : START.p; if (out.every(o => o.n.startsWith(q))) out.sort((x, y) => km(x.p, from) - km(y.p, from));
  cb(out.slice(0, 12));
}

// ---------- 검색 결과 작은 지도: 번호를 누르면 목록에서 그 장소를 짚어 줍니다
let smap = null, pins = [], pinMap = null; // pinMap: 번호를 찍은 지도 (작은 지도, 또는 장소 검색일 때 큰 지도)
function results(list, onPin, main) {
  pins.forEach(x => x.o.setMap(null)); pins = []; $('smap').hidden = !!main || !list.length; if (!list.length) return;
  if (main) pinMap = map; else { smap ??= make('smap', 9); smap.relayout(); pinMap = smap; }
  pins = list.map((x, i) => {
    const b = document.createElement('button'); b.className = 'spin'; b.textContent = i + 1; b.setAttribute('aria-label', `${i + 1}번 ${x.n}`); b.onclick = () => onPin(i);
    return { b, p: x.p, o: new K.CustomOverlay({ map: pinMap, position: LL(x.p), content: b, zIndex: 20 - i }) };
  });
  const near = list.slice(0, 5).map(x => x.p).filter(p => km(p, list[0].p) < 60);
  if (!main) return fit(smap, near, [28, 28, 28, 28], true);
  setFollow(false); auto = false; fit(map, near, [phone.matches ? Math.round($('find').getBoundingClientRect().bottom - box.getBoundingClientRect().top) + 36 : 60, 40, 50, 40], true); // 검색창에 가리지 않게
}
function focusPin(i) {
  pins.forEach((x, k) => { x.b.classList.toggle('on', k === i); x.o.setZIndex(k === i ? 40 : 20 - k); });
  if (pins[i] && !pinMap.getBounds().contain(LL(pins[i].p))) pinMap.panTo(LL(pins[i].p));
}
let spotO = null;
function showPlace(x) { // 검색해서 고른 장소 하나를 지도에 표시합니다. 비우면 지웁니다
  spotO?.setMap(null); spotO = null; if (!x) return;
  const e = el('kn e', esc(x.n)); spotO = new K.CustomOverlay({ map, position: LL(x.p), content: e, yAnchor: 1, zIndex: 30 }); MO.pop(e);
  setFollow(false); auto = false; glide(x.p, map.getLevel() > 4 && 4, () => { if (phone.matches) map.panBy(0, 40); });
}

// ---------- 가족: 경로 지도 위에 사람마다 다른 색으로 표시합니다
let fam = { list: [], state: '' }, famPins = new Map(), famTags = new Map(), drawnFam = '', famOn = false, first = true, shown = 0, sel = null; // sel: 목록에서 펼친 구성원
const people = $('people'), seen = () => fam.list.filter(m => m.p);
function choose(id) { // 누른 구성원만 펼칩니다
  sel = id; const all = [...people.querySelectorAll('[data-u]')], wide = () => all.map(b => b.getBoundingClientRect().width), was = wide(), open = all.map(b => b.classList.contains('open'));
  for (const b of all) { const on = b.dataset.u === id; b.anim?.cancel(); b.classList.remove('shut'); b.classList.toggle('open', on); b.setAttribute('aria-expanded', on); }
  const now = wide(), b = all.find(x => x.dataset.u === id);
  if (b && phone.matches) { const left = b.offsetLeft - (people.clientWidth - b.offsetWidth) / 2, go = () => { if (sel === id && b.isConnected) people.scrollTo({ left, behavior: 'smooth' }); }; setTimeout(go, 30); setTimeout(go, 280); } // 휴대폰은 알약 줄을 옆으로. 줄이 다 늘어난 뒤에 한 번 더
  else if (b) setTimeout(() => people.scrollTo({ top: b.offsetTop + b.offsetHeight - people.clientHeight, behavior: 'smooth' }), 280); // 넓은 화면은 목록을 아래로
  drawPins();
  if (phone.matches) all.forEach((b, i) => { // 알약이 늘어나고 줄어듭니다. 줄어드는 동안은 글을 남겨 둡니다
    if (Math.abs(was[i] - now[i]) < 2) return; const a = b.anim = MO.play(b, [{ width: was[i] + 'px' }, { width: now[i] + 'px' }], 240); if (!a) return;
    if (open[i] && b.dataset.u !== id) b.classList.add('shut'); a.onfinish = () => b.classList.remove('shut');
  });
}
function seeAll() { setFollow(false); auto = false; fit(map, seen().map(m => m.p), phone.matches ? [80, 70, people.offsetHeight + 50, 50] : box.clientHeight > 400 ? [90, 70, 90, 330] : [70, 72, 34, 320], box.clientWidth > 340); }
function go(p) { setFollow(false); auto = false; glide(p, 4, () => { if (phone.matches) map.panBy(0, Math.round(people.offsetHeight / 2)); else if (box.clientWidth < 640) map.panBy(-104, 0); }); } // 목록에 가리지 않게 비킵니다 (휴대폰은 아래, 좁은 화면은 왼쪽)
// 이름표: 크기 없는 점을 그 위치에 두고 이름표는 그 위에 띄웁니다. 지도 종류와 상관없이 자리가 같습니다.
function slide(e, from, to) { // 이름표가 옛 자리에서 새 자리로 미끄러집니다
  const [a, b] = [from, to].map(p => map.getProjection?.().containerPointFromCoords?.(LL(p))), d = a && b && Math.hypot(a.x - b.x, a.y - b.y);
  if (d > 1 && d < 2000) MO.play(e, [{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px)` }, { transform: 'none' }], 800);
}
const cry = l => l.flatMap(m => m.s.filter(x => x[0] === 'sos')).slice(0, 1), room = m => 100 + 17 * m.s.length; // room: 이름표 폭의 어림(px)
const capHtml = (l, tight) => (s => s.length ? `<span class="cap">${icons(s, 14)}</span>` : '')(l.length > 1 || tight ? cry(l) : l[0].s); // 상태 그림은 이름 뒤에. 여럿을 묶었거나 옆 이름표에 닿을 만큼 좁으면 도와줘만
const tagHtml = l => { // 한 줄 이름표: 색 점, 이름, 5분이 넘었거나 고른 사람이면 시간. 여럿의 시간이 다르면 사람마다 적습니다
  const time = m => m.late || sel === m.id, same = new Set(l.map(m => m.ago)).size === 1, any = l.some(time), few = l.slice(0, 3), t = m => `<small>${esc(m.ago)}</small>`, name = x => `<b>${x}</b>`;
  return l.map(m => `<i style="--c:${m.color}"></i>`).join('') + (any && !same && l.length < 4 ? l.map(m => name(esc(m.name)) + t(m)).join('') : name(esc(few.map(m => m.name).join(', ')) + (l.length > 3 ? ` 외 ${l.length - 3}` : '')) + (any && same ? t(l[0]) : ''));
};
function drawPins() { // 사람마다 그 자리에 점을 찍고, 이름표는 가까운 사람끼리 하나로 묶습니다. 달라진 것만 고칩니다
  const on = famOn ? seen().filter(m => !(m.me && gps)) : [], px = .26 * 2 ** (map.getLevel() - 1) / 1000, groups = []; // 내 위치는 파란 점이 이미 보여 줍니다. px: 화면 1px의 거리(km)
  const near = (a, b) => km(a.p, [a.p[0], b.p[1]]) < 100 * px && km(a.p, [b.p[0], a.p[1]]) < 40 * px; // 이름표가 닿을 만큼
  for (const m of on) { const hit = groups.filter(g => g.some(o => near(o, m))); for (const g of hit) groups.splice(groups.indexOf(g), 1); groups.push([...hit.flat(), m]); }
  const put = (all, key, p, z, make) => { let f = all.get(key); const born = !f; if (!f) { const e = make(); all.set(key, f = { e, o: new K.CustomOverlay({ map, position: LL(p), content: e, yAnchor: 1, zIndex: z }), p }); } if (f.p[0] !== p[0] || f.p[1] !== p[1]) { slide(f.e, f.p, p); f.o.setPosition(LL(f.p = p)); } f.born = born; return f; };
  const clear = (all, keys) => { for (const [k, f] of all) if (!keys.has(k)) { f.o.setMap(null); all.delete(k); } };
  for (const m of on) { const f = put(famPins, m.id, m.p, 10, () => { const e = el('kfd'); e.innerHTML = '<span></span>'; return e; }); setProps(f.e, { '--c': m.color }); f.e.classList.toggle('old', !!m.old); }
  const ids = g => g.map(m => m.id).join(' '), keys = new Set(groups.map(ids));
  for (const g of groups) { // 합쳐지거나 나뉘어도 같은 사람이 있던 이름표를 이어 씁니다
    const key = ids(g), was = famTags.has(key) ? null : [...famTags].find(([k]) => !keys.has(k) && k.split(' ').some(id => g.some(m => m.id === id))); if (was) { famTags.delete(was[0]); famTags.set(key, was[1]); }
    const set = []; for (const m of [...g].sort((a, b) => a.p[1] - b.p[1])) { // 점끼리 겹칠 때만 11px씩 옆으로 비켜 놓습니다
      const x0 = m.p[1] * 111.32 * Math.cos(m.p[0] * Math.PI / 180) / px, y = m.p[0] * 111.32 / px; let x = x0; for (const o of set) if (Math.abs(o.y - y) < 11 && x - o.x < 11) x = o.x + 11;
      set.push({ x, y }); setProps(famPins.get(m.id).e, { '--dx': (x - x0).toFixed(1) + 'px' }); }
    const mid = k => (Math.min(...g.map(m => m.p[k])) + Math.max(...g.map(m => m.p[k]))) / 2, top = Math.max(...g.map(m => m.p[0])), f = put(famTags, key, [top, mid(1)], 12, () => { const e = el('kfa'), b = document.createElement('button'); b.type = 'button'; e.replaceChildren(b); return e; }), b = f.e.firstChild, html = tagHtml(g) + capHtml(g, groups.some(o => o !== g && o.some(a => g.some(b => km(a.p, [a.p[0], b.p[1]]) < (room(a) + room(b)) / 2 * px && km(a.p, [b.p[0], a.p[1]]) < 40 * px)))), mine = g.find(m => m.id === sel);
    if (f.html !== html) { b.innerHTML = f.html = html; const c = b.querySelector('.cap'); if (c) pulse(c, 'lum'); }
    b.className = 'kf' + (g.every(m => m.old) ? ' old' : '') + (mine ? ' on' : '') + (cry(g).length ? ' help' : ''); b.setAttribute('aria-label', g.map(m => [m.name + ' ' + m.ago, ...m.s.map(x => x[1])].join(', ')).join(', ')); setProps(f.e, { '--c': (mine || g[0]).color }); f.o.setZIndex(mine ? 14 : 12);
    b.onclick = e => { if (poke(e)) return; e.stopPropagation(); const k = g.findIndex(m => m.id === sel); choose(g[k + 1]?.id ?? (g.length > 1 ? g[0].id : null)); }; // 묶인 이름표는 누를 때마다 다음 사람
    if (f.born) MO.pop(b, 'translateX(-50%) scale(0)', 'translateX(-50%) scale(1)');
  }
  clear(famPins, new Set(on.map(m => m.id))); clear(famTags, keys);
}
K.event.addListener(map, 'zoom_changed', drawPins); // 확대하면 쌓였던 이름표가 풀립니다
function person(m) { // 목록 한 줄
  const mk = (tag, cls, ...kids) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; }, b = mk('button', 'who', mk('i', ''), mk('b', '', m.name), m.batt == null ? mk('span', '') : battery(m.batt, 'map' + m.id, m.st), dotOr(m.st));
  if (m.s.length) { const c = mk('span', 'cap'); c.innerHTML = icons(m.s, 16); pulse(c, 'lum'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', m.s.map(x => x[1]).join(', ')); b.append(c); b.classList.toggle('help', !!cry([m]).length); }
  if (m.p && m.eta) b.append(mk('span', 'drop', mk('span', 'one', '도착 예상', mk('b', '', m.eta))));
  b.style.setProperty('--c', m.color); b.dataset.u = m.id; b.disabled = !m.p; b.classList.toggle('open', sel === m.id); b.setAttribute('aria-expanded', sel === m.id);
  b.at = m.p; b.onclick = e => { if (poke(e)) return; if (sel === m.id) return choose(null); choose(m.id); go(b.at); };
  return b;
}
const pills = new Map(); // 그려 둔 줄: 열쇠마다 { e, k }
function kept(id, k, make) { let o = pills.get(id); if (o?.k !== k) pills.set(id, o = { e: make(), k }); return o.e; } // 보이는 값(k)이 그대로면 있던 줄을 씁니다
function drawFam() {
  people.hidden = !famOn; drawPins(); if (!famOn) return;
  const on = seen(), key = JSON.stringify([fam, phone.matches]);
  if (sel || S.on) late = 0; if (first && on.length || Date.now() < late && on.length > shown) { if (first) late = Date.now() + 15000; first = false; shown = on.length; seeAll(); }
  if (key === drawnFam) return; drawnFam = key; // 달라진 것이 없으면 누르고 있던 버튼을 지우지 않습니다
  const out = fam.list.map(m => { const e = kept('m' + m.id, JSON.stringify([m.name, m.color, m.batt, m.st, m.s, m.p && m.eta, !m.p]), () => person(m)); e.at = m.p; return e; });
  if (!fam.list.length) out.push(kept('state', fam.state, () => { const b = document.createElement('button'); b.className = 'state'; b.textContent = fam.state; b.onclick = () => window.tab?.('fam'); return b; })); // 로그인과 가족 그룹은 설정 탭에 있습니다
  else if (on.length > 1) out.unshift(kept('all', phone.matches, () => { const b = document.createElement('button'); b.className = 'all'; if (phone.matches) { b.innerHTML = ic('people', 20); b.setAttribute('aria-label', '모두 보기'); b.title = '모두 보기'; } else b.textContent = '모두 보기'; b.onclick = () => { choose(null); seeAll(); }; return b; }));
  const had = [...people.children], f = had.indexOf(document.activeElement); for (const [k, o] of pills) if (!out.includes(o.e)) pills.delete(k);
  if (had.length === out.length && out.every((e, i) => e === had[i] || !had.includes(e))) out.forEach((e, i) => { if (e !== had[i]) had[i].replaceWith(e); }); // 달라진 줄만 바꿉니다. 넘기던 손길과 다른 줄의 움직임이 끊기지 않습니다
  else { const y = people.scrollTop, x = people.scrollLeft; people.replaceChildren(...out); people.scrollTop = y; people.scrollLeft = x; }
  if (f >= 0 && people.children[f] !== document.activeElement) people.children[f]?.focus(); // 다시 그려도 스크롤과 키보드 위치를 지킵니다
}
function showFam(v) { famOn = v; $('famtoggle').setAttribute('aria-pressed', v); drawFam(); }
$('famtoggle').onclick = () => { first = true; showFam(!famOn); };

// ---------- 다른 파일에서 쓰는 것
window.kk = {
  results, focusPin, spot: showPlace, search: K.services ? kakaoSearch : spareSearch,
  sync: update, reset() { drawn = null; }, // reset: 출발지나 도착지가 바뀌어 경로를 새로 그려야 할 때
  fit() { setFollow(false); wide = !S.open; near = false; update(); refit(); },
  area: pickArea,
  pick(t, cb) { $area.hidden = true; picking = cb; hint(t); window.tab?.('map', true); }, // 고르는 동안만 지도 탭으로 갑니다
  family(list, state) { fam = { list: list.map(m => ({ s: [], ...m })), state }; drawFam(); }, // s: 상태 그림
  person(p, id) { first = false; sel = id; showFam(true); choose(id); go(p); },
  home() { drawn = null; first = true; showFam(true); update(); fitFam(); } // 경로를 닫고 가족 위치만 봅니다
};
window.familySync?.(); if (!S.on) showFam(true); update(); fitRoute(); opened();
}
})();
