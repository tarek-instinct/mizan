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
const UNKNOWN = 'تصنيف غير معروف';
const NO_CATEGORY = 'بدون تصنيف';

const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-drink', name: 'شراب' },
  { id: 'cat-spare', name: 'قهوة' },
];
const transactions = [
  { id: 'txn-food', type: 'expense', amountMinor: 2500, date: '2026-12-01', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-drink', type: 'expense', amountMinor: 900, date: '2026-12-02', categoryId: 'cat-drink', note: 'شاي' },
  { id: 'txn-legacy', type: 'expense', amountMinor: 700, date: '2026-12-03', categoryId: 'cat-legacy', note: 'قديم' },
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
  storage.setItem(CAT_KEY, JSON.stringify(categories));
  storage.setItem(LIMIT_KEY, JSON.stringify(limits));
  window.eval(`${appSource}\nwindow.__mizan = { loadCategories, loadTransactions, loadLimits };`);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  const month = window.document.getElementById('filter-month');
  month.value = '2026-12';
  month.dispatchEvent(new window.Event('change', { bubbles: true }));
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
  return { window, storage, writes };
}

function click(window, node) {
  node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
}

function selects(window) {
  return {
    txn: window.document.getElementById('txn-category'),
    filter: window.document.getElementById('filter-category'),
    limit: window.document.getElementById('limit-category'),
  };
}

function optionsFor(window, id) {
  const select = selects(window)[id];
  return Array.from(select.options, (option) => ({ value: option.value, label: option.textContent }));
}

function labelsFor(window, id) {
  const select = selects(window)[id];
  return Array.from(select.options, (option) => option.textContent);
}

function reportLabels(window) {
  return Array.from(window.document.querySelectorAll('#monthly-report-list .report-category'), (node) => node.textContent);
}

function rename(window, id, value) {
  const row = window.document.querySelector(`#category-list li.category-item[data-id="${id}"]`);
  click(window, row.querySelector('button.category-rename'));
  const form = row.querySelector('.category-rename-form');
  form.querySelector('[name="name"]').value = value;
  click(window, form.querySelector('button.category-rename-save'));
}

function remove(window, id) {
  const row = window.document.querySelector(`#category-list li.category-item[data-id="${id}"]`);
  click(window, row.querySelector('button.category-delete'));
  click(window, row.querySelector('.category-delete-prompt button.category-delete-confirm'));
}

function choose(window, id, value) {
  const select = selects(window)[id];
  select.value = value;
  assert.equal(select.value, value, `the ${id} select can select ${value}`);
}

test('step 40.3: the five real category-list targets exist and the report starts with stored labels', () => {
  const { window } = loadApp();
  const document = window.document;

  for (const id of ['category-list', 'txn-category', 'filter-category', 'limit-category', 'monthly-report-list']) {
    assert.ok(document.getElementById(id), `#${id} exists in index.html`);
  }
  assert.deepEqual(reportLabels(window), ['طعام', 'شراب', NO_CATEGORY]);
  assert.doesNotMatch(appSource, /location\.reload/);
});

test('step 40.3: rename updates all five places in the same tick and keeps each selection', () => {
  const { window, storage } = loadApp();
  const document = window.document;
  choose(window, 'txn', 'cat-food');
  choose(window, 'filter', 'cat-food');
  choose(window, 'limit', 'cat-food');

  rename(window, 'cat-food', 'طعام جديد');

  assert.deepEqual(Array.from(document.querySelectorAll('#category-list .category-name'), (node) => node.textContent), [
    'طعام جديد', 'شراب', 'قهوة',
  ]);
  assert.deepEqual(optionsFor(window, 'txn')[1], { value: 'cat-food', label: 'طعام جديد' });
  assert.deepEqual(optionsFor(window, 'filter')[1], { value: 'cat-food', label: 'طعام جديد' });
  assert.deepEqual(optionsFor(window, 'limit')[1], { value: 'cat-food', label: 'طعام جديد' });
  assert.deepEqual(reportLabels(window), ['طعام جديد', 'شراب', NO_CATEGORY]);
  assert.equal(selects(window).txn.value, 'cat-food');
  assert.equal(selects(window).filter.value, 'cat-food');
  assert.equal(selects(window).limit.value, 'cat-food');
  assert.equal(labelsFor(window, 'txn').includes(UNKNOWN), false);
  assert.equal(labelsFor(window, 'filter').includes(UNKNOWN), false);
  assert.equal(labelsFor(window, 'limit').includes(UNKNOWN), false);
  assert.equal(window.document, document, 'no page reload happened');
  assert.deepEqual(JSON.parse(storage.getItem(CAT_KEY))[0], { id: 'cat-food', name: 'طعام جديد' });
});

test('step 40.3: delete clears a selected id everywhere without an ad-hoc unknown option', () => {
  const { window, storage } = loadApp();
  const document = window.document;
  choose(window, 'txn', 'cat-spare');
  choose(window, 'filter', 'cat-spare');
  choose(window, 'limit', 'cat-spare');

  remove(window, 'cat-spare');

  assert.equal(document.querySelector('#category-list li[data-id="cat-spare"]'), null);
  for (const id of ['txn', 'filter', 'limit']) {
    assert.equal(optionsFor(window, id).some((option) => option.value === 'cat-spare'), false, `${id} drops the deleted id`);
    assert.equal(selects(window)[id].value, '', `${id} selection was cleared`);
    assert.equal(labelsFor(window, id).includes(UNKNOWN), false, `${id} has no ad-hoc unknown option`);
  }
  assert.deepEqual(reportLabels(window), ['طعام', 'شراب', NO_CATEGORY]);
  assert.equal(JSON.parse(storage.getItem(CAT_KEY)).length, 2);
  assert.equal(window.document, document, 'no page reload happened');
});

test('step 40.3: edit mode keeps its legacy option during rename but never after cancel', () => {
  const { window } = loadApp();
  const form = window.document.getElementById('transaction-form');
  click(window, window.document.querySelector('#transaction-list li[data-id="txn-legacy"] button.transaction-edit'));

  assert.equal(selects(window).txn.value, 'cat-legacy');
  assert.ok(labelsFor(window, 'txn').includes(UNKNOWN), 'editing a legacy id may show the fallback');

  rename(window, 'cat-food', 'طعام جديد');

  assert.equal(selects(window).txn.value, 'cat-legacy', 'the edited transaction stays selected');
  assert.equal(optionsFor(window, 'txn').length, 5, 'one empty option plus three stored categories plus the legacy one');
  assert.equal(optionsFor(window, 'txn').find((option) => option.value === 'cat-food').label, 'طعام جديد');
  assert.equal(form.querySelector('button[type="submit"]').textContent, 'حفظ التعديلات');
  assert.deepEqual(reportLabels(window), ['طعام جديد', 'شراب', NO_CATEGORY]);

  click(window, form.querySelector('button.transaction-cancel'));

  assert.equal(labelsFor(window, 'txn').includes(UNKNOWN), false, 'cancel removes the ad-hoc option');
  assert.equal(selects(window).txn.value, '');
  assert.equal(form.querySelector('button[type="submit"]').textContent, 'إضافة المعاملة');
});
