const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const KEY = 'mizan.transactions.v1';
const CAT_KEY = 'mizan.categories.v1';
const LIMIT_KEY = 'mizan.limits.v1';
const KEYS = [KEY, CAT_KEY, LIMIT_KEY];
const ARABIC = /[\u0600-\u06FF]/;
const categories = [{ id: 'cat-1', name: 'طعام' }];

function limit(month) {
  return { categoryId: 'cat-1', month, amountMinor: 5000 };
}

function normalize(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadApp() {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', () => {});
  const dom = new JSDOM(html, {
    url: 'https://mizan.local/',
    runScripts: 'outside-only',
    virtualConsole,
  });
  const { window } = dom;
  const storage = window.localStorage;
  storage.setItem(KEY, '[]');
  storage.setItem(CAT_KEY, JSON.stringify(categories));
  storage.setItem(LIMIT_KEY, '[]');
  window.eval(`${appSource}\nwindow.__mizan = { validateLimit, saveLimits, loadLimits, previousMonthKey };`);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  const writes = { count: 0 };
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        writes.count += 1;
        storage.setItem(key, value);
      },
      removeItem: (key) => storage.removeItem(key),
    }),
  });
  return { window, storage, writes };
}

function selectFile(window, text) {
  const input = window.document.getElementById('import-backup');
  const file = new window.File([text], 'backup.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function stored(storage) {
  return KEYS.map((key) => storage.getItem(key));
}

async function waitUntil(check, message) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`timed out waiting for ${message}`);
}

test('step 38.1: one strict month-key validator rejects impossible months in storage, import and the form', async () => {
  const { window, storage, writes } = loadApp();
  const api = window.__mizan;
  const invalidMonths = ['2026-00', '2026-13', '2026-1', '202-01', null, 12];
  invalidMonths.forEach((month) => {
    assert.equal(api.validateLimit(limit(month)), false, `${month} must be rejected`);
    assert.equal(api.previousMonthKey(month), null, `${month} must not yield a previous month`);
  });
  ['2026-01', '2026-12'].forEach((month) => {
    assert.equal(api.validateLimit(limit(month)), true, `${month} must be accepted`);
  });
  assert.equal(api.previousMonthKey('2026-01'), '2025-12');
  assert.equal(api.previousMonthKey('2026-12'), '2026-11');

  const rawLimits = storage.getItem(LIMIT_KEY);
  assert.throws(
    () => api.saveLimits([limit('2026-13')]),
    (error) => error && error.name === 'TypeError',
    'saveLimits rejects an impossible month',
  );
  assert.equal(storage.getItem(LIMIT_KEY), rawLimits, 'a rejected save leaves storage unchanged');
  assert.equal(writes.count, 0);

  const form = window.document.getElementById('limit-form');
  form.querySelector('[name="categoryId"]').value = 'cat-1';
  form.querySelector('[name="month"]').value = '2026-12';
  form.querySelector('[name="amount"]').value = '50';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.deepEqual(normalize(api.loadLimits()), [limit('2026-12')], 'the form still stores a valid month');

  const beforeImport = stored(storage);
  let confirms = 0;
  window.confirm = () => {
    confirms += 1;
    return true;
  };
  const badBackup = { version: 1, transactions: [], categories, limits: [limit('2026-13')] };
  selectFile(window, JSON.stringify(badBackup));
  const errorNode = window.document.getElementById('import-backup-error');
  await waitUntil(() => errorNode.textContent !== '', 'the import to reject the impossible month');
  assert.match(errorNode.textContent, ARABIC);
  assert.equal(confirms, 0, 'validation rejects the file before confirmation');
  assert.deepEqual(stored(storage), beforeImport, 'a rejected import leaves all three keys unchanged');

  const goodBackup = { version: 1, transactions: [], categories, limits: [limit('2026-11')] };
  selectFile(window, JSON.stringify(goodBackup));
  await waitUntil(
    () => storage.getItem(LIMIT_KEY) === JSON.stringify(goodBackup.limits),
    'the valid import to be applied',
  );
  assert.equal(confirms, 1);
  assert.equal(errorNode.textContent, '');
  assert.deepEqual(stored(storage), [
    JSON.stringify([]),
    JSON.stringify(goodBackup.categories),
    JSON.stringify(goodBackup.limits),
  ]);

  const validator = appSource.match(/function isValidMonthKey\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(validator, 'isValidMonthKey is defined');
  assert.match(validator[0], /\^\\d\{4\}-\(0\[1-9\]\|1\[0-2\]\)\$/);
  for (const name of ['validateLimit', 'handleLimitSubmit', 'previousMonthKey']) {
    const body = appSource.match(new RegExp(`function ${name}\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}`));
    assert.ok(body, `${name} is defined`);
    assert.match(body[0], /isValidMonthKey\(/, `${name} uses the shared validator`);
  }
  assert.equal((appSource.match(/0\[1-9\]\|1\[0-2\]/g) || []).length, 1, 'one source of truth for month keys');
});
