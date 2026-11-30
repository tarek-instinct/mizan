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

const withoutNote = {
  id: 'txn-no-note',
  type: 'expense',
  amountMinor: 2500,
  date: '2026-11-30',
  categoryId: null,
  note: '',
};

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  dom.window.localStorage.setItem(KEY, JSON.stringify([withoutNote]));
  dom.window.eval(appSource);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  return dom.window;
}

test('step 16.3: a row without a note still renders its styled Arabic delete control', () => {
  const window = loadApp();
  const item = window.document.querySelector('#transaction-list li.transaction-item');
  const button = item.querySelector('button.transaction-delete');

  assert.ok(item);
  assert.equal(item.querySelector('.transaction-note').textContent, '');
  assert.ok(button);
  assert.equal(button.className, 'transaction-delete');
  assert.match(button.getAttribute('aria-label'), /[\u0600-\u06FF]/);
  assert.match(button.textContent, /[\u0600-\u06FF]/);
  assert.equal(window.document.documentElement.getAttribute('dir'), 'rtl');
});

test('step 16.3: the destructive button has its own RTL-aware rule without losing the shared button rule', () => {
  assert.match(styles, /button\s*\{[^}]*background-color:\s*var\(--color-accent\)/);
  assert.match(styles, /\.transaction-delete\s*\{[^}]*background-color:\s*#b42318[^}]*margin-inline-start:\s*auto/s);
  assert.match(styles, /\.transaction-delete:hover\s*\{/);
  assert.match(styles, /\.transaction-delete:focus-visible\s*\{[^}]*outline:/s);
  assert.match(styles, /--color-accent:/);
});
