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

function transaction(id, categoryId) {
  return {
    id, type: 'expense', amountMinor: 1250, date: '2026-12-01', categoryId, note: 'خبز',
  };
}

function categories() {
  return [{ id: 'cat-1', name: 'طعام' }, { id: 'cat-2', name: 'مواصلات' }];
}

function limits() {
  return [
    { categoryId: 'cat-1', month: '2026-12', amountMinor: 50000 },
    { categoryId: 'cat-2', month: '2026-12', amountMinor: 20000 },
    { categoryId: 'cat-1', month: '2026-11', amountMinor: 40000 },
  ];
}

function validBackup() {
  return { version: 1, transactions: [transaction('txn-1', 'cat-1')], categories: categories(), limits: limits() };
}

function normalize(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const storage = dom.window.localStorage;
  storage.setItem(KEY, JSON.stringify(validBackup().transactions));
  storage.setItem(CAT_KEY, JSON.stringify(categories()));
  storage.setItem(LIMIT_KEY, JSON.stringify(limits()));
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
  return { api: dom.window.__mizan, storage, writes };
}

test('step 34.1: validateBackup rejects dangling category ids, duplicate ids and duplicate month limits but stays pure', () => {
  const { api, storage, writes } = loadApp();
  const raw = [KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key));
  const snapshot = JSON.stringify(validBackup());

  assert.deepEqual(normalize(api.validateBackup(validBackup())), { ok: true, error: '' });
  const uncategorized = validBackup();
  uncategorized.transactions = [transaction('txn-1', null)];
  assert.deepEqual(normalize(api.validateBackup(uncategorized)), { ok: true, error: '' });

  const danglingTransaction = validBackup();
  danglingTransaction.transactions = [transaction('txn-1', 'cat-missing')];
  const danglingLimit = validBackup();
  danglingLimit.limits = [{ categoryId: 'cat-missing', month: '2026-12', amountMinor: 50000 }];
  const duplicateTransactionIds = validBackup();
  duplicateTransactionIds.transactions = [transaction('txn-1', 'cat-1'), transaction('txn-1', null)];
  const duplicateCategoryIds = validBackup();
  duplicateCategoryIds.categories = [categories()[0], { ...categories()[0] }];
  const duplicateMonthLimits = validBackup();
  duplicateMonthLimits.limits = [limits()[0], { ...limits()[0], amountMinor: 60000 }];

  [danglingTransaction, danglingLimit, duplicateTransactionIds, duplicateCategoryIds, duplicateMonthLimits]
    .forEach((candidate) => {
      const result = normalize(api.validateBackup(candidate));
      assert.equal(result.ok, false, `must reject ${JSON.stringify(candidate)}`);
      assert.match(result.error, ARABIC);
    });

  assert.equal(JSON.stringify(validBackup()), snapshot, 'the input backup is not mutated');
  assert.deepEqual([KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key)), raw);
  assert.equal(writes.count, 0);

  const body = appSource.match(/function validateBackup\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(body);
  for (const name of ['categoryIds', 'transactionIds', 'limitKeys', 'validateTransaction', 'validateCategory', 'validateLimit']) {
    assert.match(body[0], new RegExp(name));
  }
  assert.doesNotMatch(body[0], /localStorage|getStorage|\.setItem|saveTransactions|saveCategories|saveLimits/);
});
