// 휴대폰에서 아래 정보 시트의 높이를 바꿉니다: peek(조금) / half(절반) / full(전체). 넓은 화면에서는 CSS가 이 값을 무시합니다.
(() => {
  const S = $('sheet'), G = $('grip'), ORDER = ['peek', 'half', 'full'], LABEL = { peek: '정보 펼치기', half: '정보 더 펼치기', full: '정보 접기' };
  window.sheet = s => { S.dataset.s = s; S.style.height = ''; G.setAttribute('aria-label', LABEL[s]); G.setAttribute('aria-expanded', s !== 'peek'); };
  const step = d => sheet(ORDER[Math.max(0, Math.min(2, ORDER.indexOf(S.dataset.s) + d))]);
  let y0 = 0, h0 = 0, moved = false, down = false;
  G.onpointerdown = e => { down = true; moved = false; y0 = e.clientY; h0 = S.offsetHeight; G.setPointerCapture(e.pointerId); };
  G.onpointermove = e => { if (!down) return; const d = y0 - e.clientY; if (!moved && Math.abs(d) < 6) return; moved = true; S.classList.add('drag'); S.style.height = Math.max(80, h0 + d) + 'px'; };
  const end = () => {
    if (!down) return; down = false; S.classList.remove('drag'); if (!moved) return;
    const h = S.offsetHeight, H = innerHeight, d = h - h0; // 끈 방향으로 한 단계, 멀리 끌면 가까운 높이로
    if (Math.abs(d) > H * .3) sheet(h < H * .27 ? 'peek' : h < H * .56 ? 'half' : 'full'); else if (Math.abs(d) > 24) step(d > 0 ? 1 : -1); else sheet(S.dataset.s);
  };
  G.onpointerup = end; G.onpointercancel = end;
  G.onclick = () => { if (moved) { moved = false; return; } sheet(S.dataset.s === 'full' ? 'half' : ORDER[ORDER.indexOf(S.dataset.s) + 1]); };
  G.onkeydown = e => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); step(d); } };
  sheet('half');
})();
