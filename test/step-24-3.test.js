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
const LIMIT_KEY = 'mizan.limits.v1';
const ARABIC = /[\u0600-\u06FF]/;

const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-coffee', name: 'قهوة' },
];
const limits = [
  { categoryId: 'cat-food', month: '2026-12', amountMinor: 5000 },
];
const records = [
  { id: 'txn-food-a', type: 'expense', amountMinor: 3000, date: '2026-12-10', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-food-b', type: 'expense', amountMinor: 2500, date: '2026-12-15', categoryId: 'cat-food', note: 'أرز' },
  { id: 'txn-income', type: 'income', amountMinor: 10000, date: '2026-12-01', categoryId: 'cat-food', note: 'راتب' },
  { id: 'txn-food-nov', type: 'expense', amountMinor: 9000, date: '2026-11-05', categoryId: 'cat-food', note: 'شاي' },
  { id: 'txn-coffee', type: 'expense', amountMinor: 100, date: '2026-12-11', categoryId: 'cat-coffee', note: 'قهوة' },
];

function loadApp(options = {}) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify(options.transactions === undefined
    ? records : options.transactions);
  const limitValue = options.limits === undefined ? JSON.stringify(limits) : options.limits;
  dom.window.localStorage.setItem(KEY, transactionValue);
  dom.window.localStorage.setItem(CAT_KEY, JSON.stringify(categories));
  dom.window.localStorage.setItem(LIMIT_KEY, limitValue);
  dom.window.eval(`${appSource}\nwindow.__mizan = {
    renderLimitWarning, ensureLimitWarning, formatAmountMinor,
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
  dom.window.confirm = () => true;
  return { window: dom.window, api: dom.window.__mizan, transactionValue, writes };
}

function warning(window) {
  return window.document.getElementById('limit-warning');
}

function setFilter(window, id, value) {
  const control = window.document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function selectFilters(window) {
  setFilter(window, 'filter-month', '2026-12');
  setFilter(window, 'filter-category', 'cat-food');
}

function submitTransaction(window, values) {
  const form = window.document.getElementById('transaction-form');
  form.querySelector('[name="type"]').value = values.type;
  form.querySelector('[name="amount"]').value = values.amount;
  form.querySelector('[name="date"]').value = values.date;
  form.querySelector('[name="categoryId"]').value = values.categoryId;
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

function submitLimit(window, values) {
  const form = window.document.getElementById('limit-form');
  form.querySelector('[name="categoryId"]').value = values.categoryId;
  form.querySelector('[name="month"]').value = values.month;
  form.querySelector('[name="amount"]').value = values.amount;
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

test('step 24.3: an Arabic role=alert warning sits before the list and stays hidden by default', () => {
  const { window } = loadApp();
  const document = window.document;
  const node = warning(window);

  assert.equal(document.documentElement.lang, 'ar');
  assert.equal(document.documentElement.dir, 'rtl');
  assert.ok(node);
  assert.equal(node.tagName, 'P');
  assert.equal(node.nextElementSibling.id, 'transaction-list');
  assert.equal(node.getAttribute('role'), 'alert');
  assert.equal(node.hidden, true);
  assert.equal(node.textContent, '');
  assert.match(styles, /\.limit-warning\s*\{[^}]*text-align:\s*right/s);
  assert.match(styles, /\.limit-warning\[hidden\]\s*\{\s*display:\s*none/s);
});

test('step 24.3: renderLimitWarning writes Arabic textContent only and hides equal or zero totals', () => {
  const { window, api } = loadApp();
  const node = warning(window);
  const category = categories[0];

  api.renderLimitWarning(node, category, 6000, 5000);

  assert.equal(node.hidden, false);
  assert.equal(node.getAttribute('role'), 'alert');
  assert.match(node.textContent, ARABIC);
  assert.match(node.textContent, /طعام/);
  assert.match(node.textContent, /60\.00/);
  assert.match(node.textContent, /50\.00/);
  assert.equal(node.children.length, 0);

  api.renderLimitWarning(node, category, 5000, 5000);
  assert.equal(node.hidden, true);
  assert.equal(node.textContent, '');

  api.renderLimitWarning(node, category, 0, 5000);
  assert.equal(node.hidden, true);
  assert.equal(node.textContent, '');

  api.renderLimitWarning(node, category, 100, 0);
  assert.equal(node.hidden, true);
});

test('step 24.3: the warning follows the filtered month and category and never writes storage', () => {
  const { window, transactionValue, writes } = loadApp();
  const node = warning(window);

  selectFilters(window);
  assert.equal(node.hidden, false);
  assert.match(node.textContent, /55\.00/);
  assert.match(node.textContent, /50\.00/);
  assert.match(node.textContent, /طعام/);

  setFilter(window, 'filter-month', '2026-11');
  assert.equal(node.hidden, true);

  setFilter(window, 'filter-month', '2026-12');
  setFilter(window, 'filter-category', '');
  assert.equal(node.hidden, true);

  setFilter(window, 'filter-category', 'cat-coffee');
  assert.equal(node.hidden, true);

  setFilter(window, 'filter-month', '');
  setFilter(window, 'filter-category', 'cat-food');
  assert.equal(node.hidden, true);

  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);
});

test('step 24.3: adding an expense above the limit shows the warning and deleting it hides it', () => {
  const { window, writes } = loadApp({
    transactions: [records[0]],
  });
  const node = warning(window);
  selectFilters(window);
  assert.equal(node.hidden, true);

  submitTransaction(window, {
    type: 'expense', amount: '30.00', date: '2026-12-20', categoryId: 'cat-food',
  });

  assert.equal(node.hidden, false);
  assert.match(node.textContent, /60\.00/);
  assert.match(node.textContent, ARABIC);

  const remove = window.document.querySelector('li.transaction-item[data-id] button.transaction-delete');
  const id = remove.closest('li.transaction-item').dataset.id;
  window.document.querySelector(`li.transaction-item[data-id="${id}"] button.transaction-delete`)
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  assert.equal(node.hidden, true);
  assert.equal(node.textContent, '');
  assert.equal(writes.count, 2);
});

test('step 24.3: raising and lowering a saved limit updates the warning immediately', () => {
  const { window, writes } = loadApp({ transactions: [records[0]] });
  const node = warning(window);
  selectFilters(window);
  assert.equal(node.hidden, true);

  submitLimit(window, { categoryId: 'cat-food', month: '2026-12', amount: '20.00' });
  assert.equal(node.hidden, false);
  assert.match(node.textContent, /30\.00/);
  assert.match(node.textContent, /20\.00/);

  submitLimit(window, { categoryId: 'cat-food', month: '2026-12', amount: '70.00' });
  assert.equal(node.hidden, true);
  assert.equal(node.textContent, '');
  assert.equal(writes.count, 2);
});

test('step 24.3: a missing warning node is recreated before the list on the next refresh', () => {
  const { window, api } = loadApp();
  warning(window).remove();
  assert.equal(warning(window), null);

  setFilter(window, 'filter-month', '2026-12');
  setFilter(window, 'filter-category', 'cat-food');

  const node = warning(window);
  assert.ok(node);
  assert.equal(node.nextElementSibling.id, 'transaction-list');
  assert.equal(node.getAttribute('role'), 'alert');
  assert.equal(node.hidden, false);
  assert.equal(api.ensureLimitWarning(window.document.getElementById('transaction-list')), node);
});
