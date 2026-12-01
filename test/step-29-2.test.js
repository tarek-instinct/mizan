const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';

const records = [
  { id: 'txn-dec-1', type: 'expense', amountMinor: 3000, date: '2026-12-10', categoryId: null, note: 'خبز' },
  { id: 'txn-dec-2', type: 'expense', amountMinor: 1500, date: '2026-12-31', categoryId: null, note: 'أرز' },
  { id: 'txn-nov-1', type: 'expense', amountMinor: 4000, date: '2026-11-05', categoryId: null, note: 'شاي' },
  { id: 'txn-income', type: 'income', amountMinor: 90000, date: '2026-12-01', categoryId: null, note: 'راتب' },
  { id: 'txn-jan', type: 'expense', amountMinor: 700, date: '2026-01-02', categoryId: null, note: 'سكر' },
];

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  dom.window.localStorage.setItem(KEY, JSON.stringify(records));
  dom.window.eval(`${appSource}\nwindow.__mizan = { compareMonthExpenses };`);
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

test('step 29.2: current and previous expense totals are summed in integer minor units', () => {
  const { api } = loadApp();
  const result = api.compareMonthExpenses(records, '2026-12');

  assert.deepEqual({ ...result }, {
    month: '2026-12',
    previousMonth: '2026-11',
    currentMinor: 4500,
    previousMinor: 4000,
    differenceMinor: 500,
  });
  assert.ok(Number.isSafeInteger(result.differenceMinor));
});

test('step 29.2: a decrease gives a signed negative difference', () => {
  const { api } = loadApp();
  const result = api.compareMonthExpenses(records, '2026-11');

  assert.equal(result.previousMonth, '2026-10');
  assert.equal(result.currentMinor, 4000);
  assert.equal(result.previousMinor, 0);
  assert.equal(result.differenceMinor, 4000);

  const dropped = api.compareMonthExpenses([
    { id: 'x', type: 'expense', amountMinor: 1500, date: '2026-11-06', categoryId: null, note: '555' },
    { id: 'y', type: 'expense', amountMinor: 2000, date: '2026-10-06', categoryId: null, note: '555' },
  ], '2026-11');
  assert.equal(dropped.previousMonth, '2026-10');
  assert.equal(dropped.differenceMinor, -500);
});

test('step 29.2: a missing previous month needs no divide by zero and income is ignored', () => {
  const { api } = loadApp();
  const result = api.compareMonthExpenses(records, '2026-01');

  assert.equal(result.previousMonth, '2025-12');
  assert.equal(result.currentMinor, 700);
  assert.equal(result.previousMinor, 0);
  assert.equal(result.differenceMinor, 700);
  assert.ok(Number.isSafeInteger(result.differenceMinor));
  assert.equal(api.compareMonthExpenses(records, '2026-12').currentMinor, 4500);
});

test('step 29.2: invalid months and non-arrays are handled without mutating input', () => {
  const { api, writes } = loadApp();
  const input = JSON.parse(JSON.stringify(records));
  const before = JSON.stringify(input);

  assert.equal(api.compareMonthExpenses(input, ''), null);
  assert.equal(api.compareMonthExpenses(input, '2026-13'), null);
  assert.deepEqual({ ...api.compareMonthExpenses(null, '2026-12') }, {
    month: '2026-12',
    previousMonth: '2026-11',
    currentMinor: 0,
    previousMinor: 0,
    differenceMinor: 0,
  });
  assert.deepEqual(api.compareMonthExpenses(input, '2026-12'), api.compareMonthExpenses(input, '2026-12'));
  assert.equal(JSON.stringify(input), before);
  assert.equal(writes.count, 0);
});

test('step 29.2: the comparison reuses the month expense totals helper', () => {
  const body = appSource.match(/function compareMonthExpenses\([^)]*\)\s*\{[\s\S]*?\n\}/);

  assert.ok(body);
  assert.match(body[0], /calculateMonthCategoryTotals\(transactions, key\)/);
  assert.doesNotMatch(body[0], /setItem|getItem/);
});
