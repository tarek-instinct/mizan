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
const LIMIT_KEY = 'mizan.limits.v1';
const ARABIC = /[\u0600-\u06FF]/;

const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-drink', name: 'شراب' },
  { id: 'cat-spare', name: 'قهوة' },
];
const transactions = [
  { id: 'txn-1', type: 'expense', amountMinor: 2500, date: '2026-12-01', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-2', type: 'expense', amountMinor: 1200, date: '2026-12-02', categoryId: 'cat-food', note: 'حليب' },
  { id: 'txn-3', type: 'expense', amountMinor: 900, date: '2026-12-03', categoryId: 'cat-drink', note: 'شاي' },
  { id: 'txn-4', type: 'income', amountMinor: 8000, date: '2026-12-04', categoryId: null, note: 'راتب' },
];
const limits = [
  { categoryId: 'cat-food', month: '2026-12', amountMinor: 5000 },
  { categoryId: 'cat-drink', month: '2026-12', amountMinor: 3000 },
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
  storage.setItem(KEY, options.transactions === undefined ? JSON.stringify(transactions) : options.transactions);
  storage.setItem(CAT_KEY, JSON.stringify(categories));
  storage.setItem(LIMIT_KEY, options.limits === undefined ? JSON.stringify(limits) : options.limits);
  window.eval(`${appSource}\nwindow.__mizan = {
    deleteCategory, categoryReferenceCounts, loadCategories, loadTransactions, loadLimits,
  };`);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  const writes = { count: 0 };
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        writes.count += 1;
        if (options.throwOnSet) {
          throw new TypeError('quota');
        }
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

function row(window, id) {
  return window.document.querySelector(`#category-list li.category-item[data-id="${id}"]`);
}

function click(window, node) {
  node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
}

function openDelete(window, id) {
  const target = row(window, id);
  assert.ok(target, `the row for ${id} exists`);
  click(window, target.querySelector('button.category-delete'));
  return target.querySelector('.category-delete-prompt');
}

function confirmDelete(window, id) {
  const prompt = openDelete(window, id);
  click(window, prompt.querySelector('button.category-delete-confirm'));
  return prompt;
}

function names(window) {
  return Array.from(window.document.querySelectorAll('#category-list .category-name'), (node) => node.textContent);
}

function allKeys(storage) {
  return [storage.getItem(CAT_KEY), storage.getItem(KEY), storage.getItem(LIMIT_KEY)];
}

test('step 40.2: each row has a visible Arabic delete control and an explicit confirm button, no dialog', () => {
  const { window, api } = loadApp();
  let confirms = 0;
  window.confirm = () => {
    confirms += 1;
    return true;
  };
  const target = row(window, 'cat-spare');
  const button = target.querySelector('button.category-delete');

  assert.match(button.textContent, ARABIC);
  assert.equal(button.type, 'button');
  const prompt = target.querySelector('.category-delete-prompt');
  assert.ok(prompt, 'each row has an inline confirmation');
  assert.equal(prompt.hidden, true, 'the confirmation starts closed');
  assert.match(prompt.querySelector('.category-delete-message').textContent, ARABIC);
  assert.equal(prompt.querySelector('button.category-delete-confirm').type, 'button');
  assert.match(prompt.querySelector('button.category-delete-confirm').textContent, ARABIC);
  assert.match(prompt.querySelector('button.category-delete-cancel').textContent, ARABIC);
  assert.equal(prompt.querySelector('[data-error-for="delete"]').getAttribute('role'), 'alert');

  click(window, button);
  assert.equal(prompt.hidden, false, 'the inline confirmation opens visibly');
  assert.equal(confirms, 0, 'opening the confirmation uses no native dialog');
  assert.deepEqual(plain(api.categoryReferenceCounts('cat-food')), { transactions: 2, limits: 1 });
});

test('step 40.2: deleteCategory removes only an unreferenced category through the validated write', () => {
  const { storage, writes, api } = loadApp();
  const before = allKeys(storage);

  assert.equal(api.deleteCategory('cat-food'), null, 'a referenced category is refused');
  assert.equal(api.deleteCategory('cat-drink'), null, 'a category with one limit is refused');
  assert.equal(writes.count, 0);
  assert.deepEqual(allKeys(storage), before);

  assert.equal(api.deleteCategory('cat-spare'), 'cat-spare');
  assert.equal(writes.count, 1);
  assert.equal(storage.getItem(CAT_KEY), JSON.stringify([categories[0], categories[1]]));
  assert.equal(storage.getItem(KEY), before[1]);
  assert.equal(storage.getItem(LIMIT_KEY), before[2]);
  assert.deepEqual(plain(api.loadTransactions()), transactions);
  assert.deepEqual(plain(api.loadLimits()), limits);
});

test('step 40.2: a referenced delete is refused with both counts and leaves all keys byte-identical', () => {
  const { window, storage, writes } = loadApp();
  const before = allKeys(storage);
  let confirms = 0;
  window.confirm = () => {
    confirms += 1;
    return true;
  };

  const prompt = confirmDelete(window, 'cat-food');

  assert.match(prompt.querySelector('[data-error-for="delete"]').textContent, ARABIC);
  assert.match(prompt.textContent, /2/);
  assert.match(prompt.textContent, /1/);
  assert.match(prompt.textContent, /معاملات/);
  assert.match(prompt.textContent, /حد/);
  assert.equal(confirms, 0, 'no native confirm dialog is used');
  assert.equal(writes.count, 0);
  assert.deepEqual(allKeys(storage), before, 'no key is changed');
  assert.deepEqual(names(window), ['طعام', 'شراب', 'قهوة']);
  assert.deepEqual(plain(JSON.parse(storage.getItem(KEY))), transactions, 'no transaction was reassigned');
  assert.deepEqual(plain(JSON.parse(storage.getItem(LIMIT_KEY))), limits, 'no limit was reassigned');
});

test('step 40.2: an unreferenced category is removed from the category key only', () => {
  const { window, storage, writes } = loadApp();
  const before = allKeys(storage);

  confirmDelete(window, 'cat-spare');

  assert.equal(writes.count, 1);
  assert.equal(storage.getItem(CAT_KEY), JSON.stringify([categories[0], categories[1]]));
  assert.equal(storage.getItem(KEY), before[1]);
  assert.equal(storage.getItem(LIMIT_KEY), before[2]);
  assert.deepEqual(names(window), ['طعام', 'شراب']);
  assert.equal(row(window, 'cat-spare'), null);
  assert.deepEqual(plain(JSON.parse(storage.getItem(KEY))), transactions);
});

test('step 40.2: corrupt transactions or limits are never treated as zero references', () => {
  for (const broken of [
    { transactions: '{not json', limits: JSON.stringify(limits) },
    { transactions: JSON.stringify(transactions), limits: '{"categoryId":"cat-food"}' },
  ]) {
    const { window, storage, writes, api } = loadApp(broken);
    const before = allKeys(storage);

    const prompt = confirmDelete(window, 'cat-spare');

    assert.match(prompt.querySelector('[data-error-for="delete"]').textContent, ARABIC);
    assert.equal(api.categoryReferenceCounts('cat-spare'), null);
    assert.equal(writes.count, 0);
    assert.deepEqual(allKeys(storage), before);
    assert.deepEqual(names(window), ['طعام', 'شراب', 'قهوة']);
  }
});

test('step 40.2: deleting a category whose references are hidden by a month filter is still refused', () => {
  const { window, storage, writes } = loadApp({ transactions: JSON.stringify([transactions[0]]) });
  const before = allKeys(storage);
  window.document.getElementById('filter-month').value = '2025-01';
  window.document.getElementById('filter-month').dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(window.document.querySelectorAll('#transaction-list li.transaction-item').length, 0);

  const prompt = confirmDelete(window, 'cat-food');

  assert.match(prompt.textContent, /1/);
  assert.equal(writes.count, 0);
  assert.deepEqual(allKeys(storage), before);
});

test('step 40.2: cancel closes the confirmation and changes nothing', () => {
  const { window, storage, writes } = loadApp();
  const before = allKeys(storage);

  const prompt = openDelete(window, 'cat-spare');
  click(window, prompt.querySelector('button.category-delete-cancel'));

  assert.equal(prompt.hidden, true);
  assert.equal(writes.count, 0);
  assert.deepEqual(allKeys(storage), before);
  assert.deepEqual(names(window), ['طعام', 'شراب', 'قهوة']);
});

test('step 40.2: a throwing setItem shows an Arabic save error and keeps every key unchanged', () => {
  const { window, storage, writes } = loadApp({ throwOnSet: true });
  const before = allKeys(storage);

  const prompt = confirmDelete(window, 'cat-spare');

  assert.equal(writes.count, 1);
  assert.match(prompt.querySelector('[data-error-for="delete"]').textContent, ARABIC);
  assert.deepEqual(allKeys(storage), before);
  assert.deepEqual(names(window), ['طعام', 'شراب', 'قهوة']);
});
