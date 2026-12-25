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
let shapes = [], drawn = null, follow = false, P = null, last = 0, lastU = 0;

// ---------- 노선
function draw() {
  const rk = P?.rk || LIVE?.rk, r = R[rk]; if (drawn === r) return; drawn = r; shapes.forEach(x => x.setMap(null)); shapes = []; if (!r) return;
  r.legs.forEach((L, i) => { const path = poly(r, i).map(LL), w = L.k === 'walk'; if (!w) shapes.push(new K.Polyline({ map, path, strokeWeight: 11, strokeColor: '#ffffff', strokeOpacity: 1 })); shapes.push(new K.Polyline({ map, path, strokeWeight: w ? 4 : 7, strokeColor: w ? '#2b7fe8' : L.color, strokeOpacity: 1, strokeStyle: w ? 'shortdash' : 'solid' })); });
  const n = r.nodes.length; r.nodes.forEach((q, i) => { const end = i === 0 || i === n - 1, c = end ? el('kn ' + (i ? 'e' : 's'), i ? '도착' : '출발') : el('ks'); if (!end) c.style.setProperty('--c', (r.legs[i].color || r.legs[i - 1].color || '#1a2230')); shapes.push(new K.CustomOverlay({ map, position: LL(q.p), content: c, yAnchor: end ? 1 : .5, zIndex: end ? 5 : 3 })); });
}
function fit(m, pts, pad = [92, 64, 60, 24], exact) { if (!pts.length) return; if (pts.length === 1 || pts.every(p => km(p, pts[0]) < .05)) { m.setLevel(4); return m.setCenter(LL(pts[0])); } const b = new K.LatLngBounds(); pts.forEach(p => b.extend(LL(p))); const e = $('kmap'), k = exact ? 1 : Math.min(1, e.clientHeight * .62 / (pad[0] + pad[2]), e.clientWidth * .5 / (pad[1] + pad[3])); m.setBounds(b, ...pad.map(v => Math.round(v * k))); } // 지도가 작으면 여백도 줄입니다
let auto = true; // 사용자가 지도를 움직이기 전까지는 크기가 바뀔 때 경로를 다시 맞춥니다
const fitRoute = () => { auto = true; const r = R[LIVE?.rk]; if (r) fit(map, r.legs.flatMap((L, i) => poly(r, i))); else fit(map, [START.p, END.p]); };
{ let w = 0; const off = () => { auto = false; }; for (const e of ['pointerdown', 'wheel']) $('kmap').addEventListener(e, off, { capture: true, passive: true });
  new ResizeObserver(() => { clearTimeout(w); w = setTimeout(() => { if (auto && !follow && !P && $('kmap').clientHeight > 160) fitRoute(); }, 260); }).observe($('kmap')); }
function setFollow(v) { follow = v; $('locme').setAttribute('aria-pressed', v); }

// ---------- 나와 차량
const VO = [], meE = el('kme'), meO = new K.CustomOverlay({ position: LL(START.p), content: meE, zIndex: 9 }); let meOn = false;
function veh(j, v) {
  let o = VO[j]; if (!o) { const e = el('kv', '<span class="tag"></span><span class="car"></span>'); o = VO[j] = { e, ov: new K.CustomOverlay({ content: e, yAnchor: .78, zIndex: 6 }), on: false }; }
  o.e.className = 'kv' + (v.mine ? ' mine' : '') + (v.train ? ' t' : ''); o.e.style.setProperty('--c', v.c); o.e.firstChild.textContent = v.t;
  const de = (v.q[1] - v.p[1]) * 88.3, dn = (v.q[0] - v.p[0]) * 110.95; if (de || dn) o.e.lastChild.style.transform = `rotate(${(-Math.atan2(dn, de) * 180 / Math.PI).toFixed(0)}deg)`;
  o.ov.setPosition(LL(v.p)); o.ov.setZIndex(v.mine ? 8 : 6); if (!o.on) { o.ov.setMap(map); o.on = true; }
}
function spot(t, x) { // 미리보기 시각 t에 내가 있는 곳
  const segs = x.exp.segs, o = segs.find(s => t < s.end); if (!o) return { leg: R[x.rk].legs.length, f: 0 };
  const L = R[x.rk].legs[o.i], f0 = o.i === x.st.leg ? x.st.f : 0;
  if (L.k === 'walk') return { leg: o.i, f: f0 + (1 - f0) * (t - o.start) / Math.max(.01, o.end - o.start) };
  return o.riding ? { leg: o.i, f: f0 + (1 - f0) * (t - o.start) / Math.max(.01, o.end - o.start), riding: true } : t < o.dep ? { leg: o.i, f: 0 } : { leg: o.i, f: Math.min(1, (t - o.dep) / L.ride), riding: true };
}
function update() {
  draw(); const x = P || LIVE, r = x && R[x.rk], vs = [];
  let t = 0, me = null, est = false;
  if (r) {
    t = P ? P.t : live() ? TT.now() : x.t0; const st = P ? spot(t, x) : x.st, at = (i, f) => posOf(x.rk, { leg: i, f });
    me = P ? at(st.leg, st.f) : gps && live() && !st.est ? [gps.lat, gps.lon] : at(st.leg, st.f); est = !P && !!st.est;
    const riding = P ? st.riding : st.f > 0 && r.legs[st.leg]?.k === 'ride';
    r.legs.forEach((L, i) => {
      if (L.k !== 'ride') return; const put = (f, n, mine, p) => vs.push({ p: p || at(i, f), q: at(i, Math.min(1, f + .01)), t: n, c: L.color, mine, train: L.sub });
      const seg = x.exp.segs.find(o => o.i === i), mineNow = riding && st.leg === i, dep = mineNow ? (P ? seg.dep : t - st.f * L.ride) : seg?.dep;
      if (mineNow) put(st.f, seg?.name || L.names[0], true, me); // 내가 탄 차는 언제나 내 위치에 그립니다
      const real = !P && live() && L.c === 'gtx' && window.TRAINS?.length ? TRAINS.map(z => TT.onLeg(L.s.from, L.s.to, z)).filter(f => f >= 0 && f <= 1) : null;
      if (real) { let skip = mineNow ? real.reduce((a, f) => Math.abs(f - st.f) < Math.abs(a - st.f) ? f : a, 9) : null; real.forEach(f => f !== skip && put(f, 'GTX-A', false)); return; }
      const ds = known(L, true); let twin = null; // 내가 탄 차와 같은 차가 시간표 위치에 또 나오지 않게 하나를 뺍니다
      if (mineNow && ds.length) { const c = ds.reduce((a, b) => Math.abs(b.t - dep) < Math.abs(a.t - dep) ? b : a); if (Math.abs(c.t - dep) < Math.max(12, L.ride * .3)) twin = c; }
      for (const d of ds) { const f = (t - d.t) / L.ride; if (d !== twin && f >= 0 && f <= 1) put(f, L.c === 'gtx' ? 'GTX-A ' + fmt(d.t) : d.n, !mineNow && seg && !(i >= x.exp.wait) && Math.abs(d.t - seg.dep) < .3); }
    });
  }
  const N = Math.min(vs.length, 50); for (let j = 0; j < N; j++) veh(j, vs[j]); for (let j = N; j < VO.length; j++) if (VO[j].on) { VO[j].ov.setMap(null); VO[j].on = false; }
  if (!r && gps) me = [gps.lat, gps.lon];
  if (me) { meE.classList.toggle('est', est); meO.setPosition(LL(me)); if (!meOn) { meO.setMap(map); meOn = true; } if (follow && !map.getBounds().contain(LL(me))) map.setCenter(LL(me)); else if (follow && !P) map.panTo(LL(me)); } // 배율은 건드리지 않습니다
  if (P) { $('pvc').textContent = fmt(t); $('pvt').value = 1000 * (t - P.a) / (P.b - P.a); }
}

// ---------- 조작
$('zin').onclick = () => { auto = false; map.setLevel(map.getLevel() - 1); }; $('zout').onclick = () => { auto = false; map.setLevel(map.getLevel() + 1); };
$('fitall').onclick = () => { setFollow(false); fitRoute(); };
$('locme').onclick = () => { if (follow) return setFollow(false); if (!gps && !P) startGps(true); setFollow(true); if (gps && !P) { if (map.getLevel() > 6) map.setLevel(5); map.setCenter(LL([gps.lat, gps.lon])); } update(); };
K.event.addListener(map, 'dragstart', () => setFollow(false));
function stopPv() { P = null; setFollow(false); $('pvbar').hidden = true; $('play').hidden = false; update(); }
const pp = on => { $('pvpause').innerHTML = ic(on ? 'pause' : 'play', 20); $('pvpause').setAttribute('aria-label', on ? '멈춤' : '재생'); };
$('play').onclick = () => { if (!LIVE || LIVE.done || LIVE.exp.wait < Infinity) return; const a = LIVE.t0, b = LIVE.exp.arr; P = { ...LIVE, a, b, t: a, on: true, v: Math.max(1, (b - a) / 45) }; $('play').hidden = true; $('pvbar').hidden = false; pp(true); setFollow(true); update(); };
$('pvpause').onclick = () => { P.on = !P.on; if (P.on && P.t >= P.b) P.t = P.a; pp(P.on); };
$('pvt').oninput = e => { P.on = false; pp(false); P.t = P.a + e.target.value / 1000 * (P.b - P.a); update(); };
$('pvx').onclick = stopPv;
function frame(now) { requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000); last = now; if (P?.on) { P.t = Math.min(P.b, P.t + dt * P.v); if (P.t >= P.b) { P.on = false; pp(false); } update(); } else if (now - lastU > 1000) { lastU = now; if (!P) update(); } }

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
  sync: update, search, reset() { P && stopPv(); drawn = null; }, fit() { if (!P) { setFollow(false); update(); fitRoute(); } },
  pick(t, cb) { pickCb = cb; hint(t); window.sheet?.('peek'); },
  family(list, state) { fam = { list, state }; drawFam(); }, person(p, id) { first = false; sel = id; showFam(true); pick1(id); window.sheet?.('half'); go(p, true); }
};
window.familySync?.(); update(); fitRoute(); requestAnimationFrame(frame);
}
})();
