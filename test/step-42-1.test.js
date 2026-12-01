const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';
const CAT_KEY = 'mizan.categories.v1';
const ARABIC = /[\u0600-\u06FF]/;

const categories = [{ id: 'cat-gone', name: 'طعام' }];
const legacy = [
  { id: 'txn-legacy', type: 'expense', amountMinor: 2500, date: '2026-12-01', categoryId: 'cat-old', note: 'قديم' },
];

function loadApp(options = {}) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', () => {});
  const dom = new JSDOM(html, {
    url: 'https://mizan.local/',
    runScripts: 'outside-only',
    virtualConsole,
  });
  const { window } = dom;
  const storage = window.localStorage;
  storage.setItem(KEY, options.transactions === undefined ? JSON.stringify(legacy) : options.transactions);
  storage.setItem(CAT_KEY, options.categories === undefined ? JSON.stringify(categories) : options.categories);
  window.eval(`${appSource}\nwindow.__mizan = { setCategoryValue };`);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  const writes = { count: 0 };
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        writes.count += 1;
        storage.setItem(key, value);
      },
      removeItem: (key) => storage.removeItem(key),
    }),
  });
  return { window, storage, writes, api: window.__mizan };
}

function form(window) {
  return window.document.getElementById('transaction-form');
}

function select(window) {
  return form(window).querySelector('[name="categoryId"]');
}

function error(window, field) {
  return form(window).querySelector(`[data-error-for="${field}"]`);
}

function submit(window, values = {}) {
  const target = form(window);
  for (const [name, value] of Object.entries(values)) {
    target.querySelector(`[name="${name}"]`).value = value;
  }
  target.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

function clickEdit(window, id) {
  const button = window.document.querySelector(
    `li.transaction-item[data-id="${id}"] button.transaction-edit`,
  );
  assert.ok(button, `the edit button for ${id} exists`);
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

function stored(storage) {
  return JSON.parse(storage.getItem(KEY));
}

test('step 42.1: a stale category deleted from storage is refused on add with an Arabic inline error and no write', () => {
  const { window, storage, writes } = loadApp({ transactions: '[]' });
  const before = storage.getItem(KEY);

  assert.deepEqual(Array.from(select(window).options, (option) => option.value), ['', 'cat-gone']);
  storage.removeItem(CAT_KEY);
  select(window).value = 'cat-gone';
  submit(window, { amount: '25.00', date: '2026-12-01' });

  assert.deepEqual(storage.getItem(KEY), before, 'no transaction was written');
  assert.deepEqual(stored(storage), []);
  assert.equal(writes.count, 0, 'saveTransactions was never called');
  assert.match(error(window, 'categoryId').textContent, ARABIC);
  assert.equal(error(window, 'categoryId').getAttribute('role'), 'alert');
  assert.equal(error(window, 'categoryId').children.length, 0, 'the error uses textContent only');
  assert.equal(select(window).value, 'cat-gone', 'the rejected form keeps its state');
  assert.equal(form(window).querySelector('button[type="submit"]').textContent, 'إضافة المعاملة');
});

test('step 42.1: adding with a category that still exists saves the transaction', () => {
  const { window, storage, writes } = loadApp({
    transactions: '[]',
    categories: JSON.stringify([{ id: 'cat-keep', name: 'شراب' }]),
  });

  select(window).value = 'cat-keep';
  submit(window, { amount: '30.00', date: '2026-12-02' });

  assert.deepEqual(stored(storage), [
    { id: stored(storage)[0].id, type: 'expense', amountMinor: 3000, date: '2026-12-02', categoryId: 'cat-keep', note: '' },
  ]);
  assert.equal(writes.count, 1);
  assert.equal(error(window, 'categoryId').textContent, '');
  assert.equal(select(window).value, '');
});

test('step 42.1: an empty categoryId stays valid on add', () => {
  const { window, storage, writes } = loadApp({ transactions: '[]' });

  select(window).value = '';
  submit(window, { amount: '10.00', date: '2026-12-03' });

  assert.equal(stored(storage).length, 1);
  assert.equal(stored(storage)[0].categoryId, null);
  assert.equal(writes.count, 1);
  assert.equal(error(window, 'categoryId').textContent, '');
});

test('step 42.1: editing an orphan transaction and keeping its original categoryId still saves', () => {
  const { window, storage, writes } = loadApp({
    categories: JSON.stringify([{ id: 'cat-food', name: 'طعام' }]),
  });
  const before = storage.getItem(KEY);

  clickEdit(window, 'txn-legacy');
  assert.equal(select(window).value, 'cat-old');
  assert.ok(Array.from(select(window).options).some((option) => option.value === 'cat-old'));
  submit(window, { amount: '31.00' });

  assert.deepEqual(stored(storage), [{ ...legacy[0], amountMinor: 3100 }]);
  assert.notEqual(storage.getItem(KEY), before);
  assert.equal(writes.count, 1);
  assert.equal(error(window, 'categoryId').textContent, '');
});

test('step 42.1: cancelling an orphan edit drops the ad-hoc option without writing', () => {
  const { window, storage, writes } = loadApp({
    categories: JSON.stringify([{ id: 'cat-food', name: 'طعام' }]),
  });
  const before = storage.getItem(KEY);

  clickEdit(window, 'txn-legacy');
  assert.equal(select(window).value, 'cat-old');
  form(window).querySelector('button.transaction-cancel').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  assert.equal(Array.from(select(window).options).some((option) => option.value === 'cat-old'), false);
  assert.equal(select(window).value, '');
  assert.equal(storage.getItem(KEY), before);
  assert.equal(writes.count, 0);
});

test('step 42.1: editing rejects a newly chosen categoryId that does not exist', () => {
  const { window, storage, writes, api } = loadApp({
    categories: JSON.stringify([{ id: 'cat-food', name: 'طعام' }]),
  });
  const before = storage.getItem(KEY);

  clickEdit(window, 'txn-legacy');
  api.setCategoryValue(form(window), 'cat-brand-new');
  submit(window, { amount: '32.00' });

  assert.equal(storage.getItem(KEY), before);
  assert.equal(writes.count, 0);
  assert.match(error(window, 'categoryId').textContent, ARABIC);
});
