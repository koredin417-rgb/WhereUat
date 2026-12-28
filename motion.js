// 움직임을 한곳에 모았습니다. 늘 도는 것과 단순한 것은 style.css에, 누른 자리나 바뀐 값을 알아야 하는 것은 여기에 있습니다.
// 휴대폰에서 "동작 줄이기"를 켜면 아무것도 움직이지 않습니다. 움직임이 없어도 모든 기능은 똑같이 돌아야 합니다.
const MO = (() => {
const calm = matchMedia('(prefers-reduced-motion:reduce)'), OUT = 'cubic-bezier(.2,.8,.2,1)', SPRING = 'cubic-bezier(.34,1.7,.5,1)'; // SPRING: 살짝 넘쳤다 돌아옵니다
const play = (e, frames, ms, o = {}) => !e?.animate || calm.matches ? null : e.animate(frames, { duration: ms, easing: OUT, ...o });
const pop = (e, from = 'scale(0)', to = 'none', o = {}) => play(e, [{ transform: from }, { transform: to }], 340, { easing: SPRING, ...o });
const fade = (e, ms, o) => play(e, [{ opacity: 0 }, { opacity: 1 }], ms, o);
const drop = (e, y, ms, o) => play(e, [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], ms, o); // 위나 아래에서 제자리로
const shake = e => play(e, [0, -6, 5, -3, 0].map(x => ({ transform: `translateX(${x}px)` })), 340, { easing: 'linear' });

// ---------- 누르기: 동그란 버튼은 톡 튀고, 목록 줄은 바탕이 밝아지고, 나머지 버튼은 누른 자리에서 물결이 퍼집니다
const ROUND = '.mctl button,#area .find,#tclose,#spotx,#pclose,#pclear,#routeclose,#routeclose2', ROW = '.fm,.who,.pl,.wd button,.rt,.field';
const OWN = '#tabs button,.sw,.chips [aria-pressed],.swatch button,#tmode button,#swap,#again,.spin,.grip,#grab,.red,.arm'; // 저마다 다른 움직임이 있는 것
function ripple(b, x, y) {
  if (calm.matches) return; const r = b.getBoundingClientRect(), box = document.createElement('span'), dot = document.createElement('u');
  box.className = 'rips'; dot.className = 'rip'; dot.style.left = x - r.left + 'px'; dot.style.top = y - r.top + 'px'; box.append(dot); if (getComputedStyle(b).position === 'static') b.style.position = 'relative'; b.append(box);
  const a = play(dot, [{ transform: 'scale(1)', opacity: .35 }, { transform: 'scale(14)', opacity: 0 }], 480), end = () => box.remove(); if (!a) return end(); a.onfinish = end;
  addEventListener('pointercancel', end, { once: true }); setTimeout(removeEventListener, 600, 'pointercancel', end); // 목록을 넘기려고 짚은 것이면 바로 거둡니다
}
document.addEventListener('pointerdown', e => {
  const b = e.target.closest?.('button,a.btn'); if (!b || b.disabled || e.button || b.matches(OWN)) return;
  if (b.matches(ROUND)) pop(b, 'scale(.86)'); else if (b.matches(ROW)) play(b, [{ backgroundColor: 'var(--line)', offset: 0 }], 340); else ripple(b, e.clientX, e.clientY);
}, { capture: true, passive: true });
document.addEventListener('click', e => { const b = e.target.closest?.('.swatch button'); if (b) pop(b, 'scale(.75)'); });

// ---------- 숫자: 바뀐 자리만 위로 굴러갑니다. 글자 내용은 언제나 새 값 그대로입니다
function roll(e, text) {
  const old = e.textContent; if (old === text) return;
  if (calm.matches || !old || old.length !== text.length) { e.textContent = text; return; }
  if (e.childElementCount !== text.length) e.replaceChildren(...[...old].map(c => { const d = document.createElement('span'), n = document.createElement('span'); d.className = 'dg'; n.textContent = c; d.append(n); return d; }));
  [...text].forEach((c, i) => { const n = e.children[i].firstChild; if (n.textContent === c) return; n.dataset.o = n.textContent; n.textContent = c; play(n, [{ transform: 'translateY(100%)' }, { transform: 'none' }], 320); });
}
function rollFrom(e, old) { const now = e.textContent; e.textContent = old; roll(e, now); } // 새로 만든 글을 옛 값에서부터

// ---------- 불빛: 언제 만들었든, 숨었다 다시 나왔든 모두 같은 때에 어두워집니다. 따로 고쳐 그린 줄도 박자가 어긋나지 않습니다
document.addEventListener('animationstart', e => { if (e.animationName === 'dim') for (const a of e.target.getAnimations({ subtree: true })) if (a.animationName === 'dim') { a.effect.updateTiming({ delay: 0 }); a.startTime = 0; } });

// ---------- 크기와 자리
function size(e, change, from = e.offsetHeight) { // change가 높이를 바꾸면 그 사이를 이어 줍니다
  change(); const to = e.offsetHeight; if (Math.abs(to - from) > 4) play(e, [{ height: from + 'px', maxHeight: 'none' }, { height: to + 'px', maxHeight: 'none' }], 260);
}
function fold(e, done, delay = 0) { // 줄 하나가 접히며 사라지고 아래 줄이 올라와 붙습니다
  const s = getComputedStyle(e), at = { height: s.height, minHeight: s.minHeight, paddingTop: s.paddingTop, paddingBottom: s.paddingBottom }; e.inert = true; e.style.overflow = 'hidden';
  const a = play(e, [{ ...at, opacity: 1, transform: 'none' }, { height: 0, minHeight: 0, paddingTop: 0, paddingBottom: 0, opacity: 0, transform: 'scaleY(.2)' }], 220, { delay, fill: 'both' }); if (a) a.onfinish = done; else done();
}
let rose = 0;
function rise(box, start) { // 결과 카드가 차례로 올라옵니다. 그 사이에 카드를 새로 그려도 하던 데서 이어 갑니다
  if (start) rose = Date.now(); const past = Date.now() - rose; if (past > 700) return;
  [...box.children].map(c => c.getAnimations?.().length ? null : c).forEach((c, i) => { if (!c) return; const a = drop(c, 16, 260, { delay: i * 60, fill: 'backwards' }); if (a) a.currentTime = past; });
}
function saved(b, then) { // 저장을 누른 자리에 체크가 그려지고 나서 창이 닫힙니다. 저장은 이미 끝난 뒤입니다
  if (calm.matches) return then(); b.onclick = null; b.classList.add('did'); b.innerHTML = ic('check') + '<span>저장했습니다</span>'; setTimeout(() => { if (b.isConnected) then(); }, 340);
}
function leave(was, now) { // 탭을 옮길 때 짧게 겹칩니다
  if (was === now || !PHONE.matches) return;
  if (was === 'fam') play($('stage'), [{ opacity: 1 }, { opacity: 0 }], 180, { pseudoElement: '::after' });
  fade($(now === 'map' ? 'people' : 'sheet'), 180);
}
return { calm, OUT, SPRING, play, pop, fade, drop, shake, roll, rollFrom, size, fold, rise, saved, leave };
})();
