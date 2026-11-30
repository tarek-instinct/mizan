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
const ARABIC = /[\u0600-\u06FF]/;

const records = [
  {
    id: 'txn-old',
    type: 'expense',
    amountMinor: 2500,
    date: '2026-11-30',
    categoryId: null,
    note: 'خبز',
  },
  {
    id: 'txn-new',
    type: 'income',
    amountMinor: 125075,
    date: '2026-12-01',
    categoryId: null,
    note: 'راتب',
  },
];

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const stored = JSON.stringify(records);
  dom.window.localStorage.setItem(KEY, stored);
  dom.window.eval(`${appSource}\nwindow.__mizan = { todayISO };`);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  const writes = { count: 0 };
  const storage = dom.window.localStorage;
  Object.defineProperty(dom.window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        writes.count += 1;
        storage.setItem(key, value);
      },
    }),
  });
  return { window: dom.window, stored, writes };
}

function clickRowButton(window, id, className) {
  const button = window.document.querySelector(`li.transaction-item[data-id="${id}"] button.${className}`);
  assert.ok(button, `${className} button for ${id} must exist`);
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

function submit(window, overrides = {}) {
  const form = window.document.getElementById('transaction-form');
  for (const [name, value] of Object.entries(overrides)) {
    form.querySelector(`[name="${name}"]`).value = value;
  }
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

function formValues(window) {
  const form = window.document.getElementById('transaction-form');
  return {
    type: form.querySelector('[name="type"]').value,
    amount: form.querySelector('[name="amount"]').value,
    date: form.querySelector('[name="date"]').value,
    categoryId: form.querySelector('[name="categoryId"]').value,
    note: form.querySelector('[name="note"]').value,
  };
}

function submitLabel(window) {
  return window.document.querySelector('#transaction-form button[type="submit"]').textContent;
}

function cancelButton(window) {
  return window.document.querySelector('#transaction-form button.transaction-cancel');
}

test('step 17.3: an Arabic cancel control of type button starts hidden in the form actions', () => {
  const { window } = loadApp();
  const button = cancelButton(window);
  const actions = window.document.querySelector('#transaction-form .form-actions');

  assert.ok(button);
  assert.equal(button.type, 'button');
  assert.equal(button.hidden, true);
  assert.match(button.textContent, ARABIC);
  assert.equal(button.closest('.form-actions'), actions);
  assert.equal(submitLabel(window), 'إضافة المعاملة');
});

test('step 17.3: cancel restores add mode, empty fields and today\'s default date without writing', () => {
  const { window, stored, writes } = loadApp();

  clickRowButton(window, 'txn-old', 'transaction-edit');
  assert.equal(cancelButton(window).hidden, false);
  assert.equal(submitLabel(window), 'حفظ التعديلات');

  cancelButton(window).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  assert.deepEqual(formValues(window), {
    type: 'expense',
    amount: '',
    date: window.__mizan.todayISO(),
    categoryId: '',
    note: '',
  });
  assert.equal(window.document.querySelector('[name="date"]').defaultValue, window.__mizan.todayISO());
  assert.equal(submitLabel(window), 'إضافة المعاملة');
  assert.equal(cancelButton(window).hidden, true);
  assert.equal(window.localStorage.getItem(KEY), stored);
  assert.equal(writes.count, 0);
});

test('step 17.3: cancel clears Arabic errors left by a failed edit', () => {
  const { window, stored, writes } = loadApp();

  clickRowButton(window, 'txn-new', 'transaction-edit');
  submit(window, { date: '30/12/2026' });
  const form = window.document.getElementById('transaction-form');
  assert.match(form.querySelector('[data-error-for="date"]').textContent, ARABIC);

  cancelButton(window).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  for (const node of form.querySelectorAll('.field-error')) {
    assert.equal(node.textContent, '');
  }
  assert.equal(window.localStorage.getItem(KEY), stored);
  assert.equal(writes.count, 0);
});

test('step 17.3: deleting the edited record exits edit mode', () => {
  const { window, writes } = loadApp();
  window.confirm = () => true;

  clickRowButton(window, 'txn-new', 'transaction-edit');
  assert.equal(submitLabel(window), 'حفظ التعديلات');
  clickRowButton(window, 'txn-new', 'transaction-delete');

  assert.deepEqual(JSON.parse(window.localStorage.getItem(KEY)), [records[0]]);
  assert.deepEqual(formValues(window), {
    type: 'expense',
    amount: '',
    date: window.__mizan.todayISO(),
    categoryId: '',
    note: '',
  });
  assert.equal(submitLabel(window), 'إضافة المعاملة');
  assert.equal(cancelButton(window).hidden, true);
  assert.equal(window.document.querySelector('[data-error-for="delete"]').textContent, '');
  assert.equal(writes.count, 1);
});

test('step 17.3: deleting another record keeps the current edit mode', () => {
  const { window } = loadApp();
  window.confirm = () => true;

  clickRowButton(window, 'txn-old', 'transaction-edit');
  clickRowButton(window, 'txn-new', 'transaction-delete');

  assert.deepEqual(JSON.parse(window.localStorage.getItem(KEY)), [records[0]]);
  assert.equal(submitLabel(window), 'حفظ التعديلات');
  assert.equal(cancelButton(window).hidden, false);
  assert.equal(formValues(window).amount, '25.00');
  assert.equal(formValues(window).date, '2026-11-30');
});

test('step 17.3: a successful save also returns to add mode with today\'s date', () => {
  const { window } = loadApp();

  clickRowButton(window, 'txn-old', 'transaction-edit');
  submit(window, { amount: '26.00' });

  assert.equal(submitLabel(window), 'إضافة المعاملة');
  assert.equal(cancelButton(window).hidden, true);
  assert.equal(formValues(window).date, window.__mizan.todayISO());
  assert.equal(JSON.parse(window.localStorage.getItem(KEY))[0].amountMinor, 2600);
});

test('step 17.3: the stylesheet aligns the RTL action buttons and styles the cancel control', () => {
  assert.match(styles, /\.form-actions\s*\{[^}]*justify-content:\s*flex-start/s);
  assert.match(styles, /\.form-actions button\s*\{[^}]*margin-inline-end:\s*var\(--space-sm\)/s);
  assert.match(styles, /\.transaction-cancel\s*\{[^}]*background-color:\s*var\(--color-muted\)/s);
  assert.match(styles, /\.transaction-cancel\[hidden\]\s*\{[^}]*display:\s*none/s);
  assert.match(styles, /button\s*\{[^}]*background-color:\s*var\(--color-accent\)/s);
});
