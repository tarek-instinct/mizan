const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadApp(storedValue) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  if (storedValue !== undefined) {
    dom.window.localStorage.setItem(KEY, storedValue);
  }
  dom.window.eval(`${appSource}\nwindow.__mizan = { loadTransactions, saveTransactions };`);
  return { window: dom.window, api: dom.window.__mizan };
}

const validExpense = {
  id: 'txn-a1',
  type: 'expense',
  amountMinor: 2500,
  date: '2026-11-30',
  categoryId: null,
  note: '',
};

const validIncome = {
  id: 'txn-b2',
  type: 'income',
  amountMinor: 125075,
  date: '2026-12-01',
  categoryId: 'cat-salary',
  note: 'ratib',
};

test('step 8.3: malformed JSON returns an empty array without throwing', () => {
  const { api } = loadApp('{not json');
  assert.deepEqual(plain(api.loadTransactions()), []);
});

test('step 8.3: truncated JSON returns an empty array', () => {
  const { api } = loadApp('[{"id":"txn-a1"');
  assert.deepEqual(plain(api.loadTransactions()), []);
});

test('step 8.3: a stored value that is not an array returns an empty array', () => {
  for (const raw of ['null', '7', '"text"', '{"id":"txn-a1"}']) {
    const { api } = loadApp(raw);
    assert.deepEqual(plain(api.loadTransactions()), [], `raw value ${raw}`);
  }
});

test('step 8.3: invalid entries are skipped and valid entries are kept', () => {
  const invalid = [
    null,
    'txn-text',
    42,
    [],
    {},
    { ...validExpense, id: 0 },
    { ...validExpense, id: '0' },
    { ...validExpense, type: 'transfer' },
    { ...validExpense, amountMinor: 12.34 },
    { ...validExpense, amountMinor: 0 },
    { ...validExpense, date: '2026-02-30' },
    { ...validExpense, date: '30/11/2026' },
    { ...validExpense, note: 5 },
    { ...validExpense, categoryId: 7 },
  ];
  const mixed = [invalid[0], validExpense, invalid[1], invalid[2], validIncome, ...invalid.slice(3)];
  const { api } = loadApp(JSON.stringify(mixed));
  assert.deepEqual(plain(api.loadTransactions()), [validExpense, validIncome]);
});

test('step 8.3: an all-valid array is returned unchanged', () => {
  const records = [validExpense, validIncome];
  const { api } = loadApp(JSON.stringify(records));
  assert.deepEqual(plain(api.loadTransactions()), records);
});

test('step 8.3: saving filtered records keeps valid data across a reload', () => {
  const first = loadApp(JSON.stringify([{ ...validExpense, amountMinor: -1 }, validIncome]));
  const filtered = first.api.loadTransactions();
  first.api.saveTransactions(filtered);

  const reloaded = loadApp(first.window.localStorage.getItem(KEY));
  assert.deepEqual(plain(reloaded.api.loadTransactions()), [validIncome]);
});

test('step 8.3: loading corrupt data does not modify what is stored', () => {
  const raw = JSON.stringify([validExpense, { ...validIncome, date: '2026-13-01' }]);
  const { window, api } = loadApp(raw);
  assert.deepEqual(plain(api.loadTransactions()), [validExpense]);
  assert.equal(window.localStorage.getItem(KEY), raw);
});
