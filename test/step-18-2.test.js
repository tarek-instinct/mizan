const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';
const ARABIC = /[\u0600-\u06FF]/;

const records = [
  { id: 'txn-exp-nov', type: 'expense', amountMinor: 2500, date: '2026-11-30', categoryId: null, note: 'خبز' },
  { id: 'txn-inc-dec', type: 'income', amountMinor: 125075, date: '2026-12-01', categoryId: null, note: 'راتب' },
  { id: 'txn-exp-dec', type: 'expense', amountMinor: 990, date: '2026-12-15', categoryId: null, note: 'قهوة' },
  { id: 'txn-inc-oct', type: 'income', amountMinor: 3000, date: '2026-10-05', categoryId: null, note: 'بيع' },
];

function loadApp(seed = records) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const stored = JSON.stringify(seed);
  dom.window.localStorage.setItem(KEY, stored);
  dom.window.eval(`${appSource}\nwindow.__mizan = { filterTransactions, loadTransactions };`);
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
  return { window: dom.window, api: dom.window.__mizan, stored, writes };
}

function ids(window) {
  return Array.from(window.document.querySelectorAll('#transaction-list li.transaction-item'))
    .map((item) => item.dataset.id);
}

function setFilter(window, id, value) {
  const control = window.document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function noMatch(window) {
  return window.document.getElementById('no-match-status');
}

test('step 18.2: filterTransactions returns a new array matching type, month or both', () => {
  const { api } = loadApp();
  const input = Array.from(records);
  const before = JSON.stringify(input);

  assert.deepEqual(Array.from(api.filterTransactions(input, 'expense', ''), (item) => item.id),
    ['txn-exp-nov', 'txn-exp-dec']);
  assert.deepEqual(Array.from(api.filterTransactions(input, 'income', ''), (item) => item.id),
    ['txn-inc-dec', 'txn-inc-oct']);
  assert.deepEqual(Array.from(api.filterTransactions(input, '', '2026-12'), (item) => item.id),
    ['txn-inc-dec', 'txn-exp-dec']);
  assert.deepEqual(Array.from(api.filterTransactions(input, 'income', '2026-10'), (item) => item.id),
    ['txn-inc-oct']);
  assert.deepEqual(Array.from(api.filterTransactions(input, '', ''), (item) => item.id),
    Array.from(input, (item) => item.id));
  assert.notEqual(api.filterTransactions(input, '', ''), input);
  assert.equal(JSON.stringify(input), before);
});

test('step 18.2: month filtering uses the ISO date prefix across year boundaries', () => {
  const { api } = loadApp();
  const crossYear = [
    { id: 'txn-a', type: 'expense', amountMinor: 100, date: '2026-12-31', categoryId: null, note: '' },
    { id: 'txn-b', type: 'expense', amountMinor: 200, date: '2027-01-01', categoryId: null, note: '' },
    { id: 'txn-c', type: 'income', amountMinor: 300, date: '2026-12-02', categoryId: null, note: '' },
  ];

  assert.deepEqual(Array.from(api.filterTransactions(crossYear, '', '2026-12'), (item) => item.id),
    ['txn-a', 'txn-c']);
  assert.deepEqual(Array.from(api.filterTransactions(crossYear, '', '2027-01'), (item) => item.id),
    ['txn-b']);
});

test('step 18.2: changing the type control re-renders sorted rows without writing', () => {
  const { window, stored, writes } = loadApp();

  assert.deepEqual(ids(window), ['txn-exp-dec', 'txn-inc-dec', 'txn-exp-nov', 'txn-inc-oct']);

  setFilter(window, 'filter-type', 'expense');

  assert.deepEqual(ids(window), ['txn-exp-dec', 'txn-exp-nov']);
  assert.equal(window.localStorage.getItem(KEY), stored);
  assert.equal(writes.count, 0);
});

test('step 18.2: month and combined filters re-render on change events without writing', () => {
  const { window, stored, writes } = loadApp();

  setFilter(window, 'filter-month', '2026-12');
  assert.deepEqual(ids(window), ['txn-exp-dec', 'txn-inc-dec']);

  setFilter(window, 'filter-type', 'income');
  assert.deepEqual(ids(window), ['txn-inc-dec']);

  setFilter(window, 'filter-month', '2026-10');
  assert.deepEqual(ids(window), ['txn-inc-oct']);

  setFilter(window, 'filter-type', '');
  setFilter(window, 'filter-month', '');
  assert.deepEqual(ids(window), ['txn-exp-dec', 'txn-inc-dec', 'txn-exp-nov', 'txn-inc-oct']);
  assert.equal(window.localStorage.getItem(KEY), stored);
  assert.equal(writes.count, 0);
});

test('step 18.2: a no-match Arabic status appears only when records exist but none match', () => {
  const { window, stored, writes } = loadApp();
  const status = noMatch(window);

  assert.ok(status);
  assert.equal(status.getAttribute('role'), 'status');
  assert.match(status.textContent, ARABIC);
  assert.equal(status.hidden, true);

  setFilter(window, 'filter-month', '2025-01');

  assert.equal(status.hidden, false);
  assert.equal(window.document.querySelectorAll('#transaction-list li.transaction-item').length, 0);
  assert.equal(window.document.querySelectorAll('#transaction-list li.empty-state').length, 0);
  assert.equal(window.localStorage.getItem(KEY), stored);
  assert.equal(writes.count, 0);

  setFilter(window, 'filter-month', '2026-12');
  assert.equal(status.hidden, true);
});

test('step 18.2: with no records the general empty state stays and no-match stays hidden', () => {
  const { window, writes } = loadApp([]);

  const empty = window.document.querySelector('#transaction-list li.empty-state');
  assert.ok(empty);
  assert.equal(empty.getAttribute('role'), 'status');
  assert.match(empty.textContent, /لا توجد معاملات بعد/);
  assert.equal(noMatch(window).hidden, true);

  setFilter(window, 'filter-type', 'income');
  assert.ok(window.document.querySelector('#transaction-list li.empty-state'));
  assert.equal(noMatch(window).hidden, true);
  assert.equal(writes.count, 0);
});

test('step 18.2: editing a filtered row resolves the record by data-id and saves by id', () => {
  const { window, writes } = loadApp();
  setFilter(window, 'filter-type', 'expense');
  setFilter(window, 'filter-month', '2026-12');
  assert.deepEqual(ids(window), ['txn-exp-dec']);

  const button = window.document.querySelector('li.transaction-item[data-id="txn-exp-dec"] button.transaction-edit');
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const form = window.document.getElementById('transaction-form');
  assert.equal(form.querySelector('[name="amount"]').value, '9.90');
  assert.equal(form.querySelector('[name="date"]').value, '2026-12-15');
  assert.equal(form.querySelector('[name="note"]').value, 'قهوة');

  form.querySelector('[name="amount"]').value = '12.00';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

  const saved = JSON.parse(window.localStorage.getItem(KEY));
  assert.equal(saved.length, records.length);
  assert.equal(saved.find((item) => item.id === 'txn-exp-dec').amountMinor, 1200);
  assert.equal(saved.find((item) => item.id === 'txn-exp-nov').amountMinor, 2500);
  assert.deepEqual(ids(window), ['txn-exp-dec']);
  assert.equal(writes.count, 1);
});

test('step 18.2: deleting a filtered row removes only its data-id and re-renders the view', () => {
  const { window, writes } = loadApp();
  window.confirm = () => true;
  setFilter(window, 'filter-type', 'income');
  assert.deepEqual(ids(window), ['txn-inc-dec', 'txn-inc-oct']);

  const button = window.document.querySelector('li.transaction-item[data-id="txn-inc-dec"] button.transaction-delete');
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const saved = JSON.parse(window.localStorage.getItem(KEY));
  assert.deepEqual(Array.from(saved, (item) => item.id), ['txn-exp-nov', 'txn-exp-dec', 'txn-inc-oct']);
  assert.deepEqual(ids(window), ['txn-inc-oct']);
  assert.equal(writes.count, 1);
});
