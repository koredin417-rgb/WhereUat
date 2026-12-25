// 휴대폰에서 화면 아래 탭으로 지도 / 경로 / 가족을 고릅니다. 넓은 화면에서는 CSS가 탭을 숨기고 전부 보여 줍니다.
// 경로 탭은 경로를 찾는 동안(#app의 data-route가 on)에만 있습니다.
(() => {
  const A = $('app'), T = $('tabs'), KEY = 'tab', NAMES = ['map', 'route', 'fam'];
  let kept = null; // 지도에서 위치를 고르느라 잠깐 지도 탭으로 갔을 때, 돌아올 탭
  const show = n => {
    if (n === 'route' && A.dataset.route !== 'on') n = 'fam';
    A.dataset.tab = n; for (const b of T.children) b.setAttribute('aria-current', b.dataset.tab === n ? 'page' : 'false'); window.render?.();
  };
  // brief: 잠깐만 가는 것이라 기억하지 않고, tab.back()으로 돌아옵니다
  window.tab = (n, brief) => {
    if (!NAMES.includes(n)) return;
    if (brief) kept ??= A.dataset.tab; else { kept = null; try { localStorage.setItem(KEY, n); } catch (e) { /* 저장이 막힌 브라우저에서는 기억하지 않습니다 */ } }
    show(n);
  };
  window.tab.back = () => { if (kept) show(kept); kept = null; };
  T.onclick = e => { const b = e.target.closest('button'); if (b) tab(b.dataset.tab); };
  let saved = null; try { saved = localStorage.getItem(KEY); } catch (e) { /* 위와 같음 */ }
  show(NAMES.includes(saved) ? saved : 'fam');
})();
