/* Admin auth: scrypt password hashing, HMAC-signed session cookie, CSRF header check. */
const crypto = require('crypto');

const COOKIE = 'cws_admin';
const TTL = 1000 * 60 * 60 * 12; // 12h

function hash(password, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, h };
}

function verify(password, rec) {
  if (!rec) return false;
  const a = Buffer.from(crypto.scryptSync(password, rec.salt, 64).toString('hex'));
  const b = Buffer.from(rec.h);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const sign = (secret, v) => crypto.createHmac('sha256', secret).update(v).digest('base64url');

function makeToken(secret, ver) {
  const body = Buffer.from(JSON.stringify({ exp: Date.now() + TTL, ver })).toString('base64url');
  return body + '.' + sign(secret, body);
}

function readToken(secret, token, ver) {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const good = sign(secret, body);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (p.exp < Date.now() || p.ver !== ver) return null; // ver bumps on password change => all sessions die
    return p;
  } catch {
    return null;
  }
}

function parseCookies(h) {
  const o = {};
  (h || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return o;
}

function cookieHeader(token, secure, clear) {
  return [
    COOKIE + '=' + (clear ? '' : token),
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    clear ? 'Max-Age=0' : 'Max-Age=' + TTL / 1000,
    secure ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ');
}

module.exports = { COOKIE, hash, verify, makeToken, readToken, parseCookies, cookieHeader };
