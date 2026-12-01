const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function loadApp() {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  dom.window.eval(`${appSource}\nwindow.__mizan = { previousMonthKey };`);
  const storage = dom.window.localStorage;
  const writes = { count: 0 };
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
  return { api: dom.window.__mizan, writes };
}

test('step 29.1: January wraps to December of the previous year', () => {
  const { api } = loadApp();

  assert.equal(api.previousMonthKey('2026-01'), '2025-12');
  assert.equal(api.previousMonthKey('2026-12'), '2026-11');
  assert.equal(api.previousMonthKey('2026-03'), '2026-02');
  assert.equal(api.previousMonthKey('2026-10'), '2026-09');
});

test('step 29.1: invalid months return null instead of throwing', () => {
  const { api } = loadApp();
  const invalid = ['', '2026-13', '2026-00', '2026-1', '26-01', '2026-01-01', 'abcd-ef'];

  invalid.forEach((value) => {
    assert.equal(api.previousMonthKey(value), null, `invalid value: ${value}`);
  });
  assert.equal(api.previousMonthKey(null), null);
  assert.equal(api.previousMonthKey(undefined), null);
  assert.equal(api.previousMonthKey(202601), null);
});

test('step 29.1: the helper is pure integer arithmetic with no Date or storage use', () => {
  const { api, writes } = loadApp();
  const body = appSource.match(/function previousMonthKey\([^)]*\)\s*\{[\s\S]*?\n\}/);

  assert.ok(body);
  assert.doesNotMatch(body[0], /\bDate\b|toLocale|parseInt\([^,]+,\s*10\)/);
  assert.equal(api.previousMonthKey('2026-01'), api.previousMonthKey('2026-01'));
  assert.equal(writes.count, 0);
});
