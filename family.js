// 가족 위치 공유. 이 페이지를 열어 둔 동안, 또는 휴대폰 앱이 Firebase로 위치를 보내고 로그인한 가족에게만 보여줍니다.
const V = '11.0.2', CDN = `https://www.gstatic.com/firebasejs/${V}/`;
const $f = document.getElementById('fam'), cfg = window.APP_CONFIG?.firebase;
const COLORS = ['#1a5fc4', '#2a9148', '#e0700f', '#8a3f9c', '#00838f', '#c2185b', '#6d4c41', '#455a64'];
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const btn = (t, fn) => h('button', { textContent: t, onclick: async () => { try { msg = shook = ''; await fn(); } catch (e) { console.error(e); msg = why('처리하지 못했습니다', e); } draw(); } });
const why = (t, e) => e.line ? e.message : t + '. 잠시 뒤 다시 눌러 주세요.';

const icb = (b, n, t, only) => { b.innerHTML = ic(n); if (only) { b.classList.add('ico'); b.setAttribute('aria-label', t); b.title = t; } else b.append(h('span', { textContent: t })); return b; }; // 아이콘만, 또는 아이콘과 글
const pri = b => { b.classList.add('pri'); return b; };
const GMARK = '<span class="gm"><svg viewBox="0 0 48 48" width="16" height="16" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg></span>'; // 로그인 버튼의 Google 표시 (흰 바탕 위에)
const APP = window.WhereUatApp; // Android 앱 안에서 열렸을 때만 있습니다. 로그인과 화면이 꺼진 동안의 위치 전송을 앱이 맡습니다
let A, D, auth, db, user = null, fid = null, fam = null, msg = '', ready = false, stopFam = null, setup = false, sharing = null, busy = false, known = false; // sharing: 내 위치를 지금 가족에게 보여 주는지. known: 어느 가족인지 서버에서 읽었는지
const locs = {}, subs = {}; let sel = null, okMsg = '', shook = '', did = ''; // sel: 목록에서 펼친 구성원. shook: 이미 흔들어 알린 글. did: 방금 끝낸 일(copy, name)의 버튼에 잠깐 체크를 보여 줍니다
const note = () => h('p', { className: msg === okMsg ? 'fok' : 'fwarn', role: 'status', textContent: msg });
const invite = () => { const m = location.hash.match(/^#join-([0-9a-f]{32})-([0-9a-f]{32})$/); return m && { f: m[1], code: m[2] }; };

let skew = 0; const srv = () => Date.now() + skew; // 서버 시각. 휴대폰 시계가 어긋나도 모두 같은 시각으로 셉니다
function ago(tst) {
  const m = Math.max(0, Math.round(srv() / 60000 - tst / 60));
  return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : Math.floor(m / 1440) + '일 전';
}
const eco = l => !!l?.eco && srv() / 1000 - l.tst < 2700; // 초절전 시간이라 30분마다 보내는 중
const fresh = l => !!l && srv() / 1000 - l.tst < 900 || eco(l), state = l => !l ? '오프라인' : eco(l) ? '절전 중' : fresh(l) ? '온라인' : ago(l.tst); // 15분 안에 위치가 왔으면 온라인
function eta(l) { // 경로를 골랐고, 그 경로 위에 있을 때만 도착 예상 시각을 냅니다. 아니면 비워 둡니다.
  try {
    if (!LIVE || !S.open || S.mode !== 'go' || srv() / 1000 - l.tst > 1200) return '';
    const s = locate(LIVE.rk, l.lat, l.lon);
    if (s.d > .4) return '';
    const legs = R[LIVE.rk].legs, keep = legs.map(L => L.tt), now = TT.now();
    if (isRide(legs[s.leg]) && s.f < .04) s.f = 0; // 정류장에서 기다리는 중. 이미 탔다고 세지 않습니다
    const e = plan(LIVE.rk, s, s.f > 0 ? now - Math.max(0, srv() / 6e4 - l.tst / 60) : now); // 움직이는 중이면 위치를 보낸 때부터 셉니다. 그 사이에도 가고 있었기 때문입니다
    legs.forEach((L, i) => { L.tt = keep[i]; }); // 내 경로 계산에 쓰던 시간표는 그대로 둡니다
    return e.wait < Infinity ? '' : fmt(Math.max(now, e.arr));
  } catch (e) { return ''; }
}
// ---------- 상태: 가족의 기록에서 지금 보여 줄 것을 중요한 차례로 [그림, 글]. 어디에 그리든 이것만 씁니다
const is = (o, v) => typeof v !== 'object' && Object.hasOwn(o, v) ? o[v] : null;
const sos = l => l?.sos > 0 && Math.abs(srv() / 1000 - l.sos) < 21600; // 도와줘는 끄지 않아도 6시간 뒤에는 보이지 않습니다
function stayed(l) { // 머문 시간. 10분부터, 지금도 그 자리에 있을 때만
  const a = l.stay, p = [l.lat, l.lon], min = a && Number.isFinite(a.lat) && Number.isFinite(a.lon) && a.t > 0 ? Math.floor((srv() / 1000 - a.t) / 60) : 0; if (min < 10 || km([a.lat, a.lon], p) * 1000 > 200 + Math.min(l.acc || 0, 200)) return null;
  const at = z => km([z.lat, z.lon], p) * 1000 <= z.r, h = houseOf(), z = h && at(h) ? '집' : plansOf(l).find(at)?.name;
  return ['stay', `${z ? [...String(z)].slice(0, 12).join('') + '에' : '한곳에'} ${min < 60 ? min + '분' : min < 1440 ? Math.floor(min / 60) + '시간' : Math.floor(min / 1440) + '일'}째`];
}
const states = l => !l ? [] : [sos(l) ? ['sos', '도와줘'] : null, ...!fresh(l) ? [] : [l.call === 1 ? ['call', '통화 중'] : null, is({ dnd: ['dnd', '방해 금지'], mute: ['mute', '무음'] }, l.snd), srv() / 1000 - l.tst < 240 ? is({ walk: ['walk', '걷는 중'], ride: ['car', '차로 이동 중'] }, l.mov) : null, is({ music: ['music', '음악 듣는 중'], ear: ['ear', '이어폰·스피커'] }, l.ear), stayed(l), is({ wifi: ['wifi', 'Wi-Fi'], cell: ['data', '데이터 쓰는 중'] }, l.net)]].filter(Boolean);
const list = () => Object.entries(fam?.members || {}).sort().map(([u, m], i) => { // real, base: 서버의 이름과 순서대로 정한 색. name, color: 내가 이 기기에서 바꿔 둔 별명과 색이 있으면 그것
  const l = m.token && locs[m.token], base = COLORS[i % COLORS.length], k = look[u] || {};
  return { u, real: m.name, name: u !== user?.uid && k.n || m.name, token: m.token, base, color: COLORS.includes(k.c) ? k.c : base, loc: l && Number.isFinite(l.lat) && Number.isFinite(l.lon) && l.tst ? l : null };
});
const famState = () => !ready ? '불러오는 중입니다.' : !user ? '로그인하면 가족이 보입니다.' : !fid ? '가족 그룹을 만들거나 초대 링크로 들어오세요.' : '가족을 불러오는 중입니다.';
const label = m => m.name + (m.u === user?.uid && m.name !== '나' ? ' (나)' : '');
let etas = ''; window.familyEta = () => { const k = list().map(m => m.loc ? eta(m.loc) : '').join(); if (k !== etas) { etas = k; draw(); } }; // 경로를 고르거나 나가면 도착 예상을 바로 고칩니다
const marks = (l, st) => { // 이름과 배터리 사이의 상태 그림. 그 옆은 온라인이 아닐 때의 마지막 시간
  const text = h('span', { textContent: /온라인|절전 중/.test(st) ? '' : st }), e = h('span', { className: 'when' }, text); text.setAttribute('aria-hidden', 'true'); if (!l.length) return e;
  const g = h('span', { className: 'gl', innerHTML: icons(l, 16) }); pulse(g, 'lum'); g.setAttribute('role', 'img'); g.setAttribute('aria-label', l.map(x => x[1]).join(', ')); e.prepend(g); return e;
};
window.familySync = () => window.kk?.family?.(list().map(m => ({ id: m.u, batt: m.loc?.batt >= 0 ? Math.min(100, Math.round(m.loc.batt)) : null, eta: m.loc ? eta(m.loc) : '', name: label(m), me: m.u === user?.uid, color: m.color, p: m.loc ? [m.loc.lat, m.loc.lon] : null, ago: m.loc ? ago(m.loc.tst) : '', late: !!m.loc && srv() / 1000 - m.loc.tst >= 300, st: state(m.loc), s: states(m.loc).map(([i, t]) => [i, i === 'stay' ? '한곳에 머무는 중' : t]), old: m.loc && srv() / 1000 - m.loc.tst > 3600 })), famState());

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
let wake = () => {}; // 끊어 둔 서버 연결을 다시 잇기 (아래에서 정합니다)
window.whereuatLogin = t => (wake(), A.signInWithCredential(auth, A.GoogleAuthProvider.credential(t))).catch(e => { console.error(e); msg = '로그인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'; draw(); });
window.whereuatLoginFailed = m => { msg = m || ''; draw(); };
const appBtn = () => APP ? icb(btn('', () => APP.settings()), 'phone', '앱 설정', true) : null;

// ---------- 이 기기에서 위치 보내기. 여러 기기에 로그인해도 마지막으로 고른 한 기기(by)만 보냅니다
const keep = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
const kept = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const DEV = kept('famDev') || rnd(8); keep('famDev', DEV);
// 이 기기에만 저장하는 것: 가족의 별명과 색(look), 받을 알림과 장소(alerts). 서버와 다른 가족 화면은 바뀌지 않습니다
const jget = k => { try { const v = JSON.parse(kept(k)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
const look = jget('famLook'), alerts = (a => ({ places: (Array.isArray(a.places) ? a.places : []).filter(p => p && p.id && p.name && Number.isFinite(p.lat) && Number.isFinite(p.lon)), who: a.who && typeof a.who === 'object' ? a.who : {} }))(jget('famAlerts'));
const saveLook = () => keep('famLook', JSON.stringify(look)), saveAlerts = () => keep('famAlerts', JSON.stringify(alerts));
const here = () => !!mine() && kept('famShare') === mine();
let last = { at: 0, tst: 0, p: null }, power = null;
navigator.getBattery?.().then(b => { power = b; }).catch(() => {});
function push() { // 서버 시각으로 1분에 한 번. 앱과 같은 경계에 보내 가족의 위치가 함께 새로워집니다
  const now = Date.now();
  if (!here() || sharing !== true || !gps || gps.acc > 1000 || now - gps.at > 120000) return;
  const tst = Math.round((gps.at + skew) / 1000), p = [gps.lat, gps.lon], min = t => Math.floor((t + skew) / 60000);
  if (tst <= last.tst || min(now) <= min(last.at)) return;
  last = { at: now, tst, p };
  D.update(D.ref(db, 'dev/' + mine()), { lat: p[0], lon: p[1], acc: Math.round(gps.acc), tst, batt: power ? Math.round(power.level * 100) : null, by: DEV, eco: null })
    .catch(e => { console.warn(e); last.at = 0; });
}
window.familyGps = push;
async function sendHere() { // 이 기기가 맡습니다. 보내던 다른 기기는 by를 보고 멈춥니다
  const t = mine(); await put('dev/' + t, { by: DEV });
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
// 인터넷이 끊기면 Firebase는 실패하지 않고 이어질 때까지 기다립니다. 버튼이 멈춰 있지 않게 8초까지만 기다리고 알려 줍니다
const LOST = '인터넷이 끊겨 있습니다. 연결을 확인하고 다시 눌러 주세요.', soon = p => { let t; p.then(() => { if (msg === LOST) { msg = ''; draw(); } }, () => {}); // 늦게라도 이어져 끝나면 안내를 거둡니다
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(Error(LOST), { line: true })), 8000); })]).finally(() => clearTimeout(t)); };
const set = (p, v) => soon(D.set(D.ref(db, p), v)), put = (p, v) => soon(D.update(p ? D.ref(db, p) : D.ref(db), v)); // put은 여러 곳을 한꺼번에 고칩니다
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
  if (fid && fid !== v.f) { if (!fam) throw Error('지금 그룹을 불러오는 중입니다'); await leave(user.uid); } // 옛 그룹에 이름과 마지막 위치를 남기지 않습니다
  await set('users/' + user.uid, v.f); history.replaceState(null, '', location.pathname); openFam(v.f); msg = '';
}
async function dropToken(t) { if (t) try { await wipe(t); } catch (e) { console.warn(e); } }
const wipe = t => put('', { ['dev/' + t]: null, ['tokens/' + t]: null });
// 끄면 서버에서 마지막 위치를 지우고 휴대폰이 보내는 위치도 받지 않습니다. 열쇠는 남겨 두어 다시 켤 때 앱 설정을 또 하지 않아도 됩니다.
async function shareOn() {
  let t = mine(), fresh = !t; if (fresh) t = rnd(20);
  await set('tokens/' + t, { u: user.uid, f: fid });
  if (fresh) await set(`families/${fid}/members/${user.uid}/token`, t);
  if (kept('famHouse')) await put('dev/' + t, { house: false }); // 공유를 끌 때 함께 지워진 '우리집 쓰지 않기'
  if (sends()?.includes('stay')) await put('dev/' + t, { stayon: true });
  if (!APP) await sendHere(); // 앱 안에서는 앱이 보냅니다
  if (APP?.rides && rides.length) await set(`dev/${t}/rides`, rides.map(when_));
  if (keptPlans().length) await set(`dev/${t}/plans`, keptPlans()); // 공유를 끌 때 지워진 스케줄을 다시 넣습니다
  sharing = true; subs[t]?.(); delete subs[t]; watchTokens(); push();
}
async function shareOff() {
  const t = mine(); keep('famPlans', JSON.stringify(myPlans())); if (locs[t]) keep('famHouse', noHouse() ? 'off' : null); await wipe(t); keep('famShare', null);
  subs[t]?.(); delete subs[t]; delete locs[t]; sharing = false; setup = false;
}
async function leave(u) {
  await dropToken(fam.members[u].token); const f = fid;
  if (u === user.uid) {
    const next = fam.owner === u && Object.keys(fam.members).find(x => x !== u); // 그룹장이 나가면 남은 사람이 그룹장이 됩니다
    if (next) try { await set(`families/${f}/owner`, next); } catch (e) { console.warn(e); }
    await set(`families/${f}/members/${u}`, null); await set('users/' + u, null); openFam(null);
  }
  else await put('families/' + f, { ['members/' + u]: null, code: rnd(16) }); // 내보낸 사람의 초대 링크를 무효로 만듭니다.
}
function trackLink(t) {
  const c = { _type: 'configuration', mode: 3, url: `${cfg.databaseURL.replace(/\/$/, '')}/dev/${t}.json?x-http-method-override=PATCH&print=silent`,
    auth: false, monitoring: 1, tid: user.uid.replace(/[^a-z0-9]/gi, '').slice(0, 2) || 'me', extendedData: false, cmd: false, remoteConfiguration: false, locatorInterval: 300, locatorDisplacement: 200 };
  return 'owntracks:///config?inline=' + encodeURIComponent(btoa(JSON.stringify(c)));
}
// 되묻는 버튼. 처음 누르면 x로 되물으며 false, 6초 안에 또 누르면 true. rest: 평소 모습으로 되돌리기, off(): 바로 되돌리기
const sure = (b, n, x, rest, cls = 'arm') => { let on = 0; const go = ev => { if (on) return true;
  b.className = cls; b.removeAttribute('aria-label'); b.removeAttribute('title'); icb(b, n, x); const w = icb(h('span', { className: 'wipe' }), n, x); w.setAttribute('aria-hidden', 'true'); b.append(w); // 같은 글을 뒤집은 색으로 겹쳐 두고, 누른 자리에서 동그랗게 드러냅니다
  const q = w.getBoundingClientRect(), at = ev?.detail ? [ev.clientX - q.left, ev.clientY - q.top] : [q.width / 2, q.height / 2], far = Math.hypot(Math.max(at[0], q.width - at[0]), Math.max(at[1], q.height - at[1])), ring = [0, far].map(v => ({ clipPath: `circle(${v}px at ${at[0]}px ${at[1]}px)` })), o = { easing: 'cubic-bezier(.45,.1,.5,1)' }; MO.play(w, ring, 250, o);
  on = setTimeout(() => { on = 0; const back = MO.play(w, ring.reverse(), 250, { ...o, fill: 'forwards' }), end = () => { if (!on && w.isConnected) rest(); }; back ? back.onfinish = end : end(); }, 6000); return false; };
  go.off = () => { if (on) { clearTimeout(on); on = 0; rest(); } }; return go; };
const ask = (t, fn, n, red, only) => { // only: 평소에는 아이콘만. 한 번 누르면 글로 되묻습니다
  const go = btn('', fn), b = h('button', { onclick: ev => { if (yes(ev)) go.onclick(); } }), rest = () => { b.className = red ? 'red' : ''; icb(b, n, t, only); }, yes = sure(b, n, '정말 ' + t + '?', rest); rest(); return b; };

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
// ---------- 아래에서 올라오는 창(#pop): 별명과 색, 그룹장 넘기기, 알림, 장소 이름
const pop = document.getElementById('pop'), plain = (t, fn) => h('button', { type: 'button', textContent: t, onclick: fn }), two = (...b) => h('div', { className: 'tf2' }, ...b);
closeOutside(pop); // 바깥(어두운 곳)을 누르면 닫습니다
function sheet(title, sub, ...kids) {
  const t = h('h2', { id: 'popt', textContent: title, tabIndex: -1 }); t.autofocus = true; // 열자마자 키보드가 올라오지 않게 제목에 둡니다
  pop.replaceChildren(...[t, typeof sub === 'string' ? h('p', { className: 'q', textContent: sub }) : sub, ...kids].filter(Boolean));
  if (!pop.open) pop.showModal();
}
const HUES = ['파랑', '초록', '주황', '보라', '청록', '분홍', '갈색', '회색'];
function lookSheet(m) { // 내 화면에서만 그 사람의 이름과 색을 바꿉니다. 내 줄에서는 색만 (이름은 "내 이름"에서 모두에게 바뀝니다)
  const self = m.u === user.uid; let c = m.color;
  const box = h('input', { id: 'nick', type: 'text', maxLength: 20, autocomplete: 'off', placeholder: m.real, value: self ? '' : look[m.u]?.n || '' }); box.setAttribute('aria-label', '별명');
  const pin = h('div', { className: 'kf' }, h('i'), h('b'), h('small', { textContent: m.loc ? ago(m.loc.tst) : '방금' })), pill = h('span', { className: 'pvp' }, h('i'), h('span'));
  const sw = COLORS.map((x, i) => { const b = plain('', () => { c = x; paint(); }); b.style.setProperty('--c', x); b.setAttribute('role', 'radio'); b.setAttribute('aria-label', HUES[i]); return b; });
  const paint = () => {
    pin.children[1].textContent = pill.lastChild.textContent = label({ ...m, name: box.value.trim() || m.real });
    for (const e of [pin, pill]) e.style.setProperty('--c', c); sw.forEach((b, i) => b.setAttribute('aria-checked', COLORS[i] === c));
  };
  const save = (v, b) => { if (v && (v.n || v.c)) look[m.u] = v; else delete look[m.u]; saveLook(); draw(); if (b) MO.saved(b, () => pop.close()); else pop.close(); };
  const hues = h('div', { className: 'swatch' }, ...sw); hues.setAttribute('role', 'radiogroup'); hues.setAttribute('aria-label', '색');
  box.oninput = paint; paint();
  sheet(self ? '내 색' : `${m.real} · 별명과 색`, '내 화면에서만 이렇게 보입니다', self ? null : box, hues, h('div', { className: 'pvw' }, pin, pill),
    two(icb(plain('', () => save(null)), 'undo', '원래대로', true), icb(pri(plain('', e => { const n = self ? '' : box.value.trim().slice(0, 20); save({ ...(n && n !== m.real ? { n } : {}), ...(c !== m.base ? { c } : {}) }, e.currentTarget); })), 'check', '저장', true)));
}
let tag = +kept('famTag') || 95; // 지도 이름표의 비침(%). 이 기기에서만
const showTag = (e, v) => e.style.setProperty('--tag', v / 100); showTag(document.documentElement, tag);
function tagSheet() {
  const mk = (name, c, t) => { const e = h('div', { className: 'kf' }, h('i'), h('b', { textContent: name }), t ? h('small', { textContent: t }) : null); e.style.setProperty('--c', c); return e; }, l = list(), box = h('div', { className: 'pvw pvm' }, ...(l.length ? l.slice(0, 3) : [{ name: '이름', color: COLORS[0] }]).map((m, i) => mk(m.name, m.color, i ? '7분 전' : '')));
  const num = h('output'), s = h('input', { type: 'range', id: 'tagr', min: 20, max: 100, step: 5 }), see = () => { num.textContent = s.value + '%'; showTag(box, s.value); }; s.value = tag; s.oninput = see; see(); s.setAttribute('aria-label', '이름표 진하기');
  sheet('지도 이름표', '낮출수록 뒤의 지도가 비쳐 보입니다. 이 휴대폰에서만 바뀝니다.', box, h('div', {}, h('p', { className: 'rng' }, h('span', { textContent: '진하기' }), num), s),
    two(plain('취소', () => pop.close()), pri(plain('저장', e => { tag = +s.value; keep('famTag', tag); showTag(document.documentElement, tag); draw(); MO.saved(e.currentTarget, () => pop.close()); }))));
}
function handSheet(m) {
  sheet(`${m.name}에게 그룹장을 넘길까요?`, `넘기면 가족 내보내기와 우리집 설정은 ${m.name}만 할 수 있습니다. 나는 그룹에 그대로 남습니다.`, two(icb(plain('', () => pop.close()), 'x', '취소'), icb(pri(plain('', async () => {
    pop.close(); msg = '';
    try { await set(`families/${fid}/owner`, m.u); okMsg = msg = `${m.name}에게 그룹장을 넘겼습니다.`; }
    catch (e) { console.warn(e); msg = /permission/i.test(e.code + ' ' + e.message) ? '지금은 그룹장을 넘길 수 없습니다. 앱을 만든 사람에게 알려 주세요.' : '넘기지 못했습니다. 잠시 뒤 다시 눌러 주세요.'; }
    draw();
  })), 'crown', '넘기기')));
}
// 알림은 Android 앱이 화면이 꺼진 동안에도 가족 위치를 보고 띄웁니다. 여기서는 누구의 무엇을 볼지만 정해 앱에 넘깁니다 (tellAlerts)
function alertSheet(m) {
  if (!APP?.alerts) { const apk = window.APP_CONFIG.androidApp;
    return sheet(`${m.name} 알림`, h('p', { className: 'q' }, APP ? '앱을 새 버전으로 올리면 여기서 알림을 고를 수 있습니다.' : '알림은 Android 앱에서 받습니다. 앱을 설치하고 같은 계정으로 로그인하면 여기서 알림을 고를 수 있습니다. ', !APP && apk ? h('a', { href: apk, textContent: '앱 받기' }) : null), two(plain('닫기', () => pop.close()))); }
  const a = alerts.who[m.u] ||= {}; for (const k of ['arrive', 'leave']) if (!Array.isArray(a[k])) a[k] = [];
  const again = () => { saveAlerts(); tellAlerts(); alertSheet(m); };
  const sw = (t, on, flip) => { const b = h('button', { type: 'button', className: 'sw', onclick: () => { flip(); saveAlerts(); tellAlerts(); b.setAttribute('aria-checked', b.getAttribute('aria-checked') !== 'true'); } }, h('span', {}, h('b', { textContent: t })), h('span', { className: 'k' })); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', !!on); return b; };
  const flipIn = (l, id) => () => { const i = l.indexOf(id); if (i < 0) l.push(id); else l.splice(i, 1); };
  const chip = p => { let armed = 0; const b = plain(p.name, () => { // 한 번 누르면 지울지 묻고, 한 번 더 누르면 지웁니다
    if (!armed) { armed = setTimeout(() => { armed = 0; b.textContent = p.name; b.className = ''; }, 5000); b.textContent = p.name + ' 지우기?'; b.className = 'arm'; return; }
    clearTimeout(armed); alerts.places = alerts.places.filter(x => x !== p); for (const u in alerts.who) for (const k of ['arrive', 'leave']) alerts.who[u][k] = (alerts.who[u][k] || []).filter(x => x !== p.id); again();
  }); return b; };
  const add = plain('', () => addPlace(m)); add.className = 'add'; icb(add, 'plus', '장소 추가', true);
  const mineOn = !!fam?.members?.[user.uid]?.token && sharing === true; // 앱은 내 위치 공유가 도는 동안에만 가족을 봅니다
  sheet(`${m.name} 알림`, !mineOn ? '알림은 이 휴대폰으로 옵니다. 내 위치 공유를 켜 두어야 받을 수 있습니다.' : m.token ? '알림은 이 휴대폰으로 옵니다' : '알림은 이 휴대폰으로 옵니다. 이 사람이 위치 공유를 켜야 받을 수 있습니다.',
    card(...alerts.places.flatMap(p => [sw(p.name + '에 도착하면', a.arrive.includes(p.id), flipIn(a.arrive, p.id)), sw(p.name + '에서 출발하면', a.leave.includes(p.id), flipIn(a.leave, p.id))]),
      sw('배터리가 20% 아래로', a.batt, () => { a.batt = !a.batt; }), sw('3시간 넘게 위치가 안 오면', a.stale, () => { a.stale = !a.stale; }), sw('도착·퇴근·탑승 알림', a.home !== false, () => { a.home = a.home === false; })),
    h('div', { className: 'chips' }, h('small', { textContent: '장소' }), ...alerts.places.map(chip), alerts.places.length < 8 ? add : null),
    alerts.places.length ? null : h('p', { className: 'q', textContent: '장소를 추가하면 그곳에 도착하거나 출발할 때 알려 드립니다.' }));
}
// ---------- 도착·퇴근 스케줄: 정한 시간대에 구역에 들어오거나 나가면 하루 한 번 가족에게 알립니다. 내 위치와 함께 서버에 두어 가족의 앱이 읽습니다
const HRS = /^\d\d:\d\d-\d\d:\d\d$/, MANY = 10;
const plansOf = l => (Array.isArray(l?.plans) ? l.plans : l?.home ? [{ ...l.home, id: 'home', name: '집', leave: false }] : []).filter(p => p && p.id && Number.isFinite(p.lat) && Number.isFinite(p.lon) && typeof p.hours === 'string' && HRS.test(p.hours)); // 1.10은 하나만 home에 두었습니다
const keptPlans = () => { const v = jget('famPlans'), old = jget('famHome'); return plansOf({ plans: Array.isArray(v) ? v : undefined, home: old.lat != null ? old : null }); };
const myPlans = () => { const l = locs[mine()]; return l && (l.plans || l.home || l.lat != null) ? plansOf(l) : keptPlans(); };
const said = p => p.leave ? `${p.name || '회사'}에서 퇴근합니다` : `${p.name || '집'}에 거의 다 왔어요`;
const quiet = { on: true, hours: '00:00-06:00', ...jget('famQuiet') }; // 초절전 시간. 이 휴대폰에만. 고른 적이 없으면 켜져 있습니다
const span = s => s.replace('-', '–'), inHours = s => { const [a, b] = s.split('-'), t = new Date(srv()).toTimeString().slice(0, 5); return a < b ? t >= a && t < b : t >= a || t < b; };
const flip = (t, on, fn) => { const b = h('button', { type: 'button', className: 'sw', onclick: async () => { set(!on); try { await fn(on); } catch (e) { set(!on); } } }, h('span', {}, h('b', { textContent: t })), h('span', { className: 'k' })), set = v => { on = v; b.setAttribute('aria-checked', !!v); }; b.setAttribute('role', 'switch'); set(!!on); return b; }; // fn이 저장에 실패하면 되돌립니다
const hrs = (v, of = '') => { const [a, b] = v.split('-').map((x, i) => { const e = h('input', { type: 'time', value: x, required: true }); e.setAttribute('aria-label', of + (i ? '끝 시각' : '시작 시각')); return e; }), box = h('div', { className: 'hrs' }, a, h('span', { textContent: '~' }), b); box.read = () => { const s = a.value.slice(0, 5) + '-' + b.value.slice(0, 5); return HRS.test(s) && a.value !== b.value ? s : ''; }; return box; };
const planNote = p => !p.on ? '꺼짐' : `${p.wk ? '주중' : '매일'} ${span(p.hours)}${p.hol ? ' · 공휴일 제외' : ''}`;
async function savePlans(l) { await put('dev/' + mine(), { plans: l.length ? l : null, home: null }); keep('famPlans', JSON.stringify(l)); keep('famHome', null); draw(); }
// 스케줄과 탑승 알림 창이 같이 쓰는 것: 시간, 요일, 저장, 지우기. top: 위에 놓을 것, bad(): 저장할 수 없는 까닭, next(): 저장할 것, list(): 지금 목록, save(목록)
function timedSheet(title, sub, d, old, { top, time, warn, say, bad, next, list, save }) {
  const key = old ? old.id : d.id; // 목록에서 바꿔 넣을 자리. 경로를 바꾸면 d의 id는 새것입니다
  const done = async (l, b) => { try { if (!mine() || !sharing) throw Error('공유 꺼짐'); await save(l); if (b) MO.saved(b, () => pop.close()); else pop.close(); } catch (e) { console.error(e); say('저장하지 못했습니다. 내 위치 공유와 인터넷 연결을 확인해 주세요.'); } };
  const del = old && plain('', ev => { if (yes(ev)) done(list().filter(x => x.id !== key)); }), rest = () => { del.className = ''; icb(del, 'trash', '지우기', true); }, yes = del && sure(del, 'trash', '정말 지우기?', rest); if (del) rest();
  sheet(title, sub, old ? card(flip('켜기', d.on, v => { d.on = v; })) : null, ...top, time,
    card(flip('주중만 (월–금)', d.wk, v => { d.wk = v; }), flip('공휴일은 빼기', d.hol, v => { d.hol = v; })), warn,
    h('div', { className: 'tf2' }, del, plain('취소', () => pop.close()), pri(plain('저장', e => {
      const b = e.currentTarget, t = time.read(), no = !t ? '시작과 끝 시각을 다르게 골라 주세요.' : bad(); if (no) return say(no);
      const n = { ...next(), hours: t }, l = list(); done(l.some(x => x.id === key) ? l.map(x => x.id === key ? n : x) : [...l, n], b); }))));
}
const warnLine = () => { const warn = h('p', { className: 'fwarn', role: 'status', hidden: true }); return { warn, say: t => { warn.textContent = t; warn.hidden = false; MO.shake(warn); } }; };
function planSheet(p, d = p ? { ...p } : { id: rnd(4), on: true, leave: false, name: '', lat: null, lon: null, r: 800, hours: '17:00-22:00', wk: true, hol: true }) { // p: 고칠 스케줄. 없으면 새로 만듭니다
  const time = hrs(d.hours), { warn, say } = warnLine();
  const box = h('input', { type: 'text', maxLength: 12, autocomplete: 'off', value: d.name }), tell = h('p', { className: 'q say', role: 'status' }); box.setAttribute('aria-label', '구역 이름');
  const kinds = [[false, '들어오면'], [true, '나가면']].map(([v, t]) => plain(t, () => { d.leave = v; paint(); }));
  const paint = () => { kinds.forEach((b, i) => b.setAttribute('aria-pressed', d.leave === !!i)); box.placeholder = d.leave ? '예: 회사' : '예: 집'; tell.textContent = `가족에게 "${said({ ...d, name: box.value.trim() })}"`; };
  box.oninput = paint; paint();
  const spot = icb(plain('', () => { if (!window.kk?.area) return say('지도를 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요.'); d.hours = time.read() || d.hours; d.name = box.value.trim(); pop.close();
    window.kk.area(d.lat == null ? null : d, z => planSheet(p, z ? { ...d, ...z } : d)); }), 'pin', d.lat == null ? '지도에서 구역 정하기' : '구역 편집');
  timedSheet(p ? '스케줄 편집' : '스케줄 추가', '정한 시간에 구역을 드나들면 하루 한 번 가족에게 알립니다', d, p, { time, warn, say, list: myPlans, save: savePlans,
    top: [h('div', { className: 'chips' }, h('small', { textContent: '구역에' }), ...kinds), h('div', { className: 'chips' }, spot, d.lat == null ? null : h('small', { textContent: '구역을 정했습니다' })), box, tell],
    bad: () => d.lat == null ? '지도에서 구역을 먼저 정해 주세요.' : '', next: () => ({ ...d, name: box.value.trim() || (d.leave ? '회사' : '집') }) });
}
// ---------- 같이 보낼 상태: 본인이 이 창을 보고 고르기 전에는 아무것도 보내지 않습니다. 앞의 다섯은 앱이 위치와 함께 보내고, 머문 시간은 알림 서버가 셉니다
const SENDS = [['snd', '무음 · 방해 금지'], ['mov', '움직임'], ['net', 'Wi-Fi · 데이터'], ['call', '통화 중'], ['ear', '이어폰 · 음악'], ['stay', '머문 시간']], sends = () => { const v = kept('famStates'); return v == null ? null : SENDS.map(x => x[0]).filter(k => v.split(',').includes(k)); };
let toldS = null; function tellStates() { const q = (user && sends() || []).filter(k => k !== 'stay').join(); if (!APP?.states || !ready || user && !known || q === toldS) return; toldS = q; try { APP.states(q); } catch (e) { console.warn(e); } }
const sendsNote = () => { const l = sends(); return !l ? '아직 보내지 않습니다. 눌러서 고르세요' : l.length ? l.length + '가지 보냄' : '보내지 않음'; };
function statesSheet(first) {
  const on = new Set(sends() || SENDS.map(x => x[0])), { warn, say } = warnLine(), old = !APP?.states; if (old) for (const [k] of SENDS) if (k !== 'stay') on.delete(k);
  const sw = SENDS.map(([k, t]) => { const b = flip(t, on.has(k), v => { v ? on.add(k) : on.delete(k); }); b.disabled = old && k !== 'stay'; return b; });
  sheet('같이 보낼 상태', '켜 둔 것만 위치를 보낼 때 가족에게 함께 보냅니다. 배터리는 거의 더 쓰지 않습니다', card(...sw), old ? h('p', { className: 'q', textContent: '흐린 것은 앱을 새 버전으로 올리면 쓸 수 있습니다.' }) : null, warn,
    two(plain(first ? '나중에' : '취소', () => pop.close()), pri(plain('보내기', async e => { const b = e.currentTarget, l = [...on]; try { await put('dev/' + mine(), { stayon: on.has('stay') || null }); } catch (x) { console.warn(x); return say('저장하지 못했습니다. 인터넷 연결을 확인해 주세요.'); } keep('famStates', l.join()); draw(); MO.saved(b, () => pop.close()); }))));
}
let asking = 0; function askStates() { // 새 앱에서 공유 중일 때 딱 한 번 먼저 보여 줍니다
  const can = () => APP?.states && mine() && sharing === true && !kept('famAsked') && sends() == null && !document.hidden && !document.querySelector('dialog[open],.picking'); if (asking || !can()) return;
  asking = setTimeout(() => { asking = 0; if (!can()) return; keep('famAsked', '1'); statesSheet(true); }, 600);
}
// ---------- 긴급: 알림 서버가 가족 모두의 휴대폰을 울립니다. 초절전 중이어도 갑니다. 설정의 한 묶음이고, 누르면 큰 버튼이 있는 창이 열립니다
let helped = false, helpBox = null; const helping = () => mine() && sharing ? sos(locs[mine()]) : helped; // helped: 위치 공유를 꺼 두어 서버에 적히지 않을 때
const c119 = () => { const a = h('a', { className: 'call119', href: 'tel:119' }); return icb(a, 'call', '119에 전화'); };
function helpBody() { // 큰 버튼과 그 아래. 한 번 되묻고, 누구에게 닿았는지 이름마다 보여 줍니다
  const st = h('p', { className: 'say', role: 'status' }), names = famNames(), who = h('div', { className: 'to' }, ...list().filter(m => m.u !== user.uid).map(m => h('span', {}, h('b', { textContent: m.name })))), go = plain('', ev => { if (yes(ev)) { yes.off(); send(true); } }), fine = icb(plain('', () => send(false)), 'check', '이제 괜찮아요'), box = h('div', { className: 'sosb' }, go, st, who, fine); let busy = false; fine.className = 'fine';
  const rest = () => { go.className = 'big'; icb(go, 'sos', helping() ? '다시 알리기' : '도와줘'); fine.hidden = !helping(); go.disabled = fine.disabled = busy; }, yes = sure(go, 'sos', '한 번 더 누르면 보냅니다', rest, 'big arm'); rest(); if (helping()) st.textContent = '가족에게 도움을 청하는 중입니다';
  const send = async on => { if (busy) return; busy = true; rest(); st.textContent = '보내는 중입니다';
    try { const r = await soon(fetch(window.APP_CONFIG.alertApi + '?sos', { method: 'POST', headers: { Authorization: 'Bearer ' + await user.getIdToken() }, body: JSON.stringify({ on }) })), j = await r.json(); if (!r.ok || !j.wait && !Array.isArray(j.fam)) throw Error(j.error || r.status);
      if (j.wait) st.textContent = '방금 보냈습니다'; else { const n = j.fam.filter(x => x.sent).length; st.textContent = n ? `${n}명에게 ${on ? '알렸습니다' : '괜찮다고 알렸습니다'}` : '알림을 받을 수 있는 가족 휴대폰이 없습니다. 전화해 주세요'; who.replaceChildren(...j.fam.map(x => h('span', { className: x.sent ? 'good' : 'bad' }, h('b', { textContent: names[x.u] || '가족' }), x.sent ? ' 보냄' : x.phones ? ' 못 보냄' : ' 연결 안 됨'))); } helped = on;
    } catch (e) { console.warn(e); st.textContent = '보내지 못했습니다. 다시 누르거나 전화해 주세요'; } busy = false; rest(); draw(); };
  box.onshow = rest; return box;
}
const helpNote = '가족 모두의 휴대폰을 울리고 내 위치를 보여 줍니다. 초절전 중인 가족에게도 갑니다.';
function helpSheet() { sheet('긴급', helpNote, helpBox = helpBody(), c119(), two(plain('닫기', () => pop.close()))); }
const cries = () => list().filter(m => m.u !== user?.uid && sos(m.loc));
function helpMark() { // 설정 탭의 빨간 점, 그리고 열려 있는 긴급 창의 버튼
  const l = cries(), tab = document.querySelector('#tabs [data-tab=fam]'); tab.classList.toggle('on', !!l.length || !!user && helping()); tab.setAttribute('aria-label', l.length ? `설정, ${l.map(m => m.name).join(', ')} 도움 필요` : '설정');
  if (helpBox?.isConnected && !helpBox.querySelector('.arm')) helpBox.onshow();
}
function helpGroup() { // 설정의 긴급 묶음. 도움을 청한 가족이 맨 위
  const go = row('sos', '도와줘', helping() ? '가족에게 도움을 청하는 중' : '급할 때 가족 모두의 휴대폰을 울립니다', icb(btn('', helpSheet), 'sos', '가족 모두 부르기', true)); go.classList.add('sosr');
  return [sec('긴급'), card(...cries().map(m => { const p = h('p', {}); p.innerHTML = ic('sos', 20); p.append(`${m.name} 도움 필요`, h('small', { textContent: ago(m.loc.sos) }));
    return h('div', { className: 'cry' }, p, h('div', {}, icb(plain('', () => { window.tab?.('map'); window.kk?.person([m.loc.lat, m.loc.lon], m.u); }), 'pin', '지도에서 보기'), icb(plain('', () => window.goTo?.({ n: m.name, a: '가족 위치', p: [m.loc.lat, m.loc.lon] })), 'route', '가는 길'))); }),
    go, row('call', '119에 전화', '누르면 전화 화면이 열립니다', icb(h('a', { className: 'btn', href: 'tel:119' }), 'call', '119에 전화', true)))];
}
// ---------- 우리집: 그룹장이 정한 집과 출퇴근 시간. 자기 스케줄이 없는 가족에게 알림 서버가 대신 씁니다. 저장도 그룹장인지 확인하는 알림 서버가 합니다
const houseOf = () => { const o = fam?.house; return o && Number.isFinite(o.lat) && Number.isFinite(o.lon) && HRS.test(o.out) && HRS.test(o.back) ? o : null; };
const houseNote = o => [o.outOn && '출근 ' + span(o.out), o.backOn && '퇴근 ' + span(o.back)].filter(Boolean).join(' · ') || '꺼짐';
async function saveHouse(house) {
  const r = await soon(fetch(window.APP_CONFIG.alertApi, { method: 'PUT', headers: { Authorization: 'Bearer ' + await user.getIdToken() }, body: JSON.stringify({ house }) }));
  if (!r.ok || !('house' in await r.json())) throw Object.assign(Error('house ' + r.status), { owner: r.status === 403 }); // house가 없는 답: 아직 저장을 모르는 옛 서버
}
function houseSheet(d = { lat: null, lon: null, r: 500, out: '07:00-10:00', back: '17:00-22:00', outOn: true, backOn: true, wk: true, hol: true, ...houseOf() }) {
  const { warn, say } = warnLine(), times = {}, part = (t, on, k) => { const e = times[k] = hrs(d[k], t + ' '); e.hidden = !d[on]; return [card(flip(t + ' 알림', d[on], v => { d[on] = v; e.hidden = !v; })), e]; };
  const read = () => { for (const k in times) d[k] = times[k].read() || d[k]; }; let busy = false;
  const done = async (v, b) => { if (busy) return; busy = true; try { await saveHouse(v); if (b) MO.saved(b, () => pop.close()); else pop.close(); } catch (e) { console.warn(e); say(e.owner ? '그룹장만 바꿀 수 있습니다.' : '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); } busy = false; };
  const spot = icb(plain('', () => { if (!window.kk?.area) return say('지도를 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요.'); read(); pop.close(); window.kk.area(d, z => houseSheet(z ? { ...d, ...z } : d)); }), 'pin', d.lat == null ? '지도에서 구역 정하기' : '구역 편집');
  const del = houseOf() && plain('', ev => { if (yes(ev)) done(null); }), rest = () => { del.className = ''; icb(del, 'trash', '지우기', true); }, yes = del && sure(del, 'trash', '정말 지우기?', rest); if (del) rest();
  sheet('우리집', '스케줄이 없는 가족이 집을 나서거나 돌아오면 다른 가족에게 알립니다', h('div', { className: 'chips' }, spot, d.lat == null ? null : h('small', { textContent: '구역을 정했습니다' })),
    ...part('출근', 'outOn', 'out'), ...part('퇴근', 'backOn', 'back'), card(flip('주중만 (월–금)', d.wk, v => { d.wk = v; }), flip('공휴일은 빼기', d.hol, v => { d.hol = v; })), warn,
    h('div', { className: 'tf2' }, del, plain('취소', () => pop.close()), pri(plain('저장', e => {
      const b = e.currentTarget; if (d.lat == null) return say('지도에서 집 구역을 먼저 정해 주세요.'); if (d.outOn && !times.out.read() || d.backOn && !times.back.read()) return say('시작과 끝 시각을 다르게 골라 주세요.');
      read(); const { lat, lon, r, out, back, outOn, backOn, wk, hol } = d; done({ lat, lon, r, out, back, outOn, backOn, wk, hol }, b); }))));
}
const noHouse = () => locs[mine()]?.house === false; // 본인이 우리집 시간을 쓰지 않기로 함
function houseMine() { // 가족 누구나: 그룹장이 정한 시간이 내게 쓰이는지 보고, 나만 끕니다
  const { warn, say } = warnLine(), own = myPlans().length;
  const sw = flip('나에게 쓰기', !noHouse(), async v => { try { await put('dev/' + mine(), { house: v ? null : false }); keep('famHouse', v ? null : 'off'); draw(); } catch (e) { console.warn(e); say('저장하지 못했습니다. 인터넷 연결을 확인해 주세요.'); throw e; } });
  sheet('우리집 출퇴근', '그룹장이 정한 시간에 집을 나서거나 집에 거의 다 오면 하루 한 번씩 가족에게 알립니다', card(line('home', houseNote(houseOf()), '집 구역은 그룹장이 정합니다'), sw),
    own ? h('p', { className: 'q', textContent: '지금은 내 스케줄을 씁니다. 내 스케줄을 모두 지우면 이 시간을 씁니다.' }) : null, warn, two(plain('닫기', () => pop.close())));
}
// ---------- 탑승 알림: 저장한 경로를 앱이 이 휴대폰에서만 보고, 버스나 열차에 타면 가족에게 알립니다. 서버에는 언제 지켜볼지만 둡니다
let rides = (v => Array.isArray(v) ? v.filter(r => r?.id && HRS.test(r.hours) && Array.isArray(r.legs)) : [])(jget('famRides')), toldR = null;
const when_ = ({ id, on, hours, wk, hol }) => ({ id, on, hours, wk, hol }), holidays = () => Object.entries(window.APP_CONFIG.holidays || {}).flatMap(([y, d]) => d.split(' ').map(x => y + '-' + x));
function tellRides() { const l = rides.filter(r => r.on), q = l.length ? JSON.stringify({ api: window.APP_CONFIG.routeApi || '', hol: holidays(), rides: l }) : ''; if (!APP?.rides || q === toldR) return; toldR = q; try { APP.rides(q); } catch (e) { console.warn(e); } }
async function saveRides(l) { await put('dev/' + mine(), { rides: l.length ? l.map(when_) : null }); rides = l; keep('famRides', JSON.stringify(l)); draw(); }
function thin(pts, tol = .03) { // 선에서 30m 안쪽으로 벗어나는 점은 뺍니다
  const q = pts.map(XY), on = new Set([0, pts.length - 1]), todo = [[0, pts.length - 1]];
  while (todo.length) { const [a, b] = todo.pop(), dx = q[b][0] - q[a][0], dy = q[b][1] - q[a][1], l = dx * dx + dy * dy; let far = tol, at = -1;
    for (let i = a + 1; i < b; i++) { const u = l ? Math.max(0, Math.min(1, ((q[i][0] - q[a][0]) * dx + (q[i][1] - q[a][1]) * dy) / l)) : 0, d = Math.hypot(q[i][0] - q[a][0] - u * dx, q[i][1] - q[a][1] - u * dy); if (d > far) { far = d; at = i; } }
    if (at > 0) { on.add(at); todo.push([a, at], [at, b]); } }
  return pts.filter((_, i) => on.has(i)).map(p => [+(+p[0]).toFixed(5), +(+p[1]).toFixed(5)]);
}
function rideLegs(r) { // 타는 것마다: 이름, 종류(0 버스, 1 지하철, 2 GTX), 길, 타는 시간, 내린 뒤 도착까지 어림한 시간
  return r.legs.flatMap((L, i) => !isRide(L) ? [] : [{ n: L.sub ? L.names[0] : L.names[0] === '버스' ? '버스' : L.names.slice(0, 2).join('·') + '번 버스', k: L.c === 'gtx' ? 2 : L.sub ? 1 : 0, from: TT.stn(L.s.from), to: TT.stn(L.s.to),
    line: thin([r.nodes[i].p, ...(L.via || []), r.nodes[i + 1].p]), min: Math.max(1, L.ride), rest: r.legs.slice(i + 1).reduce((m, x) => m + (isRide(x) ? x.ride + headway(x) / 2 : x.min), 0) }]);
}
const rideName = r => `${START.n === '현재 위치' ? r.nodes[r.legs.findIndex(isRide)].n : START.n} → ${END.n}`;
let swap = null; const $swap = document.getElementById('swapr'); // 경로를 바꾸는 중: { p: 고칠 것, d: 고치던 내용 }. 경로 탭에서 새 경로를 고르거나 취소하면 창으로 돌아옵니다
const swapOn = s => { swap = s; $swap.hidden = !s; if (s) $swap.firstElementChild.textContent = `"${s.d.name}"에 쓸 경로를 고르세요`; };
const swapEnd = x => { const { p, d } = swap; swapOn(null); window.tab?.('fam'); rideSheet(null, p, { ...d, ...x }); };
function rideSheet(r, p, d) { // r: 경로 화면에서 고른 경로. p: 고칠 것. d: 고치던 내용
  if (!d) { d = p ? { ...p } : { id: rnd(4), on: true, name: rideName(r), hours: new Date(srv()).getHours() < 13 ? '06:00-10:00' : '17:00-22:00', wk: true, hol: true, legs: rideLegs(r) }; const same = !p && rides.find(x => x.name === d.name); if (same) Object.assign(d, { id: same.id, hours: same.hours, wk: same.wk, hol: same.hol }); }
  const time = hrs(d.hours), box = h('input', { type: 'text', maxLength: 40, autocomplete: 'off', value: d.name, placeholder: d.name }), name = () => box.value.trim() || d.name; box.setAttribute('aria-label', '경로 이름');
  timedSheet(p ? '탑승 알림 편집' : '탑승 알림', '이 시간에 아래 차를 타면 앱이 알아채 가족에게 알립니다', d, p, { time, ...warnLine(), list: () => rides, save: saveRides,
    top: [p ? h('div', { className: 'chips' }, icb(plain('', () => { d.hours = time.read() || d.hours; d.name = name(); pop.close(); swapOn({ p, d }); S.open = false; window.tab?.('route'); document.getElementById('panel').scrollTop = 0; }), 'route', '경로 편집')) : null, box,
      h('p', { className: 'q say', textContent: d.legs.map(l => `"${l.n} 탔어요"`).join(', ') }), h('p', { className: 'q', textContent: '버스는 1~3분, 지하에서 타는 GTX는 더 늦을 수 있습니다.' })],
    bad: () => rides.length >= MANY && !rides.some(x => x.id === (p || d).id) ? `${MANY}개까지 저장할 수 있습니다.` : '', next: () => ({ ...d, name: name() }) });
}
if (APP?.rides) window.rideSheet = r => { // 바꾸는 중이면 고른 경로만 갈아 끼웁니다. 앱이 오늘 알린 기록은 id마다 있어, 길이 달라지면 새 id를 씁니다. 직접 지은 이름은 그대로 둡니다
  if (!swap) return rideSheet(r); const legs = rideLegs(r), d = swap.d;
  swapEnd({ legs, id: JSON.stringify(legs) === JSON.stringify(swap.p.legs) ? swap.p.id : rnd(4), name: / → /.test(d.name) ? rideName(r) : d.name });
};
window.rideSwap = () => !!swap; $swap.lastElementChild.onclick = () => swapEnd();
function quietSheet() {
  let on = quiet.on; const time = hrs(quiet.hours), { warn, say } = warnLine();
  sheet('초절전 시간', '이 시간에 가만히 있으면 위치를 30분마다 보내고 가족 알림은 받지 않습니다. 움직이면 바로 풀립니다.', card(flip('켜기', on, v => { on = v; })), time, warn,
    two(plain('취소', () => pop.close()), pri(plain('저장', e => { const t = time.read(); if (!t) return say('시작과 끝 시각을 다르게 골라 주세요.');
      Object.assign(quiet, { on, hours: t }); keep('famQuiet', JSON.stringify(quiet)); draw(); MO.saved(e.currentTarget, () => pop.close()); }))));
}
function tellQuiet() { const q = quiet.on ? quiet.hours : ''; if (!APP?.quiet || q === toldQ) return; toldQ = q; try { APP.quiet(q); } catch (e) { console.warn(e); } }
function addPlace(m) { // 장소 검색(현재 위치, 지도에서 선택 포함)으로 고르고 이름을 붙입니다. 고르지 않고 닫으면 알림 창으로 돌아옵니다
  if (!window.askPlace) return; pop.close(); let got = false;
  document.getElementById('find').addEventListener('close', () => setTimeout(() => { if (!got && !document.querySelector('.picking')) alertSheet(m); }, 80), { once: true });
  window.askPlace('pin', q => { got = true; nameSheet(q, m); });
}
function nameSheet(q, m) {
  const here = q.n === '현재 위치', box = h('input', { id: 'pname', type: 'text', maxLength: 12, autocomplete: 'off', placeholder: '예: 집', value: here ? '' : q.n.slice(0, 12) }); box.setAttribute('aria-label', '장소 이름');
  sheet('장소 이름', q.a || (here ? '지금 있는 곳' : q.n), box, h('div', { className: 'chips' }, ...['집', '회사', '학교'].map(t => plain(t, () => { box.value = t; }))),
    two(plain('취소', () => alertSheet(m)), pri(plain('저장', () => { const name = box.value.trim(); if (!name) return box.focus();
      alerts.places.push({ id: rnd(4), name, lat: +q.p[0].toFixed(6), lon: +q.p[1].toFixed(6), r: 150 }); saveAlerts(); tellAlerts(); alertSheet(m); }))));
}
let toldA = null, toldQ = null;
function tellAlerts() { // 앱에 넘기는 것: 볼 사람의 위치 열쇠와 고른 알림, 장소, 그리고 앱이 내 이름으로 위치를 읽을 때 쓸 로그인 정보. 확실히 알 때만 넘깁니다
  if (!APP?.alerts || !ready || user && (!known || fid && !fam)) return;
  let out = '';
  if (user && fam) {
    const ids = new Set(alerts.places.map(p => p.id)), people = list().filter(m => m.u !== user.uid && m.token).map(m => {
      const a = alerts.who[m.u] || {}, plans = plansOf(locs[m.token]).filter(p => p.on), pick = k => (Array.isArray(a[k]) ? a[k] : []).filter(x => ids.has(x));
      return { id: m.u, name: m.name, token: m.token, arrive: pick('arrive'), leave: pick('leave'), batt: !!a.batt, stale: !!a.stale, home: a.home !== false, ...(plans.length ? { plans } : {}), ...(Array.isArray(locs[m.token]?.rides) ? { rides: locs[m.token].rides.filter(x => x?.on) } : {}) };
    }).filter(x => x.arrive.length || x.leave.length || x.batt || x.stale || x.home);
    const used = new Set(people.flatMap(x => [...x.arrive, ...x.leave]));
    if (people.length && user.refreshToken) out = JSON.stringify({ key: cfg.apiKey, rt: user.refreshToken, ...(cfg.androidAppId ? { app: cfg.androidAppId, project: cfg.projectId } : {}), hol: holidays(), people, places: alerts.places.filter(p => used.has(p.id)).map(p => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon, r: p.r || 150 })) });
  }
  if (out === toldA) return; toldA = out; try { APP.alerts(out); } catch (e) { console.warn(e); }
}

// ---------- 설정 탭: 계정, 가족, 위치, 앱 순서로 한 줄씩
const crown = () => { const e = h('span', { className: 'crown' }); e.innerHTML = ic('crown', 15); e.setAttribute('role', 'img'); e.setAttribute('aria-label', '그룹장'); e.title = '그룹장'; return e; };
const sec = t => h('h3', { textContent: t }), card = (...kids) => h('div', { className: 'card' }, ...kids); // 묶음 제목과 그 아래 카드 하나
const finish = k => { did = k; setTimeout(() => { did = ''; draw(); }, 1800); }, doneBtn = b => { b.classList.add('did'); return b; };
const keyed = (k, e) => { e.dataset.k = k; return e; }; // 지워질 때 접히는 줄 (swapIn)
const lead = n => { const e = h('span', { className: 'lead' }); e.innerHTML = ic(n); return e; }; // 칸 맨 앞의 그림. 그 칸이 무엇인지 알려 줍니다
const words = (title, sub) => h('span', {}, h('b', { textContent: title }), sub ? h('small', { textContent: sub }) : null);
const line = (n, title, sub, ...right) => h('div', { className: 'srow' }, lead(n), words(title, sub), ...right);
const row = (n, title, sub, b) => { if (!b) return line(n, title, sub); // 설정의 한 칸: 칸 전체가 버튼입니다. b의 글은 오른쪽에 보이고, 그림만 있는 b는 보이지 않습니다(누른 뒤의 체크만 앞 그림 자리에). 따로 누르는 버튼은 탈퇴에만 둡니다(line)
  const what = b.getAttribute('aria-label') || b.textContent, did = b.classList.contains('did'), e = h(b.href ? 'a' : 'button', { className: 'srow tap', onclick: b.onclick }, did ? h('span', { className: 'lead did' }, ...b.childNodes) : lead(n), words(title, sub), b.classList.contains('ico') ? null : h('span', { className: 'end' }, ...b.childNodes));
  if (b.href) e.href = b.href; e.setAttribute('aria-label', (what.startsWith(title) ? what : title + ', ' + what) + (sub ? ', ' + sub : '')); return e; };
const linkBox = h('input', { id: 'famLink', type: 'text', autocomplete: 'off', placeholder: '받은 초대 링크 붙여넣기' }); linkBox.setAttribute('aria-label', '받은 초대 링크');
const nameBox = h('input', { id: 'myName', type: 'text', maxLength: 20, autocomplete: 'off' }); nameBox.setAttribute('aria-label', '지도에 보일 내 이름');
let naming = false, appVer = '', appCode = 0, appInfo = null; // appVer, appCode: 사이트에 올라와 있는 앱 버전. appInfo: 앱이 알려 준 설치된 버전과 업데이트 상태 { name, code, allowed, status } (앱 1.7부터)
fetch('apk/version.json').then(r => r.ok ? r.json() : null).then(v => { if (v?.versionName) { appVer = v.versionName; appCode = +v.versionCode || 0; draw(); } }).catch(() => {});
window.whereuatApp = j => { try { appInfo = JSON.parse(j); } catch (e) { return; } draw(); }; // 앱이 물음(appInfo)에 답하거나, 업데이트 상태가 바뀔 때 부릅니다
try { APP?.appInfo?.(); } catch (e) { console.warn(e); }
function useLink() { // 앱에서는 초대 링크가 브라우저로 열리므로, 받은 링크를 여기에 붙여 넣어 들어옵니다
  const m = linkBox.value.match(/#?join-([0-9a-f]{32})-([0-9a-f]{32})/); if (!m) { msg = '초대 링크를 찾지 못했습니다. 받은 링크를 그대로 붙여 넣어 주세요.'; return; }
  linkBox.value = ''; history.replaceState(null, '', location.pathname + '#join-' + m[1] + '-' + m[2]);
}
async function rename() { const n = nameBox.value.trim().slice(0, 20); if (!n) return; await set(`families/${fid}/members/${user.uid}/name`, n); naming = false; finish('name'); }
const face = (dot, st) => { const e = dotOr(st); if (!e.className) { e.className = 'onl ago'; e.textContent = ''; e.setAttribute('role', 'img'); e.setAttribute('aria-label', st); } return h('span', { className: 'face' }, dot, e); }; // 얼굴 오른쪽 아래의 상태 점
const account = () => [sec('계정'), card(line('man', 'Google 계정', user.email || user.displayName || '로그인됨', ask('로그아웃', () => A.signOut(auth), 'out', true)))];
function about() { // 앱 안에서는 설치된 버전과 업데이트를 여기서 바로 봅니다. 브라우저에서는 설치 파일을 받을 수 있게 합니다
  const apk = window.APP_CONFIG.androidApp, v = appVer ? '최신 버전 ' + appVer : '';
  if (APP && !APP.appInfo) return [sec('앱'), card(appCode > 7 // 1.6까지의 앱은 버전을 알려 주지 못하고, 업데이트는 앱 설정 화면에만 있습니다
    ? row('refresh', 'WhereUat 앱', `새 버전 ${appVer}이 나왔습니다. 누른 뒤 "업데이트 확인"을 눌러 주세요`, pri(btn('업데이트', () => APP.settings())))
    : row('refresh', 'WhereUat 앱', [v, '새 버전이 나오면 알려 드립니다'].filter(Boolean).join(' · ')))];
  if (APP) { const i = appInfo, up = () => APP.update(), newer = !!i && appCode > i.code, idle = !i?.status || /최신 버전|업데이트 완료/.test(i.status); // idle: 앱이 마지막으로 본 뒤에 새 버전이 올라왔을 수 있습니다
    if (!i) return [sec('앱'), card(row('refresh', 'WhereUat 앱', '버전을 확인하는 중입니다'))];
    return [sec('앱'), card(row('refresh', 'WhereUat 앱', `버전 ${i.name} · ` + (!i.allowed ? '새 버전을 스스로 설치하려면 "앱 설치"를 허용해 주세요' : newer && idle ? `새 버전 ${appVer}이 나왔습니다` : i.status || '최신 버전입니다'),
      !i.allowed ? pri(btn('설치 허용하기', up)) : newer ? pri(btn('업데이트', up)) : icb(btn('', up), 'refresh', '업데이트 확인', true)))]; }
  return apk ? [sec('앱'), card(row('down', 'Android 앱', v || '화면이 꺼져도 위치를 보냅니다', icb(h('a', { className: 'btn', href: apk }), 'down', '앱 받기', true)))] : [];
}
const KIND = { 0: ['pin', '도착 알림'], 1: ['out', '출발 알림'], 2: ['batt', '배터리 알림'], 3: ['off', '위치 끊김 알림'], 4: ['home', '도착 스케줄 알림'], 5: ['out', '퇴근 스케줄 알림'], 6: ['bus', '탑승 알림'], test: ['bell', '시험 알림을 보냈어요'], fam: ['bell', '가족에게 시험 알림을 보냈어요'], say: ['say', '가족에게 직접 쓴 알림을 보냈어요'], msg: ['say', '가족이 직접 쓴 알림'],
  on: ['link', '내 휴대폰이 서버와 이어졌습니다'], off: ['link', '내 휴대폰이 서버와 끊어졌습니다'], back: ['link', '서버가 멈췄다 다시 시작했습니다'], sos: ['sos', '도와달라고 알렸습니다'], safe: ['check', '이제 괜찮다고 알렸습니다'] };
const famNames = () => Object.fromEntries(list().map(m => [m.u, m.name]));
const gone = c => c === 404 ? 0 : c === 400 || c === 403 ? 1 : 2; // 못 보낸 까닭. 404: 앱이 지워졌거나 주소가 바뀜, 400과 403: 주소가 틀림, 나머지는 서버가 바쁘거나 이어지지 않음
const cause = (c, x) => ({ q: '초절전 중이라 안 보냄', o: '이 알림을 꺼 두어 안 보냄', n: '이어진 휴대폰이 없어 안 보냄' })[c] || ['앱을 지웠거나 다시 설치해 못 보냄', '알림 주소가 맞지 않아 못 보냄', +x.k >= 0 && srv() / 1000 - x.t < 1800 ? '알림 서버가 바빠 잠시 뒤 다시 보냅니다' : '알림 서버가 바빠 못 보냄'][gone(c)];
const callSrv = async text => { // text가 있으면(빈 글이면 시험 알림) 가족 모두에게 보내고, 없으면 상태와 기록만 받습니다
  const post = text != null, r = await fetch(window.APP_CONFIG.alertApi + (post ? '?all' : ''), { method: post ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + await user.getIdToken() }, ...(post ? { body: JSON.stringify({ text }) } : {}) }), j = await r.json(); if (!r.ok) throw Error(j.error || r.status); return j; };
function logSheet() { // 7일 치 로그를 날짜별로. 이름은 서버에 없어 여기서 붙입니다. x: { t, k: 종류, w: 누구의 일, s: 한 일, to: { 받을 사람: 200 또는 못 받은 까닭 } }
  const st = h('span', {}), dot = h('i', { className: 'led' }), ul = h('ul', { className: 'slog long', tabIndex: 0 }), again = icb(plain('', () => load()), 'refresh', '새로 고침', true), week = h('div', { className: 'week' }); week.setAttribute('role', 'group'); week.setAttribute('aria-label', '날짜');
  const who = Object.fromEntries(list().map(m => [m.u, m])), call = u => u === user?.uid ? '나' : who[u]?.name || '나간 가족', same = (a, b) => new Date(a).toDateString() === new Date(b).toDateString(), back = i => { const d = new Date(srv()); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); return d; };
  let log = null, pick = 0, none = '';
  const item = x => { const to = Object.entries(x.to || {}), ok = to.filter(e => e[1] === 200).map(e => call(e[0])), no = new Map(), bad = to.some(e => typeof e[1] === 'number' && e[1] !== 200) || x.c != null && x.c !== 200, [icon, kind] = KIND[x.k] || ['bell', '알림'];
    for (const [u, c] of to) if (c !== 200) { const t = cause(c, x), l = no.get(t) || no.set(t, { c, l: [] }).get(t); l.l.push(call(u)); }
    const n = h('span', { className: 'n' }), own = x.w && !['on', 'off', 'back'].includes(x.k) || x.me != null && (x.w = user.uid); n.innerHTML = ic(icon, 17); if (own && !bad && who[x.w]) n.style.setProperty('--c', who[x.w].color);
    return h('li', { className: bad ? 'bad' : '' }, h('time', { textContent: new Date(x.t * 1000).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }) }), n, h('div', {}, h('p', {}, own ? h('b', { textContent: call(x.w) }) : null, (own ? ' ' : '') + (x.s || kind)),
      ok.length ? h('small', { textContent: ok.join(', ') + ' 받음' }) : null, ...[...no].map(([t, { c, l }]) => h('small', { className: typeof c === 'number' ? 'no' : '', textContent: l.join(', ') + ': ' + t })), own && '456'.includes(x.k) && !to.length && !x.me && x.c == null ? h('small', { textContent: '받은 가족이 없습니다' }) : null,
      x.me ? h('small', { textContent: `가족 ${x.me}명 받음` }) : null, x.c === 200 && !own && +x.k >= 0 ? h('small', { textContent: '나 받음' }) : null, x.c != null && x.c !== 200 ? h('small', { className: 'no', textContent: cause(x.c, x) }) : null)); };
  const paint = () => { const on = i => (log || []).filter(x => same(x.t * 1000, back(i)));
    week.replaceChildren(...[6, 5, 4, 3, 2, 1, 0].map(i => { const d = back(i), n = on(i).length, b = plain('', () => { if (pick === i) return; pick = i; paint(); week.querySelector('[aria-pressed=true]').focus({ preventScroll: true }); MO.play(ul, [{ opacity: 0 }, { opacity: 1 }], 160); });
      b.className = n ? '' : 'z'; b.setAttribute('aria-pressed', i === pick); b.setAttribute('aria-label', `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일, 알림 ${n}건`); b.append('일월화수목금토'[d.getDay()], h('b', { textContent: d.getDate() }), h('i')); return b; }));
    if (!log) return; const l = on(pick); ul.scrollTop = 0; ul.replaceChildren(...l.length ? l.map(item) : [h('li', { className: 'none', textContent: none || (pick ? '이날은 알림이 없습니다' : '오늘은 아직 알림이 없습니다') })]); };
  const load = async () => { again.disabled = true; try { const j = await callSrv(), ago = Math.max(0, Math.round(srv() / 1000 - j.beat)), up = ago < 180; dot.className = up ? 'led good' : 'led bad';
    st.textContent = [up ? '정상' : '멈춤', (ago < 90 ? ago + '초' : ago < 5400 ? Math.round(ago / 60) + '분' : '한참') + ' 전 확인', `내 휴대폰 ${j.phones}대`].join(' · ');
    log = j.log; none = j.phones || log.length ? '' : '아직 서버와 이어진 휴대폰이 없습니다. 가족 알림과 내 위치 공유를 켜고 5분쯤 기다려 주세요'; paint();
  } catch (e) { console.warn(e); dot.className = 'led bad'; st.textContent = '로그를 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요'; } finally { again.disabled = false; } };
  paint(); sheet('알림 서버 로그', '최근 7일 기록입니다. 직접 쓴 말은 적지 않습니다', h('div', { className: 'stat' }, dot, st, again), week, ul); load();
}
let srvTurn = 0; function saySheet() { // 가족 모두에게 직접 적어 보냅니다. 비워 두면 시험 알림
  const say = h('p', { className: 'say', role: 'status' }), names = famNames(), who = h('div', { className: 'to' });
  const to = f => who.replaceChildren(...Object.entries(names).map(([u, n]) => { const x = f?.find(y => y.u === u); return h('span', { className: x ? x.sent ? 'good' : 'bad' : '' }, h('b', { textContent: n }), x ? ' ' + (x.sent ? '보냄' : x.phones ? `못 보냄 (${['앱이 없음', '주소가 틀림', '서버가 바쁨'][gone(x.c)]})` : '연결 안 됨') : ''); })); // 연결 안 됨: 앱이 1.14보다 낮거나 공유를 켜지 않은 휴대폰
  const hint = () => { const n = [...box.value].length; tell(n >= 80 ? n + '/100' : n ? '초절전 중인 가족에게도 울립니다' : '비워 두면 시험 알림이 갑니다. 초절전 중에도 울립니다', true); }, tell = (t, soft) => { say.textContent = t; say.classList.toggle('soft', !!soft); };
  let until = 0, busy = false; const face = () => { const left = Math.ceil((until - srv()) / 1000); send.className = 'pri'; send.disabled = busy || left > 0; icb(send, 'bell', left > 0 ? left + '초 뒤에 다시 보낼 수 있습니다' : box.value.trim() ? '모두에게 보내기' : '시험 알림 보내기'); if (left > 0 && send.isConnected) setTimeout(face, 1000 - (srv() % 1000) + 20); }; // 서버가 30초에 한 번만 받습니다
  const box = h('input', { type: 'text', maxLength: 100, autocomplete: 'off', enterKeyHint: 'send' }); box.setAttribute('aria-label', '가족에게 보낼 말');
  const load = async post => { const had = appInfo?.got, turn = ++srvTurn; busy = true; face(); if (post) tell('보내는 중입니다', true); else hint(); to();
    try { const j = await callSrv(post ? box.value : null);
      box.disabled = !j.say; box.placeholder = j.say ? '보낼 말' : '지금은 말을 적을 수 없습니다';
      const last = j.log.find(x => (x.w ?? user.uid) === user.uid && ['test', 'fam', 'say'].includes(x.k)); until = last ? (last.t + 30) * 1000 : 0; if (!post) return; if (j.wait) return tell('방금 보냈습니다. 적은 말은 그대로 두었습니다', true);
      const n = (j.fam || []).filter(x => x.sent).length, done = n ? `${n}명에게 보냈습니다` : '보낼 수 있는 휴대폰이 없습니다'; tell(done); if (n) box.value = '';
      to(j.fam);
      if (had != null && j.fam?.some(x => x.u === user.uid && x.sent)) arrive(had, turn, done);
    } catch (e) { console.warn(e); tell(post ? '보내지 못했습니다. 잠시 뒤 다시 눌러 주세요' : '알림 서버와 이어지지 않았습니다. 잠시 뒤 다시 열어 주세요'); } finally { if (turn === srvTurn) { busy = false; face(); } } };
  const arrive = async (had, turn, done) => { // 앱은 직접 보낸 알림을 받으면 셉니다 (1.15부터). 보냈다는 것과 휴대폰에 닿은 것은 다릅니다
    for (let i = 0; i < 15 && !(appInfo.got > had); i++) { await new Promise(r => setTimeout(r, 1000)); if (turn !== srvTurn || !say.isConnected) return; try { APP.appInfo(); } catch (e) { return; } await new Promise(r => setTimeout(r, 100)); }
    if (turn === srvTurn) tell(done + (appInfo.blocked ? '. 이 휴대폰은 설정에서 WhereUat 알림이 꺼져 있습니다' : appInfo.got > had ? '. 내 휴대폰에는 도착했습니다' : '. 내 휴대폰에는 아직 닿지 않았습니다'));
  };
  const send = plain('', ev => { if (box.value.trim() || yes(ev)) { yes.off(); load(true); } }), yes = sure(send, 'bell', '모두에게 울릴까요?', face, 'arm yes'); // 빈 말은 모두의 휴대폰을 울리는 시험이라 한 번 되묻습니다
  box.oninput = () => { hint(); yes.off(); face(); };
  box.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && !send.disabled) { e.preventDefault(); send.onclick(); } };
  sheet('가족 모두에게 보내기', null, who, box, say, h('div', { className: 'tf2' }, send)); load();
}
function howSheet() { // 위치가 가족에게 닿고 알림이 오기까지를 위에서 아래로. 갈라진 두 칸은 지도에서 이어지는 일입니다
  const st = (icon, t, sub, ...more) => { const i = h('i'); i.innerHTML = ic(icon, 22); return h('li', { className: 'st' }, i, h('div', {}, h('b', { textContent: t }), h('small', { textContent: sub }), ...more)); };
  const rate = (t, v) => h('span', {}, h('small', { textContent: t }), h('em', { textContent: v }));
  sheet('WhereUat 작동 방식', '위치가 가족에게 닿고 알림이 오기까지', h('ol', { className: 'flow' },
    st('phone', '내 휴대폰', '위치를 잡아 보냅니다', h('div', { className: 'rates' }, rate('움직일 때', '1분마다'), rate('가만히', '5분마다'), rate('초절전', '30분마다'))),
    st('db', '서버', '마지막 위치와 7일 치 알림 기록만 둡니다'),
    st('people', '가족 지도', '로그인한 우리 가족끼리만 봅니다'),
    h('li', { className: 'fork' }, h('ul', {}, st('bell', '알림', '도착·출발하거나 배터리가 부족할 때'), st('route', '가는 길', '가족이 있는 곳까지 대중교통 길찾기')))), two(plain('닫기', () => pop.close())));
}
function draw() {
  tellApp(); tellAlerts(); tellQuiet(); tellRides(); tellStates(); askStates(); helpMark();
  if ($f.contains(document.activeElement) && [prompt_, linkBox, nameBox].includes(document.activeElement)) return familySync(); // 글을 적는 중에는 다시 그리지 않습니다
  if (!showing('fam')) { late = true; return familySync(); } // 설정이 보이지 않으면 만들지 않고, 열 때 한 번 만듭니다 (familyShow)
  late = false; const out = [h('h2', { textContent: '설정' })];
  if (!cfg) out.push(h('p', { textContent: '서버에 연결할 준비를 하고 있습니다.' }));
  else if (!ready || user && !known) out.push(h('p', { textContent: msg || '불러오는 중입니다.' }));
  else if (!user) {
    out.push(sec('계정'), card(h('p', { textContent: invite() ? '가족 그룹에 초대받았습니다. 로그인하면 들어갈 수 있습니다.' : '로그인한 가족끼리만 서로의 위치를 봅니다.' }),
      /KAKAOTALK|NAVER|Instagram|FBAN/i.test(navigator.userAgent) ? h('p', { className: 'fwarn', textContent: '앱 안의 브라우저에서는 Google 로그인이 막힙니다. Safari나 Chrome에서 이 주소를 열어 주세요.' }) : null,
      h('div', { className: 'ctl' }, (b => { b.innerHTML = GMARK; b.append(h('span', { textContent: 'Google로 로그인' })); return b; })(pri(btn('', login))))));
    if (APP) out.push(sec('위치'), card(row('phone', '위치 권한 · 배터리', '화면이 꺼져도 보내려면 "항상 허용"으로', appBtn())));
  } else if (!fid || invite() && invite().f !== fid) {
    const v = invite(); if (!prompt_.value) prompt_.value = (user.displayName || '').slice(0, 20);
    out.push(...account(), sec('가족'), card(h('p', { textContent: v && fid ? '초대받은 가족 그룹으로 옮깁니다. 지금 그룹에서는 나갑니다. 지도에 보일 이름을 적어 주세요.' : v ? '초대받은 가족 그룹에 들어갑니다. 지도에 보일 이름을 적어 주세요.' : '가족 그룹을 만들고 초대 링크를 보내세요. 초대를 받았다면 아래에 링크를 붙여 넣으세요.' }),
      h('div', { className: 'ctl' }, h('label', { htmlFor: 'famName', textContent: '표시 이름' }), prompt_, v ? icb(pri(btn('', () => join(v))), 'enter', '가족 그룹 들어가기') : icb(pri(btn('', create)), 'join', '가족 그룹 만들기')),
      v ? null : h('div', { className: 'ctl' }, linkBox, icb(btn('', useLink), 'enter', '초대 링크로 들어가기'))));
    if (APP) out.push(sec('위치'), card(row('phone', '위치 권한 · 배터리', '화면이 꺼져도 보내려면 "항상 허용"으로', appBtn())));
  } else if (!fam) out.push(h('p', { textContent: '가족 정보를 불러오는 중입니다.' }));
  else {
    const me = fam.members[user.uid], own = fam.owner === user.uid, on = !!me?.token && sharing === true;
    const members = h('ul', { className: 'flist' }, ...list().map(m => {
      const to = m.loc && eta(m.loc), dot = h('i', { textContent: [...m.name][0] || '' }), self = m.u === user.uid, st = !m.loc && self && on ? '위치 찾는 중' : state(m.loc); dot.style.setProperty('--c', m.color);
      const li = keyed('m' + m.u, h('li', { className: (m.loc ? '' : 'off') + (sel === m.u ? ' open' : '') })), id = 'fm-' + m.u;
      const sts = states(m.loc), head = h('button', { className: 'fm', onclick: ev => { if (poke(ev)) return; // 누르면 그 줄만 펼칩니다(탭은 그대로). 다시 그리지 않고 클래스만 바꿔야 움직임이 이어집니다
        sel = sel === m.u ? null : m.u; for (const x of li.parentNode.children) { const on = x === li && sel === m.u; x.classList.toggle('open', on); x.firstChild.setAttribute('aria-expanded', on); }
      } }, face(dot, st), h('b', {}, h('span', { textContent: label(m) }), fam.owner === m.u ? crown() : null), marks(sts, st), m.loc?.batt >= 0 ? battery(m.loc.batt, 'set' + m.u, state(m.loc)) : h('span'));
      li.style.setProperty('--c', m.color);
      head.setAttribute('aria-expanded', sel === m.u); head.setAttribute('aria-controls', id);
      const fact = (k, v) => h('p', {}, h('small', { textContent: k }), h('b', { textContent: v }));
      li.append(head, h('div', { className: 'drop', id }, h('div', {},
        m.loc ? fact('마지막 위치', ago(m.loc.tst)) : h('p', { className: 'q', textContent: '지금은 위치를 볼 수 없습니다.' }), to ? fact('도착 예상', to) : null,
        h('div', { className: 'quad' }, m.loc ? (b => { b.setAttribute('aria-label', '지도에서 보기'); return b; })(icb(btn('', () => { window.tab?.('map'); window.kk?.person([m.loc.lat, m.loc.lon], m.u); }), 'pin', '지도')) : null, // 지도로 가는 것은 이 버튼을 눌렀을 때만
          m.loc && !self ? icb(btn('', () => window.goTo?.({ n: m.name, a: '가족 위치', p: [m.loc.lat, m.loc.lon] })), 'route', '가는 길') : null, // 그 사람이 지금 있는 곳까지 (app.js의 FAMILY_AT과 같은 표시)
          icb(btn('', () => lookSheet(m)), 'pen', self ? '색' : '별명·색'), self ? null : icb(btn('', () => alertSheet(m)), 'bell', '알림')),
        own && !self ? h('div', { className: 'adm' }, (b => { b.className = 'acc'; return b; })(icb(btn('', () => handSheet(m)), 'crown', '그룹장 넘기기')), ask('내보내기', () => leave(m.u), 'kick', true)) : null)));
      return li;
    }));
    const copy = icb(btn('', async () => { await navigator.clipboard.writeText(`${location.origin}${location.pathname}#join-${fid}-${fam.code}`); okMsg = msg = '초대 링크를 복사했습니다. 가족에게만 보내세요.'; finish('copy'); }), did === 'copy' ? 'check' : 'link', did === 'copy' ? '복사했습니다' : '초대 링크 복사', true); if (did === 'copy') doneBtn(copy);
    out.push(sec('가족'), card(members, row('link', '가족 초대', '초대 링크를 가족에게만 보내세요', copy),
      naming ? h('div', { className: 'ctl' }, nameBox, icb(pri(btn('', rename)), 'check', '저장', true), icb(btn('', () => { naming = false; }), 'x', '취소', true)) : row('man', '내 이름', me?.name || '', did === 'name' ? doneBtn(icb(btn('', () => {}), 'check', '저장했습니다', true)) : icb(btn('', () => { naming = true; nameBox.value = me?.name || ''; }), 'pen', '편집', true)),
      own && window.APP_CONFIG.alertApi ? row('home', '우리집', houseOf() ? houseNote(houseOf()) : '집 구역과 출퇴근 시간을 정하면 스케줄이 없는 가족에게 씁니다', icb(btn('', () => houseSheet()), 'pen', '우리집 설정', true)) : null));
    if (window.APP_CONFIG.alertApi) out.push(...helpGroup());
    const sw = h('button', { className: 'sw', disabled: busy || !!me?.token && sharing == null, onclick: async () => { busy = true; msg = ''; draw(); try { await (on ? shareOff() : shareOn()); } catch (e) { console.error(e); msg = why('바꾸지 못했습니다', e); } busy = false; draw(); } },
      lead('pin'), words('내 위치 공유', shareNote(on)), h('span', { className: 'k' }));
    sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', on);
    out.push(sec('내 위치'), card(sw, APP ? row('phone', '위치 권한 · 배터리', '화면이 꺼져도 보내려면 "항상 허용"으로', appBtn()) : !on ? null : h('div', { className: 'ctl' },
      !here() && locs[me.token]?.by !== 'app' ? btn('이 기기에서 보내기', sendHere) : null,
      (b => { b.setAttribute('aria-expanded', setup); return b; })(icb(btn('', () => { setup = !setup; }), 'phone', '화면이 꺼져도 공유'))),
      APP ? row('night', '초절전 시간', !APP.quiet ? '앱을 새 버전으로 올리면 쓸 수 있습니다' : quiet.on ? span(quiet.hours) + ' · 알림 안 받음' : '꺼짐', APP.quiet ? icb(btn('', quietSheet), 'pen', '초절전 시간 설정', true) : null) : null,
      on && APP ? row('wave', '같이 보내는 상태', sendsNote(), icb(btn('', () => statesSheet()), 'pen', '같이 보낼 상태 고르기', true)) : null));
    if (msg) out.push(note());
    if (on && setup && !APP) out.push(guide(me.token));
    out.push(h('small', { textContent: '지도에는 마지막 위치 하나만 저장하고, 공유를 끄면 지웁니다.' + (window.APP_CONFIG.alertApi ? ' 언제 어디에 도착했는지, 무엇을 탔는지는 알림 기록으로 7일 동안 남습니다.' : '') + (on && sends()?.includes('stay') ? ' 머문 시간을 켜 두어 그 자리에 언제 왔는지도 함께 둡니다.' : '') }));
    const bells = [], sub = t => h('h4', { textContent: t }); // 알림 칸 하나 안에서 작은 제목으로 나눕니다
    const home = houseOf();
    if (on) bells.push(sub('구역'), home && (home.outOn || home.backOn) ? keyed('house', row('home', '우리집 출퇴근', myPlans().length ? '내 스케줄이 있어 쓰지 않습니다' : noHouse() ? '꺼 둠' : houseNote(home), icb(btn('', houseMine), 'pen', '우리집 출퇴근', true))) : null, ...myPlans().map(p => keyed('p' + p.id, row(p.leave ? 'out' : 'home', `${p.name} ${p.leave ? '퇴근' : '도착'}`, planNote(p), icb(btn('', () => planSheet(p)), 'pen', `${p.name} ${p.leave ? '퇴근' : '도착'} 편집`, true)))),
      myPlans().length < MANY ? keyed('p+', row('plus', '스케줄 추가', '집에 다 왔거나 퇴근하면 가족에게 알립니다', icb(btn('', () => planSheet()), 'plus', '스케줄 추가', true))) : null);
    if (on && APP?.rides) bells.push(sub('경로'), ...rides.map(p => keyed('r' + p.id, row('bus', p.name, planNote(p), icb(btn('', () => rideSheet(null, p)), 'pen', p.name + ' 편집', true)))),
      keyed('r+', row('plus', '탑승 알림 추가', '경로를 열고 "탑승 알림"을 누르세요', icb(btn('', () => window.tab?.('route')), 'route', '경로 고르기', true))));
    if (window.APP_CONFIG.alertApi) bells.push(sub('보내기'), row('say', '가족 모두에게 보내기', '초절전 중인 가족에게도 울립니다', icb(btn('', saySheet), 'say', '보낼 말 적기', true)), sub('로그'), row('db', '알림 서버 로그', '최근 7일 알림 기록을 봅니다', icb(btn('', logSheet), 'db', '로그 보기', true)));
    if (bells.length) out.push(sec('알림'), card(...bells));
  }
  if (msg && ready && !fam) out.push(note());
  const how = row('info', 'WhereUat 작동 방식', '위치가 가족에게 닿기까지 그림으로 봅니다', icb(btn('', howSheet), 'info', '작동 방식 보기', true)), app = cfg && ready ? about() : [];
  const see = fam ? row('tag', '지도 이름표', `진하기 ${tag}%`, icb(btn('', tagSheet), 'pen', '이름표 비침 정하기', true)) : null;
  if (app[1]) { app[1].append(...[see, how].filter(Boolean)); out.push(...app); } else out.push(sec('앱'), card(see, how));
  if (fam) out.push(sec('탈퇴'), card(line('people', '가족 그룹', '나가면 서로의 위치를 볼 수 없습니다', ask('그룹 나가기', () => leave(user.uid), 'out', true)), account()[1].firstChild));
  const key = out.map(e => e?.outerHTML ?? e).join('').replace(/(<li class="(?:off)?) ?open"/g, '$1"').replace(/aria-expanded="\w+" (?=aria-controls="fm-)/g, '') + JSON.stringify([fam, locs, rides]); // 버튼이 쓰는 값까지 같으면 그대로 둡니다. 누르는 중인 버튼과 "정말?" 물음이 지워지지 않습니다. 어느 줄이 펼쳐졌는지는 누를 때 이미 바꿨으므로 빼고 봅니다
  if (key !== shown || out.some(e => e?.contains?.(nameBox) || e?.contains?.(prompt_))) { shown = key; swapIn(out); }
  if (!msg || msg === okMsg) shook = ''; else if (msg !== shook) { shook = msg; MO.shake([...$f.querySelectorAll('.fwarn')].find(e => e.textContent === msg)); }
  familySync();
}
function swapIn(out) { // 새로 그리되, 켜고 끈 스위치는 옛 모습에서 이어 움직이고 지운 줄은 접히며 사라집니다
  const sw = $f.querySelector('.sw')?.getAttribute('aria-checked'), kids = new Set(out.flatMap(e => [...(e.querySelectorAll?.('[data-k]') || [])].map(x => x.dataset.k)));
  const gone = [...$f.querySelectorAll('[data-k]')].filter(e => !kids.has(e.dataset.k)).map(e => ({ e, a: e.previousElementSibling?.dataset.k, b: e.nextElementSibling?.dataset.k })); $f.replaceChildren(...out);
  const s = $f.querySelector('.sw'), now = s?.getAttribute('aria-checked'); if (sw && s && sw !== now) { s.setAttribute('aria-checked', sw); void getComputedStyle(s.lastChild, '::before').clipPath; void getComputedStyle(s.lastChild, '::after').transform; s.setAttribute('aria-checked', now); }
  const at = k => k && [...$f.querySelectorAll('[data-k]')].find(x => x.dataset.k === k);
  if (gone.length < 3 && !MO.calm.matches) for (const { e, a, b } of gone) { const p = at(a), n = at(b); if (p) p.after(e); else if (n) n.before(e); else continue; delete e.dataset.k; MO.fold(e, () => e.remove(), pop.open ? 0 : 180); }
}
let late = false, shown = ''; window.familyShow = () => { if (swap && document.getElementById('app').dataset.tab === 'fam') swapOn(null); if (late) draw(); }; // 고르다 말고 설정으로 오면 그만둔 것입니다
PHONE.addEventListener?.('change', window.familyShow); document.addEventListener('visibilitychange', window.familyShow);
draw();
if (cfg) try {
  const [app, a, d] = await Promise.all(['app', 'auth', 'database'].map(x => import(`${CDN}firebase-${x}.js`)));
  A = a; D = d; const inst = app.initializeApp(cfg); auth = A.getAuth(inst); db = D.getDatabase(inst); auth.languageCode = 'ko';
  D.onValue(D.ref(db, '.info/serverTimeOffset'), s => { skew = s.val() || 0; push(); draw(); });
  let stopMe = null;
  A.onAuthStateChanged(auth, u => { // 내 그룹은 계속 지켜봅니다. 다른 기기에서 들어가거나 나가면 이 화면도 따라갑니다
    stopMe?.(); stopMe = null; user = u; msg = ''; sharing = null; known = false; openFam(null);
    if (!u) { ready = true; return draw(); }
    const was = kept('famUid'); if (was !== u.uid) { if (was) { for (const k of ['famPlans', 'famHome', 'famRides', 'famHouse', 'famStates', 'famAsked']) keep(k, null); rides = []; helped = false; prompt_.value = ''; naming = false; } keep('famUid', u.uid); } // 앞 사람의 스케줄과 이름을 이어받지 않습니다
    stopMe = D.onValue(D.ref(db, 'users/' + u.uid), s => { const f = s.val(); if (!known || f !== fid) openFam(f); known = ready = true; draw(); },
      e => { console.error(e); msg = '가족 정보를 읽지 못했습니다.'; ready = true; draw(); });
  });
  // 앱에서는 위치 전송과 알림을 앱이 맡으므로, 화면이 20초 넘게 보이지 않으면 서버 연결을 끊어 둡니다 (배터리).
  // 로그인 창처럼 잠깐 가려질 때는 그대로 두고, 다시 보이면 곧바로 잇습니다. 브라우저에서는 이 화면이 위치를 보내므로 끊지 않습니다
  let nap = 0, asleep = false;
  wake = () => { clearTimeout(nap); nap = 0; if (asleep) { asleep = false; D.goOnline(db); } };
  if (APP) document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { wake(); watchTokens(); draw(); }
    else nap ||= setTimeout(() => { nap = 0; if (document.hidden) { asleep = true; D.goOffline(db); } }, 20000);
  });
  setInterval(() => { if (APP && document.hidden) return; watchTokens(); if (here() && gps && !document.hidden && Date.now() - gps.at > 50000) navigator.geolocation.getCurrentPosition(p => onFix(p.coords), () => {}, { maximumAge: 0, timeout: 20000 }); // 멈춰 있으면 새 위치가 오지 않으므로 다시 묻습니다
    if (!$f.contains(document.activeElement)) draw(); }, 30000);
  const beat = () => { setTimeout(beat, 60000 - srv() % 60000 + 1000); // 서버 시각의 매분: 이 화면이 보내는 중이면 위치를 새로 잡아 보냅니다
    if (here() && gps) navigator.geolocation.getCurrentPosition(p => onFix(p.coords), push, { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }); };
  setTimeout(beat, 60000 - srv() % 60000 + 1000);
  const $beat = document.getElementById('beat'), count = () => { // 지도 왼쪽 위: 모두 함께 갱신되는 다음 5분 경계까지 남은 분:초 (내 초절전 시간에는 30분 경계까지)
    if (document.hidden) return; $beat.hidden = !fam; const T = APP?.quiet && quiet.on && inHours(quiet.hours) ? 1800000 : 300000, s = Math.ceil((T - srv() % T) / 1000); const t = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (showing('map')) MO.roll($beat, t); else $beat.textContent = t; };
  count(); setInterval(count, 1000);
  addEventListener('hashchange', draw);
} catch (e) { console.error(e); msg = '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'; draw(); }
