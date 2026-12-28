// 고르는 창 두 개: 시간 설정과 장소 검색
(() => {
const make = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };

// ---------- 시간 설정: 출발, 도착, 막차
const ROW = 44, time = $('time');
function wheel(id, items, change) { // 돌려서 고르는 칸
  const w = $(id), last = items.length - 1, clamp = i => Math.max(0, Math.min(last, i)), pos = () => clamp(Math.round(w.scrollTop / ROW)); let at = -1;
  const go = (i, smooth) => w.scrollTo({ top: clamp(i) * ROW, behavior: smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant' });
  const rows = items.map((t, i) => { const d = make('div', '', '' + t); d.onclick = () => go(i, true); return d; });
  const seen = () => {
    const i = pos(); if (i === at) return;
    rows[at]?.classList.remove('on'); rows[at = i].classList.add('on'); w.setAttribute('aria-valuenow', i); w.setAttribute('aria-valuetext', items[i]); change();
  };
  w.tabIndex = 0; w.setAttribute('role', 'spinbutton'); w.setAttribute('aria-valuemin', 0); w.setAttribute('aria-valuemax', last); w.append(...rows);
  w.onscroll = seen; w.onkeydown = e => { const d = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[e.key]; if (d) { e.preventDefault(); go(pos() + d); } };
  return { get: pos, now: () => at, set: i => { go(i); seen(); } };
}
const W = {}; let mode = 'go';
const picked = (k = 'get') => W.d[k]() * 1440 + W.a[k]() * 720 + W.h[k]() % 12 * 60 + W.m[k](); // now: 돌리는 동안에는 자리를 다시 재지 않습니다
function explain() { // 고른 값으로 무엇을 찾는지
  if (!W.m) return;
  const past = picked('now') < TT.now() - 1, arr = mode === 'arr';
  $('tmsg').textContent = mode === 'last' ? '마지막 차를 타려면 몇 시에 나서야 하는지 찾습니다.' : past ? `이미 지난 시각이라 내일 ${arr ? '도착으로' : '출발로'} 찾습니다.` : arr ? '이 시각까지 도착하는 가장 늦은 출발을 찾습니다.' : '';
}
function setMode(m) { mode = m; time.dataset.m = m; for (const b of $('tmode').children) b.setAttribute('aria-pressed', b.dataset.m === m); explain(); }
W.d = wheel('wd', ['오늘', '내일'], explain); W.a = wheel('wa', ['오전', '오후'], explain);
W.h = wheel('wh', [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], explain); W.m = wheel('wm', [...Array(60).keys()].map(two), explain);
$('tmode').onclick = e => { const m = e.target.closest('button')?.dataset.m; if (m) setMode(m); };
$('whenb').onclick = () => {
  time.showModal(); setMode(S.mode);
  const t = S.mode === 'last' ? Math.floor(TT.now() % 1440) + (S.tom ? 1440 : 0) : Math.round(S.mode === 'arr' ? goal() : t0()), m = t % 1440;
  W.d.set(t >= 1440 ? 1 : 0); W.a.set(m >= 720 ? 1 : 0); W.h.set(Math.floor(m / 60) % 12); W.m.set(m % 60); explain();
};
$('tok').onclick = () => { const t = picked(); time.close(); if (mode === 'last') setAt('', t >= 1440, 'last'); else setAt(fmt(t), t >= 1440, mode); };
$('now').onclick = () => { time.close(); setAt(''); };
$('tclose').onclick = () => time.close(); closeOutside(time);

// ---------- 장소 검색
const RK = 'recent-v1', find = $('find'), box = $('pq'), out = $('pr'), say = t => { $('pm').textContent = t; }, oops = t => { say(t); MO.shake($('pm')); }; // oops: 안 된 까닭은 한 번 흔들어 알립니다
const recent = () => { const l = load(RK, []); return Array.isArray(l) ? l.map(okP).filter(Boolean) : []; }; window.recentPlaces = recent;
let which = 'start', typing = 0, seq = 0, done = null; // which: 고르는 쪽(start, end), 지도에서 볼 장소(place), 고른 곳을 돌려받기만 할 때(pin). done: pin일 때 고른 곳을 받을 함수. seq: 늦게 온 옛 검색 결과를 버리는 번호
const icon = d => { const i = make('i'); i.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${d}</svg>`; return i; };
const PIN = '<path fill-rule="evenodd" d="M12 22s7.5-7 7.5-12.5a7.5 7.5 0 0 0-15 0C4.5 15 12 22 12 22zm0-9.7a2.8 2.8 0 1 1 0-5.6 2.8 2.8 0 0 1 0 5.6z" fill="currentColor"/>', CLOCK = '<path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', LENS = '<path d="M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>', FILL = '<path d="M18 18L7 7M7 15V7h8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
function setPlace(w, q) {
  const v = okP(q); if (!v) return;
  if (v.n !== HERE) store(RK, [v, ...recent().filter(x => x.n !== v.n)].slice(0, 8));
  if (w === 'place') return showSpot(v); // 장소만 찾을 때는 지도에 보여 주기만 합니다
  if (w === 'pin') { const f = done; done = null; return f?.(v); } // 알림에 쓸 장소처럼, 고른 곳만 돌려줍니다
  if (w === 'end' && trip.start.n === HERE) return goTo(v); // 출발지가 현재 위치면 지금 있는 곳으로 새로 잡습니다
  setTrip(w === 'start' ? v : trip.start, w === 'end' ? v : trip.end);
}
function mark(t, q) { // 검색어와 같은 부분을 강조합니다
  const k = q ? t.toLowerCase().indexOf(q.toLowerCase()) : -1;
  return k < 0 ? make('b', '', t) : make('b', '', t.slice(0, k), make('mark', '', t.slice(k, k + q.length)), t.slice(k + q.length));
}
const away = p => { const d = km(p, [gps.lat, gps.lon]); return d < 1 ? Math.round(d * 100) * 10 + 'm' : (d < 10 ? d.toFixed(1) : Math.round(d)) + 'km'; };
function row(x, i, sign, q) { // 장소 한 줄. q가 있으면 번호, 거리, 업종을 붙입니다
  const s = make('span', '', mark(x.n, q)), n = icon(sign), b = make('button', 'pl', n, s), extra = q ? [gps && away(x.p), x.c].filter(Boolean).join(', ') : '';
  if (x.a) s.append(make('small', '', x.a));
  if (extra) s.append(make('small', 'ex', extra));
  if (q) { n.className = 'num'; n.textContent = i + 1; b.dataset.i = i; b.onpointerenter = b.onfocus = () => point(i); }
  b.onclick = () => { find.close(); setPlace(which, x); };
  return b;
}
function group(title, places, { clear, sign = PIN, q = '' } = {}) {
  if (!places.length) return;
  const h = make('h3', q && 'sr', title), l = places.map((x, i) => row(x, i, sign, q));
  if (clear) { const b = make('button'); b.innerHTML = ic('trash'); b.setAttribute('aria-label', '최근 검색 모두 지우기'); b.title = '최근 검색 모두 지우기'; b.onclick = () => { store(RK, []); b.disabled = true; let left = l.length; for (const x of l) MO.fold(x, () => { if (!--left && l[0].isConnected) suggest(); }); }; h.append(b); }
  out.append(h, ...l);
}
function point(i, scroll) { // 목록과 작은 지도에서 같은 장소를 짚습니다
  for (const b of out.querySelectorAll('[data-i]')) { const on = +b.dataset.i === i; b.classList.toggle('on', on); if (on && scroll) b.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  window.kk?.focusPin(i);
}
function words(q, places) { // 결과에 실제로 있는 업종으로 이어서 찾을 검색어를 만듭니다
  const kinds = [...new Set(places.map(x => x.c).filter(c => c && !q.includes(c)))].slice(0, 3); if (!kinds.length || q.includes(' ')) return;
  out.append(make('div', 'ws', ...kinds.map(k => {
    const t = q + ' ' + k, a = make('button', '', icon(LENS), mark(t, q)), f = make('button', '', icon(FILL));
    a.onclick = () => { box.value = t; search(); };
    f.setAttribute('aria-label', t + ' 검색창에 넣기'); f.onclick = () => { box.value = t + ' '; box.focus(); };
    return make('div', 'wd', a, f);
  })));
}
function suggest() { // 검색어가 없을 때: 저장된 장소와 최근 검색
  window.kk?.results([]); $('pclear').hidden = !box.value; out.replaceChildren(); say('');
  group('최근 검색', recent(), { clear: true, sign: CLOCK });
}
function snug() { // 지도 위에 뜬 검색창이 줄 중간에서 잘리지 않게, 온전히 들어가는 마지막 줄에서 끝냅니다
  find.style.maxHeight = ''; if (!find.open || !onMap || find.scrollHeight <= find.clientHeight) return;
  const top = find.getBoundingClientRect().top - find.scrollTop, ends = [...out.querySelectorAll('.pl,.wd')].map(e => e.getBoundingClientRect().bottom - top).filter(y => y <= find.clientHeight);
  if (ends.length) find.style.maxHeight = ends.at(-1) + 'px';
}
new ResizeObserver(snug).observe(out); addEventListener('resize', snug);
function search() {
  const q = box.value.trim(), my = ++seq; if (!q) return suggest();
  $('pclear').hidden = false;
  if (!window.kk?.search) { out.replaceChildren(); return oops('지금은 장소 검색을 쓸 수 없습니다. 지도에서 선택해 주세요.'); }
  kk.search(q, (r, bad) => {
    if (my !== seq || !find.open) return;
    out.replaceChildren(); (r.length ? say : oops)(r.length ? '' : bad ? '검색하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' : '결과가 없습니다. 다른 이름이나 도로명 주소로 찾아보세요.');
    words(q, r); group('검색 결과', r, { q }); find.scrollTop = 0; snug(); kk.results(r, i => point(i, true), onMap); if (r.length) point(0);
  });
}
function useHere() { // 현재 위치를 출발지나 도착지로
  const w = which, my = ++seq, use = (lat, lon) => { if (my !== seq || !find.open) return; find.close(); setPlace(w, hereAt(lat, lon)); }; // 기다리는 동안 창을 닫거나 다른 곳을 찾으면 그만둡니다
  if (gps && Date.now() - gps.at < 6e4) return use(gps.lat, gps.lon);
  if (!navigator.geolocation) return oops('이 기기는 위치 기능이 없습니다.');
  say('위치를 확인하는 중입니다.');
  whereAmI(c => use(c.latitude, c.longitude), e => { if (my === seq) oops(noGps(e)); }); // 실내에서는 대략 위치로, 안 되면 까닭에 맞는 말을 (app.js)
}
let onMap = false; // onMap: 지도를 가리지 않고 위쪽에만 뜨는 검색창. 장소 검색, 그리고 휴대폰에서 출발·도착을 고를 때
window.askPlace = (w, cb) => { // 출발지(start)나 도착지(end)를 고르는 창, 지도 위에서 장소(place)를 찾는 검색창, 또는 고른 곳을 cb로 돌려주는 창(pin)을 엽니다
  if (find.open) find.close();
  which = w; done = w === 'pin' ? cb : null; clearTimeout(typing); seq++; find.dataset.w = which; $('findt').textContent = { start: '출발', end: '도착', place: '장소', pin: '장소' }[which];
  onMap = w === 'place' || w !== 'pin' && PHONE.matches; find.dataset.sheet = onMap ? 'on' : 'off';
  box.value = ''; suggest();
  if (onMap) { find.show(); $('app').dataset.seek = 'on'; } else find.showModal(); // 지도를 가리지 않고, 지도도 그대로 움직일 수 있습니다. 결과는 큰 지도에 번호로 찍힙니다
  box.focus();
};
window.seekClose = () => { if (find.open && onMap) find.close(); };
find.addEventListener('keydown', e => { if (e.key === 'Escape' && onMap) find.close(); });
for (const b of document.querySelectorAll('.field')) b.onclick = () => askPlace(b.dataset.w);
find.addEventListener('close', () => { if (find.open) return; clearTimeout(typing); seq++; $('app').dataset.seek = 'off'; window.kk?.results([]); });
box.oninput = () => { clearTimeout(typing); typing = setTimeout(search, 250); };
$('pf').onsubmit = e => { e.preventDefault(); clearTimeout(typing); search(); };
$('pclear').onclick = () => { clearTimeout(typing); seq++; box.value = ''; suggest(); box.focus(); };
$('pclose').onclick = () => find.close(); closeOutside(find);
$('pgps').onclick = useHere;
$('pmap').onclick = () => {
  if (!window.kk) return oops('지도를 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요.');
  const w = which, f = done; find.close(); kk.pick(`지도에서 ${w === 'start' ? '출발지를' : w === 'end' ? '도착지를' : '장소를'} 누르세요`, q => { if (w === 'pin') done = f; setPlace(w, q); });
};
})();
