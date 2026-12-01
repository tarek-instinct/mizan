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

const transaction = {
  id: 'txn-1', type: 'expense', amountMinor: 1250, date: '2026-12-01', categoryId: 'cat-1', note: 'خبز',
};
const categories = [{ id: 'cat-1', name: 'طعام' }];
const limits = [{ categoryId: 'cat-1', month: '2026-12', amountMinor: 50000 }];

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
  storage.setItem(KEY, JSON.stringify([transaction]));
  storage.setItem(CAT_KEY, JSON.stringify(categories));
  storage.setItem(LIMIT_KEY, JSON.stringify(limits));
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

test('step 33.3: bad or unreadable files show an Arabic error without touching any stored key', async () => {
  const { window, storage, writes } = loadApp();
  const document = window.document;
  const errorNode = document.getElementById('import-backup-error');
  const raw = KEYS.map((key) => storage.getItem(key));
  const unchanged = () => KEYS.map((key) => storage.getItem(key));
  let confirms = 0;
  window.confirm = () => {
    confirms += 1;
    return true;
  };

  selectFile(window, '{ this is not JSON');
  await waitUntil(() => errorNode.textContent !== '', 'a parse error');
  assert.match(errorNode.textContent, ARABIC);
  assert.equal(errorNode.children.length, 0, 'the error is plain textContent');
  assert.deepEqual(unchanged(), raw);
  assert.equal(writes.count, 0);

  selectFile(window, JSON.stringify({
    version: 2, transactions: [transaction], categories, limits,
  }));
  await waitUntil(() => errorNode.textContent !== '', 'a validation error');
  assert.match(errorNode.textContent, ARABIC);
  assert.deepEqual(unchanged(), raw);
  assert.equal(writes.count, 0);

  const validBackup = {
    version: 1, transactions: [transaction], categories, limits,
  };
  selectFile(window, JSON.stringify(validBackup));
  await waitUntil(() => confirms === 1 && writes.count === 3, 'the valid backup to reach the apply path');
  assert.equal(errorNode.textContent, '');
  assert.equal(confirms, 1);
  assert.equal(writes.count, 3);
  assert.deepEqual(unchanged(), [
    JSON.stringify(validBackup.transactions),
    JSON.stringify(validBackup.categories),
    JSON.stringify(validBackup.limits),
  ]);
  raw.forEach((value, index) => storage.setItem(KEYS[index], value));
  writes.count = 0;

  selectFile(window, '{ broken again');
  await waitUntil(() => errorNode.textContent !== '', 'the error to return');
  assert.match(errorNode.textContent, ARABIC);
  assert.deepEqual(unchanged(), raw);
  assert.equal(writes.count, 0);

  const input = document.getElementById('import-backup');
  Object.defineProperty(input, 'files', { configurable: true, value: [] });
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  await waitUntil(() => errorNode.textContent === '', 'the error to clear on an empty selection');
  assert.deepEqual(unchanged(), raw);
  assert.equal(writes.count, 0);

  const body = appSource.match(/async function handleImportChange\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(body, 'handleImportChange is defined in app.js');
  const reader = appSource.match(/function readBackupFile\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(reader, 'readBackupFile is defined in app.js');
  assert.match(reader[0], /file\.text\(\)/);
  assert.match(body[0], /readBackupFile\(file\)/);
  assert.match(body[0], /JSON\.parse/);
  assert.match(body[0], /validateBackup/);
  assert.match(body[0], /setImportError/);
  assert.doesNotMatch(body[0], /\.setItem|saveTransactions|saveCategories|saveLimits/);
  assert.match(appSource, /addEventListener\('change', handleImportChange\)/);
});
