const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

const dom = new JSDOM(html, { runScripts: 'outside-only' });
const { window } = dom;
const errors = [];
window.addEventListener('error', (event) => errors.push(event.error || event.message));

let thrown = null;
try {
  window.eval(appSource);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
} catch (error) {
  thrown = error;
}

assert.equal(thrown, null, `app.js threw: ${thrown && thrown.stack}`);
assert.deepEqual(errors, [], 'bootstrapping app.js must not raise errors');

const list = window.document.getElementById('transaction-list');
assert.ok(list, 'transaction list container is required');
assert.equal(list.children.length, 1);
assert.equal(list.children[0].className, 'empty-state');
assert.match(list.textContent, /لا توجد معاملات بعد/);

console.log('test-app-entry: OK');
