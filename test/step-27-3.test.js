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
const ALLOWED_KEYS = [KEY, CAT_KEY, LIMIT_KEY];

const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-coffee', name: 'قهوة' },
  { id: 'cat-milk', name: 'حليب' },
];

const records = [
  { id: 'txn-food-a', type: 'expense', amountMinor: 3000, date: '2026-12-10', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-food-b', type: 'expense', amountMinor: 2500, date: '2026-12-15', categoryId: 'cat-food', note: 'أرز' },
  { id: 'txn-coffee', type: 'expense', amountMinor: 100, date: '2026-12-11', categoryId: 'cat-coffee', note: 'قهوة' },
  { id: 'txn-milk', type: 'expense', amountMinor: 100, date: '2026-12-12', categoryId: 'cat-milk', note: 'حليب' },
  { id: 'txn-uncat', type: 'expense', amountMinor: 700, date: '2026-12-13', categoryId: null, note: 'بدون' },
  { id: 'txn-unknown', type: 'expense', amountMinor: 400, date: '2026-12-14', categoryId: 'cat-missing', note: 'قديم' },
  { id: 'txn-income', type: 'income', amountMinor: 10000, date: '2026-12-01', categoryId: 'cat-food', note: 'راتب' },
  { id: 'txn-nov', type: 'expense', amountMinor: 9000, date: '2026-11-05', categoryId: 'cat-food', note: 'شاي' },
];

function loadApp(options = {}) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify(options.transactions === undefined ? records : options.transactions);
  const categoryValue = JSON.stringify(options.categories === undefined ? categories : options.categories);
  dom.window.localStorage.setItem(KEY, transactionValue);
  dom.window.localStorage.setItem(CAT_KEY, categoryValue);
  dom.window.localStorage.setItem(LIMIT_KEY, '[]');
  dom.window.eval(`${appSource}\nwindow.__mizan = { renderMonthlyReport };`);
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
  return { window: dom.window, api: dom.window.__mizan, writes, transactionValue, categoryValue };
}

function setFilter(window, id, value) {
  const control = window.document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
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
  const rows = Array.from(window.document.querySelectorAll('#transaction-list li.transaction-item'));
  const row = rows.find((li) => li.querySelector('.transaction-amount').textContent === amount);
  assert.ok(row, `a transaction row with amount ${amount} exists`);
  row.querySelector(`button.${buttonClass}`)
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

function reportRows(window) {
  return Array.from(window.document.querySelectorAll('#monthly-report-list li.report-row'), (item) => {
    const label = item.querySelector('.report-category');
    return {
      name: label.textContent,
      amount: item.querySelector('.report-amount').textContent,
      labelChildren: label.children.length,
      itemChildren: item.children.length,
    };
  });
}

function pairs(window) {
  return reportRows(window).map((row) => [row.name, row.amount]);
}

test('step 27.3: Arabic names and formatted totals are sorted by total then by name', () => {
  const { window } = loadApp();
  setFilter(window, 'filter-month', '2026-12');

  assert.deepEqual(pairs(window), [
    ['طعام', '55.00'],
    ['بدون تصنيف', '11.00'],
    ['حليب', '1.00'],
    ['قهوة', '1.00'],
  ]);
  reportRows(window).forEach((row) => {
    assert.equal(row.itemChildren, 2);
    assert.equal(row.labelChildren, 0);
  });
  assert.equal(window.document.getElementById('monthly-report-empty').hidden, true);
});

test('step 27.3: names go in with textContent and unknown categories become without-category', () => {
  const { window, api } = loadApp();
  const list = window.document.getElementById('monthly-report-list');
  const empty = window.document.getElementById('monthly-report-empty');

  api.renderMonthlyReport(list, empty, [{ categoryId: 'cat-html', amountMinor: 2500 }], [
    { id: 'cat-html', name: '<b>طعام</b>' },
  ]);
  assert.deepEqual(pairs(window), [['<b>طعام</b>', '25.00']]);
  assert.equal(reportRows(window)[0].labelChildren, 0);

  api.renderMonthlyReport(list, empty, [{ categoryId: 'cat-gone', amountMinor: 900 }], []);
  assert.deepEqual(pairs(window), [['بدون تصنيف', '9.00']]);
  assert.equal(reportRows(window)[0].labelChildren, 0);
  assert.equal(empty.hidden, true);
});

test('step 27.3: no month or a month with no expenses shows the Arabic empty line', () => {
  const { window, writes } = loadApp();
  const empty = window.document.getElementById('monthly-report-empty');

  assert.equal(reportRows(window).length, 0);
  assert.equal(empty.hidden, false);
  assert.match(empty.textContent, ARABIC);

  setFilter(window, 'filter-month', '2026-10');
  assert.equal(reportRows(window).length, 0);
  assert.equal(empty.hidden, false);

  setFilter(window, 'filter-month', '2026-12');
  assert.ok(reportRows(window).length > 0);
  assert.equal(empty.hidden, true);
  assert.equal(writes.count, 0);
});

test('step 27.3: the report follows only the month filter and writes no new storage key', () => {
  const { window, writes, transactionValue, categoryValue } = loadApp();
  setFilter(window, 'filter-month', '2026-12');
  const original = pairs(window);

  setFilter(window, 'filter-type', 'income');
  assert.deepEqual(pairs(window), original);
  setFilter(window, 'filter-category', 'cat-food');
  assert.deepEqual(pairs(window), original);

  setFilter(window, 'filter-month', '2026-11');
  assert.deepEqual(pairs(window), [['طعام', '90.00']]);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(window.localStorage.getItem(CAT_KEY), categoryValue);
  assert.equal(writes.count, 0);
});

test('step 27.3: add, edit and delete refresh the report and keep the three storage keys', () => {
  const { window, writes } = loadApp({
    transactions: [
      { id: 'txn-original', type: 'expense', amountMinor: 1000, date: '2026-12-01', categoryId: 'cat-food', note: 'خبز' },
    ],
  });
  setFilter(window, 'filter-month', '2026-12');
  assert.deepEqual(pairs(window), [['طعام', '10.00']]);

  submitTransaction(window, {
    type: 'expense', amount: '20.00', date: '2026-12-20', categoryId: 'cat-food',
  });
  assert.deepEqual(pairs(window), [['طعام', '30.00']]);

  clickButton(window, '20.00', 'transaction-edit');
  submitTransaction(window, {
    type: 'expense', amount: '5.00', date: '2026-12-20', categoryId: 'cat-food',
  });
  assert.deepEqual(pairs(window), [['طعام', '15.00']]);

  clickButton(window, '10.00', 'transaction-delete');
  assert.deepEqual(pairs(window), [['طعام', '5.00']]);

  clickButton(window, '5.00', 'transaction-delete');
  assert.deepEqual(pairs(window), []);
  assert.equal(window.document.getElementById('monthly-report-empty').hidden, false);
  assert.ok(writes.keys.length > 0);
  assert.ok(writes.keys.every((key) => ALLOWED_KEYS.includes(key)));
});
