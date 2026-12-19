/* CWS public site. All content and prices come from /api/config (edited in /admin). */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u) ? esc(u) : '#');
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const toast = (m, e) => { const t = $('#toast'); t.textContent = m; t.className = 'on' + (e ? ' err' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 4200); };

  const SERVICES = [
    { id: 'web', t: 'Website Development', d: 'Fast, responsive websites built to convert.', i: 'M3 5h18v14H3zM3 9h18' },
    { id: 'soft', t: 'Software Development', d: 'Custom tools and business systems.', i: 'M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14' },
    { id: 'domain', t: 'Domain Registration', d: 'Guidance on choosing and registering your domain.', i: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18' },
    { id: 'host', t: 'Web Hosting', d: 'Hosting setup on your own or a recommended provider.', i: 'M4 5h16v5H4zM4 14h16v5H4zM8 7.5h.01M8 16.5h.01' },
    { id: 'uiux', t: 'UI/UX Design', d: 'Interfaces people enjoy using.', i: 'M4 4h16v12H4zM8 20h8M12 16v4' },
    { id: 'graphic', t: 'Graphic Design', d: 'Logos, brand kits and social creatives.', i: 'M12 3l3 6 6 1-4.5 4.5L18 21l-6-3-6 3 1.5-6.5L3 10l6-1z' },
    { id: 'mkt', t: 'Digital Marketing', d: 'SEO, social and ads that bring customers.', i: 'M3 17l6-6 4 4 8-8M15 7h6v6' },
    { id: 'maint', t: 'Website Maintenance', d: 'Updates, backups and fixes, handled.', i: 'M14 6l4 4-9 9H5v-4zM13 7l4 4' },
    { id: 'it', t: 'IT Support', d: 'Practical help when tech gets in the way.', i: 'M4 13a8 8 0 0116 0M4 13v4h3v-5H4M20 13v4h-3v-5h3' },
  ];
  const GOALS = { site: ['web', 'uiux', 'domain', 'host'], sell: ['web', 'mkt', 'maint'], customers: ['mkt', 'graphic', 'web'], custom: ['soft', 'uiux', 'it'] };
  const GRAD = ['#0B1B35,#318CE7', '#318CE7,#73C9FF', '#123a6b,#73C9FF', '#0B1B35,#73C9FF', '#14407a,#318CE7', '#0B1B35,#14407a'];
  const SYM = { BDT: '৳', USD: '$' };
  const ico = (p) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;

  let CFG, cur = 'BDT', est = null, selection = null;

  /* theme: saved choice, else OS preference */
  const prefersDark = matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = store.get('cws_theme') || (prefersDark ? 'dark' : 'light');
  $('#th').onclick = () => { const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = d; store.set('cws_theme', d); };

  /* nav */
  const nav = $('.nav');
  const onScroll = () => nav.classList.toggle('s', scrollY > 40);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  $('#bg').onclick = () => { const o = $('#links').classList.toggle('open'); $('#bg').setAttribute('aria-expanded', o); };
  $$('#links a').forEach((a) => (a.onclick = () => { $('#links').classList.remove('open'); $('#bg').setAttribute('aria-expanded', 'false'); }));
  const spy = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) $$('#links a:not(.btn)').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-45% 0px -50% 0px' });
  $$('main section[id]').forEach((s) => spy.observe(s));

  /* reveal */
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
  const reveal = () => $$('.rv:not(.in)').forEach((e) => io.observe(e));

  /* ---------- render from config ---------- */
  function render() {
    const { settings: s, content: c } = CFG;
    document.title = `${s.siteName} (CWS) | Websites, Software & Digital Marketing in Bangladesh`;
    $('#brand').textContent = 'CWS';
    $$('.brand2').forEach((e) => { if (e.textContent !== 'CWS') e.textContent = s.siteName; });
    $('#f-tag').textContent = s.tagline || '';
    $('#yr').textContent = new Date().getFullYear();

    $('#services-grid').innerHTML = SERVICES.map((x) => `<article class="card rv" data-id="${x.id}">${ico(x.i)}<h3>${x.t}</h3><p>${x.d}</p></article>`).join('');

    const hasP = c.projects.length > 0;
    $('#projects').hidden = !hasP; $('a[data-opt=projects]').hidden = !hasP;
    $('#projects-grid').innerHTML = c.projects.map((p, i) => `<div class="card rv"><div class="pf" style="background:linear-gradient(135deg,${GRAD[i % GRAD.length]})">${esc(p.n)}${p.u ? `<a class="vis" href="${safeUrl(p.u)}" target="_blank" rel="noopener">Visit ↗</a>` : ''}</div><b>${esc(p.n)}</b><p>${esc(p.c)}${p.s ? ' · <span class="tag">Sample project</span>' : ''}</p></div>`).join('');

    $('#plans-grid').innerHTML = c.plans.map((p) => `<div class="card price rv ${p.hot ? 'hot' : ''}"><h4>${esc(p.n)}</h4><h3>${esc(p.p)}</h3><ul>${p.f.map((f) => `<li>${esc(f)}</li>`).join('')}</ul><a class="btn ${p.hot ? '' : 'l'} sm" href="#quote">Get started</a></div>`).join('');

    $('#reviews').hidden = !c.reviews.length;
    $('#reviews-grid').innerHTML = c.reviews.map((r) => `<figure class="card rv" style="margin:0"><blockquote class="q" style="margin:0 0 14px">“${esc(r.q)}”</blockquote><figcaption><b>${esc(r.n)}</b><br><span class="note">${esc(r.r)}</span></figcaption></figure>`).join('');

    $('#faq').hidden = !c.faq.length;
    $('#faq-list').innerHTML = c.faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('');

    const wa = s.whatsapp ? `https://wa.me/${s.whatsapp}` : '';
    const cards = [];
    if (s.whatsapp) cards.push(['WhatsApp', `<a class="ct" href="${wa}" target="_blank" rel="noopener">+${esc(s.whatsapp)}</a>`]);
    if (s.email) cards.push(['Email', `<a class="ct" href="mailto:${esc(s.email)}">${esc(s.email)}</a>`]);
    if (s.phone) cards.push(['Phone', `<a class="ct" href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">${esc(s.phone)}</a>`]);
    if (s.address) cards.push(['Location', `<span>${esc(s.address)}</span>`]);
    if (s.hours) cards.push(['Hours', `<span>${esc(s.hours)}</span>`]);
    $('#contact').hidden = !cards.length;
    $('#contact-grid').innerHTML = cards.map(([h, b]) => `<div class="card rv"><h3>${h}</h3>${b}</div>`).join('');
    $('#f-social').innerHTML = [['Facebook', s.facebook], ['LinkedIn', s.linkedin]].filter((x) => x[1]).map(([n, u]) => `<a href="${safeUrl(u)}" target="_blank" rel="noopener">${n}</a>`).join('');

    const fab = $('#wa-fab'); fab.hidden = !wa; if (wa) fab.href = wa + '?text=' + encodeURIComponent('Hi ' + s.siteName + ', I have a question.');

    buildCalc(); reveal();
  }

  /* finder */
  $$('.chip').forEach((c) => (c.onclick = () => {
    $$('.chip').forEach((x) => { x.classList.toggle('on', x === c); x.setAttribute('aria-pressed', x === c); });
    const ids = GOALS[c.dataset.g];
    $$('#services-grid .card').forEach((k) => k.classList.toggle('hl', ids.includes(k.dataset.id)));
    $('#finder-out').textContent = 'Recommended for you: ' + ids.map((i) => SERVICES.find((s) => s.id === i).t).join(', ') + '.';
  }));

  /* ---------- calculator ---------- */
  const fmt = (n) => CWSCalc.money(n, cur, { BDT: 1, USD: CFG.settings.usdRate }, SYM);
  const opts = (o) => Object.entries(o).map(([v, x]) => `<option value="${esc(v)}">${esc(x.l)}${x.p ? ` (+৳${x.p.toLocaleString('en-US')})` : ''}</option>`).join('');

  function buildCalc() {
    const P = CFG.pricing;
    const keep = (id) => $(id).value;
    const prev = selection;
    $('#c-type').innerHTML = opts(P.types);
    $('#c-cx').innerHTML = Object.entries(P.complexity).map(([v, x]) => `<option value="${esc(v)}">${esc(x.l)} (×${x.m})</option>`).join('');
    $('#c-dom').innerHTML = opts(P.domain); $('#c-host').innerHTML = opts(P.hosting); $('#c-mt').innerHTML = opts(P.maint);
    $('#c-feat').innerHTML = Object.entries(P.features).map(([v, x]) => `<label class="chk"><input type="checkbox" value="${esc(v)}"> ${esc(x.l)} <span class="note">+৳${x.p.toLocaleString('en-US')}</span></label>`).join('');
    if (!buildCalc.done) {
      $('#calc').addEventListener('input', runCalc);
      $('#c-cur').onchange = (e) => { cur = e.target.value; runCalc(); };
      buildCalc.done = true;
    }
    runCalc();
  }

  function runCalc() {
    selection = {
      type: $('#c-type').value, pages: $('#c-pages').value, cx: $('#c-cx').value,
      features: $$('#c-feat input:checked').map((i) => i.value),
      dom: $('#c-dom').value, host: $('#c-host').value, mt: $('#c-mt').value,
    };
    try { est = CWSCalc.estimate(CFG.pricing, selection); } catch { return; }
    $('#c-out').innerHTML = est.lines.map((r) => `<tr><td>${esc(r[0])}</td><td>${fmt(r[1])}</td></tr>`).join('');
    $('#c-total').textContent = fmt(est.oneTime);
    $('#c-mo').textContent = est.monthly ? `+ ${fmt(est.monthly)} / month maintenance` : 'No monthly plan selected';
    $('#c-days').textContent = `≈ ${est.days} working days`;
    const q = $('#q-est'); q.hidden = false;
    q.textContent = `Estimate attached: ${fmt(est.oneTime)} one-time${est.monthly ? ' + ' + fmt(est.monthly) + '/mo' : ''}, ≈ ${est.days} working days (${est.summary.type}, ${est.summary.pages} pages)`;
  }
  $('#c-pages').addEventListener('blur', (e) => { const n = Math.min(50, Math.max(1, Math.floor(+e.target.value) || 1)); e.target.value = n; runCalc(); });

  /* ---------- quote ---------- */
  const post = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch {}
    return { status: r.status, ...j };
  };

  $('#qf').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, d = Object.fromEntries(new FormData(f)), btn = $('#q-btn');
    ['name', 'email', 'msg'].forEach((k) => { $('#e-' + k).textContent = ''; f[k].removeAttribute('aria-invalid'); });
    const er = {};
    if (d.name.trim().length < 2) er.name = 'Please enter your name';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email.trim())) er.email = 'Enter a valid email';
    if (d.msg.trim().length < 10) er.msg = 'Tell us a little more (10+ characters)';
    const showErr = (er) => { Object.entries(er).forEach(([k, v]) => { $('#e-' + k).textContent = v; f[k].setAttribute('aria-invalid', 'true'); }); f[Object.keys(er)[0]].focus(); };
    if (Object.keys(er).length) { showErr(er); return toast('Please fix the highlighted fields', true); }

    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const r = await post('/api/quote', { ...d, est: selection });
      if (r.ok) return done(r.id, d);
      if (r.status === 422 && r.errors) { showErr(r.errors); return toast(r.error, true); }
      toast(r.error || 'Something went wrong. Please try again or contact us directly.', true);
    } catch {
      toast('Network problem. Check your connection and try again.', true);
    } finally { btn.disabled = false; btn.textContent = 'Request Quote'; }
  };

  function done(id, d) {
    const s = CFG.settings;
    $('#q-id').textContent = id;
    const text = `Hi ${s.siteName}, I just sent quote request ${id}. I'm ${d.name}. ${est ? `Estimate: ${fmt(est.oneTime)}.` : ''}`;
    const wa = $('#q-wa'); wa.hidden = !s.whatsapp; if (s.whatsapp) wa.href = `https://wa.me/${s.whatsapp}?text=${encodeURIComponent(text)}`;
    const m = $('#q-mail'); m.hidden = !s.email; if (s.email) m.href = `mailto:${s.email}?subject=${encodeURIComponent('Quote ' + id)}&body=${encodeURIComponent(text)}`;
    $('#qf').hidden = true; $('#q-est').hidden = true;
    const box = $('#q-done'); box.hidden = false; box.focus();
    $('#qf').reset();
  }
  $('#q-again').onclick = () => { $('#q-done').hidden = true; $('#qf').hidden = false; $('#q-est').hidden = false; $('#q-name').focus(); };
  $('#c-req').addEventListener('click', () => { if ($('#q-done').hidden === false) $('#q-again').click(); });

  /* newsletter */
  $('#nl').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, email = f.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return toast('Enter a valid email', true);
    try {
      const r = await post('/api/subscribe', { email, website: f.website.value });
      if (r.ok) { f.reset(); toast('Thanks! You are subscribed.'); } else toast(r.error || 'Could not subscribe', true);
    } catch { toast('Network problem. Try again.', true); }
  };

  /* ---------- boot ---------- */
  const hideLoader = () => $('#ld').classList.add('off');
  setTimeout(hideLoader, 2500);
  fetch('/api/config', { headers: { Accept: 'application/json' } })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((c) => { CFG = c; render(); })
    .catch(() => toast('Could not load live prices. Please refresh the page.', true))
    .finally(() => setTimeout(hideLoader, 250));
})();
