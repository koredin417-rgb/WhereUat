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
  // 휴대폰의 뒤로 가기: 맨 위에 뜬 것부터 하나씩 닫습니다. 지도만 남았으면 false를 돌려주어 앱이 닫힙니다 (MainActivity.onBackPressed)
  window.appBack = () => {
    const d = [...document.querySelectorAll('dialog[open]')].at(-1), at = A.dataset.tab;
    if (d) d.close(); else if (!$('hint').hidden) $('hint').lastElementChild.click(); else if (at === 'route' && S.open) sheetOpen(false); else if (at === 'route' && !$('swapr').hidden) $('swapr').lastElementChild.click(); else if (at === 'route' && S.on) routeClose(); else if (at !== 'map') tab('map'); else if (spot) showSpot(null); else return false;
    return true;
  };
  T.onclick = e => { const b = e.target.closest('button'); if (!b) return; window.seekClose?.(); tab(b.dataset.tab); }; // 탭을 옮기면 장소 검색은 그만둡니다
  // 앱은 뒤에서 계속 살아 있어 다시 열어도 옛 화면이 남습니다. 돌아왔을 때 사이트가 새 버전이면 스스로 새로 고치고 보던 탭으로 옵니다
  const KEY = 'fresh', files = d => [...d.querySelectorAll('script[src],link[rel=stylesheet]')].map(e => e.getAttribute('src') || e.getAttribute('href')).filter(x => /^[\w.-]+\?v=/.test(x)).join();
  let past = null, asked = 0; try { past = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
  const busy = () => document.hidden || S.route || A.dataset.seek === 'on' || document.querySelector('dialog[open]') || document.activeElement?.matches?.('input,textarea'); // 쓰던 중이면 다음에
  const fresh = async () => {
    if (busy() || Date.now() - asked < 1000) return; asked = Date.now();
    try { const r = await fetch(location.pathname, { cache: 'no-store' }); if (!r.ok) return; const now = files(new DOMParser().parseFromString(await r.text(), 'text/html'));
      if (!now || now === files(document) || past?.v === now || busy()) return; // past.v: 새로 고쳤는데도 옛 화면이 왔으면 되풀이하지 않습니다
      sessionStorage.setItem(KEY, JSON.stringify({ v: now, tab: A.dataset.tab, at: Date.now() })); location.reload();
    } catch (e) { /* 인터넷이 끊겼으면 다음에 */ }
  };
  document.addEventListener('visibilitychange', fresh);
  show(past && Date.now() - past.at < 15000 && NAMES.includes(past.tab) ? past.tab : 'map');
  // 휴대폰이 밝은 모드인지 어두운 모드인지 앱에 알려, 위아래 막대 색을 화면과 맞춥니다
  const light = matchMedia('(prefers-color-scheme: light)'), tell = () => { try { window.WhereUatApp?.theme?.(light.matches ? 'light' : 'dark'); } catch (e) {} };
  light.addEventListener?.('change', tell); tell();
})();
