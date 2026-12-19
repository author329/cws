/* Free-trial sites: client accounts, hosted mini-sites (slug.yourdomain.com or /s/slug), autosaving editor API,
   WordPress import (REST, read-only, SSRF-safe), form inbox, and admin controls.
   Client-written HTML/CSS/JS is served sandboxed (opaque origin) and is NEVER executed server-side: no PHP/Node runs. */
const crypto = require('crypto');
const dns = require('dns');
const net = require('net');
const http = require('http');
const https = require('https');
const auth = require('./auth');
const templates = require('./templates');

const COOKIE = 'cws_client';
const TTL = 7 * 24 * 3600e3;
const SLUG = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;
const RESERVED = new Set(['www', 'admin', 'api', 'app', 'start', 'mail', 'ftp', 'static', 'assets', 'cdn', 'blog', 'shop', 'support', 'help', 'login', 'register', 'dashboard', 'panel', 'cws', 'cloudy', 'test', 'dev', 'staging', 'status', 'smtp', 'webmail', 'ns1', 'ns2', 'localhost', 'root', 'billing', 'secure', 'account']);
const LIMITS = { html: 200e3, css: 100e3, js: 100e3 };
const DEFAULTS = { enabled: true, days: 14, maxSites: 1, domain: '' };
const SITE_CSP = "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads; frame-ancestors 'self'";
const DAY = 86400e3;

class Bad extends Error { constructor(m, status = 422) { super(m); this.status = status; } }
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rid = (p) => p + '_' + crypto.randomBytes(4).toString('hex');
const sig = (secret, v) => crypto.createHmac('sha256', secret + ':client').update(v).digest('base64url');

/* ---------- WordPress fetching: public IPs only, std ports, re-validated redirects ---------- */
function privateIp(ip) {
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
  }
  if (net.isIPv6(ip)) { const l = ip.toLowerCase(); return l === '::' || l === '::1' || /^f[cd]/.test(l) || /^fe[89ab]/.test(l) || l.startsWith('ff'); }
  return true;
}
function safeLookup(host, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  dns.lookup(host, { all: true, family: opts.family || 0 }, (err, addrs) => {
    if (err) return cb(err);
    const ok = addrs.filter((a) => !privateIp(a.address));
    if (!ok.length) return cb(new Bad('That address is not allowed'));
    if (opts.all) return cb(null, ok);
    cb(null, ok[0].address, ok[0].family);
  });
}
function safeGet(u, depth = 0) {
  return new Promise((resolve, reject) => {
    let url;
    try { url = new URL(u); } catch { return reject(new Bad('That is not a valid URL')); }
    if (!/^https?:$/.test(url.protocol)) return reject(new Bad('Only http(s) URLs are allowed'));
    if (url.port && !['80', '443'].includes(url.port)) return reject(new Bad('Only standard ports (80/443) are allowed'));
    const lit = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(lit) && privateIp(lit)) return reject(new Bad('That address is not allowed'));
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(url, { method: 'GET', timeout: 8000, lookup: safeLookup, headers: { 'User-Agent': 'CWS-WordPressSync/1.0', Accept: 'application/json' } }, (r) => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location) {
        r.resume();
        if (depth >= 3) return reject(new Bad('Too many redirects'));
        return safeGet(new URL(r.headers.location, url).href, depth + 1).then(resolve, reject);
      }
      if (r.statusCode !== 200) { r.resume(); return reject(new Bad('That site answered with HTTP ' + r.statusCode + '. Is the WordPress REST API enabled?')); }
      let size = 0; const chunks = [];
      r.on('data', (c) => { size += c.length; if (size > 1.5e6) { req.destroy(); reject(new Bad('Response too large')); } else chunks.push(c); });
      r.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      r.on('error', reject);
    });
    req.on('timeout', () => { req.destroy(); reject(new Bad('That site took too long to answer')); });
    req.on('error', (e) => reject(e instanceof Bad ? e : new Bad('Could not reach that site (' + (e.code || e.message) + ')')));
    req.end();
  });
}
const decode = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&(amp|lt|gt|quot|apos|nbsp|hellip);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…' }[n])).replace(/\s+/g, ' ').trim();
const httpUrl = (v) => (/^https?:\/\//i.test(String(v || '')) ? String(v).slice(0, 500) : '');

function normalizeWpUrl(v) {
  v = String(v || '').trim();
  if (!v) throw new Bad('Enter your WordPress site address');
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  let u; try { u = new URL(v); } catch { throw new Bad('That is not a valid address'); }
  return u.origin;
}
async function wpPull(origin) {
  let name = '';
  try { name = decode(JSON.parse(await safeGet(origin + '/wp-json/')).name); } catch (e) { if (e instanceof Bad && /not allowed|valid|Only/.test(e.message)) throw e; }
  let list;
  try { list = JSON.parse(await safeGet(origin + '/wp-json/wp/v2/posts?per_page=6&_embed=wp:featuredmedia')); }
  catch (e) { if (e instanceof Bad) throw e; throw new Bad('That site did not return WordPress posts'); }
  if (!Array.isArray(list)) throw new Bad('That site did not return WordPress posts');
  const posts = list.slice(0, 6).map((p) => ({
    t: decode(p.title && p.title.rendered).slice(0, 160),
    x: decode(p.excerpt && p.excerpt.rendered).slice(0, 220),
    u: httpUrl(p.link), d: String(p.date || '').slice(0, 10),
    i: httpUrl(p._embedded && p._embedded['wp:featuredmedia'] && p._embedded['wp:featuredmedia'][0] && p._embedded['wp:featuredmedia'][0].source_url),
  })).filter((p) => p.t);
  return { url: origin, name: name || origin.replace(/^https?:\/\//, ''), posts, at: new Date().toISOString() };
}
function wpBlock(wp) {
  if (!wp || !wp.posts.length) return '<p><em>No WordPress posts found yet.</em></p>';
  const css = '<style>.wp-posts{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px}.wp-post{border:1px solid rgba(128,128,128,.25);border-radius:14px;overflow:hidden;padding-bottom:14px}.wp-post img{width:100%;height:150px;object-fit:cover;display:block}.wp-post h3,.wp-post p,.wp-post time{margin:10px 14px 0}.wp-post time{font-size:.8rem;opacity:.6;display:block}</style>';
  return css + '<div class="wp-posts">' + wp.posts.map((p) => `<article class="wp-post">${p.i ? `<img src="${esc(p.i)}" alt="" loading="lazy">` : ''}<h3>${p.u ? `<a href="${esc(p.u)}" target="_blank" rel="noopener">${esc(p.t)}</a>` : esc(p.t)}</h3>${p.x ? `<p>${esc(p.x)}</p>` : ''}${p.d ? `<time>${esc(p.d)}</time>` : ''}</article>`).join('') + '</div>';
}

/* ---------- factory ---------- */
module.exports = function createTrials(ctx) {
  const { db, store, send, json, fail, readBody, limited, ip, str, EMAIL, IS_PROD, notify } = ctx;
  db.clients = db.clients || [];
  db.sites = db.sites || [];
  db.trial = { ...DEFAULTS, ...(db.trial || {}) };
  const DUMMY = auth.hash('not-a-real-password');
  const SITE_HEADERS = { 'Content-Security-Policy': SITE_CSP, 'X-Frame-Options': 'SAMEORIGIN', 'Cache-Control': 'no-cache', 'Referrer-Policy': 'no-referrer-when-downgrade' };
  let viewsDirty = false;

  /* --- domain / urls --- */
  function baseDomain() {
    const d = String(db.trial.domain || process.env.SITE_DOMAIN || '').toLowerCase().trim();
    if (d) return d.replace(/^https?:\/\//, '').replace(/^\*\./, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
    try { return new URL(db.settings.siteUrl).hostname.replace(/^www\./, ''); } catch { return ''; }
  }
  function hostSlug(req) {
    const h = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
    const b = baseDomain();
    if (!b || !h.endsWith('.' + b)) return null;
    const s = h.slice(0, -b.length - 1);
    return SLUG.test(s) && !RESERVED.has(s) ? s : null;
  }
  const proto = () => (/^https:/i.test(db.settings.siteUrl || '') || IS_PROD ? 'https' : 'http');
  const siteUrl = (s) => (baseDomain() ? `${proto()}://${s.slug}.${baseDomain()}` : '');
  const statusOf = (s) => (s.status === 'suspended' ? 'suspended' : s.plan === 'trial' && new Date(s.expiresAt).getTime() < Date.now() ? 'expired' : 'active');
  const daysLeft = (s) => (s.plan === 'trial' ? Math.max(0, Math.ceil((new Date(s.expiresAt).getTime() - Date.now()) / DAY)) : null);

  const summary = (s) => ({
    id: s.id, slug: s.slug, title: s.title, plan: s.plan, status: statusOf(s), expiresAt: s.expiresAt, daysLeft: daysLeft(s), views: s.views || 0,
    template: s.template, createdAt: s.createdAt, updatedAt: s.updatedAt, url: siteUrl(s), path: '/s/' + s.slug,
    wp: s.wp ? { url: s.wp.url, name: s.wp.name, at: s.wp.at, count: s.wp.posts.length } : null, submissions: (s.submissions || []).length,
  });

  /* --- slugs --- */
  function slugError(slug, exceptId) {
    if (typeof slug !== 'string') return 'Choose a site name';
    if (!SLUG.test(slug) || slug.includes('--')) return 'Use 3–30 letters, numbers or single hyphens (no spaces), starting and ending with a letter or number';
    if (RESERVED.has(slug)) return 'That name is reserved. Please pick another';
    if (db.sites.some((s) => s.slug === slug && s.id !== exceptId)) return 'That name is already taken';
    return '';
  }

  function createSite(client, { slug, title, template, days, plan }) {
    slug = String(slug || '').toLowerCase().trim();
    const err = slugError(slug); if (err) throw new Bad(err);
    const t = templates[template] ? template : 'business';
    title = str(title, 80) || slug;
    const fill = (x) => x.replace(/\{\{title\}\}/g, esc(title)).replace(/\{\{slug\}\}/g, slug);
    const now = new Date();
    const s = {
      id: rid('st'), clientId: client.id, slug, title, template: t, plan: plan || 'trial', status: 'active',
      html: fill(templates[t].html), css: templates[t].css, js: fill(templates[t].js),
      createdAt: now.toISOString(), updatedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + (days || db.trial.days) * DAY).toISOString(),
      views: 0, wp: null, submissions: [],
    };
    db.sites.push(s);
    return s;
  }

  /* --- client sessions --- */
  function makeToken(cid) {
    const body = Buffer.from(JSON.stringify({ cid, exp: Date.now() + TTL })).toString('base64url');
    return body + '.' + sig(db.secret, body);
  }
  function sessionOf(req) {
    const t = auth.parseCookies(req.headers.cookie)[COOKIE];
    if (!t) return null;
    const [body, sg] = t.split('.');
    if (!body || !sg) return null;
    const good = sig(db.secret, body);
    if (sg.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sg), Buffer.from(good))) return null;
    try {
      const p = JSON.parse(Buffer.from(body, 'base64url').toString());
      if (p.exp < Date.now()) return null;
      const c = db.clients.find((x) => x.id === p.cid);
      return c && c.status !== 'blocked' ? c : null;
    } catch { return null; }
  }
  const cookie = (token, req, clear) => {
    const secure = IS_PROD || req.headers['x-forwarded-proto'] === 'https';
    return [COOKIE + '=' + (clear ? '' : token), 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=' + (clear ? 0 : TTL / 1000), secure ? 'Secure' : ''].filter(Boolean).join('; ');
  };
  const publicClient = (c) => ({ id: c.id, name: c.name, email: c.email });

  function registerClient({ name, email, password }) {
    name = str(name, 80); email = str(email, 120).toLowerCase(); password = String(password || '');
    const errors = {};
    if (name.length < 2) errors.name = 'Please enter your name';
    if (!EMAIL.test(email)) errors.email = 'Enter a valid email';
    if (password.length < 8) errors.password = 'Use at least 8 characters';
    if (Object.keys(errors).length) throw Object.assign(new Bad('Please fix the highlighted fields'), { errors });
    if (db.clients.some((c) => c.email === email)) throw Object.assign(new Bad('An account with this email already exists. Please sign in.'), { errors: { email: 'Already registered' } });
    const c = { id: rid('cl'), name, email, pw: auth.hash(password), at: new Date().toISOString(), status: 'active' };
    db.clients.push(c);
    return c;
  }

  /* --- composing the public page --- */
  function compose(s, base) {
    const wpHtml = wpBlock(s.wp);
    const body = String(s.html).split('<!--WP_POSTS-->').join(wpHtml);
    const style = `<style>${s.css}</style>`;
    const wpData = s.wp ? `<script>window.WP_DATA=${JSON.stringify({ site: s.wp.name, url: s.wp.url, posts: s.wp.posts }).replace(/</g, '\\u003c')};</script>` : '';
    const script = s.js ? `<script>${s.js}</script>` : '';
    const badge = s.plan === 'trial'
      ? `<a href="${esc(base || '/')}" target="_blank" rel="noopener" style="position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#0b1b35;color:#fff;font:600 12px system-ui,sans-serif;padding:8px 14px;border-radius:30px;text-decoration:none;box-shadow:0 4px 18px rgba(0,0,0,.3)">☁ Free trial · built with CWS</a>` : '';
    const inject = (doc, tag, add, before = true) => {
      const i = doc.toLowerCase().lastIndexOf(tag);
      if (i < 0) return before ? doc + add : add + doc;
      return doc.slice(0, i) + add + doc.slice(i);
    };
    if (/<html[\s>]/i.test(body)) {
      let out = inject(body, '</head>', style);
      return inject(out, '</body>', wpData + script + badge);
    }
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.title)}</title>${s.plan === 'trial' ? '<meta name="robots" content="noindex">' : ''}${style}</head><body>${body}${wpData}${script}${badge}</body></html>`;
  }
  function notice(title, msg, extra = '') {
    return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><body style="font-family:system-ui,sans-serif;background:#0b1b35;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px"><div style="max-width:440px"><div style="font-size:54px">☁</div><h1 style="margin:.2em 0">${esc(title)}</h1><p style="color:#b8cbe8">${esc(msg)}</p>${extra}</div>`;
  }

  function serveSite(req, res, slug, base, viaHost) {
    const s = db.sites.find((x) => x.slug === slug);
    const hdr = { ...SITE_HEADERS, 'Content-Type': 'text/html; charset=utf-8' };
    if (!s) return send(res, 404, notice('Site not found', 'No site lives at this address yet.', `<a href="${esc(base)}" style="color:#73c9ff">Build yours free →</a>`), hdr);
    const me = sessionOf(req);
    const owner = !!me && me.id === s.clientId;
    const st = statusOf(s);
    if (!owner && st !== 'active')
      return send(res, 200, notice(st === 'expired' ? 'This trial has ended' : 'Site unavailable', st === 'expired' ? 'The free trial for this site is over. The owner can contact us to keep it online.' : 'This site is temporarily unavailable.', `<a href="${esc(base)}" style="color:#73c9ff">Cloudy Web Services →</a>`), { ...hdr, 'X-Robots-Tag': 'noindex' });
    if (!owner && req.method === 'GET') { s.views = (s.views || 0) + 1; viewsDirty = true; }
    const extra = s.plan === 'trial' ? { 'X-Robots-Tag': 'noindex' } : {};
    return send(res, 200, req.method === 'HEAD' ? '' : compose(s, base), { ...hdr, ...extra });
  }

  /* --- form inbox: <form method="post" action="/_form/<slug>"> --- */
  function readForm(req, limit = 24 * 1024) {
    return new Promise((resolve, reject) => {
      let size = 0, dead = false; const chunks = [];
      req.on('data', (c) => { if (dead) return; size += c.length; if (size > limit) { dead = true; reject(new Bad('Form too large', 413)); } else chunks.push(c); });
      req.on('end', () => { if (!dead) resolve(Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString('utf8')))); });
      req.on('error', reject);
    });
  }
  async function formPost(req, res, slug, base, viaHost) {
    const s = db.sites.find((x) => x.slug === slug);
    const hdr = { ...SITE_HEADERS, 'Content-Type': 'text/html; charset=utf-8' };
    if (!s || statusOf(s) !== 'active') return send(res, 404, notice('Not available', 'This form is not accepting messages.'), hdr);
    if (limited('f:' + ip(req) + slug, 10, 3600e3)) return send(res, 429, notice('Too many messages', 'Please try again later.'), hdr);
    let f; try { f = await readForm(req); } catch (e) { return send(res, e.status || 400, notice('Could not send', e.message), hdr); }
    const back = viaHost ? '/' : '/s/' + slug;
    if (str(f._gotcha, 50) || str(f.website, 50)) return send(res, 200, notice('Thank you', 'Your message was sent.', `<a href="${back}" style="color:#73c9ff">← Back</a>`), hdr);
    const fields = {};
    for (const k of Object.keys(f).slice(0, 20)) if (/^[\w .-]{1,40}$/.test(k) && !k.startsWith('_')) fields[k] = str(f[k], 2000);
    if (!Object.keys(fields).length) return send(res, 422, notice('Empty message', 'Please fill in the form.'), hdr);
    s.submissions = s.submissions || [];
    s.submissions.unshift({ at: new Date().toISOString(), fields });
    s.submissions.length = Math.min(s.submissions.length, 200);
    await store.saveSoon();
    return send(res, 200, notice('Thank you', 'Your message was sent.', `<a href="${back}" style="color:#73c9ff">← Back to the site</a>`), hdr);
  }

  /* --- WordPress sync --- */
  async function syncWp(s, url) {
    const origin = normalizeWpUrl(url || (s.wp && s.wp.url));
    s.wp = await wpPull(origin);
    s.updatedAt = new Date().toISOString();
    await store.saveSoon();
    return s.wp;
  }
  setInterval(async () => {
    for (const s of db.sites) {
      if (!s.wp || statusOf(s) !== 'active' || Date.now() - new Date(s.wp.at).getTime() < 55 * 60e3) continue;
      try { await syncWp(s); } catch (e) { console.warn('wp sync failed for', s.slug, e.message); }
    }
  }, 30 * 60e3).unref();
  setInterval(() => { if (viewsDirty) { viewsDirty = false; store.save().catch(() => {}); } }, 60e3).unref();

  const full = (s) => ({ ...summary(s), html: s.html, css: s.css, js: s.js, limits: LIMITS });
  const mine = (c, id) => { const s = db.sites.find((x) => x.id === id && x.clientId === c.id); if (!s) throw new Bad('Site not found', 404); return s; };
  const cfg = () => ({ enabled: !!db.trial.enabled, days: db.trial.days, maxSites: db.trial.maxSites, domain: baseDomain(), https: proto() === 'https' });

  /* ---------- public + client API ---------- */
  async function clientApi(req, res, url) {
    const route = req.method + ' ' + url.pathname;
    try {
      if (route === 'GET /api/trial/info') return json(res, 200, { ok: true, ...cfg(), templates: Object.entries(templates).map(([id, t]) => ({ id, name: t.name, desc: t.desc })) }, { 'Cache-Control': 'no-cache' });
      if (route === 'GET /api/trial/check') {
        if (limited('c:' + ip(req), 90, 60e3)) return fail(res, 429, 'Slow down a little');
        const slug = String(url.searchParams.get('slug') || '').toLowerCase().trim();
        const e = slugError(slug);
        return json(res, 200, { ok: true, available: !e, reason: e, slug });
      }
      if (route === 'POST /api/client/register') {
        if (!db.trial.enabled) return fail(res, 403, 'Free trials are not open right now. Please contact us.');
        if (limited('reg:' + ip(req), 6, 3600e3)) return fail(res, 429, 'Too many sign-ups from this network. Please try again later.');
        const b = await readBody(req);
        if (str(b.website, 100)) return json(res, 200, { ok: true });
        const wantSite = str(b.slug, 40) !== '';
        if (wantSite) { const e = slugError(String(b.slug).toLowerCase().trim()); if (e) throw Object.assign(new Bad(e), { errors: { slug: e } }); }
        const c = registerClient(b);
        const s = wantSite ? createSite(c, { slug: b.slug, title: b.title, template: b.template }) : null;
        await store.save();
        notify(`New trial sign-up\n${c.name} <${c.email}>${s ? '\nSite: ' + s.slug : ''}`, { client: publicClient(c) });
        return json(res, 201, { ok: true, siteId: s && s.id }, { 'Set-Cookie': cookie(makeToken(c.id), req) });
      }
      if (route === 'POST /api/client/login') {
        if (limited('cl:' + ip(req), 10, 15 * 60e3)) return fail(res, 429, 'Too many attempts. Try again in 15 minutes.');
        const b = await readBody(req);
        const c = db.clients.find((x) => x.email === str(b.email, 120).toLowerCase());
        const ok = auth.verify(String(b.password || ''), c ? c.pw : DUMMY);
        if (!c || !ok || c.status === 'blocked') return fail(res, 401, 'Wrong email or password');
        return json(res, 200, { ok: true }, { 'Set-Cookie': cookie(makeToken(c.id), req) });
      }
      const c = sessionOf(req);
      if (route === 'GET /api/client/me') {
        if (!c) return json(res, 401, { ok: false });
        return json(res, 200, { ok: true, client: publicClient(c), sites: db.sites.filter((s) => s.clientId === c.id).map(summary), ...cfg() });
      }
      if (!url.pathname.startsWith('/api/client/')) return fail(res, 404, 'Not found');
      if (!c) return fail(res, 401, 'Please sign in');
      if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'cws-client') return fail(res, 403, 'Bad request origin');
      if (route === 'POST /api/client/logout') return json(res, 200, { ok: true }, { 'Set-Cookie': cookie('', req, true) });

      if (route === 'POST /api/client/sites') {
        if (!db.trial.enabled) return fail(res, 403, 'Free trials are not open right now.');
        if (db.sites.filter((s) => s.clientId === c.id).length >= db.trial.maxSites) return fail(res, 403, `Your trial allows ${db.trial.maxSites} site${db.trial.maxSites > 1 ? 's' : ''}. Contact us to add more.`);
        const b = await readBody(req);
        const s = createSite(c, b);
        await store.save();
        return json(res, 201, { ok: true, site: summary(s) });
      }

      const m = url.pathname.match(/^\/api\/client\/sites\/(st_[a-f0-9]{8})(?:\/(wp|submissions)(?:\/(sync))?)?$/);
      if (!m) return fail(res, 404, 'Not found');
      const s = mine(c, m[1]);
      const sub = m[2], act = m[3];

      if (!sub) {
        if (req.method === 'GET') return json(res, 200, { ok: true, site: full(s) });
        if (req.method === 'PUT') {
          if (s.status === 'suspended') return fail(res, 403, 'This site is suspended. Please contact us.');
          if (limited('save:' + c.id, 150, 60e3)) return fail(res, 429, 'Saving too fast. Please wait a moment.');
          const b = await readBody(req, 620e3);
          for (const k of ['html', 'css', 'js']) {
            if (b[k] === undefined) continue;
            if (typeof b[k] !== 'string') throw new Bad('Invalid ' + k);
            if (b[k].length > LIMITS[k]) throw new Bad(`${k.toUpperCase()} is too large (max ${Math.round(LIMITS[k] / 1000)} KB)`, 413);
            s[k] = b[k].replace(/\u0000/g, '');
          }
          if (b.title !== undefined) s.title = str(b.title, 80) || s.slug;
          s.updatedAt = new Date().toISOString();
          await store.saveSoon();
          return json(res, 200, { ok: true, updatedAt: s.updatedAt });
        }
        if (req.method === 'DELETE') { db.sites.splice(db.sites.indexOf(s), 1); await store.save(); return json(res, 200, { ok: true }); }
      }
      if (sub === 'wp') {
        if (!act && req.method === 'POST') {
          if (limited('wp:' + c.id, 12, 3600e3)) return fail(res, 429, 'Too many sync attempts. Try again later.');
          const b = await readBody(req);
          const wp = await syncWp(s, b.url);
          return json(res, 200, { ok: true, wp: summary(s).wp, found: wp.posts.length });
        }
        if (act === 'sync' && req.method === 'POST') {
          if (!s.wp) throw new Bad('Connect a WordPress site first');
          if (limited('wp:' + c.id, 12, 3600e3)) return fail(res, 429, 'Too many sync attempts. Try again later.');
          await syncWp(s);
          return json(res, 200, { ok: true, wp: summary(s).wp });
        }
        if (!act && req.method === 'DELETE') { s.wp = null; await store.saveSoon(); return json(res, 200, { ok: true }); }
      }
      if (sub === 'submissions') {
        if (req.method === 'GET') return json(res, 200, { ok: true, items: s.submissions || [] });
        if (req.method === 'DELETE') { s.submissions = []; await store.saveSoon(); return json(res, 200, { ok: true }); }
      }
      return fail(res, 404, 'Not found');
    } catch (e) {
      if (e.status) return fail(res, e.status, e.message, e.errors ? { errors: e.errors } : undefined);
      throw e;
    }
  }

  /* ---------- admin API (called after the admin session + CSRF check) ---------- */
  async function adminApi(req, res, url, route) {
    if (!url.pathname.startsWith('/api/admin/trials')) return false;
    try {
      if (route === 'GET /api/admin/trials') {
        const owner = (id) => db.clients.find((c) => c.id === id);
        return json(res, 200, {
          ok: true, settings: { ...db.trial, resolvedDomain: baseDomain() },
          clients: db.clients.map((c) => ({ id: c.id, name: c.name, email: c.email, at: c.at, status: c.status, sites: db.sites.filter((s) => s.clientId === c.id).length })),
          sites: db.sites.map((s) => ({ ...summary(s), owner: owner(s.clientId) ? owner(s.clientId).email : '—' })).reverse(),
        }), true;
      }
      if (route === 'PUT /api/admin/trials/settings') {
        const b = await readBody(req);
        const n = (v, lo, hi) => { v = Math.floor(Number(v)); if (!Number.isFinite(v) || v < lo || v > hi) throw new Bad('Number out of range'); return v; };
        const d = str(b.domain, 120).toLowerCase().replace(/^https?:\/\//, '').replace(/^\*\./, '').replace(/\/.*$/, '');
        if (d && !/^[a-z0-9.-]+\.[a-z]{2,}$|^localhost$/.test(d)) throw new Bad('Invalid domain');
        db.trial = { enabled: !!b.enabled, days: n(b.days, 1, 365), maxSites: n(b.maxSites, 1, 20), domain: d };
        await store.save();
        return json(res, 200, { ok: true }), true;
      }
      if (route === 'POST /api/admin/trials/clients') {
        const b = await readBody(req);
        const c = registerClient(b);
        let s = null;
        try { if (str(b.slug, 40)) s = createSite(c, { slug: b.slug, title: b.title, template: b.template, days: b.days ? Math.min(365, Math.max(1, Math.floor(+b.days) || db.trial.days)) : undefined }); }
        catch (e) { db.clients.splice(db.clients.indexOf(c), 1); throw e; }
        await store.save();
        return json(res, 201, { ok: true }), true;
      }
      let m;
      if ((m = url.pathname.match(/^\/api\/admin\/trials\/sites\/(st_[a-f0-9]{8})$/))) {
        const s = db.sites.find((x) => x.id === m[1]);
        if (!s) throw new Bad('Site not found', 404);
        if (req.method === 'DELETE') { db.sites.splice(db.sites.indexOf(s), 1); await store.save(); return json(res, 200, { ok: true }), true; }
        if (req.method === 'PATCH') {
          const b = await readBody(req);
          if (b.action === 'extend') { const d = Math.min(365, Math.max(1, Math.floor(+b.days) || 7)); s.expiresAt = new Date(Math.max(Date.now(), new Date(s.expiresAt).getTime()) + d * DAY).toISOString(); }
          else if (b.action === 'suspend') s.status = 'suspended';
          else if (b.action === 'resume') s.status = 'active';
          else if (b.action === 'full') s.plan = 'full';
          else if (b.action === 'trial') s.plan = 'trial';
          else throw new Bad('Unknown action');
          await store.save();
          return json(res, 200, { ok: true, site: summary(s) }), true;
        }
      }
      if ((m = url.pathname.match(/^\/api\/admin\/trials\/clients\/(cl_[a-f0-9]{8})$/))) {
        const c = db.clients.find((x) => x.id === m[1]);
        if (!c) throw new Bad('Client not found', 404);
        if (req.method === 'PATCH') { const b = await readBody(req); c.status = b.blocked ? 'blocked' : 'active'; await store.save(); return json(res, 200, { ok: true }), true; }
        if (req.method === 'DELETE') { db.sites = db.sites.filter((s) => s.clientId !== c.id); db.clients.splice(db.clients.indexOf(c), 1); await store.save(); return json(res, 200, { ok: true }), true; }
      }
      return fail(res, 404, 'Not found'), true;
    } catch (e) {
      if (e.status) return fail(res, e.status, e.message, e.errors ? { errors: e.errors } : undefined), true;
      throw e;
    }
  }

  return { clientApi, adminApi, serveSite, formPost, hostSlug, baseDomain, cfg, stats: () => ({ clients: db.clients.length, sites: db.sites.length, active: db.sites.filter((s) => statusOf(s) === 'active').length }) };
};
module.exports.privateIp = privateIp;
