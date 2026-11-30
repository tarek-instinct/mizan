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
];

function loadApp(storedValue) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  if (storedValue !== undefined) {
    dom.window.localStorage.setItem(KEY, storedValue);
  }
  dom.window.eval(appSource);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  return dom.window;
}

function rows(window) {
  return Array.from(window.document.querySelectorAll('#transaction-list li.transaction-item'));
}

test('step 16.1: every seeded record renders exactly one delete button with its id', () => {
  const window = loadApp(JSON.stringify(records));
  const items = rows(window);
  const buttons = Array.from(window.document.querySelectorAll('#transaction-list button.transaction-delete'));

  assert.equal(items.length, records.length);
  assert.equal(buttons.length, records.length);
  assert.deepEqual(
    items.map((item) => item.dataset.id).sort(),
    records.map((record) => record.id).sort(),
  );
  items.forEach((item) => {
    assert.equal(item.querySelectorAll('button.transaction-delete').length, 1);
    assert.equal(item.querySelector('button.transaction-delete').closest('li.transaction-item'), item);
  });
});

test('step 16.1: delete buttons carry Arabic accessible text and a matching aria-label', () => {
  const window = loadApp(JSON.stringify(records));

  Array.from(window.document.querySelectorAll('#transaction-list button.transaction-delete')).forEach((button) => {
    assert.equal(button.type, 'button');
    assert.match(button.textContent, /[\u0600-\u06FF]/);
    assert.match(button.getAttribute('aria-label'), /[\u0600-\u06FF]/);
    assert.match(button.getAttribute('aria-label'), /20\d\d-\d\d-\d\d/);
  });
});

test('step 16.1: an empty list has no delete button', () => {
  const window = loadApp(JSON.stringify([]));

  assert.equal(window.document.querySelectorAll('#transaction-list button.transaction-delete').length, 0);
  assert.equal(window.document.querySelectorAll('#transaction-list .empty-state').length, 1);
});
