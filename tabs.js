// 휴대폰에서 화면 아래 탭으로 지도 / 경로 / 설정을 고릅니다. 넓은 화면에서는 CSS가 탭을 숨기고 전부 보여 줍니다.
// 열 때는 언제나 지도 탭입니다. 가족이 어디 있는지가 먼저입니다.
(() => {
  const A = $('app'), T = $('tabs'), NAMES = ['map', 'route', 'fam'];
  let kept = null; // 지도에서 위치를 고르느라 잠깐 지도 탭으로 갔을 때, 돌아올 탭
  const show = n => { const was = A.dataset.tab; A.dataset.tab = n; for (const b of T.children) b.setAttribute('aria-current', b.dataset.tab === n ? 'page' : 'false'); window.render?.(); window.familyShow?.(); MO.leave(was, n); };
  // brief: 잠깐만 가는 것이라 tab.back()으로 돌아옵니다
  window.tab = (n, brief) => {
    if (!NAMES.includes(n)) return;
    if (brief) kept ??= A.dataset.tab; else kept = null;
    show(n);
  };
  window.tab.back = () => { if (kept) show(kept); kept = null; };
  T.onclick = e => { const b = e.target.closest('button'); if (!b) return; window.seekClose?.(); tab(b.dataset.tab); }; // 탭을 옮기면 장소 검색은 그만둡니다
  show('map');
  // 휴대폰이 밝은 모드인지 어두운 모드인지 앱에 알려, 위아래 막대 색을 화면과 맞춥니다
  const light = matchMedia('(prefers-color-scheme: light)'), tell = () => { try { window.WhereUatApp?.theme?.(light.matches ? 'light' : 'dark'); } catch (e) {} };
  light.addEventListener?.('change', tell); tell();
})();
