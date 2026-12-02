// Self-check: runs the server against a fake Deployer data API.  node test.js
'use strict';
const http = require('http'), assert = require('assert');
const rows = new Map(), b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const mock = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const j = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  assert.equal(req.headers.authorization, 'Bearer dpl_service_test');
  if (req.url.endsWith('/query')) {
    const q = JSON.parse(body).query, m = q.match(/id = '([0-9a-f]{64})'/);
    if (/^CREATE TABLE/.test(q)) return j(200, { results: [{ type: 'empty' }] });
    const r = m && rows.get(m[1]);
    return j(200, { results: [{ type: 'rows', rows: r ? [[r.updated_at, r.data]] : [] }] });
  }
  const b = JSON.parse(body || '{}');
  if (req.method === 'PATCH') { if (!rows.has(b.pk.id)) return j(404, { error: { code: 'row_not_found' } }); rows.set(b.pk.id, { ...rows.get(b.pk.id), ...b.values }); return j(200, { row: {} }); }
  if (req.method === 'POST') { rows.set(b.values.id, b.values); return j(200, { row: b.values }); }
  j(400, {});
});

(async () => {
  await new Promise((r) => mock.listen(0, r));
  const m = `http://127.0.0.1:${mock.address().port}`;
  Object.assign(process.env, { DEPLOYER_URL: m, DEPLOYER_API_KEY: 'dpl_service_test', DEPLOYER_PROJECT_ID: 'p1', PROGRESS_SOURCE_ID: 's1',
    SITE_PASSWORD: 'test-pass', EXPIRES_AT: new Date(Date.now() + 3e5).toISOString() });
  const { server } = require('./server');
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o });
  const tryPw = (pw, ip = '1.1.1.1') => get('/auth/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': ip }, body: new URLSearchParams({ password: pw }) });

  // signed out: password page, API refused, game not served
  let r = await get('/'); assert.equal(r.status, 200); const t = await r.text(); assert.match(t, /current-password/); assert.doesNotMatch(t, /syllabus/);
  assert.equal((await get('/api/me')).status, 401);
  // wrong password refused; 10 wrong tries lock that address out, others are unaffected
  assert.equal((await tryPw('nope')).status, 401);
  for (let i = 0; i < 9; i++) await tryPw('nope');
  assert.equal((await tryPw('test-pass')).status, 429);
  // the right password gets a session
  r = await tryPw('test-pass', '2.2.2.2'); assert.equal(r.status, 302);
  assert.match(r.headers.get('set-cookie'), /Max-Age=34560000/); // 400 days
  const session = r.headers.get('set-cookie').match(/nq_session=([^;]+)/)[1];
  // loading the game renews the sign-in
  assert.match((await get('/', { headers: { cookie: `nq_session=${session}` } })).headers.get('set-cookie') || '', /nq_session=.*Max-Age=34560000/);
  const auth = { headers: { cookie: `nq_session=${session}` } };
  // a tampered cookie is rejected
  assert.equal((await get('/api/me', { headers: { cookie: `nq_session=${session}x` } })).status, 401);
  r = await get('/api/me', auth); assert.equal(r.status, 200); assert.equal((await r.json()).user, 'owner');
  r = await get('/', { headers: { ...auth.headers, 'accept-encoding': 'gzip' } }); assert.equal(r.status, 200); assert.match(await r.text(), /Neuron Quest/);
  // progress: none yet, then insert, then update
  assert.equal((await get('/api/progress', auth)).status, 404);
  const put = (updatedAt, data) => get('/api/progress', { method: 'PUT', headers: { ...auth.headers, 'content-type': 'application/json' }, body: JSON.stringify({ updatedAt, data }) });
  assert.equal((await put(1, '{"a":1}')).status, 200);
  assert.equal((await put(2, '{"a":2}')).status, 200);
  r = await get('/api/progress', auth); assert.deepEqual(await r.json(), { updatedAt: 2, data: '{"a":2}' });
  assert.equal((await put('x', 1)).status, 422);
  // AI proxy: no key set → 503; unknown path → 404
  assert.equal((await get('/api/anthropic/v1/messages', { method: 'POST', ...auth, body: '{}' })).status, 503);
  // takedown: after EXPIRES_AT everything is 410
  process.env.EXPIRES_AT = '2000-01-01T00:00:00Z';
  delete require.cache[require.resolve('./server')];
  const { server: old } = require('./server'); await new Promise((r2) => old.listen(0, r2));
  r = await fetch(`http://127.0.0.1:${old.address().port}/`, auth); assert.equal(r.status, 410); assert.match(await r.text(), /taken down/);
  old.close(); server.close(); mock.close();
  console.log('all server checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
