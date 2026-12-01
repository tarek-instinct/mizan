const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';
const CAT_KEY = 'mizan.categories.v1';
const LIMIT_KEY = 'mizan.limits.v1';
const ARABIC = /[\u0600-\u06FF]/;

const transactions = [
  { id: 'txn-one', type: 'expense', amountMinor: 2500, date: '2026-12-01', categoryId: 'cat-food', note: 'خبز' },
];
const categories = [
  { id: 'cat-food', name: 'طعام' },
  { id: 'cat-coffee', name: 'قهوة' },
];

function plainLimits(list) {
  return Array.from(list, (limit) => ({
    categoryId: limit.categoryId,
    month: limit.month,
    amountMinor: limit.amountMinor,
  }));
}

function loadApp(options = {}) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify(options.transactions === undefined ? transactions : options.transactions);
  const categoryValue = JSON.stringify(options.categories === undefined ? categories : options.categories);
  const limitValue = options.limits === undefined ? JSON.stringify([{
    categoryId: 'cat-food', month: '2026-11', amountMinor: 3000,
  }]) : options.limits;
  dom.window.localStorage.setItem(KEY, transactionValue);
  dom.window.localStorage.setItem(CAT_KEY, categoryValue);
  if (limitValue !== null) {
    dom.window.localStorage.setItem(LIMIT_KEY, limitValue);
  }
  dom.window.eval(`${appSource}\nwindow.__mizan = {
    KEY_LIMITS, validateLimit, loadLimits, saveLimits, loadCategories,
  };`);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  const writes = { count: 0 };
  const storage = dom.window.localStorage;
  const alerts = { count: 0 };
  dom.window.alert = () => { alerts.count += 1; };
  Object.defineProperty(dom.window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        writes.count += 1;
        if (options.storageFailure) {
          throw new TypeError('quota');
        }
        storage.setItem(key, value);
      },
    }),
  });
  return { window: dom.window, api: dom.window.__mizan, transactionValue, categoryValue, limitValue, writes, alerts };
}

function submitLimit(window, values) {
  const form = window.document.getElementById('limit-form');
  const select = form.querySelector('[name="categoryId"]');
  if (values.categoryId !== undefined) {
    if (!Array.from(select.options).some((option) => option.value === values.categoryId)) {
      const option = window.document.createElement('option');
      option.value = values.categoryId;
      select.add(option);
    }
    select.value = values.categoryId;
  }
  if (values.month !== undefined) {
    form.querySelector('[name="month"]').value = values.month;
  }
  if (values.amount !== undefined) {
    form.querySelector('[name="amount"]').value = values.amount;
  }
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

function errorText(window, field) {
  const node = window.document.querySelector(`#limit-form [data-error-for="${field}"]`);
  return node ? node.textContent : null;
}

test('step 24.1: an Arabic RTL limit form uses a saved-category select, month and amount inputs', () => {
  const { window } = loadApp();
  const document = window.document;
  const section = document.getElementById('limits');
  const form = document.getElementById('limit-form');
  const select = document.getElementById('limit-category');
  const month = document.getElementById('limit-month');
  const amount = document.getElementById('limit-amount');

  assert.equal(document.documentElement.lang, 'ar');
  assert.equal(document.documentElement.dir, 'rtl');
  assert.ok(section && form);
  assert.equal(form.parentElement, section);
  assert.match(section.querySelector('h2').textContent, ARABIC);
  assert.equal(select.parentElement.parentElement, form);
  assert.equal(month.parentElement.parentElement, form);
  assert.equal(amount.parentElement.parentElement, form);
  assert.equal(select.name, 'categoryId');
  assert.equal(month.name, 'month');
  assert.equal(month.type, 'month');
  assert.equal(amount.name, 'amount');
  assert.equal(amount.type, 'text');
  assert.deepEqual(Array.from(select.options, (option) => option.value), ['', 'cat-food', 'cat-coffee']);
  assert.match(document.querySelector('label[for="limit-category"]').textContent, ARABIC);
  assert.match(document.querySelector('label[for="limit-month"]').textContent, ARABIC);
  assert.match(document.querySelector('label[for="limit-amount"]').textContent, ARABIC);
  assert.equal(form.querySelector('button[type="submit"]').textContent, 'حفظ الحد');
  ['categoryId', 'month', 'amount'].forEach((field) => {
    const node = form.querySelector(`[data-error-for="${field}"]`);
    assert.ok(node);
    assert.equal(node.getAttribute('role'), 'alert');
  });
  assert.match(styles, /#limit-amount[\s\S]*direction:\s*ltr/);
});

test('step 24.1: limits use their own key and validateLimit checks id, month and positive safe integer', () => {
  const { api } = loadApp();
  const valid = { categoryId: 'cat-food', month: '2026-12', amountMinor: 50000 };

  assert.equal(api.KEY_LIMITS, LIMIT_KEY);
  assert.equal(api.validateLimit(valid), true);
  assert.equal(api.validateLimit({ ...valid, categoryId: '' }), false);
  assert.equal(api.validateLimit({ ...valid, categoryId: '123' }), false);
  assert.equal(api.validateLimit({ ...valid, month: '2026-1' }), false);
  assert.equal(api.validateLimit({ ...valid, month: '2026/12' }), false);
  assert.equal(api.validateLimit({ ...valid, amountMinor: 0 }), false);
  assert.equal(api.validateLimit({ ...valid, amountMinor: -1 }), false);
  assert.equal(api.validateLimit({ ...valid, amountMinor: 1.5 }), false);
  assert.equal(api.validateLimit({ ...valid, amountMinor: Number.MAX_SAFE_INTEGER + 1 }), false);
  assert.equal(api.validateLimit(null), false);
  assert.equal(api.validateLimit([valid]), false);
});

test('step 24.1: loadLimits filters corrupt, non-array and invalid stored records', () => {
  const valid = { categoryId: 'cat-food', month: '2026-12', amountMinor: 50000 };
  const invalid = [
    { categoryId: 'cat-bad', month: '2026-12', amountMinor: 0 },
    { categoryId: 'cat-food', month: '12/2026', amountMinor: 100 },
    null,
  ];

  assert.deepEqual(plainLimits(loadApp({ limits: null }).api.loadLimits()), []);
  assert.deepEqual(plainLimits(loadApp({ limits: '{not json' }).api.loadLimits()), []);
  assert.deepEqual(plainLimits(loadApp({ limits: JSON.stringify({ amountMinor: 1 }) }).api.loadLimits()), []);
  assert.deepEqual(plainLimits(loadApp({ limits: JSON.stringify([valid, ...invalid]) }).api.loadLimits()), [valid]);
});

test('step 24.1: saveLimits rejects bad input before setItem and writes a valid list once', () => {
  const stored = JSON.stringify([{ categoryId: 'cat-old', month: '2026-10', amountMinor: 100 }]);
  const { api, window, transactionValue, writes } = loadApp({ limits: stored });
  const valid = { categoryId: 'cat-food', month: '2026-12', amountMinor: 50000 };

  assert.throws(() => api.saveLimits('oops'), (error) => error && error.name === 'TypeError');
  assert.throws(() => api.saveLimits(null), (error) => error && error.name === 'TypeError');
  assert.throws(() => api.saveLimits([valid, { ...valid, amountMinor: -5 }]),
    (error) => error && error.name === 'TypeError');
  assert.equal(window.localStorage.getItem(LIMIT_KEY), stored);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);

  api.saveLimits([...JSON.parse(stored), valid]);
  assert.deepEqual(plainLimits(JSON.parse(window.localStorage.getItem(LIMIT_KEY))), [...JSON.parse(stored), valid]);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 1);
});

test('step 24.1: submitting the form saves one minor-unit limit and leaves other keys byte-identical', () => {
  const { window, transactionValue, categoryValue, writes, alerts } = loadApp({ limits: null });

  submitLimit(window, { categoryId: 'cat-food', month: '2026-12', amount: '500.00' });

  assert.deepEqual(plainLimits(JSON.parse(window.localStorage.getItem(LIMIT_KEY))), [
    { categoryId: 'cat-food', month: '2026-12', amountMinor: 50000 },
  ]);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(window.localStorage.getItem(CAT_KEY), categoryValue);
  assert.equal(writes.count, 1);
  assert.equal(alerts.count, 0);
  assert.equal(window.document.getElementById('limit-amount').value, '');
});

test('step 24.1: saving the same category and month replaces the old limit without duplicating it', () => {
  const stored = JSON.stringify([
    { categoryId: 'cat-food', month: '2026-12', amountMinor: 50000 },
    { categoryId: 'cat-coffee', month: '2026-12', amountMinor: 9000 },
  ]);
  const { window, transactionValue, categoryValue, writes } = loadApp({ limits: stored });

  submitLimit(window, { categoryId: 'cat-food', month: '2026-12', amount: '600' });

  assert.deepEqual(plainLimits(JSON.parse(window.localStorage.getItem(LIMIT_KEY))), [
    { categoryId: 'cat-coffee', month: '2026-12', amountMinor: 9000 },
    { categoryId: 'cat-food', month: '2026-12', amountMinor: 60000 },
  ]);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(window.localStorage.getItem(CAT_KEY), categoryValue);
  assert.equal(writes.count, 1);
});

test('step 24.1: zero, fractional, invalid amount, bad month, missing and unknown category write nothing', () => {
  const stored = JSON.stringify([{ categoryId: 'cat-food', month: '2026-11', amountMinor: 3000 }]);
  const cases = [
    { values: { categoryId: 'cat-food', month: '2026-12', amount: '0' }, field: 'amount' },
    { values: { categoryId: 'cat-food', month: '2026-12', amount: '1.234' }, field: 'amount' },
    { values: { categoryId: 'cat-food', month: '2026-12', amount: 'abc' }, field: 'amount' },
    { values: { categoryId: 'cat-food', month: '2026-1', amount: '500' }, field: 'month' },
    { values: { categoryId: '', month: '2026-12', amount: '500' }, field: 'categoryId' },
    { values: { categoryId: 'cat-missing', month: '2026-12', amount: '500' }, field: 'categoryId' },
  ];

  cases.forEach(({ values, field }) => {
    const { window, transactionValue, categoryValue, writes, alerts } = loadApp({ limits: stored });

    submitLimit(window, values);

    assert.equal(window.localStorage.getItem(LIMIT_KEY), stored);
    assert.equal(window.localStorage.getItem(KEY), transactionValue);
    assert.equal(window.localStorage.getItem(CAT_KEY), categoryValue);
    assert.equal(writes.count, 0);
    assert.match(errorText(window, field), ARABIC);
    assert.equal(alerts.count, 0);
  });
});

test('step 24.1: a throwing setItem shows an inline Arabic error and leaves all keys untouched', () => {
  const stored = JSON.stringify([{ categoryId: 'cat-food', month: '2026-11', amountMinor: 3000 }]);
  const { window, transactionValue, categoryValue, alerts } = loadApp({ limits: stored, storageFailure: true });

  submitLimit(window, { categoryId: 'cat-food', month: '2026-12', amount: '500' });

  assert.match(errorText(window, 'form'), ARABIC);
  assert.equal(window.localStorage.getItem(LIMIT_KEY), stored);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(window.localStorage.getItem(CAT_KEY), categoryValue);
  assert.equal(alerts.count, 0);
});

test('step 24.1: adding a category refreshes the limit select and keeps the current choice', () => {
  const { window, transactionValue } = loadApp();
  const select = window.document.getElementById('limit-category');
  select.value = 'cat-food';

  const form = window.document.getElementById('category-form');
  form.querySelector('[name="name"]').value = 'شاي';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

  const stored = JSON.parse(window.localStorage.getItem(CAT_KEY));
  assert.deepEqual(Array.from(select.options, (option) => option.value), ['', 'cat-food', 'cat-coffee', stored[2].id]);
  assert.equal(select.value, 'cat-food');
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
});
