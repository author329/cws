/* Tiny persistent store: one JSON file, written atomically (tmp file + rename), serialised writes.
   Plenty for a services-company site (thousands of quotes). Swap for a SQL DB if you outgrow it. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const defaults = require('./defaults');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');
const clone = (o) => JSON.parse(JSON.stringify(o));

let db;
let writing = Promise.resolve();

function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    // forward-compat: fill anything new
    db.settings = { ...clone(defaults.settings), ...db.settings };
    db.content = { ...clone(defaults.content), ...db.content };
    db.pricing = db.pricing || clone(defaults.pricing);
    db.quotes = db.quotes || [];
    db.subscribers = db.subscribers || [];
    db.counter = db.counter || db.quotes.length;
  } else {
    db = {
      secret: crypto.randomBytes(32).toString('hex'),
      admin: null,
      settings: clone(defaults.settings),
      pricing: clone(defaults.pricing),
      content: clone(defaults.content),
      quotes: [],
      subscribers: [],
      counter: 0,
    };
    flushSync();
  }
  return db;
}

function flushSync() {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
}

function save() {
  writing = writing.then(
    () =>
      new Promise((res, rej) => {
        const tmp = FILE + '.' + process.pid + '.tmp';
        fs.writeFile(tmp, JSON.stringify(db, null, 2), { mode: 0o600 }, (e) => {
          if (e) return rej(e);
          fs.rename(tmp, FILE, (e2) => (e2 ? rej(e2) : res()));
        });
      })
  );
  return writing;
}

/* Coalesced save for autosave traffic: many edits within `ms` become one disk write.
   The promise resolves only after the data is really on disk. */
let timer = null, waiters = [];
function saveSoon(ms = 700) {
  return new Promise((res, rej) => {
    waiters.push([res, rej]);
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      const w = waiters; waiters = [];
      save().then(() => w.forEach(([r]) => r()), (e) => w.forEach(([, j]) => j(e)));
    }, ms);
  });
}

module.exports = { load, save, saveSoon, get: () => db, DATA_DIR };
