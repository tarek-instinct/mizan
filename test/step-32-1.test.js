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
  id: 'txn-old', type: 'income', amountMinor: 10000, date: '2026-10-01', categoryId: null, note: 'قديم',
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
  window.eval(`${appSource}\nwindow.__mizan = { importConfirmationMessage };`);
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

test('step 32.1: an Arabic confirmation follows validation and precedes any write, so cancel changes nothing', async () => {
  const { window, storage, writes } = loadApp();
  const document = window.document;
  const errorNode = document.getElementById('import-backup-error');
  const status = document.getElementById('backup-status');
  const raw = stored(storage);
  const confirmCalls = [];
  let confirmResult = false;
  window.confirm = (message) => {
    confirmCalls.push(message);
    return confirmResult;
  };

  const { importConfirmationMessage } = window.__mizan;
  const counts = { transactions: 3, categories: 2, limits: 1 };
  const expected = importConfirmationMessage(counts);
  assert.match(expected, ARABIC);
  assert.match(expected, /3\s+معاملات/);
  assert.match(expected, /2\s+تصنيفات/);
  assert.match(expected, /1\s+حدود/);
  assert.match(expected, /استبدال بياناتك/);
  assert.doesNotMatch(expected, /<|>/, 'the message is plain text, not HTML');

  selectFile(window, JSON.stringify(imported));
  await waitUntil(() => confirmCalls.length === 1, 'the confirmation after the async file read');
  assert.equal(confirmCalls[0], expected);
  assert.match(confirmCalls[0], ARABIC);
  assert.equal(errorNode.textContent, '');
  assert.deepEqual(stored(storage), raw, 'all three keys stay byte-for-byte identical on cancel');
  assert.equal(writes.count, 0, 'cancel performs no write at all');
  assert.equal(status.hidden, true);
  assert.equal(status.textContent, '');

  confirmResult = true;
  selectFile(window, JSON.stringify(imported));
  await waitUntil(() => writes.count >= 3, 'the accepted import to write three arrays');
  assert.equal(confirmCalls.length, 2);
  assert.equal(confirmCalls[1], expected);
  assert.equal(writes.count, 3);
  assert.notDeepEqual(stored(storage), raw);

  const body = appSource.match(/async function handleImportChange\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(body, 'handleImportChange is defined in app.js');
  assert.match(body[0], /window\.confirm\(importConfirmationMessage\(counts\)\)/);
  assert.match(body[0], /applyImportedBackup\(parsed\)/);
  const validationAt = body[0].indexOf('validateBackup(parsed)');
  const confirmAt = body[0].indexOf('window.confirm(');
  const applyAt = body[0].indexOf('applyImportedBackup(');
  assert.ok(validationAt >= 0 && validationAt < confirmAt, 'confirmation comes after validation');
  assert.ok(confirmAt < applyAt, 'confirmation comes before applying the backup');
});
