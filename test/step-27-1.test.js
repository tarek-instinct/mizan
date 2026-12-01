const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const ARABIC = /[\u0600-\u06FF]/;

function loadPage() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  return dom.window;
}

function reportRules(css) {
  return (css.match(/#monthly-report[^{]*\{[^}]*\}/g) || []).join('\n');
}

test('step 27.1: an Arabic RTL monthly report section follows the transactions section', () => {
  const window = loadPage();
  const document = window.document;
  const section = document.getElementById('monthly-report');

  assert.equal(document.documentElement.lang, 'ar');
  assert.equal(document.documentElement.dir, 'rtl');
  assert.ok(section);
  assert.equal(section.tagName, 'SECTION');
  assert.equal(section.parentElement.tagName, 'MAIN');
  assert.equal(section.previousElementSibling.id, 'transactions');
  assert.equal(section.getAttribute('aria-labelledby'), 'monthly-report-title');

  const heading = document.getElementById('monthly-report-title');
  assert.ok(heading);
  assert.equal(heading.tagName, 'H2');
  assert.equal(heading.parentElement, section);
  assert.match(heading.textContent, ARABIC);
});

test('step 27.1: the section owns a row container and a hidden Arabic empty message', () => {
  const window = loadPage();
  const document = window.document;
  const section = document.getElementById('monthly-report');
  const list = document.getElementById('monthly-report-list');
  const empty = document.getElementById('monthly-report-empty');

  assert.ok(list);
  assert.equal(list.tagName, 'UL');
  assert.equal(list.className, 'report-list');
  assert.equal(list.parentElement, section);
  assert.equal(list.children.length, 0);

  assert.ok(empty);
  assert.equal(empty.tagName, 'P');
  assert.equal(empty.parentElement, section);
  assert.match(empty.textContent, ARABIC);
  assert.equal(empty.getAttribute('role'), 'status');
  assert.equal(empty.hidden, true);
});

test('step 27.1: report styling is RTL and uses only the existing design tokens', () => {
  const rules = reportRules(styles);

  assert.match(rules, /#monthly-report\s*\{[^}]*text-align:\s*right/);
  assert.match(rules, /#monthly-report \.report-amount\s*\{[^}]*direction:\s*ltr/);
  assert.match(rules, /#monthly-report \.report-amount\s*\{[^}]*unicode-bidi:\s*isolate/);
  assert.match(rules, /var\(--color-border\)/);
  assert.match(rules, /var\(--color-muted\)/);
  assert.match(rules, /var\(--space-md\)/);
  assert.doesNotMatch(rules, /#[0-9a-fA-F]{3,8}\b/);
});
