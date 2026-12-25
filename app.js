// 앱의 흐름: 다시 그리기, 실시간 갱신, 길찾기, 휴대폰 위치. 계산은 core.js, 그리기는 view.js, 고르는 창은 pick.js에 있습니다.
let busy = false, err = '', gpsMsg = '', gpsOff = false; // busy: 길찾기 요청 중, gpsOff: 위치 권한이 꺼짐

// ---------- 다시 그리기
let soon = 0;
const redraw = () => { clearTimeout(soon); soon = setTimeout(render, 60); }; // 여러 자료가 한꺼번에 와도 한 번만 그립니다
function compute(k, by) { // 경로 하나의 현재 지점과 시각
  const st = stateOf(k);
  if (S.mode === 'go') return { st, t: by, exp: plan(k, st, by) };
  const b = S.mode === 'last' && !R[k].legs.some(isRide) ? { t: TT.now() } : back(k, by), exp = plan(k, st, b.t);
  if (b.wait) exp.wait = 0;
  return { st, exp, t: b.t };
}
function keepFocus(draw) { // 다시 그려도 키보드 위치를 지킵니다
  const f = document.activeElement?.closest('#list,#detail') && document.activeElement, key = f && ['r', 'n', 'act'].find(x => f.dataset[x]);
  const sel = key ? `[data-${key}="${f.dataset[key]}"]` : f?.tagName === 'SUMMARY' ? `details[data-i="${f.parentNode.dataset.i}"] summary` : '';
  draw(); if (!sel || f.isConnected && f.offsetParent) return;
  (document.querySelector(`#panel section:not([hidden]) ${sel}`) || S.open && document.querySelector('.back') || $('list').querySelector('.rt'))?.focus({ preventScroll: true });
}
function render() {
  clearTimeout(soon); if (TT.day0() !== today) { S.tom = false; build(); } // 자정이 지나면 날짜를 새로 잡습니다
  TT.ready().then(VIEW.sources);
  const by = S.mode === 'go' ? t0() : goal(), ks = Object.keys(R), res = {}; VIEW.top(by);
  for (const k of ks) res[k] = compute(k, by);
  const fast = ks.slice().sort(VIEW.order(res))[0], rk = R[S.route] ? S.route : fast, x = res[rk], open = !!x && S.open && rk === S.route;
  if (x && S.route) remember(rk, x.st, x.exp); else mem = null;
  LIVE = x ? { rk, st: x.st, exp: x.exp, t0: x.t, done: x.st.leg >= R[rk].legs.length } : null;
  $('list').hidden = open; $('detail').hidden = !open;
  keepFocus(() => { if (open) VIEW.detail(rk, x.st, x.exp, x.t); else VIEW.list(res, fast, by, { busy, err }); });
  VIEW.geo(x?.st, gpsMsg, gpsOff); window.kk?.sync(); window.familyEta?.();
}

// ---------- 실시간 갱신: 화면에 보이고, 40분 안에 탈 차만
let polling = false;
async function poll() {
  if (polling || document.hidden || !live() || !LIVE) return;
  polling = true;
  try {
    const can = await TT.ready(), jobs = new Map(); if (!LIVE) return;
    for (const k of S.open ? [LIVE.rk] : Object.keys(R)) for (const o of plan(k, stateOf(k), t0()).segs) {
      const L = R[k].legs[o.i]; if (!isRide(L) || o.riding || o.start - TT.now() > 40 || !(L.sub ? can.subway : can.bus)) continue;
      const id = L.c === 'gtx' ? 'gtx' : L.names + '|' + L.s.fp; (jobs.get(id) || jobs.set(id, []).get(id)).push(L); // 여러 경로가 같은 차를 타면 한 번만 묻습니다
    }
    await Promise.all([...jobs].map(async ([id, legs]) => {
      if (id === 'gtx') { const l = await TT.trains(); if (l) for (const L of legs) L.live = TT.gtxLive(L.s.from, L.s.to, l); }
      else { const v = await TT.live({ ...legs[0].s, ids: legs.find(L => L.tt?.ids?.length)?.tt.ids }); if (v) for (const L of legs) L.live = v; }
    }));
    if (jobs.size) redraw();
  } finally { polling = false; }
}

// ---------- 길찾기
async function find(force) {
  if (busy) return; // 끝나면 아래에서 바뀐 출발지와 도착지로 다시 찾습니다
  build(); err = '';
  if (!S.on) return render(); // 경로 탐색을 누르기 전에는 찾지 않습니다
  if (V && !force) return render();
  if (!ROUTES.ready()) { err = '길찾기 서버가 연결되어 있지 않습니다.'; return render(); }
  const asked = trip; busy = true; render();
  try { await ROUTES.find(START.p, END.p); } catch (e) { console.warn(e); err = e.message; }
  busy = false; if (asked !== trip) return find();
  build(); render(); window.kk?.fit(); setTimeout(poll, 1500);
}
const here = () => ({ n: '현재 위치', a: '', p: [gps.lat, gps.lon] });
function setTrip(a, b) {
  if (!chosen(a) && chosen(b) && gps) a = here(); // 출발지를 고른 적이 없으면 지금 있는 곳에서 떠납니다
  trip = { start: a, end: b }; store(TK, trip); Object.assign(S, { route: null, open: false, man: { leg: 0, f: 0 } }); mem = null;
  START = a; END = b;
  if (!chosen(a) || !chosen(b)) { render(); return window.askPlace?.(chosen(b) ? 'start' : 'end'); } // 둘 다 정해져야 경로 화면을 엽니다
  routeMode(true); window.kk?.reset(); find().then(() => window.kk?.fit());
}

// ---------- 가족 위치가 먼저, 경로는 "경로 탐색"을 눌렀을 때만
function routeMode(on) {
  S.on = on; $('app').dataset.route = on ? 'on' : 'off';
  if (on) window.tab?.('route'); else { Object.assign(S, { route: null, open: false }); window.tab?.('fam'); }
}
function routeOpen() { // 지난번 도착지가 있으면 바로 찾고, 처음이면 도착지부터 묻습니다
  if (!chosen(trip.end)) return window.askPlace?.('end');
  setTrip(gps && (!chosen(trip.start) || trip.start.n === '현재 위치') ? here() : trip.start, trip.end); // "현재 위치"는 지금 있는 곳으로 다시 잡습니다
}
function routeClose() { routeMode(false); build(); mem = null; render(); window.kk?.home(); }
$('routego').onclick = routeOpen; $('routeclose').onclick = $('routeclose2').onclick = routeClose;
function setAt(v, tom, mode = 'go') { // 출발·도착 시각이나 막차를 고름. v가 비면 지금
  S.mode = mode; S.at = v; S.tom = (!!v || mode === 'last') && !!tom; if (mode !== 'go') S.man = { leg: 0, f: 0 };
  $('panel').scrollTop = 0; render();
}

// ---------- 누르기
$('swap').onclick = () => { const b = $('swap'); b.classList.remove('turn'); void b.offsetWidth; b.classList.add('turn'); setTrip(trip.end, trip.start); };
$('again').onclick = () => find(true);
const ACT = {
  tom: () => setAt(S.at, true, S.mode),
  back: () => { S.open = false; render(); window.kk?.fit(); },
  find: () => find(true),
  gps: () => startGps(true),
  fromhere: () => { if (gps) setTrip({ n: '현재 위치', a: '', p: [gps.lat, gps.lon] }, trip.end); }
};
$('panel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.r) { S.route = b.dataset.r; S.open = true; render(); window.kk?.fit(); window.tab?.('route'); $('panel').scrollTop = 0; poll(); }
  else if (b.dataset.n) { S.man = { leg: +b.dataset.n, f: 0 }; render(); }
  else ACT[b.dataset.act]?.();
});

// ---------- 휴대폰 위치
let watch = null;
function onFix(c) {
  const at = Date.now(), p = [c.latitude, c.longitude]; let v = c.speed;
  if (!Number.isFinite(v)) { // 속도를 주지 않는 기기에서는 앞 위치와 비교해 구합니다
    const dt = gps ? (at - gps.at) / 1000 : 0; v = dt > 4 && dt < 90 && c.accuracy < 60 ? km(p, [gps.lat, gps.lon]) * 1000 / dt : gps?.v || 0;
  }
  gps = { lat: p[0], lon: p[1], acc: c.accuracy || 50, v, at }; gpsMsg = ''; redraw(); window.familyGps?.();
}
function startGps(asked) { // asked: 켜기를 눌러 다시 물었는데도 막혀 있으면 어디서 푸는지 알려 줍니다
  if (!navigator.geolocation) { gpsMsg = '이 브라우저는 위치 기능이 없습니다.'; return render(); }
  if (watch != null) navigator.geolocation.clearWatch(watch);
  gpsMsg = ''; gpsOff = false;
  const fail = e => {
    if (e.code === 1) { gps = null; gpsOff = !asked; gpsMsg = asked ? '사이트 설정에서 위치를 허용해 주세요' : '위치가 꺼져 출발지에서 계산했어요'; }
    else if (!gps) gpsMsg = '위치를 잡지 못해 출발지에서 계산했어요';
    redraw();
  };
  watch = navigator.geolocation.watchPosition(p => onFix(p.coords), fail, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
navigator.permissions?.query({ name: 'geolocation' }).then(p => { p.onchange = () => { if (p.state === 'granted') startGps(); }; }).catch(() => {}); // 설정에서 허용하면 바로 다시 잡습니다

// ---------- 시작
find(); startGps(); setTimeout(poll, 4000); setInterval(poll, 30000);
setInterval(() => { if (!document.hidden) render(); }, 10000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); poll(); } });
