'use strict';
const test = require('node:test'); const assert = require('node:assert');
const X = require('../integrations.js');

test('AI: compress trims old context and duplicate lines, keeps the system prompt and the last question', () => {
  const big = 'سطر\n'.repeat(5) + 'x'.repeat(30000);
  const { M, saved } = X.aiCompress([{ role: 'system', content: 'نظام' }, { role: 'user', content: big }, { role: 'assistant', content: 'a'.repeat(9000) }, { role: 'user', content: 'السؤال الأخير' }], 10000);
  assert.strictEqual(M[0].role, 'system'); assert.strictEqual(M[M.length - 1].content, 'السؤال الأخير');
  assert.ok(M.reduce((n, m) => n + m.content.length, 0) <= 10000); assert.ok(saved > 20000);
});

test('AI: free gateway first, Claude only when the free providers fail, answers cached', async () => {
  const old = global.fetch; const seen = [];
  Object.assign(process.env, { FREELLMAPI_URL: 'http://127.0.0.1:3001', FREELLMAPI_API_KEY: 'k', FREELLMAPI_MODEL: 'auto', ANTHROPIC_API_KEY: 'sk-test', ANTHROPIC_MODEL: 'claude-haiku-5-5', AI_CLAUDE: 'fallback' });
  let freeOk = false;
  global.fetch = async (url, o) => { seen.push(String(url)); const body = JSON.parse(o.body);
    if (String(url).includes('3001')) { assert.ok(body.max_tokens <= 1200); return freeOk ? new Response(JSON.stringify({ choices: [{ message: { content: 'مجاني' } }] }), { status: 200 }) : new Response('{}', { status: 429 }); }
    if (String(url).includes('anthropic.com')) { assert.strictEqual(o.headers['anthropic-version'], '2023-06-01'); assert.strictEqual(body.system[0].cache_control.type, 'ephemeral'); return new Response(JSON.stringify({ content: [{ type: 'text', text: 'كلود' }], usage: { input_tokens: 10, output_tokens: 2 } }), { status: 200 }); }
    throw new Error('unexpected ' + url); };
  try {
    const a = await X.aiChat([{ role: 'system', content: 'نظام' }, { role: 'user', content: 'سؤال 1' }]);
    assert.strictEqual(a.text, 'كلود'); assert.ok(seen[0].includes('3001') && seen[1].includes('anthropic.com'), 'free tried before Claude');
    const n = seen.length; const b = await X.aiChat([{ role: 'system', content: 'نظام' }, { role: 'user', content: 'سؤال 1' }]);
    assert.ok(b.cached); assert.strictEqual(seen.length, n, 'cache hit makes no call');
    freeOk = true; const c = await X.aiChat([{ role: 'user', content: 'سؤال 2' }], { tier: 'fast' });
    assert.strictEqual(c.text, 'مجاني'); assert.ok(!seen.slice(n).some((u) => u.includes('anthropic')), 'Claude not called when free works');
    process.env.AI_CLAUDE = 'off'; freeOk = false; assert.strictEqual(await X.aiChat([{ role: 'user', content: 'سؤال 3' }]), null);
    const st = X.aiStats(); assert.ok(st.cached >= 1 && st.byProvider.Claude >= 1);
  } finally { global.fetch = old; ['FREELLMAPI_URL', 'FREELLMAPI_API_KEY', 'FREELLMAPI_MODEL', 'ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL', 'AI_CLAUDE'].forEach((k) => delete process.env[k]); }
});

test('Drive: off without credentials; ids validated; file must sit in the folder', async () => {
  assert.strictEqual(X.driveOn(), false);
  const old = global.fetch; process.env.GDRIVE_CLIENT_ID = 'c'; process.env.GDRIVE_CLIENT_SECRET = 's'; process.env.GDRIVE_REFRESH_TOKEN = 'r';
  global.fetch = async (url) => { url = String(url);
    if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'at', expires_in: 3600 }), { status: 200 });
    if (url.includes('files?q=')) { assert.ok(decodeURIComponent(url).includes("'FolderTEST0000000000000001' in parents")); return new Response(JSON.stringify({ files: [{ id: 'fileAAAAAAAAAA', name: 'cert.pdf', mimeType: 'application/pdf', size: '10' }] }), { status: 200 }); }
    if (url.includes('alt=media')) return new Response('%PDF-1.4', { status: 200 });
    if (url.includes('/files/fileAAAAAAAAAA')) return new Response(JSON.stringify({ id: 'fileAAAAAAAAAA', name: 'cert.pdf', mimeType: 'application/pdf', size: '8', parents: ['FolderTEST0000000000000001'] }), { status: 200 });
    throw new Error('unexpected ' + url); };
  try {
    assert.ok(X.driveOn());
    const L = await X.driveList('FolderTEST0000000000000001'); assert.strictEqual(L[0].name, 'cert.pdf');
    await assert.rejects(X.driveList("x' or '1'='1"));
    const f = await X.driveFile('fileAAAAAAAAAA', 'FolderTEST0000000000000001', 1e6); assert.strictEqual(f.buf.toString(), '%PDF-1.4');
    await assert.rejects(X.driveFile('fileAAAAAAAAAA', 'otherFolder123456', 1e6), /not in folder/);
  } finally { global.fetch = old; ['GDRIVE_CLIENT_ID', 'GDRIVE_CLIENT_SECRET', 'GDRIVE_REFRESH_TOKEN'].forEach((k) => delete process.env[k]); }
});
