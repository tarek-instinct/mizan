const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';
const ARABIC = /[\u0600-\u06FF]/;

const records = [
  {
    id: 'txn-old',
    type: 'expense',
    amountMinor: 2500,
    date: '2026-11-01',
    categoryId: null,
    note: '',
  },
  {
    id: 'txn-new',
    type: 'income',
    amountMinor: 125075,
    date: '2026-12-01',
    categoryId: 'cat-salary',
    note: 'راتب',
  },
];

function loadApp(storedValue) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const stored = storedValue === undefined ? JSON.stringify(records) : storedValue;
  dom.window.localStorage.setItem(KEY, stored);
  dom.window.eval(appSource);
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
  return { window: dom.window, stored, writes };
}

function clickEdit(window, id) {
  const button = window.document.querySelector(`li.transaction-item[data-id="${id}"] button.transaction-edit`);
  assert.ok(button, `edit button for ${id} must exist`);
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

function formValues(window) {
  const form = window.document.getElementById('transaction-form');
  return {
    type: form.querySelector('[name="type"]').value,
    amount: form.querySelector('[name="amount"]').value,
    date: form.querySelector('[name="date"]').value,
    categoryId: form.querySelector('[name="categoryId"]').value,
    note: form.querySelector('[name="note"]').value,
  };
}

test('step 17.1: each stored record renders one Arabic edit control carrying its data-id', () => {
  const { window } = loadApp();
  const items = Array.from(window.document.querySelectorAll('#transaction-list li.transaction-item'));
  const buttons = Array.from(window.document.querySelectorAll('#transaction-list button.transaction-edit'));

  assert.equal(items.length, records.length);
  assert.equal(buttons.length, records.length);
  assert.deepEqual(
    items.map((item) => item.dataset.id).sort(),
    records.map((record) => record.id).sort(),
  );
  items.forEach((item) => {
    const button = item.querySelector('button.transaction-edit');
    assert.ok(button);
    assert.equal(item.querySelectorAll('button.transaction-edit').length, 1);
    assert.equal(button.type, 'button');
    assert.match(button.textContent, ARABIC);
    assert.match(button.getAttribute('aria-label'), ARABIC);
    assert.match(button.getAttribute('aria-label'), /20\d\d-\d\d-\d\d/);
  });
});

test('step 17.1: an empty list has no edit control', () => {
  const { window } = loadApp(JSON.stringify([]));

  assert.equal(window.document.querySelectorAll('button.transaction-edit').length, 0);
  assert.equal(window.document.querySelectorAll('#transaction-list .empty-state').length, 1);
});

test('step 17.1: clicking edit loads the exact record into the form with an Arabic save label', () => {
  const { window, stored, writes } = loadApp();

  clickEdit(window, 'txn-new');

  assert.deepEqual(formValues(window), {
    type: 'income',
    amount: '1250.75',
    date: '2026-12-01',
    categoryId: 'cat-salary',
    note: 'راتب',
  });
  const submit = window.document.querySelector('#transaction-form button[type="submit"]');
  assert.match(submit.textContent, ARABIC);
  assert.match(submit.textContent, /حفظ/);
  assert.notEqual(submit.textContent, 'إضافة المعاملة');
  assert.equal(writes.count, 0);
  assert.equal(window.localStorage.getItem(KEY), stored);
});

test('step 17.1: editing a null-category record keeps the empty category option', () => {
  const { window, writes } = loadApp();

  clickEdit(window, 'txn-old');

  assert.deepEqual(formValues(window), {
    type: 'expense',
    amount: '25.00',
    date: '2026-11-01',
    categoryId: '',
    note: '',
  });
  assert.equal(writes.count, 0);
});

test('step 17.1: clicking outside an edit control leaves the form in add mode', () => {
  const { window, writes } = loadApp();
  const before = formValues(window);
  const submit = window.document.querySelector('#transaction-form button[type="submit"]');
  const label = submit.textContent;

  window.document.querySelector('#transaction-list li.transaction-item .transaction-amount')
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  assert.deepEqual(formValues(window), before);
  assert.equal(submit.textContent, label);
  assert.equal(writes.count, 0);
});
