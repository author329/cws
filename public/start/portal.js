/* CWS trial site builder. Talks to /api/client/* and /api/trial/*. All dynamic text is escaped before insertion. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const root = $('#root');
  const CLOUD = '<svg viewBox="0 0 64 44" width="30"><path fill="#318CE7" d="M16 42A14 14 0 0114 14a18 18 0 0135-4 16 16 0 011 32z"/></svg>';
  const toast = (m, e) => { const t = $('#toast'); t.textContent = m; t.className = 'on' + (e ? ' err' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 3500); };
  const fdate = (iso) => new Date(iso).toLocaleDateString([], { dateStyle: 'medium' });
  let ME = null, INFO = null, cleanup = null;

  async function api(method, url, body) {
    const r = await fetch('/api/' + url, {
      method, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'cws-client' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let j = {}; try { j = await r.json(); } catch {}
    if (!r.ok) throw Object.assign(new Error(j.error || 'Request failed (' + r.status + ')'), { status: r.status, errors: j.errors });
    return j;
  }
  const run = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); return r; } catch (e) { toast(e.message, true); } };
  const shownUrl = (s) => (s.url ? s.url.replace(/^https?:\/\//, '') : location.host + s.path);
  const liveUrl = (s) => s.url || location.origin + s.path;

  /* ---------- boot / routing ---------- */
  async function boot() {
    INFO = await api('GET', 'trial/info').catch(() => ({ enabled: false, templates: [] }));
    try { const m = await api('GET', 'client/me'); ME = m; } catch { ME = null; }
    route();
  }
  window.addEventListener('hashchange', route);
  function route() {
    if (cleanup) { cleanup(); cleanup = null; }
    if (!ME) return authView();
    const m = location.hash.match(/^#edit\/(st_[a-f0-9]{8})$/);
    return m ? editor(m[1]) : dash();
  }

  /* ---------- sign in / sign up ---------- */
  function authView() {
    const qs = new URLSearchParams(location.search);
    let mode = location.hash === '#login' || !INFO.enabled ? 'login' : 'register';
    let tpl = (INFO.templates[0] || {}).id || 'business';
    const dom = INFO.domain ? '.' + INFO.domain : '';
    const pre = INFO.domain ? '' : location.host + '/s/';

    const draw = () => {
      root.innerHTML = `<div class="auth"><div class="aside">${CLOUD.replace('width="30"', 'width="56"')}
        <h1>Your website. Live in a minute.</h1><p>Try Cloudy Web Services free. Build a real website at your own address with a code editor, live preview and automatic saving.</p>
        <ul><li>Free for ${INFO.days || 14} days, no card needed</li><li>Edit HTML, CSS and JavaScript</li><li>Autosaves to our database as you type</li><li>Connect WordPress, collect form messages</li></ul>
        <p style="margin-top:28px"><a href="/">← Back to cloudywebservices</a></p></div>
        <div class="formside"><div class="acard">
          ${INFO.enabled ? `<div class="tabs2"><button data-m="register" class="${mode === 'register' ? 'on' : ''}">Start free trial</button><button data-m="login" class="${mode === 'login' ? 'on' : ''}">Sign in</button></div>` : '<div class="card"><b>Free trials are closed right now.</b><p class="hint">Existing clients can still sign in below.</p></div>'}
          <form id="af" novalidate>${mode === 'register' ? `
            <label for="a-name">Your name</label><input id="a-name" autocomplete="name" maxlength="80"><p class="err" data-e="name"></p>
            <label for="a-email">Email</label><input id="a-email" type="email" autocomplete="email" maxlength="120"><p class="err" data-e="email"></p>
            <label for="a-pw">Password (8+ characters)</label><input id="a-pw" type="password" autocomplete="new-password"><p class="err" data-e="password"></p>
            <label for="a-slug">Choose your site address</label><div class="slugrow" id="srow"><span>${esc(pre)}</span><input id="a-slug" maxlength="30" autocapitalize="none" spellcheck="false" autocomplete="off" placeholder="yourbusiness"><span>${esc(dom)}</span></div><p class="err" data-e="slug" id="slug-msg"></p>
            <label>Start from a template</label><div class="tpls">${INFO.templates.map((t) => `<button type="button" class="tpl ${t.id === tpl ? 'on' : ''}" data-t="${esc(t.id)}"><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></button>`).join('')}</div>
            <div class="hp" aria-hidden="true"><input name="website" id="a-hp" tabindex="-1" autocomplete="off"></div>` : `
            <label for="a-email">Email</label><input id="a-email" type="email" autocomplete="username"><label for="a-pw">Password</label><input id="a-pw" type="password" autocomplete="current-password">`}
            <p class="err" id="a-err" role="alert"></p>
            <button class="btn" style="width:100%" type="submit">${mode === 'register' ? 'Create my free site' : 'Sign in'}</button>
          </form></div></div></div>`;
      $$('.tabs2 button').forEach((b) => (b.onclick = () => { mode = b.dataset.m; history.replaceState(null, '', location.pathname + location.search + '#' + mode); draw(); }));
      $$('.tpl').forEach((b) => (b.onclick = () => { tpl = b.dataset.t; $$('.tpl').forEach((x) => x.classList.toggle('on', x === b)); }));
      const slug = $('#a-slug');
      if (slug) {
        slug.value = (qs.get('slug') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30);
        let t;
        const check = () => {
          clearTimeout(t); $('#srow').className = 'slugrow'; $('#slug-msg').style.color = ''; $('#slug-msg').textContent = '';
          if (slug.value.length < 3) return;
          t = setTimeout(async () => {
            const v = slug.value;
            try {
              const j = await api('GET', 'trial/check?slug=' + encodeURIComponent(v));
              if (v !== slug.value) return;
              $('#srow').classList.add(j.available ? 'ok' : 'bad');
              $('#slug-msg').style.color = j.available ? 'var(--ok)' : '';
              $('#slug-msg').textContent = j.available ? '✓ Available' : j.reason;
            } catch {}
          }, 300);
        };
        slug.oninput = () => { slug.value = slug.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); check(); };
        check();
      }
      $('#af').onsubmit = async (e) => {
        e.preventDefault();
        $$('[data-e]').forEach((x) => (x.textContent = '')); $('#a-err').textContent = '';
        const btn = $('#af .btn'); btn.disabled = true;
        try {
          if (mode === 'login') await api('POST', 'client/login', { email: $('#a-email').value, password: $('#a-pw').value });
          else {
            const r = await api('POST', 'client/register', { name: $('#a-name').value, email: $('#a-email').value, password: $('#a-pw').value, slug: $('#a-slug').value, template: tpl, website: $('#a-hp').value });
            if (r.siteId) location.hash = '#edit/' + r.siteId;
          }
          ME = await api('GET', 'client/me'); route();
        } catch (err) {
          btn.disabled = false;
          const eb = err.errors || {};
          Object.keys(eb).forEach((k) => { const n = $(`[data-e="${k}"]`); if (n) n.textContent = eb[k]; });
          $('#a-err').textContent = Object.keys(eb).length ? '' : err.message;
        }
      };
    };
    draw();
  }

  /* ---------- dashboard ---------- */
  function topbar() {
    return `<div class="top"><b>${CLOUD} CWS Site Builder</b><span class="grow"></span><span class="hint" style="color:#b8cbe8">${esc(ME.client.email)}</span><a href="/">Main site</a><button class="btn g sm" id="lo">Sign out</button></div>`;
  }
  function bindTop() { $('#lo').onclick = async () => { await run(() => api('POST', 'client/logout', {})); ME = null; location.hash = ''; route(); }; }

  function dash() {
    const sites = ME.sites, canAdd = INFO.enabled && sites.length < ME.maxSites;
    const dom = ME.domain ? '.' + ME.domain : '', pre = ME.domain ? '' : location.host + '/s/';
    root.innerHTML = `${topbar()}<div class="wrap"><h2>Welcome, ${esc(ME.client.name.split(' ')[0])} 👋</h2><p class="hint">Your sites save automatically and are live the moment you edit them.</p>
      <div class="sites">${sites.map((s) => `<div class="card site"><span class="pill ${esc(s.status)}">${esc(s.status)}</span> ${s.plan === 'full' ? '<span class="pill active">full plan</span>' : ''}
        <h3>${esc(s.title)}</h3><a class="u" href="${esc(liveUrl(s))}" target="_blank" rel="noopener">${esc(shownUrl(s))}</a>
        <div class="meta"><span>👁 ${s.views} views</span><span>✉ ${s.submissions} messages</span>${s.daysLeft !== null ? `<span>⏳ ${s.status === 'expired' ? 'Trial ended' : s.daysLeft + ' days left'}</span>` : '<span>∞ no expiry</span>'}${s.wp ? '<span>WP connected</span>' : ''}</div>
        <div class="acts"><a class="btn sm" href="#edit/${esc(s.id)}">Open editor</a><a class="btn g sm" href="${esc(liveUrl(s))}" target="_blank" rel="noopener">View live ↗</a></div></div>`).join('')}
      </div>
      ${canAdd ? `<div class="card" style="margin-top:18px;max-width:520px"><h3 style="margin:0 0 6px">Create a new site</h3><form id="nf" novalidate>
        <label for="n-slug">Address</label><div class="slugrow" id="srow"><span>${esc(pre)}</span><input id="n-slug" maxlength="30" autocapitalize="none" spellcheck="false" placeholder="mybrand"><span>${esc(dom)}</span></div>
        <label for="n-title">Site title</label><input id="n-title" maxlength="80"><label for="n-tpl">Template</label><select id="n-tpl">${INFO.templates.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}: ${esc(t.desc)}</option>`).join('')}</select>
        <p class="err" id="n-err" role="alert"></p><button class="btn" type="submit">Create site</button></form></div>`
        : `<div class="banner"><b>Want more?</b> Your trial includes ${ME.maxSites} site${ME.maxSites > 1 ? 's' : ''}. For PHP, WordPress, a custom domain or an online store, <a href="/#quote">request a quote</a> and we will upgrade you.</div>`}
    </div>`;
    bindTop();
    const nf = $('#nf');
    if (nf) {
      $('#n-slug').oninput = (e) => (e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
      nf.onsubmit = async (e) => {
        e.preventDefault(); $('#n-err').textContent = '';
        try { const r = await api('POST', 'client/sites', { slug: $('#n-slug').value, title: $('#n-title').value, template: $('#n-tpl').value }); ME = await api('GET', 'client/me'); location.hash = '#edit/' + r.site.id; }
        catch (err) { $('#n-err').textContent = err.message; }
      };
    }
  }

  /* ---------- editor ---------- */
  const SNIP_FORM = (slug) => `<form method="post" action="/_form/${slug}" style="max-width:420px">\n  <input name="name" placeholder="Your name" required>\n  <input name="email" type="email" placeholder="Email" required>\n  <textarea name="message" placeholder="Message" required></textarea>\n  <input name="_gotcha" style="display:none" tabindex="-1" autocomplete="off">\n  <button type="submit">Send</button>\n</form>\n`;

  async function editor(id) {
    root.innerHTML = '<div class="boot">' + CLOUD.replace('width="30"', 'width="64"') + '</div>';
    let site;
    try { site = (await api('GET', 'client/sites/' + id)).site; } catch (e) { toast(e.message, true); location.hash = ''; return; }
    const cur = { html: site.html, css: site.css, js: site.js, title: site.title };
    const caret = { html: site.html.length, css: 0, js: 0 };
    let tab = 'html', timer, saving = false, again = false, dirty = false, retry;
    const CODE = ['html', 'css', 'js'];
    const label = { html: 'HTML', css: 'CSS', js: 'JS', wp: 'WordPress', forms: 'Forms', help: 'PHP & help', site: 'Site' };

    root.innerHTML = `<div class="ed"><header class="edtop"><button class="btn g sm" id="back" style="color:#fff;border-color:rgba(255,255,255,.3)">← Sites</button>
      <input class="ttl" id="ttl" maxlength="80" aria-label="Site title"><span class="st" id="st">All changes saved</span><span class="grow"></span>
      <div class="dev" role="group" aria-label="Preview size"><button data-w="100%" class="on" title="Desktop">Desktop</button><button data-w="768px" title="Tablet">Tablet</button><button data-w="390px" title="Phone">Phone</button></div>
      <a class="btn sm" id="open" target="_blank" rel="noopener">Open live ↗</a></header>
      <div class="edbody"><section class="pane"><nav class="etabs" id="etabs">${Object.keys(label).map((k) => `<button data-t="${k}">${label[k]}</button>`).join('')}</nav><div id="pbody" style="display:flex;flex-direction:column;flex:1;min-height:0"></div></section>
      <section class="prev"><div class="frame" id="frame"><iframe id="pv" title="Live preview" sandbox="allow-scripts allow-forms allow-popups allow-modals"></iframe></div></section></div></div>`;
    $('#ttl').value = cur.title; $('#open').href = liveUrl(site);

    const setSt = (m, cls) => { const s = $('#st'); s.textContent = m; s.className = 'st ' + (cls || ''); };
    const refresh = () => { $('#pv').src = '/s/' + site.slug + '?v=' + Date.now(); };
    refresh();

    async function save() {
      if (saving) { again = true; return; }
      if (!dirty) return;
      saving = true; dirty = false; clearTimeout(retry); setSt('Saving…');
      try {
        const r = await api('PUT', 'client/sites/' + id, { title: cur.title, html: cur.html, css: cur.css, js: cur.js });
        site.updatedAt = r.updatedAt;
        if (!dirty) setSt('✓ Saved ' + new Date().toLocaleTimeString([], { timeStyle: 'short' }), 'ok');
        refresh();
      } catch (e) { dirty = true; setSt('⚠ ' + e.message + '. Retrying…', 'err'); retry = setTimeout(save, 5000); }
      finally { saving = false; if (again && dirty) { again = false; save(); } else again = false; }
    }
    const touch = () => { dirty = true; setSt('Unsaved changes…'); clearTimeout(timer); timer = setTimeout(save, 900); };
    $('#ttl').oninput = (e) => { cur.title = e.target.value; touch(); };
    const guard = (e) => { if (dirty || saving) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', guard);
    const keys = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); clearTimeout(timer); save(); } };
    document.addEventListener('keydown', keys);
    cleanup = () => { clearTimeout(timer); clearTimeout(retry); window.removeEventListener('beforeunload', guard); document.removeEventListener('keydown', keys); if (dirty) save(); };

    $('#back').onclick = async () => { clearTimeout(timer); await save(); ME = await api('GET', 'client/me').catch(() => ME); location.hash = ''; };
    $$('.dev button').forEach((b) => (b.onclick = () => { $$('.dev button').forEach((x) => x.classList.toggle('on', x === b)); $('#frame').style.width = b.dataset.w; }));

    function insertHtml(text) {
      const p = Math.min(caret.html, cur.html.length);
      cur.html = cur.html.slice(0, p) + text + cur.html.slice(p); caret.html = p + text.length; touch(); show('html');
    }

    function show(t) {
      tab = t; $$('#etabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
      const body = $('#pbody');
      if (CODE.includes(t)) {
        body.innerHTML = `<textarea id="code" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="${label[t]} code"></textarea>`;
        const ta = $('#code'); ta.value = cur[t]; ta.setSelectionRange(caret[t], caret[t]);
        ta.oninput = () => { cur[t] = ta.value; caret[t] = ta.selectionStart; touch(); };
        ta.onkeyup = ta.onclick = () => (caret[t] = ta.selectionStart);
        ta.onkeydown = (e) => {
          if (e.key !== 'Tab') return;
          e.preventDefault(); const a = ta.selectionStart, b = ta.selectionEnd;
          ta.value = ta.value.slice(0, a) + '  ' + ta.value.slice(b); ta.setSelectionRange(a + 2, a + 2); ta.oninput();
        };
        return;
      }
      body.innerHTML = '<div class="panel" id="panel"></div>';
      ({ wp: wpPanel, forms: formsPanel, help: helpPanel, site: sitePanel }[t])($('#panel'));
    }
    $('#etabs').onclick = (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.t); };

    /* WordPress */
    function wpPanel(p) {
      const w = site.wp;
      p.innerHTML = `<h3>Connect WordPress</h3><p class="hint">Pull the latest posts from any public WordPress blog into your page. Read-only and refreshed automatically every hour.</p>
        ${w ? `<div class="sub"><b>${esc(w.name)}</b> <span class="pill active">connected</span><dl><dt>Address</dt><dd>${esc(w.url)}</dd><dt>Posts</dt><dd>${w.count} imported</dd><dt>Synced</dt><dd>${esc(new Date(w.at).toLocaleString())}</dd></dl>
          <div class="acts" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" id="w-ins">Insert posts block</button><button class="btn g sm" id="w-sync">Sync now</button><button class="btn d sm" id="w-off">Disconnect</button></div></div>
          <p class="hint">The marker <code>&lt;!--WP_POSTS--&gt;</code> becomes a styled post grid. Prefer custom markup? Your JavaScript can read <code>window.WP_DATA.posts</code> (title <code>t</code>, excerpt <code>x</code>, link <code>u</code>, date <code>d</code>, image <code>i</code>).</p>`
        : `<label for="w-url">WordPress site address</label><input id="w-url" placeholder="myblog.com" autocapitalize="none"><p class="err" id="w-err"></p><button class="btn" id="w-go">Connect &amp; import posts</button>
          <p class="hint" style="margin-top:14px">Needs the standard WordPress REST API (<code>/wp-json</code>), which is on by default. Private sites and sites that block it can't be imported.</p>`}`;
      const reload = async () => { site = (await api('GET', 'client/sites/' + id)).site; refresh(); wpPanel(p); };
      if (w) {
        $('#w-ins').onclick = () => insertHtml('\n<section id="blog"><h2>Latest from our blog</h2>\n<!--WP_POSTS-->\n</section>\n');
        $('#w-sync').onclick = () => run(async () => { await api('POST', `client/sites/${id}/wp/sync`, {}); await reload(); }, 'Synced');
        $('#w-off').onclick = () => run(async () => { await api('DELETE', `client/sites/${id}/wp`); await reload(); }, 'Disconnected');
      } else {
        $('#w-go').onclick = async (e) => {
          $('#w-err').textContent = ''; e.target.disabled = true; e.target.textContent = 'Connecting…';
          try { const r = await api('POST', `client/sites/${id}/wp`, { url: $('#w-url').value }); toast('Imported ' + r.found + ' posts'); await reload(); }
          catch (err) { $('#w-err').textContent = err.message; e.target.disabled = false; e.target.textContent = 'Connect & import posts'; }
        };
      }
    }

    /* Forms */
    async function formsPanel(p) {
      p.innerHTML = `<h3>Contact form inbox</h3><p class="hint">Any form that posts to <code>/_form/${esc(site.slug)}</code> lands here. No PHP needed.</p><div class="acts" style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0"><button class="btn sm" id="f-ins">Insert contact form</button><button class="btn d sm" id="f-clr">Clear inbox</button></div><div id="f-list" class="hint">Loading…</div>`;
      $('#f-ins').onclick = () => insertHtml('\n' + SNIP_FORM(site.slug));
      $('#f-clr').onclick = () => { if (confirm('Delete all messages?')) run(async () => { await api('DELETE', `client/sites/${id}/submissions`); formsPanel(p); }, 'Inbox cleared'); };
      try {
        const { items } = await api('GET', `client/sites/${id}/submissions`);
        $('#f-list').innerHTML = items.length ? items.map((m) => `<div class="sub"><span class="hint">${esc(new Date(m.at).toLocaleString())}</span><dl>${Object.entries(m.fields).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>`).join('') : 'No messages yet. Fill in your live form to test it.';
      } catch (e) { $('#f-list').textContent = e.message; }
    }

    function helpPanel(p) {
      p.innerHTML = `<h3>About PHP on a free trial</h3><p>Trial sites are <b>HTML, CSS and JavaScript</b>. PHP is not executed on free trials: running code from anyone who signs up would put every other site at risk.</p>
        <p><b>What you can do here instead</b></p><p>• Contact forms with a built-in inbox (Forms tab)<br>• Show your WordPress posts (WordPress tab)<br>• Call public APIs with JavaScript <code>fetch()</code><br>• Everything saves automatically to our database</p>
        <p><b>Need real PHP, WordPress hosting, a database or a store?</b> We build and migrate those on your own domain.</p><a class="btn" href="/#quote">Request an upgrade</a>
        <p class="hint" style="margin-top:14px">Tip: pages run in a sandbox, so <code>localStorage</code> and cookies are not available. Use the form inbox or WordPress for data.</p>`;
    }

    function sitePanel(p) {
      p.innerHTML = `<h3>Site details</h3><dl class="sub" style="display:grid;grid-template-columns:110px 1fr;gap:6px 10px"><dt>Live address</dt><dd><a href="${esc(liveUrl(site))}" target="_blank" rel="noopener">${esc(shownUrl(site))}</a> <button class="btn g sm" id="cp">Copy</button></dd>
        <dt>Backup link</dt><dd>${esc(location.host + site.path)}</dd><dt>Status</dt><dd><span class="pill ${esc(site.status)}">${esc(site.status)}</span></dd>
        <dt>Plan</dt><dd>${site.plan === 'full' ? 'Full plan, no expiry' : 'Free trial · ends ' + esc(fdate(site.expiresAt)) + ' (' + site.daysLeft + ' days)'}</dd><dt>Views</dt><dd>${site.views}</dd><dt>Created</dt><dd>${esc(fdate(site.createdAt))}</dd></dl>
        <p class="hint">Want to keep your site after the trial, or use your own domain? <a href="/#quote">Talk to us</a>.</p>
        <button class="btn d sm" id="del" style="margin-top:12px">Delete this site</button>`;
      $('#cp').onclick = () => navigator.clipboard && navigator.clipboard.writeText(liveUrl(site)).then(() => toast('Link copied'));
      $('#del').onclick = () => {
        if (!confirm('Delete "' + site.title + '" permanently? This cannot be undone.')) return;
        run(async () => { dirty = false; clearTimeout(timer); await api('DELETE', 'client/sites/' + id); ME = await api('GET', 'client/me'); location.hash = ''; }, 'Site deleted');
      };
    }

    show('html');
  }

  boot();
})();
