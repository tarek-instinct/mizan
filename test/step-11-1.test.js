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
  dom.window.eval(`${appSource}\nwindow.__mizan = { loadTransactions, saveTransactions, validateTransaction };`);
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

const records = [
  validExpense,
  {
    id: 'txn-b2',
    type: 'income',
    amountMinor: 125075,
    date: '2026-12-01',
    categoryId: 'cat-salary',
    note: 'ratib',
  },
];

test('step 11.1: a non-array string is rejected and nothing is written', () => {
  const { window, api } = loadApp();
  assert.throws(() => api.saveTransactions('oops'), { name: 'TypeError' });
  assert.equal(window.localStorage.getItem(KEY), null);
  assert.equal(window.localStorage.length, 0);
});

test('step 11.1: a non-array object is rejected and nothing is written', () => {
  const { window, api } = loadApp();
  assert.throws(() => api.saveTransactions({}), { name: 'TypeError' });
  assert.equal(window.localStorage.getItem(KEY), null);
});

test('step 11.1: a record with a negative amount is rejected and nothing is written', () => {
  const { window, api } = loadApp();
  assert.throws(() => api.saveTransactions([{ ...validExpense, amountMinor: -5 }]), { name: 'TypeError' });
  assert.equal(window.localStorage.getItem(KEY), null);
});

test('step 11.1: one invalid record rejects an otherwise valid array', () => {
  const previous = JSON.stringify(records);
  const { window, api } = loadApp(previous);
  assert.throws(() => api.saveTransactions([validExpense, { ...records[1], amountMinor: -5 }]), { name: 'TypeError' });
  assert.equal(window.localStorage.getItem(KEY), previous);
});

test('step 13.1: a sparse array with a leading hole is rejected and nothing is written', () => {
  const { window, api } = loadApp();
  const sparse = [, validExpense];
  assert.equal(0 in sparse, false);
  assert.throws(() => api.saveTransactions(sparse), { name: 'TypeError' });
  assert.equal(window.localStorage.getItem(KEY), null);
});

test('step 13.1: a sparse array with a middle hole leaves the stored value unchanged', () => {
  const previous = JSON.stringify(records);
  const { window, api } = loadApp(previous);
  const sparse = [validExpense, , records[1]];
  assert.equal(1 in sparse, false);
  assert.throws(() => api.saveTransactions(sparse), { name: 'TypeError' });
  assert.equal(window.localStorage.getItem(KEY), previous);
});

test('step 11.1: whitespace-only and tab-only ids are invalid', () => {
  const { api } = loadApp();
  assert.equal(api.validateTransaction({ ...validExpense, id: '   ' }), false);
  assert.equal(api.validateTransaction({ ...validExpense, id: '\t' }), false);
  assert.equal(api.validateTransaction({ ...validExpense, id: ' \t ' }), false);
  assert.equal(api.validateTransaction({ ...validExpense, id: ' 0 ' }), false);
  assert.equal(api.validateTransaction({ ...validExpense, id: ' txn-a1 ' }), true);
});

test('step 11.1: a record with a whitespace id cannot be saved', () => {
  const { window, api } = loadApp();
  assert.throws(() => api.saveTransactions([{ ...validExpense, id: '   ' }]), { name: 'TypeError' });
  assert.equal(window.localStorage.getItem(KEY), null);
});

test('step 11.1: a valid array is saved and loads back unchanged', () => {
  const first = loadApp();
  first.api.saveTransactions(records);
  const persisted = first.window.localStorage.getItem(KEY);
  assert.equal(persisted, JSON.stringify(records));

  const reloaded = loadApp(persisted);
  assert.deepEqual(plain(reloaded.api.loadTransactions()), records);
});

test('step 11.1: an empty array is still a valid save', () => {
  const { window, api } = loadApp();
  api.saveTransactions([]);
  assert.equal(window.localStorage.getItem(KEY), '[]');
  assert.deepEqual(plain(api.loadTransactions()), []);
});
