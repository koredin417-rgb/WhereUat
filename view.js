// 목록과 상세 화면 그리기. 계산은 core.js가 하고, 여기서는 결과를 HTML로 바꿉니다.
// map.js와 family.js도 쓰는 것: ic, icons, poke, how, BUS, RAIL, when, battery, dotOr
// ---------- 아이콘
const ICO = { sos: 'M6.500 21v-6.500a5.500 5.500 0 0 1 11 0V21M3 21h18M12 3v2.500M4.500 6.500L6 8M19.500 6.500L18 8', stay: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2', mute: 'M3 3l18 18M9 4.200A6 6 0 0 1 18 9.500V13M6 9.500V17h9', dnd: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12h8', walk: 'M13 5.200a1.100 1.100 0 1 0 0-2.200 1.100 1.100 0 0 0 0 2.200zM12.500 8L10.500 14l5 2.500V21M10.500 14L5 21M3 12l4.500-3.500 5-.5L16 11.500h5', wifi: 'M3 8.810a13 13 0 0 1 18 0M6.200 12.310a8.500 8.500 0 0 1 11.600 0M9.300 15.610a4 4 0 0 1 5.400 0M12 18.200a.4.4 0 1 0 0 .8.4.4 0 0 0 0-.8z', data: 'M3 21v-3.500M9 21v-8M15 21V8M21 21V3', call: 'M6.200 3h3l1.900 4.600-2.300 1.700a12 12 0 0 0 5.900 5.900l1.700-2.300 4.600 1.900v3A3.200 3.200 0 0 1 17.600 21 15.500 15.500 0 0 1 3 6.400 3.200 3.200 0 0 1 6.200 3z', ear: 'M3 19v-7a9 9 0 0 1 18 0v7M7 14.500V21M17 14.500V21', music: 'M8 18V5l13-2v13M8 18.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM21 16.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z', car: 'M5 12l2.200-7.300A2.400 2.400 0 0 1 9.500 3h5a2.400 2.400 0 0 1 2.300 1.700L19 12M3 12h18v6H3zM6 18v3M18 18v3', // 앞의 줄은 가족의 상태. 24칸 가운데 18칸씩을 채워 크기가 같습니다
  bus: 'M6 4h12v13H6zM6 11.5h12M8.5 17v2.5M15.5 17v2.5M9 14.3v.01M15 14.3v.01', batt: 'M3 8h15v8H3zM21.5 11v2M6 11v2', home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6', man: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5', night: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z', tag: 'M4 4h8l8 8-8 8-8-8zM8.5 8.5v.01',
  route: 'M6 19a2 2 0 1 0 0-.01M18 5a2 2 0 1 0 0-.01M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7', pen: 'M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5zM14 6.5l3 3', bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0', clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', wave: 'M5 9a10 10 0 0 1 14 0M8 13a5.5 5.5 0 0 1 8 0M12 17.5v.01', next: 'M9 5l7 7-7 7', off: 'M12 6a6 6 0 0 1 6 6M8 7.5a6 6 0 0 0 8.5 8.5M12 2v4M12 18v4M2 12h4M18 12h4M4 4l16 16', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', phone: 'M7 2.5h10v19H7zM11 18.5h2', pin: 'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', out: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4', kick: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16.5 10h5',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.2 3.2 0 0 1 0 6M18 14.5c2.2.8 3.5 2.8 3.5 5.5', join: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M19 8v6M16 11h6', enter: 'M10 4h9v16h-9M3 12h11M10 8l4 4-4 4',
  refresh: 'M20 11a8 8 0 1 0-1.8 6M20 5v6h-6', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5', undo: 'M4 9h10a5 5 0 0 1 0 10H8M4 9l4-4M4 9l4 4', plus: 'M12 5v14M5 12h14', trash: 'M5 7h14M9 7V4.5h6V7M7 7l1 12.5h8L17 7', ext: 'M14 5h5v5M19 5l-8 8M11 6H6v12h12v-5', down: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14', info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5M12 7.8v.01', say: 'M4 5.5h16v11H11l-4.5 3.5v-3.5H4z', db: 'M5 6.500c0-1.700 3.100-3 7-3s7 1.300 7 3-3.100 3-7 3-7-1.300-7-3zM5 6.500v11c0 1.700 3.100 3 7 3s7-1.300 7-3v-11M5 12c0 1.700 3.100 3 7 3s7-1.300 7-3' }, ICOF = { bolt: 'M13 2L5 14h6l-1 8 8-12h-6z', moon: 'M20.5 14.3A8.8 8.8 0 0 1 9.7 3.5a8.8 8.8 0 1 0 10.8 10.8z', crown: 'M3 8l4.5 4L12 5l4.5 7L21 8l-1.5 10h-15z' };
const ic = (n, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path d="${ICO[n] || ICOF[n]}" ${ICO[n] ? 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"' : 'fill="currentColor"'}/></svg>`;
const icons = (l, s) => l.map(([i, t]) => `<span class="g ${i}" data-t="${esc(t)}">${ic(i, s)}</span>`).join(''); // 가족의 상태 그림: l은 [그림, 뜻]. 뜻은 그림을 누르면 말풍선으로 뜹니다
let bub = null; function bubble(e, text) { // 그림 위의 말풍선 하나. 다른 곳을 누르거나 화면을 넘기거나 3초가 지나면 사라집니다. 같은 그림을 다시 눌러도 사라집니다
  const was = bub; bub?.end(); if (was?.of === e || !text) return;
  const b = document.createElement('div'); b.className = 'bub'; b.textContent = text; b.setAttribute('role', 'status'); document.body.append(b);
  const r = e.getBoundingClientRect(), x = r.left + r.width / 2, w = b.offsetWidth, l = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)), up = r.top > 60; b.classList.toggle('under', !up);
  b.style.left = l + 'px'; b.style.top = (up ? r.top - b.offsetHeight - 9 : r.bottom + 9) + 'px'; b.style.setProperty('--x', x - l + 'px'); MO.pop(b, 'scale(.7)', 'none', { duration: 220 });
  const off = ['pointerdown', 'scroll', 'wheel'], end = ev => { if (ev?.type === 'pointerdown' && e.contains(ev.target)) return; clearTimeout(t); for (const k of off) removeEventListener(k, end, true); b.remove(); if (bub?.b === b) bub = null; }, t = setTimeout(end, 3000);
  for (const k of off) addEventListener(k, end, { capture: true, passive: true }); bub = { b, of: e, end };
}
const poke = ev => { const g = ev.target.closest?.('.g'); if (g) { ev.stopPropagation(); bubble(g, g.dataset.t); } return !!g; }; // 누른 것이 상태 그림이면 말풍선을 띄우고 true
const svg = d => `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">${d}</svg>`;
const BUS = '<path fill-rule="evenodd" fill="currentColor" d="M6 3h12a2 2 0 0 1 2 2v13h-1v2.5h-3V18H8v2.5H5V18H4V5a2 2 0 0 1 2-2zm.5 3v5.5h11V6zM7.5 13.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm9 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/>', RAIL = '<path fill-rule="evenodd" fill="currentColor" d="M8 2.5h8a3 3 0 0 1 3 3V15a3 3 0 0 1-2.5 3l2 3.5h-2.6L14.5 19h-5l-1.4 2.5H5.5l2-3.5A3 3 0 0 1 5 15V5.5a3 3 0 0 1 3-3zM7.5 6v5h9V6zm1.3 7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm6.4 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/>';
const WALK = '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M12 9l-1.5 5.5 3 2.5 1 4.5M10.5 14.5L8 21M8 12l1-3 3-.5 2.5 3 2.5 1"/><circle cx="13" cy="4.5" r="2.2" fill="currentColor"/>', WAIT = '<path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';

// ---------- 글 조각
const cv = L => `--c:${L.color};--t:${L.ink}`;
const badge = (L, t) => `<span class="badge" style="${cv(L)}">${esc(t)}</span>`;

const when = (t, base) => { const d = t - base; return live() && d < 60 ? (d < 1 ? '곧 도착' : Math.floor(d) + '분 뒤') : fmt(t); };
const how = s => s === 'live' ? `<span class="how live">${ic('wave', 14)}실시간</span>` : s === 'plan' ? `<span class="how ico" role="img" aria-label="시간표" title="시간표">${ic('cal', 15)}</span>` : s === 'near' ? '<span class="how est">시간표로 추정</span>' : '<span class="how est">어림</span>';

// 은은하게 어두워졌다 밝아지는 것들의 박자. 다시 그려도 끊기지 않고 모두 함께입니다. 화면이 달라졌는지 견준 뒤에 적어야 헛그림이 없습니다. 숨었다 다시 보이면 처음부터 돌므로 시작할 때마다 다시 맞춥니다
const BEAT = { dim: 5000, lum: 2000 }, pulse = (e, k) => queueMicrotask(() => e.style.setProperty('--at', -(performance.now() % BEAT[k]) + 'ms'));
document.addEventListener('animationstart', e => { const T = BEAT[e.animationName], a = T && !e.pseudoElement && e.target.getAnimations?.().find(a => a.animationName === e.animationName); if (a?.startTime != null) e.target.style.setProperty('--at', -(a.startTime % T) + 'ms'); }); // 실제로 시작된 시각이라 화면이 바빠도 어긋나지 않습니다

// 배터리: 남은 만큼 찬 막대. 40%부터 초록, 그 아래는 노랑, 20%부터 빨강. 연결된 사람만 은은하게 어두워졌다 밝아집니다
const batWas = new Map();
function battery(v, key, st) { // key: 누구의 것인지. 앞서 그린 값과 다르면 그만큼 줄거나 늘어납니다. st: 온라인, 절전 중, 오프라인, 마지막 시간
  const el = (cls, ...kids) => { const x = document.createElement('span'); x.className = cls; x.append(...kids); return x; }, n = Math.round(v), tone = x => x <= 20 ? 'low' : x < 40 ? 'mid' : 'hi', size = x => Math.max(2.5, 22.5 * Math.min(100, x) / 100);
  const fill = el('fill'), e = el('bat ' + tone(n)), t = el('num', n + '%'), w = el(`btt ${tone(n)}${st === '온라인' ? ' live' : st && st !== '절전 중' ? ' old' : ''}`, e, t), was = batWas.get(key);
  e.innerHTML = '<svg class="frame" viewBox="0 0 31 14" aria-hidden="true"><rect x=".625" y=".625" width="26.750" height="12.750" rx="3.900" fill="none" stroke="currentColor" stroke-width="1.250"/><path d="M29.200 4.500h.3A1.500 1.500 0 0 1 31 6v2a1.500 1.500 0 0 1-1.500 1.500h-.3z" fill="currentColor"/></svg>';
  fill.innerHTML = `<svg viewBox="0 0 31 14" aria-hidden="true"><rect x="2.750" y="2.750" width="${size(n)}" height="8.500" rx="${Math.min(2, size(n) / 2)}" fill="currentColor"/></svg>`; e.append(fill);
  fill.style.setProperty('--w', size(n) + 'px'); pulse(fill, 'dim');
  e.setAttribute('role', 'img'); e.setAttribute('aria-label', e.title = `배터리 ${n}%`); t.setAttribute('aria-hidden', 'true');
  if (key) batWas.set(key, n); if (key && was >= 0 && was !== n) queueMicrotask(() => { // 화면에 붙은 뒤에
    MO.play(fill.querySelector('rect'), [{ width: size(was) + 'px' }, { width: size(n) + 'px' }], 520); MO.play(e, [{ color: `var(--${{ low: 'warn', mid: 'take', hi: 'accent' }[tone(was)]})`, offset: 0 }], 520);
  });
  return w;
}
function dotOr(st) { // 온라인은 채운 점, 오프라인은 빈 점, 절전 중은 초승달, 나머지는 마지막 시간을 글로
  const e = document.createElement('small'); if (st === '절전 중') { e.className = 'moon'; e.innerHTML = ic('moon', 16); e.setAttribute('role', 'img'); e.setAttribute('aria-label', st); e.title = st; return e; }
  if (st !== '온라인' && st !== '오프라인') { e.textContent = st; return e; }
  e.className = 'onl' + (st === '온라인' ? ' on' : ''); if (st === '온라인') pulse(e, 'dim'); e.setAttribute('role', 'img'); e.setAttribute('aria-label', st); e.title = st; return e;
}

const VIEW = (() => {
const LOADING = '<div class="strip load" aria-hidden="true"></div>', CALC = '<span class="calc">계산 중</span>';
const BACK = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const seen = new WeakMap(), times = {}; let lastErr = ''; // times: 앞서 보여 준 도착 시각. 바뀌면 바뀐 숫자만 굴러갑니다
function put(e, html) { // 내용이 그대로면 다시 그리지 않습니다. 누르는 중인 버튼과 키보드 위치가 지켜집니다
  if (seen.get(e) === html) return false; seen.set(e, html); e.innerHTML = html; return true;
}
function tick(e) { for (const x of e.querySelectorAll('[data-roll]')) { const k = x.dataset.roll, t = x.textContent; if (times[k] && times[k] !== t) MO.rollFrom(x, times[k]); times[k] = t; } }
const stopName = L => { const n = L.s.from.replace(/\(.*?\)/g, ''); return L.sub && !/역$/.test(L.s.from) ? n + '역' : n; };

function strip(rk, exp) { // 노선도처럼 얇은 선. 위에는 무엇인지(노선 번호, 걷기, 대기), 아래에는 몇 분인지 적습니다. 길이는 시간에 비례하되 번호가 들어갈 만큼은 둡니다
  if (!exp.segs.length) return ''; // 이미 도착
  const legs = R[rk].legs, begin = exp.segs[0].start, lv = leave(rk, exp), few = legs.filter(isRide).length < 5, width = ($('panel').clientWidth || 360) - 32;
  let cut = lv == null ? 0 : lv - begin; const total = exp.arr - begin - cut || 1; // cut: 집에서 기다렸다 나설 시간은 띠에 넣지 않습니다
  const cell = (m, kind, top, style = '') => {
    if (m < .5) return '';
    const px = m / total * width * (few ? .88 : .6), n = Math.round(m) + '분', ride = kind === 'r';
    return `<span class="${kind}" style="flex:${m.toFixed(1)} 1 0;${style}"><b>${ride || few && px > 13 ? top : ''}</b><i></i>${ride || px > n.length * 8 + 6 ? `<small>${n}</small>` : ''}</span>`;
  };
  const cells = exp.segs.map(o => {
    const L = legs[o.i]; if (!isRide(L)) return cell(o.end - o.start, 'w', svg(WALK));
    const q = o.riding ? 0 : o.dep - o.start - cut; cut = 0;
    return cell(q, 'q', svg(WAIT)) + cell(o.end - (o.riding ? o.start : o.dep), 'r', esc(o.name || L.names[0]), cv(L));
  });
  return `<div class="strip${few ? '' : ' many'}" aria-hidden="true">${cells.join('')}</div>`;
}

// ---------- 경로 목록
const order = res => (a, b) => S.mode === 'go' ? res[a].exp.arr - res[b].exp.arr : res[b].t - res[a].t;
const only = (act, icon, name) => `<button class="btn ico" data-${act === +act ? 'n' : 'act'}="${act}" aria-label="${esc(name)}" title="${esc(name)}">${ic(icon)}</button>`; // 아이콘만 있는 버튼
const errorBox = err => `<div class="msg${err ? ' err' : ''}"><p>${esc(err || '출발지와 도착지를 고르면 경로가 나옵니다.')}</p>${only('find', 'refresh', '다시 찾기')}</div>`;
function list(res, fast, by, { busy, err }) {
  const box = $('list'), ks = Object.keys(R);
  if (busy) { for (const k in times) delete times[k]; return put(box, `<div class="msg busy" role="status"><p>경로를 찾는 중입니다.</p>${LOADING}</div>`); }
  if (err !== lastErr) { lastErr = err; if (err) queueMicrotask(() => MO.shake(box.querySelector('.err'))); }
  if (!ks.length) return put(box, errorBox(err));
  const go = S.mode === 'go', calc = ks.some(k => res[k].exp.wait < Infinity); if (!calc) ks.sort(order(res));
  const gone = k => !go && !calc && res[k].t < TT.now() - 1, best = k => !calc && k === fast && ks.length > 1;
  const late = ks.every(gone) ? `<div class="msg err"><p>${S.mode === 'arr' ? `지금 나서도 ${fmt(by)}까지 도착할 수 없습니다.` : '오늘 막차가 모두 지났습니다.'}</p>${only('tom', 'cal', '내일로 보기')}</div>` : '';
  if (put(box, (err ? errorBox(err) : '') + late + ks.map(k => card(k, res[k], by, gone(k), best(k))).join(''))) tick(box);
}
function card(k, { t, exp }, by, gone, best) {
  const go = S.mode === 'go', r = R[k], w = exp.wait < Infinity, rides = exp.segs.filter(o => isRide(r.legs[o.i])), hold = o => o.riding ? 0 : o.dep - o.start;
  const lv = w ? null : leave(k, exp), out = lv ?? t, changes = r.legs.filter(isRide).length - 1;
  const idle = w ? 0 : sum(rides.map(hold)) - (lv == null ? 0 : lv - exp.segs[0].start), foot = sum(exp.segs.filter(o => !isRide(r.legs[o.i])).map(o => o.end - o.start)), longest = Math.max(0, ...rides.slice(1).map(hold));
  const title = w ? '<strong class="calc">계산 중</strong>' : !exp.segs.length ? '<strong>도착했습니다</strong>' : go ? `<strong>${exp.arr >= 1440 ? '내일 ' : ''}<em data-roll="${k}">${fmt(exp.arr)}</em> 도착</strong>` : `<strong><em data-roll="${k}">${fmt(t)}</em> 출발</strong>`; // 가장 궁금한 것은 몇 시에 닿는지
  const flag = gone ? '<span class="fast gone">지난 시각</span>' : best ? `<span class="fast">${go ? ic('bolt', 14) + '가장 빠름' : S.mode === 'arr' ? '가장 여유 있음' : '가장 늦은 막차'}</span>` : '';
  const times = go ? `${w || !exp.segs.length ? '' : `<b>${dur(exp.arr - out)}</b> 걸림 · `}${fmt(out)} 출발` : w ? (S.mode === 'arr' ? `${fmt(by)}까지 도착` : '막차 시각을 찾는 중입니다') : `<b>${fmt(exp.arr)} 도착</b>, ${dur(exp.arr - t)}`;
  const ride = o => {
    const L = r.legs[o.i], next = o.riding ? '타고 있음' : o.i >= exp.wait ? CALC : when(o.dep, t) + how(o.src);
    return `<li style="${cv(L)}"><span class="ty">${svg(L.sub ? RAIL : BUS)}${esc(L.sub ? L.names[0] : L.type || '버스')}</span><span class="st">${esc(stopName(L))}</span><span class="nx">${next}</span>${L.sub ? '' : `<span class="no">${L.names.slice(0, 4).map(x => `<span>${esc(x)}</span>`).join('')}</span>`}</li>`;
  };
  const off = rides.length ? `<li class="off"><span class="ty">하차</span><span class="st">${esc(r.nodes[rides.at(-1).i + 1].n)}</span></li>` : '';
  const foots = `<span class="ft">${changes > 0 ? `<span>환승 ${changes}번</span>` : ''}<span class="kw">${svg(WALK)}걷기 ${dur(foot)}</span>${idle >= 1 ? `<span class="kq">${svg(WAIT)}대기 ${dur(idle)}</span>` : ''}</span>`;
  const warns = [!w && longest > 90 && `중간에 ${dur(longest)} 기다려야 합니다.`, !go && !w && rides.some(o => o.src !== 'plan') && '시간표가 없어 어림한 차가 있습니다. 여유 있게 나서세요.'].filter(Boolean).map(x => `<span class="warn">${x}</span>`).join('');
  return `<button class="rt" data-r="${k}"><span class="hd">${title}${flag}</span><span class="tm"><span>${times}</span>${r.pay ? `<span>${r.pay.toLocaleString()}원</span>` : ''}</span>${w ? LOADING : strip(k, exp)}<ul class="rides">${rides.map(ride).join('')}${off}</ul>${foots}${warns}<span class="see">경로 보기${ic('next', 16)}</span></button>`;
}

// ---------- 경로 상세
function board(L, o, t, first) { // 정류장에 닿은 뒤 탈 수 있는 차를 번호마다 한 줄로, 3대까지. first: 가장 먼저 탈 구간
  const by = new Map(), gone = new Map(), add = (m, x) => (m.get(x.n) || m.set(x.n, []).get(x.n)).push(x);
  for (const x of known(L)) {
    if (x.t >= o.start - .25) { if ((by.get(x.n)?.length || 0) < 3) add(by, x); }
    else if (first && x.t >= t - .25 && by.size + gone.size < 5) add(gone, x); // 정류장까지 걷는 동안 지나가는 차
  }
  if (!by.size) return `<p class="arr"><small>도착 자료가 없어 ${o.hw}분 간격으로 어림했습니다</small></p>`;
  const go = x => x.t === o.dep && x.n === o.name || o.up?.[0]?.t === x.t && o.up[0].n === x.n;
  const line = n => { // 놓치는 차(많아야 두 대)는 흐리게, 그 뒤에 탈 수 있는 차
    const m = (gone.get(n) || []).slice(-2), all = [...m, ...by.get(n)];
    return all.map((x, k) => `<b class="${k < m.length ? 'miss' : go(x) ? 'go' : ''}">${k <= m.length ? when(x.t, t) : when(x.t, t).replace('분 뒤', '분')}</b>${x.src !== all[k + 1]?.src ? how(x.src) : ''}`).join(' ');
  };
  const note = [...by.keys()].some(n => gone.has(n)) ? '<p class="gone"><small>흐린 시각은 정류장까지 걷는 동안 지나가는 차입니다</small></p>' : '';
  return `<ul class="arr">${[...by.keys()].slice(0, 5).map(n => `<li>${badge(L, n)}<span class="ts">${line(n)}</span></li>`).join('')}</ul>${note}`;
}
function rideBody(L, i, o, t, exp, on, opened) {
  if (i >= exp.wait) return `${badge(L, L.names.join(', '))} ${CALC}<p class="span">${dur(L.ride)} 이동</p>`;
  const mid = (L.stops || []).slice(1, -1), top = o && !o.riding ? board(L, o, t, exp.segs.find(s => s.dep != null) === o) : badge(L, L.names.join(', '));
  const span = `${o ? `${o.riding ? '' : `<b>${fmt(o.dep)}</b> 출발, `}<b>${fmt(o.end)}</b> 도착, ` : ''}${dur(o ? o.end - (o.riding ? o.start : o.dep) : L.ride)} ${o?.riding ? '남음' : '이동'}`;
  const stops = mid.length ? `<details data-i="${i}"${opened.includes('' + i) ? ' open' : ''}><summary>${mid.length + 1}개 ${L.sub ? '역' : '정류장'} 이동</summary>${mid.map(esc).join('<br>')}</details>` : '';
  return `${top}${on}<p class="span">${span}</p>${stops}`;
}
function walkBody(L, o, on, lead) {
  const note = L.deep ? '깊은 GTX 승강장까지 오르내리는 시간을 넣었습니다' : L.guess ? '직선거리로 어림한 시간입니다' : '';
  return `${L.m ? `${L.m < 1000 ? L.m + 'm' : (L.m / 1000).toFixed(1) + 'km'} 걷기` : '갈아타기'} ${dur(o ? o.end - o.start : L.min)}${on}${lead}${note ? `<br><small>${note}</small>` : ''}`;
}
function timeline(rk, st, exp, t, opened) {
  const { nodes, legs } = R[rk], done = st.leg >= legs.length, moving = st.f >= .04, nx = exp.segs.find(o => isRide(legs[o.i]) && !o.riding);
  const canWait = nx && nx.i < exp.wait && nx.src !== 'guess' && nx.i === st.leg + 1 && legs[st.leg].k === 'walk' && nx.dep - nx.start >= 2;
  const lead = canWait ? `<br><strong class="lead">${fmt(t + nx.dep - nx.start)}까지 나서면 ${esc(nx.name)} 탑승</strong>` : ''; // 늦어도 이때 나서면 탈 수 있음
  const node = (n, i) => {
    const past = i < st.leg || i === st.leg && moving && !done, here = i === st.leg && !moving && !st.off && live(), tm = exp.times[i], change = isRide(legs[i - 1]) && legs.slice(i).some(isRide);
    return `<li class="node${past ? ' past' : ''}"><time>${tm == null || i > exp.wait ? '' : fmt(tm)}</time><div class="rail"></div><div><b>${esc(n.n)}</b>${change ? '<span class="tf">환승</span>' : ''}${here && n.n !== '현재 위치' ? '<span class="here">현재 위치</span>' : ''}</div></li>`;
  };
  const leg = (L, i) => {
    const o = exp.segs.find(s => s.i === i), on = i === st.leg && moving ? `<span class="here">${st.est ? '추정 위치' : '현재 위치'}</span>` : '', ride = isRide(L);
    const body = ride ? rideBody(L, i, o, t, exp, on, opened) : walkBody(L, o, on, i === st.leg ? lead : '');
    const arrived = !gps && live() && i >= st.leg ? `<button class="at" data-n="${i + 1}" aria-label="${esc(nodes[i + 1].n)}까지 왔어요" title="${esc(nodes[i + 1].n)}까지 왔어요">${ic('check')}</button>` : '';
    return `<li class="leg${ride ? '' : ' w'}${i < st.leg ? ' past' : on ? ' cur' : ''}" style="${L.color ? cv(L) : ''}"><time></time><div class="rail"></div><div>${body}${arrived}</div></li>`;
  };
  return nodes.map((n, i) => node(n, i) + (legs[i] ? leg(legs[i], i) : '')).join('');
}
function headline(rk, exp, t, done) { // 맨 위 큰 시각과 그 설명
  if (exp.wait < Infinity) return ['계산 중', '시간표를 불러와 계산하고 있습니다'];
  const end = esc(END.n), took = dur(exp.arr - t), lv = leave(rk, exp), big = v => `<span data-roll="d${rk}">${fmt(v)}</span>`;
  if (done) return ['도착', end + '에 도착했습니다'];
  if (S.mode !== 'go') return [big(t) + ' <small>출발</small>', `${end} ${fmt(exp.arr)} 도착, ${took} 걸립니다`];
  return [big(exp.arr), lv == null ? `${end} 도착까지 ${took}` : `${end} 도착, ${fmt(lv)}에 출발하세요`];
}
function detail(rk, st, exp, t) {
  const r = R[rk], D = $('detail'), done = st.leg >= r.legs.length, w = exp.wait < Infinity, cur = r.legs[st.leg], opened = [...D.querySelectorAll('details[open]')].map(d => d.dataset.i), [title, sub] = headline(rk, exp, t, done);
  const now = exp.segs[0]?.riding ? `<div class="nextcar"><div class="h">${badge(cur, cur.names[0])}<h2>타고 가는 중</h2></div><div class="b"><p class="go">${esc(r.nodes[st.leg + 1].n)}에서 내리세요. ${dur(exp.segs[0].end - t)} 남았습니다.</p>${st.est ? '<p>위치 신호가 없어 열차 속도로 추정하고 있습니다.</p>' : ''}</div></div>` : '';
  const acts = (!gps && S.man.leg ? only(0, 'undo', '처음부터 다시') : '') + (V?.url ? `<a class="btn" href="${esc(V.url)}" target="_blank" rel="noopener">${ic('ext')}<span>카카오맵에서 보기</span></a>` : '') + (window.rideSheet && r.legs.some(isRide) ? `<button class="btn${window.rideSwap?.() ? ' go' : ''}" data-act="ride">${ic('bell')}<span>${window.rideSwap?.() ? '이 경로 고르기' : '탑승 알림'}</span></button>` : '');
  if (put(D, `<button class="back" data-act="back">${BACK}경로 목록</button><div class="sum"><div><strong${w ? ' class="calc"' : ''}>${title}</strong><p>${sub}</p></div></div>${w ? LOADING : strip(rk, exp)}${now}<ol id="tl">${timeline(rk, st, exp, t, opened)}</ol><div class="acts">${acts}</div>`)) tick(D);
}

// ---------- 위치 안내와 위쪽 시각 버튼
function geo(st, msg, off) {
  const line = (icon, text, act, label) => `${ic(icon, 20)}<span>${text}</span><button data-act="${act}">${label}</button>`;
  if (!live()) return put($('geo'), '');
  if (!gps) { if (put($('geo'), msg ? line('off', esc(msg), 'gps', off ? '켜기' : '다시 시도') : '') && msg) MO.shake($('geo')); return; }
  return put($('geo'), st?.off ? line('pin', `지금 위치가 이 경로에서 ${st.off < 10 ? st.off.toFixed(1) : Math.round(st.off)}km 떨어져 있어 출발지에서 계산했어요`, 'fromhere', '현재 위치에서 출발') : '');
}
function top(by) {
  $('tS').textContent = START.n; $('tE').textContent = END.n;
  const day = S.mode === 'last' ? (S.tom ? '내일' : '오늘') : S.at ? `${by >= 1440 ? '내일' : '오늘'} ${fmt(by)}` : '지금';
  put($('whenb'), `${ic('clock')}<span>${day}</span> ${{ go: '출발', arr: '도착', last: '막차' }[S.mode]}`);
}
function sources(c) { // 실시간이 연결되지 않았을 때만 알립니다
  $('rt').textContent = c.bus && c.subway ? '' : `${[!c.bus && '버스', !c.subway && '지하철'].filter(Boolean).join('와 ')} 실시간 도착은 아직 연결되지 않아 시간표로 보여 줍니다.`;
}
return { list, detail, geo, top, sources, order };
})();
