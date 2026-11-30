const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ARABIC = /[\u0600-\u06FF]/;

function loadMarkup() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/' });
  return dom.window.document;
}

test('step 18.1: the transactions section holds a labelled RTL filter row before the list', () => {
  const document = loadMarkup();
  const section = document.getElementById('transactions');
  const row = section.querySelector('.filter-row');
  const list = document.getElementById('transaction-list');

  assert.equal(document.documentElement.lang, 'ar');
  assert.equal(document.documentElement.dir, 'rtl');
  assert.ok(row, 'section#transactions must contain a .filter-row');
  assert.equal(row.parentElement, section);
  const children = Array.from(section.children);
  assert.ok(children.indexOf(row) < children.indexOf(list), 'the filter row must come before the list');
});

test('step 18.1: the type select has an Arabic label and the stored type codes as values', () => {
  const document = loadMarkup();
  const select = document.getElementById('filter-type');
  const label = document.querySelector('label[for="filter-type"]');

  assert.ok(select);
  assert.equal(select.tagName, 'SELECT');
  assert.ok(label);
  assert.match(label.textContent, ARABIC);
  assert.equal(label.control, select);
  assert.deepEqual(Array.from(select.options, (option) => option.value), ['', 'expense', 'income']);
  assert.match(select.options[0].textContent, ARABIC);
  assert.match(select.options[1].textContent, ARABIC);
  assert.match(select.options[2].textContent, ARABIC);
  assert.equal(select.value, '');
});

test('step 18.1: the month input is Arabic-labelled, type=month and empty by default', () => {
  const document = loadMarkup();
  const input = document.getElementById('filter-month');
  const label = document.querySelector('label[for="filter-month"]');

  assert.ok(input);
  assert.equal(input.tagName, 'INPUT');
  assert.equal(input.type, 'month');
  assert.equal(input.value, '');
  assert.equal(input.getAttribute('value'), null);
  assert.ok(label);
  assert.match(label.textContent, ARABIC);
  assert.equal(label.control, input);
  assert.equal(document.querySelectorAll('#filter-type option[value^="2026"]').length, 0);
});

test('step 18.1: filters are separate from the add form controls', () => {
  const document = loadMarkup();
  const form = document.getElementById('transaction-form');

  assert.equal(document.querySelectorAll('#filter-type').length, 1);
  assert.equal(document.querySelectorAll('#filter-month').length, 1);
  assert.equal(form.querySelector('#filter-type'), null);
  assert.equal(form.querySelector('#filter-month'), null);
  assert.equal(document.getElementById('transactions').querySelectorAll('select').length, 2);
  assert.ok(document.getElementById('filter-category'));
  assert.equal(form.querySelector('#filter-category'), null);
});
