// Neuron Quest server: serves the game behind a site password, keeps progress in the Deployer project's MariaDB,
// proxies the AI tutor with the server-held Claude key, and takes itself down at EXPIRES_AT.
// No dependencies: Node 18+ (global fetch).
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');

const env = process.env;
const PORT = Number(env.PORT) || 3000;
const EXPIRES_AT = Date.parse(env.EXPIRES_AT || '2026-12-03T14:00:00+08:00');
const PASSWORD = env.SITE_PASSWORD || '';
const AUTH_OFF = env.AUTH_DISABLED === '1'; // local testing only
// Sessions are signed with a secret derived from the password: changing the password signs everyone out.
const SECRET = env.SESSION_SECRET || crypto.createHash('sha256').update('neuron-quest-session:' + PASSWORD).digest('hex');
const OWNER = 'owner'; // one person uses this site, so progress lives in one row
const DEPLOYER = (env.DEPLOYER_URL || '').replace(/\/+$/, '').replace(/(\/v1)?$/, '/v1');
const TABLE = 'nq_progress';
const MAX_BODY = 8e6;

const INDEX = fs.readFileSync(path.join(__dirname, 'index.html'));
const INDEX_GZ = zlib.gzipSync(INDEX);

// ---------- small helpers ----------
const page = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0f1220;color:#e8ebff;font:16px/1.5 system-ui,sans-serif">
<main style="max-width:420px;padding:24px;text-align:center">${body}</main></body></html>`;
const btn = (href, label) => `<a href="${href}" style="display:inline-block;margin-top:12px;padding:10px 18px;border-radius:10px;background:#7c9cff;color:#0b0e1a;font-weight:700;text-decoration:none">${label}</a>`;
function send(res, status, body, type = 'application/json', extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const html = (res, status, body, extra) => send(res, status, body, 'text/html; charset=utf-8', extra);
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
const b64u = (s) => Buffer.from(s).toString('base64url');
const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookie = (name, value, maxAge) => `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
// Stay signed in: 400 days (Chrome's cookie maximum), renewed on every page load, so each device asks only once.
const SESSION_DAYS = 400;
const sessionCookie = () => { const payload = b64u(JSON.stringify({ exp: Date.now() + SESSION_DAYS * 864e5 })); return cookie('nq_session', `${payload}.${sign(payload)}`, SESSION_DAYS * 86400); };

function sessionUser(req) {
  if (AUTH_OFF) return OWNER;
  const v = cookies(req).nq_session || '', i = v.lastIndexOf('.');
  if (!PASSWORD || i < 0 || !safeEq(sign(v.slice(0, i)), v.slice(i + 1))) return null;
  try { const s = JSON.parse(Buffer.from(v.slice(0, i), 'base64url').toString()); return s.exp > Date.now() ? OWNER : null; } catch { return null; }
}
function readBody(req) {
  return new Promise((ok, bad) => {
    const chunks = []; let n = 0;
    req.on('data', (d) => { n += d.length; if (n > MAX_BODY) { bad(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } else chunks.push(d); });
    req.on('end', () => ok(Buffer.concat(chunks))); req.on('error', bad);
  });
}

// ---------- progress in Deployer's MariaDB (data API with the app's own service key) ----------
async function deployer(method, p, body) {
  const r = await fetch(`${DEPLOYER}/projects/${env.DEPLOYER_PROJECT_ID}/data-sources/${env.PROGRESS_SOURCE_ID}${p}`, {
    method, headers: { Authorization: `Bearer ${env.DEPLOYER_API_KEY}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Deployer ${r.status} ${data.error?.code || ''}`), { status: r.status, code: data.error?.code });
  return data;
}
const sql = async (query) => { const r = await deployer('POST', '/query', { query, max_rows: 1, timeout_seconds: 15 }); const e = r.results?.find((x) => x.type === 'error'); if (e) throw new Error('SQL: ' + (e.error || e.message || 'failed')); return r.results; };
const progressReady = () => !!(env.DEPLOYER_API_KEY && env.DEPLOYER_PROJECT_ID && env.PROGRESS_SOURCE_ID && DEPLOYER);
let tableReady = null;
const ensureTable = () => (tableReady ??= sql(`CREATE TABLE IF NOT EXISTS ${TABLE} (id CHAR(64) PRIMARY KEY, updated_at BIGINT NOT NULL, data LONGTEXT NOT NULL)`).catch((e) => { tableReady = null; throw e; }));
// The row id is a hash: hex only, so it is safe inside the SQL text.
const rowId = (who) => crypto.createHash('sha256').update(who).digest('hex');
async function getProgress(email) {
  await ensureTable();
  const [res] = await sql(`SELECT updated_at, data FROM ${TABLE} WHERE id = '${rowId(email)}'`);
  const row = res?.rows?.[0];
  return row ? { updatedAt: Number(row[0]), data: row[1] } : null;
}
async function putProgress(email, updatedAt, data) {
  await ensureTable();
  const id = rowId(email), values = { updated_at: updatedAt, data };
  try { await deployer('PATCH', `/tables/${TABLE}/rows`, { pk: { id }, values }); }
  catch (e) { if (e.code !== 'row_not_found' && e.status !== 404) throw e; await deployer('POST', `/tables/${TABLE}/rows`, { values: { id, ...values } }); }
}

// ---------- AI proxy: the browser's Claude SDK points at /api/anthropic; the key is added here ----------
const AI = {
  anthropic: { key: env.ANTHROPIC_API_KEY, base: 'https://api.anthropic.com', paths: ['/v1/messages'], auth: (k) => ({ 'x-api-key': k }), pass: ['anthropic-version', 'anthropic-beta'] },
};
async function proxy(req, res, name, rest) {
  const p = AI[name];
  if (!p.key) return send(res, 503, { error: { type: 'not_configured', message: `No ${name} key is set on the server` } });
  if (req.method !== 'POST' || !p.paths.includes(rest)) return send(res, 404, { error: { type: 'not_found' } });
  const headers = { 'content-type': 'application/json', ...p.auth(p.key) };
  for (const hname of p.pass) if (req.headers[hname]) headers[hname] = req.headers[hname];
  const upstream = await fetch(p.base + rest, { method: 'POST', headers, body: await readBody(req) });
  res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' });
  if (upstream.body) for await (const chunk of upstream.body) res.write(chunk); // streams the reply as it arrives
  res.end();
}

// ---------- site password ----------
// A form Chrome can save (autocomplete="current-password"), so each device asks only once.
const loginPage = (msg = '') => page('Neuron Quest', `<h1>🧠 Neuron Quest</h1><p>CEG2003 study game. Enter the site password.</p>
<form method="post" action="/auth/login" style="display:grid;gap:10px;margin-top:12px">
<input type="text" name="username" value="neuron-quest" autocomplete="username" hidden>
<input type="password" name="password" autocomplete="current-password" required autofocus aria-label="Password" placeholder="Password"
 style="font:inherit;padding:10px 12px;border-radius:10px;border:1px solid #2f3760;background:#0c0f1c;color:#e8ebff">
<button style="font:inherit;font-weight:700;padding:10px;border-radius:10px;border:0;background:#7c9cff;color:#0b0e1a;cursor:pointer">Open the game</button></form>
${msg ? `<p style="color:#ff8f8f">${msg}</p>` : ''}`);
// Brute-force brake: 10 wrong tries per address, then 15 minutes of refusals. ponytail: in-memory, resets on restart.
const tries = new Map();
const clientIp = (req) => String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
async function login(req, res) {
  if (!PASSWORD) return html(res, 503, page('Not set up', '<h1>Not set up yet</h1><p>Add SITE_PASSWORD to the app\'s environment variables in Deployer, then redeploy.</p>'));
  if (req.method !== 'POST') return html(res, 200, loginPage());
  const ip = clientIp(req), t = tries.get(ip);
  if (t && t.n >= 10 && Date.now() - t.at < 15 * 6e4) return html(res, 429, loginPage('Too many wrong passwords. Try again in 15 minutes.'));
  const given = new URLSearchParams((await readBody(req)).toString()).get('password') || '';
  // compare hashes so the comparison takes the same time whatever the input length
  const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
  if (!safeEq(hash(given), hash(PASSWORD))) {
    tries.set(ip, { n: (t && Date.now() - t.at < 15 * 6e4 ? t.n : 0) + 1, at: Date.now() });
    return html(res, 401, loginPage('Wrong password.'));
  }
  tries.delete(ip);
  send(res, 302, '', 'text/plain', { Location: '/', 'Set-Cookie': sessionCookie() });
}

// ---------- routes ----------
async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), p = url.pathname;
  if (p === '/healthz') return send(res, 200, { ok: true, expired: Date.now() >= EXPIRES_AT });
  // Scheduled takedown: after EXPIRES_AT nothing but this notice is served.
  if (Date.now() >= EXPIRES_AT) return html(res, 410, page('Taken down', `<h1>Neuron Quest has been taken down</h1><p>This site closed on ${new Date(EXPIRES_AT).toLocaleString('en-SG', { timeZone: 'Asia/Singapore', dateStyle: 'long', timeStyle: 'short' })} (Singapore time).</p>`));
  if (p === '/auth/login') return login(req, res);
  if (p === '/auth/logout') return html(res, 200, page('Signed out', `<h1>Signed out</h1>${btn('/auth/login', 'Sign in again')}`), { 'Set-Cookie': cookie('nq_session', '', 0) });

  const user = sessionUser(req);
  if (!user) {
    if (p.startsWith('/api/')) return send(res, 401, { error: { type: 'signed_out', message: 'Sign in again' } });
    return PASSWORD ? html(res, 200, loginPage()) : login(req, res);
  }
  if (p === '/' || p === '/index.html') {
    const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    // every game load renews the 400-day sign-in
    const renew = AUTH_OFF ? {} : { 'Set-Cookie': sessionCookie() };
    return send(res, 200, gz ? INDEX_GZ : INDEX, 'text/html; charset=utf-8', gz ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', ...renew } : renew);
  }
  if (p === '/api/me') return send(res, 200, { user, ai: { anthropic: !!AI.anthropic.key }, sync: progressReady(), expiresAt: EXPIRES_AT });
  if (p === '/api/progress') {
    if (!progressReady()) return send(res, 503, { error: { type: 'sync_not_configured' } });
    if (req.method === 'GET') { const row = await getProgress(user); return row ? send(res, 200, row) : send(res, 404, { error: { type: 'none_yet' } }); }
    if (req.method === 'PUT') {
      const { updatedAt, data } = JSON.parse((await readBody(req)).toString() || '{}');
      if (!Number.isFinite(updatedAt) || typeof data !== 'string') return send(res, 422, { error: { type: 'bad_body' } });
      await putProgress(user, Math.round(updatedAt), data);
      return send(res, 200, { ok: true });
    }
    return send(res, 405, { error: { type: 'method' } });
  }
  const m = p.match(/^\/api\/(anthropic)(\/.*)$/);
  if (m) return proxy(req, res, m[1], m[2]);
  send(res, 404, 'Not found', 'text/plain');
}

const server = http.createServer((req, res) => handle(req, res).catch((e) => {
  console.error(e);
  if (!res.headersSent) send(res, e.status === 413 ? 413 : 502, { error: { type: 'server_error', message: e.message } }); else res.end();
}));
if (require.main === module) server.listen(PORT, () => console.log(`Neuron Quest on :${PORT}, takes itself down at ${new Date(EXPIRES_AT).toISOString()}`));
module.exports = { server, sign };
