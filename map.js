// 경로, 차량, 가족을 한 지도에 그립니다. 카카오맵이 안 열리면 같은 화면을 OpenStreetMap(Leaflet)으로 그립니다.
(() => {
let up = false, alt = false;
const key = window.APP_CONFIG?.kakaoKey;
if (!key || location.protocol === 'file:') osm();
else {
  const s = document.createElement('script'); s.src = 'https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey=' + encodeURIComponent(key);
  s.onerror = osm; s.onload = () => { try { kakao.maps.load(() => init(kakao.maps)); } catch (e) { console.error(e); osm(); } }; document.head.append(s);
}
function osm() {
  if (up || alt) return; alt = true; const B = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/', c = document.createElement('link'), j = document.createElement('script');
  c.rel = 'stylesheet'; c.href = B + 'leaflet.min.css'; j.src = B + 'leaflet.min.js'; j.onload = () => { $('mapsrc').textContent = '(지금 배경은 OpenStreetMap)'; init(shim(window.L)); };
  j.onerror = () => { $('hint').hidden = false; $('hint').firstChild.textContent = '지도를 받지 못했습니다. 인터넷 연결을 확인해 주세요.'; }; document.head.append(c, j);
}
function shim(L) { // 아래에서 쓰는 카카오 API만큼만 맞춥니다
  const ll = (a, b) => { const p = L.latLng(a, b); p.getLat = () => p.lat; p.getLng = () => p.lng; return p; };
  class Base { setMap(m) { m ? this.o.addTo(m.m) : this.o.remove(); } }
  return {
    LatLng: function (a, b) { return ll(a, b); },
    Map: class {
      constructor(e, o) { this.m = L.map(e, { zoomControl: false, center: o.center, zoom: 19 - o.level }); this.m.attributionControl.setPosition('bottomleft'); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(this.m); }
      getLevel() { return 19 - this.m.getZoom(); } setLevel(l) { this.m.setZoom(19 - l, { animate: false }); } setCenter(p) { this.m.setView(p, this.m.getZoom(), { animate: false }); } panTo(p) { this.m.panTo(p); } panBy(x, y) { this.m.panBy([x, y], { animate: false }); } relayout() { this.m.invalidateSize(); }
      setBounds(b, t, r, d, l) { this.m.fitBounds(b.b, { paddingTopLeft: [l, t], paddingBottomRight: [r, d], animate: false }); } getBounds() { const b = this.m.getBounds(); return { contain: p => b.contains(p) }; }
    },
    Polyline: class extends Base { constructor(o) { super(); this.o = L.polyline(o.path, { weight: o.strokeWeight, color: o.strokeColor, opacity: o.strokeOpacity, dashArray: o.strokeStyle === 'shortdash' ? '6 6' : null, interactive: false }); if (o.map) this.setMap(o.map); } },
    CustomOverlay: class extends Base { constructor(o) { super(); const w = document.createElement('div'); w.style.cssText = `width:max-content;transform:translate(${-(o.xAnchor ?? .5) * 100}%,${-(o.yAnchor ?? .5) * 100}%)`; w.append(o.content); this.o = L.marker(o.position || [37.5, 127], { icon: L.divIcon({ className: '', html: w, iconSize: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: (o.zIndex || 0) * 1000 }); if (o.map) this.setMap(o.map); } setPosition(p) { this.o.setLatLng(p); } setZIndex(z) { this.o.setZIndexOffset(z * 1000); } },
    LatLngBounds: class { constructor() { this.b = L.latLngBounds([]); } extend(p) { this.b.extend(p); } },
    event: { addListener(m, t, f) { m.m.on(t === 'zoom_changed' ? 'zoomend' : t, e => f(e.latlng ? { latLng: ll(e.latlng.lat, e.latlng.lng) } : e)); } }
  };
}
function init(K) {
if (up) return; up = true;
const LL = p => new K.LatLng(p[0], p[1]), el = (c, h) => { const e = document.createElement('div'); e.className = c; e.innerHTML = h || ''; return e; };
const mk = (id, level) => { const m = new K.Map($(id), { center: LL([37.47, 126.92]), level }); new ResizeObserver(() => m.relayout()).observe($(id)); const far = () => $(id).classList.toggle('far', m.getLevel() > 8); K.event.addListener(m, 'zoom_changed', far); far(); return m; };
const map = mk('kmap', 10);
let shapes = [], drawn = null, follow = false, last = 0, lastU = 0;

// ---------- 노선
function draw() {
  const r = R[LIVE?.rk]; if (drawn === r) return; drawn = r; shapes.forEach(x => x.setMap(null)); shapes = []; if (!r) return;
  r.legs.forEach((L, i) => { const path = poly(r, i).map(LL), w = L.k === 'walk'; if (!w) shapes.push(new K.Polyline({ map, path, strokeWeight: 11, strokeColor: '#ffffff', strokeOpacity: 1 })); shapes.push(new K.Polyline({ map, path, strokeWeight: w ? 4 : 7, strokeColor: w ? '#2b7fe8' : L.color, strokeOpacity: 1, strokeStyle: w ? 'shortdash' : 'solid' })); });
  const n = r.nodes.length; r.nodes.forEach((q, i) => { const end = i === 0 || i === n - 1, c = end ? el('kn ' + (i ? 'e' : 's'), i ? '도착' : '출발') : el('ks'); if (!end) c.style.setProperty('--c', (r.legs[i].color || r.legs[i - 1].color || '#1a2230')); shapes.push(new K.CustomOverlay({ map, position: LL(q.p), content: c, yAnchor: end ? 1 : .5, zIndex: end ? 5 : 3 })); });
}
function fit(m, pts, pad = [92, 64, 60, 24], exact) { if (!pts.length) return; if (pts.length === 1 || pts.every(p => km(p, pts[0]) < .05)) { m.setLevel(4); return m.setCenter(LL(pts[0])); } const b = new K.LatLngBounds(); pts.forEach(p => b.extend(LL(p))); const e = $('kmap'), k = exact ? 1 : Math.min(1, e.clientHeight * .62 / (pad[0] + pad[2]), e.clientWidth * .5 / (pad[1] + pad[3])); m.setBounds(b, ...pad.map(v => Math.round(v * k))); } // 지도가 작으면 여백도 줄입니다
let auto = true; // 사용자가 지도를 움직이기 전까지는 크기가 바뀔 때 경로를 다시 맞춥니다
const fitRoute = () => { auto = true; const r = R[LIVE?.rk]; if (r) fit(map, r.legs.flatMap((L, i) => poly(r, i))); else fit(map, [START.p, END.p]); };
let wide = true, near = false; // 노선을 고르면 곧 탈 차가 보이게 맞추고, 전체 경로를 누르면 넓게 봅니다
const refit = () => { const a = !wide && area(); near = !!a; if (!a) return fitRoute(); auto = true; fit(map, a); if (map.getLevel() < 4) map.setLevel(4); };
{ let w = 0; const off = () => { auto = false; }; for (const e of ['pointerdown', 'wheel']) $('kmap').addEventListener(e, off, { capture: true, passive: true });
  new ResizeObserver(() => { clearTimeout(w); w = setTimeout(() => { if (auto && !follow && $('kmap').clientHeight > 160) refit(); }, 260); }).observe($('kmap')); }
function setFollow(v) { follow = v; $('locme').setAttribute('aria-pressed', v); }

// ---------- 나와 차량
const meE = el('kme'), meO = new K.CustomOverlay({ position: LL(START.p), content: meE, zIndex: 9 }); let meOn = false;
// 고른 노선에서 탈 차와 그다음 두 대. 도착 시각(실시간, 없으면 시간표)과 노선 모양으로 지금 어디쯤인지 계산해 움직입니다
let cars = [], tail = null, tailK = '';
const calm = matchMedia('(prefers-reduced-motion:reduce)');
function fleet(x, now) {
  if (!x || x.done || !S.open || !live()) return []; const r = R[x.rk], out = [];
  x.exp.segs.forEach(o => {
    const L = r.legs[o.i]; if (L.k !== 'ride' || o.i >= x.exp.wait) return; let up = (o.up || []).slice(0, 3);
    if (o.riding) { // 내가 탄 차는 언제나 내 위치에 그리고, 시간표에서 같은 차를 뺀 뒤 뒤따라오는 두 대를 고릅니다
      const t = now - x.st.f * L.ride, ds = known(L, true), c = ds.length && ds.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), after = c && Math.abs(c.t - t) < Math.max(12, L.ride * .3) ? Math.max(t, c.t) : t;
      up = [{ t, n: L.names[0], me: true }, ...ds.filter(d => d.t > after + .5).slice(0, 2)];
    }
    up.forEach((d, k) => out.push({ rk: x.rk, i: o.i, L, n: d.n, t: d.t, src: d.src, me: !!d.me, mine: !k, next: !out.some(c => c.i !== o.i) }));
  });
  return out;
}
function ways(c) { // 번호마다 노선 모양을 한 번만 받습니다
  const L = c.L, W = L.ways ||= {}, n = c.n; if (n in W) return W[n]; const ref = L.gtx ? {} : (L.tt?.list || []).filter(d => d.n === n && d.id).sort((a, b) => Math.abs(a.t - c.t) - Math.abs(b.t - c.t))[0];
  if (!ref) return null; W[n] = null; TT.way(ref, L.s.fp, L.gtx && L.s.from, L.s.to).then(v => { if (v?.length) W[n] = v; else setTimeout(() => delete W[n], 6e4); update(); }); return null;
}
function spot(c, s) { // 타는 시각에서 s분 지났을 때(음수는 그 전) 차가 있는 곳
  if (s >= 0) return posOf(c.rk, { leg: c.i, f: Math.min(1, s / c.L.ride) }); const w = c.way; if (!w) return c.L.s.fp; if (s <= w[0][2]) return w[0];
  let a = 0, b = w.length - 1; while (b - a > 1) { const m = a + b >> 1; if (w[m][2] <= s) a = m; else b = m; } const u = (s - w[a][2]) / (w[b][2] - w[a][2] || 1); return [0, 1].map(k => w[a][k] + u * (w[b][k] - w[a][k]));
}
function roster(now) { // 자료가 바뀌어도 같은 차는 이어서 움직이도록 앞서 그린 차와 짝을 맞춥니다
  const old = cars, seen = new Map(); cars = [];
  for (const c of fleet(LIVE, now)) {
    c.way = c.me ? null : ways(c); const s = now - c.t; c.idle = s < 0 && (!c.way || s <= c.way[0][2]); // 아직 첫 정류장을 떠나지 않은 차
    if (c.idle && !c.next && (!c.way || km(c.way[0], c.L.s.fp) > .5)) continue; // 나중에 탈 차가 먼 차고지에 있거나 어디 있는지 모르면 뺍니다
    const g = c.i + (c.idle ? c.n : ''), k = c.idle ? seen.get(g) || 0 : 0; if (k && !c.next) continue; if (c.idle) seen.set(g, k + 1); // 같은 곳에서 기다리는 차는 이름표만 위로 쌓습니다
    const j = old.reduce((b, o, k) => o.rk === c.rk && o.i === c.i && o.n === c.n && o.me === c.me && Math.abs(o.t - c.t) < Math.min(5, b < 0 ? 5 : Math.abs(old[b].t - c.t)) ? k : b, -1), o = j < 0 ? null : old.splice(j, 1)[0];
    c.e = o?.e || el('kv', `<span class="tag"></span><span class="car"><i></i><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${c.L.sub ? RAIL : BUS}</svg></span>`); c.ov = o?.ov || new K.CustomOverlay({ content: c.e, yAnchor: .5, zIndex: 6 }); c.s = o && !!o.way === !!c.way ? o.s : s;
    c.e.className = 'kv' + (c.mine ? ' mine' : '') + (c.idle ? ' idle' : '') + (k ? ' more' : ''); c.e.style.setProperty('--c', c.L.color); c.e.style.setProperty('--t', c.L.ink); c.e.style.setProperty('--k', k);
    const lab = c.n + (c.me ? ' 타는 중' : s >= 0 ? '' : ' ' + when(c.t, now).replace(' 뒤', '')), h = `${esc(lab)}${c.src === 'live' ? ic('wave', 13) : c.src ? ic('cal', 13) : ''}`;
    c.lab = h; if (o?.lab !== h) c.e.firstChild.innerHTML = h;
    c.ov.setPosition(LL(c.at = c.me ? myPos(LIVE) : spot(c, c.s))); c.ov.setZIndex(c.mine ? 8 : 6); if (!o) c.ov.setMap(map); cars.push(c);
  }
  old.forEach(o => o.ov.setMap(null));
  const n = cars.filter(c => c.next && c.way && !c.idle && c.s < 0).sort((a, b) => a.s - b.s)[0], key = n ? [n.rk, n.i, n.n, Math.floor(n.t)].join() : ''; // 곧 올 차들이 지나올 길
  if (key !== tailK) { tailK = key; tail?.setMap(null); tail = n ? new K.Polyline({ map, path: [spot(n, n.s), ...n.way.filter(p => p[2] > n.s)].map(LL), strokeWeight: 5, strokeColor: n.L.color, strokeOpacity: .45, strokeStyle: 'solid' }) : null; }
}
function tidy() { // 이름표가 서로, 또는 버튼과 겹치면 차의 아래나 옆으로 옮기고, 자리가 없으면 다음 차 이름표부터 숨깁니다
  const far = $('kmap').classList.contains('far'), box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, hit = (a, b) => a[0] < b[2] + 2 && b[0] < a[2] + 2 && a[1] < b[3] + 2 && b[1] < a[3] + 2;
  const l = cars.filter(c => c.mine || !far).map(c => { const t = c.e.firstChild; return { c, r: box(c.e), w: t.offsetWidth, h: t.offsetHeight }; }), used = [...document.querySelectorAll('.mctl button,.mzoom button')].map(box);
  for (const o of l.sort((a, b) => b.c.next - a.c.next || b.c.mine - a.c.mine || a.c.t - b.c.t)) {
    const [x1, y1, x2, y2] = o.r, x = (x1 + x2) / 2, y = (y1 + y2) / 2, k = +o.c.e.style.getPropertyValue('--k'), at = { t: [x - o.w / 2, y1 - 8 - k * 24 - o.h], b: [x - o.w / 2, y2 + 8], r: [x2 + 8, y - o.h / 2], l: [x1 - 8 - o.w, y - o.h / 2] }, rc = p => [at[p][0], at[p][1], at[p][0] + o.w, at[p][1] + o.h];
    const free = p => !used.some(u => hit(u, rc(p))) && !l.some(q => q !== o && !(q.c.idle && o.c.idle) && hit(q.r, rc(p))), p = (k ? ['t'] : ['t', 'b', 'r', 'l']).find(free) || (o.c.mine ? 't' : 'x');
    o.c.e.dataset.p = p; if (p !== 'x') used.push(rc(p));
  }
}
function move(dt) { // 새 도착 시각을 받으면 건너뛰지 않고 미끄러지듯 따라갑니다
  const now = TT.now();
  for (const c of cars) {
    if (c.me || !R[c.rk]?.legs[c.i]) continue; c.s += (now - c.t - c.s) * (calm.matches ? 1 : Math.min(1, dt * 1.5));
    const p = spot(c, c.s), q = spot(c, c.s + .15), de = (q[1] - p[1]) * 88.3, dn = (q[0] - p[0]) * 110.95; if (Math.hypot(de, dn) > .001) c.e.lastChild.firstChild.style.transform = `rotate(${(Math.atan2(de, dn) * 180 / Math.PI).toFixed(0)}deg)`;
    if (km(p, c.at) > .0005) c.ov.setPosition(LL(c.at = p));
  }
}
function area() { // 곧 탈 차가 오고 있으면 정류장과 그 차들이 들어오는 범위
  const now = TT.now(), l = cars.filter(c => c.next && !c.me && c.way && !c.idle && c.t - now < 75); if (!l.some(c => c.mine && c.t - now < 40)) return null;
  const stop = l[0].L.s.fp, me = myPos(LIVE); return [stop, ...l.map(c => c.at), ...(km(me, stop) < 5 ? [me] : [])];
}
const myPos = x => gps && live() && !x.st.est ? [gps.lat, gps.lon] : posOf(x.rk, x.st);
function update() {
  draw(); const x = LIVE && R[LIVE.rk] ? LIVE : null, me = x ? myPos(x) : gps && [gps.lat, gps.lon]; roster(TT.now());
  if (me) { meE.classList.toggle('est', !!x?.st.est); meO.setPosition(LL(me)); if (!meOn) { meO.setMap(map); meOn = true; } if (follow) map.panTo(LL(me)); } // 배율은 건드리지 않습니다
  if (auto && !wide && !near && !follow && area()) refit(); tidy();
}

// ---------- 조작
$('zin').onclick = () => { auto = false; map.setLevel(map.getLevel() - 1); }; $('zout').onclick = () => { auto = false; map.setLevel(map.getLevel() + 1); };
$('fitall').onclick = () => { setFollow(false); wide = true; refit(); };
$('locme').onclick = () => { if (follow) return setFollow(false); if (!gps) startGps(true); setFollow(true); if (gps) { if (map.getLevel() > 6) map.setLevel(5); map.setCenter(LL([gps.lat, gps.lon])); } update(); };
K.event.addListener(map, 'dragstart', () => setFollow(false));
function frame(now) { // 차는 초마다 여러 번, 이름표와 내 위치는 1초마다 고칩니다
  requestAnimationFrame(frame); if (now - lastU > 1000) { lastU = now; update(); }
  if (now - last > (calm.matches ? 1000 : 60)) { move(Math.min(.2, (now - last) / 1000)); last = now; }
}

// ---------- 지도에서 고르기, 장소 검색
let pickCb = null; const hint = t => { $('hint').hidden = !t; $('app').classList.toggle('picking', !!t); if (!t) window.sheet?.('half'); $('hint').firstElementChild.textContent = t || ''; }; const hb = $('hint').lastElementChild; hb.textContent = '취소'; hb.onclick = () => { pickCb = null; hint(''); };
K.event.addListener(map, 'click', e => {
  if (!pickCb) return; const cb = pickCb, q = [e.latLng.getLat(), e.latLng.getLng()]; pickCb = null; hint(''); if (!K.services) return cb({ n: '지도에서 고른 곳', p: q });
  new K.services.Geocoder().coord2Address(q[1], q[0], (r, st) => { const a = st === 'OK' && r[0], road = a?.road_address; cb({ n: road?.building_name || road?.address_name || a?.address?.address_name || '지도에서 고른 곳', a: road?.address_name || '', p: q }); });
});
// 카카오 검색을 쓸 수 없을 때는 시간표와 같은 Transitous에서 찾습니다. 내 위치는 보내지 않고 가까운 순서는 여기서 정합니다
const spare = async (q, cb, again) => {
  try {
    const l = await (await fetch('https://api.transitous.org/api/v1/geocode?' + new URLSearchParams({ text: q, place: '37.5,127' }))).json(), out = [];
    for (const r of l) { const a = (r.areas || []).map(x => x.name).filter(x => x !== '대한민국').slice(0, 3).join(' '), p = [r.lat, r.lon], n = r.name + (r.type === 'ADDRESS' && r.houseNumber ? ' ' + r.houseNumber : ''); if (r.lat > 33 && r.lat < 39 && r.lon > 124 && r.lon < 132 && !out.some(o => o.n === n && km(o.p, p) < .3)) out.push({ n, a, c: r.type === 'STOP' ? '정류장' : r.type === 'ADDRESS' ? '주소' : '', p }); }
    if (out.every(o => o.n.startsWith(q))) out.sort((x, y) => km(x.p, START.p) - km(y.p, START.p));
    cb(out.slice(0, 12));
  } catch (e) { again ? cb([], true) : setTimeout(() => spare(q, cb, true), 700); } // 한 번은 다시 찾습니다
};
const search = !K.services ? spare : ((q, cb) => { const ad = x => ({ n: x.place_name || x.address_name, a: x.road_address_name || x.address_name, c: (x.category_name || '').split(' > ').pop(), p: [+x.y, +x.x] }); new K.services.Places().keywordSearch(q, (r, st) => { const out = st === 'OK' ? r.map(ad) : []; if (out.length > 4) return cb(out.slice(0, 12)); new K.services.Geocoder().addressSearch(q, (r2, s2) => cb([...(s2 === 'OK' ? r2.map(ad) : []), ...out], st === 'ERROR' && s2 === 'ERROR')); }); });

// ---------- 가족: 경로 지도 위에 사람마다 다른 색으로 표시합니다
let sel = null; const pick1 = id => { sel = id; for (const b of $('people').querySelectorAll('[data-u]')) { const on = b.dataset.u === id; b.classList.toggle('open', on); b.setAttribute('aria-expanded', on); if (on) setTimeout(() => $('people').scrollTo({ top: b.offsetTop + b.offsetHeight - $('people').clientHeight, behavior: 'smooth' }), 280); } }; // 누른 구성원만 펼칩니다
let fo = [], fam = { list: [], state: '' }, famOn = false, first = true;
const here = () => fam.list.filter(m => m.p), seeAll = () => { setFollow(false); auto = false; fit(map, here().map(m => m.p), $('kmap').clientHeight > 400 ? [90, 70, 90, 270] : [70, 72, 34, 260], $('kmap').clientWidth > 340); };
const pin = m => { const e = el('kf' + (m.old ? ' old' : ''), `<b>${esc(m.name)}</b><small>${esc(m.ago)}</small>`); e.style.setProperty('--c', m.color); return new K.CustomOverlay({ map, position: LL(m.p), content: e, yAnchor: 1, zIndex: 10 }); };
function go(p, side) { setFollow(false); auto = false; map.setLevel(4); map.setCenter(LL(p)); if (side && $('kmap').clientWidth < 640) map.panBy(-104, 0); } // 좁은 지도에서는 왼쪽 목록에 가리지 않게 옆으로 비킵니다
function drawFam() {
  fo.forEach(o => o.setMap(null)); fo = []; $('people').hidden = !famOn; if (!famOn) return;
  const on = here(); fo = on.filter(m => !(m.me && gps)).map(pin); // 내 위치는 파란 점이 이미 보여 줍니다
  if (first && on.length) { first = false; seeAll(); }
  const box = $('people'), out = []; if (!fam.list.length) { const p = document.createElement('p'); p.textContent = fam.state; out.push(p); }
  else { if (on.length > 1) { const b = document.createElement('button'); b.className = 'all'; b.textContent = '모두 보기'; b.onclick = () => { pick1(null); seeAll(); }; out.push(b); }
    for (const m of fam.list) {
      const mk = (t, c, ...k) => { const e = document.createElement(t); e.className = c; e.append(...k); return e; }, b = mk('button', 'who'), i = mk('i', '');
      b.style.setProperty('--c', m.color);
      b.append(i, mk('b', '', m.name), m.batt == null ? mk('span', '') : battery(m.batt), dotOr(m.st));
      if (m.p && m.eta) b.append(mk('span', 'drop', mk('span', 'one', '도착 예상', mk('b', '', m.eta))));
      b.dataset.u = m.id; b.disabled = !m.p; b.classList.toggle('open', sel === m.id); b.setAttribute('aria-expanded', sel === m.id); b.onclick = () => { if (sel === m.id) return pick1(null); pick1(m.id); go(m.p, true); }; out.push(b); } }
  const f = [...box.children].indexOf(document.activeElement); const y = box.scrollTop; box.replaceChildren(...out); box.scrollTop = y; box.children[f]?.focus();
}
function showFam(v) { famOn = v; $('famtoggle').setAttribute('aria-pressed', v); drawFam(); }
$('famtoggle').onclick = () => { first = true; showFam(!famOn); };
// ---------- 검색 결과 작은 지도: 번호를 누르면 목록에서 그 장소를 짚어 줍니다
let smap = null, sp = [];
function results(list, onPin) {
  sp.forEach(x => x.o.setMap(null)); sp = []; $('smap').hidden = !list.length; if (!list.length) return;
  smap ??= mk('smap', 9); smap.relayout();
  sp = list.map((x, i) => { const b = document.createElement('button'); b.className = 'spin'; b.textContent = i + 1; b.setAttribute('aria-label', `${i + 1}번 ${x.n}`); b.onclick = () => onPin(i); return { b, p: x.p, o: new K.CustomOverlay({ map: smap, position: LL(x.p), content: b, zIndex: 20 - i }) }; });
  fit(smap, list.slice(0, 5).map(x => x.p).filter(p => km(p, list[0].p) < 60), [28, 28, 28, 28], true);
}
function focusPin(i) { sp.forEach((x, k) => { x.b.classList.toggle('on', k === i); x.o.setZIndex(k === i ? 40 : 20 - k); }); if (sp[i] && !smap.getBounds().contain(LL(sp[i].p))) smap.panTo(LL(sp[i].p)); }

window.kk = {
  results, focusPin,
  sync: update, search, reset() { drawn = null; }, fit() { setFollow(false); wide = !S.open; near = false; update(); refit(); },
  pick(t, cb) { pickCb = cb; hint(t); window.sheet?.('peek'); },
  family(list, state) { fam = { list, state }; drawFam(); }, person(p, id) { first = false; sel = id; showFam(true); pick1(id); window.sheet?.('half'); go(p, true); }
};
window.familySync?.(); update(); fitRoute(); requestAnimationFrame(frame);
}
})();
