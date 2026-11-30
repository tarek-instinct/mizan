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

function loadApp(storedValue) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  if (storedValue !== undefined) {
    dom.window.localStorage.setItem(KEY, storedValue);
  }
  dom.window.eval(`${appSource}\nwindow.__mizan = { init, todayISO, formatAmountMinor };`);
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
    note: 'قهوة',
  };
  const values = { ...defaults, ...overrides };
  for (const name of Object.keys(defaults)) {
    form.querySelector(`[name="${name}"]`).value = values[name];
  }
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  return form;
}

function rows(window) {
  return window.document.querySelectorAll('#transaction-list li.transaction-item');
}

test('step 9.3: bad amount is rejected with an Arabic inline error and no write or row', () => {
  const window = loadApp();
  const form = submit(window, { amount: '1.005' });
  assert.equal(window.localStorage.getItem(KEY), null);
  assert.equal(rows(window).length, 0);
  const error = form.querySelector('[data-error-for="amount"]').textContent;
  assert.match(error, ARABIC);
  assert.match(form.textContent, ARABIC);
  assert.doesNotMatch(form.textContent, /TypeError|expects|invalid/i);
});

test('step 9.3: an invalid date is rejected with an Arabic inline error', () => {
  const window = loadApp();
  const form = submit(window, { date: '30/11/2026' });
  assert.equal(window.localStorage.getItem(KEY), null);
  assert.equal(rows(window).length, 0);
  assert.match(form.querySelector('[data-error-for="date"]').textContent, ARABIC);
});

test('step 9.3: a valid submit renders one row with minor-unit formatting', () => {
  const window = loadApp();
  submit(window, { amount: '12.34' });
  assert.equal(rows(window).length, 1);
  assert.equal(rows(window)[0].querySelector('.transaction-amount').textContent, '12.34');
  assert.equal(rows(window)[0].querySelector('.transaction-type').textContent, 'مصروف');
  assert.equal(window.__mizan.formatAmountMinor(7), '0.07');
  assert.equal(window.__mizan.formatAmountMinor(125075), '1250.75');
  assert.equal(window.document.querySelector('#transaction-list .empty-state'), null);
});

test('step 9.3: stored transactions render on init and a good submit clears old errors', () => {
  const first = loadApp();
  submit(first, { amount: '5', note: 'خبز' });
  const stored = JSON.parse(first.localStorage.getItem(KEY));
  const reloaded = loadApp(JSON.stringify(stored));
  assert.equal(rows(reloaded).length, 1);

  const form = reloaded.document.getElementById('transaction-form');
  form.querySelector('[data-error-for="amount"]').textContent = 'خطأ سابق';
  submit(reloaded, { amount: '3.5', type: 'income' });
  assert.equal(form.querySelector('[data-error-for="amount"]').textContent, '');
  assert.equal(rows(reloaded).length, 2);
  assert.equal(rows(reloaded)[1].querySelector('.transaction-amount').textContent, '3.50');
  assert.equal(rows(reloaded)[1].querySelector('.transaction-type').textContent, 'إيراد');
});

test('step 9.3: bootstrap renders the empty state when localStorage is unavailable', () => {
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const { window } = dom;
  const errors = [];
  window.addEventListener('error', (event) => errors.push(event.error || event.message));
  window.eval(appSource);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  assert.deepEqual(errors, []);
  const list = window.document.getElementById('transaction-list');
  assert.equal(list.children.length, 1);
  assert.equal(list.children[0].className, 'empty-state');
  assert.match(list.textContent, /لا توجد معاملات بعد/);
});

test('step 9.3: blocked storage on submit shows an Arabic error and no row', () => {
  const window = loadApp();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get() {
      throw new window.DOMException('blocked', 'SecurityError');
    },
  });
  const form = submit(window, { amount: '12.34' });
  assert.equal(rows(window).length, 0);
  assert.match(form.querySelector('[data-error-for="form"]').textContent, ARABIC);
  assert.doesNotMatch(form.textContent, /TypeError|SecurityError|blocked/i);
});

test('step 9.3: a TypeError from saveTransactions shows Arabic error and no row', () => {
  const window = loadApp();
  const before = window.localStorage.getItem(KEY);
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => before,
      setItem: () => {
        throw new window.TypeError('Quota exceeded');
      },
    },
  });
  const form = submit(window, { amount: '12.34' });
  assert.equal(window.localStorage.getItem(KEY), before);
  assert.equal(rows(window).length, 0);
  const error = form.querySelector('[data-error-for="form"]').textContent;
  assert.match(error, ARABIC);
  assert.doesNotMatch(form.textContent, /TypeError|Quota|exceeded/i);
});
