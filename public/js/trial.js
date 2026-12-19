/* Homepage free-trial hook: live "is my site name free?" check, then hand off to /start/. */
(() => {
  const $ = (s) => document.querySelector(s);
  const sec = $('#trial'); if (!sec) return;
  const slug = $('#tr-slug'), msg = $('#tr-msg'), box = $('.tr-url');
  let t, last = '';
  fetch('/api/trial/info').then((r) => r.json()).then((c) => {
    if (!c.enabled) return;
    sec.hidden = false; $('#nav-trial').hidden = false; $('#hero-trial').hidden = false;
    if (c.domain) $('#tr-dom').textContent = '.' + c.domain; else $('#tr-pre').textContent = location.host + '/s/';
    slug.addEventListener('input', () => {
      slug.value = slug.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
      clearTimeout(t); box.className = 'tr-url'; msg.className = 'note'; msg.textContent = '';
      if (slug.value.length < 3) return;
      t = setTimeout(async () => {
        const v = slug.value; last = v;
        try {
          const j = await (await fetch('/api/trial/check?slug=' + encodeURIComponent(v))).json();
          if (v !== last) return;
          box.classList.add(j.available ? 'ok' : 'bad');
          msg.className = 'note ' + (j.available ? 'ok' : 'bad');
          msg.textContent = j.available ? '✓ ' + v + ' is available. Claim it free for ' + c.days + ' days.' : j.reason;
        } catch {}
      }, 350);
    });
    $('#tr-form').addEventListener('submit', (e) => {
      e.preventDefault();
      location.href = '/start/' + (slug.value ? '?slug=' + encodeURIComponent(slug.value) : '') + '#register';
    });
  }).catch(() => {});
})();
