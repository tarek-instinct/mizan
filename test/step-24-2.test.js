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

const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-coffee', name: 'قهوة' },
];
const records = [
  { id: 'txn-food-a', type: 'expense', amountMinor: 5000, date: '2026-12-15', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-food-b', type: 'expense', amountMinor: 4000, date: '2026-12-20', categoryId: 'cat-food', note: 'أرز' },
  { id: 'txn-income', type: 'income', amountMinor: 20000, date: '2026-12-01', categoryId: 'cat-food', note: 'راتب' },
  { id: 'txn-food-nov', type: 'expense', amountMinor: 7000, date: '2026-11-05', categoryId: 'cat-food', note: 'شاي' },
  { id: 'txn-coffee', type: 'expense', amountMinor: 990, date: '2026-12-10', categoryId: 'cat-coffee', note: 'قهوة' },
  { id: 'txn-none', type: 'expense', amountMinor: 1500, date: '2026-12-11', categoryId: null, note: 'بدون' },
];
const limits = [
  { categoryId: 'cat-food', month: '2026-12', amountMinor: 9000 },
  { categoryId: 'cat-food', month: '2026-11', amountMinor: 6500 },
  { categoryId: 'cat-coffee', month: '2026-12', amountMinor: 1000 },
];

function loadApp(options = {}) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify(options.transactions === undefined ? records : options.transactions);
  const limitValue = options.limits === undefined
    ? JSON.stringify(limits)
    : options.limits;
  dom.window.localStorage.setItem(KEY, transactionValue);
  dom.window.localStorage.setItem(CAT_KEY, JSON.stringify(categories));
  dom.window.localStorage.setItem(LIMIT_KEY, limitValue);
  dom.window.eval(`${appSource}\nwindow.__mizan = {
    calculateCategoryMonthExpenses, findLimitForMonth, readFilters, loadTransactions, loadLimits,
  };`);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  const writes = { count: 0 };
  const storage = dom.window.localStorage;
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
  return { window: dom.window, api: dom.window.__mizan, transactionValue, limitValue, writes };
}

function setFilter(window, id, value) {
  const control = window.document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
}

test('step 24.2: the sum counts only matching category, month and expense records', () => {
  const { api } = loadApp();
  const input = Array.from(records);
  const before = JSON.stringify(input);

  assert.equal(api.calculateCategoryMonthExpenses(input, 'cat-food', '2026-12'), 9000);
  assert.equal(api.calculateCategoryMonthExpenses(input, 'cat-food', '2026-11'), 7000);
  assert.equal(api.calculateCategoryMonthExpenses(input, 'cat-coffee', '2026-12'), 990);
  assert.equal(api.calculateCategoryMonthExpenses(input, 'cat-none', '2026-12'), 0);
  assert.equal(JSON.stringify(input), before);
});

test('step 24.2: a sum equal to the limit is not exceeded and one minor unit above is', () => {
  const { api } = loadApp();
  const spent = api.calculateCategoryMonthExpenses(records, 'cat-food', '2026-12');
  const limit = api.findLimitForMonth(api.loadLimits(), 'cat-food', '2026-12');

  assert.equal(spent, 9000);
  assert.equal(limit.amountMinor, 9000);
  assert.equal(spent > limit.amountMinor, false);

  const oneUnitOver = { ...limit, amountMinor: 8999 };
  assert.equal(spent > oneUnitOver.amountMinor, true);
  assert.equal(api.calculateCategoryMonthExpenses(records, 'cat-food', '2026-11')
    > api.findLimitForMonth(api.loadLimits(), 'cat-food', '2026-11').amountMinor, true);
});

test('step 24.2: findLimitForMonth matches both categoryId and month and skips invalid records', () => {
  const stored = JSON.stringify([
    ...limits,
    { categoryId: 'cat-food', month: '2026-12', amountMinor: 0 },
    null,
  ]);
  const { api } = loadApp({ limits: stored });
  const loaded = api.loadLimits();

  assert.equal(api.findLimitForMonth(loaded, 'cat-food', '2026-12').amountMinor, 9000);
  assert.equal(api.findLimitForMonth(loaded, 'cat-food', '2026-11').amountMinor, 6500);
  assert.equal(api.findLimitForMonth(loaded, 'cat-food', '2026-10'), null);
  assert.equal(api.findLimitForMonth(loaded, 'cat-coffee', '2026-11'), null);
  assert.equal(api.findLimitForMonth(loaded, '', '2026-12'), null);
  assert.equal(api.findLimitForMonth(loaded, 'cat-food', ''), null);
  assert.equal(api.findLimitForMonth(null, 'cat-food', '2026-12'), null);
});

test('step 24.2: changing readFilters().month changes which expenses are summed without writing', () => {
  const { window, api, transactionValue, writes } = loadApp();

  setFilter(window, 'filter-month', '2026-12');
  assert.equal(api.readFilters().month, '2026-12');
  assert.equal(api.calculateCategoryMonthExpenses(api.loadTransactions(), 'cat-food', api.readFilters().month), 9000);

  setFilter(window, 'filter-month', '2026-11');
  assert.equal(api.readFilters().month, '2026-11');
  assert.equal(api.calculateCategoryMonthExpenses(api.loadTransactions(), 'cat-food', api.readFilters().month), 7000);

  setFilter(window, 'filter-category', 'cat-coffee');
  setFilter(window, 'filter-month', '2026-12');
  assert.equal(api.calculateCategoryMonthExpenses(api.loadTransactions(), api.readFilters().categoryId,
    api.readFilters().month), 990);

  setFilter(window, 'filter-month', '');
  assert.equal(api.calculateCategoryMonthExpenses(api.loadTransactions(), 'cat-food', api.readFilters().month), 0);

  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);
});

test('step 24.2: empty or malformed inputs sum to zero and do not mutate the transaction list', () => {
  const { api } = loadApp();
  const input = Array.from(records);
  const before = JSON.stringify(input);

  assert.equal(api.calculateCategoryMonthExpenses(null, 'cat-food', '2026-12'), 0);
  assert.equal(api.calculateCategoryMonthExpenses(input, '', '2026-12'), 0);
  assert.equal(api.calculateCategoryMonthExpenses(input, 'cat-food', ''), 0);
  assert.equal(api.calculateCategoryMonthExpenses(input, null, '2026-12'), 0);
  assert.equal(api.calculateCategoryMonthExpenses([{ ...records[0], date: undefined }], 'cat-food', '2026-12'), 0);
  assert.equal(JSON.stringify(input), before);
});
