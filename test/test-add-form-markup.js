const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const ARABIC = /[\u0600-\u06FF]/;

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  dom.window.eval(`${appSource}\nwindow.__mizan = { init, todayISO };`);
  dom.window.__mizan.init();
  return dom.window;
}

function labeledControl(document, selector) {
  const control = document.querySelector(selector);
  assert.ok(control, `${selector} is required`);
  const label = document.querySelector(`label[for="${control.id}"]`);
  assert.ok(label, `${selector} needs an associated label`);
  assert.match(label.textContent, ARABIC, `${selector} label must be Arabic`);
  return control;
}

test('step 9.1: the page keeps the Arabic RTL shell and an add form', () => {
  const window = loadApp();
  assert.equal(window.document.documentElement.lang, 'ar');
  assert.equal(window.document.documentElement.dir, 'rtl');
  const form = window.document.getElementById('transaction-form');
  assert.ok(form, 'transaction-form is required');
  assert.ok(form.querySelector('button[type="submit"]'), 'a submit button is required');
  assert.match(form.querySelector('button[type="submit"]').textContent, ARABIC);
});

test('step 9.1: type select offers expense and income with Arabic option labels', () => {
  const select = labeledControl(loadApp().document, 'select[name="type"]');
  assert.equal(select.tagName, 'SELECT');
  assert.deepEqual(Array.from(select.options, (option) => option.value), ['expense', 'income']);
  for (const option of select.options) {
    assert.match(option.textContent, ARABIC);
  }
});

test('step 9.1: amount, date and note inputs exist with Arabic labels', () => {
  const document = loadApp().document;
  const amount = labeledControl(document, 'input[name="amount"]');
  const date = labeledControl(document, 'input[type="date"][name="date"]');
  const note = labeledControl(document, 'input[name="note"]');
  assert.equal(amount.type, 'text');
  assert.equal(note.type, 'text');
  assert.ok(date);
});

test('step 9.1: category select starts with one empty no-category option', () => {
  const select = labeledControl(loadApp().document, 'select[name="categoryId"]');
  assert.equal(select.options.length, 1);
  assert.equal(select.options[0].value, '');
  assert.match(select.options[0].textContent, ARABIC);
});

test('step 9.1: date input defaults to today ISO date', () => {
  const window = loadApp();
  const date = window.document.querySelector('input[type="date"][name="date"]');
  const now = new Date();
  const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  assert.match(date.value, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(date.value, expected);
  assert.equal(date.value, window.__mizan.todayISO());
  assert.equal(date.defaultValue, expected);
});
