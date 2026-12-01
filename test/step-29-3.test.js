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

const records = [
  { id: 'txn-dec', type: 'expense', amountMinor: 4500, date: '2026-12-10', categoryId: null, note: 'خبز' },
  { id: 'txn-nov', type: 'expense', amountMinor: 5000, date: '2026-11-10', categoryId: null, note: 'شاي' },
  { id: 'txn-oct', type: 'expense', amountMinor: 5000, date: '2026-10-10', categoryId: null, note: 'قهوة' },
  { id: 'txn-sep', type: 'expense', amountMinor: 100, date: '2026-09-10', categoryId: null, note: 'حليب' },
  { id: 'txn-income', type: 'income', amountMinor: 99999, date: '2026-12-02', categoryId: null, note: 'راتب' },
];

function loadApp(options = {}) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify(options.transactions === undefined ? records : options.transactions);
  dom.window.localStorage.setItem(KEY, transactionValue);
  dom.window.localStorage.setItem(CAT_KEY, '[]');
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
  return { window: dom.window, writes, transactionValue };
}

function setFilter(window, id, value) {
  const control = window.document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function status(window) {
  const node = window.document.getElementById('monthly-report-compare');
  return { node, text: node.textContent, hidden: node.hidden };
}

function submitTransaction(window, values) {
  const form = window.document.getElementById('transaction-form');
  form.querySelector('[name="type"]').value = values.type;
  form.querySelector('[name="amount"]').value = values.amount;
  form.querySelector('[name="date"]').value = values.date;
  form.querySelector('[name="categoryId"]').value = values.categoryId || '';
  form.querySelector('[name="note"]').value = values.note || '';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

function clickButton(window, amount, buttonClass) {
  const row = Array.from(window.document.querySelectorAll('#transaction-list li.transaction-item'))
    .find((li) => li.querySelector('.transaction-amount').textContent === amount);
  assert.ok(row, `a row with amount ${amount} exists`);
  row.querySelector(`button.${buttonClass}`)
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

test('step 29.3: the report owns a hidden Arabic status paragraph with no markup content', () => {
  const { window } = loadApp();
  const section = window.document.getElementById('monthly-report');
  const node = window.document.getElementById('monthly-report-compare');

  assert.ok(node);
  assert.equal(node.parentElement, section);
  assert.equal(node.tagName, 'P');
  assert.equal(node.getAttribute('role'), 'status');
  assert.equal(node.hidden, true);
  assert.equal(node.textContent, '');
  assert.equal(node.children.length, 0);
});

test('step 29.3: a higher current month states the formatted positive difference', () => {
  const { window } = loadApp();
  setFilter(window, 'filter-month', '2026-10');

  const result = status(window);
  assert.equal(result.hidden, false);
  assert.match(result.text, ARABIC);
  assert.match(result.text, /أعلى/);
  assert.match(result.text, /49\.00/);
  assert.equal(result.node.children.length, 0);
});

test('step 29.3: a lower month keeps the minus sign from formatAmountMinor', () => {
  const { window } = loadApp({
    transactions: [
      { id: 'a', type: 'expense', amountMinor: 100, date: '2026-12-01', categoryId: null, note: 'خبز' },
      { id: 'b', type: 'expense', amountMinor: 150, date: '2026-11-01', categoryId: null, note: 'شاي' },
    ],
  });
  setFilter(window, 'filter-month', '2026-12');

  const result = status(window);
  assert.equal(result.hidden, false);
  assert.match(result.text, /أقل/);
  assert.match(result.text, /-0\.50/);
  assert.equal(result.node.children.length, 0);
});

test('step 29.3: equal totals get the Arabic equal wording without an amount', () => {
  const { window } = loadApp();
  setFilter(window, 'filter-month', '2026-11');

  const result = status(window);
  assert.equal(result.hidden, false);
  assert.match(result.text, /مساوية/);
  assert.doesNotMatch(result.text, /\d/);
});

test('step 29.3: no month or an invalid month hides the status and filter changes do not write', () => {
  const { window, writes, transactionValue } = loadApp();

  assert.equal(status(window).hidden, true);
  setFilter(window, 'filter-month', '2026-12');
  assert.equal(status(window).hidden, false);
  const withMonth = status(window).text;

  setFilter(window, 'filter-type', 'income');
  setFilter(window, 'filter-category', '');
  assert.equal(status(window).text, withMonth);

  setFilter(window, 'filter-month', '');
  assert.equal(status(window).hidden, true);
  assert.equal(status(window).text, '');
  setFilter(window, 'filter-month', '2026-13');
  assert.equal(status(window).hidden, true);

  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);
});

test('step 29.3: add, edit and delete recompute the status and keep the three storage keys', () => {
  const { window, writes } = loadApp();
  setFilter(window, 'filter-month', '2026-12');
  assert.match(status(window).text, /أقل.*-5\.00/);

  submitTransaction(window, {
    type: 'expense', amount: '10.00', date: '2026-12-20', categoryId: '', note: 'إضافة',
  });
  assert.match(status(window).text, /أعلى.*5\.00/);

  clickButton(window, '10.00', 'transaction-edit');
  submitTransaction(window, {
    type: 'expense', amount: '5.00', date: '2026-12-20', categoryId: '', note: 'تعديل',
  });
  assert.match(status(window).text, /مساوية/);

  clickButton(window, '45.00', 'transaction-delete');
  assert.match(status(window).text, /أقل.*-45\.00/);
  assert.ok(writes.keys.length > 0);
  assert.ok(writes.keys.every((key) => ALLOWED_KEYS.includes(key)));
});
