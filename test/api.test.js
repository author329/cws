const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cws-'));
process.env.ADMIN_PASSWORD = 'correct-horse-battery';
const { server } = require('../server');
let base, cookie = '';
before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { base = 'http://127.0.0.1:' + server.address().port; r(); })));
after(() => server.close());

const call = (method, url, body, headers = {}) =>
  fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
const admin = (method, url, body) => call(method, '/api/admin/' + url, body, { 'X-Requested-With': 'cws-admin' });

test('public site, security headers, seo', async () => {
  const r = await call('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  const html = await r.text();
  assert.match(html, /application\/ld\+json/); assert.ok(!html.includes('__BASE__'));
  assert.equal((await call('GET', '/sitemap.xml')).status, 200);
  assert.match(await (await call('GET', '/robots.txt')).text(), /Disallow: \/admin/);
  assert.equal((await call('GET', '/nope')).status, 404);
});

test('path traversal is blocked', async () => {
  for (const p of ['/../server.js', '/..%2fserver.js', '/%2e%2e/data/db.json', '/admin/../../server.js']) {
    const r = await call('GET', p); assert.ok([403, 404].includes(r.status), p + ' -> ' + r.status);
    assert.ok(!(await r.text()).includes('createServer'));
  }
  assert.equal((await call('GET', '/data/db.json')).status, 404);
});

test('config is public but never leaks secrets', async () => {
  const t = await (await call('GET', '/api/config')).text();
  assert.ok(!/secret|"h"|salt|ip"/.test(t)); assert.ok(JSON.parse(t).pricing.types.landing);
});

test('quote: validation, honeypot, server-side pricing', async () => {
  assert.equal((await call('POST', '/api/quote', { name: 'A', email: 'bad', msg: 'x' })).status, 422);
  const hp = await (await call('POST', '/api/quote', { name: 'Bot', email: 'b@b.com', msg: 'spam spam spam spam', website: 'x' })).json();
  assert.equal(hp.id, 'CWS-OK');
  const est = { type: 'business', pages: 5, cx: 'custom', features: ['seo'], dom: 'own', host: 'own', mt: 'basic', total: 1 };
  const r = await call('POST', '/api/quote', { name: 'Rahim <script>', email: 'rahim@example.com', phone: '017', msg: 'I need a business website please', est });
  assert.equal(r.status, 201); const j = await r.json(); assert.match(j.id, /^CWS-\d{4}-0001$/);
});

test('admin: auth required, csrf, login', async () => {
  assert.equal((await call('GET', '/api/admin/state')).status, 401);
  assert.equal((await call('POST', '/api/admin/login', { user: 'admin', password: 'wrong' })).status, 401);
  const r = await call('POST', '/api/admin/login', { user: 'admin', password: 'correct-horse-battery' });
  assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie'); assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
  cookie = sc.split(';')[0];
  assert.equal((await call('PATCH', '/api/admin/quotes/x', {})).status, 403); // no CSRF header
  assert.equal((await call('GET', '/api/admin/state', undefined, { cookie: cookie.replace(/.$/, 'x') })).status, 401); // tampered
});

test('admin: stored quote is priced by the server and sanitised', async () => {
  const st = await (await admin('GET', 'state')).json();
  const q = st.quotes.find((x) => x.name.startsWith('Rahim'));
  // business 12000 + 2 extra pages 3000 = 15000; custom x1.3 => +4500; seo 4000 => 23500
  assert.equal(q.estimate.oneTime, 23500); assert.equal(q.estimate.monthly, 1500);
  assert.equal(st.quotes.length, 1); // honeypot not stored
  const p = await admin('PATCH', 'quotes/' + q.id, { status: 'contacted', note: 'called' });
  assert.equal((await p.json()).quote.status, 'contacted');
  assert.equal((await admin('PATCH', 'quotes/' + q.id, { status: 'bogus' })).status, 422);
});

test('admin: pricing update validated and applied to calculator + new quotes', async () => {
  const cfg = await (await call('GET', '/api/config')).json();
  const bad = JSON.parse(JSON.stringify(cfg.pricing)); bad.types.landing.p = -5;
  assert.equal((await admin('PUT', 'pricing', bad)).status, 422);
  const ok = JSON.parse(JSON.stringify(cfg.pricing)); ok.types.landing.p = 7000;
  assert.equal((await admin('PUT', 'pricing', ok)).status, 200);
  assert.equal((await (await call('GET', '/api/config')).json()).pricing.types.landing.p, 7000);
  const q = await (await call('POST', '/api/quote', { name: 'Karim', email: 'k@example.com', msg: 'landing page please thanks', est: { type: 'landing', pages: 1, cx: 'standard', features: [], dom: 'own', host: 'own', mt: 'none' } })).json();
  const st = await (await admin('GET', 'state')).json();
  assert.equal(st.quotes.find((x) => x.id === q.id).estimate.oneTime, 7000);
});

test('csv export neutralises formula injection', async () => {
  await call('POST', '/api/quote', { name: '=HYPERLINK("http://evil")', email: 'e@example.com', msg: 'formula injection test here' });
  const csv = await (await admin('GET', 'export/quotes.csv')).text();
  assert.ok(csv.includes(`"'=HYPERLINK`)); assert.ok(!csv.includes(',"=HYPERLINK'));
});

test('subscribe works; admin password is static (change endpoint refuses)', async () => {
  assert.equal((await call('POST', '/api/subscribe', { email: 'x@example.com' })).status, 200);
  assert.equal((await call('POST', '/api/subscribe', { email: 'nope' })).status, 422);
  assert.equal((await admin('POST', 'password', { current: 'correct-horse-battery', next: 'a-very-long-new-password' })).status, 403);
  assert.equal((await admin('GET', 'state')).status, 200); // session still valid
});

test('rate limit on quotes', async () => {
  let last;
  for (let i = 0; i < 6; i++) last = await call('POST', '/api/quote', { name: 'Z', email: 'z@example.com', msg: 'short' });
  assert.equal(last.status, 429);
});

test('oversized body rejected', async () => {
  const r = await call('POST', '/api/subscribe', { email: 'a'.repeat(200000) });
  assert.ok([413, 429].includes(r.status));
});

/* ================= free-trial sites ================= */
const http = require('http');
const store = require('../lib/store');
const { privateIp } = require('../lib/trials');
const jarA = {}, jarB = {};
const as = (jar) => (method, url, body, h = {}) => call(method, url, body, { cookie: jar.c || '', 'X-Requested-With': 'cws-client', ...h });
const A = as(jarA), B = as(jarB);
let siteA;
const rawHost = (host, path, method = 'GET', body) => new Promise((resolve, reject) => {
  const port = new URL(base).port;
  const r = http.request({ host: '127.0.0.1', port, path, method, headers: { Host: host, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}) } }, (res) => {
    let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: d }));
  });
  r.on('error', reject); r.end(body);
});

test('trial: info, availability, reserved + invalid names', async () => {
  const info = await (await call('GET', '/api/trial/info')).json();
  assert.equal(info.enabled, true); assert.ok(info.templates.some((t) => t.id === 'business'));
  const chk = async (s) => (await (await call('GET', '/api/trial/check?slug=' + encodeURIComponent(s))).json());
  assert.equal((await chk('ayesha-shop')).available, true);
  for (const bad of ['admin', 'www', 'ab', 'has space', 'UPPER_', 'a--b', '-bad-', 'x'.repeat(31)]) assert.equal((await chk(bad)).available, false, bad);
});

test('trial: sign-up validation, then success with a hardened cookie', async () => {
  const good = { name: 'Ayesha', email: 'a@example.com', password: 'longenough1', slug: 'ayesha-shop', template: 'business', title: 'Ayesha <b>Shop</b>' };
  const r1 = await call('POST', '/api/client/register', { ...good, slug: 'admin' });
  assert.equal(r1.status, 422); assert.ok((await r1.json()).errors.slug);
  assert.equal((await call('POST', '/api/client/register', { ...good, password: 'short' })).status, 422);
  const r = await call('POST', '/api/client/register', good);
  assert.equal(r.status, 201);
  const sc = r.headers.get('set-cookie'); assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
  jarA.c = sc.split(';')[0];
  siteA = (await r.json()).siteId; assert.match(siteA, /^st_[a-f0-9]{8}$/);
  assert.equal((await call('POST', '/api/client/register', { ...good, email: 'other@example.com' })).status, 422); // slug taken
  assert.equal((await call('POST', '/api/client/register', { ...good, slug: 'another-one' })).status, 422); // email taken
  const rb = await call('POST', '/api/client/register', { name: 'Babul', email: 'b@example.com', password: 'longenough2', slug: 'babul-site' });
  assert.equal(rb.status, 201); jarB.c = rb.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('POST', '/api/client/register', { ...good, email: 'z@example.com', slug: 'zz-site' })).status, 429); // 7th attempt this hour
});

test('trial: site is live, sandboxed, escaped, badged and noindex', async () => {
  const r = await call('GET', '/s/ayesha-shop');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /sandbox allow-scripts/);
  assert.ok(!/allow-same-origin/.test(r.headers.get('content-security-policy')));
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  const html = await r.text();
  assert.ok(html.includes('Free trial')); assert.ok(html.includes('&lt;b&gt;Shop&lt;/b&gt;')); assert.ok(!html.includes('<title>Ayesha <b>'));
  assert.ok(html.includes('action="/_form/ayesha-shop"'));
  assert.equal((await call('GET', '/s/does-not-exist')).status, 404);
  assert.equal((await call('GET', '/s/ayesha-shop/extra/path')).status, 404);
});

test('trial: autosave persists to the database file and goes live; limits and csrf enforced', async () => {
  assert.equal((await call('PUT', '/api/client/sites/' + siteA, { html: 'x' })).status, 401);
  assert.equal((await call('PUT', '/api/client/sites/' + siteA, { html: 'x' }, { cookie: jarA.c })).status, 403); // no CSRF header
  const r = await A('PUT', '/api/client/sites/' + siteA, { html: '<h1>Edited live</h1>', css: 'h1{color:red}', js: 'window.q=1' });
  assert.equal(r.status, 200);
  const disk = fs.readFileSync(path.join(process.env.DATA_DIR, 'db.json'), 'utf8');
  assert.ok(disk.includes('Edited live')); // flushed before the response
  const page = await (await call('GET', '/s/ayesha-shop')).text();
  assert.ok(page.includes('Edited live') && page.includes('h1{color:red}') && page.includes('window.q=1'));
  const big = await A('PUT', '/api/client/sites/' + siteA, { html: 'a'.repeat(250000) });
  assert.equal(big.status, 413);
  assert.equal((await A('PUT', '/api/client/sites/' + siteA, { css: { x: 1 } })).status, 422);
  const full = await (await A('GET', '/api/client/sites/' + siteA)).json();
  assert.equal(full.site.html, '<h1>Edited live</h1>');
});

test('trial: clients cannot touch each other\'s sites', async () => {
  assert.equal((await B('GET', '/api/client/sites/' + siteA)).status, 404);
  assert.equal((await B('PUT', '/api/client/sites/' + siteA, { html: 'pwned' })).status, 404);
  assert.equal((await B('DELETE', '/api/client/sites/' + siteA)).status, 404);
  assert.equal((await B('GET', `/api/client/sites/${siteA}/submissions`)).status, 404);
  assert.ok((await (await call('GET', '/s/ayesha-shop')).text()).includes('Edited live'));
  const me = await (await B('GET', '/api/client/me')).json();
  assert.equal(me.sites.length, 1); assert.equal(me.sites[0].slug, 'babul-site');
  assert.ok(!JSON.stringify(me).includes('salt'));
  assert.equal((await A('POST', '/api/client/sites', { slug: 'second-site' })).status, 403); // maxSites = 1
});

test('trial: form inbox stores messages, drops bots, caps fields', async () => {
  const post = (b) => fetch(base + '/_form/ayesha-shop', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: b });
  const ok = await post('name=Rahim&message=' + encodeURIComponent('<img src=x onerror=alert(1)>') + '&_secret=hidden');
  assert.equal(ok.status, 200); assert.ok((await ok.text()).includes('Thank you'));
  await post('name=Bot&_gotcha=1');
  const { items } = await (await A('GET', `/api/client/sites/${siteA}/submissions`)).json();
  assert.equal(items.length, 1); assert.equal(items[0].fields.name, 'Rahim'); assert.ok(!('_secret' in items[0].fields));
  assert.equal((await fetch(base + '/_form/nope-site', { method: 'POST', body: 'a=b', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status, 404);
});

test('trial: WordPress connect refuses private / internal addresses (SSRF)', async () => {
  for (const u of ['http://127.0.0.1', 'http://169.254.169.254/latest', 'http://[::1]', 'http://localhost', 'http://10.0.0.5', 'http://192.168.1.1', 'ftp://example.com'])
    assert.equal((await A('POST', `/api/client/sites/${siteA}/wp`, { url: u })).status, 422, u);
  assert.equal((await A('POST', `/api/client/sites/${siteA}/wp/sync`, {})).status, 422); // nothing connected
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.0.9', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '0.0.0.0']) assert.equal(privateIp(ip), true, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111']) assert.equal(privateIp(ip), false, ip);
});

test('trial: admin lifecycle (suspend, expire, extend, full plan) and owner preview', async () => {
  const list = await (await admin('GET', 'trials')).json();
  const s = list.sites.find((x) => x.slug === 'ayesha-shop'); assert.equal(s.owner, 'a@example.com');
  assert.equal((await call('GET', '/api/admin/trials', undefined, { cookie: '' })).status, 401);
  assert.equal((await admin('PATCH', 'trials/sites/' + siteA, { action: 'explode' })).status, 422);

  await admin('PATCH', 'trials/sites/' + siteA, { action: 'suspend' });
  assert.ok((await (await call('GET', '/s/ayesha-shop')).text()).includes('unavailable'));
  assert.ok((await (await call('GET', '/s/ayesha-shop', undefined, { cookie: jarA.c })).text()).includes('Edited live')); // owner still previews
  assert.equal((await A('PUT', '/api/client/sites/' + siteA, { html: 'x' })).status, 403);
  assert.equal((await call('POST', '/_form/ayesha-shop', undefined)).status, 404);
  await admin('PATCH', 'trials/sites/' + siteA, { action: 'resume' });

  store.get().sites.find((x) => x.id === siteA).expiresAt = new Date(Date.now() - 1000).toISOString();
  assert.ok((await (await call('GET', '/s/ayesha-shop')).text()).includes('trial has ended'));
  assert.equal((await (await A('GET', '/api/client/me')).json()).sites[0].status, 'expired');
  await admin('PATCH', 'trials/sites/' + siteA, { action: 'extend', days: 7 });
  assert.ok((await (await call('GET', '/s/ayesha-shop')).text()).includes('Edited live'));

  await admin('PATCH', 'trials/sites/' + siteA, { action: 'full' });
  const fullPage = await call('GET', '/s/ayesha-shop');
  assert.ok(!(await fullPage.text()).includes('Free trial')); assert.equal(fullPage.headers.get('x-robots-tag'), null);
  await admin('PATCH', 'trials/sites/' + siteA, { action: 'trial' });
});

test('trial: <name>.domain routing, and nothing else leaks onto subdomains', async () => {
  assert.equal((await admin('PUT', 'trials/settings', { enabled: true, days: 0, maxSites: 1, domain: '' })).status, 422);
  assert.equal((await admin('PUT', 'trials/settings', { enabled: true, days: 14, maxSites: 1, domain: 'bad domain!' })).status, 422);
  assert.equal((await admin('PUT', 'trials/settings', { enabled: true, days: 14, maxSites: 1, domain: 'example.test' })).status, 200);
  const site = await rawHost('ayesha-shop.example.test', '/');
  assert.equal(site.status, 200); assert.ok(site.text.includes('Edited live')); assert.match(site.headers['content-security-policy'], /sandbox/);
  assert.ok((await rawHost('www.example.test', '/')).text.includes('Cloudy Web Services')); // main site
  assert.ok((await rawHost('example.test', '/')).text.includes('Cloudy Web Services'));
  for (const p of ['/admin/', '/api/admin/state', '/api/config', '/server.js', '/data/db.json']) assert.equal((await rawHost('ayesha-shop.example.test', p)).status, 404, p);
  assert.equal((await rawHost('nobody.example.test', '/')).status, 404);
  const f = await rawHost('ayesha-shop.example.test', '/_form/ayesha-shop', 'POST', 'name=ViaHost&message=hi');
  assert.equal(f.status, 200); assert.ok(f.text.includes('Thank you'));
  const cfg = await (await call('GET', '/api/config')).json(); assert.equal(cfg.trial.domain, 'example.test');
  const me = await (await A('GET', '/api/client/me')).json(); assert.equal(me.sites[0].url, 'http://ayesha-shop.example.test');
  await admin('PUT', 'trials/settings', { enabled: true, days: 14, maxSites: 1, domain: '' });
});

test('trial: admin creates/blocks/deletes clients; closed trials; backup hides password hashes', async () => {
  const mk = { name: 'Walk In', email: 'w@example.com', password: 'longenough3', slug: 'walkin', template: 'blank', days: 30 };
  assert.equal((await admin('POST', 'trials/clients', mk)).status, 201);
  const before = (await (await admin('GET', 'trials')).json()).clients.length;
  assert.equal((await admin('POST', 'trials/clients', { ...mk, email: 'w2@example.com' })).status, 422); // slug taken
  assert.equal((await (await admin('GET', 'trials')).json()).clients.length, before); // no half-created client left behind
  const login = await call('POST', '/api/client/login', { email: 'w@example.com', password: 'longenough3' });
  assert.equal(login.status, 200); const jw = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('POST', '/api/client/login', { email: 'w@example.com', password: 'nope-nope' })).status, 401);
  const t = await (await admin('GET', 'trials')).json(); const wid = t.clients.find((c) => c.email === 'w@example.com').id;
  await admin('PATCH', 'trials/clients/' + wid, { blocked: true });
  assert.equal((await call('GET', '/api/client/me', undefined, { cookie: jw })).status, 401); // existing session dies
  assert.equal((await call('POST', '/api/client/login', { email: 'w@example.com', password: 'longenough3' })).status, 401);
  const bk = await (await admin('GET', 'backup')).text();
  assert.ok(bk.includes('w@example.com')); assert.ok(!/"salt"|"pw"|"h":/.test(bk));
  await admin('DELETE', 'trials/clients/' + wid);
  assert.equal((await call('GET', '/s/walkin')).status, 404);
  await admin('PUT', 'trials/settings', { enabled: false, days: 14, maxSites: 1, domain: '' });
  assert.equal((await call('POST', '/api/client/register', { name: 'Late', email: 'l@example.com', password: 'longenough4' })).status, 403);
  assert.equal((await call('GET', '/api/trial/info').then((r) => r.json())).enabled, false);
  await admin('PUT', 'trials/settings', { enabled: true, days: 14, maxSites: 1, domain: '' });
});

test('trial: owner can delete their site; sign-out kills the session', async () => {
  assert.equal((await A('DELETE', '/api/client/sites/' + siteA)).status, 200);
  assert.equal((await call('GET', '/s/ayesha-shop')).status, 404);
  const lo = await A('POST', '/api/client/logout', {});
  assert.match(lo.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await call('GET', '/api/client/me')).status, 401);
  const tampered = jarB.c.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'));
  assert.equal((await call('GET', '/api/client/me', undefined, { cookie: tampered })).status, 401);
});
