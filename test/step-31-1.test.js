const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const ARABIC = /[\u0600-\u06FF]/;

test('step 31.1: the RTL page owns an Arabic backup section with an export button and live status', () => {
  const dom = new JSDOM(html, { url: 'https://mizan.local/' });
  const { document } = dom.window;

  assert.equal(document.documentElement.getAttribute('lang'), 'ar');
  assert.equal(document.documentElement.getAttribute('dir'), 'rtl');

  const main = document.querySelector('main');
  const section = document.getElementById('backup');
  assert.ok(section, 'the backup section exists');
  assert.equal(section.parentElement, main);
  assert.equal(section.tagName, 'SECTION');
  assert.equal(section.getAttribute('aria-labelledby'), 'backup-title');

  const heading = document.getElementById('backup-title');
  assert.ok(heading);
  assert.equal(heading.parentElement, section);
  assert.equal(heading.tagName, 'H2');
  assert.match(heading.textContent, ARABIC);

  const button = document.getElementById('export-backup');
  assert.ok(button, 'the export button exists');
  assert.equal(button.parentElement.parentElement, section);
  assert.equal(button.tagName, 'BUTTON');
  assert.equal(button.getAttribute('type'), 'button');
  assert.match(button.textContent, ARABIC);

  const status = document.getElementById('backup-status');
  assert.ok(status, 'the status element exists');
  assert.equal(status.parentElement, section);
  assert.equal(status.tagName, 'P');
  assert.equal(status.getAttribute('role'), 'status');
  assert.equal(status.getAttribute('aria-live'), 'polite');
  assert.equal(status.hidden, true);
  assert.equal(status.textContent, '');

  assert.doesNotMatch(section.textContent, /[A-Za-z]/, 'no visible English text in the section');

  const block = css.match(/#backup\s*\{[\s\S]*?\n\}/);
  assert.ok(block, 'the backup section is styled');
  assert.doesNotMatch(block[0], /#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  assert.match(css, /#backup \.backup-status \{[\s\S]*?margin-block: var\(--space-md\);/);
  assert.match(css, /#backup \.backup-status\[hidden\] \{\s*display: none;/);
});
