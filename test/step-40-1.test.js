const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';
const CAT_KEY = 'mizan.categories.v1';
const LIMIT_KEY = 'mizan.limits.v1';
const ARABIC = /[\u0600-\u06FF]/;

const originalCategories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-drink', name: 'شراب' },
];
const transactions = [
  { id: 'txn-1', type: 'expense', amountMinor: 2500, date: '2026-12-01', categoryId: 'cat-food', note: 'خبز' },
];
const limits = [{ categoryId: 'cat-food', month: '2026-12', amountMinor: 5000 }];

function loadApp() {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', () => {});
  const dom = new JSDOM(html, {
    url: 'https://mizan.local/',
    runScripts: 'outside-only',
    virtualConsole,
  });
  const { window } = dom;
  const storage = window.localStorage;
  storage.setItem(KEY, JSON.stringify(transactions));
  storage.setItem(CAT_KEY, JSON.stringify(originalCategories));
  storage.setItem(LIMIT_KEY, JSON.stringify(limits));
  window.eval(`${appSource}\nwindow.__mizan = {
    renameCategory, validateCategory, loadCategories, loadTransactions, loadLimits,
    CATEGORY_NAME_ERROR, CATEGORY_DUPLICATE_ERROR,
  };`);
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

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function item(window, id) {
  return window.document.querySelector(`#category-list li.category-item[data-id="${id}"]`);
}

function click(window, node) {
  node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
}

function openRename(window, id) {
  const row = item(window, id);
  assert.ok(row, `the row for ${id} exists`);
  click(window, row.querySelector('button.category-rename'));
  return row.querySelector('.category-rename-form');
}

function saveRename(window, id, value, bySubmit = false) {
  const form = openRename(window, id);
  const input = form.querySelector('[name="name"]');
  assert.ok(input, 'the inline rename form has a name input');
  input.value = value;
  if (bySubmit) {
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  } else {
    click(window, form.querySelector('button.category-rename-save'));
  }
}

function errorText(form, field) {
  const node = form.querySelector(`[data-error-for="${field}"]`);
  return node ? node.textContent : null;
}

function nameTexts(window) {
  return Array.from(window.document.querySelectorAll('#category-list .category-name'), (node) => node.textContent);
}

test('step 40.1: every category row has an Arabic inline rename control built with textContent', () => {
  const { window } = loadApp();
  const document = window.document;
  const row = item(window, 'cat-food');

  assert.equal(document.documentElement.lang, 'ar');
  assert.equal(document.documentElement.dir, 'rtl');
  assert.equal(document.getElementById('category-list').getAttribute('aria-label'), 'قائمة التصنيفات');
  assert.deepEqual(nameTexts(window), ['طعام', 'شراب']);
  assert.match(row.querySelector('button.category-rename').textContent, ARABIC);
  assert.equal(row.querySelector('.category-name').textContent, 'طعام');
  assert.equal(row.querySelectorAll('img').length, 0);
  const form = row.querySelector('.category-rename-form');
  assert.ok(form, 'each row has a rename form');
  assert.equal(form.hidden, true, 'the rename form starts closed');
  for (const field of ['name', 'category']) {
    const node = form.querySelector(`[data-error-for="${field}"]`);
    assert.ok(node, `${field} has an inline error node`);
    assert.equal(node.getAttribute('role'), 'alert');
  }
  assert.match(styles, /\.category-rename-form\[hidden\][\s\S]*?\{\s*display:\s*none;\s*\}/);
});

test('step 40.1: renameCategory validates, rejects duplicates and keeps the original id', () => {
  const { api, storage, writes } = loadApp();
  const rawCategories = storage.getItem(CAT_KEY);
  const rawTransactions = storage.getItem(KEY);
  const rawLimits = storage.getItem(LIMIT_KEY);

  assert.equal(api.renameCategory('cat-missing', 'قهوة'), null);
  assert.equal(api.renameCategory('cat-food', 'Food'), null);
  assert.equal(api.renameCategory('cat-food', '   '), null);
  assert.equal(api.renameCategory('cat-food', 'شراب'), null);
  assert.equal(writes.count, 0, 'rejected renames never write');
  assert.equal(storage.getItem(CAT_KEY), rawCategories);

  const renamed = api.renameCategory('cat-food', '  طعام جديد  ');
  assert.deepEqual(plain(renamed), { id: 'cat-food', name: 'طعام جديد' });
  assert.deepEqual(plain(api.loadCategories()), [
    { id: 'cat-food', name: 'طعام جديد' },
    { id: 'cat-drink', name: 'شراب' },
  ]);
  assert.equal(writes.count, 1);
  assert.equal(storage.getItem(KEY), rawTransactions, 'transactions stay byte-identical');
  assert.equal(storage.getItem(LIMIT_KEY), rawLimits, 'limits stay byte-identical');
  assert.deepEqual(plain(api.loadTransactions()), transactions, 'every transaction still resolves by id');
  assert.deepEqual(plain(api.loadLimits()), limits, 'every limit still resolves by id');
});

test('step 40.1: the rename flow trims the name, persists it and leaves other keys byte-identical', () => {
  const { window, storage, writes } = loadApp();
  const before = [storage.getItem(CAT_KEY), storage.getItem(KEY), storage.getItem(LIMIT_KEY)];

  saveRename(window, 'cat-food', '  طعام جديد  ');

  assert.deepEqual(plain(JSON.parse(storage.getItem(CAT_KEY))), [
    { id: 'cat-food', name: 'طعام جديد' },
    { id: 'cat-drink', name: 'شراب' },
  ]);
  assert.deepEqual(nameTexts(window), ['طعام جديد', 'شراب']);
  assert.equal(writes.count, 1);
  assert.equal(storage.getItem(CAT_KEY), JSON.stringify([
    { id: 'cat-food', name: 'طعام جديد' },
    { id: 'cat-drink', name: 'شراب' },
  ]));
  assert.equal(storage.getItem(KEY), before[1]);
  assert.equal(storage.getItem(LIMIT_KEY), before[2]);
});

test('step 40.1: blank, non-Arabic and duplicate names show an Arabic error and change nothing', () => {
  for (const badName of ['   ', 'Food', ' شراب ']) {
    const { window, storage, writes } = loadApp();
    const before = [storage.getItem(CAT_KEY), storage.getItem(KEY), storage.getItem(LIMIT_KEY)];

    saveRename(window, 'cat-food', badName);

    const form = item(window, 'cat-food').querySelector('.category-rename-form');
    assert.match(errorText(form, 'name'), ARABIC, `${JSON.stringify(badName)} shows an Arabic error`);
    assert.equal(errorText(form, 'category'), '');
    assert.equal(writes.count, 0, `${JSON.stringify(badName)} writes nothing`);
    assert.deepEqual([storage.getItem(CAT_KEY), storage.getItem(KEY), storage.getItem(LIMIT_KEY)], before);
    assert.deepEqual(nameTexts(window), ['طعام', 'شراب']);
  }
});

test('step 40.1: renaming a category to only different spacing of its own name is allowed', () => {
  const { window, storage, writes } = loadApp();

  saveRename(window, 'cat-food', '  طعام  ', true);

  assert.deepEqual(plain(JSON.parse(storage.getItem(CAT_KEY))), [
    { id: 'cat-food', name: 'طعام' },
    { id: 'cat-drink', name: 'شراب' },
  ]);
  assert.equal(writes.count, 1);
  assert.deepEqual(nameTexts(window), ['طعام', 'شراب']);
});

test('step 40.1: cancel closes the form and leaves storage and screen unchanged', () => {
  const { window, storage, writes } = loadApp();
  const before = storage.getItem(CAT_KEY);

  const form = openRename(window, 'cat-food');
  form.querySelector('[name="name"]').value = 'قهوة';
  const row = item(window, 'cat-food');
  click(window, row.querySelector('button.category-rename-cancel'));

  assert.equal(writes.count, 0);
  assert.equal(storage.getItem(CAT_KEY), before);
  assert.deepEqual(nameTexts(window), ['طعام', 'شراب']);
  assert.equal(item(window, 'cat-food').querySelector('.category-rename-form').hidden, true);
  assert.equal(item(window, 'cat-food').querySelector('.category-controls').hidden, false);
});

test('step 40.1: a throwing setItem keeps the old name on screen and in memory', () => {
  const { window, storage } = loadApp();
  const before = [storage.getItem(CAT_KEY), storage.getItem(KEY), storage.getItem(LIMIT_KEY)];
  let attempts = 0;
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem() {
        attempts += 1;
        throw new TypeError('quota');
      },
      removeItem: (key) => storage.removeItem(key),
    }),
  });

  saveRename(window, 'cat-food', 'قهوة');

  assert.equal(attempts, 1);
  const form = item(window, 'cat-food').querySelector('.category-rename-form');
  assert.match(errorText(form, 'category'), ARABIC);
  assert.deepEqual([storage.getItem(CAT_KEY), storage.getItem(KEY), storage.getItem(LIMIT_KEY)], before);
  assert.deepEqual(nameTexts(window), ['طعام', 'شراب'], 'the screen still shows the old name');
  assert.deepEqual(plain(window.__mizan.loadCategories()), originalCategories);
});
