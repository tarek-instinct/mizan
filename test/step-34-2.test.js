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
const ARABIC = /[\u0600-\u06FF]/;

const valid = JSON.stringify({
  version: 1,
  transactions: [{ id: 'txn-1', type: 'expense', amountMinor: 1250, date: '2026-12-01', categoryId: null, note: 'خبز' }],
  categories: [{ id: 'cat-1', name: 'طعام' }],
  limits: [{ categoryId: 'cat-1', month: '2026-12', amountMinor: 50000 }],
});
const corrupt = '{ not JSON';

function loadApp() {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', () => {});
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only', virtualConsole });
  const { window } = dom;
  const storage = window.localStorage;
  storage.setItem(KEY, JSON.stringify([]));
  storage.setItem(CAT_KEY, JSON.stringify([]));
  storage.setItem(LIMIT_KEY, JSON.stringify([]));
  window.eval(appSource);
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

async function waitUntil(check, message) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`timed out waiting for ${message}`);
}

test('step 34.2: the import input value is cleared on every path so the same file can be retried', async () => {
  const { window, storage, writes } = loadApp();
  const input = window.document.getElementById('import-backup');
  const errorNode = window.document.getElementById('import-backup-error');
  const raw = [KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key));

  selectFile(window, corrupt);
  await waitUntil(() => errorNode.textContent !== '', 'the first error');
  assert.match(errorNode.textContent, ARABIC);
  assert.equal(input.value, '', 'the input is cleared after a rejected file');
  assert.equal(writes.count, 0);

  selectFile(window, valid);
  await waitUntil(() => errorNode.textContent === '', 'the error to clear');
  assert.equal(input.value, '', 'the input is cleared after an accepted file');
  assert.equal(writes.count, 0);

  selectFile(window, corrupt);
  await waitUntil(() => errorNode.textContent !== '', 'the same file to be retried');
  assert.match(errorNode.textContent, ARABIC);
  assert.equal(input.value, '', 'the input is cleared again after the retry');
  assert.deepEqual([KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key)), raw);
  assert.equal(writes.count, 0);

  selectFile(window, '');
  await waitUntil(() => errorNode.textContent === '', 'the error to clear on an empty file');
  assert.equal(input.value, '');
  assert.equal(writes.count, 0);

  const body = appSource.match(/async function handleImportChange\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(body);
  assert.match(body[0], /finally/);
  assert.match(body[0], /input\.value = ''/);
});
