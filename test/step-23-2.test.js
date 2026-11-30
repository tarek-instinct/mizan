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
const ARABIC = /[\u0600-\u06FF]/;

const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-coffee', name: 'قهوة' },
];

const records = [
  { id: 'txn-food-dec', type: 'expense', amountMinor: 2500, date: '2026-12-15', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-food-nov', type: 'expense', amountMinor: 700, date: '2026-11-05', categoryId: 'cat-food', note: 'أرز' },
  { id: 'txn-coffee-dec', type: 'expense', amountMinor: 990, date: '2026-12-10', categoryId: 'cat-coffee', note: 'قهوة' },
  { id: 'txn-income-dec', type: 'income', amountMinor: 10000, date: '2026-12-01', categoryId: 'cat-food', note: 'راتب' },
  { id: 'txn-none-dec', type: 'expense', amountMinor: 1500, date: '2026-12-20', categoryId: null, note: 'بدون' },
];

function loadApp(options = {}) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify(options.transactions === undefined ? records : options.transactions);
  const categoryValue = JSON.stringify(options.categories === undefined ? categories : options.categories);
  dom.window.localStorage.setItem(KEY, transactionValue);
  dom.window.localStorage.setItem(CAT_KEY, categoryValue);
  dom.window.eval(`${appSource}\nwindow.__mizan = {
    filterTransactions, readFilters, loadCategories, fillCategoryOptions,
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
  return { window: dom.window, api: dom.window.__mizan, transactionValue, categoryValue, writes };
}

function ids(window) {
  return Array.from(window.document.querySelectorAll('#transaction-list li.transaction-item'),
    (item) => item.dataset.id);
}

function setFilter(window, id, value) {
  const control = window.document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function filterOptions(window) {
  const select = window.document.getElementById('filter-category');
  return Array.from(select.options, (option) => ({ value: option.value, text: option.textContent }));
}

function addCategory(window, name) {
  const form = window.document.getElementById('category-form');
  form.querySelector('[name="name"]').value = name;
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

function clickEdit(window, id) {
  const button = window.document.querySelector(
    `li.transaction-item[data-id="${id}"] button.transaction-edit`,
  );
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

test('step 23.2: an Arabic-labelled category filter sits beside type and month with an empty all option', () => {
  const { window } = loadApp();
  const select = window.document.getElementById('filter-category');
  const row = window.document.querySelector('.filter-row');
  const label = window.document.querySelector('label[for="filter-category"]');

  assert.ok(select && row && label);
  assert.equal(select.parentElement, row);
  assert.equal(window.document.getElementById('filter-type').parentElement, row);
  assert.equal(window.document.getElementById('filter-month').parentElement, row);
  assert.equal(label.parentElement, row);
  assert.match(label.textContent, ARABIC);
  assert.deepEqual(filterOptions(window), [
    { value: '', text: 'كل التصنيفات' },
    { value: 'cat-food', text: 'طعام' },
    { value: 'cat-coffee', text: 'قهوة' },
  ]);
  assert.equal(window.document.documentElement.lang, 'ar');
  assert.equal(window.document.documentElement.dir, 'rtl');
});

test('step 23.2: filterTransactions compares categoryId by stored value, including null records', () => {
  const { api } = loadApp();
  const input = Array.from(records);
  const before = JSON.stringify(input);

  assert.deepEqual(Array.from(api.filterTransactions(input, '', '', 'cat-food'), (item) => item.id),
    ['txn-food-dec', 'txn-food-nov', 'txn-income-dec']);
  assert.deepEqual(Array.from(api.filterTransactions(input, '', '', 'cat-coffee'), (item) => item.id),
    ['txn-coffee-dec']);
  assert.deepEqual(Array.from(api.filterTransactions(input, '', '', 'cat-none'), (item) => item.id), []);
  assert.equal(api.filterTransactions(input, '', '', '').length, records.length);
  assert.deepEqual(Array.from(api.filterTransactions(input, '', '', ''), (item) => item.id),
    Array.from(input, (item) => item.id));
  assert.equal(Array.from(api.filterTransactions(input, '', '2026-12', ''), (item) => item.id)
    .includes('txn-none-dec'), true);
  assert.notEqual(api.filterTransactions(input, '', '', 'cat-food'), input);
  assert.equal(JSON.stringify(input), before);
});

test('step 23.2: combined type, month and category filters render only matching records', () => {
  const { window, transactionValue, writes } = loadApp();

  assert.deepEqual(ids(window),
    ['txn-none-dec', 'txn-food-dec', 'txn-coffee-dec', 'txn-income-dec', 'txn-food-nov']);

  setFilter(window, 'filter-category', 'cat-food');
  assert.deepEqual(ids(window), ['txn-food-dec', 'txn-income-dec', 'txn-food-nov']);

  setFilter(window, 'filter-type', 'expense');
  assert.deepEqual(ids(window), ['txn-food-dec', 'txn-food-nov']);

  setFilter(window, 'filter-month', '2026-12');
  assert.deepEqual(ids(window), ['txn-food-dec']);

  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);
});

test('step 23.2: clearing the category option restores all records and never writes storage', () => {
  const { window, transactionValue, writes } = loadApp();

  setFilter(window, 'filter-category', 'cat-food');
  setFilter(window, 'filter-category', '');

  assert.deepEqual(ids(window),
    ['txn-none-dec', 'txn-food-dec', 'txn-coffee-dec', 'txn-income-dec', 'txn-food-nov']);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);
});

test('step 23.2: adding a category while editing keeps the edited category selected', () => {
  const { window } = loadApp();

  clickEdit(window, 'txn-food-dec');
  assert.equal(window.document.getElementById('txn-category').value, 'cat-food');

  addCategory(window, 'شاي');

  assert.equal(window.document.getElementById('txn-category').value, 'cat-food');
  assert.equal(window.document.getElementById('filter-category').value, '');
});

test('step 23.2: readFilters exposes the selected categoryId', () => {
  const { window, api } = loadApp();

  setFilter(window, 'filter-category', 'cat-coffee');
  setFilter(window, 'filter-month', '2026-12');

  assert.deepEqual(Array.from(Object.keys(api.readFilters())).sort(), ['categoryId', 'month', 'type']);
  assert.equal(api.readFilters().categoryId, 'cat-coffee');
  assert.equal(api.readFilters().month, '2026-12');
});

test('step 23.2: adding a category refreshes filter options and keeps the current selection', () => {
  const { window, transactionValue, writes } = loadApp();

  setFilter(window, 'filter-category', 'cat-food');
  addCategory(window, 'شاي');

  const stored = JSON.parse(window.localStorage.getItem(CAT_KEY));
  assert.deepEqual(Array.from(stored, (item) => item.name), ['طعام', 'قهوة', 'شاي']);
  assert.deepEqual(filterOptions(window), [
    { value: '', text: 'كل التصنيفات' },
    { value: 'cat-food', text: 'طعام' },
    { value: 'cat-coffee', text: 'قهوة' },
    { value: stored[2].id, text: 'شاي' },
  ]);
  assert.equal(window.document.getElementById('filter-category').value, 'cat-food');
  assert.deepEqual(ids(window), ['txn-food-dec', 'txn-income-dec', 'txn-food-nov']);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 1);
});
