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
const nowGo = () => Object.assign(S, { mode: 'go', at: '', tom: false });
function render() {
  clearTimeout(soon);
  if (TT.day0() !== today) { if (S.at && !S.tom) nowGo(); S.tom = false; build(); } // 자정이 지나면 날짜를 새로 잡습니다
  if (S.at && S.mode === 'go' && clock() < TT.now() - 1) nowGo(); // 고른 출발 시각이 지나면 '지금 출발'로 돌아갑니다. 내일로 넘어가지 않습니다
  TT.ready().then(VIEW.sources);
  const by = S.mode === 'go' ? t0() : goal(), ks = Object.keys(R), res = {}; VIEW.top(by);
  for (const k of ks) res[k] = compute(k, by);
  const fast = ks.slice().sort(VIEW.order(res))[0], rk = R[S.route] ? S.route : fast, x = res[rk], open = !!x && S.open && rk === S.route;
  if (x && S.route) remember(rk, x.st, x.exp); else mem = null;
  LIVE = x ? { rk, st: x.st, exp: x.exp, done: x.st.leg >= R[rk].legs.length } : null;
  $('list').hidden = open; $('detail').hidden = !open; $('app').dataset.open = open ? 'on' : 'off'; $('grab').setAttribute('aria-label', open ? '경로 접기' : '경로 자세히 보기');
  keepFocus(() => { if (open) VIEW.detail(rk, x.st, x.exp, x.t); else VIEW.list(res, fast, by, { busy, err }); }); $('again').classList.toggle('busy', busy); if (!open && !busy) MO.rise($('list'));
  VIEW.geo(x?.st, gpsMsg, gpsOff); drawAsk(); if (!open) keepCard(rk); window.kk?.sync(); window.familyEta?.();
  if (x && Date.now() - polled > 40000) poll(); // 다른 탭에 있다 돌아왔을 때
}

// ---------- 실시간 갱신: 화면에 보이고, 40분 안에 탈 차만
let polling = false, polled = 0;
async function poll() {
  if (polling || !live() || !LIVE || !showing('route') && !showing('map')) return; // 설정 탭에서는 묻지 않습니다
  polling = true; polled = Date.now();
  try {
    const can = await TT.ready(), jobs = new Map(); if (!LIVE) return;
    for (const k of S.open ? [LIVE.rk] : Object.keys(R)) for (const o of plan(k, stateOf(k), t0()).segs) {
      const L = R[k].legs[o.i]; if (!isRide(L) || o.riding || o.start - TT.now() > 40 || !(L.sub ? can.subway : can.bus)) continue;
      const id = L.c === 'gtx' ? 'gtx' : L.names + '|' + L.s.fp + '|' + (L.sub ? L.s.stops[1] : ''); (jobs.get(id) || jobs.set(id, []).get(id)).push(L); // 여러 경로가 같은 차를 타면 한 번만 묻습니다
    }
    await Promise.all([...jobs].map(async ([id, legs]) => {
      if (id === 'gtx') { const l = await TT.trains(); if (l) for (const L of legs) L.live = TT.gtxLive(L.s.from, L.s.to, l); }
      else { const v = await TT.live({ ...legs[0].s, ids: legs.find(L => L.tt?.ids?.length)?.tt.ids }); if (v) for (const L of legs) L.live = v; }
    }));
    if (jobs.size) redraw();
  } finally { polling = false; }
}

// ---------- 길찾기
let turn = 0; // 늦게 온 옛 답을 버리는 번호
async function find(force) {
  if (busy && force) return;
  const my = ++turn, sig = k => R[k]?.legs.filter(isRide).map(L => L.names[0] + L.s.to).join(), was = S.route && sig(S.route); // sig: 다시 찾으면 순서가 바뀌므로 보던 경로를 타는 차로 알아봅니다
  build(); err = ''; busy = false; polled = Date.now();
  if (!S.on) return render(); // 경로 탐색을 누르기 전에는 찾지 않습니다
  if (V && !force) { render(); setTimeout(poll, 1500); return; }
  if (!ROUTES.ready()) { err = '길찾기 서버가 연결되어 있지 않습니다.'; return render(); }
  let bad = ''; busy = true; render();
  try { await ROUTES.find(START.p, END.p); } catch (e) { console.warn(e); bad = e.message; }
  if (my !== turn) return; // 그 사이 다른 곳을 찾거나 경로를 닫았습니다
  busy = false; err = bad; polled = Date.now(); build();
  if (was && sig(S.route) !== was) { S.route = Object.keys(R).find(k => sig(k) === was) || null; S.open &&= !!S.route; mem = null; }
  render(); if (Object.keys(R).length) MO.rise($('list'), true); window.kk?.fit(); setTimeout(poll, 1500);
}
const HERE = '현재 위치', hereAt = (lat, lon) => ({ n: HERE, a: '', p: [lat, lon] }), here = () => hereAt(gps.lat, gps.lon);
function setTrip(a, b) {
  if (!chosen(a) && chosen(b) && gps) a = here(); // 출발지를 고른 적이 없으면 지금 있는 곳에서 떠납니다
  trip = { start: a, end: b }; store(TK, trip); Object.assign(S, { route: null, open: false, man: { leg: 0, f: 0 } }); mem = null;
  START = a; END = b;
  if (!chosen(a) || !chosen(b)) { render(); return window.askPlace?.(chosen(b) ? 'start' : 'end'); } // 둘 다 정해져야 경로 화면을 엽니다
  routeMode(true); window.kk?.reset(); find().then(() => S.on && window.kk?.fit());
}

// ---------- 가족 위치가 먼저, 경로는 경로 탭에서 갈 곳을 골랐을 때만
function routeMode(on) {
  const begin = on && !S.on; S.on = on; $('app').dataset.route = on ? 'on' : 'off';
  if (on) { showSpot(null); window.tab?.('route'); if (begin && PHONE.matches) MO.drop($('top'), -60, 280); } else { Object.assign(S, { route: null, open: false }); window.tab?.('map'); }
}
// 지금 있는 곳에서 그곳까지. 받아 둔 위치가 1분 넘게 지났으면 새로 묻습니다. 끝내 모르면 지난번 출발지에서. 다만 지난번의 '현재 위치'는 지금 있는 곳이 아니므로 출발지를 고르게 합니다
let going = 0;
function goTo(x) {
  if (gps && Date.now() - gps.at < 6e4) return setTrip(here(), x);
  const my = ++going, was = trip, said = $('askgo').lastElementChild, q = said.dataset.q ||= said.textContent, go = a => { if (my !== going) return; going++; said.textContent = q; if (trip === was && (!PHONE.matches || $('app').dataset.tab === 'route')) setTrip(a, x); };
  const rest = () => go(gps ? here() : trip.start.n === HERE ? NONE : trip.start); if (!navigator.geolocation) return rest();
  window.tab?.('route'); said.textContent = '위치를 확인하는 중입니다'; setTimeout(rest, 6000); whereAmI(c => { onFix(c); go(here()); }, rest);
}
function routeClose() { routeMode(false); turn++; busy = false; build(); mem = null; render(); window.kk?.home(); }
$('routeclose').onclick = $('routeclose2').onclick = routeClose;

// 경로가 없을 때의 경로 탭: 갈 곳을 묻고, 지난번 도착지와 최근 검색은 한 번에 누를 수 있게 둡니다
let asks = [], askKey = null; const FAMILY_AT = '가족 위치'; // family.js의 "가는 길"이 도착지에 붙이는 표시
function drawAsk() {
  const seen = new Set(), l = S.on ? [] : [chosen(trip.end) && trip.end, ...(window.recentPlaces?.() || [])].filter(x => x && x.n !== HERE && x.a !== FAMILY_AT && !seen.has(x.n) && seen.add(x.n)).slice(0, 5); // 사람은 움직이므로 남겨 두지 않습니다
  const key = l.map(x => x.n + x.p).join('|'); if (key === askKey) return;
  asks = l; askKey = key; $('askq').replaceChildren(...l.map((x, i) => { const b = document.createElement('button'); b.textContent = x.n; b.dataset.i = i; return b; }));
}
$('askgo').onclick = () => window.askPlace?.('end');
$('askq').onclick = e => { const x = asks[e.target.closest('button')?.dataset.i]; if (x) goTo(x); };

// 휴대폰에서는 경로 카드를 옆으로 넘깁니다. 넘겨서 멈춘 카드의 경로를 지도에 그립니다
let swiped = 0, settle = 0;
const cardAt = l => { const x = l.getBoundingClientRect().left, d = c => Math.abs(c.getBoundingClientRect().left - x); return [...l.querySelectorAll('.rt')].reduce((a, c) => !a || d(c) < d(a) ? c : a, null); };
$('list').addEventListener('scroll', () => {
  swiped = Date.now(); clearTimeout(settle);
  settle = setTimeout(() => {
    const l = $('list'), c = l.scrollWidth > l.clientWidth + 4 && cardAt(l);
    if (c && LIVE && c.dataset.r !== LIVE.rk) { S.route = c.dataset.r; render(); window.kk?.fit(); poll(); }
  }, 140);
}, { passive: true });
function keepCard(rk) { // 다시 그려도(순서가 바뀌어도) 보고 있던 카드에 머뭅니다. 카드가 보일 때만 잽니다: 재는 동안 화면 전체의 배치를 새로 셈합니다
  const l = $('list'); if (!rk || !PHONE.matches || $('app').dataset.tab !== 'route' || Date.now() - swiped < 400) return;
  const c = l.querySelector(`.rt[data-r="${rk}"]`), now = c && l.scrollWidth > l.clientWidth + 4 && cardAt(l); if (now && c !== now) l.scrollLeft += c.getBoundingClientRect().left - now.getBoundingClientRect().left;
}

// 휴대폰에서는 카드 위 손잡이를 끌어올리면 고른 경로가 단계별로 펼쳐지고, 끌어내리면 다시 접힙니다. 누르기만 해도 됩니다
const resize = (change, from) => PHONE.matches ? MO.size($('sheet'), change, from) : change(); // 카드가 새 크기로 부드럽게 붙습니다
const sheetOpen = on => resize(() => sheetTo(on));
function sheetTo(on) {
  if (!LIVE || on === S.open) return;
  if (on) { S.route = LIVE.rk; S.open = true; } else S.open = false;
  render(); window.kk?.fit(); $('panel').scrollTop = 0; if (on) poll();
}
{
  const g = $('grab'), sh = $('sheet'); let from = null, moved = false, tall = 0;
  const end = e => {
    if (!from) return; const d = from.y - e.clientY; from = null; cancelAnimationFrame(tall); tall = 0;
    resize(() => { sh.removeAttribute('style'); if (moved && Math.abs(d) >= 40) sheetTo(d > 0); }, sh.offsetHeight);
  };
  g.onpointerdown = e => { const h = sh.offsetHeight; from = { y: e.clientY, at: e.clientY, h, min: Math.min(h, 150), max: $('stage').clientHeight * .6 }; moved = false; g.setPointerCapture?.(e.pointerId); };
  g.onpointermove = e => {
    if (!from) return; from.at = e.clientY; if (Math.abs(from.y - from.at) > 6) moved = true; if (!moved) return;
    tall ||= requestAnimationFrame(() => { tall = 0; if (!from) return; sh.style.maxHeight = 'none'; sh.style.height = Math.max(from.min, Math.min(from.max, from.h + from.y - from.at)) + 'px'; }); // 끄는 동안 손가락을 따라갑니다. 한 화면에 한 번만 고칩니다
  };
  g.onpointerup = end; g.onpointercancel = () => { from = null; cancelAnimationFrame(tall); tall = 0; sh.removeAttribute('style'); };
  g.onclick = () => { if (!moved) sheetOpen(!S.open); moved = false; };
}

// 지도에서 찾은 장소 하나: 지도에 표시하고 아래 카드에서 "여기로 경로"를 고릅니다
let spot = null;
function showSpot(x) {
  spot = x || null; $('app').dataset.spot = spot ? 'on' : 'off'; $('spot').hidden = !spot;
  if (spot) { const b = document.createElement('b'), a = document.createElement('small'); b.textContent = spot.n; a.textContent = spot.a || ''; $('spott').replaceChildren(b, a); window.tab?.('map'); }
  window.kk?.spot(spot);
}
$('spotx').onclick = () => showSpot(null);
$('spotgo').onclick = () => { const x = spot; showSpot(null); if (x) goTo(x); };
$('seek').onclick = () => window.askPlace?.('place');
function setAt(v, tom, mode = 'go') { // 출발·도착 시각이나 막차를 고름. v가 비면 지금
  S.mode = mode; S.at = v; S.tom = false; S.tom = (!!v || mode === 'last') && !!tom || !!v && clock() < TT.now() - 1; // 이미 지난 시각이면 내일
  if (mode !== 'go') S.man = { leg: 0, f: 0 };
  $('panel').scrollTop = 0; render();
}

// ---------- 누르기
$('swap').onclick = () => { setTrip(trip.end, trip.start); for (const i of ['tS', 'tE']) MO.fade($(i), 260); };
$('again').onclick = () => find(true);
const ACT = {
  tom: () => setAt(S.at, true, S.mode),
  back: () => resize(() => { S.open = false; render(); window.kk?.fit(); }),
  find: () => find(true),
  gps: () => startGps(true),
  ride: () => LIVE && window.rideSheet?.(R[LIVE.rk]), // family.js. 탑승 알림을 받을 수 있는 앱에서만 있습니다
  fromhere: () => { if (gps) setTrip(here(), trip.end); }
};
$('panel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.r) resize(() => { S.route = b.dataset.r; S.open = true; render(); window.kk?.fit(); window.tab?.('route'); $('panel').scrollTop = 0; poll(); });
  else if (b.dataset.n) { S.man = { leg: +b.dataset.n, f: 0 }; render(); }
  else ACT[b.dataset.act]?.();
});

// ---------- 휴대폰 위치
// 정확한 위치(GPS)는 실내에서 잡히지 않을 때가 많습니다. 그래서 대략 위치(와이파이·기지국)도 함께 받아, 정확한 것이 없을 때 씁니다
let watch = null, watch2 = null, fineAt = 0; // fineAt: 정확한 위치를 마지막으로 받은 때
function onFix(c) {
  const at = Date.now(), p = [c.latitude, c.longitude]; let v = c.speed;
  if (!Number.isFinite(v)) { // 속도를 주지 않는 기기에서는 앞 위치와 비교해 구합니다
    const dt = gps ? (at - gps.at) / 1000 : 0; v = dt > 4 && dt < 90 && c.accuracy < 60 ? km(p, [gps.lat, gps.lon]) * 1000 / dt : gps?.v || 0;
  }
  const fresh = !gps || !!gpsMsg; // 처음 잡았거나 안내 글이 떠 있었으면 바로 그립니다
  gps = { lat: p[0], lon: p[1], acc: c.accuracy || 50, v, at }; gpsMsg = ''; fixDraw(p, at, fresh); window.familyGps?.();
}
let drawnAt = 0, drawnP = null, lazy = 0;
function fixDraw(p, now, fresh) { // 위치는 1초마다도 오지만, 화면은 4초에 한 번 또는 8m 넘게 움직였을 때만 다시 그립니다 (배터리). 받은 위치 자체는 늘 gps에 바로 들어갑니다
  if (fresh || !drawnP || now - drawnAt >= 4000 || km(p, drawnP) >= .008) { clearTimeout(lazy); lazy = 0; drawnAt = now; drawnP = p; return redraw(); }
  lazy ||= setTimeout(() => { lazy = 0; drawnAt = Date.now(); if (gps) drawnP = [gps.lat, gps.lon]; redraw(); }, 4000 - (now - drawnAt)); // 마지막 위치는 조금 뒤에 한 번
}
function startGps(asked) { // asked: 켜기를 눌러 다시 물었는데도 막혀 있으면 어디서 푸는지 알려 줍니다
  if (!navigator.geolocation) { gpsMsg = '이 브라우저는 위치 기능이 없습니다.'; return render(); }
  for (const w of [watch, watch2]) if (w != null) navigator.geolocation.clearWatch(w);
  gpsMsg = ''; gpsOff = false;
  const fail = e => {
    if (e.code === 1) { gps = null; gpsOff = !asked; gpsMsg = !asked ? '위치가 꺼져 출발지에서 계산했어요' : oldApp() ? '앱을 업데이트하면 내 위치를 쓸 수 있어요 (설정 탭 → 앱)' : window.WhereUatApp ? '휴대폰 설정의 앱 권한에서 위치를 허용해 주세요' : '사이트 설정에서 위치를 허용해 주세요'; }
    else if (!gps) gpsMsg = '위치를 잡지 못해 출발지에서 계산했어요';
    redraw();
  };
  watch = navigator.geolocation.watchPosition(p => { fineAt = Date.now(); onFix(p.coords); }, fail, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  watch2 = navigator.geolocation.watchPosition(p => { // 정확한 위치가 30초 넘게 없을 때만. 방금 잡은 것보다 훨씬 부정확하면 2분은 앞의 것을 둡니다
    const c = p.coords, now = Date.now();
    if (now - fineAt > 30000 && (!gps || now - gps.at > 120000 || c.accuracy <= gps.acc * 1.5)) onFix(c);
  }, () => {}, { enableHighAccuracy: false, maximumAge: 30000, timeout: 60000 });
}
function whereAmI(ok, no) { // 한 번 묻기. 정확한 위치를 4초까지 기다리고, 그때까지 없으면 먼저 온 대략 위치를 씁니다. no(e): e.code가 1이면 권한이 꺼진 것
  const g = navigator.geolocation; let done = false, rough = null, hiDead = false, loDead = false, late = false, timer = 0;
  const end = (c, e) => { if (done) return; done = true; clearTimeout(timer); if (!c) return no(e); if (gpsOff) startGps(); ok(c); }; // 꺼져 있던 권한이 켜졌으면 지도의 내 위치도 다시 잡습니다
  const settle = e => { if (rough && (hiDead || late || rough.accuracy <= 50)) end(rough); else if (hiDead && loDead) end(null, e); };
  const dead = hi => e => { if (e.code === 1) return end(null, e); if (hi) hiDead = true; else loDead = true; settle(e); };
  timer = setTimeout(() => { late = true; settle(); }, 4000);
  g.getCurrentPosition(p => end(p.coords), dead(true), { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  g.getCurrentPosition(p => { rough = p.coords; settle(); }, dead(false), { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 });
}
const oldApp = () => !!window.WhereUatApp && !window.WhereUatApp.appInfo; // 1.6까지의 앱은 화면의 위치 요청을 잘못 거절합니다. 권한 탓이 아니라 업데이트하면 풀립니다
const noGps = e => e?.code !== 1 ? '위치를 잡지 못했습니다. 휴대폰의 위치(GPS)가 켜져 있는지 보고 다시 누르거나, "지도에서 선택"을 써 주세요.' // 까닭에 맞게: 못 잡은 것과 권한이 꺼진 것은 고치는 곳이 다릅니다
  : oldApp() ? '앱을 새 버전으로 올려야 현재 위치를 쓸 수 있습니다. 설정 탭 맨 아래 "앱"에서 업데이트해 주세요.' : window.WhereUatApp ? '위치 권한이 꺼져 있습니다. 휴대폰 설정 → 앱 → WhereUat → 권한에서 위치를 허용해 주세요.' : '위치 권한이 꺼져 있습니다. 브라우저의 사이트 설정에서 위치를 허용해 주세요.';
navigator.permissions?.query({ name: 'geolocation' }).then(p => { p.onchange = () => { if (p.state === 'granted') startGps(); }; }).catch(() => {}); // 설정에서 허용하면 바로 다시 잡습니다

// ---------- 시작
find(); startGps(); setTimeout(poll, 4000); setInterval(poll, 30000);
setInterval(() => { if (!document.hidden) render(); }, 10000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); poll(); } });
