const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  dom.window.eval(`${appSource}\nwindow.__mizan = { validateTransaction };`);
  return dom.window.__mizan;
}

const validExpense = {
  id: 'txn-a1',
  type: 'expense',
  amountMinor: 2500,
  date: '2026-11-30',
  categoryId: null,
  note: '',
};

test('step 8.1: a valid unified expense record passes', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction(validExpense), true);
});

test('step 8.1: a valid income record with a category passes', () => {
  const { validateTransaction } = loadApp();
  const income = { ...validExpense, id: 'txn-b2', type: 'income', amountMinor: 1, categoryId: 'cat-salary', note: 'ratib' };
  assert.equal(validateTransaction(income), true);
});

test('step 8.1: a wrong type is rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction({ ...validExpense, type: 'transfer' }), false);
});

test('step 8.1: a floating amount is rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction({ ...validExpense, amountMinor: 12.34 }), false);
});

test('step 8.1: zero and negative amounts are rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction({ ...validExpense, amountMinor: 0 }), false);
  assert.equal(validateTransaction({ ...validExpense, amountMinor: -5 }), false);
});

test('step 8.1: an unsafe integer amount is rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction({ ...validExpense, amountMinor: Number.MAX_SAFE_INTEGER + 1 }), false);
});

test('step 8.1: a non-ISO date is rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction({ ...validExpense, date: '30/11/2026' }), false);
  assert.equal(validateTransaction({ ...validExpense, date: '2026-11-30T00:00:00Z' }), false);
});

test('step 8.1: an impossible calendar date is rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction({ ...validExpense, date: '2026-02-30' }), false);
});

test('step 8.1: an out-of-range month is rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction({ ...validExpense, date: '2026-13-01' }), false);
});

test('step 8.1: numeric and array-index ids are rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction({ ...validExpense, id: 0 }), false);
  assert.equal(validateTransaction({ ...validExpense, id: '0' }), false);
});

test('step 8.1: a non-string note is rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction({ ...validExpense, note: 5 }), false);
});

test('step 8.1: a categoryId that is neither string nor null is rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction({ ...validExpense, categoryId: 7 }), false);
});

test('step 8.1: null, arrays and primitives are rejected', () => {
  const { validateTransaction } = loadApp();
  assert.equal(validateTransaction(null), false);
  assert.equal(validateTransaction([]), false);
  assert.equal(validateTransaction('txn-a1'), false);
});
