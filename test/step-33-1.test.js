const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const ARABIC = /[\u0600-\u06FF]/;

test('step 33.1: the RTL backup section has an Arabic labeled file input and a linked alert', () => {
  const dom = new JSDOM(html, { url: 'https://mizan.local/' });
  const { document } = dom.window;

  assert.equal(document.documentElement.getAttribute('lang'), 'ar');
  assert.equal(document.documentElement.getAttribute('dir'), 'rtl');

  const section = document.getElementById('backup');
  assert.ok(section, 'the backup section exists');
  assert.equal(section.parentElement, document.querySelector('main'));

  const input = document.getElementById('import-backup');
  assert.ok(input, 'the import file input exists');
  assert.equal(input.closest('#backup'), section);
  assert.equal(input.tagName, 'INPUT');
  assert.equal(input.getAttribute('type'), 'file');
  const accept = input.getAttribute('accept') || '';
  assert.match(accept, /application\/json/);
  assert.match(accept, /\.json/);

  const label = document.querySelector('#backup label[for="import-backup"]');
  assert.ok(label, 'the file input has its own Arabic label');
  assert.match(label.textContent, ARABIC);
  assert.match(label.textContent, /استيراد/);

  const error = document.getElementById('import-backup-error');
  assert.ok(error, 'the import error element exists');
  assert.equal(error.closest('#backup'), section);
  assert.equal(error.tagName, 'SPAN');
  assert.equal(error.getAttribute('class'), 'field-error');
  assert.equal(error.getAttribute('data-error-for'), 'import');
  assert.equal(error.getAttribute('role'), 'alert');
  assert.equal(error.textContent, '');
  assert.equal(input.getAttribute('aria-describedby'), error.id);

  assert.doesNotMatch(section.textContent, /[A-Za-z]/, 'no visible English text in the section');

  const rule = css.match(/#backup input\[type="file"\]\s*\{[\s\S]*?\n\}/);
  assert.ok(rule, 'the file input is styled inside the RTL backup section');
  assert.match(rule[0], /direction:\s*ltr/);
  assert.match(rule[0], /unicode-bidi:\s*isolate/);
  assert.doesNotMatch(rule[0], /#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  assert.match(css, /\.field-error:empty \{\s*display: none;/);
});
