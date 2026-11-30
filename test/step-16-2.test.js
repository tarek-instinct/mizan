const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';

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
  {
    id: 'txn-middle',
    type: 'expense',
    amountMinor: 990,
    date: '2026-11-15',
    categoryId: null,
    note: 'قهوة',
  },
];

function loadApp() {
  const storedValue = JSON.stringify(records);
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  dom.window.localStorage.setItem(KEY, storedValue);
  dom.window.eval(appSource);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  return { window: dom.window, storedValue };
}

function clickDelete(window, id) {
  const button = window.document.querySelector(`li.transaction-item[data-id="${id}"] button.transaction-delete`);
  assert.ok(button, `delete button for ${id} must exist`);
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

function ids(window) {
  return Array.from(window.document.querySelectorAll('#transaction-list li.transaction-item'))
    .map((item) => item.dataset.id);
}

test('step 16.2: cancelling the Arabic confirmation leaves storage and the list untouched', () => {
  const { window, storedValue } = loadApp();
  const messages = [];
  let writes = 0;
  const storage = window.localStorage;
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        writes += 1;
        storage.setItem(key, value);
      },
    }),
  });
  window.confirm = (message) => {
    messages.push(message);
    return false;
  };
  const before = ids(window);

  clickDelete(window, 'txn-old');

  assert.equal(messages.length, 1);
  assert.match(messages[0], /[\u0600-\u06FF]/);
  assert.match(messages[0], /2026-11-01/);
  assert.match(messages[0], /25\.00/);
  assert.equal(window.localStorage.getItem(KEY), storedValue);
  assert.equal(writes, 0);
  assert.deepEqual(ids(window), before);
});

test('step 16.2: confirming deletes only the clicked id and saves the rest unchanged', () => {
  const { window } = loadApp();
  const messages = [];
  window.confirm = (message) => {
    messages.push(message);
    return true;
  };

  clickDelete(window, 'txn-old');

  const expected = [records[1], records[2]];
  assert.equal(messages.length, 1);
  assert.match(messages[0], /[\u0600-\u06FF]/);
  assert.match(messages[0], /2026-11-01/);
  assert.match(messages[0], /25\.00/);
  assert.equal(window.localStorage.getItem(KEY), JSON.stringify(expected));
  assert.deepEqual(ids(window), ['txn-new', 'txn-middle']);
  assert.equal(window.document.querySelectorAll('#transaction-list button.transaction-delete').length, expected.length);
  assert.equal(window.document.querySelector('[data-error-for="delete"]').textContent, '');
});

test('step 16.2: deleting the newest row keeps the older records byte-identical', () => {
  const { window } = loadApp();
  window.confirm = () => true;

  clickDelete(window, 'txn-new');

  assert.equal(window.localStorage.getItem(KEY), JSON.stringify([records[0], records[2]]));
  assert.deepEqual(ids(window), ['txn-middle', 'txn-old']);
});

test('step 16.2: a failed save shows an Arabic error and leaves storage and list unchanged', () => {
  const { window, storedValue } = loadApp();
  window.confirm = () => true;
  const storage = window.localStorage;
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: () => {
        throw new TypeError('quota exceeded');
      },
    }),
  });
  const before = ids(window);

  clickDelete(window, 'txn-old');

  assert.equal(window.localStorage.getItem(KEY), storedValue);
  assert.deepEqual(ids(window), before);
  const errorNode = window.document.querySelector('[data-error-for="delete"]');
  assert.match(errorNode.textContent, /[\u0600-\u06FF]/);
  assert.doesNotMatch(errorNode.textContent, /quota|TypeError/);
});

test('step 16.2: a click outside a delete button does not ask for confirmation', () => {
  const { window, storedValue } = loadApp();
  let calls = 0;
  window.confirm = () => {
    calls += 1;
    return true;
  };

  window.document.querySelector('#transaction-list li.transaction-item .transaction-amount')
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  assert.equal(calls, 0);
  assert.equal(window.localStorage.getItem(KEY), storedValue);
});
