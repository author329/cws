/* Cloudy Web Services: production server. Zero npm dependencies (Node 18+).
   Serves the site, the public API, and the admin API. See README.md. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./lib/store');
const auth = require('./lib/auth');
const Calc = require('./lib/calc');
const createTrials = require('./lib/trials');

const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const PUBLIC = path.join(__dirname, 'public');
const IS_PROD = process.env.NODE_ENV === 'production';

const db = store.load();

/* ---------- admin account (static login) ----------
   The admin login is fixed: user "admin", password "admin12345" unless ADMIN_USER / ADMIN_PASSWORD are set.
   It is re-applied on every start, so it can never be locked out or changed by accident. */
const STATIC_ADMIN_USER = process.env.ADMIN_USER || 'admin';
const STATIC_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin12345';
if (!db.admin || db.admin.user !== STATIC_ADMIN_USER || !auth.verify(STATIC_ADMIN_PASSWORD, db.admin)) {
  db.admin = { ...auth.hash(STATIC_ADMIN_PASSWORD), ver: ((db.admin && db.admin.ver) || 0) + 1, user: STATIC_ADMIN_USER };
  store.save();
}
console.log('  Admin login: /admin  user: ' + STATIC_ADMIN_USER + (process.env.ADMIN_PASSWORD ? '  (password from ADMIN_PASSWORD)' : '  password: admin12345 (default)'));

/* ---------- helpers ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};
if (IS_PROD) SEC_HEADERS['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';

function send(res, code, body, headers = {}) {
  res.writeHead(code, { ...SEC_HEADERS, ...headers });
  res.end(body);
}
const json = (res, code, obj, h = {}) =>
  send(res, code, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...h });
const fail = (res, code, msg, extra) => json(res, code, { ok: false, error: msg, ...extra });

function ip(req) {
  if (TRUST_PROXY) {
    const x = req.headers['x-forwarded-for'];
    if (x) return x.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0, dead = false;
    const chunks = [];
    req.on('data', (c) => {
      if (dead) return; // keep draining so the client can read our 413
      size += c.length;
      if (size > limit) { dead = true; chunks.length = 0; reject(Object.assign(new Error('Payload too large'), { code: 413 })); }
      else chunks.push(c);
    });
    req.on('end', () => {
      if (dead) return;
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(Object.assign(new Error('Invalid JSON'), { code: 400 })); }
    });
    req.on('error', reject);
  });
}

/* sliding-window rate limiter (in memory; resets on restart, fine for abuse control) */
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr); return false;
}
setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (!v.some((t) => n - t < 3600e3)) hits.delete(k); }, 600e3).unref();

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const digits = (v) => str(v, 20).replace(/\D/g, '');

/* ---------- notifications (optional, env-configured, never block the request) ---------- */
function notify(text, payload) {
  const { WEBHOOK_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = process.env;
  const f = (url, body) =>
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) })
      .then((r) => { if (!r.ok) console.warn('notify failed', r.status); })
      .catch((e) => console.warn('notify error:', e.message));
  if (WEBHOOK_URL) f(WEBHOOK_URL, { text, content: text, ...payload });
  if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID)
    f(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, { chat_id: TELEGRAM_CHAT_ID, text });
}

/* ---------- free-trial sites (client accounts, hosted mini-sites, autosave editor) ---------- */
const T = createTrials({ db, store, send, json, fail, readBody, limited, ip, str, EMAIL, IS_PROD, notify });

/* ---------- public config ---------- */
function publicConfig() {
  const s = db.settings;
  return {
    settings: { siteName: s.siteName, tagline: s.tagline, whatsapp: s.whatsapp, email: s.email, phone: s.phone, address: s.address, hours: s.hours, facebook: s.facebook, linkedin: s.linkedin, usdRate: s.usdRate },
    pricing: db.pricing,
    content: db.content,
    trial: T.cfg(),
  };
}

/* ---------- validators for admin writes ---------- */
const KEY = /^[a-z0-9_-]{1,24}$/;
const num = (v, min, max) => { const n = Number(v); if (!Number.isFinite(n) || n < min || n > max) throw new Error('Number out of range'); return n; };

function cleanPricing(p) {
  if (!p || typeof p !== 'object') throw new Error('Invalid pricing');
  const group = (g, shape) => {
    if (!g || typeof g !== 'object') throw new Error('Invalid group');
    const out = {}; const keys = Object.keys(g);
    if (!keys.length || keys.length > 30) throw new Error('Each price group needs 1–30 options');
    for (const k of keys) {
      if (!KEY.test(k)) throw new Error('Bad option key: ' + k);
      const x = g[k]; const l = str(x.l, 60);
      if (!l) throw new Error('Every option needs a label');
      out[k] = shape(x, l);
    }
    return out;
  };
  return {
    types: group(p.types, (x, l) => ({ l, p: num(x.p, 0, 1e8), d: num(x.d, 0, 365) })),
    perPage: num(p.perPage, 0, 1e7),
    freePages: Math.floor(num(p.freePages, 0, 50)),
    complexity: group(p.complexity, (x, l) => ({ l, m: num(x.m, 1, 5) })),
    features: group(p.features, (x, l) => ({ l, p: num(x.p, 0, 1e8), d: num(x.d, 0, 365) })),
    domain: group(p.domain, (x, l) => ({ l, p: num(x.p, 0, 1e8) })),
    hosting: group(p.hosting, (x, l) => ({ l, p: num(x.p, 0, 1e8) })),
    maint: group(p.maint, (x, l) => ({ l, p: num(x.p, 0, 1e8) })),
  };
}

function cleanContent(c) {
  const arr = (a, max, fn) => { if (!Array.isArray(a) || a.length > max) throw new Error('Invalid list'); return a.map(fn).filter(Boolean); };
  const url = (v) => { v = str(v, 300); return /^https?:\/\//i.test(v) ? v : ''; };
  return {
    plans: arr(c.plans, 6, (x) => str(x.n, 40) && { n: str(x.n, 40), p: str(x.p, 40), f: arr(x.f || [], 12, (f) => str(f, 100)), hot: !!x.hot }),
    projects: arr(c.projects, 24, (x) => str(x.n, 80) && { n: str(x.n, 80), c: str(x.c, 60), u: url(x.u), s: !!x.s }),
    reviews: arr(c.reviews, 24, (x) => str(x.q, 400) && { q: str(x.q, 400), n: str(x.n, 60), r: str(x.r, 60) }),
    faq: arr(c.faq, 30, (x) => str(x.q, 200) && str(x.a, 1200) && { q: str(x.q, 200), a: str(x.a, 1200) }),
  };
}

function cleanSettings(s) {
  const url = (v) => { v = str(v, 300); return !v || /^https?:\/\//i.test(v) ? v : ''; };
  const email = str(s.email, 120);
  if (email && !EMAIL.test(email)) throw new Error('Invalid contact email');
  return {
    siteName: str(s.siteName, 60) || 'Cloudy Web Services',
    tagline: str(s.tagline, 120),
    whatsapp: digits(s.whatsapp),
    email,
    phone: str(s.phone, 30),
    address: str(s.address, 160),
    hours: str(s.hours, 100),
    facebook: url(s.facebook),
    linkedin: url(s.linkedin),
    siteUrl: url(s.siteUrl).replace(/\/+$/, ''),
    usdRate: num(s.usdRate, 0.0001, 1),
  };
}

/* ---------- API ---------- */
const STATUSES = ['new', 'contacted', 'proposal', 'won', 'lost', 'spam'];
const csvCell = (v) => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };

async function api(req, res, url) {
  const route = req.method + ' ' + url.pathname;
  if (url.pathname.startsWith('/api/trial/') || url.pathname.startsWith('/api/client/')) return T.clientApi(req, res, url);

  /* ----- public ----- */
  if (route === 'GET /api/config') return json(res, 200, publicConfig(), { 'Cache-Control': 'no-cache' });

  if (route === 'POST /api/quote') {
    if (limited('q:' + ip(req), 5, 3600e3)) return fail(res, 429, 'Too many requests. Please try again later or contact us on WhatsApp.');
    const b = await readBody(req);
    if (str(b.website, 100)) return json(res, 200, { ok: true, id: 'CWS-OK' }); // honeypot: pretend success
    const name = str(b.name, 80), email = str(b.email, 120), phone = str(b.phone, 30), msg = str(b.msg, 3000);
    const errors = {};
    if (name.length < 2) errors.name = 'Please enter your name';
    if (!EMAIL.test(email)) errors.email = 'Enter a valid email';
    if (msg.length < 10) errors.msg = 'Tell us a little more (10+ characters)';
    if (Object.keys(errors).length) return fail(res, 422, 'Please fix the highlighted fields', { errors });
    let est = null;
    if (b.est) { try { est = Calc.estimate(db.pricing, b.est); } catch { /* ignore bad estimate, keep the lead */ } }
    db.counter++;
    const id = 'CWS-' + new Date().getFullYear() + '-' + String(db.counter).padStart(4, '0');
    const q = { id, at: new Date().toISOString(), name, email, phone, msg, status: 'new', note: '', estimate: est && { ...est, pricedAt: new Date().toISOString() }, ip: ip(req) };
    db.quotes.unshift(q);
    await store.save();
    const e = q.estimate;
    notify(`New quote ${id}\n${name} <${email}>${phone ? ' ' + phone : ''}\n${msg.slice(0, 500)}${e ? `\nEstimate: ৳${e.oneTime.toLocaleString('en-US')} (+৳${e.monthly}/mo), ~${e.days} days` : ''}`, { quote: q });
    return json(res, 201, { ok: true, id });
  }

  if (route === 'POST /api/subscribe') {
    if (limited('s:' + ip(req), 5, 3600e3)) return fail(res, 429, 'Too many requests');
    const b = await readBody(req);
    if (str(b.website, 100)) return json(res, 200, { ok: true });
    const email = str(b.email, 120).toLowerCase();
    if (!EMAIL.test(email)) return fail(res, 422, 'Enter a valid email');
    if (!db.subscribers.some((s) => s.email === email)) { db.subscribers.unshift({ email, at: new Date().toISOString() }); await store.save(); }
    return json(res, 200, { ok: true });
  }

  /* ----- admin auth ----- */
  if (route === 'POST /api/admin/login') {
    if (limited('l:' + ip(req), 8, 15 * 60e3)) return fail(res, 429, 'Too many attempts. Try again in 15 minutes.');
    const b = await readBody(req);
    const okUser = typeof b.user === 'string' && b.user === db.admin.user;
    const okPw = typeof b.password === 'string' && auth.verify(b.password, db.admin); // always run scrypt: constant-ish time
    if (!(okUser && okPw)) return fail(res, 401, 'Wrong username or password');
    const secure = IS_PROD || req.headers['x-forwarded-proto'] === 'https';
    return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookieHeader(auth.makeToken(db.secret, db.admin.ver), secure) });
  }

  if (!url.pathname.startsWith('/api/admin/')) return fail(res, 404, 'Not found');

  const sess = auth.readToken(db.secret, auth.parseCookies(req.headers.cookie)[auth.COOKIE], db.admin.ver);
  if (route === 'GET /api/admin/me') return json(res, sess ? 200 : 401, { ok: !!sess, user: sess ? db.admin.user : undefined });
  if (!sess) return fail(res, 401, 'Not signed in');
  if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'cws-admin') return fail(res, 403, 'Bad request origin'); // CSRF guard

  if (await T.adminApi(req, res, url, route)) return;

  if (route === 'POST /api/admin/logout') return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookieHeader('', false, true) });

  if (route === 'GET /api/admin/state') {
    const q = db.quotes;
    const month = new Date().toISOString().slice(0, 7);
    return json(res, 200, {
      ok: true,
      settings: db.settings, pricing: db.pricing, content: db.content,
      quotes: q, subscribers: db.subscribers,
      stats: {
        total: q.length, fresh: q.filter((x) => x.status === 'new').length, won: q.filter((x) => x.status === 'won').length,
        thisMonth: q.filter((x) => x.at.startsWith(month)).length, subscribers: db.subscribers.length,
        pipeline: q.filter((x) => ['new', 'contacted', 'proposal'].includes(x.status)).reduce((s, x) => s + (x.estimate ? x.estimate.oneTime : 0), 0),
        wonValue: q.filter((x) => x.status === 'won').reduce((s, x) => s + (x.estimate ? x.estimate.oneTime : 0), 0),
        trials: T.stats(),
      },
    });
  }

  let m;
  if ((m = url.pathname.match(/^\/api\/admin\/quotes\/([\w-]+)$/))) {
    const i = db.quotes.findIndex((x) => x.id === m[1]);
    if (i < 0) return fail(res, 404, 'Quote not found');
    if (req.method === 'PATCH') {
      const b = await readBody(req);
      if (b.status !== undefined) { if (!STATUSES.includes(b.status)) return fail(res, 422, 'Bad status'); db.quotes[i].status = b.status; }
      if (b.note !== undefined) db.quotes[i].note = str(b.note, 2000);
      await store.save();
      return json(res, 200, { ok: true, quote: db.quotes[i] });
    }
    if (req.method === 'DELETE') { db.quotes.splice(i, 1); await store.save(); return json(res, 200, { ok: true }); }
  }

  if (route === 'DELETE /api/admin/subscribers') {
    const b = await readBody(req); const n = db.subscribers.length;
    db.subscribers = db.subscribers.filter((s) => s.email !== str(b.email, 120).toLowerCase());
    await store.save(); return json(res, 200, { ok: true, removed: n - db.subscribers.length });
  }

  if (route === 'PUT /api/admin/pricing') { db.pricing = cleanPricing(await readBody(req)); await store.save(); return json(res, 200, { ok: true }); }
  if (route === 'PUT /api/admin/content') { db.content = cleanContent(await readBody(req)); await store.save(); return json(res, 200, { ok: true }); }
  if (route === 'PUT /api/admin/settings') { db.settings = cleanSettings(await readBody(req)); await store.save(); return json(res, 200, { ok: true }); }

  if (route === 'POST /api/admin/password') return fail(res, 403, 'The admin login is fixed. Set ADMIN_USER / ADMIN_PASSWORD on the server to change it.');

  if (route === 'GET /api/admin/export/quotes.csv' || route === 'GET /api/admin/export/subscribers.csv') {
    const isQ = url.pathname.includes('quotes');
    const rows = isQ
      ? [['id', 'date', 'status', 'name', 'email', 'phone', 'message', 'estimate_bdt', 'monthly_bdt', 'days', 'note'],
        ...db.quotes.map((q) => [q.id, q.at, q.status, q.name, q.email, q.phone, q.msg, q.estimate?.oneTime ?? '', q.estimate?.monthly ?? '', q.estimate?.days ?? '', q.note])]
      : [['email', 'date'], ...db.subscribers.map((s) => [s.email, s.at])];
    return send(res, 200, '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n'), {
      'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${isQ ? 'quotes' : 'subscribers'}-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store',
    });
  }

  if (route === 'GET /api/admin/backup') {
    const copy = { ...db, secret: undefined, admin: undefined, clients: (db.clients || []).map(({ pw, ...c }) => c) }; // never export password hashes
    return send(res, 200, JSON.stringify(copy, null, 2), { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="cws-backup-${new Date().toISOString().slice(0, 10)}.json"`, 'Cache-Control': 'no-store' });
  }

  return fail(res, 404, 'Not found');
}

/* ---------- static ---------- */
function baseUrl(req) {
  if (db.settings.siteUrl) return db.settings.siteUrl;
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return proto + '://' + (req.headers.host || 'localhost');
}

function renderIndex(req) {
  const s = db.settings, base = baseUrl(req);
  const ld = {
    '@context': 'https://schema.org', '@type': 'ProfessionalService', name: s.siteName, url: base, description: s.tagline,
    ...(s.email && { email: s.email }), ...(s.phone && { telephone: s.phone }),
    address: { '@type': 'PostalAddress', addressLocality: s.address },
    areaServed: ['BD', 'Worldwide'],
    sameAs: [s.facebook, s.linkedin].filter(Boolean),
  };
  const faq = db.content.faq.length && {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: db.content.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
  const tag = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
  return fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8')
    .replace('<!--JSONLD-->', tag(ld) + (faq ? tag(faq) : ''))
    .replace(/__BASE__/g, base);
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/robots.txt')
    return send(res, 200, `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /s/\nSitemap: ${baseUrl(req)}/sitemap.xml\n`, { 'Content-Type': MIME['.txt'] });
  if (p === '/sitemap.xml')
    return send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${baseUrl(req)}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url></urlset>\n`, { 'Content-Type': MIME['.xml'] });
  if (p === '/js/calc-core.js') return send(res, 200, fs.readFileSync(path.join(__dirname, 'lib', 'calc.js')), { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-cache' });
  if (p === '/' || p === '/index.html') return send(res, 200, renderIndex(req), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
  if (p === '/admin' || p === '/admin/') p = '/admin/index.html';
  if (p === '/start' || p === '/start/') p = '/start/index.html';

  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      return send(res, 404, fs.readFileSync(path.join(PUBLIC, '404.html')), { 'Content-Type': MIME['.html'] });
    }
    const ext = path.extname(file).toLowerCase();
    const extra = p.startsWith('/admin/') ? { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' } : { 'Cache-Control': 'no-cache' };
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size, ...extra });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

/* ---------- server ---------- */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const GETISH = req.method === 'GET' || req.method === 'HEAD';
    const mainUrl = () => db.settings.siteUrl || (req.headers['x-forwarded-proto'] || 'http') + '://' + (T.baseDomain() || req.headers.host);
    const hs = T.hostSlug(req); // <slug>.yourdomain.com  =>  a client's trial site
    if (hs) {
      if (req.method === 'POST' && url.pathname === '/_form/' + hs) return await T.formPost(req, res, hs, mainUrl(), true);
      if (GETISH && (url.pathname === '/' || url.pathname === '/index.html')) return T.serveSite(req, res, hs, mainUrl(), true);
      return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    let sm;
    if (GETISH && (sm = url.pathname.match(/^\/s\/([a-z0-9-]{3,30})\/?$/))) return T.serveSite(req, res, sm[1], baseUrl(req), false);
    if (req.method === 'POST' && (sm = url.pathname.match(/^\/_form\/([a-z0-9-]{3,30})$/))) return await T.formPost(req, res, sm[1], baseUrl(req), false);
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return serveStatic(req, res, url);
  } catch (e) {
    if (e.status) return fail(res, e.status, e.message);
    if (e.code === 413 || e.code === 400) return fail(res, e.code, e.message);
    if (/Number out of range|Invalid|Bad |Every option|Each price|needs/.test(e.message)) return fail(res, 422, e.message);
    console.error(e);
    if (!res.headersSent) fail(res, 500, 'Server error');
  }
});
server.requestTimeout = 15000;
server.headersTimeout = 10000;

if (require.main === module) {
  server.listen(PORT, HOST, () => console.log(`CWS running at http://localhost:${PORT}  (admin: /admin)`));
  const stop = () => server.close(() => store.save().then(() => process.exit(0)));
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
module.exports = { server };
