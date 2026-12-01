const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';
const CAT_KEY = 'mizan.categories.v1';

const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-coffee', name: 'قهوة' },
];

const records = [
  { id: 'txn-food-a', type: 'expense', amountMinor: 3000, date: '2026-12-10', categoryId: 'cat-food', note: 'خبز' },
  { id: 'txn-food-b', type: 'expense', amountMinor: 2500, date: '2026-12-15', categoryId: 'cat-food', note: 'أرز' },
  { id: 'txn-coffee', type: 'expense', amountMinor: 100, date: '2026-12-11', categoryId: 'cat-coffee', note: 'قهوة' },
  { id: 'txn-uncat', type: 'expense', amountMinor: 700, date: '2026-12-12', categoryId: null, note: 'بدون' },
  { id: 'txn-unknown', type: 'expense', amountMinor: 400, date: '2026-12-13', categoryId: 'cat-missing', note: 'قديم' },
  { id: 'txn-income', type: 'income', amountMinor: 10000, date: '2026-12-01', categoryId: 'cat-food', note: 'راتب' },
  { id: 'txn-nov', type: 'expense', amountMinor: 9000, date: '2026-11-05', categoryId: 'cat-food', note: 'شاي' },
];

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  dom.window.localStorage.setItem(KEY, JSON.stringify(records));
  dom.window.localStorage.setItem(CAT_KEY, JSON.stringify(categories));
  dom.window.eval(`${appSource}\nwindow.__mizan = { renderMonthlyReport };`);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  return { window: dom.window, api: dom.window.__mizan };
}

function rows(window) {
  return Array.from(window.document.querySelectorAll('#monthly-report-list li.report-row'), (item) => ({
    name: item.querySelector('.report-category').textContent,
    amount: item.querySelector('.report-amount').textContent,
    share: item.querySelector('.report-share').textContent,
    shareChildren: item.querySelector('.report-share').children.length,
    children: item.children.length,
  }));
}

test('step 28.2: each row keeps its amount and adds an integer Arabic percent sign', () => {
  const { window } = loadApp();
  const month = window.document.getElementById('filter-month');
  month.value = '2026-12';
  month.dispatchEvent(new window.Event('change', { bubbles: true }));

  assert.deepEqual(rows(window), [
    { name: 'طعام', amount: '55.00', share: '82٪', shareChildren: 0, children: 3 },
    { name: 'بدون تصنيف', amount: '11.00', share: '16٪', shareChildren: 0, children: 3 },
    { name: 'قهوة', amount: '1.00', share: '1٪', shareChildren: 0, children: 3 },
  ]);
});

test('step 28.2: flooring gives 99 here and no row receives a residual correction', () => {
  const { window } = loadApp();
  const month = window.document.getElementById('filter-month');
  month.value = '2026-12';
  month.dispatchEvent(new window.Event('change', { bubbles: true }));

  const shares = rows(window).map((row) => Number.parseInt(row.share, 10));
  assert.deepEqual(shares, [82, 16, 1]);
  assert.equal(shares.reduce((sum, share) => sum + share, 0), 99);
  rows(window).forEach((row) => {
    assert.match(row.share, /^\d+٪$/);
    assert.ok(Number.parseInt(row.share, 10) <= 100);
  });
});

test('step 28.2: the uncategorised bucket and a direct render get the same percent treatment', () => {
  const { window, api } = loadApp();
  const list = window.document.getElementById('monthly-report-list');
  const empty = window.document.getElementById('monthly-report-empty');

  api.renderMonthlyReport(list, empty, [{ categoryId: null, amountMinor: 2500 }], categories);
  assert.deepEqual(rows(window).map((row) => [row.name, row.amount, row.share]), [
    ['بدون تصنيف', '25.00', '100٪'],
  ]);

  api.renderMonthlyReport(list, empty, [
    { categoryId: 'cat-food', amountMinor: 1 },
    { categoryId: 'cat-coffee', amountMinor: 2 },
  ], categories, 4);
  assert.deepEqual(rows(window).map((row) => [row.name, row.share]), [
    ['قهوة', '50٪'],
    ['طعام', '25٪'],
  ]);

  api.renderMonthlyReport(list, empty, [{ categoryId: 'cat-food', amountMinor: 1 }], categories, 0);
  assert.equal(rows(window)[0].share, '0٪');
});

test('step 28.2: empty months still show the Arabic empty line and no percent rows', () => {
  const { window } = loadApp();

  assert.equal(rows(window).length, 0);
  assert.equal(window.document.getElementById('monthly-report-empty').hidden, false);

  const month = window.document.getElementById('filter-month');
  month.value = '2026-10';
  month.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(rows(window).length, 0);
  assert.equal(window.document.getElementById('monthly-report-empty').hidden, false);
});
