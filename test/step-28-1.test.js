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
  const storage = dom.window.localStorage;
  const writes = { count: 0 };
  dom.window.eval(`${appSource}\nwindow.__mizan = { sharePercent };`);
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

test('step 28.1: a third and exact halves are floored to integer percentages', () => {
  const { api } = loadApp();

  assert.equal(api.sharePercent(1, 3), 33);
  assert.equal(api.sharePercent(2, 3), 66);
  assert.equal(api.sharePercent(1, 2), 50);
  assert.equal(api.sharePercent(50, 100), 50);
  [api.sharePercent(1, 3), api.sharePercent(2, 3)].forEach((share) => {
    assert.ok(Number.isInteger(share));
    assert.ok(share >= 0 && share <= 100);
  });
});

test('step 28.1: zero total, bad amounts and a zero share never produce NaN or Infinity', () => {
  const { api } = loadApp();

  assert.equal(api.sharePercent(5000, 0), 0);
  assert.equal(api.sharePercent(5000, -100), 0);
  assert.equal(api.sharePercent(5000, 1.5), 0);
  assert.equal(api.sharePercent(5000, Number.NaN), 0);
  assert.equal(api.sharePercent(0, 10000), 0);
  assert.equal(api.sharePercent(1.5, 10000), 0);
});

test('step 28.1: every share of one month stays within 0..100', () => {
  const { api } = loadApp();
  const parts = [1, 2, 3, 100, 1000, 5000];
  const total = parts.reduce((sum, part) => sum + part, 0);
  const shares = parts.map((part) => api.sharePercent(part, total));

  shares.forEach((share) => {
    assert.ok(Number.isInteger(share));
    assert.ok(share >= 0 && share <= 100);
  });
  assert.equal(api.sharePercent(total, total), 100);
  assert.equal(api.sharePercent(total * 2, total), 100);
});

test('step 28.1: flooring leaves three equal thirds at 99 and no residual is added', () => {
  const { api } = loadApp();
  const shares = [1, 1, 1].map(() => api.sharePercent(1, 3));

  assert.deepEqual(shares, [33, 33, 33]);
  assert.equal(shares.reduce((sum, share) => sum + share, 0), 99);
});

test('step 28.1: the helper is pure and uses integer arithmetic only', () => {
  const { api, writes } = loadApp();
  const body = appSource.match(/function sharePercent\([^)]*\)\s*\{[\s\S]*?\n\}/);

  assert.ok(body);
  assert.doesNotMatch(body[0], /toFixed|toLocale|\b\d+\.\d+\b/);
  assert.equal(api.sharePercent(25, 100), api.sharePercent(25, 100));
  assert.equal(writes.count, 0);
});
