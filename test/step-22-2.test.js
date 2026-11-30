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
const NAME_ERROR = 'يرجى إدخال اسم تصنيف باللغة العربية.';
const DUPLICATE_ERROR = 'هذا التصنيف موجود بالفعل.';

function loadApp(categories) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  const transactionValue = JSON.stringify([
    { id: 'txn-one', type: 'expense', amountMinor: 1200, date: '2026-12-02', categoryId: null, note: '' },
  ]);
  dom.window.localStorage.setItem(KEY, transactionValue);
  if (categories !== undefined) {
    dom.window.localStorage.setItem(CAT_KEY, JSON.stringify(categories));
  }
  dom.window.eval(`${appSource}\nwindow.__mizan = { addCategory, loadCategories, saveCategories, validateCategory };`);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  dom.window.alert = () => {
    throw new Error('category errors must be inline, not alerts');
  };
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

function errorText(window, field) {
  return window.document.querySelector(`#category-form [data-error-for="${field}"]`).textContent;
}

function addName(context, value) {
  const form = context.window.document.getElementById('category-form');
  form.querySelector('[name="name"]').value = value;
  return context.api.addCategory(form);
}

function storedCategories(window) {
  const raw = window.localStorage.getItem(CAT_KEY);
  return raw === null ? [] : JSON.parse(raw);
}

test('step 22.2: validateCategory requires a generated non-numeric id and an Arabic-only trimmed name', () => {
  const { api } = loadApp();

  assert.equal(api.validateCategory({ id: 'cat-1', name: 'طعام' }), true);
  assert.equal(api.validateCategory({ id: 'cat-2', name: '  مصروفات المنزل  ' }), true);
  assert.equal(api.validateCategory({ id: 'cat-3', name: 'الضَّروريّات' }), true);
  assert.equal(api.validateCategory({ id: 'cat-4', name: '   ' }), false);
  assert.equal(api.validateCategory({ id: 'cat-5', name: '' }), false);
  assert.equal(api.validateCategory({ id: 'cat-6', name: 'Food' }), false);
  assert.equal(api.validateCategory({ id: 'cat-7', name: 'طعام 24' }), false);
  assert.equal(api.validateCategory({ id: 'cat-8', name: 'طعام!' }), false);
  assert.equal(api.validateCategory({ id: '123', name: 'طعام' }), false);
  assert.equal(api.validateCategory({ name: 'طعام' }), false);
  assert.equal(api.validateCategory(null), false);
});

test('step 22.2: a valid trimmed Arabic name is stored once with a generated id', () => {
  const context = loadApp();
  const { window } = context;

  const category = addName(context, '  طعام  ');

  assert.ok(category);
  assert.match(category.id, /^cat-[a-z0-9]+-[a-z0-9]+$/);
  assert.notEqual(category.id, String(Number(category.id)));
  assert.equal(category.name, 'طعام');
  assert.deepEqual(storedCategories(window), [{ id: category.id, name: 'طعام' }]);
  assert.equal(context.writes.count, 1);
  assert.equal(window.localStorage.getItem(KEY), context.transactionValue);
  assert.equal(errorText(window, 'name'), '');
  assert.equal(errorText(window, 'category'), '');
});

test('step 22.2: blank names are rejected inline and nothing is written', () => {
  const context = loadApp([]);
  const storedBefore = context.window.localStorage.getItem(CAT_KEY);

  ['', '   ', '\t\n'].forEach((value) => {
    assert.equal(addName(context, value), null);
    assert.equal(errorText(context.window, 'name'), NAME_ERROR);
    assert.match(errorText(context.window, 'name'), ARABIC);
    assert.equal(context.window.localStorage.getItem(CAT_KEY), storedBefore);
  });
  assert.equal(context.writes.count, 0);
});

test('step 22.2: non-Arabic names are rejected inline without an alert or a write', () => {
  const context = loadApp([{ id: 'cat-old', name: 'قهوة' }]);
  const storedBefore = context.window.localStorage.getItem(CAT_KEY);

  ['Food', 'groceries', 'طعام 24', 'طعام!', '123', 'طعام food'].forEach((value) => {
    assert.equal(addName(context, `  ${value}  `), null);
    assert.equal(errorText(context.window, 'name'), NAME_ERROR);
    assert.equal(context.window.localStorage.getItem(CAT_KEY), storedBefore);
  });
  assert.equal(context.writes.count, 0);
});

test('step 22.2: the inline error sits next to the name field, not in a dialog', () => {
  const context = loadApp();

  assert.equal(addName(context, 'Food'), null);
  const input = context.window.document.querySelector('#category-form [name="name"]');
  const error = context.window.document.querySelector('#category-form [data-error-for="name"]');
  assert.equal(error.parentElement, input.parentElement);
  assert.equal(error.getAttribute('role'), 'alert');
  assert.equal(error.getAttribute('id'), 'category-name-error');
  assert.match(input.getAttribute('aria-describedby'), /category-name-error/);
});

test('step 22.2: exact and whitespace-padded duplicates are refused, a new name is appended', () => {
  const context = loadApp([{ id: 'cat-food', name: 'طعام' }]);
  const storedBefore = context.window.localStorage.getItem(CAT_KEY);

  ['طعام', '   طعام   '].forEach((value) => {
    assert.equal(addName(context, value), null);
    assert.equal(errorText(context.window, 'name'), DUPLICATE_ERROR);
    assert.match(errorText(context.window, 'name'), ARABIC);
    assert.equal(context.window.localStorage.getItem(CAT_KEY), storedBefore);
  });
  assert.equal(context.writes.count, 0);

  const added = addName(context, 'شراب');
  assert.ok(added);
  const stored = storedCategories(context.window);
  assert.equal(stored.length, 2);
  assert.equal(stored[0].name, 'طعام');
  assert.equal(stored[1].name, 'شراب');
  assert.equal(errorText(context.window, 'name'), '');
  assert.equal(context.writes.count, 1);
});

test('step 22.2: saveCategories also refuses an Arabic-invalid record at the storage boundary', () => {
  const context = loadApp([]);

  assert.throws(() => context.api.saveCategories([{ id: 'cat-bad', name: 'Food' }]), (error) => error && error.name === 'TypeError');
  assert.equal(context.window.localStorage.getItem(CAT_KEY), JSON.stringify([]));
  assert.equal(context.writes.count, 0);
});
