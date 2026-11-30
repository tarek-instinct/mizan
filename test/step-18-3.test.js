const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';
const ARABIC = /[\u0600-\u06FF]/;

const records = [
  { id: 'txn-exp-nov', type: 'expense', amountMinor: 2500, date: '2026-11-30', categoryId: null, note: 'خبز' },
  { id: 'txn-inc-nov', type: 'income', amountMinor: 1000, date: '2026-11-05', categoryId: null, note: 'هدية' },
  { id: 'txn-inc-dec', type: 'income', amountMinor: 125075, date: '2026-12-01', categoryId: null, note: 'راتب' },
  { id: 'txn-exp-dec', type: 'expense', amountMinor: 990, date: '2026-12-15', categoryId: null, note: 'قهوة' },
  { id: 'txn-inc-oct', type: 'income', amountMinor: 3000, date: '2026-10-05', categoryId: null, note: 'بيع' },
];

function loadApp(seed = records) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const stored = JSON.stringify(seed);
  dom.window.localStorage.setItem(KEY, stored);
  dom.window.eval(`${appSource}\nwindow.__mizan = { calculateTotals, formatAmountMinor };`);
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

function totals(window) {
  return {
    income: window.document.getElementById('total-income').textContent,
    expense: window.document.getElementById('total-expense').textContent,
    balance: window.document.getElementById('total-balance').textContent,
  };
}

function setFilter(window, id, value) {
  const control = window.document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function plainTotals(value) {
  return {
    incomeMinor: value.incomeMinor,
    expenseMinor: value.expenseMinor,
    balanceMinor: value.balanceMinor,
  };
}

function clickRowButton(window, id, className) {
  const button = window.document.querySelector(`li.transaction-item[data-id="${id}"] button.${className}`);
  assert.ok(button, `${className} button for ${id} must exist`);
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

test('step 18.3: the totals row is Arabic-labelled and placed before the filters in RTL markup', () => {
  const { window } = loadApp();
  const section = window.document.getElementById('transactions');
  const row = window.document.getElementById('transaction-totals');
  const filterRow = section.querySelector('.filter-row');
  const children = Array.from(section.children);

  assert.equal(window.document.documentElement.lang, 'ar');
  assert.equal(window.document.documentElement.dir, 'rtl');
  assert.equal(row.parentElement, section);
  assert.ok(children.indexOf(row) < children.indexOf(filterRow));
  assert.match(row.getAttribute('aria-label'), ARABIC);
  assert.match(row.textContent, /الإيرادات/);
  assert.match(row.textContent, /المصروفات/);
  assert.match(row.textContent, /الرصيد/);
  assert.equal(window.document.querySelectorAll('.total-item').length, 3);
});

test('step 18.3: calculateTotals sums integer minor units and allows a negative balance', () => {
  const { api, window } = loadApp();

  assert.deepEqual(plainTotals(api.calculateTotals(records)), {
    incomeMinor: 129075,
    expenseMinor: 3490,
    balanceMinor: 125585,
  });
  assert.deepEqual(plainTotals(api.calculateTotals(records.slice(0, 2))), {
    incomeMinor: 1000,
    expenseMinor: 2500,
    balanceMinor: -1500,
  });
  assert.deepEqual(plainTotals(api.calculateTotals([])), {
    incomeMinor: 0,
    expenseMinor: 0,
    balanceMinor: 0,
  });
  assert.equal(api.formatAmountMinor(-1500), '-15.00');
  assert.equal(window.document.getElementById('transaction-list').querySelectorAll('li.transaction-item').length, 5);
});

test('formatAmountMinor keeps the minus sign for balances from -0.01 to -0.99', () => {
  const { api } = loadApp();
  assert.equal(api.formatAmountMinor(-1), '-0.01');
  assert.equal(api.formatAmountMinor(-50), '-0.50');
  assert.equal(api.formatAmountMinor(-99), '-0.99');
  assert.equal(api.formatAmountMinor(-100), '-1.00');
  assert.equal(api.formatAmountMinor(0), '0.00');
  assert.equal(api.formatAmountMinor(50), '0.50');

  const { window: rendered } = loadApp([
    { id: 'txn-income', type: 'income', amountMinor: 1000, date: '2026-11-05', categoryId: null, note: '' },
    { id: 'txn-expense', type: 'expense', amountMinor: 1050, date: '2026-11-30', categoryId: null, note: '' },
  ]);
  assert.equal(totals(rendered).balance, '-0.50');
});

test('step 18.3: initial totals are rendered through formatAmountMinor', () => {
  const { window } = loadApp();

  assert.deepEqual(totals(window), {
    income: '1290.75',
    expense: '34.90',
    balance: '1255.85',
  });
});

test('step 18.3: totals follow month and type filters, including a negative balance', () => {
  const { window, stored, writes } = loadApp();

  setFilter(window, 'filter-month', '2026-11');
  assert.deepEqual(totals(window), { income: '10.00', expense: '25.00', balance: '-15.00' });

  setFilter(window, 'filter-type', 'income');
  assert.deepEqual(totals(window), { income: '10.00', expense: '0.00', balance: '10.00' });

  setFilter(window, 'filter-type', '');
  setFilter(window, 'filter-month', '2026-12');
  assert.deepEqual(totals(window), { income: '1250.75', expense: '9.90', balance: '1240.85' });

  assert.equal(window.localStorage.getItem(KEY), stored);
  assert.equal(writes.count, 0);
});

test('step 18.3: no matches and an empty store both render zero totals', () => {
  const noMatches = loadApp();
  setFilter(noMatches.window, 'filter-month', '2025-01');
  assert.deepEqual(totals(noMatches.window), { income: '0.00', expense: '0.00', balance: '0.00' });
  assert.equal(noMatches.window.document.getElementById('no-match-status').hidden, false);

  const empty = loadApp([]);
  assert.deepEqual(totals(empty.window), { income: '0.00', expense: '0.00', balance: '0.00' });
  assert.equal(empty.window.document.getElementById('no-match-status').hidden, true);
  assert.ok(empty.window.document.querySelector('#transaction-list li.empty-state'));
});

test('step 18.3: adding a transaction recomputes totals under the active filter', () => {
  const { window, writes } = loadApp();
  setFilter(window, 'filter-month', '2026-12');
  assert.deepEqual(totals(window), { income: '1250.75', expense: '9.90', balance: '1240.85' });

  const form = window.document.getElementById('transaction-form');
  form.querySelector('[name="type"]').value = 'income';
  form.querySelector('[name="amount"]').value = '50.00';
  form.querySelector('[name="date"]').value = '2026-12-20';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

  assert.deepEqual(totals(window), { income: '1300.75', expense: '9.90', balance: '1290.85' });
  assert.equal(writes.count, 1);
});

test('step 18.3: editing a transaction recomputes totals under the active filter', () => {
  const { window, writes } = loadApp();
  setFilter(window, 'filter-month', '2026-11');
  assert.deepEqual(totals(window), { income: '10.00', expense: '25.00', balance: '-15.00' });

  clickRowButton(window, 'txn-exp-nov', 'transaction-edit');
  const form = window.document.getElementById('transaction-form');
  form.querySelector('[name="amount"]').value = '30.00';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

  assert.deepEqual(totals(window), { income: '10.00', expense: '30.00', balance: '-20.00' });
  assert.equal(JSON.parse(window.localStorage.getItem(KEY)).find((item) => item.id === 'txn-exp-nov').amountMinor, 3000);
  assert.equal(writes.count, 1);
});

test('step 18.3: deleting a transaction recomputes totals under the active filter', () => {
  const { window, writes } = loadApp();
  window.confirm = () => true;
  setFilter(window, 'filter-month', '2026-11');

  clickRowButton(window, 'txn-exp-nov', 'transaction-delete');

  assert.deepEqual(totals(window), { income: '10.00', expense: '0.00', balance: '10.00' });
  assert.equal(window.document.querySelectorAll('li.transaction-item[data-id="txn-exp-nov"]').length, 0);
  assert.equal(writes.count, 1);
});

test('step 18.3: the stylesheet lays out the Arabic totals row with existing variables', () => {
  assert.match(styles, /\.totals-row\s*\{[^}]*display:\s*flex[^}]*flex-wrap:\s*wrap/s);
  assert.match(styles, /\.totals-row\s*\{[^}]*gap:\s*var\(--space-sm\)\s+var\(--space-md\)/s);
  assert.match(styles, /\.total-item\s*\{[^}]*background-color:\s*var\(--color-bg\)/s);
  assert.match(styles, /\.total-item\s*\{[^}]*border-radius:\s*var\(--radius\)/s);
  assert.match(styles, /\.total-item span\s*\{[^}]*direction:\s*ltr[^}]*unicode-bidi:\s*isolate/s);
  assert.match(styles, /\.no-match-status\[hidden\]\s*\{[^}]*display:\s*none/s);
});
