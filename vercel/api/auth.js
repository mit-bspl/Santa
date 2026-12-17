// Password-based session authentication for /admin (Vercel serverless function).
//   GET    /api/auth -> { ok: true|false }
//   POST   /api/auth -> { password } -> sets HttpOnly signed cookie
//   DELETE /api/auth -> clears session cookie
import crypto from 'node:crypto';

const PASSWORD = process.env.ADMIN_PASSWORD || 'BeyonData@123';
const SECRET = process.env.AUTH_SECRET || PASSWORD + '-santa-session';
const COOKIE = 'santa_admin';
const TTL_MS = 12 * 60 * 60 * 1000;

const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
});

const sha = (s) => crypto.createHash('sha256').update(String(s || '')).digest();
const sign = (exp) => crypto.createHmac('sha256', SECRET).update(String(exp)).digest('hex');

function parseCookie(header, name) {
  const m = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(header || '');
  return m ? decodeURIComponent(m[1]) : '';
}

function isValidToken(token) {
  const [expStr, sig] = String(token || '').split('.');
  const exp = Number(expStr);
  if (!exp || !sig || Date.now() > exp) return false;
  const expected = sign(exp);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function cookieHeader(request, value, maxAgeSec) {
  const isHttps = new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
  return `${COOKIE}=${encodeURIComponent(value)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${isHttps ? '; Secure' : ''}`;
}

export async function GET(request) {
  const token = parseCookie(request.headers.get('cookie'), COOKIE);
  return json({ ok: isValidToken(token) });
}

export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch {}
  const pass = String(body.password || '');
  if (!pass || !crypto.timingSafeEqual(sha(pass), sha(PASSWORD))) {
    return json({ ok: false, error: 'Incorrect password' }, 401);
  }
  const exp = Date.now() + TTL_MS;
  const token = `${exp}.${sign(exp)}`;
  return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader(request, token, Math.floor(TTL_MS / 1000)) });
}

export async function DELETE(request) {
  return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader(request, '', 0) });
}
