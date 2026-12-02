'use strict';
/** Outbound integrations: OTP delivery, AI providers (OpenAI-compatible, with fallback) and Odoo External API. Secrets only from env. */
const crypto = require('crypto');
const env = (k, d) => (process.env[k] == null || process.env[k] === '' ? d : process.env[k]);
const timeoutFetch = async (url, opts, ms) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms || 20000); try { return await fetch(url, Object.assign({}, opts, { signal: c.signal })); } finally { clearTimeout(t); } };

// ---------- OTP delivery ----------
// OTP_PROVIDER = console (development only) | webhook | twilio | unifonic
let SMTP = null;
function otpChannels() { const p = env('OTP_PROVIDER', 'console'); const prod = env('NODE_ENV') === 'production'; const dev = p === 'console' && !prod; return { sms: dev || ['twilio', 'unifonic', 'webhook'].includes(p), email: dev || p === 'webhook' || !!env('SMTP_HOST') }; }
async function sendOtp(channel, to, code) {
  const p = env('OTP_PROVIDER', 'console');
  const text = 'رمز الدخول إلى ميدان: ' + code + ' — صالح 5 دقائق. لا تشاركه مع أحد.';
  if (channel === 'email' && env('SMTP_HOST')) { // e.g. Gmail / Google Workspace: smtp.gmail.com:465 with an app password
    if (!SMTP) SMTP = require('nodemailer').createTransport({ host: env('SMTP_HOST'), port: +env('SMTP_PORT', '465'), secure: env('SMTP_PORT', '465') === '465', auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') }, connectionTimeout: 10000 });
    await SMTP.sendMail({ from: env('SMTP_FROM') || env('SMTP_USER'), to, subject: 'رمز الدخول إلى ميدان', text, html: '<div dir="rtl" style="font-family:Tahoma,Arial;font-size:16px">رمز الدخول إلى ميدان:<br><b style="font-size:28px;letter-spacing:4px">' + code + '</b><br>صالح 5 دقائق. لا تشاركه مع أحد.</div>' }); return {};
  }
  if (p === 'console') { if (env('NODE_ENV') === 'production') throw new Error('OTP_PROVIDER=console is not allowed in production'); return { dev: true }; }
  if (p === 'webhook') {
    const url = env('OTP_WEBHOOK_URL'); const secret = env('OTP_WEBHOOK_SECRET'); if (!url || !/^https:\/\//.test(url) || !secret) throw new Error('OTP webhook not configured');
    const body = JSON.stringify({ channel, to, text, code, ts: Date.now() }); const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');
    const r = await timeoutFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Maydan-Signature': sig }, body }); if (!r.ok) throw new Error('webhook ' + r.status); return {};
  }
  if (channel !== 'sms') throw new Error('email OTP needs OTP_PROVIDER=webhook');
  if (p === 'twilio') {
    const sid = env('TWILIO_ACCOUNT_SID'), tok = env('TWILIO_AUTH_TOKEN'), from = env('TWILIO_FROM'); if (!sid || !tok || !from) throw new Error('Twilio not configured');
    const r = await timeoutFetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(sid + ':' + tok).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ To: '+' + to, From: from, Body: text }).toString() });
    if (!r.ok) throw new Error('twilio ' + r.status); return {};
  }
  if (p === 'unifonic') {
    const app = env('UNIFONIC_APPSID'), sender = env('UNIFONIC_SENDER'); if (!app || !sender) throw new Error('Unifonic not configured');
    const r = await timeoutFetch('https://el.cloud.unifonic.com/rest/SMS/messages', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ AppSid: app, SenderID: sender, Recipient: to, Body: text }).toString() });
    if (!r.ok) throw new Error('unifonic ' + r.status); return {};
  }
  throw new Error('unknown OTP_PROVIDER');
}

// ---------- AI providers (all OpenAI-compatible chat/completions) ----------
const AI_DEFS = [
  ['FREELLMAPI', 'FreeLLMAPI', () => (env('FREELLMAPI_URL', '').replace(/\/$/, '') + '/v1')],
  ['OMNIROUTE', 'OmniRoute', () => (env('OMNIROUTE_URL', '').replace(/\/$/, '') + '/v1')],
  ['NINEROUTER', '9Router', () => (env('NINEROUTER_URL', '').replace(/\/$/, '') + '/v1')],
  ['OPENAI', 'OpenAI', () => 'https://api.openai.com/v1'],
  ['GROQ', 'Groq', () => 'https://api.groq.com/openai/v1'],
  ['OPENROUTER', 'OpenRouter', () => 'https://openrouter.ai/api/v1'],
  ['DEEPSEEK', 'DeepSeek', () => 'https://api.deepseek.com/v1'],
  ['GEMINI', 'Gemini', () => 'https://generativelanguage.googleapis.com/v1beta/openai']
];
function aiProviders() {
  const order = env('AI_ORDER', 'FREELLMAPI,OMNIROUTE,NINEROUTER,OPENAI,GROQ,OPENROUTER,DEEPSEEK,GEMINI').split(',').map((x) => x.trim().toUpperCase());
  return AI_DEFS.filter(([k]) => env(k + '_MODEL') && (k === 'NINEROUTER' ? env('NINEROUTER_URL') : k === 'OMNIROUTE' ? env('OMNIROUTE_URL') : k === 'FREELLMAPI' ? env('FREELLMAPI_URL') && env('FREELLMAPI_API_KEY') : env(k + '_API_KEY'))).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([k, name, base]) => ({ k, name, base: base(), model: env(k + '_MODEL'), key: env(k + '_API_KEY', '') }));
}
// ---------- token budget: compress, cap, cache — free gateways first, Claude only as the last resort ----------
const AI_CACHE = new Map(); const AI_STATS = { calls: 0, cached: 0, saved: 0, byProvider: {} };
function aiCompress(messages, maxChars) {
  const tidy = (t) => String(t || '').replace(/[ \t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').replace(/^(.*)(\n\1)+$/gm, '$1').trim();
  let M = messages.filter((m) => m && m.content).map((m) => ({ role: m.role, content: tidy(m.content) }));
  const before = M.reduce((n, m) => n + m.content.length, 0);
  // keep the system prompt and the latest turns; trim the oldest context first
  while (M.reduce((n, m) => n + m.content.length, 0) > maxChars && M.length > 2) M.splice(M[0].role === 'system' ? 1 : 0, 1);
  const tot = () => M.reduce((n, m) => n + m.content.length, 0);
  if (tot() > maxChars) { const sys = M.find((m) => m.role === 'system'); if (sys) sys.content = sys.content.slice(0, Math.max(2000, maxChars - (tot() - sys.content.length))); }
  M.forEach((m) => { if (m.content.length > maxChars) m.content = m.content.slice(0, maxChars); });
  return { M, saved: Math.max(0, before - tot()) };
}
function claudeOn() { return !!(env('ANTHROPIC_API_KEY') && env('ANTHROPIC_MODEL')) && env('AI_CLAUDE', 'fallback') !== 'off'; }
async function claudeChat(M, maxTokens) {
  const sys = M.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const msgs = M.filter((m) => m.role !== 'system'); if (!msgs.length || msgs[0].role !== 'user') msgs.unshift({ role: 'user', content: '.' });
  const body = { model: env('ANTHROPIC_MODEL'), max_tokens: maxTokens, temperature: 0.2, messages: msgs };
  if (sys) body.system = [{ type: 'text', text: sys, cache_control: { type: 'ephemeral' } }]; // prompt caching: the long system context is billed once per 5 minutes
  const r = await timeoutFetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': env('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body) }, 90000);
  if (!r.ok) return null; const j = await r.json(); const t = j && Array.isArray(j.content) ? j.content.filter((c) => c.type === 'text').map((c) => c.text).join('') : '';
  return t ? { text: t, usage: j.usage || null } : null;
}
// opts: { tier: 'fast' | 'smart', maxTokens, maxChars, claude: 'first' | 'last' | 'never' }
async function aiChat(messages, opts) {
  opts = opts || {}; const maxChars = Math.min(+opts.maxChars || +env('AI_MAX_CHARS', 24000), 60000); const maxTokens = Math.min(+opts.maxTokens || +env('AI_MAX_TOKENS', 1200), 4000);
  const { M, saved } = aiCompress(messages, maxChars); AI_STATS.calls++; AI_STATS.saved += saved;
  const key = require('crypto').createHash('sha256').update(JSON.stringify([M, maxTokens, opts.tier || ''])).digest('hex');
  const hit = AI_CACHE.get(key); if (hit && Date.now() - hit.tm < 3600e3) { AI_STATS.cached++; return Object.assign({}, hit.r, { cached: true }); }
  const done = (r, name) => { AI_STATS.byProvider[name] = (AI_STATS.byProvider[name] || 0) + 1; AI_CACHE.set(key, { tm: Date.now(), r }); if (AI_CACHE.size > 300) AI_CACHE.delete(AI_CACHE.keys().next().value); return r; };
  const claudeMode = opts.claude || (opts.tier === 'smart' && env('AI_CLAUDE', 'fallback') === 'smart' ? 'first' : 'last');
  const tryClaude = async () => { if (!claudeOn() || claudeMode === 'never') return null; try { const c = await claudeChat(M, maxTokens); return c ? done({ text: c.text.slice(0, 12000), via: 'Claude · ' + env('ANTHROPIC_MODEL'), usage: c.usage }, 'Claude') : null; } catch (e) { return null; } };
  if (claudeMode === 'first') { const c = await tryClaude(); if (c) return c; }
  for (const p of aiProviders()) {
    try {
      const headers = { 'Content-Type': 'application/json' }; if (p.key) headers.Authorization = 'Bearer ' + p.key; if (p.k === 'OPENROUTER') headers['X-Title'] = 'Maydan';
      const model = opts.tier === 'fast' && ['FREELLMAPI'].includes(p.k) && p.model === 'auto' ? 'auto:fast' : opts.tier === 'smart' && p.k === 'FREELLMAPI' && p.model === 'auto' ? 'auto:smart' : p.model;
      const r = await timeoutFetch(p.base + '/chat/completions', { method: 'POST', headers, body: JSON.stringify({ model, messages: M, temperature: 0.2, max_tokens: maxTokens }) }, 60000);
      if (!r.ok) continue; const j = await r.json(); const t = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (t) return done({ text: String(t).slice(0, 12000), via: p.name + ' · ' + model + (r.headers.get('x-routed-via') ? ' → ' + r.headers.get('x-routed-via') : ''), usage: j.usage || null }, p.name);
    } catch (e) { /* try next provider */ }
  }
  if (claudeMode === 'last') return tryClaude();
  return null;
}
function aiStats() { return Object.assign({ providers: aiProviders().map((p) => p.name).concat(claudeOn() ? ['Claude (' + env('AI_CLAUDE', 'fallback') + ')'] : []), cacheSize: AI_CACHE.size }, AI_STATS); }

// ---------- Google Drive, read-only (pattern from OmniCloud's GoogleDriveAdapter, MIT) — no SDK, plain REST ----------
// Either GDRIVE_CLIENT_ID + GDRIVE_CLIENT_SECRET + GDRIVE_REFRESH_TOKEN (OAuth of the account that owns the folders),
// or GDRIVE_SA_JSON (service-account JSON; share the folders with its e-mail). Scope: drive.readonly.
const GD = { tok: '', exp: 0 };
const driveOn = () => !!((env('GDRIVE_CLIENT_ID') && env('GDRIVE_CLIENT_SECRET') && env('GDRIVE_REFRESH_TOKEN')) || env('GDRIVE_SA_JSON'));
async function driveToken() {
  if (GD.tok && Date.now() < GD.exp - 60e3) return GD.tok;
  let body;
  if (env('GDRIVE_SA_JSON')) {
    const sa = JSON.parse(env('GDRIVE_SA_JSON')); const now = Math.floor(Date.now() / 1000); const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
    const sig = require('crypto').createSign('RSA-SHA256').update(unsigned).sign(sa.private_key).toString('base64url');
    body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + sig });
  } else body = new URLSearchParams({ grant_type: 'refresh_token', client_id: env('GDRIVE_CLIENT_ID'), client_secret: env('GDRIVE_CLIENT_SECRET'), refresh_token: env('GDRIVE_REFRESH_TOKEN') });
  const r = await timeoutFetch(gdBase('GDRIVE_TOKEN_URL', 'https://oauth2.googleapis.com/token'), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }, 20000);
  const j = await r.json(); if (!r.ok || !j.access_token) throw new Error('drive auth failed'); GD.tok = j.access_token; GD.exp = Date.now() + (j.expires_in || 3600) * 1000; return GD.tok;
}
const DRIVE_ID = /^[A-Za-z0-9_-]{10,80}$/;
// test-only override of the Google endpoints (ignored outside NODE_ENV=test)
const gdBase = (k, d) => (process.env.NODE_ENV === 'test' && env(k) ? env(k) : d);
async function driveApi(path) { const r = await timeoutFetch(gdBase('GDRIVE_API_BASE', 'https://www.googleapis.com/drive/v3/') + path, { headers: { Authorization: 'Bearer ' + await driveToken() } }, 30000); if (!r.ok) throw new Error('drive ' + r.status); return r; }
async function driveList(folderId) {
  if (!DRIVE_ID.test(folderId)) throw new Error('bad id');
  const q = encodeURIComponent("'" + folderId + "' in parents and trashed = false");
  const j = await (await driveApi('files?q=' + q + '&pageSize=100&orderBy=name&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name,mimeType,size,modifiedTime)')).json();
  return (j.files || []).map((f) => ({ id: f.id, name: String(f.name).slice(0, 200), type: f.mimeType, size: +f.size || 0, tm: f.modifiedTime }));
}
async function driveFile(fileId, folderId, maxBytes) {
  if (!DRIVE_ID.test(fileId) || !DRIVE_ID.test(folderId)) throw new Error('bad id');
  const meta = await (await driveApi('files/' + fileId + '?supportsAllDrives=true&fields=id,name,mimeType,size,parents')).json();
  if (!(meta.parents || []).includes(folderId)) throw new Error('not in folder');
  if (+meta.size > maxBytes) throw new Error('too large');
  const r = await driveApi('files/' + fileId + '?alt=media&supportsAllDrives=true'); const buf = Buffer.from(await r.arrayBuffer());
  return { name: meta.name, type: meta.mimeType, buf };
}

// ---------- Odoo External API (JSON-RPC) ----------
const odooOn = () => !!(env('ODOO_URL') && env('ODOO_DB') && env('ODOO_USER') && env('ODOO_API_KEY'));
async function odooCall(service, method, args) {
  const url = env('ODOO_URL').replace(/\/$/, '') + '/jsonrpc'; if (!/^https:\/\//.test(url)) throw new Error('ODOO_URL must be https');
  const r = await timeoutFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: { service, method, args }, id: Date.now() }) }, 30000);
  const j = await r.json(); if (j.error) throw new Error((j.error.data && j.error.data.message) || j.error.message || 'odoo error'); return j.result;
}
async function odooEmployees() {
  if (!odooOn()) throw new Error('Odoo is not configured');
  const db = env('ODOO_DB'), key = env('ODOO_API_KEY');
  const uid = await odooCall('common', 'authenticate', [db, env('ODOO_USER'), key, {}]); if (!uid) throw new Error('Odoo authentication failed');
  const fields = ['name', 'identification_id', 'job_id', 'job_title', 'department_id', 'parent_id', 'work_email', 'mobile_phone', 'work_phone'];
  const recs = await odooCall('object', 'execute_kw', [db, uid, key, 'hr.employee', 'search_read', [[['active', '=', true]]], { fields, limit: 5000 }]);
  const m2o = (v) => (Array.isArray(v) ? v[1] : v || '');
  return recs.map((e) => ['odoo:' + e.id, e.name || '', e.identification_id || '', m2o(e.job_id) || e.job_title || '', m2o(e.department_id), m2o(e.parent_id), e.work_email || '', e.mobile_phone || '', e.work_phone || '']);
}

module.exports = { aiCompress, sendOtp, aiChat, aiProviders, aiStats, odooOn, odooEmployees, otpChannels, driveOn, driveList, driveFile };

// ---------- company system / ERP webhook: every data update is POSTed, signed with HMAC-SHA256 (header X-Maydan-Signature: sha256=<hex>) ----------
const ERP_Q = { busy: false, next: null };
module.exports.pushErp = function pushErp(payload) {
  const url = process.env.ERP_WEBHOOK_URL; if (!url || !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(url)) return;
  ERP_Q.next = payload; if (ERP_Q.busy) return; // coalesce bursts: only the latest state is sent
  ERP_Q.busy = true;
  (async () => { while (ERP_Q.next) { const p = ERP_Q.next; ERP_Q.next = null; const body = JSON.stringify(p);
    const sig = require('crypto').createHmac('sha256', process.env.ERP_WEBHOOK_SECRET || '').update(body).digest('hex');
    try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Maydan-Event': p.event, 'X-Maydan-Signature': 'sha256=' + sig }, body, signal: AbortSignal.timeout(10000) }); if (!r.ok) console.error('erp webhook', r.status); } catch (e) { console.error('erp webhook failed', e.message); } }
    ERP_Q.busy = false; })();
};
