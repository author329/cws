/* Starter templates for trial sites. {{title}} and {{slug}} are replaced when a site is created. */
const reveal = `// Fade sections in as they scroll into view
const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('in')), { threshold: 0.15 });
document.querySelectorAll('section').forEach((s) => { s.classList.add('rv'); io.observe(s); });
const y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear();`;

const base = `*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.6;color:var(--fg);background:var(--bg)}
a{color:inherit}.btn{display:inline-block;background:var(--ac);color:#fff;padding:12px 24px;border-radius:12px;text-decoration:none;font-weight:600;border:0;cursor:pointer;font:inherit;font-weight:600}
.rv{opacity:0;transform:translateY(24px);transition:.7s}.rv.in{opacity:1;transform:none}
section{padding:70px 6vw}h1,h2,h3{line-height:1.15;margin:0 0 .5em}input,textarea{width:100%;padding:12px;border:1px solid #cfd8e6;border-radius:10px;font:inherit;margin:6px 0 12px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px}.card{background:var(--cd);border-radius:16px;padding:24px;box-shadow:0 8px 24px rgba(0,0,0,.07)}
footer{text-align:center;padding:30px;opacity:.7}`;

const contact = `<section id="contact"><h2>Contact</h2>
  <form method="post" action="/_form/{{slug}}" style="max-width:480px">
    <input name="name" placeholder="Your name" required>
    <input name="email" type="email" placeholder="Email" required>
    <textarea name="message" rows="4" placeholder="How can we help?" required></textarea>
    <input name="_gotcha" style="display:none" tabindex="-1" autocomplete="off">
    <button class="btn" type="submit">Send message</button>
  </form></section>`;

module.exports = {
  business: {
    name: 'Business', desc: 'Clean company site with services and a contact form',
    html: `<header class="nav"><b>{{title}}</b><nav><a href="#services">Services</a><a href="#about">About</a><a href="#contact">Contact</a></nav></header>
<section class="hero"><h1>{{title}}</h1><p>Tell visitors in one sentence what you do and who you help.</p><a class="btn" href="#contact">Get in touch</a></section>
<section id="services"><h2>Our services</h2><div class="grid">
  <div class="card"><h3>Service one</h3><p>Describe what makes it valuable.</p></div>
  <div class="card"><h3>Service two</h3><p>Keep it short and clear.</p></div>
  <div class="card"><h3>Service three</h3><p>Add prices or a call to action.</p></div></div></section>
<section id="about"><h2>About us</h2><p>Write a few honest lines about your story, your team and why customers trust you.</p></section>
${contact}
<footer>© <span id="year"></span> {{title}}</footer>`,
    css: `:root{--bg:#f6f9ff;--fg:#0b1b35;--ac:#318ce7;--cd:#fff}${base}
.nav{display:flex;justify-content:space-between;align-items:center;padding:18px 6vw;position:sticky;top:0;background:rgba(246,249,255,.9);backdrop-filter:blur(8px)}.nav nav{display:flex;gap:22px}.nav a{text-decoration:none}
.hero{background:linear-gradient(135deg,#0b1b35,#14407a);color:#fff;text-align:center;padding:110px 6vw}.hero h1{font-size:clamp(2rem,6vw,3.6rem)}.hero p{opacity:.85;max-width:560px;margin:0 auto 24px}`,
    js: reveal,
  },
  portfolio: {
    name: 'Portfolio', desc: 'Dark personal portfolio with a project grid',
    html: `<section class="hero"><p class="tag">Hello, I am</p><h1>{{title}}</h1><p>Designer · Developer · Maker. Replace this with your own line.</p><a class="btn" href="#work">See my work</a></section>
<section id="work"><h2>Selected work</h2><div class="grid">
  <div class="card"><div class="ph"></div><h3>Project one</h3><p>What you built and your role.</p></div>
  <div class="card"><div class="ph"></div><h3>Project two</h3><p>What you built and your role.</p></div>
  <div class="card"><div class="ph"></div><h3>Project three</h3><p>What you built and your role.</p></div></div></section>
${contact}
<footer>© <span id="year"></span> {{title}}</footer>`,
    css: `:root{--bg:#0a0f1d;--fg:#e8eefc;--ac:#7c5cff;--cd:#131b30}${base}
.hero{min-height:80vh;display:flex;flex-direction:column;justify-content:center}.hero h1{font-size:clamp(2.4rem,8vw,5rem);background:linear-gradient(90deg,#73c9ff,#7c5cff);-webkit-background-clip:text;color:transparent}.tag{color:#73c9ff;letter-spacing:.14em;text-transform:uppercase;font-size:.8rem}
.ph{height:140px;border-radius:12px;margin-bottom:14px;background:linear-gradient(135deg,#7c5cff,#318ce7)}input,textarea{background:#131b30;color:var(--fg);border-color:#26324f}`,
    js: reveal,
  },
  restaurant: {
    name: 'Restaurant', desc: 'Warm menu, opening hours and reservation form',
    html: `<section class="hero"><h1>{{title}}</h1><p>Fresh food, warm welcome. Open daily 11:00 – 22:00.</p><a class="btn" href="#contact">Reserve a table</a></section>
<section id="menu"><h2>Our menu</h2><div class="grid">
  <div class="card"><h3>Starters</h3><p>Soup of the day <b>৳250</b></p><p>Crispy rolls <b>৳300</b></p></div>
  <div class="card"><h3>Mains</h3><p>Grilled chicken <b>৳550</b></p><p>Beef curry <b>৳650</b></p></div>
  <div class="card"><h3>Desserts</h3><p>Firni <b>৳200</b></p><p>Ice cream <b>৳220</b></p></div></div></section>
${contact}
<footer>© <span id="year"></span> {{title}}</footer>`,
    css: `:root{--bg:#fff8f0;--fg:#3b2418;--ac:#d9531e;--cd:#fff}${base}
.hero{text-align:center;padding:120px 6vw;background:linear-gradient(rgba(59,36,24,.75),rgba(59,36,24,.75)),linear-gradient(135deg,#d9531e,#f0a14a);color:#fff}.hero h1{font-size:clamp(2.2rem,7vw,4rem)}`,
    js: reveal,
  },
  blank: {
    name: 'Blank', desc: 'Start from scratch with plain HTML, CSS and JS',
    html: `<main>\n  <h1>{{title}}</h1>\n  <p>Edit the HTML, CSS and JS on the left. Your site saves automatically.</p>\n</main>`,
    css: `body{font-family:system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f9ff;color:#0b1b35}\nmain{text-align:center;padding:24px}`,
    js: `console.log('Hello from {{slug}}');`,
  },
};
