# Cloudy Web Services: production site

A real, deployable version of the CWS prototype: public website + quote engine + admin panel.
**No npm dependencies.** Needs Node 18+ (22 recommended).

## Run it

```bash
node server.js          # http://localhost:3000   (admin: /admin)
```

On first run an admin account is created and the password is printed once in the console
(or set `ADMIN_USER` / `ADMIN_PASSWORD` first). Change it in **Admin > Settings**.

## What is real now (vs. the prototype)

| Prototype | Now |
|---|---|
| Quotes saved in the visitor's own browser | Quotes are saved on the server, get a reference (CWS-2026-0001), and appear in your admin inbox |
| Price came from the browser | The server **re-prices every quote itself**, so a visitor cannot tamper with the estimate |
| `data.js` edited by hand | Prices, plans, FAQ, projects, testimonials and contact details are edited in **/admin** and go live instantly |
| Fake sample testimonials | Removed. Testimonials/projects sections stay hidden until you add real ones |
| "Admin coming next" | Login, quote pipeline (new, contacted, proposal, won, lost), notes, search, CSV export, backup |
| No alerts | Optional Telegram / webhook alert on each new quote |
| No SEO | Server-rendered meta, JSON-LD (business + FAQ), sitemap.xml, robots.txt, canonical URLs |

Also added: FAQ, contact section, floating WhatsApp button, newsletter that really stores emails,
dark mode that follows the OS, skip link, ARIA/keyboard support, honeypot + rate limiting.

## Free-trial site builder (new)

Visitors can claim a free site, edit it in the browser and publish it instantly.

- **Homepage** has a "Free trial" section with a live "is this name free?" check, then hands off to **/start/**.
- **/start/** is the client portal: sign up / sign in, dashboard, and the editor (HTML / CSS / JS tabs, live preview with
  desktop / tablet / phone widths, **autosave** about 1 second after you stop typing, Ctrl+S to save now).
  Every save is written to `data/db.json` (the database) before the editor shows "Saved".
- Each site is live at `https://<name>.yourdomain.com` and always at `/s/<name>`.
- **WordPress connect**: paste a public WordPress address; the latest posts are imported through the WordPress REST API
  (read-only, refreshed hourly). Put `<!--WP_POSTS-->` in the HTML for a ready-made post grid, or use `window.WP_DATA` in JS.
- **Form inbox**: any `<form method="post" action="/_form/<name>">` stores messages for the client (spam honeypot + rate limit).
- **Admin > Trial sites**: open/close sign-ups, trial length, sites per client, base domain; add clients by hand;
  extend (+7d), suspend/resume, convert to "full plan" (no badge, no expiry), block or delete clients.
- Trial sites show a small "Free trial · built with CWS" badge, are `noindex`, and show a "trial ended" page when expired
  (the owner can still preview). New sign-ups are sent to your Telegram/webhook alerts.

**Turning on `name.yourdomain.com` addresses** (without this, `/s/name` still works):
1. DNS: add a wildcard record `*.yourdomain.com` pointing at the server.
2. SSL: get a wildcard certificate (Cloudflare proxies this for you; Let's Encrypt needs the DNS challenge).
3. Make the Node app receive all hosts (nginx `server_name yourdomain.com *.yourdomain.com;` or Cloudflare), keep `TRUST_PROXY=1`.
4. Set the domain in **Admin > Trial sites** (or `SITE_DOMAIN=yourdomain.com`).

**PHP is deliberately not executed.** Running PHP written by anonymous sign-ups on your server would let any of them read
your database and other clients' sites. Trial sites are static (HTML/CSS/JS) plus the form inbox and WordPress import.
Real PHP / WordPress hosting should be a paid, isolated setup (separate container or hosting account per client).

Client pages are served with `Content-Security-Policy: sandbox` (no same-origin access), so a client's JavaScript cannot
reach your admin session, cookies or API. `localStorage` is unavailable inside sandboxed pages.

## Before you go live (5 minutes)

1. **Admin > Settings**: set WhatsApp number, email, phone, your public site URL, social links.
2. **Admin > Pricing**: confirm your real prices.
3. **Admin > Content**: add real projects and genuine testimonials (with permission).
4. Change the admin password.

## New-quote alerts (optional)

Set environment variables (see `.env.example`):
- Telegram: `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` (create a bot with @BotFather)
- Any webhook (Slack/Discord/Zapier/Make): `WEBHOOK_URL`

## Deploy

Any host that runs Node: a VPS, Render, Railway, Fly.io, cPanel "Setup Node.js App", or Docker.

- Start command: `node server.js`  ·  Set `NODE_ENV=production`
- Behind a proxy / Cloudflare / PaaS: set `TRUST_PROXY=1` so rate limiting sees real visitor IPs.
- **Persist the `data/` folder** (or point `DATA_DIR` at a persistent disk/volume). It holds `db.json`
  with all quotes, subscribers and settings. On hosts with an ephemeral filesystem, data is lost
  on redeploy unless you attach a disk.
- Serve over HTTPS (the host or Cloudflare usually does this). Admin cookies become `Secure` automatically.
- Docker: `docker build -t cws . && docker run -p 3000:3000 -v cws-data:/data -e ADMIN_PASSWORD=... cws`

Back up: Admin > Settings > Download backup, and copy `data/db.json` regularly.

## Security notes

- Admin passwords hashed with scrypt; sessions are signed, HttpOnly, SameSite=Strict, 12h, and all
  die when the password changes. State-changing admin calls require a custom header (CSRF guard).
- Login limited to 8 tries / 15 min per IP; quotes 5/hour per IP.
- Strict CSP (no inline scripts), HSTS in production, no framing, path-traversal-safe static server.
- All user text is escaped on output; CSV export neutralises spreadsheet formula injection.
- Payments are intentionally not on the site (as in the prototype). bKash/Nagad/SSLCommerz would be a separate, deliberate step.

## Layout

```
server.js            HTTP server, API, admin API, static files
lib/                 store (JSON db), auth, calc (shared with browser), defaults
public/              website (index.html, css, js) and /admin panel
lib/trials.js        free-trial sites: accounts, hosting, editor API, WordPress import, form inbox
lib/templates.js     starter templates (business, portfolio, restaurant, blank)
public/start/        client portal + editor
test/api.test.js     npm test  (22 tests: auth, CSRF, pricing, injection, limits, trial sites, SSRF, isolation)
```

## Scaling later

`data/db.json` comfortably handles thousands of quotes. If you outgrow it, replace `lib/store.js`
with SQLite/Postgres; nothing else depends on how data is stored.
