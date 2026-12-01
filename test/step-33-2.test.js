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
const ARABIC = /[\u0600-\u06FF]/;

const transaction = {
  id: 'txn-1', type: 'expense', amountMinor: 1250, date: '2026-12-01', categoryId: 'cat-1', note: 'خبز',
};
const category = { id: 'cat-1', name: 'طعام' };
const limit = { categoryId: 'cat-1', month: '2026-12', amountMinor: 50000 };

function backup(overrides = {}) {
  return {
    version: 1,
    transactions: [transaction],
    categories: [category],
    limits: [limit],
    ...overrides,
  };
}

function normalize(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const storage = dom.window.localStorage;
  storage.setItem(KEY, JSON.stringify([transaction]));
  storage.setItem(CAT_KEY, JSON.stringify([category]));
  storage.setItem(LIMIT_KEY, JSON.stringify([limit]));
  dom.window.eval(`${appSource}\nwindow.__mizan = { validateBackup };`);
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

test('step 33.2: validateBackup accepts a sound backup and rejects wrong versions, shapes, records and holes without writing', () => {
  const { api, storage, writes } = loadApp();
  const raw = [KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key));
  const snapshot = JSON.stringify(backup());

  assert.deepEqual(normalize(api.validateBackup(backup())), { ok: true, error: '' });

  const rejects = [
    backup({ version: 2 }),
    backup({ version: '1' }),
    backup({ transactions: {} }),
    backup({ transactions: null }),
    backup({ categories: 'x' }),
    backup({ limits: { 'cat-1': 1 } }),
    backup({ transactions: [transaction, { ...transaction, amountMinor: -5 }, transaction] }),
    backup({ categories: [{ id: 'cat-2', name: 'Groceries' }] }),
    backup({ limits: [{ categoryId: 'cat-1', month: '2026-12', amountMinor: 0 }] }),
    backup({ transactions: [, transaction] }),
    backup({ categories: [category, ,] }),
    backup({ limits: [, limit] }),
    null,
    [],
    'not an object',
    { ...backup(), extra: 1 },
  ];
  rejects.forEach((candidate) => {
    const result = normalize(api.validateBackup(candidate));
    assert.equal(result.ok, false, `must reject ${JSON.stringify(candidate)}`);
    assert.match(result.error, ARABIC);
  });

  assert.equal(JSON.stringify(backup()), snapshot, 'validateBackup must not mutate its input');
  assert.deepEqual([KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key)), raw);
  assert.equal(writes.count, 0);

  const body = appSource.match(/function validateBackup\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(body, 'validateBackup is defined in app.js');
  for (const validator of ['validateTransaction', 'validateCategory', 'validateLimit']) {
    assert.match(body[0], new RegExp(validator));
  }
  assert.doesNotMatch(body[0], /localStorage|getStorage|\.setItem|saveTransactions|saveCategories|saveLimits/);
});
