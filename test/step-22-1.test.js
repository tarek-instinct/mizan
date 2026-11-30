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

const transactions = [
  { id: 'txn-one', type: 'expense', amountMinor: 2500, date: '2026-12-01', categoryId: null, note: 'خبز' },
];

function plainCategories(list) {
  return Array.from(list, (category) => ({ id: category.id, name: category.name }));
}

function loadApp(options = {}) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify(transactions);
  dom.window.localStorage.setItem(KEY, transactionValue);
  if (options.categories !== undefined) {
    dom.window.localStorage.setItem(CAT_KEY, options.categories);
  }
  dom.window.eval(`${appSource}\nwindow.__mizan = { loadCategories, saveCategories, validateCategory, KEY_CATEGORIES };`);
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
  return { window: dom.window, api: dom.window.__mizan, transactionValue, writes };
}

test('step 22.1: an Arabic RTL category section holds a labelled form, list and inline error spans', () => {
  const { window } = loadApp();
  const document = window.document;
  const section = document.getElementById('categories');
  const form = document.getElementById('category-form');
  const input = document.getElementById('category-name');
  const list = document.getElementById('category-list');
  const label = document.querySelector('label[for="category-name"]');
  const nameError = form.querySelector('[data-error-for="name"]');
  const categoryError = form.querySelector('[data-error-for="category"]');

  assert.equal(document.documentElement.lang, 'ar');
  assert.equal(document.documentElement.dir, 'rtl');
  assert.ok(section);
  assert.match(section.querySelector('h2').textContent, ARABIC);
  assert.equal(form.parentElement, section);
  assert.equal(list.parentElement, section);
  assert.equal(list.tagName, 'UL');
  assert.equal(input.name, 'name');
  assert.ok(label);
  assert.equal(label.control, input);
  assert.match(label.textContent, ARABIC);
  assert.equal(form.querySelector('button[type="submit"]').textContent, 'إضافة التصنيف');
  assert.ok(nameError && categoryError);
  assert.equal(nameError.getAttribute('role'), 'alert');
  assert.equal(categoryError.getAttribute('role'), 'alert');
  assert.equal(nameError.parentElement, input.parentElement);
  assert.equal(nameError.parentElement, form.querySelector('.form-row'));
  assert.equal(document.querySelectorAll('#categories .field-error').length, 2);
});

test('step 22.1: categories use their own key and the stylesheet lays them out in RTL', () => {
  const { api } = loadApp();
  assert.equal(api.KEY_CATEGORIES, CAT_KEY);
  assert.match(styles, /\.category-list\s*\{[^}]*list-style:\s*none/s);
  assert.match(styles, /\.category-item\s*\{[^}]*display:\s*flex[^}]*text-align:\s*right/s);
  assert.match(styles, /\.category-list li\s*\{[^}]*padding-block:\s*var\(--space-sm\)/s);
});

test('step 22.1: loadCategories returns an empty array with no stored data', () => {
  const { api, window, transactionValue } = loadApp();

  assert.deepEqual(plainCategories(api.loadCategories()), []);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(window.localStorage.getItem(CAT_KEY), null);
});

test('step 22.1: loadCategories filters corrupt, non-array and invalid stored records', () => {
  const valid = { id: 'cat-food', name: 'طعام' };
  const invalid = [
    { id: 'cat-space', name: '   ' },
    { id: '123', name: 'شراب' },
    null,
  ];

  assert.deepEqual(plainCategories(loadApp({ categories: JSON.stringify([valid, ...invalid]) }).api.loadCategories()), [valid]);
  assert.deepEqual(plainCategories(loadApp({ categories: JSON.stringify({ name: 'طعام' }) }).api.loadCategories()), []);
  assert.deepEqual(plainCategories(loadApp({ categories: '{not json' }).api.loadCategories()), []);
});

test('step 22.1: saveCategories rejects a non-array and leaves both keys byte-identical', () => {
  const storedCategories = JSON.stringify([{ id: 'cat-old', name: 'قهوة' }]);
  const { api, window, transactionValue, writes } = loadApp({ categories: storedCategories });

  assert.throws(() => api.saveCategories('oops'), (error) => error && error.name === 'TypeError');
  assert.throws(() => api.saveCategories(null), (error) => error && error.name === 'TypeError');
  assert.equal(window.localStorage.getItem(CAT_KEY), storedCategories);
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 0);
});

test('step 22.1: saveCategories rejects invalid records without writing and writes a valid list only', () => {
  const { api, window, transactionValue, writes } = loadApp();
  const valid = { id: 'cat-food', name: 'طعام' };

  assert.throws(() => api.saveCategories([valid, { id: 'cat-bad', name: '  ' }]), (error) => error && error.name === 'TypeError');
  assert.equal(window.localStorage.getItem(CAT_KEY), null);
  assert.equal(writes.count, 0);

  api.saveCategories([valid]);
  assert.equal(window.localStorage.getItem(CAT_KEY), JSON.stringify([valid]));
  assert.equal(window.localStorage.getItem(KEY), transactionValue);
  assert.equal(writes.count, 1);
});

test('step 22.1: blocked storage never breaks bootstrap or category loading', () => {
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const errors = [];
  dom.window.addEventListener('error', (event) => errors.push(event.error || event.message));
  dom.window.eval(`${appSource}\nwindow.__mizan = { loadCategories };`);

  assert.doesNotThrow(() => {
    dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(plainCategories(dom.window.__mizan.loadCategories()), []);
  assert.ok(dom.window.document.querySelector('#transaction-list li.empty-state'));
  assert.ok(dom.window.document.getElementById('category-list'));
});
