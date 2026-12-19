/* CWS admin panel. Talks to /api/admin/*. All dynamic text is escaped before insertion. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, e) => { const t = $('#toast'); t.textContent = m; t.className = 'on' + (e ? ' err' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 3500); };
  const money = (n) => '৳' + Math.round(n).toLocaleString('en-US');
  const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const STATUSES = ['new', 'contacted', 'proposal', 'won', 'lost', 'spam'];

  let S, view = 'overview', qFilter = { status: 'all', q: '' };

  async function api(method, url, body) {
    const r = await fetch('/api/admin/' + url, {
      method, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'cws-admin' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let j = {}; try { j = await r.json(); } catch {}
    if (r.status === 401 && url !== 'login') { showLogin(); throw new Error('Session expired. Please sign in again.'); }
    if (!r.ok) throw new Error(j.error || 'Request failed (' + r.status + ')');
    return j;
  }
  const run = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message, true); } };

  /* ---------- auth ---------- */
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; $('#lu').focus(); }
  $('#lf').onsubmit = async (e) => {
    e.preventDefault(); $('#le').textContent = '';
    try { await api('POST', 'login', { user: $('#lu').value.trim(), password: $('#lp').value }); $('#lp').value = ''; await boot(); }
    catch (err) { $('#le').textContent = err.message; }
  };
  $('#logout').onclick = async () => { await run(() => api('POST', 'logout', {})); showLogin(); };

  async function load() { S = await api('GET', 'state'); const n = S.stats.fresh; $('#b-new').hidden = !n; $('#b-new').textContent = n; }
  async function boot() {
    try { await load(); } catch { return showLogin(); }
    $('#login').hidden = true; $('#app').hidden = false; go(view);
  }

  $('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.v); };
  function go(v) { view = v; $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); ({ overview, quotes, trials, subs, pricing, content, settings }[v])(); window.scrollTo(0, 0); }

  /* ---------- overview ---------- */
  function overview() {
    const s = S.stats;
    $('#view').innerHTML = `<h2>Overview</h2><p class="sub">What is happening with your leads.</p>
    <div class="cards">
      <div class="card stat"><b>${s.fresh}</b><span>New quotes to answer</span></div>
      <div class="card stat"><b>${s.thisMonth}</b><span>Quotes this month</span></div>
      <div class="card stat"><b>${money(s.pipeline)}</b><span>Open pipeline (estimates)</span></div>
      <div class="card stat"><b>${money(s.wonValue)}</b><span>Won value (${s.won} deals)</span></div>
      <div class="card stat"><b>${s.subscribers}</b><span>Newsletter subscribers</span></div>
      <div class="card stat"><b>${s.trials.active}</b><span>Live trial sites (${s.trials.clients} clients)</span></div>
    </div>
    <h3>Latest quote requests</h3>${quoteTable(S.quotes.slice(0, 8))}`;
    bindQuoteRows();
  }

  /* ---------- quotes ---------- */
  const quoteTable = (list) => list.length
    ? `<div class="tablewrap"><table><thead><tr><th>Ref</th><th>Date</th><th>Contact</th><th>Estimate</th><th>Status</th></tr></thead><tbody>${list.map((q) => `<tr class="click" tabindex="0" data-id="${esc(q.id)}"><td><b>${esc(q.id)}</b></td><td>${esc(when(q.at))}</td><td>${esc(q.name)}<br><span class="hint">${esc(q.email)}</span></td><td>${q.estimate ? money(q.estimate.oneTime) : '—'}</td><td><span class="pill ${esc(q.status)}">${esc(q.status)}</span></td></tr>`).join('')}</tbody></table></div>`
    : '<div class="card empty">No quote requests yet. They will appear here the moment someone submits the form.</div>';
  function bindQuoteRows() { $$('tr.click').forEach((r) => { const open = () => openQuote(r.dataset.id); r.onclick = open; r.onkeydown = (e) => { if (e.key === 'Enter') open(); }; }); }

  function quotes() {
    const f = qFilter, ql = f.q.toLowerCase();
    const list = S.quotes.filter((q) => (f.status === 'all' || q.status === f.status) && (!ql || [q.id, q.name, q.email, q.phone, q.msg].join(' ').toLowerCase().includes(ql)));
    $('#view').innerHTML = `<h2>Quotes</h2><p class="sub">${S.quotes.length} total</p>
    <div class="bar"><input id="qs" type="search" placeholder="Search name, email, message…" value="${esc(f.q)}" aria-label="Search quotes"><select id="qf" aria-label="Filter by status"><option value="all">All statuses</option>${STATUSES.map((s) => `<option ${f.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><span class="grow"></span><a class="btn g sm" href="/api/admin/export/quotes.csv">Export CSV</a></div>${quoteTable(list)}`;
    $('#qs').oninput = (e) => { qFilter.q = e.target.value; const p = e.target.selectionStart; quotes(); const n = $('#qs'); n.focus(); n.setSelectionRange(p, p); };
    $('#qf').onchange = (e) => { qFilter.status = e.target.value; quotes(); };
    bindQuoteRows();
  }

  function openQuote(id) {
    const q = S.quotes.find((x) => x.id === id); if (!q) return;
    const e = q.estimate, ph = (q.phone || '').replace(/\D/g, '');
    const wa = ph ? `https://wa.me/${ph}?text=${encodeURIComponent('Hi ' + q.name + ', thanks for your quote request ' + q.id + '.')}` : '';
    $('#dpanel').innerHTML = `<h3>${esc(q.id)} <button class="x" id="dx" aria-label="Close">×</button></h3>
    <dl class="kv"><dt>Received</dt><dd>${esc(when(q.at))}</dd><dt>Name</dt><dd>${esc(q.name)}</dd><dt>Email</dt><dd><a href="mailto:${esc(q.email)}">${esc(q.email)}</a></dd><dt>Phone</dt><dd>${q.phone ? esc(q.phone) : '—'}</dd></dl>
    <div class="acts"><a class="btn sm" href="mailto:${esc(q.email)}?subject=${encodeURIComponent('Re: your quote request ' + q.id)}">Reply by email</a>${wa ? `<a class="btn sm g" target="_blank" rel="noopener" href="${wa}">WhatsApp</a>` : ''}${q.phone ? `<a class="btn sm g" href="tel:${esc(q.phone.replace(/[^\d+]/g, ''))}">Call</a>` : ''}</div>
    <label>Message</label><div class="msg">${esc(q.msg)}</div>
    ${e ? `<label>Estimate the visitor saw (priced ${esc(when(e.pricedAt || q.at))})</label><div class="card"><div>${esc(e.summary.type)} · ${e.summary.pages} pages · ${esc(e.summary.design)}${e.summary.features.length ? ' · ' + esc(e.summary.features.join(', ')) : ''}<br><span class="hint">Maintenance: ${esc(e.summary.maintenance)}</span></div><table>${e.lines.map((l) => `<tr><td>${esc(l[0])}</td><td style="text-align:right">${money(l[1])}</td></tr>`).join('')}<tr><td><b>Total</b></td><td style="text-align:right"><b>${money(e.oneTime)}</b></td></tr></table><div class="hint">${e.monthly ? '+ ' + money(e.monthly) + ' / month · ' : ''}≈ ${e.days} working days</div></div>` : '<p class="hint">No estimate attached.</p>'}
    <label for="ds">Status</label><select id="ds">${STATUSES.map((s) => `<option ${q.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
    <label for="dn">Private notes</label><textarea id="dn" maxlength="2000">${esc(q.note)}</textarea>
    <div class="acts"><button class="btn" id="dsave">Save</button><button class="btn d" id="ddel">Delete</button></div>`;
    $('#drawer').hidden = false; $('#dx').focus();
    $('#dsave').onclick = () => run(async () => { const r = await api('PATCH', 'quotes/' + q.id, { status: $('#ds').value, note: $('#dn').value }); Object.assign(q, r.quote); await load(); closeDrawer(); go(view); }, 'Saved');
    $('#ddel').onclick = () => { if (confirm('Delete ' + q.id + ' permanently?')) run(async () => { await api('DELETE', 'quotes/' + q.id); await load(); closeDrawer(); go(view); }, 'Deleted'); };
    $('#dx').onclick = closeDrawer;
  }
  const closeDrawer = () => { $('#drawer').hidden = true; };
  $('#dback').onclick = closeDrawer;
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

  /* ---------- subscribers ---------- */
  function subs() {
    const l = S.subscribers;
    $('#view').innerHTML = `<h2>Subscribers</h2><p class="sub">${l.length} newsletter signups</p><div class="bar"><span class="grow"></span><a class="btn g sm" href="/api/admin/export/subscribers.csv">Export CSV</a></div>
    ${l.length ? `<div class="tablewrap"><table><thead><tr><th>Email</th><th>Joined</th><th></th></tr></thead><tbody>${l.map((s) => `<tr><td>${esc(s.email)}</td><td>${esc(when(s.at))}</td><td><button class="btn d sm" data-rm="${esc(s.email)}">Remove</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="card empty">No subscribers yet.</div>'}`;
    $$('[data-rm]').forEach((b) => (b.onclick = () => { if (confirm('Remove ' + b.dataset.rm + '?')) run(async () => { await api('DELETE', 'subscribers', { email: b.dataset.rm }); await load(); subs(); }, 'Removed'); }));
  }

  /* ---------- pricing ---------- */
  const GROUPS = [
    ['types', 'Website types', [['l', 'Label', 'text'], ['p', 'Base price ৳', 'number'], ['d', 'Days', 'number']], 'Base price covers the free pages below; days feed the timeline estimate.'],
    ['complexity', 'Design complexity', [['l', 'Label', 'text'], ['m', 'Multiplier', 'number']], 'A multiplier of 1.3 adds 30% to base + page cost.'],
    ['features', 'Additional features', [['l', 'Label', 'text'], ['p', 'Price ৳', 'number'], ['d', 'Days', 'number']]],
    ['domain', 'Domain options', [['l', 'Label', 'text'], ['p', 'Price ৳', 'number']]],
    ['hosting', 'Hosting options', [['l', 'Label', 'text'], ['p', 'Price ৳', 'number']]],
    ['maint', 'Maintenance plans (monthly)', [['l', 'Label', 'text'], ['p', 'Monthly ৳', 'number']]],
  ];
  const slug = (s) => (s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 18) || 'opt');
  let draftP;

  function pricing(draft) {
    draftP = draft || JSON.parse(JSON.stringify(S.pricing));
    const sy = scrollY;
    const html = GROUPS.map(([g, title, cols, hint]) => `<div class="sec" data-g="${g}"><div class="head"><h3>${title}</h3><button class="btn g sm" data-add="${g}">+ Add</button></div>${hint ? `<p class="hint">${hint}</p>` : ''}${groupTable(g, cols)}</div>`).join('');
    $('#view').innerHTML = `<h2>Pricing</h2><p class="sub">Drives the public calculator and the price saved with each quote. All amounts in BDT.</p>
    <div class="sec"><h3>Pages</h3><div class="grid2"><div><label for="pp">Price per extra page ৳</label><input id="pp" type="number" min="0" value="${draftP.perPage}"></div><div><label for="pf">Pages included free</label><input id="pf" type="number" min="0" max="50" value="${draftP.freePages}"></div></div></div>${html}
    <div class="savebar"><button class="btn" id="psave">Save pricing</button><span class="hint">Changes go live on the website immediately. Past quotes keep the price they were given.</span></div>`;
    bindPricing(); scrollTo(0, draft ? sy : 0);
  }
  function groupTable(g, cols) {
    const rows = Object.entries(draftP[g]);
    return `<div class="tablewrap"><table><thead><tr>${cols.map((c) => `<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map(([k, x]) => `<tr data-k="${esc(k)}">${cols.map(([f, , t]) => `<td><input data-f="${f}" type="${t}" ${t === 'number' ? `min="0" step="${f === 'm' ? '0.05' : '1'}"` : 'maxlength="60"'} value="${esc(x[f])}" aria-label="${esc(f)}"></td>`).join('')}<td><button class="btn d sm" data-del="${g}:${esc(k)}" ${rows.length < 2 ? 'disabled' : ''} aria-label="Remove option">✕</button></td></tr>`).join('')}</tbody></table></div>`;
  }
  function readPricing() {
    const out = { perPage: +$('#pp').value, freePages: +$('#pf').value };
    for (const [g, , cols] of GROUPS) {
      out[g] = {};
      $$(`[data-g="${g}"] tbody tr`).forEach((tr) => { const o = {}; cols.forEach(([f, , t]) => { const v = $(`[data-f="${f}"]`, tr).value; o[f] = t === 'number' ? Number(v) : v.trim(); }); out[g][tr.dataset.k] = o; });
    }
    return out;
  }
  function bindPricing() {
    $$('[data-add]').forEach((b) => (b.onclick = () => {
      const g = b.dataset.add; draftP = readPricing(); const cols = GROUPS.find((x) => x[0] === g)[2];
      let k = 'new', i = 1; while (draftP[g][k]) k = 'new' + i++;
      draftP[g][k] = Object.fromEntries(cols.map(([f, , t]) => [f, t === 'number' ? (f === 'm' ? 1 : 0) : 'New option']));
      pricing(draftP);
    }));
    $$('[data-del]').forEach((b) => (b.onclick = () => { const [g, k] = b.dataset.del.split(':'); draftP = readPricing(); delete draftP[g][k]; pricing(draftP); }));
    $('#psave').onclick = () => run(async () => {
      const p = readPricing();
      // give freshly added rows a key derived from their label
      for (const g of Object.keys(p)) if (typeof p[g] === 'object') for (const k of Object.keys(p[g])) if (/^new\d*$/.test(k)) { let nk = slug(p[g][k].l), n = 2; while (p[g][nk] && nk !== k) nk = slug(p[g][k].l).slice(0, 15) + '-' + n++; p[g][nk] = p[g][k]; delete p[g][k]; }
      await api('PUT', 'pricing', p); await load(); pricing();
    }, 'Pricing saved and live');
  }

  /* ---------- content ---------- */
  const LISTS = [
    ['plans', 'Pricing plans', 'Shown in the Pricing section.', [['n', 'Plan name', 'text'], ['p', 'Price text (e.g. From ৳6,000)', 'text'], ['f', 'Features (one per line)', 'lines'], ['hot', 'Highlight this plan', 'check']]],
    ['projects', 'Projects', 'Real client work. The section is hidden while this list is empty.', [['n', 'Project name', 'text'], ['c', 'Category (e.g. E-commerce)', 'text'], ['u', 'Live URL (optional, https://…)', 'text'], ['s', 'Mark as "Sample project"', 'check']]],
    ['reviews', 'Testimonials', 'Only add genuine client feedback, with permission. The section is hidden while empty.', [['q', 'Quote', 'area'], ['n', 'Client name', 'text'], ['r', 'Role / business', 'text']]],
    ['faq', 'FAQ', 'Also feeds Google rich results.', [['q', 'Question', 'text'], ['a', 'Answer', 'area']]],
  ];
  function content() {
    const C = JSON.parse(JSON.stringify(S.content));
    $('#view').innerHTML = `<h2>Content</h2><p class="sub">Edit what visitors read. Changes go live when you save.</p>${LISTS.map(([k, t, h]) => `<div class="sec" data-l="${k}"><div class="head"><h3>${t}</h3><button class="btn g sm" data-addl="${k}">+ Add</button></div><p class="hint">${h}</p><div class="items"></div></div>`).join('')}<div class="savebar"><button class="btn" id="csave">Save content</button></div>`;
    const draw = (k) => {
      const spec = LISTS.find((l) => l[0] === k)[3];
      $(`[data-l="${k}"] .items`).innerHTML = C[k].map((it, i) => `<div class="item" data-i="${i}"><div class="row"><span class="n">#${i + 1}</span><span><button class="btn g sm" data-mv="-1" aria-label="Move up">↑</button> <button class="btn g sm" data-mv="1" aria-label="Move down">↓</button> <button class="btn d sm" data-rm="1">Remove</button></span></div>${spec.map(([f, lab, t]) => {
        const v = it[f];
        if (t === 'check') return `<label class="chk"><input type="checkbox" data-f="${f}" ${v ? 'checked' : ''}> ${lab}</label>`;
        if (t === 'area') return `<label>${lab}</label><textarea data-f="${f}" maxlength="1200">${esc(v)}</textarea>`;
        if (t === 'lines') return `<label>${lab}</label><textarea data-f="${f}">${esc((v || []).join('\n'))}</textarea>`;
        return `<label>${lab}</label><input data-f="${f}" maxlength="300" value="${esc(v)}">`;
      }).join('')}</div>`).join('') || '<p class="hint">Nothing here yet.</p>';
    };
    const pull = (k) => { const spec = LISTS.find((l) => l[0] === k)[3]; C[k] = $$(`[data-l="${k}"] .item`).map((el) => Object.fromEntries(spec.map(([f, , t]) => { const n = $(`[data-f="${f}"]`, el); return [f, t === 'check' ? n.checked : t === 'lines' ? n.value.split('\n').map((x) => x.trim()).filter(Boolean) : n.value.trim()]; }))); };
    LISTS.forEach(([k]) => draw(k));
    $('#view').onclick = (e) => {
      const sec = e.target.closest('[data-l]'); if (e.target.dataset.addl) {
        const k = e.target.dataset.addl; pull(k);
        const blank = { plans: { n: 'New plan', p: '', f: [], hot: false }, projects: { n: 'New project', c: '', u: '', s: false }, reviews: { q: '', n: '', r: '' }, faq: { q: '', a: '' } }[k];
        C[k].push(blank); draw(k); return;
      }
      if (!sec) return; const k = sec.dataset.l, item = e.target.closest('.item'); if (!item) return; const i = +item.dataset.i;
      if (e.target.dataset.rm) { pull(k); C[k].splice(i, 1); draw(k); }
      if (e.target.dataset.mv) { pull(k); const j = i + +e.target.dataset.mv; if (j >= 0 && j < C[k].length) { [C[k][i], C[k][j]] = [C[k][j], C[k][i]]; draw(k); } }
    };
    $('#csave').onclick = () => run(async () => { LISTS.forEach(([k]) => pull(k)); await api('PUT', 'content', C); await load(); content(); }, 'Content saved and live');
  }

  /* ---------- settings ---------- */
  function settings() {
    const s = S.settings;
    const F = (id, lab, v, extra = '') => `<div><label for="${id}">${lab}</label><input id="${id}" value="${esc(v)}" ${extra}></div>`;
    $('#view').innerHTML = `<h2>Settings</h2><p class="sub">Business details shown on the site.</p>
    <div class="card sec"><h3>Business</h3><div class="grid2">${F('s-siteName', 'Business name', s.siteName)}${F('s-tagline', 'Tagline', s.tagline)}${F('s-whatsapp', 'WhatsApp number (digits with country code, e.g. 8801XXXXXXXXX)', s.whatsapp, 'inputmode="numeric"')}${F('s-email', 'Public email', s.email, 'type="email"')}${F('s-phone', 'Phone', s.phone)}${F('s-address', 'Location', s.address)}${F('s-hours', 'Working hours', s.hours)}${F('s-siteUrl', 'Public site URL (https://…) for SEO', s.siteUrl)}${F('s-facebook', 'Facebook page URL', s.facebook)}${F('s-linkedin', 'LinkedIn URL', s.linkedin)}${F('s-usdRate', '1 BDT in USD (calculator display)', s.usdRate, 'type="number" step="0.0001" min="0.0001"')}</div>
    <div class="savebar"><button class="btn" id="ssave">Save settings</button></div></div>
    <div class="card sec"><h3>Admin login</h3><p class="hint">The admin login is fixed on the server (default user <b>admin</b>). To change it, set <code>ADMIN_USER</code> and <code>ADMIN_PASSWORD</code> on your host.</p></div>
    <div class="card sec"><h3>Backup</h3><p class="hint">Downloads all quotes, subscribers, prices and content as JSON. Also copy the <code>data/</code> folder regularly.</p><a class="btn g" href="/api/admin/backup">Download backup</a></div>`;
    $('#ssave').onclick = () => run(async () => {
      const g = (k) => $('#s-' + k).value;
      await api('PUT', 'settings', Object.fromEntries(['siteName', 'tagline', 'whatsapp', 'email', 'phone', 'address', 'hours', 'siteUrl', 'facebook', 'linkedin', 'usdRate'].map((k) => [k, g(k)])));
      await load(); settings();
    }, 'Settings saved');
  }

  /* ---------- trial sites ---------- */
  let TR;
  const sitePill = (st) => `<span class="pill ${st === 'active' ? 'won' : st === 'expired' ? 'contacted' : 'lost'}">${esc(st)}</span>`;
  async function trials() {
    $('#view').innerHTML = '<h2>Trial sites</h2><p class="sub">Loading…</p>';
    try { TR = await api('GET', 'trials'); }
    catch (e) {
      $('#view').innerHTML = `<h2>Trial sites</h2><div class="card empty"><b>Could not load trial sites.</b><p class="hint">${esc(e.message)}</p><p class="hint">If this says "Not found", the server is still running the old version. Upload the new files and <b>restart the Node app</b>, then hard-refresh (Ctrl+Shift+R).</p><button class="btn" id="tr-retry">Try again</button></div>`;
      $('#tr-retry').onclick = trials; return;
    }
    const t = TR.settings;
    $('#view').innerHTML = `<h2>Trial sites</h2><p class="sub">Clients who signed up for a free site. Each site lives at <b>${t.resolvedDomain ? '&lt;name&gt;.' + esc(t.resolvedDomain) : '/s/&lt;name&gt;'}</b>.</p>
    <div class="card sec"><h3>Trial settings</h3><div class="grid3">
      <div><label class="chk"><input type="checkbox" id="t-en" ${t.enabled ? 'checked' : ''}> Accept new free trials</label></div>
      <div><label for="t-days">Trial length (days)</label><input id="t-days" type="number" min="1" max="365" value="${esc(t.days)}"></div>
      <div><label for="t-max">Sites per client</label><input id="t-max" type="number" min="1" max="20" value="${esc(t.maxSites)}"></div></div>
      <label for="t-dom">Base domain for <i>name</i>.domain addresses (blank = use your public site URL)</label><input id="t-dom" value="${esc(t.domain)}" placeholder="cloudywebservices.com">
      <p class="hint">Subdomains need a wildcard DNS record (<code>*.${esc(t.resolvedDomain || 'yourdomain.com')}</code> → this server) and a wildcard SSL certificate. Until then every site also works at <code>/s/name</code>.</p>
      <div class="savebar"><button class="btn" id="t-save">Save trial settings</button></div></div>
    <div class="card sec"><h3>Add a client &amp; site</h3><div class="grid3">
      <div><label for="n-name">Client name</label><input id="n-name"></div><div><label for="n-email">Email</label><input id="n-email" type="email"></div><div><label for="n-pw">Password (8+)</label><input id="n-pw" type="text" autocomplete="off"></div>
      <div><label for="n-slug">Site name (optional)</label><input id="n-slug" placeholder="clientname"></div><div><label for="n-tpl">Template</label><select id="n-tpl"><option>business</option><option>portfolio</option><option>restaurant</option><option>blank</option></select></div><div><label for="n-days">Trial days (optional)</label><input id="n-days" type="number" min="1" max="365"></div></div>
      <div class="savebar"><button class="btn" id="n-add">Create client</button></div></div>
    <h3>Sites (${TR.sites.length})</h3>${TR.sites.length ? `<div class="tablewrap"><table><thead><tr><th>Site</th><th>Owner</th><th>Status</th><th>Ends</th><th>Views</th><th>Actions</th></tr></thead><tbody>${TR.sites.map((s) => `<tr data-id="${esc(s.id)}">
      <td><a href="${esc(s.url || s.path)}" target="_blank" rel="noopener"><b>${esc(s.slug)}</b></a><br><span class="hint">${esc(s.title)} · ${s.plan === 'full' ? 'full plan' : 'trial'}${s.wp ? ' · WP' : ''}${s.submissions ? ' · ' + s.submissions + ' msgs' : ''}</span></td><td>${esc(s.owner)}</td><td>${sitePill(s.status)}</td>
      <td>${s.plan === 'full' ? '—' : esc(new Date(s.expiresAt).toLocaleDateString())}</td><td>${s.views}</td>
      <td><div class="acts"><button class="btn g sm" data-a="extend">+7d</button><button class="btn g sm" data-a="${s.status === 'suspended' ? 'resume' : 'suspend'}">${s.status === 'suspended' ? 'Resume' : 'Suspend'}</button><button class="btn g sm" data-a="${s.plan === 'full' ? 'trial' : 'full'}">${s.plan === 'full' ? 'Back to trial' : 'Make full plan'}</button><button class="btn d sm" data-a="delete">Delete</button></div></td></tr>`).join('')}</tbody></table></div>` : '<div class="card empty">No trial sites yet.</div>'}
    <h3 style="margin-top:24px">Clients (${TR.clients.length})</h3>${TR.clients.length ? `<div class="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Joined</th><th>Sites</th><th></th></tr></thead><tbody>${TR.clients.map((c) => `<tr data-cid="${esc(c.id)}"><td>${esc(c.name)} ${c.status === 'blocked' ? '<span class="pill lost">blocked</span>' : ''}</td><td><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></td><td>${esc(when(c.at))}</td><td>${c.sites}</td><td><div class="acts"><button class="btn g sm" data-c="${c.status === 'blocked' ? 'unblock' : 'block'}">${c.status === 'blocked' ? 'Unblock' : 'Block'}</button><button class="btn d sm" data-c="delete">Delete</button></div></td></tr>`).join('')}</tbody></table></div>` : '<div class="card empty">No clients yet.</div>'}`;
    $('#t-save').onclick = () => run(async () => { await api('PUT', 'trials/settings', { enabled: $('#t-en').checked, days: $('#t-days').value, maxSites: $('#t-max').value, domain: $('#t-dom').value }); await trials(); }, 'Trial settings saved');
    $('#n-add').onclick = () => run(async () => {
      await api('POST', 'trials/clients', { name: $('#n-name').value, email: $('#n-email').value, password: $('#n-pw').value, slug: $('#n-slug').value, template: $('#n-tpl').value, days: $('#n-days').value || undefined });
      await trials();
    }, 'Client created');
    $$('[data-a]').forEach((b) => (b.onclick = () => {
      const id = b.closest('tr').dataset.id, a = b.dataset.a;
      if (a === 'delete') { if (!confirm('Delete this site permanently?')) return; return run(async () => { await api('DELETE', 'trials/sites/' + id); await trials(); }, 'Site deleted'); }
      run(async () => { await api('PATCH', 'trials/sites/' + id, { action: a, days: 7 }); await trials(); }, 'Updated');
    }));
    $$('[data-c]').forEach((b) => (b.onclick = () => {
      const id = b.closest('tr').dataset.cid, a = b.dataset.c;
      if (a === 'delete') { if (!confirm('Delete this client and all their sites?')) return; return run(async () => { await api('DELETE', 'trials/clients/' + id); await trials(); }, 'Client deleted'); }
      run(async () => { await api('PATCH', 'trials/clients/' + id, { blocked: a === 'block' }); await trials(); }, 'Updated');
    }));
  }

  boot();
})();
