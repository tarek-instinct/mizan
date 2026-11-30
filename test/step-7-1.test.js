const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const document = new JSDOM(html).window.document;

assert.equal(document.documentElement.lang, 'ar');
assert.equal(document.documentElement.dir, 'rtl');
assert.equal(document.title, 'ميزان');

const header = document.querySelector('header');
const main = document.querySelector('main');
assert.ok(header, 'header landmark is required');
assert.ok(main, 'main landmark is required');

const form = document.querySelector('main section form');
assert.ok(form, 'a form container inside a main section is required');
assert.equal(form.id, 'transaction-form');

const list = document.querySelector('main section ul#transaction-list');
assert.ok(list, 'a transaction list container inside a main section is required');

const script = document.querySelector('script[src="app.js"]');
assert.ok(script, 'app.js must be loaded');
assert.equal(script.defer, true);

console.log('test-page-structure: OK');
