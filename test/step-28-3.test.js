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
const ALLOWED_KEYS = [KEY, CAT_KEY, LIMIT_KEY];

const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-coffee', name: 'قهوة' },
];

const records = [
  { id: 'txn-food-a', type: 'expense', amountMinor: 3000, date: '2026-12-10', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-food-b', type: 'expense', amountMinor: 1500, date: '2026-12-15', categoryId: 'cat-food', note: 'أرز' },
  { id: 'txn-coffee', type: 'expense', amountMinor: 500, date: '2026-12-11', categoryId: 'cat-coffee', note: 'قهوة' },
  { id: 'txn-income', type: 'income', amountMinor: 9000, date: '2026-12-01', categoryId: 'cat-food', note: 'راتب' },
  { id: 'txn-nov', type: 'expense', amountMinor: 1000, date: '2026-11-05', categoryId: 'cat-food', note: 'شاي' },
];

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  dom.window.localStorage.setItem(KEY, JSON.stringify(records));
  dom.window.localStorage.setItem(CAT_KEY, JSON.stringify(categories));
  dom.window.localStorage.setItem(LIMIT_KEY, '[]');
  dom.window.eval(appSource);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  const storage = dom.window.localStorage;
  const writes = { count: 0, keys: [] };
  Object.defineProperty(dom.window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        writes.count += 1;
        writes.keys.push(key);
        storage.setItem(key, value);
      },
    }),
  });
  dom.window.confirm = () => true;
  return { window: dom.window, storage, writes };
}

function setFilter(window, id, value) {
  const control = window.document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function report(window) {
  const rows = Array.from(window.document.querySelectorAll('#monthly-report-list li.report-row'), (item) => [
    item.querySelector('.report-category').textContent,
    item.querySelector('.report-amount').textContent,
    item.querySelector('.report-share').textContent,
  ]);
  return { rows, empty: window.document.getElementById('monthly-report-empty').hidden === false };
}

function submitTransaction(window, values) {
  const form = window.document.getElementById('transaction-form');
  form.querySelector('[name="type"]').value = values.type;
  form.querySelector('[name="amount"]').value = values.amount;
  form.querySelector('[name="date"]').value = values.date;
  form.querySelector('[name="categoryId"]').value = values.categoryId;
  form.querySelector('[name="note"]').value = values.note || '';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

function clickButton(window, amount, buttonClass) {
  const row = Array.from(window.document.querySelectorAll('#transaction-list li.transaction-item'))
    .find((item) => item.querySelector('.transaction-amount').textContent === amount);
  assert.ok(row, `a transaction row with amount ${amount} exists`);
  row.querySelector(`button.${buttonClass}`).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

test('step 28.3: month and other filter changes recompute shares without writing storage', () => {
  const { window, writes } = loadApp();
  setFilter(window, 'filter-month', '2026-12');

  assert.deepEqual(report(window).rows, [
    ['طعام', '45.00', '90٪'],
    ['قهوة', '5.00', '10٪'],
  ]);

  setFilter(window, 'filter-type', 'income');
  assert.deepEqual(report(window).rows, [
    ['طعام', '45.00', '90٪'],
    ['قهوة', '5.00', '10٪'],
  ]);
  setFilter(window, 'filter-category', 'cat-food');
  assert.deepEqual(report(window).rows, [
    ['طعام', '45.00', '90٪'],
    ['قهوة', '5.00', '10٪'],
  ]);
  setFilter(window, 'filter-month', '2026-11');
  assert.deepEqual(report(window).rows, [['طعام', '10.00', '100٪']]);

  setFilter(window, 'filter-month', '2026-10');
  assert.deepEqual(report(window), { rows: [], empty: true });
  setFilter(window, 'filter-month', '2026-12');
  assert.equal(report(window).rows.length, 2);
  assert.equal(writes.count, 0);
});

test('step 28.3: add, edit and delete recompute the shares from the same month total', () => {
  const { window, writes } = loadApp();
  setFilter(window, 'filter-month', '2026-12');

  submitTransaction(window, {
    type: 'expense', amount: '25.00', date: '2026-12-20', categoryId: 'cat-food', note: 'تمر',
  });
  assert.deepEqual(report(window).rows, [
    ['طعام', '70.00', '93٪'],
    ['قهوة', '5.00', '6٪'],
  ]);

  clickButton(window, '25.00', 'transaction-edit');
  submitTransaction(window, {
    type: 'expense', amount: '10.00', date: '2026-12-20', categoryId: 'cat-food', note: 'تمر',
  });
  assert.deepEqual(report(window).rows, [
    ['طعام', '55.00', '91٪'],
    ['قهوة', '5.00', '8٪'],
  ]);

  clickButton(window, '10.00', 'transaction-delete');
  assert.deepEqual(report(window).rows, [
    ['طعام', '45.00', '90٪'],
    ['قهوة', '5.00', '10٪'],
  ]);

  clickButton(window, '30.00', 'transaction-delete');
  clickButton(window, '15.00', 'transaction-delete');
  assert.deepEqual(report(window).rows, [['قهوة', '5.00', '100٪']]);

  clickButton(window, '5.00', 'transaction-delete');
  assert.deepEqual(report(window), { rows: [], empty: true });
  assert.ok(writes.keys.length > 0);
  assert.ok(writes.keys.every((key) => ALLOWED_KEYS.includes(key)));
});

test('step 28.3: no percentage is persisted in any localStorage key', () => {
  const { window, storage } = loadApp();
  setFilter(window, 'filter-month', '2026-12');
  submitTransaction(window, {
    type: 'expense', amount: '1.00', date: '2026-12-21', categoryId: 'cat-coffee', note: 'قهوة',
  });

  assert.doesNotMatch(storage.getItem(KEY), /percent|share|٪/i);
  assert.doesNotMatch(storage.getItem(CAT_KEY), /percent|share|٪/i);
  assert.doesNotMatch(storage.getItem(LIMIT_KEY), /percent|share|٪/i);
  assert.match(appSource, /reportTotalMinor/);
});
