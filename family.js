// 가족 위치 공유. 이 페이지를 열어 둔 동안, 또는 휴대폰 앱이 Firebase로 위치를 보내고 로그인한 가족에게만 보여줍니다.
const V = '11.0.2', CDN = `https://www.gstatic.com/firebasejs/${V}/`;
const $f = document.getElementById('fam'), cfg = window.APP_CONFIG?.firebase;
const COLORS = ['#1a5fc4', '#2a9148', '#e0700f', '#8a3f9c', '#00838f', '#c2185b', '#6d4c41', '#455a64'];
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const btn = (t, fn) => h('button', { textContent: t, onclick: async () => { try { msg = ''; await fn(); } catch (e) { console.error(e); msg = '처리하지 못했습니다: ' + (e.code || e.message); } draw(); } });

const icb = (b, n, t, only) => { b.innerHTML = ic(n); if (only) { b.classList.add('ico'); b.setAttribute('aria-label', t); b.title = t; } else b.append(h('span', { textContent: t })); return b; }; // 아이콘만, 또는 아이콘과 글
const pri = b => { b.className = 'pri'; return b; };
const APP = window.WhereUatApp; // Android 앱 안에서 열렸을 때만 있습니다. 로그인과 화면이 꺼진 동안의 위치 전송을 앱이 맡습니다
let A, D, auth, db, user = null, fid = null, fam = null, msg = '', ready = false, stopFam = null, setup = false, sharing = null, busy = false, known = false; // sharing: 내 위치를 지금 가족에게 보여 주는지. known: 어느 가족인지 서버에서 읽었는지
const locs = {}, subs = {}; let sel = null, okMsg = ''; // sel: 목록에서 펼친 구성원
const note = () => h('p', { className: msg === okMsg ? 'fok' : 'fwarn', role: 'status', textContent: msg });
const invite = () => { const m = location.hash.match(/^#join-([0-9a-f]{32})-([0-9a-f]{32})$/); return m && { f: m[1], code: m[2] }; };

function ago(tst) {
  const m = Math.max(0, Math.round(Date.now() / 60000 - tst / 60));
  return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : Math.floor(m / 1440) + '일 전';
}
const fresh = l => !!l && Date.now() / 1000 - l.tst < 900, state = l => !l ? '오프라인' : fresh(l) ? '온라인' : ago(l.tst); // 15분 안에 위치가 왔으면 온라인
function eta(l) { // 경로를 골랐고, 그 경로 위에 있을 때만 도착 예상 시각을 냅니다. 아니면 비워 둡니다.
  try {
    if (!LIVE || !S.open || S.mode !== 'go' || Date.now() / 1000 - l.tst > 1200) return '';
    const s = locate(LIVE.rk, l.lat, l.lon);
    if (s.d > .4) return '';
    const legs = R[LIVE.rk].legs, keep = legs.map(L => L.tt), e = plan(LIVE.rk, s, TT.now()); legs.forEach((L, i) => { L.tt = keep[i]; }); // 내 경로 계산에 쓰던 시간표는 그대로 둡니다
    return e.wait < Infinity ? '' : fmt(e.arr);
  } catch (e) { return ''; }
}
const list = () => Object.entries(fam?.members || {}).sort().map(([u, m], i) => {
  const l = m.token && locs[m.token];
  return { u, name: m.name, token: m.token, color: COLORS[i % COLORS.length], loc: l && Number.isFinite(l.lat) && Number.isFinite(l.lon) && l.tst ? l : null };
});
const famState = () => !ready ? '불러오는 중입니다.' : !user ? '로그인하면 가족이 보입니다.' : !fid ? '가족 그룹을 만들거나 초대 링크로 들어오세요.' : '가족을 불러오는 중입니다.';
const label = m => m.name + (m.u === user?.uid && m.name !== '나' ? ' (나)' : '');
let etas = ''; window.familyEta = () => { const k = list().map(m => m.loc ? eta(m.loc) : '').join(); if (k !== etas) { etas = k; draw(); } }; // 경로를 고르거나 나가면 도착 예상을 바로 고칩니다
window.familySync = () => window.kk?.family?.(list().map(m => ({ id: m.u, batt: m.loc?.batt >= 0 ? Math.min(100, Math.round(m.loc.batt)) : null, eta: m.loc ? eta(m.loc) : '', name: label(m), me: m.u === user?.uid, color: m.color, p: m.loc ? [m.loc.lat, m.loc.lon] : null, ago: m.loc ? ago(m.loc.tst) : '', st: state(m.loc), on: fresh(m.loc), old: m.loc && Date.now() / 1000 - m.loc.tst > 3600 })), famState());

const mine = () => fam?.members?.[user?.uid]?.token;

// ---------- 앱 안에서: 공유가 켜졌는지 꺼졌는지 확실히 알 때만 앱에 알립니다. 모를 때(불러오는 중, 인터넷 끊김)는 앱이 하던 대로 둡니다
let told = null;
function tellApp() {
  if (!APP || !ready) return;
  const t = mine(), want = !user ? '' : !known ? null : !fid ? '' : !fam ? null : !t || sharing === false ? '' : sharing === true ? t : null;
  if (want == null || want === told) return;
  told = want; if (want) APP.share(want); else APP.shareOff();
}
const login = () => APP ? APP.login() : A.signInWithPopup(auth, new A.GoogleAuthProvider()); // 앱 안의 화면에서는 Google이 로그인 창을 막아, 앱이 대신 로그인해 토큰을 넘겨 줍니다
window.whereuatLogin = t => A.signInWithCredential(auth, A.GoogleAuthProvider.credential(t)).catch(e => { console.error(e); msg = '로그인하지 못했습니다: ' + (e.code || e.message); draw(); });
window.whereuatLoginFailed = m => { msg = m || ''; draw(); };
const appBtn = () => APP ? icb(btn('', () => APP.settings()), 'phone', '앱 설정') : null;

// ---------- 이 기기에서 위치 보내기. 여러 기기에 로그인해도 마지막으로 고른 한 기기(by)만 보냅니다
const keep = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
const kept = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const DEV = kept('famDev') || rnd(8); keep('famDev', DEV);
const here = () => !!mine() && kept('famShare') === mine();
let last = { at: 0, tst: 0, p: null }, power = null;
navigator.getBattery?.().then(b => { power = b; }).catch(() => {});
function push() { // 움직이면 15초, 멈춰 있으면 1분 간격으로 보냅니다
  const now = Date.now();
  if (!here() || sharing !== true || !gps || gps.acc > 1000 || now - gps.at > 120000) return;
  const tst = Math.round(gps.at / 1000), p = [gps.lat, gps.lon], gap = now - last.at;
  if (tst <= last.tst || gap < 15000 || gap < 60000 && last.p && km(p, last.p) < .03) return;
  last = { at: now, tst, p };
  D.update(D.ref(db, 'dev/' + mine()), { lat: p[0], lon: p[1], acc: Math.round(gps.acc), tst, batt: power ? Math.round(power.level * 100) : null, by: DEV })
    .catch(e => { console.warn(e); last.at = 0; });
}
window.familyGps = push;
async function sendHere() { // 이 기기가 맡습니다. 보내던 다른 기기는 by를 보고 멈춥니다
  const t = mine(); await D.update(D.ref(db, 'dev/' + t), { by: DEV });
  keep('famShare', t); last = { at: 0, tst: 0, p: null }; if (!gps) startGps(true); push();
}
const shareNote = on => !on ? '가족에게 오프라인으로 보입니다' : APP ? '화면이 꺼져도 이 앱이 보냅니다' : locs[mine()]?.by === 'app' ? '휴대폰 앱이 계속 보내고 있습니다'
  : !here() ? '다른 기기나 앱에서 보냅니다' : gps ? '이 화면을 열어 둔 동안 보냅니다' : '위치를 허용하면 보내기 시작합니다';
function watchTokens() {
  const want = new Set(list().map(m => m.token).filter(Boolean));
  for (const t in subs) if (!want.has(t)) { subs[t](); delete subs[t]; delete locs[t]; }
  for (const t of want) if (!subs[t]) subs[t] = D.onValue(D.ref(db, 'dev/' + t), s => { locs[t] = s.val(); if (t === mine()) { sharing = true; if (here() && locs[t]?.by && locs[t].by !== DEV) keep('famShare', null); push(); } draw(); }, () => { delete subs[t]; delete locs[t]; if (t === mine()) sharing = false; draw(); }); // 공유를 끈 사람의 위치는 서버가 읽기를 거절합니다
}
function openFam(f) {
  stopFam?.(); stopFam = null; fam = null; fid = f; watchTokens();
  if (f) stopFam = D.onValue(D.ref(db, 'families/' + f), s => { fam = s.val(); watchTokens(); draw(); },
    () => { fid = null; fam = null; watchTokens(); msg = '이 가족 그룹에서 나왔거나 볼 권한이 없습니다.'; draw(); });
}
const set = (p, v) => D.set(D.ref(db, p), v);
const myName = () => (prompt_.value.trim() || user.displayName || '가족').slice(0, 20);
const prompt_ = h('input', { id: 'famName', maxLength: 20, autocomplete: 'off', placeholder: '예: 엄마' });

async function create() {
  const f = rnd(16), code = rnd(16);
  await set(`families/${f}/owner`, user.uid); await set(`families/${f}/code`, code);
  await set(`families/${f}/members/${user.uid}`, { name: myName(), code });
  await set('users/' + user.uid, f); openFam(f);
}
async function join(v) {
  await set(`families/${v.f}/members/${user.uid}`, { name: myName(), code: v.code });
  await set('users/' + user.uid, v.f); history.replaceState(null, '', location.pathname); openFam(v.f);
}
async function dropToken(t) { if (t) { try { await set('dev/' + t, null); await set('tokens/' + t, null); } catch (e) { console.warn(e); } } }
// 끄면 서버에서 마지막 위치를 지우고 휴대폰이 보내는 위치도 받지 않습니다. 열쇠는 남겨 두어 다시 켤 때 앱 설정을 또 하지 않아도 됩니다.
async function shareOn() {
  let t = mine(), fresh = !t; if (fresh) t = rnd(20);
  await set('tokens/' + t, { u: user.uid, f: fid });
  if (fresh) await set(`families/${fid}/members/${user.uid}/token`, t);
  if (!APP) await sendHere(); // 앱 안에서는 앱이 보냅니다
  sharing = true; subs[t]?.(); delete subs[t]; watchTokens(); push();
}
async function shareOff() {
  const t = mine(); keep('famShare', null); await set('dev/' + t, null); await set('tokens/' + t, null);
  subs[t]?.(); delete subs[t]; delete locs[t]; sharing = false; setup = false;
}
async function leave(u) {
  await dropToken(fam.members[u].token); const f = fid;
  if (u === user.uid) { await set(`families/${f}/members/${u}`, null); await set('users/' + u, null); openFam(null); }
  else { await set(`families/${f}/members/${u}`, null); await set(`families/${f}/code`, rnd(16)); } // 내보낸 사람의 초대 링크를 무효로 만듭니다.
}
function trackLink(t) {
  const c = { _type: 'configuration', mode: 3, url: `${cfg.databaseURL.replace(/\/$/, '')}/dev/${t}.json?x-http-method-override=PATCH&print=silent`,
    auth: false, monitoring: 1, tid: user.uid.replace(/[^a-z0-9]/gi, '').slice(0, 2) || 'me', extendedData: false, cmd: false, remoteConfiguration: false, locatorInterval: 300, locatorDisplacement: 200 };
  return 'owntracks:///config?inline=' + encodeURIComponent(btoa(JSON.stringify(c)));
}
const ask = (t, fn, n, red) => { let armed = false; const base = red ? 'red' : '', set = (x, c) => { icb(b, n, x); b.className = c; }; const b = h('button', { onclick: () => { if (!armed) { armed = true; set('정말 ' + t + '?', 'arm'); setTimeout(() => { armed = false; set(t, base); }, 6000); return; } go.onclick(); } }); const go = btn('', fn); set(t, base); return b; };

function guide(t) {
  const apk = window.APP_CONFIG.androidApp;
  if (apk) return h('ol', { className: 'fsteps' },
    h('li', {}, 'Android 휴대폰에 ', h('a', { href: apk, textContent: 'WhereUat 앱' }), '을 받아 설치합니다.'),
    h('li', {}, '앱을 열고 같은 Google 계정으로 로그인합니다. 지도와 가족 화면이 앱 안에 그대로 나옵니다.'),
    h('li', {}, '앱 안내대로 위치를 "항상 허용"으로 바꾸고 배터리 제한을 풉니다.'));
  return h('ol', { className: 'fsteps' },
    h('li', {}, 'OwnTracks 앱을 설치합니다. ', h('a', { href: 'https://apps.apple.com/app/owntracks/id692424691', textContent: 'iPhone' }), ', ', h('a', { href: 'https://play.google.com/store/apps/details?id=org.owntracks.android', textContent: 'Android' })),
    h('li', {}, '이 휴대폰에서 ', h('a', { href: trackLink(t), textContent: 'OwnTracks에 설정 넣기' }), '를 누르고 가져오기를 확인합니다.'),
    h('li', {}, '위치 권한을 "항상 허용"으로 바꿉니다. Android는 배터리 최적화에서도 OwnTracks를 제외합니다.'),
    h('li', {}, '앱에서 위치 보내기 버튼을 한 번 누르면 위 목록에 위치가 나타납니다.'),
    h('li', { className: 'tip' }, '설정 링크에는 이 휴대폰 전용 열쇠가 들어 있으니 다른 사람에게 보내지 마세요.'));
}
// ---------- 설정 탭: 계정, 가족, 위치, 앱 순서로 한 줄씩
const sec = t => h('h3', { textContent: t });
const line = (title, sub, ...right) => h('div', { className: 'srow' }, h('span', {}, h('b', { textContent: title }), sub ? h('small', { textContent: sub }) : null), ...right);
const linkBox = h('input', { id: 'famLink', type: 'text', autocomplete: 'off', placeholder: '받은 초대 링크 붙여넣기' }); linkBox.setAttribute('aria-label', '받은 초대 링크');
const nameBox = h('input', { id: 'myName', type: 'text', maxLength: 20, autocomplete: 'off' }); nameBox.setAttribute('aria-label', '지도에 보일 내 이름');
let naming = false, appVer = '';
fetch('apk/version.json').then(r => r.ok ? r.json() : null).then(v => { if (v?.versionName) { appVer = v.versionName; draw(); } }).catch(() => {});
function useLink() { // 앱에서는 초대 링크가 브라우저로 열리므로, 받은 링크를 여기에 붙여 넣어 들어옵니다
  const m = linkBox.value.match(/#?join-([0-9a-f]{32})-([0-9a-f]{32})/); if (!m) { msg = '초대 링크를 찾지 못했습니다. 받은 링크를 그대로 붙여 넣어 주세요.'; return; }
  linkBox.value = ''; history.replaceState(null, '', location.pathname + '#join-' + m[1] + '-' + m[2]);
}
async function rename() { const n = nameBox.value.trim().slice(0, 20); if (!n) return; await set(`families/${fid}/members/${user.uid}/name`, n); naming = false; }
const account = () => [sec('계정'), line('Google 계정', user.email || user.displayName || '로그인됨', icb(btn('', () => A.signOut(auth)), 'out', '로그아웃'))];
function about() { // 앱 안에서는 새 버전을 앱이 알아서 받습니다. 브라우저에서는 설치 파일을 받을 수 있게 합니다
  const apk = window.APP_CONFIG.androidApp, v = appVer ? '최신 버전 ' + appVer : '';
  if (APP) return [sec('앱'), line('WhereUat 앱', [v, '새 버전이 나오면 알려 드립니다'].filter(Boolean).join(' · '))];
  return apk ? [sec('앱'), line('Android 앱', v || '화면이 꺼져도 위치를 보냅니다', h('a', { className: 'btn', href: apk, textContent: '앱 받기' }))] : [];
}
function draw() {
  tellApp();
  if ($f.contains(document.activeElement) && [prompt_, linkBox, nameBox].includes(document.activeElement)) return familySync(); // 글을 적는 중에는 다시 그리지 않습니다
  const out = [h('h2', { textContent: '설정' })];
  if (!cfg) out.push(h('p', { textContent: 'Firebase 연결을 준비하고 있습니다.' }));
  else if (!ready) out.push(h('p', { textContent: msg || '불러오는 중입니다.' }));
  else if (!user) {
    out.push(sec('계정'), h('p', { textContent: invite() ? '가족 그룹에 초대받았습니다. 로그인하면 들어갈 수 있습니다.' : '로그인한 가족끼리만 서로의 위치를 봅니다.' }));
    if (/KAKAOTALK|NAVER|Instagram|FBAN/i.test(navigator.userAgent)) out.push(h('p', { className: 'fwarn', textContent: '앱 안의 브라우저에서는 Google 로그인이 막힙니다. Safari나 Chrome에서 이 주소를 열어 주세요.' }));
    out.push(h('div', { className: 'ctl' }, pri(btn('Google로 로그인', login))));
    if (APP) out.push(sec('위치'), line('위치 권한 · 배터리', '화면이 꺼져도 보내려면 "항상 허용"으로', appBtn()));
  } else if (!fid || invite() && invite().f !== fid) {
    const v = invite(); if (!prompt_.value) prompt_.value = (user.displayName || '').slice(0, 20);
    out.push(...account(), sec('가족'), h('p', { textContent: v ? '초대받은 가족 그룹에 들어갑니다. 지도에 보일 이름을 적어 주세요.' : '가족 그룹을 만들고 초대 링크를 보내세요. 초대를 받았다면 아래에 링크를 붙여 넣으세요.' }),
      h('div', { className: 'ctl' }, h('label', { htmlFor: 'famName', textContent: '표시 이름' }), prompt_, v ? pri(btn('가족 그룹 들어가기', () => join(v))) : pri(btn('가족 그룹 만들기', create))));
    if (!v) out.push(h('div', { className: 'ctl' }, linkBox, btn('초대 링크로 들어가기', useLink)));
    if (APP) out.push(sec('위치'), line('위치 권한 · 배터리', '화면이 꺼져도 보내려면 "항상 허용"으로', appBtn()));
  } else if (!fam) out.push(h('p', { textContent: '가족 정보를 불러오는 중입니다.' }));
  else {
    const me = fam.members[user.uid], own = fam.owner === user.uid, on = !!me?.token && sharing === true;
    out.push(...account());
    out.push(sec('가족'), h('ul', { className: 'flist' }, ...list().map(m => {
      const to = m.loc && eta(m.loc), dot = h('i', { textContent: [...m.name][0] || '' }); dot.style.setProperty('--c', m.color);
      const li = h('li', { className: (m.loc ? '' : 'off') + (sel === m.u ? ' open' : '') }), id = 'fm-' + m.u;
      const more = !m.loc || to || own && m.u !== user.uid; // 보여 줄 것이 있을 때만 아래로 펼칩니다
      const head = h('button', { className: 'fm', onclick: () => { // 누르면 바로 그 위치로 갑니다. 다시 그리지 않고 클래스만 바꿔야 움직임이 이어집니다
        const go = m.loc && (sel !== m.u || !more); sel = sel === m.u && more ? null : m.u; for (const x of li.parentNode.children) { const on = x === li && sel === m.u; x.classList.toggle('open', on); if (x.firstChild.hasAttribute('aria-expanded')) x.firstChild.setAttribute('aria-expanded', on); }
        if (go) { window.tab?.('map'); window.kk?.person([m.loc.lat, m.loc.lon], m.u); }
      } }, dot, h('b', { textContent: label(m) }), m.loc?.batt >= 0 ? battery(m.loc.batt) : h('span'),
        dotOr(!m.loc && m.u === user.uid && on ? '위치 기다리는 중' : state(m.loc)));
      li.style.setProperty('--c', m.color);
      if (more) { head.setAttribute('aria-expanded', sel === m.u); head.setAttribute('aria-controls', id); } if (m.loc) head.title = '지도에서 보기';
      const row = (k, v) => h('p', {}, h('small', { textContent: k }), h('b', { textContent: v }));
      li.append(head, !more ? '' : h('div', { className: 'drop', id }, h('div', {},
        m.loc ? null : h('p', { className: 'q', textContent: '지금은 위치를 볼 수 없습니다.' }), to ? row('도착 예상', to) : null,
        h('div', { className: 'ctl' }, own && m.u !== user.uid ? ask('내보내기', () => leave(m.u), 'kick') : null))));
      return li;
    })));
    const copy = icb(btn('', async () => { await navigator.clipboard.writeText(`${location.origin}${location.pathname}#join-${fid}-${fam.code}`); okMsg = msg = '초대 링크를 복사했습니다. 가족에게만 보내세요.'; }), 'link', '링크 복사'); copy.setAttribute('aria-label', '초대 링크 복사');
    out.push(line('가족 초대', '초대 링크를 가족에게만 보내세요', copy));
    if (naming) out.push(h('div', { className: 'ctl' }, nameBox, pri(btn('저장', rename)), btn('취소', () => { naming = false; })));
    else out.push(line('내 이름', me?.name || '', btn('바꾸기', () => { naming = true; nameBox.value = me?.name || ''; })));
    out.push(h('div', { className: 'ctl quiet' }, ask('그룹 나가기', () => leave(user.uid), 'out', true)));
    out.push(sec('위치'));
    const sw = h('button', { className: 'sw', disabled: busy, onclick: async () => { busy = true; msg = ''; draw(); try { await (on ? shareOff() : shareOn()); } catch (e) { console.error(e); msg = '바꾸지 못했습니다: ' + (e.code || e.message); } busy = false; draw(); } },
      h('span', {}, h('b', { textContent: '내 위치 공유' }), h('small', { textContent: shareNote(on) })), h('span', { className: 'k' }));
    sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', on); out.push(sw);
    if (APP) out.push(line('위치 권한 · 배터리', '화면이 꺼져도 보내려면 "항상 허용"으로', appBtn()));
    else if (on) out.push(h('div', { className: 'ctl' },
      !here() && locs[me.token]?.by !== 'app' ? btn('이 기기에서 보내기', sendHere) : null,
      (b => { b.setAttribute('aria-expanded', setup); return b; })(icb(btn('', () => { setup = !setup; }), 'phone', '화면이 꺼져도 공유'))));
    if (msg) { out.push(note()); }
    if (on && setup && !APP) out.push(guide(me.token));
    out.push(h('small', { textContent: '마지막 위치 하나만 저장하고 이동 기록은 남기지 않습니다. 공유를 끄면 저장된 위치도 지워집니다.' }));
  }
  if (msg && ready && !fam) out.push(note());
  if (cfg && ready) out.push(...about());
  $f.replaceChildren(...out); familySync();
}
draw();
if (cfg) try {
  const [app, a, d] = await Promise.all(['app', 'auth', 'database'].map(x => import(`${CDN}firebase-${x}.js`)));
  A = a; D = d; const inst = app.initializeApp(cfg); auth = A.getAuth(inst); db = D.getDatabase(inst); auth.languageCode = 'ko';
  A.onAuthStateChanged(auth, async u => {
    user = u; msg = ''; sharing = null; known = false; openFam(null);
    if (u) try { openFam((await D.get(D.ref(db, 'users/' + u.uid))).val()); known = true; } catch (e) { console.error(e); msg = '가족 정보를 읽지 못했습니다.'; }
    ready = true; draw();
  });
  setInterval(() => { watchTokens(); if (here() && gps && !document.hidden && Date.now() - gps.at > 50000) navigator.geolocation.getCurrentPosition(p => onFix(p.coords), () => {}, { maximumAge: 0, timeout: 20000 }); // 멈춰 있으면 새 위치가 오지 않으므로 다시 묻습니다
    if (!$f.contains(document.activeElement)) draw(); }, 30000);
  addEventListener('hashchange', draw);
} catch (e) { console.error(e); msg = 'Firebase에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'; draw(); }
