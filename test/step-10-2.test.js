const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';

const first = {
  id: 'txn-old',
  type: 'expense',
  amountMinor: 2500,
  date: '2026-11-01',
  categoryId: null,
  note: 'قهوة',
};
const second = {
  id: 'txn-new',
  type: 'income',
  amountMinor: 125075,
  date: '2026-12-31',
  categoryId: 'cat-salary',
  note: '<b>راتب</b>',
};

function loadApp(records) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  dom.window.localStorage.setItem(KEY, JSON.stringify(records));
  dom.window.eval(`${appSource}\nwindow.__mizan = { init, formatAmountMinor };`);
  dom.window.__mizan.init();
  return dom.window;
}

test('step 15.2: seeded records render newest first with every field and a stable data-id', () => {
  const window = loadApp([first, second]);
  const items = window.document.querySelectorAll('#transaction-list li.transaction-item');

  assert.equal(items.length, 2);
  assert.equal(items[0].dataset.id, second.id);
  assert.equal(items[1].dataset.id, first.id);

  const amount = window.__mizan.formatAmountMinor(second.amountMinor);
  assert.equal(items[0].querySelector('.transaction-type').textContent, 'إيراد');
  assert.equal(items[0].querySelector('.transaction-amount').textContent, amount);
  assert.equal(items[0].querySelector('time.transaction-date').textContent, '2026-12-31');
  assert.equal(items[0].querySelector('time.transaction-date').getAttribute('datetime'), '2026-12-31');
  assert.equal(items[0].querySelector('.transaction-note').textContent, '<b>راتب</b>');

  assert.equal(items[1].querySelector('.transaction-type').textContent, 'مصروف');
  assert.equal(items[1].querySelector('.transaction-amount').textContent, '25.00');
  assert.equal(items[1].querySelector('time.transaction-date').getAttribute('datetime'), '2026-11-01');
  assert.equal(items[1].querySelector('.transaction-note').textContent, 'قهوة');
});

test('step 15.2: note-like markup stays literal text and creates no elements', () => {
  const window = loadApp([second]);
  const item = window.document.querySelector('#transaction-list li.transaction-item');

  assert.equal(item.querySelector('b'), null);
  assert.equal(item.querySelector('.transaction-note').innerHTML, '&lt;b&gt;راتب&lt;/b&gt;');
  assert.equal(item.querySelector('.transaction-note').textContent, '<b>راتب</b>');
});

test('step 15.2: a record with an empty note still renders its data-id and amount', () => {
  const window = loadApp([{ ...first, note: '' }]);
  const item = window.document.querySelector('#transaction-list li.transaction-item');

  assert.equal(item.dataset.id, first.id);
  assert.equal(item.querySelector('.transaction-amount').textContent, '25.00');
  assert.equal(item.querySelector('.transaction-note').textContent, '');
});
