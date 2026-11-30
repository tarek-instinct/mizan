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

const records = [
  {
    id: 'txn-a1',
    type: 'expense',
    amountMinor: 2500,
    date: '2026-11-30',
    categoryId: null,
    note: '',
  },
  {
    id: 'txn-b2',
    type: 'income',
    amountMinor: 125075,
    date: '2026-12-01',
    categoryId: 'cat-salary',
    note: 'ratib',
  },
];

test('step 8.2: saveTransactions writes JSON under mizan.transactions.v1', () => {
  const { window, api } = loadApp();
  api.saveTransactions(records);
  assert.equal(window.localStorage.getItem(KEY), JSON.stringify(records));
  assert.equal(window.localStorage.length, 1);
});

test('step 8.2: records read back unchanged after a jsdom reload', () => {
  const first = loadApp();
  first.api.saveTransactions(records);
  const persisted = first.window.localStorage.getItem(KEY);

  const reloaded = loadApp(persisted);
  assert.deepEqual(plain(reloaded.api.loadTransactions()), records);
});

test('step 8.2: an empty store yields an empty array', () => {
  const { api } = loadApp();
  assert.deepEqual(plain(api.loadTransactions()), []);
});

test('step 8.2: an explicitly empty saved list reloads as empty', () => {
  const first = loadApp();
  first.api.saveTransactions([]);
  const reloaded = loadApp(first.window.localStorage.getItem(KEY));
  assert.deepEqual(plain(reloaded.api.loadTransactions()), []);
});

test('step 8.2: saveTransactions rejects invalid input without writing', () => {
  const { window, api } = loadApp();
  assert.throws(() => api.saveTransactions('oops'), { name: 'TypeError' });
  assert.throws(() => api.saveTransactions([{ ...records[0], amountMinor: -5 }]), { name: 'TypeError' });
  assert.equal(window.localStorage.getItem(KEY), null);
});
