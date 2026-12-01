const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';

const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-coffee', name: 'قهوة' },
];

const records = [
  { id: 'txn-food-a', type: 'expense', amountMinor: 3000, date: '2026-12-10', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-food-b', type: 'expense', amountMinor: 2500, date: '2026-12-15', categoryId: 'cat-food', note: 'أرز' },
  { id: 'txn-coffee', type: 'expense', amountMinor: 100, date: '2026-12-11', categoryId: 'cat-coffee', note: 'قهوة' },
  { id: 'txn-uncat', type: 'expense', amountMinor: 700, date: '2026-12-12', categoryId: null, note: 'بدون' },
  { id: 'txn-unknown', type: 'expense', amountMinor: 400, date: '2026-12-13', categoryId: 'cat-missing', note: 'قديم' },
  { id: 'txn-income', type: 'income', amountMinor: 10000, date: '2026-12-01', categoryId: 'cat-food', note: 'راتب' },
  { id: 'txn-nov', type: 'expense', amountMinor: 9000, date: '2026-11-05', categoryId: 'cat-food', note: 'شاي' },
  { id: 'txn-jan', type: 'expense', amountMinor: 500, date: '2026-01-31', categoryId: 'cat-food', note: 'سكر' },
];

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  dom.window.localStorage.setItem(KEY, JSON.stringify(records));
  dom.window.eval(`${appSource}\nwindow.__mizan = { calculateMonthCategoryTotals };`);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  const storage = dom.window.localStorage;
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
  return { api: dom.window.__mizan, writes };
}

function plain(totals) {
  return Array.from(totals, (row) => ({ categoryId: row.categoryId, amountMinor: row.amountMinor }));
}

function byId(totals) {
  return Object.fromEntries(plain(totals).map((row) => [
    row.categoryId === null ? 'null' : row.categoryId,
    row.amountMinor,
  ]));
}

test('step 27.2: totals sum only integer expense amounts inside the requested ISO month', () => {
  const { api } = loadApp();
  const totals = api.calculateMonthCategoryTotals(records, '2026-12', categories);

  assert.deepEqual(byId(totals), {
    'cat-food': 5500,
    'cat-coffee': 100,
    null: 1100,
  });
  totals.forEach((row) => {
    assert.ok(Number.isSafeInteger(row.amountMinor));
    assert.equal(typeof row.categoryId === 'string' || row.categoryId === null, true);
  });
});

test('step 27.2: null and unknown categories share the uncategorised bucket, never dropped', () => {
  const { api } = loadApp();
  const withCategories = byId(api.calculateMonthCategoryTotals(records, '2026-12', categories));

  assert.equal('cat-missing' in withCategories, false);
  assert.equal(withCategories.null, 1100);

  const withoutCategories = byId(api.calculateMonthCategoryTotals(records, '2026-12'));
  assert.equal(withoutCategories['cat-missing'], 400);
  assert.equal(withoutCategories.null, 700);
});

test('step 27.2: the month boundary is exact and December is not January', () => {
  const { api } = loadApp();
  const december = byId(api.calculateMonthCategoryTotals(records, '2026-12', categories));
  const january = byId(api.calculateMonthCategoryTotals(records, '2026-01', categories));

  assert.equal(december['cat-food'], 5500);
  assert.deepEqual(january, { 'cat-food': 500 });
  assert.deepEqual(plain(api.calculateMonthCategoryTotals(records, '2026-10', categories)), []);
  assert.deepEqual(plain(api.calculateMonthCategoryTotals(records, '', categories)), []);
  assert.deepEqual(plain(api.calculateMonthCategoryTotals(records, '2026-12-10', categories)), []);
});

test('step 27.2: the helper is pure and never touches localStorage', () => {
  const { api, writes } = loadApp();
  const input = JSON.parse(JSON.stringify(records));
  const before = JSON.stringify(input);
  const categoriesBefore = JSON.stringify(categories);

  const first = api.calculateMonthCategoryTotals(input, '2026-12', categories);
  const second = api.calculateMonthCategoryTotals(input, '2026-12', categories);

  assert.equal(JSON.stringify(input), before);
  assert.equal(JSON.stringify(categories), categoriesBefore);
  assert.deepEqual(first, second);
  assert.deepEqual(plain(api.calculateMonthCategoryTotals(null, '2026-12', categories)), []);
  assert.deepEqual(plain(api.calculateMonthCategoryTotals('oops', '2026-12', categories)), []);
  assert.deepEqual(plain(api.calculateMonthCategoryTotals(records, null, categories)), []);
  assert.equal(writes.count, 0);
});

test('step 27.2: invalid or non-positive amounts are ignored rather than summed', () => {
  const { api } = loadApp();
  const raw = [
    { ...records[0], amountMinor: 0 },
    { ...records[1], amountMinor: 1.5 },
    { ...records[2], amountMinor: -100 },
    { ...records[3] },
  ];

  assert.deepEqual(byId(api.calculateMonthCategoryTotals(raw, '2026-12', categories)), { null: 700 });
});
