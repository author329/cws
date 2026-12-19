/* Default content. On first run this seeds data/db.json; after that everything is edited in /admin. */
module.exports = {
  settings: {
    siteName: 'Cloudy Web Services',
    tagline: 'Your Digital World, Our Expertise.',
    whatsapp: '', // digits with country code, e.g. 8801XXXXXXXXX
    email: '',
    phone: '',
    address: 'Dhaka, Bangladesh',
    hours: 'Sat–Thu, 10:00–19:00 (GMT+6)',
    facebook: '',
    linkedin: '',
    siteUrl: '', // e.g. https://cloudywebservices.com  (used for sitemap + SEO)
    usdRate: 0.0083, // 1 BDT in USD, shown on the calculator
  },
  pricing: {
    types: {
      landing: { l: 'Landing page', p: 6000, d: 5 },
      business: { l: 'Business website', p: 12000, d: 10 },
      shop: { l: 'E-commerce store', p: 30000, d: 21 },
      app: { l: 'Custom web app', p: 50000, d: 35 },
    },
    perPage: 1500,
    freePages: 3,
    complexity: {
      standard: { l: 'Standard', m: 1 },
      custom: { l: 'Custom design', m: 1.3 },
      premium: { l: 'Premium + motion', m: 1.6 },
    },
    features: {
      seo: { l: 'SEO setup', p: 4000, d: 2 },
      blog: { l: 'Blog / CMS', p: 3000, d: 2 },
      pay: { l: 'Payment integration', p: 6000, d: 4 },
      lang: { l: 'Bangla + English', p: 5000, d: 3 },
    },
    domain: { own: { l: 'I own a domain', p: 0 }, help: { l: 'Help me choose & register', p: 1000 } },
    hosting: { own: { l: 'I have hosting', p: 0 }, setup: { l: 'Set up hosting for me', p: 2000 } },
    maint: {
      none: { l: 'No plan', p: 0 },
      basic: { l: 'Basic (monthly)', p: 1500 },
      pro: { l: 'Pro (monthly)', p: 3500 },
    },
  },
  content: {
    plans: [
      { n: 'Starter', p: 'From ৳6,000', f: ['Up to 3 pages', 'Mobile responsive', 'Contact form', '1 revision round'], hot: false },
      { n: 'Business', p: 'From ৳12,000', f: ['Up to 10 pages', 'SEO basics', 'Blog / CMS', 'Priority support'], hot: true },
      { n: 'Custom', p: 'Get a quote', f: ['E-commerce / web apps', 'Custom features', 'Dedicated timeline', 'Ongoing maintenance'], hot: false },
    ],
    // Left empty on purpose: add real client work in Admin > Content. The section hides itself while empty.
    projects: [],
    reviews: [],
    faq: [
      { q: 'How long does a website take?', a: 'A landing page can be ready in about a week; a business site takes around 2 weeks. The calculator gives a working-day estimate for your exact scope, and your written proposal confirms the timeline.' },
      { q: 'Do I own my website, domain and hosting?', a: 'Yes. Your domain and hosting are registered in your name and you receive all source files and logins at handover.' },
      { q: 'How does payment work?', a: 'We agree scope and price in a written proposal first. Work is typically split into milestones. Payments are arranged directly with us (bKash, Nagad, bank transfer or international transfer); no payments are taken on this website.' },
      { q: 'Can you work with international clients?', a: 'Yes. We work with clients in Bangladesh and worldwide, with prices shown in BDT or USD.' },
      { q: 'What happens after launch?', a: 'You get a support window after launch, and optional monthly maintenance plans cover updates, backups, security and small changes.' },
      { q: 'Is the calculator price final?', a: 'It is an estimate based on our price list. We confirm an exact, binding quote after reviewing your project details.' },
    ],
  },
};
