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
const ARABIC = /[\u0600-\u06FF]/;
const SAVE_ERROR = 'تعذّر حفظ التصنيف. يرجى المحاولة مرة أخرى.';

function loadApp(categories = []) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify([
    { id: 'txn-one', type: 'expense', amountMinor: 3300, date: '2026-12-03', categoryId: null, note: '' },
  ]);
  dom.window.localStorage.setItem(KEY, transactionValue);
  dom.window.localStorage.setItem(CAT_KEY, JSON.stringify(categories));
  dom.window.eval(`${appSource}\nwindow.__mizan = { renderCategories, handleCategorySubmit, loadCategories };`);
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
  return { window: dom.window, api: dom.window.__mizan, writes, transactionValue };
}

function listNames(window) {
  return Array.from(
    window.document.querySelectorAll('#category-list .category-name'),
    (node) => node.textContent,
  );
}

function errorText(window, field) {
  return window.document.querySelector(`#category-form [data-error-for="${field}"]`).textContent;
}

function submitCategory(window, value) {
  const form = window.document.getElementById('category-form');
  form.querySelector('[name="name"]').value = value;
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

test('step 22.3: saved categories render in the Arabic RTL list on bootstrap', () => {
  const { window } = loadApp([
    { id: 'cat-coffee', name: 'قهوة' },
    { id: 'cat-food', name: 'طعام' },
  ]);
  const list = window.document.getElementById('category-list');
  const items = Array.from(list.querySelectorAll('li.category-item'));

  assert.equal(items.length, 2);
  assert.deepEqual(items.map((item) => item.dataset.id), ['cat-coffee', 'cat-food']);
  assert.deepEqual(listNames(window), ['قهوة', 'طعام']);
  assert.equal(list.querySelectorAll('li.category-empty').length, 0);
  items.forEach((item) => {
    assert.match(item.querySelector('.category-name').textContent, ARABIC);
  });
});

test('step 22.3: an empty category list shows an Arabic status message', () => {
  const { window } = loadApp([]);
  const empty = window.document.querySelector('#category-list li.category-empty');

  assert.ok(empty);
  assert.equal(empty.getAttribute('role'), 'status');
  assert.match(empty.textContent, ARABIC);
  assert.equal(listNames(window).length, 0);
});

test('step 22.3: renderCategories writes names with textContent and never parses HTML', () => {
  const { window, api } = loadApp([]);
  const list = window.document.getElementById('category-list');

  api.renderCategories(list, [{ id: 'cat-x', name: '<b>طعام</b><img src=x>' }]);

  assert.equal(list.querySelectorAll('b').length, 0);
  assert.equal(list.querySelectorAll('img').length, 0);
  assert.equal(list.querySelector('.category-name').textContent, '<b>طعام</b><img src=x>');
  assert.equal(list.querySelectorAll('li.category-item').length, 1);
});

test('step 22.3: submitting a valid Arabic name appends the row and clears the field', () => {
  const { window, writes, transactionValue } = loadApp([{ id: 'cat-coffee', name: 'قهوة' }]);
  const storedBefore = window.localStorage.getItem(CAT_KEY);

  submitCategory(window, '  طعام  ');

  const stored = JSON.parse(window.localStorage.getItem(CAT_KEY));
  assert.equal(stored.length, 2);
  assert.equal(stored[0].id, 'cat-coffee');
  assert.equal(stored[1].name, 'طعام');
  assert.notEqual(storedBefore, window.localStorage.getItem(CAT_KEY));
  assert.deepEqual(listNames(window), ['قهوة', 'طعام']);
  assert.equal(window.document.querySelector('#category-form [name="name"]').value, '');
  assert.equal(errorText(window, 'name'), '');
  assert.equal(errorText(window, 'category'), '');
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 1);
});

test('step 22.3: an invalid submit shows the inline name error and leaves the list unchanged', () => {
  const { window, writes } = loadApp([{ id: 'cat-coffee', name: 'قهوة' }]);
  const storedBefore = window.localStorage.getItem(CAT_KEY);

  submitCategory(window, 'Food');

  assert.match(errorText(window, 'name'), ARABIC);
  assert.equal(window.localStorage.getItem(CAT_KEY), storedBefore);
  assert.deepEqual(listNames(window), ['قهوة']);
  assert.equal(writes.count, 0);
});

test('step 22.3: a throwing setItem shows an Arabic error and leaves stored categories and list intact', () => {
  const { window, transactionValue } = loadApp([{ id: 'cat-coffee', name: 'قهوة' }]);
  const storedBefore = window.localStorage.getItem(CAT_KEY);
  const storage = window.localStorage;
  let attempts = 0;
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem() {
        attempts += 1;
        throw new TypeError('quota');
      },
    }),
  });

  submitCategory(window, 'طعام');

  assert.equal(attempts, 1);
  assert.equal(errorText(window, 'category'), SAVE_ERROR);
  assert.match(errorText(window, 'category'), ARABIC);
  assert.equal(window.localStorage.getItem(CAT_KEY), storedBefore);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.deepEqual(listNames(window), ['قهوة']);
  assert.equal(window.document.getElementById('category-list').textContent.includes('طعام'), false);
});

test('step 22.3: the category stylesheet uses RTL logical properties and a visible focus ring', () => {
  assert.match(styles, /\.category-item\s*\{[^}]*border-inline-start:\s*3px solid var\(--color-accent\)/s);
  assert.match(styles, /\.category-item\s*\{[^}]*padding-inline-start:\s*var\(--space-sm\)/s);
  assert.match(styles, /#category-form input:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-accent\)/s);
  assert.match(styles, /\.category-empty\s*\{[^}]*text-align:\s*center/s);
});
