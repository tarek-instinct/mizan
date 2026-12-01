const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';
const CAT_KEY = 'mizan.categories.v1';
const LIMIT_KEY = 'mizan.limits.v1';

const transactions = [
  { id: 'txn-1', type: 'expense', amountMinor: 1250, date: '2026-12-01', categoryId: 'cat-1', note: 'خبز' },
  { id: 'txn-2', type: 'income', amountMinor: 900000, date: '2026-12-02', categoryId: null, note: 'راتب' },
];
const categories = [
  { id: 'cat-1', name: 'طعام' },
  { id: 'cat-2', name: 'مواصلات' },
];
const limits = [
  { categoryId: 'cat-1', month: '2026-12', amountMinor: 50000 },
];
const invalid = { id: 'txn-bad', type: 'bogus', amountMinor: 100, date: '2026-12-03', categoryId: null, note: 'خطأ' };

function normalize(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadApp(seed = true) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const storage = dom.window.localStorage;
  if (seed) {
    storage.setItem(KEY, JSON.stringify([...transactions, invalid]));
    storage.setItem(CAT_KEY, JSON.stringify(categories));
    storage.setItem(LIMIT_KEY, JSON.stringify(limits));
  }
  dom.window.eval(`${appSource}\nwindow.__mizan = { buildBackup };`);
  const writes = { count: 0 };
  Object.defineProperty(dom.window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        writes.count += 1;
        storage.setItem(key, value);
      },
    }),
  });
  return { window: dom.window, api: dom.window.__mizan, storage, writes };
}

test('step 31.2: buildBackup returns validated records under a numeric version without writing storage', () => {
  const { window, api, storage, writes } = loadApp();
  const raw = [KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key));
  const backup = api.buildBackup();

  assert.equal(backup.version, 1);
  assert.deepEqual(Object.keys(backup), ['version', 'transactions', 'categories', 'limits']);
  assert.deepEqual(normalize(backup.transactions), transactions);
  assert.deepEqual(normalize(backup.categories), categories);
  assert.deepEqual(normalize(backup.limits), limits);
  assert.equal(backup.transactions.length, 2, 'invalid saved records are filtered by the loaders');
  assert.equal(writes.count, 0);
  assert.deepEqual([KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key)), raw);

  backup.transactions.push(invalid);
  backup.categories[0].name = 'تغيير';
  backup.limits[0].amountMinor = 1;
  const second = api.buildBackup();
  assert.equal(second.version, 1);
  assert.deepEqual(normalize(second.transactions), transactions);
  assert.deepEqual(normalize(second.categories), categories);
  assert.deepEqual(normalize(second.limits), limits);
  assert.deepEqual([KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key)), raw);
  assert.equal(writes.count, 0);

  const empty = loadApp(false);
  assert.deepEqual(normalize(empty.api.buildBackup()), {
    version: 1,
    transactions: [],
    categories: [],
    limits: [],
  });
  assert.equal(empty.writes.count, 0);

  Object.defineProperty(empty.window, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('blocked storage');
    },
  });
  assert.deepEqual(normalize(empty.api.buildBackup()), {
    version: 1,
    transactions: [],
    categories: [],
    limits: [],
  });

  const body = appSource.match(/function buildBackup\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(body);
  for (const loader of ['loadTransactions()', 'loadCategories()', 'loadLimits()']) {
    assert.match(body[0], new RegExp(loader.replace('(', '\\(').replace(')', '\\)')));
  }
  assert.doesNotMatch(body[0], /\.setItem|saveTransactions|saveCategories|saveLimits/);
});
