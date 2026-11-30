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
const CAT_KEY = 'mizan.categories.v1';
const ARABIC = /[\u0600-\u06FF]/;

const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-coffee', name: 'قهوة' },
];

const records = [
  { id: 'txn-inc-food-dec', type: 'income', amountMinor: 10000, date: '2026-12-02', categoryId: 'cat-food', note: 'راتب' },
  { id: 'txn-exp-food-dec', type: 'expense', amountMinor: 2500, date: '2026-12-10', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-exp-coffee-dec', type: 'expense', amountMinor: 990, date: '2026-12-12', categoryId: 'cat-coffee', note: 'قهوة' },
  { id: 'txn-exp-none-dec', type: 'expense', amountMinor: 750, date: '2026-12-15', categoryId: null, note: 'أخرى' },
  { id: 'txn-exp-food-nov', type: 'expense', amountMinor: 3000, date: '2026-11-20', categoryId: 'cat-food', note: 'أرز' },
];

function loadApp(options = {}) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify(options.transactions === undefined ? records : options.transactions);
  dom.window.localStorage.setItem(KEY, transactionValue);
  dom.window.localStorage.setItem(CAT_KEY, JSON.stringify(categories));
  dom.window.eval(`${appSource}\nwindow.__mizan = { readFilters, filterTransactions };`);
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
  return { window: dom.window, api: dom.window.__mizan, transactionValue, writes };
}

function ids(window) {
  return Array.from(window.document.querySelectorAll('#transaction-list li.transaction-item'),
    (item) => item.dataset.id);
}

function totals(window) {
  const document = window.document;
  return {
    income: document.getElementById('total-income').textContent,
    expense: document.getElementById('total-expense').textContent,
    balance: document.getElementById('total-balance').textContent,
  };
}

function setFilter(window, id, value) {
  const control = window.document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
}

test('step 23.3: combined filters drive the same visible rows and totals', () => {
  const { window, transactionValue, writes } = loadApp();

  assert.deepEqual(totals(window), { income: '100.00', expense: '72.40', balance: '27.60' });

  setFilter(window, 'filter-month', '2026-12');
  setFilter(window, 'filter-category', 'cat-food');

  assert.deepEqual(ids(window), ['txn-exp-food-dec', 'txn-inc-food-dec']);
  assert.deepEqual(totals(window), { income: '100.00', expense: '25.00', balance: '75.00' });
  assert.equal(window.document.getElementById('no-match-status').hidden, true);
  assert.equal(window.document.querySelectorAll('#transaction-list li.empty-state').length, 0);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);
});

test('step 23.3: a negative balance survives an added category filter', () => {
  const { window } = loadApp();

  setFilter(window, 'filter-type', 'expense');
  setFilter(window, 'filter-month', '2026-12');
  setFilter(window, 'filter-category', 'cat-food');

  assert.deepEqual(ids(window), ['txn-exp-food-dec']);
  assert.deepEqual(totals(window), { income: '0.00', expense: '25.00', balance: '-25.00' });
});

test('step 23.3: the Arabic no-match status appears alone when no record matches all three filters', () => {
  const { window } = loadApp();
  const status = window.document.getElementById('no-match-status');

  assert.equal(status.hidden, true);
  assert.ok(status.getAttribute('role'));
  assert.match(status.textContent, ARABIC);

  setFilter(window, 'filter-type', 'income');
  setFilter(window, 'filter-month', '2026-11');
  setFilter(window, 'filter-category', 'cat-food');

  assert.equal(status.hidden, false);
  assert.deepEqual(ids(window), []);
  assert.equal(window.document.querySelectorAll('#transaction-list li.empty-state').length, 0);
  assert.deepEqual(totals(window), { income: '0.00', expense: '0.00', balance: '0.00' });

  setFilter(window, 'filter-category', '');
  setFilter(window, 'filter-type', '');
  setFilter(window, 'filter-month', '');
  assert.equal(status.hidden, true);
  assert.equal(ids(window).length, records.length);
});

test('step 23.3: with no stored records the general empty state stays and no-match stays hidden', () => {
  const { window } = loadApp({ transactions: [] });

  assert.ok(window.document.querySelector('#transaction-list li.empty-state'));
  assert.equal(window.document.getElementById('no-match-status').hidden, true);

  setFilter(window, 'filter-category', 'cat-food');

  assert.ok(window.document.querySelector('#transaction-list li.empty-state'));
  assert.equal(window.document.getElementById('no-match-status').hidden, true);
  assert.deepEqual(totals(window), { income: '0.00', expense: '0.00', balance: '0.00' });
});

test('step 23.3: deleting a filtered row recomputes rows and totals under the same filters', () => {
  const { window, writes } = loadApp();
  window.confirm = () => true;

  setFilter(window, 'filter-month', '2026-12');
  setFilter(window, 'filter-category', 'cat-food');
  assert.deepEqual(ids(window), ['txn-exp-food-dec', 'txn-inc-food-dec']);

  const button = window.document.querySelector(
    'li.transaction-item[data-id="txn-exp-food-dec"] button.transaction-delete',
  );
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const stored = JSON.parse(window.localStorage.getItem(KEY));
  assert.equal(stored.length, records.length - 1);
  assert.equal(stored.some((item) => item.id === 'txn-exp-food-dec'), false);
  assert.deepEqual(ids(window), ['txn-inc-food-dec']);
  assert.deepEqual(totals(window), { income: '100.00', expense: '0.00', balance: '100.00' });
  assert.equal(window.document.getElementById('no-match-status').hidden, true);
  assert.equal(window.document.querySelectorAll('#transaction-list li.empty-state').length, 0);
  assert.equal(writes.count, 1);
});

test('step 23.3: the filter row has RTL-friendly flex styling and a visible focus ring', () => {
  assert.match(styles, /\.filter-row\s*\{[^}]*display:\s*flex[^}]*flex-wrap:\s*wrap/s);
  assert.match(styles, /\.filter-row\s*\{[^}]*gap:\s*var\(--space-sm\)\s+var\(--space-md\)/s);
  assert.match(styles, /\.filter-row select\s*\{[^}]*border:\s*1px solid var\(--color-border\)/s);
  assert.match(styles, /\.filter-row select:focus-visible,\s*\.filter-row input:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-accent\)/s);
});
