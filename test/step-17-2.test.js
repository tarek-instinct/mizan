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
    id: 'txn-a',
    type: 'expense',
    amountMinor: 2500,
    date: '2026-11-01',
    categoryId: null,
    note: '',
  },
  {
    id: 'txn-b',
    type: 'income',
    amountMinor: 125075,
    date: '2026-12-01',
    categoryId: 'cat-salary',
    note: 'راتب',
  },
  {
    id: 'txn-c',
    type: 'expense',
    amountMinor: 990,
    date: '2026-11-15',
    categoryId: null,
    note: 'قهوة',
  },
];

function loadApp(stored = JSON.stringify(records)) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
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
  return { window: dom.window, writes };
}

function clickEdit(window, id) {
  const button = window.document.querySelector(`li.transaction-item[data-id="${id}"] button.transaction-edit`);
  assert.ok(button, `edit button for ${id} must exist`);
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

function submit(window, overrides = {}) {
  const form = window.document.getElementById('transaction-form');
  for (const [name, value] of Object.entries(overrides)) {
    form.querySelector(`[name="${name}"]`).value = value;
  }
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  return form;
}

function stored(window) {
  return JSON.parse(window.localStorage.getItem(KEY));
}

function rowIds(window) {
  return Array.from(window.document.querySelectorAll('#transaction-list li.transaction-item'))
    .map((item) => item.dataset.id);
}

function submitLabel(window) {
  return window.document.querySelector('#transaction-form button[type="submit"]').textContent;
}

test('step 17.2: saving an edit replaces only that id, preserves its id, and re-renders by date', () => {
  const { window, writes } = loadApp();

  clickEdit(window, 'txn-b');
  const form = submit(window, { amount: '1260.50', date: '2026-10-20', note: 'راتب جديد' });

  const expected = [
    records[0],
    { ...records[1], amountMinor: 126050, date: '2026-10-20', note: 'راتب جديد' },
    records[2],
  ];
  assert.deepEqual(stored(window), expected);
  assert.deepEqual(rowIds(window), ['txn-c', 'txn-a', 'txn-b']);
  assert.equal(writes.count, 1);
  assert.match(submitLabel(window), /[\u0600-\u06FF]/);
  assert.equal(submitLabel(window), 'إضافة المعاملة');
  assert.equal(form.querySelector('[data-error-for="form"]').textContent, '');
});

test('step 17.2: the edited record is found by id, not by its sorted DOM index', () => {
  const { window } = loadApp(JSON.stringify([records[0], records[1]]));

  assert.deepEqual(rowIds(window), ['txn-b', 'txn-a']);
  clickEdit(window, 'txn-b');
  submit(window, { amount: '30.00', date: '2026-10-31' });

  assert.deepEqual(stored(window), [
    records[0],
    { ...records[1], amountMinor: 3000, date: '2026-10-31' },
  ]);
  assert.deepEqual(rowIds(window), ['txn-a', 'txn-b']);
});

test('step 17.2: an invalid edited amount shows an Arabic error and writes nothing', () => {
  const { window, writes } = loadApp();
  const before = window.localStorage.getItem(KEY);
  const beforeRows = rowIds(window);

  clickEdit(window, 'txn-c');
  const form = submit(window, { amount: '1.005' });

  assert.match(form.querySelector('[data-error-for="amount"]').textContent, ARABIC);
  assert.doesNotMatch(form.querySelector('[data-error-for="amount"]').textContent, /TypeError|expects/i);
  assert.equal(window.localStorage.getItem(KEY), before);
  assert.equal(writes.count, 0);
  assert.deepEqual(rowIds(window), beforeRows);
  assert.equal(submitLabel(window), 'حفظ التعديلات');
});

test('step 17.2: an invalid edited date shows an Arabic error and writes nothing', () => {
  const { window, writes } = loadApp();
  const before = window.localStorage.getItem(KEY);

  clickEdit(window, 'txn-c');
  const form = submit(window, { date: '30/11/2026' });

  assert.match(form.querySelector('[data-error-for="date"]').textContent, ARABIC);
  assert.equal(window.localStorage.getItem(KEY), before);
  assert.equal(writes.count, 0);
  assert.equal(submitLabel(window), 'حفظ التعديلات');
});

test('step 17.2: a failed save leaves storage unchanged and the form in edit mode', () => {
  const { window } = loadApp();
  const before = window.localStorage.getItem(KEY);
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

  clickEdit(window, 'txn-c');
  const form = submit(window, { note: 'تغيير' });

  assert.match(form.querySelector('[data-error-for="form"]').textContent, ARABIC);
  assert.doesNotMatch(form.querySelector('[data-error-for="form"]').textContent, /quota|TypeError/i);
  assert.equal(window.localStorage.getItem(KEY), before);
  assert.equal(submitLabel(window), 'حفظ التعديلات');
});

test('step 17.2: a fresh add still appends a new record with an id of its own', () => {
  const { window, writes } = loadApp();

  submit(window, {
    type: 'income',
    amount: '7.25',
    date: '2026-12-05',
    categoryId: '',
    note: 'هدية',
  });

  const result = stored(window);
  assert.equal(result.length, records.length + 1);
  assert.deepEqual(result.slice(0, records.length), records);
  assert.equal(result[records.length].type, 'income');
  assert.equal(result[records.length].amountMinor, 725);
  assert.equal(result[records.length].date, '2026-12-05');
  assert.equal(result[records.length].categoryId, null);
  assert.equal(result[records.length].note, 'هدية');
  const addedId = result[records.length].id;
  assert.ok(!records.some((record) => record.id === addedId));
  assert.equal(writes.count, 1);
  assert.deepEqual(rowIds(window), [addedId, 'txn-b', 'txn-c', 'txn-a']);
});
