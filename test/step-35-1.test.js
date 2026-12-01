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
  id: 'txn-old', type: 'expense', amountMinor: 100, date: '2026-10-01', categoryId: null, note: 'قديم',
}];
const oldCategories = [{ id: 'cat-old', name: 'قديم' }];
const oldLimits = [{ categoryId: 'cat-old', month: '2026-10', amountMinor: 10000 }];
const backup = {
  version: 1,
  transactions: [{ id: 'txn-new', type: 'income', amountMinor: 25000, date: '2026-12-01', categoryId: null, note: 'جديد' }],
  categories: [{ id: 'cat-new', name: 'طعام' }],
  limits: [{ categoryId: 'cat-new', month: '2026-12', amountMinor: 50000 }],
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
  const rules = [];
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => ({
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        const rule = rules.find((entry) => entry.key === key && entry.hits > 0);
        if (rule) {
          rule.hits -= 1;
          throw new window.DOMException(rule.message, rule.name);
        }
        storage.setItem(key, value);
      },
      removeItem: (key) => storage.removeItem(key),
    }),
  });
  return { window, storage, rules };
}

function selectFile(window) {
  const input = window.document.getElementById('import-backup');
  const file = new window.File([JSON.stringify(backup)], 'backup.json', { type: 'application/json' });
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

async function runFailure(rule, rejections) {
  const { window, storage, rules } = loadApp();
  const errorNode = window.document.getElementById('import-backup-error');
  const status = window.document.getElementById('backup-status');
  const raw = stored(storage);
  rules.push(rule);
  let confirms = 0;
  window.confirm = () => {
    confirms += 1;
    return true;
  };
  const onRejection = (error) => rejections.push(error && error.name);
  process.on('unhandledRejection', onRejection);
  selectFile(window);
  await waitUntil(() => errorNode.textContent !== '', 'the Arabic error after the async apply');
  await new Promise((resolve) => setTimeout(resolve, 20));
  process.off('unhandledRejection', onRejection);
  assert.equal(confirms, 1, 'the accepted backup reached window.confirm');
  assert.deepEqual(stored(storage), raw, 'all three keys are restored byte-for-byte');
  assert.match(errorNode.textContent, ARABIC);
  assert.equal(errorNode.children.length, 0, 'the error uses textContent only');
  assert.equal(status.hidden, true);
  assert.equal(window.document.getElementById('import-backup').value, '');
  return errorNode.textContent;
}

test('step 35.1: any write error restores all three keys with an Arabic error, and a failed restore is reported separately', async () => {
  const rejections = [];
  const quota = await runFailure({ key: CAT_KEY, hits: 1, name: 'QuotaExceededError', message: 'storage full' }, rejections);
  const security = await runFailure({ key: LIMIT_KEY, hits: 1, name: 'SecurityError', message: 'blocked' }, rejections);
  const restoreFailed = await runFailure({ key: CAT_KEY, hits: 2, name: 'QuotaExceededError', message: 'storage full' }, rejections);

  assert.match(quota, /استيراد/);
  assert.match(security, /استيراد/);
  assert.notEqual(restoreFailed, quota);
  assert.match(restoreFailed, /استعادة/, 'a failed restore gets its own Arabic message');
  assert.deepEqual(rejections, [], 'no write error is rethrown to the caller');

  const body = appSource.match(/function applyImportedBackup\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(body, 'applyImportedBackup is defined in app.js');
  assert.match(body[0], /saveTransactions\(/);
  assert.match(body[0], /saveCategories\(/);
  assert.match(body[0], /saveLimits\(/);
  assert.doesNotMatch(body[0], /error\.name === 'TypeError'/);
  assert.match(body[0], /const restored = restore\(\)/);
  assert.match(body[0], /restored \? BACKUP_IMPORT_SAVE_ERROR : BACKUP_RESTORE_ERROR/);
  assert.match(body[0], /restored = false/);
  assert.match(appSource, /const BACKUP_RESTORE_ERROR = '/);
});
