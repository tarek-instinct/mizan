const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';
const EMPTY = /لا توجد معاملات بعد/;

const validExpense = {
  id: 'txn-a1',
  type: 'expense',
  amountMinor: 2500,
  date: '2026-11-30',
  categoryId: null,
  note: '',
};

function loadApp(storedValue, options = {}) {
  const virtualConsole = new VirtualConsole();
  const errors = [];
  virtualConsole.on('jsdomError', (error) => errors.push(error));
  const domOptions = { runScripts: 'outside-only', virtualConsole };
  if (options.url !== null) {
    domOptions.url = options.url === undefined ? 'https://mizan.local/' : options.url;
  }
  const dom = new JSDOM(html, domOptions);
  const window = dom.window;
  if (options.blockStorage) {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('storage blocked');
      },
    });
  } else if (storedValue !== undefined) {
    window.localStorage.setItem(KEY, storedValue);
  }
  window.eval(appSource);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  return { window, errors };
}

function emptyState(window) {
  return window.document.querySelectorAll('#transaction-list .empty-state');
}

test('step 15.3: an empty store shows one Arabic status item and no transaction rows', () => {
  const { window, errors } = loadApp();
  const states = emptyState(window);

  assert.equal(errors.length, 0);
  assert.equal(states.length, 1);
  assert.equal(states[0].getAttribute('role'), 'status');
  assert.match(states[0].textContent, EMPTY);
  assert.equal(window.document.querySelectorAll('.transaction-item').length, 0);
});

test('step 15.3: corrupt stored JSON still shows the Arabic empty state', () => {
  const { window, errors } = loadApp('{not-json');

  assert.equal(errors.length, 0);
  assert.equal(emptyState(window).length, 1);
  assert.match(emptyState(window)[0].textContent, EMPTY);
});

test('step 15.3: stored invalid records are filtered down to the empty state', () => {
  const { window } = loadApp(JSON.stringify([{ ...validExpense, amountMinor: -5 }]));

  assert.equal(emptyState(window).length, 1);
  assert.match(emptyState(window)[0].textContent, EMPTY);
});

test('step 15.3: an opaque origin with unreadable storage renders the empty state without errors', () => {
  const { window, errors } = loadApp(undefined, { url: null });

  assert.equal(errors.length, 0);
  assert.equal(emptyState(window).length, 1);
  assert.match(emptyState(window)[0].textContent, EMPTY);
});

test('step 15.3: a blocked localStorage getter renders the empty state without errors', () => {
  const { window, errors } = loadApp(undefined, { blockStorage: true });

  assert.equal(errors.length, 0);
  assert.equal(emptyState(window).length, 1);
  assert.match(emptyState(window)[0].textContent, EMPTY);
});

test('step 15.3: a populated store replaces the empty state with RTL styled rows', () => {
  const { window, errors } = loadApp(JSON.stringify([validExpense]));
  const item = window.document.querySelector('#transaction-list li.transaction-item');

  assert.equal(errors.length, 0);
  assert.equal(emptyState(window).length, 0);
  assert.ok(item);
  assert.ok(item.querySelector('.transaction-type'));
  assert.ok(item.querySelector('.transaction-amount'));
  assert.ok(item.querySelector('.transaction-date'));
  assert.equal(window.document.documentElement.getAttribute('dir'), 'rtl');
});

test('step 15.3: styles.css gives each row part its own RTL-aware rule', () => {
  for (const selector of ['.transaction-item', '.transaction-type', '.transaction-amount', '.transaction-date', '.transaction-note', '.empty-state']) {
    assert.match(styles, new RegExp(`${selector.replace('.', '\\.')}\\s*\\{`), `${selector} needs its own rule`);
  }
  assert.match(styles, /margin-inline-start:\s*auto/);
  assert.match(styles, /direction:\s*ltr/);
  assert.match(styles, /unicode-bidi:\s*isolate/);
  assert.match(styles, /\.transaction-note:empty\s*\{[^}]*display:\s*none/);
});
