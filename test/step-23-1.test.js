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
  { id: 'txn-food', type: 'expense', amountMinor: 2500, date: '2026-12-01', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-legacy', type: 'expense', amountMinor: 1200, date: '2026-12-02', categoryId: 'cat-old', note: 'قديم' },
  { id: 'txn-none', type: 'income', amountMinor: 10000, date: '2026-12-03', categoryId: null, note: 'راتب' },
];

function loadApp(options = {}) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify(options.transactions === undefined ? records : options.transactions);
  const categoryValue = JSON.stringify(options.categories === undefined ? categories : options.categories);
  dom.window.localStorage.setItem(KEY, transactionValue);
  dom.window.localStorage.setItem(CAT_KEY, categoryValue);
  dom.window.eval(`${appSource}\nwindow.__mizan = {
    setCategoryValue, enterEditMode, resetFormToAddMode, fillCategoryOptions, loadCategories,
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

function optionPairs(window) {
  const select = window.document.getElementById('txn-category');
  return Array.from(select.options, (option) => ({ value: option.value, text: option.textContent }));
}

function clickEdit(window, id) {
  const button = window.document.querySelector(
    `li.transaction-item[data-id="${id}"] button.transaction-edit`,
  );
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

function clickCancel(window) {
  const button = window.document.querySelector('#transaction-form button.transaction-cancel');
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

function addCategory(window, name) {
  const form = window.document.getElementById('category-form');
  form.querySelector('[name="name"]').value = name;
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

const savedOptions = [
  { value: '', text: 'بدون تصنيف' },
  { value: 'cat-food', text: 'طعام' },
  { value: 'cat-coffee', text: 'قهوة' },
];

test('step 23.1: the transaction select offers the empty option plus every saved category name', () => {
  const { window } = loadApp();
  const select = window.document.getElementById('txn-category');
  const label = window.document.querySelector('label[for="txn-category"]');

  assert.ok(label);
  assert.match(label.textContent, ARABIC);
  assert.deepEqual(optionPairs(window), savedOptions);
  assert.equal(select.value, '');
  assert.equal(window.document.documentElement.dir, 'rtl');
});

test('step 23.1: with no saved categories only the empty option remains', () => {
  const { window } = loadApp({ categories: [] });

  assert.deepEqual(optionPairs(window), [savedOptions[0]]);
});

test('step 23.1: entering edit mode selects a saved categoryId without changing the option set', () => {
  const { window, writes, transactionValue } = loadApp();

  clickEdit(window, 'txn-food');

  assert.equal(window.document.getElementById('txn-category').value, 'cat-food');
  assert.deepEqual(optionPairs(window), savedOptions);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);
});

test('step 23.1: cancelling after a saved-category edit leaves no ad-hoc option', () => {
  const { window, writes, transactionValue } = loadApp();

  clickEdit(window, 'txn-food');
  clickCancel(window);

  assert.deepEqual(optionPairs(window), savedOptions);
  assert.equal(window.document.getElementById('txn-category').value, '');
  assert.equal(window.document.querySelector('#transaction-form button[type="submit"]').textContent, 'إضافة المعاملة');
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);
});

test('step 23.1: editing a legacy unknown categoryId then cancelling removes the injected option', () => {
  const { window, writes, transactionValue } = loadApp();

  clickEdit(window, 'txn-legacy');

  const select = window.document.getElementById('txn-category');
  assert.equal(select.value, 'cat-old');
  assert.deepEqual(optionPairs(window), [
    ...savedOptions,
    { value: 'cat-old', text: 'تصنيف غير معروف' },
  ]);
  assert.match(select.options[select.selectedIndex].textContent, ARABIC);

  clickCancel(window);

  assert.deepEqual(optionPairs(window), savedOptions);
  assert.equal(optionPairs(window).some((option) => option.value === 'cat-old'), false);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);
});

test('step 23.1: resetFormToAddMode clears an option injected by setCategoryValue directly', () => {
  const { window, api } = loadApp();
  const form = window.document.getElementById('transaction-form');

  api.setCategoryValue(form, 'cat-missing');

  assert.equal(form.querySelector('[name="categoryId"]').value, 'cat-missing');
  api.resetFormToAddMode(form);
  assert.deepEqual(optionPairs(window), savedOptions);
  assert.equal(form.querySelector('[name="categoryId"]').value, '');
});

test('step 23.1: adding a category refreshes the transaction select without touching transactions', () => {
  const { window, writes, transactionValue } = loadApp();

  addCategory(window, 'شاي');

  const stored = JSON.parse(window.localStorage.getItem(CAT_KEY));
  assert.deepEqual(Array.from(stored, (item) => item.name), ['طعام', 'قهوة', 'شاي']);
  assert.deepEqual(optionPairs(window), [
    ...savedOptions,
    { value: stored[2].id, text: 'شاي' },
  ]);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 1);
});
