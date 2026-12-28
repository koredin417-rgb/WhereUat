// WhereUat 가족 알림 서버 (Cloudflare Workers, 1분마다 실행)
// 휴대폰마다 1분에 한 번씩 가족 위치를 확인하던 일을 대신하고, 알릴 일이 있을 때만 그 휴대폰에 푸시를 보냅니다.
// 위치는 Firebase에 있는 마지막 것만 읽고, 지난 위치를 남기지 않습니다. 앱에서 볼 기록에는 언제 어떤 종류를 보냈는지(내 탑승, 스케줄, 구역은 가족 몇 명이 받았는지)만 하루 동안 두고, 누구인지와 어디인지는 적지 않습니다. 규칙은 앱의 AlertRules.java와 같아야 합니다.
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
    m[1] = n; if (now - ms <= LATE) say(z.leave ? 5 : 4, z.id, z.name + (z.leave ? '에서 퇴근합니다' : '에 거의 다 왔어요'));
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

const mineToo = e => '456'.includes(e.key[0]) && !e.update; // 내 기록에도 남길 것: 도착·퇴근 스케줄과 탑승. 도착 예상만 고친 것은 뺍니다

// 받는 휴대폰 하나(u는 그 사람). watch: { push, cfg, quiet }, mem: { m: 초절전이었는지, p: { 사람: 상태 } }. 그룹을 나간 사람에게는 아무것도 보내지 않습니다
export function look(u, watch, mem, all, now) {
  const w = obj(watch), c = str(w.push) && config(w.cfg); if (!c) return { mem: null, events: [], own: [] };
  const old = obj(mem), q = hours(w.quiet); if (q && inHours(q, now)) return { mem: { ...old, m: true }, events: [], own: [] };
  const p = {}, events = [], own = [];
  for (const who of c.people) {
    const t = obj(all.tokens)[who.token], f = t && obj(obj(all.families)[t.f]).members; if (!f || !Object.hasOwn(f, u) || !Object.hasOwn(f, who.id)) continue;
    const prev = obj(old.p)[who.id], r = reading(obj(all.dev)[who.token]); if (!r) { if (prev) p[who.id] = prev; continue; }
    who.zones = r.zones; // 본인이 바꾼 스케줄을 따라갑니다
    const o = step(prev, r, who, c.places, now, c.off); p[who.id] = o.state; events.push(...o.events);
  }
  // 내가 탄 것과 내 스케줄도 같은 규칙으로 봅니다. 보내지는 않고 내 기록에만 남깁니다: 받을 가족이 없었어도 알아챘다는 것은 알 수 있게
  const tok = Object.keys(obj(all.tokens)).find(k => all.tokens[k]?.u === u && obj(obj(obj(all.families)[all.tokens[k].f]).members)[u]?.token === k), me = !p[u] && tok && reading(obj(all.dev)[tok]);
  if (me) { const o = step(obj(old.p)[u], me, { id: u, name: '', arrive: new Set(), leave: new Set(), home: true, zones: me.zones }, [], now, c.off); p[u] = o.state; own.push(...o.events.filter(mineToo)); }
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
const CODE = 7; // 바꿀 때마다 올립니다. 주소를 열면 어떤 코드가 돌고 있는지 보입니다
const LOGS = 30, DAY = 86400; // 앱에서 보는 기록: 사람마다 30줄, 하루
const send = (env, get, auth, push, e) => get(env.SEND_URL || `https://fcm.googleapis.com/v1/projects/${pass.project}/messages:send`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { token: push, data: { key: e.key, name: e.name, text: e.text, update: e.update ? '1' : '' }, android: { priority: e.update ? 'NORMAL' : 'HIGH', ttl: '1800s' } } }) }).catch(() => null);
const recent = (l, now) => arr(l).filter(x => x && now / 1000 - x.t < DAY).slice(0, LOGS);
export async function run(env, now = Date.now(), get = fetch) {
  const auth = { Authorization: 'Bearer ' + await login(env, get) }, db = env.DB_URL || DB, q = env.DB_QUERY || '';
  const read = async p => { const r = await get(`${db}${p}.json${q}`, { headers: auth }); if (!r.ok) throw Error(`${p} ${r.status}`); return obj(await r.json()); };
  const flat = o => Object.fromEntries(Object.entries(o).flatMap(([u, ds]) => Object.entries(obj(ds)).slice(0, PHONES).map(([d, v]) => [u + '/' + d, v]))); // 한 사람이 휴대폰을 여럿 쓸 수 있습니다: 사람/휴대폰
  const [w1, srv] = await Promise.all(['watch', 'srv'].map(read)), watch = flat(w1), mem = flat(obj(srv.mem)), out = { 'srv/beat': Math.floor(now / 1000) }, fresh = Object.create(null), logs = obj(srv.log), told = Object.create(null); let sent = 0, left = 0;
  const note = (u, k, c) => (fresh[u.split('/')[0]] ||= []).unshift({ t: Math.floor(now / 1000), k, ...(c == null ? {} : { c }) }); // k: 알림 종류(0~6) 또는 on, off, back. c: 보낸 결과
  const tell = (who, k, got, c, again) => { const x = ((told[who] ||= {})[k] ||= { got: new Set(), c: null, again }); x.again &&= again; if (got) x.got.add(got); else if (c != null) x.c = c; }; // 그 사람의 일을 가족 누구에게 보냈는지. 이번 분에만 씁니다
  const own = (who, k, { got, c }, add) => { // 내 기록 한 줄: me는 받은 가족 수, c는 모두 못 받았을 때의 까닭. 나중에 다시 보낸 것은 그 줄에 더합니다
    const l = fresh[who] || [], old = add ? null : arr(logs[who]).find(x => x && x.k === k && x.me != null && now / 1000 - x.t < LATE / 1000), n = got.size + num(old?.me, 0), x = { t: old?.t ?? Math.floor(now / 1000), k, me: n, ...(!n && c != null ? { c } : {}) };
    if (old) logs[who] = arr(logs[who]).map(y => y === old ? x : y); fresh[who] = old ? l : [x, ...l];
  };
  if (Object.keys(watch).length || Object.keys(mem).length) { // 맡긴 휴대폰이 없으면 가족의 위치는 읽지 않습니다
    const [dev, tokens, families] = await Promise.all(['dev', 'tokens', 'families'].map(read)), jobs = [], found = [], load = {}, saw = Object.create(null);
    const back = now / 1000 - num(srv.beat, 0) > GONE; // 한동안 멈췄다가 돌아왔으면 그 사이 일은 휴대폰이 직접 알렸으므로 기준만 다시 잡습니다
    for (const u of new Set([...Object.keys(watch), ...Object.keys(mem)])) {
      const who = u.split('/')[0]; let r; try { r = look(who, watch[u], back ? { ...obj(mem[u]), m: true } : mem[u], { dev, tokens, families }, now); } catch (e) { console.error('한 휴대폰을 건너뜁니다:', e.message); continue; } // 한 곳의 자료가 잘못돼도 나머지는 그대로 합니다
      if (r.mem) { r.mem.on = 1; if (!r.mem.m) r.events.unshift(...arr(obj(mem[u]).again).filter(e => now - e.at < LATE)); delete r.mem.again; } // on: 볼 사람이 없어도 맡긴 휴대폰임을 기억합니다. again: 지난번에 못 보낸 것
      found.push({ u, who, r }); load[who] = (load[who] || 0) + r.events.length;
    }
    for (const { u, r } of found.sort((a, b) => load[a.who] - load[b.who])) { // 보낼 것이 적은 사람부터: 한 사람이 많아도 다른 가족이 밀리지 않습니다
      if (jobs.length + r.events.length > SENDS) { left++; continue; } // 다음 분에 이어서 합니다. 기억을 그대로 두므로 빠지지 않습니다
      if (JSON.stringify(r.mem) !== JSON.stringify(mem[u] ?? null)) out['srv/mem/' + u] = r.mem;
      if (r.mem && !mem[u]) note(u, 'on'); else if (!r.mem && mem[u]) note(u, 'off'); else if (back && r.mem) note(u, 'back');
      for (const e of r.events) jobs.push({ u, e, m: r.mem });
      for (const e of r.own) (saw[u.split('/')[0]] ||= new Set()).add(e.key[0]);
    }
    await Promise.all(jobs.map(async ({ u, e, m }) => {
      const r = await send(env, get, auth, watch[u].push, e); note(u, e.key[0], r?.status || 0); if (mineToo(e) || '01'.includes(e.key[0])) tell(e.key.split(':')[1], e.key[0], r?.ok && u.split('/')[0], r?.status || 0, !!e.at);
      if (r?.ok) sent++; else if (r?.status === 404) out['watch/' + u] = out['srv/mem/' + u] = null; // 앱을 지웠거나 주소가 바뀐 휴대폰. 앱이 살아 있으면 15분 안에 다시 적습니다
      else if (![400, 403].includes(r?.status) && out['srv/mem/' + u] !== null) { (m.again ||= []).push({ at: now, ...e }); out['srv/mem/' + u] = m; } // 못 보낸 것만 30분까지 다음 분에 다시. 주소가 틀린 것은 다시 보내지 않습니다
    }));
    for (const w of new Set([...Object.keys(saw), ...Object.keys(told)])) for (const k of new Set([...(saw[w] || []), ...Object.keys(told[w] || {})])) own(w, k, told[w]?.[k] || { got: new Set(), c: null }, saw[w]?.has(k) || '01'.includes(k) && !told[w][k].again); // 구역(0, 1)은 어디를 볼지 가족이 정하므로 보낸 것으로만 압니다
  }
  for (const u of new Set([...Object.keys(logs), ...Object.keys(fresh)])) { const l = recent([...(fresh[u] || []), ...arr(logs[u])], now); if (fresh[u] || l.length !== arr(logs[u]).length) out['srv/log/' + u] = l.length ? l : null; }
  const w = await get(`${db}.json${q ? q + '&' : '?'}print=silent`, { method: 'PATCH', headers: auth, body: JSON.stringify(out) }); if (!w.ok) throw Error('write ' + w.status);
  return { sent, left };
}
export const forget = () => { pass = null; }; // 시험용

/** 앱이 묻는 것: GET은 내 기록, POST는 내 휴대폰으로, POST ?all은 가족 모두의 휴대폰으로, 적은 말이 있으면 그 말을. 누구인지는 그 로그인으로 Firebase에서 내 것을 읽을 수 있는지로 확인합니다. */
async function mine(request, env, tok) {
  const json = (o, status = 200) => Response.json(o, { status, headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } }), db = env.DB_URL || DB, q = env.DB_QUERY ? env.DB_QUERY + '&' : '?', now = Date.now();
  let u = ''; try { u = JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).user_id; } catch (e) { /* 아래에서 거절 */ }
  if (!/^[\w-]{1,128}$/.test(str(u)) || !(await fetch(`${db}users/${u}.json${q}auth=${encodeURIComponent(tok)}`)).ok) return json({ error: 'login' }, 401);
  try {
    const auth = { Authorization: 'Bearer ' + await login(env, fetch) }, read = async p => { const r = await fetch(`${db}${p}.json${env.DB_QUERY || ''}`, { headers: auth }); if (!r.ok) throw Error('db ' + r.status); return r.json(); };
    const [beat, log, watch] = await Promise.all(['srv/beat', 'srv/log/' + u, 'watch/' + u].map(read)), to = Object.values(obj(watch)).filter(x => str(x?.push)).slice(0, 5), out = { say: 1, beat, phones: to.length, log: recent(log, now) }; // say: 적은 말을 보낼 수 있는 서버
    if (request.method !== 'POST') return json(out);
    if (out.log.some(x => ['test', 'fam', 'say'].includes(x.k) && now / 1000 - x.t < 30)) return json({ ...out, sent: 0, wait: true });
    if (new URL(request.url).searchParams.has('all')) { // 명단에 내가 있는 가족에게만 보냅니다. 직접 누른 것이라 초절전 시간에도 갑니다
      const f = str(await read('users/' + u)), mem = /^[\w-]{1,64}$/.test(f) ? obj(await read(`families/${f}/members`)) : {}; if (!mem[u]) return json({ ...out, sent: 0, fam: [] });
      const t = Math.floor(now / 1000), who = Object.keys(mem).filter(x => /^[\w-]{1,128}$/.test(x)).slice(0, 10), from = name(mem[u].name, '가족');
      let word = ''; try { word = [...str(obj(JSON.parse(await request.text())).text).replace(/[\0-\x1f\x7f\u2028\u2029]+/g, ' ').replace(/ +/g, ' ').trim()].slice(0, 100).join(''); } catch (e) { /* 적은 말 없음 */ }
      const e = word ? { key: `9:say:${now}`, name: from, text: word } : { key: '9:test:', name: 'WhereUat', text: `${from}님이 보낸 시험 알림입니다` }; out.said = !!word;
      out.fam = await Promise.all(who.map(async m => { const ph = Object.values(obj(m === u ? watch : await read('watch/' + m))).filter(x => str(x?.push)).slice(0, 2), rs = await Promise.all(ph.map(x => send(env, fetch, auth, x.push, e))); return { u: m, phones: ph.length, sent: rs.filter(r => r?.ok).length, c: rs.find(r => !r?.ok)?.status || 0 }; }));
      out.sent = out.fam.reduce((n, x) => n + x.sent, 0); const put = {};
      for (const x of out.fam) if (x.u === u || x.phones) put['srv/log/' + x.u] = [{ t, k: x.u === u ? word ? 'say' : 'fam' : word ? 'msg' : 'test', // 적은 말은 기록에 남기지 않습니다
        c: x.u === u ? out.sent ? 200 : 0 : x.sent ? 200 : x.c }, ...(x.u === u ? out.log : recent(await read('srv/log/' + x.u), now))].slice(0, LOGS);
      out.log = put['srv/log/' + u]; await fetch(`${db}.json${q}print=silent`, { method: 'PATCH', headers: auth, body: JSON.stringify(put) }); return json(out);
    }
    const res = await Promise.all(to.map(x => send(env, fetch, auth, x.push, { key: '9:test:', name: 'WhereUat', text: '시험 알림입니다. 서버에서 잘 왔어요' })));
    out.sent = res.filter(r => r?.ok).length; if (res.length) { out.log = [...res.map(r => ({ t: Math.floor(now / 1000), k: 'test', c: r?.status || 0 })), ...out.log].slice(0, LOGS); await fetch(`${db}srv/log/${u}.json${q}print=silent`, { method: 'PUT', headers: auth, body: JSON.stringify(out.log) }); }
    return json(out);
  } catch (e) { return json({ error: e.message }, 502); }
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(run(env).catch(e => console.error('가족 알림 실패:', e.message))); }, // 오류 글에 위치나 열쇠를 적지 않습니다
  async fetch(request, env) {
    if (request?.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Max-Age': '86400' } });
    const tok = /^Bearer (\S+)$/.exec(request?.headers.get('Authorization') || '')?.[1]; if (tok) return mine(request, env, tok);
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
