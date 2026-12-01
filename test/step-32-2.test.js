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

const oldTransactions = [{
  id: 'txn-old', type: 'expense', amountMinor: 100, date: '2026-10-01', categoryId: 'cat-old', note: 'قديم',
}];
const oldCategories = [{ id: 'cat-old', name: 'قديم' }];
const oldLimits = [{ categoryId: 'cat-old', month: '2026-10', amountMinor: 10000 }];
const imported = {
  version: 1,
  transactions: [
    { id: 'txn-a', type: 'expense', amountMinor: 1250, date: '2026-12-01', categoryId: 'cat-a', note: 'خبز' },
    { id: 'txn-b', type: 'expense', amountMinor: 2300, date: '2026-12-02', categoryId: 'cat-b', note: 'وقود' },
    { id: 'txn-c', type: 'income', amountMinor: 900000, date: '2026-12-03', categoryId: null, note: 'راتب' },
  ],
  categories: [{ id: 'cat-a', name: 'طعام' }, { id: 'cat-b', name: 'مواصلات' }],
  limits: [{ categoryId: 'cat-a', month: '2026-12', amountMinor: 50000 }],
};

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
  storage.setItem(KEY, JSON.stringify(oldTransactions));
  storage.setItem(CAT_KEY, JSON.stringify(oldCategories));
  storage.setItem(LIMIT_KEY, JSON.stringify(oldLimits));
  window.eval(`${appSource}\nwindow.__mizan = { applyImportedBackup };`);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  const writes = { count: 0 };
  const failOnce = new Map();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        const failures = failOnce.get(key) || 0;
        if (failures > 0) {
          failOnce.set(key, failures - 1);
          throw new window.TypeError('blocked storage');
        }
        writes.count += 1;
        storage.setItem(key, value);
      },
      removeItem: (key) => storage.removeItem(key),
    }),
  });
  return { window, storage, writes, failOnce };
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

test('step 32.2: accepted backup is applied through the save helpers with all-or-nothing rollback and a refreshed view', async () => {
  const { window, storage, writes, failOnce } = loadApp();
  const document = window.document;
  const errorNode = document.getElementById('import-backup-error');
  const status = document.getElementById('backup-status');
  const raw = stored(storage);
  const { applyImportedBackup } = window.__mizan;

  failOnce.set(CAT_KEY, 1);
  assert.equal(applyImportedBackup(imported), false, 'the second write fails');
  assert.deepEqual(stored(storage), raw, 'a failed second write leaves every key as it was');
  assert.match(errorNode.textContent, ARABIC);
  assert.equal(errorNode.children.length, 0);
  assert.equal(status.hidden, true);
  assert.equal(status.textContent, '');

  errorNode.textContent = '';
  failOnce.set(LIMIT_KEY, 1);
  assert.equal(applyImportedBackup(imported), false, 'the third write fails');
  assert.deepEqual(stored(storage), raw, 'a failed third write leaves every key as it was');
  assert.match(errorNode.textContent, ARABIC);
  assert.equal(status.hidden, true);

  errorNode.textContent = '';
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get() {
      throw new window.TypeError('blocked storage');
    },
  });
  assert.equal(applyImportedBackup(imported), false, 'blocked storage fails safely');
  assert.deepEqual(stored(storage), raw);
  assert.match(errorNode.textContent, ARABIC);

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
  errorNode.textContent = '';
  window.confirm = () => true;
  selectFile(window, JSON.stringify(imported));
  await waitUntil(
    () => storage.getItem(KEY) === JSON.stringify(imported.transactions),
    'the valid file to reach the success path',
  );
  assert.deepEqual(stored(storage), [
    JSON.stringify(imported.transactions),
    JSON.stringify(imported.categories),
    JSON.stringify(imported.limits),
  ]);
  assert.equal(errorNode.textContent, '');

  const notes = Array.from(document.querySelectorAll('#transaction-list .transaction-note'))
    .map((node) => node.textContent);
  assert.deepEqual(new Set(notes), new Set(['راتب', 'خبز', 'وقود']), 'refreshView renders the imported transactions');
  assert.equal(document.getElementById('total-income').textContent, '9000.00');
  assert.equal(document.getElementById('total-expense').textContent, '35.50');
  assert.equal(document.getElementById('total-balance').textContent, '8964.50');
  ['#transaction-form [name="categoryId"]', '#limit-form [name="categoryId"]', '#filter-category']
    .forEach((selector) => {
      const labels = Array.from(document.querySelectorAll(`${selector} option`)).map((node) => node.textContent);
      assert.ok(labels.includes('طعام'), `${selector} was refreshed with the imported categories`);
      assert.ok(labels.includes('مواصلات'), `${selector} was refreshed with the imported categories`);
      assert.ok(!labels.includes('قديم'), `${selector} no longer offers the old category`);
    });

  const body = appSource.match(/function applyImportedBackup\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(body, 'applyImportedBackup is defined in app.js');
  for (const helper of ['saveTransactions(', 'saveCategories(', 'saveLimits(']) {
    assert.ok(body[0].includes(helper), `${helper} is used`);
  }
  assert.match(body[0], /getItem\(key\)/, 'the three keys are snapshotted before writing');
  assert.match(body[0], /const restored = restore\(\)/);
  assert.match(body[0], /BACKUP_RESTORE_ERROR/);
  assert.doesNotMatch(body[0], /error\.name === 'TypeError'/);
  assert.match(body[0], /setImportError\(/);
  assert.ok(body[0].indexOf('saveTransactions(') < body[0].indexOf('saveCategories('));
  assert.ok(body[0].indexOf('saveCategories(') < body[0].indexOf('saveLimits('));
  assert.ok(body[0].indexOf('saveLimits(') < body[0].indexOf('refreshCategorySelects('));
  assert.ok(body[0].indexOf('refreshCategorySelects(') < body[0].indexOf('refreshView('));
});
