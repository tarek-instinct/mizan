const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const document = new JSDOM(html).window.document;

const link = document.querySelector('link[rel="stylesheet"][href="styles.css"]');
assert.ok(link, 'index.html must link styles.css');

const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
assert.match(css, /:root\s*\{/);
assert.match(css, /--[a-z-]+\s*:/);
assert.match(css, /\[dir="rtl"\]/);
assert.match(css, /\.form-row\s*\{/);
assert.match(css, /\.transaction-list\s*\{/);
assert.match(css, /font-family\s*:/);

console.log('test-layout: OK');
