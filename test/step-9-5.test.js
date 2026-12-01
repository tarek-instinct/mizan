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
const ARABIC = /[\u0600-\u06FF]/;

function loadApp(storedValue, categoriesValue) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  if (storedValue !== undefined) {
    dom.window.localStorage.setItem(KEY, storedValue);
  }
  if (categoriesValue !== undefined) {
    dom.window.localStorage.setItem(CAT_KEY, categoriesValue);
  }
  dom.window.eval(`${appSource}\nwindow.__mizan = { init, loadTransactions, parseAmountMinor, todayISO };`);
  dom.window.__mizan.init();
  return dom.window;
}

function submit(window, overrides) {
  const form = window.document.getElementById('transaction-form');
  const defaults = {
    type: 'expense',
    amount: '12.34',
    date: window.__mizan.todayISO(),
    categoryId: '',
    note: '',
  };
  const values = { ...defaults, ...overrides };
  for (const name of Object.keys(defaults)) {
    form.querySelector(`[name="${name}"]`).value = values[name];
  }
  const event = new window.Event('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(event);
  return { window, form, event };
}

function stored(window) {
  const raw = window.localStorage.getItem(KEY);
  return raw === null ? [] : JSON.parse(raw);
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

test('step 9.2: a valid submit saves one unified record and resets the form', () => {
  const window = loadApp();
  const { form, event } = submit(window);
  const today = window.__mizan.todayISO();

  assert.equal(event.defaultPrevented, true);
  const records = stored(window);
  assert.equal(records.length, 1);
  const record = records[0];
  assert.match(record.id, /^txn-/);
  assert.equal(record.type, 'expense');
  assert.equal(record.amountMinor, 1234);
  assert.equal(record.date, today);
  assert.equal(record.categoryId, null);
  assert.equal(record.note, '');
  assert.deepEqual(plain(window.__mizan.loadTransactions()), records);

  assert.equal(form.querySelector('[name="amount"]').value, '');
  assert.equal(form.querySelector('[name="note"]').value, '');
  assert.equal(form.querySelector('[name="categoryId"]').value, '');
  assert.equal(form.querySelector('[name="type"]').value, 'expense');
  assert.equal(form.querySelector('[name="date"]').value, today);
});

test('step 9.2: a new record is appended to existing stored transactions', () => {
  const existing = [{
    id: 'txn-old',
    type: 'income',
    amountMinor: 5000,
    date: '2026-01-01',
    categoryId: null,
    note: 'قديم',
  }];
  const window = loadApp(JSON.stringify(existing));
  submit(window, { type: 'income', amount: '50', note: 'راتب' });
  const records = stored(window);
  assert.equal(records.length, 2);
  assert.deepEqual(records[0], existing[0]);
  assert.equal(records[1].type, 'income');
  assert.equal(records[1].amountMinor, 5000);
  assert.equal(records[1].note, 'راتب');
});

test('step 9.2: a non-empty category becomes a string categoryId', () => {
  const window = loadApp(undefined, JSON.stringify([{ id: 'cat-groceries', name: 'مشتريات' }]));
  const select = window.document.querySelector('[name="categoryId"]');
  assert.ok(Array.from(select.options).some((option) => option.value === 'cat-groceries'));
  submit(window, { categoryId: 'cat-groceries' });
  assert.equal(stored(window)[0].categoryId, 'cat-groceries');
});

test('step 9.2: 1.005 and expression-like text are rejected with an Arabic error', () => {
  for (const amount of ['1.005', '0.1+0.2', '12.340', 'abc', '0', '-5']) {
    const window = loadApp();
    const { form } = submit(window, { amount });
    assert.equal(window.localStorage.getItem(KEY), null, `${amount} must not be saved`);
    const error = form.querySelector('[data-error-for="amount"]').textContent;
    assert.match(error, ARABIC, `${amount} needs an Arabic error`);
    assert.equal(form.querySelector('[name="amount"]').value, amount);
  }
});

test('step 9.2: parseAmountMinor splits text into integer minor units', () => {
  const { parseAmountMinor } = loadApp().__mizan;
  assert.equal(parseAmountMinor('12.34'), 1234);
  assert.equal(parseAmountMinor('12,3'), 1230);
  assert.equal(parseAmountMinor('0.07'), 7);
  assert.equal(parseAmountMinor('١٢٫٣٤'), 1234);
  assert.equal(parseAmountMinor('1.005'), null);
  assert.equal(parseAmountMinor('0.1+0.2'), null);
  assert.equal(parseAmountMinor('12.'), null);
  assert.equal(parseAmountMinor(''), null);
  assert.equal(parseAmountMinor('  25  '), 2500);
});
