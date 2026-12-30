// WhereUat 가족 알림 서버 (Cloudflare Workers, 1분마다 실행)
// 휴대폰마다 1분에 한 번씩 가족 위치를 확인하던 일을 대신하고, 알릴 일이 있을 때만 그 휴대폰에 푸시를 보냅니다.
// 위치는 Firebase에 있는 마지막 것만 읽습니다. 앱에서 볼 기록에는 누가 언제 어디에 도착했는지, 무엇을 탔는지를 7일 동안 두고, 본인과 그 알림을 받은 가족에게만 보여 줍니다. 좌표와 직접 쓴 말은 적지 않습니다. 규칙은 앱의 AlertRules.java와 같아야 합니다.
// 머문 시간을 켠 사람(dev/<열쇠>/stayon)은 머물기 시작한 자리와 시각을 그 사람의 위치 옆(stay)에 두고, 끄면 지웁니다.
//   FIREBASE_KEY  Firebase 서비스 계정 열쇠(JSON 글 그대로). 비밀 변수에만 넣습니다 (필수)
const DB = 'https://whereuat-37e0d-default-rtdb.asia-southeast1.firebasedatabase.app/';
const MIN = 60000, LEAD = 10 * MIN, LATE = 30 * MIN, STALE = 180 * MIN, LOW = 20, CHARGED = 25, FAR = 1.3, BAD = 500, ARRIVE_ACC = 200, LEAVE_ACC = 300, MANY = 20, GONE = 900, SENDS = 35, PHONES = 10; // 무료 한도: 한 번에 요청 50개
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}, arr = v => Array.isArray(v) ? v : Object.values(obj(v)), str = v => typeof v === 'string' ? v : '';
const goodId = s => /^[\w-]{1,64}$/.test(str(s)), num = (v, or) => v == null || typeof v === 'object' || v === '' || !Number.isFinite(+v) ? or : +v, at = (o) => Math.abs(num(o.lat, NaN)) <= 90 && Math.abs(num(o.lon, NaN)) <= 180;
const name = (v, or) => [...str(v).trim()].slice(0, 40).join('') || or, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- 시간대. 모두 한국 시각으로 봅니다
const kst = ms => new Date(ms + 540 * MIN), minute = d => d.getUTCHours() * 60 + d.getUTCMinutes(), ymd = d => d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
export function hours(s) { const m = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.exec(str(s)); if (!m) return null; const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4]; return a === b ? null : [a, b]; }
export function inHours([a, b], ms) { const m = minute(kst(ms)); return a < b ? m >= a && m < b : m >= a || m < b; }
function day(w, ms, off) { // 알릴 수 있는 때면 그날(20270301 같은 수), 아니면 0. 자정을 넘긴 새벽은 전날 밤으로 칩니다
  if (!inHours(w.h, ms)) return 0; const [a, b] = w.h, d = kst(a > b && minute(kst(ms)) < b ? ms - 1440 * MIN : ms), n = ymd(d);
  return w.wk && [0, 6].includes(d.getUTCDay()) || w.hol && off.has(n) ? 0 : n;
}
const soon = (w, ms, off) => day(w, ms, off) || day(w, ms + LEAD, off);

// ---------- 설정과 위치에서 쓸 수 있는 것만 남깁니다
function plans(o) {
  const out = [], seen = new Set(), src = o.plans ? arr(o.plans) : o.home && typeof o.home === 'object' ? [o.home] : [];
  for (const p of src.map(obj)) { const id = str(p.id) || 'home', h = hours(p.hours); if (out.length >= MANY || p.on !== true || !h || !at(p) || !goodId(id) || seen.has(id)) continue; seen.add(id); out.push({ id, name: name(p.name, '집'), leave: p.leave === true, lat: +p.lat, lon: +p.lon, r: clamp(num(p.r, 1000), 200, 5000), h, wk: p.wk === true, hol: p.hol === true }); }
  return out;
}
// 우리집: 그룹장이 정한 집과 출퇴근 시간(families/<그룹>/house). 자기 스케줄이 하나도 없고 스스로 끄지 않은 가족에게 씁니다
const house = v => { const o = obj(v), z = (id, on, hrs, leave) => ({ id, on: on === true, name: '집', leave, hours: hrs, lat: o.lat, lon: o.lon, r: o.r, wk: o.wk, hol: o.hol }); return plans({ plans: [z('house-out', o.outOn, o.out, true), z('house-in', o.backOn, o.back, false)] }).map(p => ({ ...p, go: true })); };
const zonesOf = (dev, fam) => { const o = obj(dev); return arr(o.plans).length || o.home || o.house === false ? plans(o) : house(obj(fam).house); };
/** 저장할 우리집. 쓸 수 없는 값이면 undefined */
const tidy = v => { const o = obj(v); return at(o) && hours(o.out) && hours(o.back) ? { lat: +(+o.lat).toFixed(6), lon: +(+o.lon).toFixed(6), r: Math.round(clamp(num(o.r, 500), 200, 5000)), out: o.out, back: o.back, outOn: o.outOn === true, backOn: o.backOn === true, wk: o.wk === true, hol: o.hol === true } : undefined; };
export function config(json) {
  let o; try { o = obj(JSON.parse(json)); } catch (e) { return null; }
  const places = [], people = [], ids = new Set(), seen = new Set();
  for (const p of arr(o.places).map(obj)) if (places.length < MANY && goodId(p.id) && at(p) && !ids.has(p.id)) { ids.add(p.id); places.push({ id: p.id, name: name(p.name, '장소'), lat: +p.lat, lon: +p.lon, r: clamp(num(p.r, 150), 50, 2000) }); }
  const pick = l => new Set(arr(l).filter(x => ids.has(x)));
  for (const p of arr(o.people).map(obj)) {
    if (people.length >= MANY || !goodId(p.id) || !/^[0-9a-f]{40}$/.test(str(p.token)) || seen.has(p.id)) continue;
    const w = { id: p.id, name: name(p.name, '가족'), token: p.token, arrive: pick(p.arrive), leave: pick(p.leave), batt: p.batt === true, stale: p.stale === true, home: p.home === true, zones: plans(p) };
    if (w.arrive.size || w.leave.size || w.batt || w.stale || w.home) { seen.add(p.id); people.push(w); }
  }
  return people.length ? { people, places, off: new Set(arr(o.hol).filter(d => /^\d{4}-\d\d-\d\d$/.test(d)).map(d => +d.replace(/-/g, ''))) } : null;
}
export function reading(v) {
  const o = obj(v), tst = Math.trunc(num(o.tst, 0)), b = num(o.batt, -1), r = obj(o.ride); if (!at(o) || tst <= 0) return null;
  return { lat: +o.lat, lon: +o.lon, acc: Math.max(0, num(o.acc, 0)), tst, batt: b >= 0 && b <= 100 ? Math.round(b) : -1, ride: r.at > 0 && r.eta > 0 && str(r.n) ? { at: Math.trunc(r.at), eta: Math.trunc(r.eta), name: name(r.n, '차'), sure: r.ok === true } : null, zones: plans(o) };
}
export function meters(a, b) { const R = Math.PI / 180, p = a.lat * R, q = b.lat * R, h = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin((b.lon - a.lon) * R / 2) ** 2; return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h))); }

// ---------- 한 사람의 새 위치를 보고 알릴 것을 고릅니다. 처음 본 위치는 기준으로만 삼습니다 (AlertRules.step)
export function step(prev, r, who, places, now, off) {
  const first = !prev, old = obj(prev), s = { t: old.t || 0, low: !!old.low, stale: !!old.stale, ride: old.ride || 0, eta: old.eta || 0, in: {}, plans: {} }, events = [];
  const say = (kind, place, text, update) => events.push({ key: `${kind}:${who.id}:${place}`, name: who.name, text, ...(update ? { update } : {}) });
  const usable = r.acc <= BAD, newer = r.tst > s.t, ms = r.tst * 1000;
  for (const p of places) {
    const was = first ? undefined : obj(old.in)[p.id]; let is = was;
    if (usable && (newer || was === undefined)) {
      const d = meters(r, p);
      if (d <= p.r && r.acc <= ARRIVE_ACC) { is = true; if (was === false && who.arrive.has(p.id)) say(0, p.id, p.name + '에 도착했어요'); }
      else if (d > p.r * FAR + Math.min(r.acc, LEAVE_ACC)) { is = false; if (was === true && who.leave.has(p.id)) say(1, p.id, p.name + '에서 출발했어요'); }
    }
    if (is !== undefined) s.in[p.id] = is;
  }
  for (const z of who.zones) {
    const m = s.plans[z.id] = first ? [0, 0] : [...(obj(old.plans)[z.id] || [0, 0])]; if (!usable || !who.home) continue; // m: 반대쪽에서 마지막으로 본 날, 이미 알린 날
    const d = meters(r, z), inside = d <= z.r && r.acc <= ARRIVE_ACC, away = d > z.r + Math.min(r.acc, LEAVE_ACC);
    if (z.leave ? inside : away) { const n = soon(z, ms, off); if (n) m[0] = n; continue; }
    const n = day(z, ms, off); if (!(z.leave ? away : inside) || !n || m[0] !== n || m[1] === n) continue;
    m[1] = n; if (now - ms <= LATE) say(z.leave ? 5 : 4, z.id, z.go ? z.leave ? '집에서 출근합니다' : '퇴근해서 집에 거의 다 왔어요' : z.name + (z.leave ? '에서 퇴근합니다' : '에 거의 다 왔어요'));
  }
  if (usable && newer) s.t = r.tst;
  const x = r.ride;
  if (x && (x.at > s.ride || x.at === s.ride && x.eta !== s.eta)) {
    const update = x.at === s.ride; s.ride = x.at; s.eta = x.eta;
    if (!first && who.home && (update ? now < x.eta * 1000 + LATE : now - x.at * 1000 <= LATE)) { const m = minute(kst(Math.round(x.eta / 300) * 300000)); say(6, '', `${x.name}${x.sure ? ' 탔어요 · ' : ' 탄 것 같아요 · '}${String(m / 60 | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}쯤 도착 예상`, update); }
  }
  if (r.batt >= 0) { if (r.batt < LOW) { if (!first && !s.low && who.batt) say(2, '', `배터리가 ${r.batt}%예요`); s.low = true; } else if (r.batt >= CHARGED) s.low = false; }
  if (now - ms > STALE) { if (!first && !s.stale && who.stale) say(3, '', '3시간 넘게 위치가 오지 않아요'); s.stale = true; } else s.stale = false;
  return { state: s, events };
}

// ---------- 머문 시간 { lat, lon, t }: 언제부터 이 자리에 있는지. p는 바로 앞의 자리 [lat, lon, t]로, 위치가 튀었다가 3분 안에 돌아오면 되돌립니다
const spot = (lat, lon, t, now) => at({ lat, lon }) && Number.isSafeInteger(t) && t > 0 && t <= now / 1000 + 300 ? { lat: +lat, lon: +lon, t } : null;
/** 새로 적을 것. 지울 것이면 null, 그대로 두면 undefined */
export function stay(o, now) {
  if (o.stayon !== true) return o.stay == null ? undefined : null;
  const r = spot(o.lat, o.lon, o.tst, now), acc = num(o.acc, 0); if (!r || acc > BAD) return undefined;
  const l = obj(o.stay), s = spot(l.lat, l.lon, l.t, now), [a, b, c] = arr(l.p), p = s && spot(a, b, c, now), near = x => x && meters(r, x) <= 200 + clamp(acc, 0, 200);
  if (near(p) && r.t - s.t <= 180) return p; if (near(s)) return l.p == null || r.t - s.t <= 180 ? undefined : s; // 3분이 지나면 앞 자리는 남기지 않습니다
  return { lat: +r.lat.toFixed(5), lon: +r.lon.toFixed(5), t: r.t, ...(s ? { p: [s.lat, s.lon, s.t] } : {}) };
}

const mineToo = e => '456'.includes(e.key[0]) && !e.update; // 본인 쪽에서도 알 수 있는 것: 도착·퇴근 스케줄과 탑승. 도착 예상만 고친 것은 뺍니다
const stamp = (l, r) => l.map(e => { const on = e.key[0] === '6' ? r.ride?.at : r.tst; return Number.isSafeInteger(on) ? { ...e, on } : e; }); // on: 그 일의 시각. 누구의 휴대폰에서 보아도 같아서 기록이 한 줄로 모입니다

// 받는 휴대폰 하나(u는 그 사람). watch: { push, cfg, quiet }, mem: { m: 초절전이었는지, p: { 사람: 상태 } }. 그룹을 나간 사람에게는 아무것도 보내지 않습니다
export function look(u, watch, mem, all, now) {
  const w = obj(watch), c = str(w.push) && config(w.cfg); if (!c) return { mem: null, events: [], own: [] };
  const old = obj(mem), q = hours(w.quiet); if (q && inHours(q, now)) return { mem: { ...old, m: true }, events: [], own: [] };
  const p = {}, events = [], own = [];
  for (const who of c.people) {
    const t = obj(all.tokens)[who.token], fam = t && obj(obj(all.families)[t.f]), f = fam && fam.members; if (!f || !Object.hasOwn(f, u) || !Object.hasOwn(f, who.id)) continue;
    const prev = obj(old.p)[who.id], r = reading(obj(all.dev)[who.token]); if (!r) { if (prev) p[who.id] = prev; continue; }
    who.zones = zonesOf(all.dev[who.token], fam); // 본인이 바꾼 스케줄을 따라갑니다
    const o = step(prev, r, who, c.places, now, c.off); p[who.id] = o.state; events.push(...stamp(o.events, r));
  }
  // 내가 탄 것과 내 스케줄도 같은 규칙으로 봅니다. 보내지는 않고 내 기록에만 남깁니다: 받을 가족이 없었어도 알아챘다는 것은 알 수 있게
  const tok = Object.keys(obj(all.tokens)).find(k => all.tokens[k]?.u === u && obj(obj(obj(all.families)[all.tokens[k].f]).members)[u]?.token === k), me = !p[u] && tok && reading(obj(all.dev)[tok]);
  if (me) { const o = step(obj(old.p)[u], me, { id: u, name: '', arrive: new Set(), leave: new Set(), home: true, zones: zonesOf(all.dev[tok], obj(all.families)[all.tokens[tok].f]) }, [], now, c.off); p[u] = o.state; own.push(...stamp(o.events.filter(mineToo), me)); }
  return { mem: { p }, own: old.m ? [] : own, events: old.m ? [] : events }; // 초절전 뒤 첫 확인은 기준만 잡습니다
}

// ---------- Firebase
const b64 = v => btoa(typeof v === 'string' ? v : String.fromCharCode(...new Uint8Array(v))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let pass = null; // { v, until }
/** 서비스 계정 열쇠에서 쓸 것만 꺼냅니다. 휴대폰에서 복사하면 따옴표나 줄바꿈이 바뀌기 쉬워서 글 모양은 따지지 않습니다. */
export function account(v) {
  const t = typeof v === 'string' ? v : JSON.stringify(v ?? ''), mail = /[\w.-]+@([\w-]+)\.iam\.gserviceaccount\.com/.exec(t), key = /BEGIN PRIVATE KEY([\s\S]*?)END PRIVATE KEY/.exec(t);
  return { mail: mail?.[0], project: mail?.[1], key: key?.[1].replace(/\\+[nr]/g, '').replace(/[^A-Za-z0-9+/=]/g, ''), size: t.length };
}
async function login(env, get) {
  if (pass && pass.until > Date.now()) return pass.v;
  const k = account(env.FIREBASE_KEY), n = Math.floor(Date.now() / 1000), url = env.TOKEN_URL || 'https://oauth2.googleapis.com/token';
  const body = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64(JSON.stringify({ iss: k.mail, scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: n, exp: n + 3600 }));
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(k.key), c => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const r = await get(url, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: body + '.' + b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body))) }) });
  if (!r.ok) throw Error('login ' + r.status); const j = await r.json(); pass = { v: j.access_token, until: Date.now() + (j.expires_in - 300) * 1000, project: k.project }; return pass.v;
}
const CODE = 10; // 바꿀 때마다 올립니다. 주소를 열면 어떤 코드가 돌고 있는지 보입니다
const KEEP = 7, LOGS = 400, dayOf = ms => ymd(kst(ms)), days = now => Array.from({ length: KEEP }, (_, i) => dayOf(now - i * 1440 * MIN)); // 앱에서 보는 기록: 7일
const tag = s => { let n = 5381; for (const c of s) n = (n * 33 ^ c.codePointAt(0)) >>> 0; return n.toString(36); };
/** 기록 한 줄을 볼 사람(us)마다 적습니다: logs/날/사람/줄. x: { t, k: 종류, w: 누구의 일, s: 한 일 }, to: 받을 사람마다 보낸 결과(200이면 받음, q 초절전, o 알림 끔, n 이어진 휴대폰 없음) */
const write = (out, day, id, us, x, to) => { for (const u of us) for (const [k, v] of [...Object.entries(x), ...Object.entries(to).map(([m, c]) => ['to/' + m, c])]) out[`logs/${day}/${u}/${id}/${k}`] = v; };
const send = (env, get, auth, push, e) => get(env.SEND_URL || `https://fcm.googleapis.com/v1/projects/${pass.project}/messages:send`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { token: push, data: { key: e.key, name: e.name, text: e.text, update: e.update ? '1' : '', ...(e.sos ? { sos: e.sos, who: e.who } : {}) }, android: { priority: e.update ? 'NORMAL' : 'HIGH', ttl: '1800s' } } }) }).catch(() => null);
const recent = (l, now) => arr(l).filter(x => x && now / 1000 - x.t < 86400); // 코드 7까지의 하루치 기록. 날이 바뀌면 지웁니다
export async function run(env, now = Date.now(), get = fetch) {
  const auth = { Authorization: 'Bearer ' + await login(env, get) }, db = env.DB_URL || DB, q = env.DB_QUERY || '';
  const raw = async (p, x = '') => { const r = await get(`${db}${p}.json${q}${x && (q ? '&' : '?') + x}`, { headers: auth }); if (!r.ok) throw Error(`${p} ${r.status}`); return r.json(); }, read = async p => obj(await raw(p));
  const flat = o => Object.fromEntries(Object.entries(o).flatMap(([u, ds]) => Object.entries(obj(ds)).slice(0, PHONES).map(([d, v]) => [u + '/' + d, v]))); // 한 사람이 휴대폰을 여럿 쓸 수 있습니다: 사람/휴대폰
  const [w1, m1, beat] = await Promise.all([read('watch'), read('srv/mem'), raw('srv/beat')]), watch = flat(w1), mem = flat(m1), out = { 'srv/beat': Math.floor(now / 1000) }, today = dayOf(now); let sent = 0, left = 0;
  const note = (u, k) => { const who = u.split('/')[0]; write(out, today, `${out['srv/beat']}-${k}-${tag(u)}`, [who], { t: out['srv/beat'], k, w: who }, {}); }; // k: on, off, back
  const [dev, tokens, families] = await Promise.all(['dev', 'tokens', 'families'].map(read)); // 맡긴 휴대폰이 없어도 읽습니다: 머문 시간은 보는 사람이 없어도 셉니다
  for (const [k, v] of Object.entries(dev).map(([k, v]) => [k, obj(v)])) if (goodId(k)) {
    if (!Object.hasOwn(tokens, k)) { for (const x of ['stay', 'sos']) if (v[x] != null) out[`dev/${k}/${x}`] = null; continue; } // 읽고 적는 사이에 공유를 꺼서 남은 것
    const s = stay(v, now); if (s !== undefined) out[`dev/${k}/stay`] = s;
  }
  if (Object.keys(watch).length || Object.keys(mem).length) {
    const jobs = [], found = [], load = {}, book = new Map(), asleep = new Set(), late = new Set();
    for (const [f, v] of Object.entries(families)) if (obj(v).house && !Object.keys(obj(obj(v).members)).length) out[`families/${f}/house`] = null; // 아무도 남지 않은 그룹의 집은 지웁니다
    const back = now / 1000 - num(beat, 0) > GONE; // 한동안 멈췄다가 돌아왔으면 그 사이 일은 휴대폰이 직접 알렸으므로 기준만 다시 잡습니다
    for (const u of new Set([...Object.keys(watch), ...Object.keys(mem)])) {
      const who = u.split('/')[0]; let r; try { r = look(who, watch[u], back ? { ...obj(mem[u]), m: true } : mem[u], { dev, tokens, families }, now); } catch (e) { console.error('한 휴대폰을 건너뜁니다:', e.message); continue; } // 한 곳의 자료가 잘못돼도 나머지는 그대로 합니다
      if (r.mem) { r.mem.on = 1; if (!r.mem.m) r.events.unshift(...arr(obj(mem[u]).again).filter(e => now - e.at < LATE)); delete r.mem.again; } // on: 볼 사람이 없어도 맡긴 휴대폰임을 기억합니다. again: 지난번에 못 보낸 것
      if (r.mem?.m || obj(mem[u]).m) asleep.add(u); found.push({ u, who, r }); load[who] = (load[who] || 0) + r.events.length;
    }
    // 같은 일은 누구에게 보냈든 한 줄(book)에 모읍니다. 다시 보내는 것(e.id)은 전에 적은 그 줄에 더합니다
    const line = e => { const [k, w] = e.key.split(':'), s = e.text.replace(/ · \d\d:\d\d쯤 도착 예상$/, ''), id = e.id || `${e.on ?? Math.floor((e.at ?? now) / 1000)}-${k}-${tag(s)}`, at = w + '/' + id; if (!book.has(at)) book.set(at, { w, id, day: e.day || today, old: !!e.id, x: { t: out['srv/beat'], k, w, s }, to: Object.create(null), us: new Set(e.us) }); return book.get(at); };
    const why = (m, w) => { // 탑승과 스케줄은 온 가족에게 가는 것이라, 안 보낸 가족에게는 왜 안 보냈는지
      const l = Object.keys(watch).filter(u => u.split('/')[0] === m && str(obj(watch[u]).push)), up = l.filter(u => !asleep.has(u)); if (!l.length || !up.length) return l.length ? 'q' : 'n';
      return late.has(m) || up.some(u => config(watch[u].cfg)?.people.some(p => p.id === w && p.home)) ? null : 'o'; };
    for (const { u, r } of found.sort((a, b) => load[a.who] - load[b.who])) { // 보낼 것이 적은 사람부터: 한 사람이 많아도 다른 가족이 밀리지 않습니다
      if (jobs.length + r.events.length > SENDS) { left++; late.add(u.split('/')[0]); continue; } // 다음 분에 이어서 합니다. 기억을 그대로 두므로 빠지지 않습니다
      if (JSON.stringify(r.mem) !== JSON.stringify(mem[u] ?? null)) out['srv/mem/' + u] = r.mem;
      if (r.mem && !mem[u]) note(u, 'on'); else if (!r.mem && mem[u]) note(u, 'off'); else if (back && r.mem) note(u, 'back');
      for (const e of r.events) jobs.push({ u, e, m: r.mem });
      for (const e of r.own) line(e);
    }
    const done = await Promise.all(jobs.map(async j => ({ ...j, r: await send(env, get, auth, watch[j.u].push, j.e) }))), again = [];
    for (const { u, e, m, r } of done) {
      const who = u.split('/')[0], x = e.update ? null : line(e); if (x) { x.us.add(who); if (x.to[who] !== 200) x.to[who] = r?.ok ? 200 : r?.status || 0; } // 휴대폰이 둘이면 하나만 받아도 받은 것
      if (r?.ok) sent++; else if (r?.status === 404) out['watch/' + u] = out['srv/mem/' + u] = null; // 앱을 지웠거나 주소가 바뀐 휴대폰. 앱이 살아 있으면 15분 안에 다시 적습니다
      else if (![400, 403].includes(r?.status)) again.push({ u, e, m, x }); // 못 보낸 것만 30분까지 다음 분에 다시. 주소가 틀린 것은 다시 보내지 않습니다
    }
    for (const x of book.values()) {
      if (x.old) { write(out, x.day, x.id, x.us, {}, Object.fromEntries(Object.entries(x.to).filter(([, c]) => c === 200))); continue; } // 이번에도 못 보냈으면 처음 적은 까닭을 둡니다
      if ('456'.includes(x.x.k)) for (const m of Object.keys(Object.values(families).map(f => obj(obj(f).members)).find(l => Object.hasOwn(l, x.w)) || {})) if (m !== x.w && !(m in x.to) && goodId(m)) { const c = why(m, x.w); if (c) x.to[m] = c; }
      x.us.add(x.w); write(out, today, x.id, x.us, x.x, x.to);
    }
    for (const { u, e, m, x } of again) if (out['srv/mem/' + u] !== null) { (m.again ||= []).push({ at: now, ...e, ...(x ? { id: x.id, day: x.day, us: [...x.us] } : {}) }); out['srv/mem/' + u] = m; }
  }
  if (dayOf(num(beat, 0) * 1000) !== today) { // 날이 바뀌면 7일이 지난 기록을 지웁니다
    for (const d of Object.keys(obj(await raw('logs', 'shallow=true').catch(() => null)))) if (+d < days(now).at(-1)) out['logs/' + d] = null;
    out['srv/log'] = null;
  }
  const w = await get(`${db}.json${q ? q + '&' : '?'}print=silent`, { method: 'PATCH', headers: auth, body: JSON.stringify(out) }); if (!w.ok) throw Error('write ' + w.status);
  return { sent, left };
}
export const forget = () => { pass = null; }; // 시험용

/** 앱이 묻는 것: GET은 내 기록, POST는 내 휴대폰으로, POST ?all은 가족 모두의 휴대폰으로, 적은 말이 있으면 그 말을, POST ?sos는 도와줘. 누구인지는 그 로그인으로 Firebase에서 내 것을 읽을 수 있는지로 확인합니다. */
async function mine(request, env, tok) {
  const json = (o, status = 200) => Response.json(o, { status, headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } }), db = env.DB_URL || DB, q = env.DB_QUERY ? env.DB_QUERY + '&' : '?', now = Date.now();
  let u = ''; try { u = JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).user_id; } catch (e) { /* 아래에서 거절 */ }
  if (!/^[\w-]{1,128}$/.test(str(u)) || !(await fetch(`${db}users/${u}.json${q}auth=${encodeURIComponent(tok)}`)).ok) return json({ error: 'login' }, 401);
  try {
    const auth = { Authorization: 'Bearer ' + await login(env, fetch) }, read = async p => { const r = await fetch(`${db}${p}.json${env.DB_QUERY || ''}`, { headers: auth }); if (!r.ok) throw Error('db ' + r.status); return r.json(); };
    if (request.method === 'PUT') { // 우리집을 저장하거나(null이면) 지웁니다. 그룹장만 할 수 있습니다
      const f = str(await read('users/' + u)), g = /^[\w-]{1,64}$/.test(f) ? obj(await read('families/' + f)) : {}; if (g.owner !== u || !Object.hasOwn(obj(g.members), u)) return json({ error: 'owner' }, 403);
      let v; try { v = JSON.parse(await request.text())?.house; } catch (e) { /* 아래에서 거절 */ } const n = v === null ? null : tidy(v); if (n === undefined) return json({ error: 'house' }, 400);
      const r = await fetch(`${db}families/${f}/house.json${env.DB_QUERY || ''}`, { method: 'PUT', headers: auth, body: JSON.stringify(n) }); if (!r.ok) throw Error('db ' + r.status); return json({ house: n });
    }
    if (request.method === 'POST' && new URL(request.url).searchParams.has('sos')) { // 도와줘(on: true)와 이제 괜찮아요(false): 나를 뺀 가족 모두에게. 초절전 시간에도 가고 다른 알림의 30초 제한에 걸리지 않습니다
      let on; try { on = JSON.parse(await request.text())?.on; } catch (e) { /* 아래에서 거절 */ } if (typeof on !== 'boolean') return json({ error: 'sos' }, 400);
      const f = str(await read('users/' + u)), mem = goodId(f) ? obj(await read(`families/${f}/members`)) : {}; if (!Object.hasOwn(mem, u)) return json({ sent: 0, fam: [] });
      const me = obj(mem[u]), k = on ? 'sos' : 'safe', text = on ? '도와주세요! 지금 도움이 필요해요' : '이제 괜찮아요', t = Math.floor(now / 1000), day = dayOf(now), who = Object.keys(mem).filter(m => m !== u && /^[\w-]{1,128}$/.test(m)).slice(0, MANY);
      const [log, reg, ...box] = await Promise.all([`logs/${day}/${u}`, goodId(me.token) && 'tokens/' + me.token, ...who.map(m => 'watch/' + m)].map(p => p && read(p).catch(() => null))); // 하나를 못 읽어도 나머지에게는 보냅니다
      const last = Object.entries(obj(log)).filter(([, x]) => x?.w === u && ['sos', 'safe'].includes(x.k)).map(([id, x]) => ({ ...x, at: parseInt(id) })).sort((a, b) => b.at - a.at)[0];
      if (last?.k === k && now - last.at < 10000 && Object.values(last.to || {}).includes(200)) return json({ sent: 0, wait: true }); // 방금 닿은 것과 같은 것만 다시 보내지 않습니다
      let room = 42 - who.length; const e = { key: `9:sos:${now}`, name: name(me.name, '가족'), text, sos: on ? '1' : '0', who: u }; // room: 요청 50개에서 읽고 적는 것을 뺀 나머지. 사람마다 한 대씩 먼저, 남으면 다시 보내기에
      const jobs = who.flatMap((m, i) => Object.values(obj(box[i])).filter(x => str(x?.push)).map((x, n) => ({ m, n, push: x.push }))).sort((a, b) => a.n - b.n).slice(0, room); room -= jobs.length;
      await Promise.all(jobs.map(async j => { const go = async () => { j.r = await send(env, fetch, auth, j.push, e); }; await go(); if ((!j.r || j.r.status === 429 || j.r.status >= 500) && room-- > 0) await go(); }));
      const fam = who.map(m => { const l = jobs.filter(j => j.m === m); return { u: m, phones: l.length, sent: l.filter(j => j.r?.ok).length, c: l.find(j => !j.r?.ok)?.r?.status || 0 }; }), put = {}, own = !!reg && reg.u === u && reg.f === f;
      write(put, day, `${now}-${k}`, [u, ...fam.filter(x => x.phones).map(x => x.u)], { t, k, w: u, s: text }, Object.fromEntries(fam.map(x => [x.u, x.sent ? 200 : x.phones ? x.c : 'n']))); if (own) put[`dev/${me.token}/sos`] = on ? t : null;
      const w = await fetch(`${db}.json${q}print=silent`, { method: 'PATCH', headers: auth, body: JSON.stringify(put) }).catch(() => null); return json({ on, sent: fam.reduce((n, x) => n + x.sent, 0), fam, mark: own && !!w?.ok }); // mark: 내 위치 옆의 표시(dev/<열쇠>/sos)를 적거나 지웠는지
    }
    const [beat, watch, old, ...logs] = await Promise.all(['srv/beat', 'watch/' + u, 'srv/log/' + u, ...days(now).map(d => `logs/${d}/${u}`)].map(read)), log = [...logs.flatMap(arr), ...recent(old, now)].filter(x => x?.t).sort((a, b) => b.t - a.t).slice(0, LOGS), t = Math.floor(now / 1000), day = dayOf(now), to = Object.values(obj(watch)).filter(x => str(x?.push)).slice(0, 5), out = { say: 1, beat, phones: to.length, days: KEEP, log }; // say: 적은 말을 보낼 수 있는 서버
    if (request.method !== 'POST') return json(out);
    const add = async (us, x, res) => { const put = {}; write(put, day, now + '-' + x.k, us, x, res); await fetch(`${db}.json${q}print=silent`, { method: 'PATCH', headers: auth, body: JSON.stringify(put) }); out.log = [{ ...x, to: res }, ...log]; }; // 적은 말은 기록에 남기지 않습니다
    if (log.some(x => (x.w ?? u) === u && ['test', 'fam', 'say'].includes(x.k) && now / 1000 - x.t < 30)) return json({ ...out, sent: 0, wait: true });
    if (new URL(request.url).searchParams.has('all')) { // 명단에 내가 있는 가족에게만 보냅니다. 직접 누른 것이라 초절전 시간에도 갑니다
      const f = str(await read('users/' + u)), mem = /^[\w-]{1,64}$/.test(f) ? obj(await read(`families/${f}/members`)) : {}; if (!mem[u]) return json({ ...out, sent: 0, fam: [] });
      const who = Object.keys(mem).filter(x => /^[\w-]{1,128}$/.test(x)).slice(0, 10), from = name(mem[u].name, '가족');
      let word = ''; try { word = [...str(obj(JSON.parse(await request.text())).text).replace(/[\0-\x1f\x7f\u2028\u2029]+/g, ' ').replace(/ +/g, ' ').trim()].slice(0, 100).join(''); } catch (e) { /* 적은 말 없음 */ }
      const e = word ? { key: `9:say:${now}`, name: from, text: word } : { key: '9:test:', name: 'WhereUat', text: `${from}님이 보낸 시험 알림입니다` }; out.said = !!word;
      out.fam = await Promise.all(who.map(async m => { const ph = Object.values(obj(m === u ? watch : await read('watch/' + m))).filter(x => str(x?.push)).slice(0, 2), rs = await Promise.all(ph.map(x => send(env, fetch, auth, x.push, e))); return { u: m, phones: ph.length, sent: rs.filter(r => r?.ok).length, c: rs.find(r => !r?.ok)?.status || 0 }; }));
      out.sent = out.fam.reduce((n, x) => n + x.sent, 0);
      await add(out.fam.filter(x => x.u === u || x.phones).map(x => x.u), { t, k: word ? 'say' : 'fam', w: u }, Object.fromEntries(out.fam.filter(x => x.u !== u || out.fam.length === 1).map(x => [x.u, x.sent ? 200 : x.phones ? x.c : 'n']))); return json(out);
    }
    const res = await Promise.all(to.map(x => send(env, fetch, auth, x.push, { key: '9:test:', name: 'WhereUat', text: '시험 알림입니다. 서버에서 잘 왔어요' })));
    out.sent = res.filter(r => r?.ok).length; if (res.length) await add([u], { t, k: 'test', w: u }, { [u]: out.sent ? 200 : res[0]?.status || 0 });
    return json(out);
  } catch (e) { return json({ error: e.message }, 502); }
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(run(env).catch(e => console.error('가족 알림 실패:', e.message))); }, // 오류 글에 위치나 열쇠를 적지 않습니다
  async fetch(request, env, ctx) {
    if (request?.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization', 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Max-Age': '86400' } });
    const tok = /^Bearer (\S+)$/.exec(request?.headers.get('Authorization') || '')?.[1]; if (tok) { const r = mine(request, env, tok); ctx?.waitUntil?.(r); return r; } // 누른 휴대폰의 연결이 끊겨도 끝까지 보냅니다
    // 설치 확인용. 주소를 열면 열쇠가 맞는지와 몇 초 전에 돌았는지만 알려 줍니다
    const say = (ok, text) => new Response(`WhereUat 가족 알림 서버\n${ok ? '정상' : '아직 안 됨'}: ${text}\n서버 코드 ${CODE}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    if (!env.FIREBASE_KEY) return say(false, '비밀 변수 FIREBASE_KEY가 없습니다');
    const k = account(env.FIREBASE_KEY), no = [k.mail ? '' : 'client_email', k.key ? '' : 'private_key'].filter(Boolean); if (no.length) return say(false, `FIREBASE_KEY에 ${no.join(', ')} 부분이 없습니다 (넣은 글 ${k.size}자, 보통 2300자쯤)`);
    try {
      const r = await fetch(`${env.DB_URL || DB}srv/beat.json${env.DB_QUERY || ''}`, { headers: { Authorization: 'Bearer ' + await login(env, fetch) } }); if (!r.ok) throw Error('db ' + r.status);
      const ago = Math.round(Date.now() / 1000 - await r.json()); return ago < 180 ? say(true, `${Math.max(0, ago)}초 전에 확인했습니다`) : say(false, '1분마다 실행(Cron Trigger)이 아직 돌지 않았습니다');
    } catch (e) { return say(false, 'Firebase에 들어가지 못했습니다 (' + e.message + ')'); }
  }
};
