'use strict';
/**
 * Maydan server — runs on Google Cloud Run (or locally). No framework: Node 20 built-ins only.
 * Security: scrypt password hashes, OTP (hashed, 5 min, 3 tries, 60 s resend), lockout, HttpOnly+Secure+SameSite=Strict
 * session cookies (idle 30 min / absolute 12 h), server-side role checks, CSRF header + Origin check, rate limits,
 * strict CSP and security headers, body-size limits, audit log, secrets only from environment / Secret Manager.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { makeStore, makeBlobs } = require('./store');
const X = require('./integrations');

const PORT = +process.env.PORT || 8080;
const PROD = process.env.NODE_ENV === 'production';
const IDLE = 30 * 60e3, ABS = 12 * 3600e3, OTP_TTL = 5 * 60e3, LOCK = 15 * 60e3, MAX_FAILS = 5;
const ROLES = ['ops', 'admin', 'pm', 'hr', 'eng', 'sup', 'viewer'];
const PERMS = { ops: ['write', 'audit'], admin: ['users', 'write', 'audit', 'data'], pm: ['write', 'audit'], hr: ['write', 'audit'], eng: ['write'], sup: ['write'], viewer: [] };

// ---------- role tree on the server: which parts of the shared state each role may change ----------
const normDigits = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('05') ? '966' + d.slice(1) : d; };
const nameKey = (n) => String(n || '').replace(/^\s*م\s*[./]?\s*/, '').replace(/\s+/g, ' ').trim();
function isPerson(p, u) { if (!p) return false; if (p.iqama && p.iqama === u.iqama) return true; if (p.phone && u.phone && normDigits(p.phone) === normDigits(u.phone)) return true; return !!(p.name && nameKey(p.name).length > 3 && nameKey(p.name) === nameKey(u.name)); }
function crewAllowed(c, u) {
  if (!c) return false; const s = u.scope || {};
  if ((s.crews || []).includes(c.id)) return true;
  if (u.role === 'eng') return isPerson(c.eng, u) || (s.projects || []).includes(c.projectId);
  if (u.role === 'sup') return isPerson(c.sup, u);
  return false;
}
const J = (x) => JSON.stringify(x === undefined ? null : x);
// ---------- what each user may see: the server sends only the user's part of the state ----------
const scopeCount = (u) => ['offices', 'projects', 'crews'].reduce((n, k) => n + (((u.scope || {})[k]) || []).length, 0);
const seesAll = (u) => ['admin', 'ops', 'hr'].includes(u.role) || (u.role === 'pm' && !scopeCount(u));
function crewSeen(c, u) { if (!c) return false; if (seesAll(u)) return true; const s = u.scope || {}; if (u.role === 'pm' || u.role === 'viewer') return (s.offices || []).includes(c.branch) || (s.projects || []).includes(c.projectId) || (s.crews || []).includes(c.id); return crewAllowed(c, u); }
function crewIdsSeen(S, u) { return new Set((S.crews || []).filter((c) => crewSeen(c, u)).map((c) => c.id)); }
const grantOk = (j, u) => !!(j && j.grants && u.id && j.grants[u.id] && j.grants[u.id] > iso());
function jobEditable(j, u, ids) {
  if (!j) return false; if (seesAll(u)) return !['ops', 'hr'].includes(u.role); if (grantOk(j, u)) return true;
  if (u.role === 'eng' && (u.scope || {}).spec === 'elec' && j.elecEng && isPerson(j.elecEng, u)) return true;
  if (j.crewId) return ids.has(j.crewId);
  return (u.role === 'pm' || (u.role === 'eng' && (u.scope || {}).spec !== 'elec')) && ((u.scope || {}).offices || []).includes(j.office);
}
function jobSeen(j, u, ids) { return seesAll(u) || jobEditable(j, u, ids) || (j.editors || []).includes(u.id) || (j.accessReq || []).some((r) => r.uid === u.id); }
function peopleOf(S, ids) { const K = new Set(); (S.crews || []).filter((c) => ids.has(c.id)).forEach((c) => { const add = (p) => { if (p) { if (p.empId) K.add('e:' + p.empId); if (p.iqama) K.add('i:' + p.iqama); } }; add(c.eng); add(c.sup); (c.workers || []).forEach((w) => { add(w); if (w.dyna) add(w.dyna.driver); }); (c.eq || []).forEach((q) => add(q.driver)); }); return K; }
const empSeen = (e, K) => K.has('e:' + e.id) || (e.iqama && K.has('i:' + e.iqama));
// visibility predicates per collection, computed on one state
function seenSets(S, u) {
  const ids = crewIdsSeen(S, u); const jobs = new Set((S.jobs || []).filter((j) => jobSeen(j, u, ids)).map((j) => j.id)); const K = peopleOf(S, ids);
  return { ids, jobs, K, crew: (c) => ids.has(c.id), job: (j) => jobs.has(j.id), emp: (e) => empSeen(e, K), doc: (d) => (d.taskId ? jobs.has(d.taskId) : d.crewId ? ids.has(d.crewId) : true), rep: (r) => !r.jobId || jobs.has(r.jobId) };
}
const PART = [['crews', 'crew'], ['jobs', 'job'], ['employees', 'emp'], ['docs', 'doc'], ['reports', 'rep']];
function viewState(S, u) {
  if (!S || seesAll(u)) return S; const V = seenSets(S, u); const out = Object.assign({}, S);
  PART.forEach(([k, f]) => { if (Array.isArray(S[k])) out[k] = S[k].filter(V[f]); });
  delete out.roster; out.partial = true; return out;
}
// a partial user's save: keep everything hidden from them exactly as stored
function mergeState(cur, next, u) {
  if (!cur || seesAll(u)) return next; const V = seenSets(cur, u); const out = Object.assign({}, next); delete out.partial;
  PART.forEach(([k, f]) => { const old = Array.isArray(cur[k]) ? cur[k] : []; const hidden = old.filter((x) => !V[f](x)); const hid = new Set(hidden.map((x) => x.id)); out[k] = (Array.isArray(next[k]) ? next[k] : []).filter((x) => !(x && hid.has(x.id))).concat(hidden); });
  if (cur.roster !== undefined) out.roster = cur.roster; else delete out.roster;
  return out;
}
function guardJobs(me, oldS, newS) {
  if (me.role === 'admin' || (me.role === 'pm' && !scopeCount(me))) return;
  const ids = crewIdsSeen(oldS, me); const om = new Map((oldS.jobs || []).map((j) => [j.id, j])), nm = new Map((newS.jobs || []).map((j) => [j.id, j]));
  for (const id of new Set([...om.keys(), ...nm.keys()])) {
    const a = om.get(id), b = nm.get(id); if (J(a) === J(b)) continue;
    if (a && b && J(a.grants) !== J(b.grants)) E(403, 'منح صلاحية التعديل لمدير المشروع أو مدير المنصة.');
    if (!a) { if (b.crewId && !ids.has(b.crewId) && me.role !== 'pm') E(403, 'إنشاء معاملة لفرقة خارج نطاقك.'); continue; }
    if (me.role === 'sup' || me.role === 'viewer') { const sm = new Map(((a && a.supply) || []).map((x) => [x.id, x])); for (const x of (b && b.supply) || []) { const y = sm.get(x.id); const st = y ? y.st : 'req'; if ((x.st !== st && !['req', 'del'].includes(x.st)) || (y && (J(y.supplier) !== J(x.supplier) || y.qty !== x.qty))) E(403, 'اعتماد التوريد وإسناد المورد للمهندس المخوّل أو مدير المشروع.'); } }
    if (jobEditable(a, me, ids)) continue;
    const strip = (j) => Object.assign({}, j || {}, { accessReq: null, editors: null });
    const mineOnly = J(strip(a)) === J(strip(b)) && (b.accessReq || []).filter((r) => !(a.accessReq || []).some((x) => J(x) === J(r))).every((r) => r.uid === me.id && r.st === 'pending');
    if (!mineOnly) E(403, 'المعاملة للعرض فقط — نُقلت لفرقة أخرى. اطلب صلاحية التعديل (' + id + ').');
  }
}
function guardEmployees(me, oldS, newS) {
  if (['admin', 'hr'].includes(me.role) || (me.role === 'pm' && !scopeCount(me))) return;
  const K = peopleOf(oldS, crewIdsSeen(oldS, me)); const om = new Map((oldS.employees || []).map((e) => [e.id, e])), nm = new Map((newS.employees || []).map((e) => [e.id, e]));
  for (const id of new Set([...om.keys(), ...nm.keys()])) { const a = om.get(id), b = nm.get(id); if (J(a) === J(b)) continue; if (!a || !b) E(403, 'إضافة الموظفين أو حذفهم للموارد البشرية أو مدير المشروع.'); if (!empSeen(a, K)) E(403, 'تعديل بطاقة موظف خارج نطاق فرقك.'); }
}
// Loans between crews: a loan may touch a crew outside the user's scope, but only for the loaned item itself.
//   req → on   needs the lending crew in scope;  on → back   needs the lending or borrowing crew in scope.
function guardLoans(me, oldS, newS, allowed) {
  const byId = (S) => new Map((S.crews || []).map((c) => [c.id, c])); const oc = byId(oldS), nc = byId(newS);
  const inScope = (id) => { const c = oc.get(id) || nc.get(id); return !!c && allowed(c); };
  const om = new Map((oldS.loans || []).map((L) => [L.id, L])); const ok = new Map();
  for (const L of newS.loans || []) {
    const a = om.get(L.id); if (J(a) === J(L)) continue;
    if (!a) { if (L.st === 'req') { if (!inScope(L.to)) E(403, 'طلب الإعارة لفرقتك فقط.'); continue; } if (L.st !== 'on' || !inScope(L.from)) E(403, 'الإعارة المباشرة لمهندس الفرقة المُعيرة.'); ok.set(L.id, L); continue; }
    if (['from', 'to', 'kind', 'item'].some((k) => J(a[k]) !== J(L[k]))) E(403, 'لا يمكن تعديل بيانات الإعارة.');
    if (a.st === 'req' && (L.st === 'on' || L.st === 'no')) { if (!inScope(L.from)) E(403, 'الموافقة لمهندس الفرقة المُعيرة.'); ok.set(L.id, L); }
    else if (a.st === 'on' && L.st === 'back') { if (!inScope(L.from) && !inScope(L.to)) E(403, 'الإرجاع لمهندس إحدى الفرقتين.'); ok.set(L.id, L); }
    else if (a.st !== L.st) E(403, 'تغيير حالة الإعارة غير مسموح.');
  }
  for (const a of oldS.loans || []) if (!(newS.loans || []).some((L) => L.id === a.id)) E(403, 'لا يمكن حذف سجل إعارة.');
  return ok;
}
function loanStrip(c, ok) {
  if (!c) return c; const x = JSON.parse(J(c)); const L_ = [...ok.values()]; const items = new Set(L_.filter((L) => L.kind !== 'sup').map((L) => String(L.item))); const sups = new Set(L_.filter((L) => L.kind === 'sup').map((L) => L.id));
  x.workers = (x.workers || []).filter((w) => !items.has(String(w.id)) && !(w.loan && sups.has(w.loan.id))); x.eq = (x.eq || []).filter((u) => !items.has(String(u.id)));
  if (x.supOut && ok.has(x.supOut.loan)) delete x.supOut; if (ok.size && [...ok.values()].some((L) => L.kind === 'sup' && L.from === c.id)) delete x.supOut; return x;
}
function guardState(me, oldS, newS) {
  if (me.role === 'admin') return;
  if (me.role === 'hr') { const free = new Set(['employees', 'docs', 'inbox', 'notifs', 'audit', 'version', 'v', 'lists', 'certTick', 'certSumTm', 'certsGen', 'certsImport', 'loanTick']); for (const k of new Set(Object.keys(oldS).concat(Object.keys(newS)))) if (!free.has(k) && J(oldS[k]) !== J(newS[k])) E(403, 'الموارد البشرية تعدّل بطاقات الموظفين ومستنداتهم فقط.'); return; }
  guardJobs(me, oldS, newS); guardEmployees(me, oldS, newS);
  if (!['pm', 'eng'].includes(me.role) && J(oldS.suppliers) !== J(newS.suppliers)) E(403, 'سجل الموردين للمهندس المخوّل أو مدير المشروع.');
  if (me.role !== 'pm' && J(oldS.matPrices) !== J(newS.matPrices)) E(403, 'أسعار المواد لمدير المشروع.');
  const pmScoped = me.role === 'pm' && ((me.scope || {}).offices || []).length + ((me.scope || {}).projects || []).length + ((me.scope || {}).crews || []).length > 0;
  if (me.role === 'pm' && !pmScoped) { if (J(oldS.settings) !== J(newS.settings)) E(403, 'تعديل الإعدادات لمدير المنصة فقط.'); return; }
  if (me.role === 'ops') { const free = new Set(['inbox', 'notifs', 'audit', 'version', 'v', 'certTick', 'certSumTm', 'loanTick']); for (const k of new Set(Object.keys(oldS).concat(Object.keys(newS)))) if (!free.has(k) && J(oldS[k]) !== J(newS[k])) E(403, 'مدير العمليات يرسل التنبيهات فقط ولا يعدّل البيانات.'); return; }
  const locked = me.role === 'pm' ? ['settings', 'users', 'roster'] : ['settings', 'users', 'roster', 'branches', 'projects', 'lists'];
  for (const k of locked) if (J(oldS[k]) !== J(newS[k])) E(403, 'لا تملك صلاحية تعديل الإعدادات أو هيكل المنصة.');
  const allowed = (c) => (me.role === 'pm' ? (((me.scope || {}).offices || []).includes(c.branch) || ((me.scope || {}).projects || []).includes(c.projectId) || ((me.scope || {}).crews || []).includes(c.id)) : crewAllowed(c, me));
  const loans = guardLoans(me, oldS, newS, allowed);
  const om = new Map((oldS.crews || []).map((c) => [c.id, c])), nm = new Map((newS.crews || []).map((c) => [c.id, c]));
  for (const id of new Set([...om.keys(), ...nm.keys()])) {
    const a = om.get(id), b = nm.get(id); if (J(a) === J(b)) continue;
    if (!a && me.role !== 'pm') E(403, 'إضافة الفرق لمدير المشروع.');
    if (!(a ? allowed(a) : allowed(b)) || (b && !allowed(b))) { if (a && b && loans.size && J(loanStrip(a, loans)) === J(loanStrip(b, loans))) continue; E(403, 'تعديل فرقة خارج نطاق صلاحيتك (' + id + ').'); }
  }
}
const store = makeStore();
const blobs = makeBlobs();
const SECRET = process.env.SESSION_SECRET || (PROD ? null : 'dev-only-secret-change-me');
if (!SECRET || (PROD && SECRET.length < 32)) { console.error('SESSION_SECRET (>=32 chars) is required in production'); process.exit(1); }

// ---------- helpers ----------
const now = () => Date.now();
const iso = () => new Date().toISOString();
const rid = (n) => crypto.randomBytes(n || 24).toString('base64url');
const h256 = (s) => crypto.createHash('sha256').update(String(s)).digest('base64url');
const hmac = (s) => crypto.createHmac('sha256', SECRET).update(String(s)).digest('base64url');
const teq = (a, b) => { const A = Buffer.from(String(a)), B = Buffer.from(String(b)); return A.length === B.length && crypto.timingSafeEqual(A, B); };
const scrypt = (pass, salt) => new Promise((res, rej) => crypto.scrypt(String(pass), salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k.toString('base64url')))));
const validIqama = (s) => /^[12]\d{9}$/.test(String(s || ''));
const validPhone = (p) => /^9665\d{8}$/.test(String(p || ''));
const strong = (p) => typeof p === 'string' && p.length >= 10 && p.length <= 200 && /[A-Za-z؀-ۿ]/.test(p) && /\d/.test(p);
const maskPhone = (p) => (p ? '+' + p.slice(0, 4) + '•• ••• ' + p.slice(-3) : '');
const maskMail = (m) => { if (!m || !m.includes('@')) return ''; const [a, b] = m.split('@'); return a[0] + '•••••' + a.slice(-1) + '@' + b; };
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 200);
const pub = (u) => ({ id: u.id, name: u.name, iqama: u.iqama, phone: u.phone, email: u.email, role: u.role, scope: u.scope || {}, active: !!u.active, pending: !!u.activation, created: u.created });
class HttpErr extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const E = (s, m) => { throw new HttpErr(s, m); };

// ---------- rate limiting (per instance; Cloud Run also supports Cloud Armor for global limits) ----------
const buckets = new Map();
function limit(key, max, winMs) { const t = now(); const b = buckets.get(key) || { n: 0, reset: t + winMs }; if (t > b.reset) { b.n = 0; b.reset = t + winMs; } b.n++; buckets.set(key, b); if (b.n > max) E(429, 'محاولات كثيرة. حاول بعد قليل.'); }
setInterval(() => { const t = now(); for (const [k, b] of buckets) if (t > b.reset) buckets.delete(k); }, 60e3).unref();

// ---------- audit ----------
async function audit(user, res, detail, ip) { const id = Date.now().toString(36) + rid(4); await store.set('audit', id, { id, tm: iso(), user: clean(user, 100), res: clean(res, 80), detail: clean(detail, 300), dev: clean(ip, 60) }); }

// ---------- cookies & sessions ----------
function parseCookies(req) { const o = {}; (req.headers.cookie || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
function setCookie(res, name, val, maxAgeSec) { const parts = [name + '=' + encodeURIComponent(val), 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=' + maxAgeSec]; if (PROD || process.env.COOKIE_SECURE === '1') parts.push('Secure'); const prev = res.getHeader('Set-Cookie') || []; res.setHeader('Set-Cookie', [].concat(prev, parts.join('; '))); }
const signed = (v) => v + '.' + hmac(v);
const unsign = (s) => { if (!s) return null; const i = s.lastIndexOf('.'); if (i < 1) return null; const v = s.slice(0, i); return teq(hmac(v), s.slice(i + 1)) ? v : null; };
async function currentUser(req) {
  const sid = unsign(parseCookies(req).mdn_sid); if (!sid) return null;
  const s = await store.get('sessions', h256(sid)); if (!s || s.exp < now() || s.abs < now()) { if (s) await store.del('sessions', h256(sid)); return null; }
  const u = await store.get('users', s.uid); if (!u || !u.active) return null;
  if (s.exp - now() < IDLE - 60e3) { s.exp = now() + IDLE; await store.set('sessions', h256(sid), s); }
  return u;
}
async function requireUser(req, perm) { const u = await currentUser(req); if (!u) E(401, 'انتهت الجلسة. سجّل الدخول مجدداً.'); if (perm && !(PERMS[u.role] || []).includes(perm)) E(403, 'لا تملك صلاحية لهذا الإجراء.'); return u; }

// ---------- activation codes ----------
async function issueActivation(u) { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const code = Array.from(crypto.randomBytes(8), (b) => A[b % A.length]).join(''); const salt = rid(12); u.activation = { hash: h256(code + salt), salt, exp: now() + 72 * 3600e3 }; u.active = false; delete u.hash; delete u.salt; await store.set('users', u.id, u); return code; }
const findByIqama = async (iq) => (await store.list('users', (u) => u.iqama === iq))[0] || null;

// ---------- routes ----------
const R = {};
const route = (m, p, fn) => { R[m + ' ' + p] = fn; };
route('GET', '/api/health', async () => ({ app: 'maydan', needsSetup: (await store.count('users')) === 0, ai: X.aiProviders().map((p) => p.name), drive: X.driveOn(), odoo: X.odooOn(), otp: X.otpChannels(), store: process.env.STORE === 'firestore' ? 'firestore' : 'file', files: process.env.FILES_BUCKET ? 'gcs' : 'local', erp: !!process.env.ERP_WEBHOOK_URL, googleClientId: process.env.GOOGLE_CLIENT_ID || '', mapsKey: process.env.GOOGLE_MAPS_KEY || '' }));

// ---------- Sign in with Google (Google Identity Services ID token) → same OTP step as the password login ----------
let GCLIENT = null;
async function verifyGoogle(cred) {
  if (process.env.GOOGLE_VERIFY_STUB === '1' && process.env.NODE_ENV === 'test') { const [email, aud] = String(cred).split('|'); return { email, email_verified: true, aud }; }
  if (!GCLIENT) { const { OAuth2Client } = require('google-auth-library'); GCLIENT = new OAuth2Client(); }
  const t = await GCLIENT.verifyIdToken({ idToken: String(cred), audience: process.env.GOOGLE_CLIENT_ID }); return t.getPayload();
}
route('POST', '/api/auth/google', async (req, res, b, ip) => {
  limit('google:' + ip, 30, 15 * 60e3);
  const cid = process.env.GOOGLE_CLIENT_ID; if (!cid) E(404, 'الدخول بحساب Google غير مفعّل على الخادم.');
  let p; try { p = await verifyGoogle(b.credential); } catch (e) { E(401, 'تعذّر التحقق من حساب Google.'); }
  if (!p || p.aud !== cid || !p.email_verified || !p.email) E(401, 'تعذّر التحقق من حساب Google.');
  const email = String(p.email).toLowerCase(); const dom = String(process.env.GOOGLE_ALLOWED_DOMAIN || '').toLowerCase();
  if (dom && !email.endsWith('@' + dom)) { await audit(email, 'دخول Google مرفوض (نطاق غير مسموح)', '', ip); E(403, 'هذا الحساب خارج نطاق الشركة المسموح.'); }
  const u = (await store.list('users', (x) => String(x.email || '').toLowerCase() === email))[0];
  if (!u || !u.active) { await audit(email, 'دخول Google لحساب غير مسجّل', '', ip); E(403, 'لا يوجد حساب فعّال مرتبط بهذا البريد. اطلب من مشرف المنصة إضافة بريدك.'); }
  const lk = await store.get('locks', u.iqama); if (lk && lk.until > now()) E(423, 'الحساب مقفل مؤقتاً. حاول لاحقاً.');
  const pre = rid(24); await store.set('pre', h256(pre), { uid: u.id, exp: now() + 10 * 60e3, tries: 3, otp: null, resendAt: 0, via: 'google' });
  setCookie(res, 'mdn_pre', signed(pre), 600); await audit(u.name, 'تحقق Google ناجح — بانتظار رمز التحقق', email, ip);
  return { step: 'otp', masks: { sms: maskPhone(u.phone), email: maskMail(u.email) } };
});

route('POST', '/api/auth/setup', async (req, res, b, ip) => {
  limit('setup:' + ip, 5, 15 * 60e3);
  const tok = process.env.SETUP_TOKEN; if (!tok || tok.length < 16) E(403, 'الإعداد الأولي مغلق: اضبط SETUP_TOKEN على الخادم.');
  if (!teq(h256(b.token || ''), h256(tok))) E(403, 'رمز الإعداد غير صحيح.');
  if ((await store.count('users')) > 0) E(409, 'تم إعداد المنصة مسبقاً.');
  if (!validIqama(b.iqama) || !validPhone(b.phone) || clean(b.name).length < 3 || !strong(b.pass)) E(400, 'تحقق من الاسم والإقامة والجوال وقوة كلمة المرور.');
  const salt = rid(16); const u = { id: 'u-' + rid(9), name: clean(b.name, 80), iqama: b.iqama, phone: b.phone, email: clean(b.email, 120), role: 'admin', active: true, salt, hash: await scrypt(b.pass, salt), created: iso() };
  await store.set('users', u.id, u); await audit(u.name, 'إنشاء حساب مشرف المنصة', '', ip); return { ok: true };
});
route('POST', '/api/auth/login', async (req, res, b, ip) => {
  limit('login:' + ip, 30, 15 * 60e3);
  const iq = String(b.iqama || ''); if (!validIqama(iq)) E(400, 'رقم الإقامة/الهوية يجب أن يكون 10 أرقام ويبدأ بـ 1 أو 2.');
  const lk = await store.get('locks', iq); if (lk && lk.until > now()) E(423, 'الحساب مقفل مؤقتاً بسبب محاولات خاطئة. حاول بعد ' + Math.ceil((lk.until - now()) / 60e3) + ' دقيقة.');
  const u = await findByIqama(iq);
  if (u && u.activation) return { step: 'activate' };
  const h = await scrypt(String(b.pass || ''), u && u.salt ? u.salt : 'no-user-salt-dummy');
  if (!(u && u.active && u.hash && teq(h, u.hash))) {
    const l = await store.tx('locks', iq, (cur) => { const x = cur || { fails: 0, until: 0 }; x.fails++; if (x.fails >= MAX_FAILS) { x.until = now() + LOCK; x.fails = 0; } return x; });
    await audit('إقامة ' + iq[0] + '•••••••' + iq.slice(-2), l.until > now() ? 'قفل مؤقت' : 'كلمة مرور خاطئة', '', ip);
    E(401, l.until > now() ? 'تم قفل الحساب 15 دقيقة بعد 5 محاولات خاطئة.' : 'بيانات الدخول غير صحيحة.');
  }
  await store.del('locks', iq);
  const pre = rid(24); await store.set('pre', h256(pre), { uid: u.id, exp: now() + 10 * 60e3, tries: 3, otp: null, resendAt: 0 });
  setCookie(res, 'mdn_pre', signed(pre), 600);
  return { step: 'otp', masks: { sms: maskPhone(u.phone), email: maskMail(u.email) } };
});
async function preState(req) { const pre = unsign(parseCookies(req).mdn_pre); if (!pre) E(401, 'انتهت مهلة الدخول. ابدأ من جديد.'); const p = await store.get('pre', h256(pre)); if (!p || p.exp < now()) E(401, 'انتهت مهلة الدخول. ابدأ من جديد.'); return { key: h256(pre), p }; }
route('POST', '/api/auth/otp/send', async (req, res, b, ip) => {
  limit('otp:' + ip, 15, 15 * 60e3);
  const { key, p } = await preState(req); if (p.resendAt > now()) E(429, 'يمكن إعادة الإرسال بعد ' + Math.ceil((p.resendAt - now()) / 1000) + ' ثانية.');
  const u = await store.get('users', p.uid); if (!u) E(401, 'انتهت مهلة الدخول.');
  const channel = b.channel === 'email' && u.email ? 'email' : 'sms';
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); const salt = rid(12);
  p.otp = { hash: h256(code + salt), salt, exp: now() + OTP_TTL }; p.tries = 3; p.resendAt = now() + 60e3; await store.set('pre', key, p);
  try { const r = await X.sendOtp(channel, channel === 'sms' ? u.phone : u.email, code); return { sent: true, devCode: r.dev ? code : undefined }; } catch (e) { console.error('otp send failed', e.message); E(502, 'تعذّر إرسال الرمز. تواصل مع مشرف المنصة.'); }
});
route('POST', '/api/auth/otp/verify', async (req, res, b, ip) => {
  limit('otpv:' + ip, 30, 15 * 60e3);
  const { key, p } = await preState(req); if (!p.otp || p.otp.exp < now()) E(401, 'انتهت صلاحية الرمز. اطلب رمزاً جديداً.');
  const u = await store.get('users', p.uid); if (!u || !u.active) E(401, 'انتهت مهلة الدخول.');
  if (!teq(h256(String(b.code || '') + p.otp.salt), p.otp.hash)) { p.tries--; await audit(u.name, 'رمز تحقق خاطئ', '', ip); if (p.tries <= 0) { await store.del('pre', key); E(401, 'استُنفدت محاولات الرمز. سجّل الدخول من جديد.'); } await store.set('pre', key, p); E(400, 'رمز غير صحيح. المحاولات المتبقية: ' + p.tries); }
  await store.del('pre', key); setCookie(res, 'mdn_pre', '', 0);
  const sid = rid(32); await store.set('sessions', h256(sid), { uid: u.id, exp: now() + IDLE, abs: now() + ABS, ip: clean(ip, 60), ua: clean(req.headers['user-agent'], 160), created: iso() });
  setCookie(res, 'mdn_sid', signed(sid), ABS / 1000); await audit(u.name, 'نجاح', '', ip); return { user: pub(u) };
});
route('GET', '/api/auth/me', async (req) => { const u = await currentUser(req); return { user: u ? pub(u) : null }; });
route('POST', '/api/auth/logout', async (req, res, b, ip) => { const sid = unsign(parseCookies(req).mdn_sid); if (sid) { const s = await store.get('sessions', h256(sid)); await store.del('sessions', h256(sid)); if (s) { const u = await store.get('users', s.uid); if (u) await audit(u.name, 'خروج', '', ip); } } setCookie(res, 'mdn_sid', '', 0); return { ok: true }; });
route('POST', '/api/auth/activate', async (req, res, b, ip) => {
  limit('act:' + ip, 10, 15 * 60e3);
  const u = await findByIqama(String(b.iqama || '')); if (!u || !u.activation || u.activation.exp < now()) E(400, 'رمز التفعيل غير صالح أو منتهٍ. اطلب رمزاً جديداً من مشرف المنصة.');
  if (!teq(h256(String(b.code || '').trim().toUpperCase() + u.activation.salt), u.activation.hash)) { await audit(u.name, 'رمز تفعيل خاطئ', '', ip); E(400, 'رمز التفعيل غير صحيح.'); }
  if (!strong(b.pass)) E(400, 'كلمة المرور: 10 أحرف على الأقل وتحتوي حروفاً وأرقاماً.');
  u.salt = rid(16); u.hash = await scrypt(b.pass, u.salt); delete u.activation; u.active = true; await store.set('users', u.id, u); await audit(u.name, 'تفعيل الحساب', '', ip); return { ok: true };
});

route('POST', '/api/requests', async (req, res, b, ip) => {
  limit('req:' + ip, 5, 60 * 60e3);
  if (!validIqama(b.iqama) || !validPhone(b.phone) || clean(b.name).length < 3) E(400, 'تحقق من الاسم ورقم الإقامة والجوال.');
  if (await findByIqama(b.iqama) || (await store.list('requests', (r) => r.iqama === b.iqama && r.st === 'pending')).length) E(409, 'يوجد حساب أو طلب سابق لهذا الرقم.');
  const r = { id: 'r-' + rid(9), name: clean(b.name, 80), iqama: b.iqama, phone: b.phone, email: clean(b.email, 120), role: ['eng', 'sup', 'pm', 'hr', 'viewer'].includes(b.role) ? b.role : 'viewer', msg: clean(b.msg, 400), tm: iso(), st: 'pending' };
  await store.set('requests', r.id, r); await audit(r.name, 'طلب حساب', r.role, ip); return { ok: true };
});
route('GET', '/api/requests', async (req) => { await requireUser(req, 'users'); return { requests: (await store.list('requests', (r) => r.st === 'pending')).sort((a, b) => b.tm.localeCompare(a.tm)) }; });
route('POST', '/api/requests/:id/approve', async (req, res, b, ip, prm) => {
  const me = await requireUser(req, 'users'); const r = await store.get('requests', prm.id); if (!r || r.st !== 'pending') E(404, 'الطلب غير موجود.');
  if (await findByIqama(r.iqama)) E(409, 'يوجد مستخدم بهذا الرقم.');
  r.st = 'approved'; await store.set('requests', r.id, r); const u = { id: 'u-' + rid(9), name: r.name, iqama: r.iqama, phone: r.phone, email: r.email, role: r.role, active: false, created: iso() };
  const code = await issueActivation(u); await audit(me.name, 'اعتماد طلب حساب', u.name, ip); return { code };
});
route('POST', '/api/requests/:id/reject', async (req, res, b, ip, prm) => { const me = await requireUser(req, 'users'); const r = await store.get('requests', prm.id); if (!r) E(404, 'الطلب غير موجود.'); r.st = 'rejected'; await store.set('requests', r.id, r); await audit(me.name, 'رفض طلب حساب', r.name, ip); return { ok: true }; });

route('GET', '/api/users', async (req) => { const me = await requireUser(req); if (!(PERMS[me.role] || []).includes('users')) return { users: [pub(me)] }; return { users: (await store.list('users')).map(pub) }; });
route('POST', '/api/users', async (req, res, b, ip) => {
  const me = await requireUser(req, 'users'); if (!validIqama(b.iqama) || !validPhone(b.phone) || clean(b.name).length < 2) E(400, 'تحقق من رقم الإقامة والجوال.'); if (await findByIqama(b.iqama)) E(409, 'يوجد مستخدم بهذا الرقم.');
  const u = { id: 'u-' + rid(9), name: clean(b.name, 80), iqama: b.iqama, phone: b.phone, email: clean(b.email, 120), role: ROLES.includes(b.role) ? b.role : 'viewer', active: false, created: iso() };
  const code = await issueActivation(u); await audit(me.name, 'إضافة مستخدم', u.name, ip); return { code };
});
route('PATCH', '/api/users/:id', async (req, res, b, ip, prm) => {
  const me = await requireUser(req, 'users'); const u = await store.get('users', prm.id); if (!u) E(404, 'المستخدم غير موجود.'); if (u.id === me.id) E(400, 'لا يمكنك تعديل صلاحيتك أو إيقاف حسابك.');
  if (b.role != null) { if (!ROLES.includes(b.role)) E(400, 'صلاحية غير صالحة.'); u.role = b.role; }
  if (b.scope != null) { const arr = (x, n) => (Array.isArray(x) ? x : []).map((v) => clean(String(v), 80)).filter(Boolean).slice(0, n); u.scope = { spec: ['civil', 'elec'].includes(b.scope.spec) ? b.scope.spec : '', offices: arr(b.scope.offices, 50), projects: arr(b.scope.projects, 50), crews: arr(b.scope.crews, 200) }; } if (b.active != null && !u.activation) u.active = !!b.active;
  await store.set('users', u.id, u); /* a deactivated user is rejected on the next request: currentUser() checks u.active */ await audit(me.name, 'تعديل مستخدم', u.name + ' ' + u.role + (u.active ? '' : ' (موقوف)'), ip); return { user: pub(u) };
});
route('POST', '/api/users/:id/activation', async (req, res, b, ip, prm) => { const me = await requireUser(req, 'users'); const u = await store.get('users', prm.id); if (!u) E(404, 'المستخدم غير موجود.'); if (u.id === me.id) E(400, 'لا يمكن إعادة تعيين حسابك من هنا.'); const code = await issueActivation(u); await audit(me.name, 'إصدار رمز تفعيل', u.name, ip); return { code }; });

route('GET', '/api/state', async (req) => { const me = await requireUser(req); const s = await store.get('state', 'main'); return { version: s ? s.version : 0, state: s ? viewState(JSON.parse(s.json), me) : null }; });
route('PUT', '/api/state', async (req, res, b, ip) => {
  const me = await requireUser(req, 'write'); if (!b || typeof b.state !== 'object' || !Array.isArray(b.state.crews)) E(400, 'بيانات غير صالحة.');
  let st = Object.assign({}, b.state, { users: [], locks: {}, audit: [] }); if (JSON.stringify(st).length > 4.5 * 1024 * 1024) E(413, 'حجم البيانات كبير. أرسل الملفات عبر التخزين وليس داخل البيانات.');
  const out = await store.tx('state', 'main', (cur) => { const v = cur ? cur.version : 0; if (+b.version !== v) E(409, 'تم تعديل البيانات من مستخدم آخر.'); if (cur && cur.json) { const old = JSON.parse(cur.json); st = mergeState(old, st, me); guardState(me, old, st); } return { version: v + 1, json: JSON.stringify(st), by: me.id, tm: iso() }; });
  X.pushErp({ event: 'state.updated', version: out.version, by: me.name, tm: iso(), state: st });
  return { version: out.version };
});
route('GET', '/api/audit', async (req) => { await requireUser(req, 'audit'); return { audit: (await store.list('audit')).sort((a, b) => b.tm.localeCompare(a.tm)).slice(0, 500) }; });
route('POST', '/api/audit', async (req, res, b, ip) => { const me = await requireUser(req); limit('audit:' + me.id, 120, 60e3); await audit(me.name, b.res, b.detail, ip); return { ok: true }; });
route('POST', '/api/ai/chat', async (req, res, b) => {
  const me = await requireUser(req); limit('ai:' + me.id, 20, 60e3);
  const msgs = Array.isArray(b.messages) ? b.messages.slice(0, 8).filter((m) => m && ['system', 'user', 'assistant'].includes(m.role)).map((m) => ({ role: m.role, content: String(m.content || '').slice(0, 60000) })) : []; if (!msgs.length) E(400, 'رسالة فارغة.');
  const tier = ['fast', 'smart'].includes(b.tier) ? b.tier : ''; const maxTokens = Math.min(+b.maxTokens || 0, 2000) || undefined;
  const r = await X.aiChat(msgs, { tier, maxTokens }); if (!r) E(503, 'لا يوجد مزود ذكاء اصطناعي متاح.'); return { text: r.text, via: r.via, cached: !!r.cached };
});
route('GET', '/api/ai/stats', async (req) => { await requireUser(req, 'audit'); return X.aiStats(); });
// ---------- Google Drive certificate folders (read-only) ----------
const DRIVE_ROLES = ['admin', 'ops', 'pm', 'hr', 'eng'];
async function driveAllowed(me, folderId) {
  if (!DRIVE_ROLES.includes(me.role)) E(403, 'ملفات الشهادات لمدير المنصة ومدير المشروع والموارد البشرية والمهندس المسؤول.');
  if (!X.driveOn()) E(503, 'ربط Google Drive غير مضبوط على الخادم.');
  const s = await store.get('state', 'main'); const st = s ? viewState(JSON.parse(s.json), me) : null;
  const ok = st && (st.employees || []).some((e) => typeof e.folder === 'string' && e.folder.includes(folderId));
  if (!ok) E(403, 'هذا المجلد غير مرتبط بموظف ضمن نطاقك.');
}
route('GET', '/api/drive/folder', async (req) => { const me = await requireUser(req); limit('drive:' + me.id, 60, 60e3); const fid = new URL(req.url, 'http://x').searchParams.get('id') || ''; await driveAllowed(me, fid);
  try { return { files: await X.driveList(fid) }; } catch (e) { E(502, 'تعذّر قراءة المجلد من Google Drive.'); } });

route('POST', '/api/odoo/employees', async (req, res, b, ip) => { const me = await requireUser(req, 'data'); limit('odoo:' + me.id, 6, 60e3); try { const rows = await X.odooEmployees(); await audit(me.name, 'سحب الموظفين من Odoo', rows.length + ' سجل', ip); return { rows }; } catch (e) { E(502, e.message); } });

// ---------- attachments ----------
const FILE_TYPES = { 'application/pdf': (b) => b.slice(0, 4).toString('latin1') === '%PDF', 'image/jpeg': (b) => b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF, 'image/png': (b) => b.slice(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'image/webp': (b) => b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': (b) => b.slice(0, 2).toString('latin1') === 'PK', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': (b) => b.slice(0, 2).toString('latin1') === 'PK' };
function readRaw(req, max) { return new Promise((resolve, reject) => { let n = 0; const chunks = []; req.on('data', (c) => { n += c.length; if (n > max) { reject(new HttpErr(413, 'الملف أكبر من 10 ميجابايت.')); req.destroy(); } else chunks.push(c); }); req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject); }); }
async function fileRoutes(req, res, url, ip) {
  if (req.method === 'POST' && url.pathname === '/api/files') {
    const me = await requireUser(req, 'write'); limit('files:' + me.id, 60, 60e3);
    const want = String(req.headers['x-file-id'] || ''); if (want && !/^[A-Za-z0-9_-]{8,64}$/.test(want)) E(400, 'معرّف غير صالح.'); if (want && await store.get('files', want)) E(409, 'المعرّف مستخدم.');
    const type = String(req.headers['content-type'] || '').split(';')[0].trim(); const check = FILE_TYPES[type]; if (!check) E(415, 'نوع الملف غير مسموح.');
    const buf = await readRaw(req, 10 * 1024 * 1024); if (!buf.length || !check(buf)) E(415, 'محتوى الملف لا يطابق نوعه.');
    const id = want || rid(18); const name = clean(decodeURIComponent(String(req.headers['x-file-name'] || 'file')), 120).replace(/[\\/:*?"<>|]/g, '_');
    await blobs.put(id, buf); await store.set('files', id, { id, name, type, size: buf.length, by: me.id, tm: iso() }); await audit(me.name, 'رفع ملف', name, ip);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ id })); return true;
  }
  const m = /^\/api\/files\/([A-Za-z0-9_-]{8,64})$/.exec(url.pathname); if (!m) return false;
  if (req.method === 'GET') { await requireUser(req); const meta = await store.get('files', m[1]); const buf = meta && await blobs.get(m[1]); if (!buf) E(404, 'الملف غير موجود.');
    res.writeHead(200, { 'Content-Type': meta.type, 'Content-Length': buf.length, 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(meta.name), 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, no-store' }); res.end(buf); return true; }
  if (req.method === 'DELETE') { const me = await requireUser(req, 'write'); const meta = await store.get('files', m[1]); if (!meta) E(404, 'الملف غير موجود.'); if (meta.by !== me.id && !['admin', 'pm'].includes(me.role)) E(403, 'لا تملك صلاحية حذف هذا الملف.'); await blobs.del(m[1]); await store.del('files', m[1]); await audit(me.name, 'حذف ملف', m[1], ip); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); return true; }
  return false;
}

// ---------- static page ----------
const PUBLIC = path.join(__dirname, '..', 'public');
let PAGE = null;
function page() {
  if (!PAGE || !PROD) { let h = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8'); h = h.replace('<meta name="maydan-server" content="0">', '<meta name="maydan-server" content="1">');
    const csp = (/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(h) || [])[1] || "default-src 'none'"; const G = 'https://accounts.google.com/gsi/'; h = h.replace(/<meta http-equiv="Content-Security-Policy" content="[^"]+">\s*/, ''); // the header carries the (wider) policy
    PAGE = { h, csp: csp.replace(/connect-src [^;]+/, "connect-src 'self' " + G + ' https://tile.googleapis.com') + "; frame-ancestors 'none'" }; }
  return PAGE;
}
function secHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin'); res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=(), payment=()'); res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (PROD) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

// ---------- server ----------
const MAX_BODY = 5 * 1024 * 1024;
function readBody(req) { return new Promise((resolve, reject) => { let n = 0; const chunks = []; req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { reject(new HttpErr(413, 'الطلب كبير جداً.')); req.destroy(); } else chunks.push(c); }); req.on('end', () => { if (!n) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new HttpErr(400, 'JSON غير صالح.')); } }); req.on('error', reject); }); }
function match(method, url) { if (R[method + ' ' + url]) return [R[method + ' ' + url], {}]; for (const k of Object.keys(R)) { const [m, p] = k.split(' '); if (m !== method || !p.includes(':')) continue; const re = new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[A-Za-z0-9_-]{1,64})') + '$'); const mm = re.exec(url); if (mm) return [R[k], mm.groups]; } return [null, null]; }
const server = http.createServer(async (req, res) => {
  secHeaders(res);
  const url = new URL(req.url, 'http://x'); const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  try {
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (req.method !== 'GET') { if (req.headers['x-requested-with'] !== 'maydan') E(403, 'طلب مرفوض.'); const o = req.headers.origin; if (o && o !== 'https://' + req.headers.host && o !== 'http://' + req.headers.host) E(403, 'مصدر غير مسموح.'); }
      limit('ip:' + ip, 600, 60e3);
      if (url.pathname.startsWith('/api/files') && await fileRoutes(req, res, url, ip)) return;
      if (req.method === 'GET' && url.pathname === '/api/drive/file') { const me = await requireUser(req); limit('drivef:' + me.id, 30, 60e3); const fid = url.searchParams.get('folder') || ''; await driveAllowed(me, fid);
        let f; try { f = await X.driveFile(url.searchParams.get('id') || '', fid, 25 * 1024 * 1024); } catch (e) { E(e.message === 'too large' ? 413 : e.message === 'not in folder' ? 403 : 502, 'تعذّر جلب الملف من Google Drive.'); }
        const type = /^(application\/pdf|image\/(png|jpeg|webp))$/.test(f.type) ? f.type : 'application/octet-stream'; await audit(me.name, 'فتح ملف شهادة من Drive', f.name, ip);
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': f.buf.length, 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(f.name), 'Content-Security-Policy': "default-src 'none'; sandbox", 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' }); res.end(f.buf); return; }
      const [fn, prm] = match(req.method, url.pathname); if (!fn) E(404, 'غير موجود.');
      const body = req.method === 'GET' ? {} : await readBody(req);
      const out = await fn(req, res, body, ip, prm); res.writeHead(200); return res.end(JSON.stringify(out));
    }
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) { const p = page(); res.setHeader('Content-Security-Policy', p.csp); res.setHeader('Cache-Control', 'no-cache'); res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.writeHead(200); return res.end(p.h); }
    if (url.pathname === '/robots.txt') { res.setHeader('Content-Type', 'text/plain'); res.writeHead(200); return res.end('User-agent: *\nDisallow: /\n'); }
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found');
  } catch (e) {
    const status = e instanceof HttpErr ? e.status : 500; if (status === 500) console.error(e);
    if (!res.headersSent) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); } res.end(JSON.stringify({ error: status === 500 ? 'خطأ في الخادم.' : e.message }));
  }
});
server.headersTimeout = 20000; server.requestTimeout = 60000;
if (require.main === module) server.listen(PORT, () => console.log('maydan listening on :' + PORT + (PROD ? ' (production)' : ' (development)')));
module.exports = { server, store, guardState, viewState, mergeState };
