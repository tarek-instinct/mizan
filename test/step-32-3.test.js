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

function transaction(id, categoryId) {
  return { id, type: 'expense', amountMinor: 1250, date: '2026-12-01', categoryId, note: 'خبز' };
}

function backupA() {
  return {
    version: 1,
    transactions: [transaction('txn-a1', 'cat-a1'), transaction('txn-a2', 'cat-a2'), transaction('txn-a3', null)],
    categories: [{ id: 'cat-a1', name: 'طعام' }, { id: 'cat-a2', name: 'مواصلات' }],
    limits: [{ categoryId: 'cat-a1', month: '2026-12', amountMinor: 50000 }],
  };
}

function backupB() {
  return {
    version: 1,
    transactions: [transaction('txn-b1', 'cat-b1')],
    categories: [{ id: 'cat-b1', name: 'صحة' }],
    limits: [{ categoryId: 'cat-b1', month: '2026-12', amountMinor: 20000 }],
  };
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
  storage.setItem(KEY, JSON.stringify([transaction('txn-old', null)]));
  storage.setItem(CAT_KEY, JSON.stringify([]));
  storage.setItem(LIMIT_KEY, JSON.stringify([]));
  window.eval(`${appSource}\nwindow.__mizan = { renderImportSummary };`);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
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
        storage.setItem(key, value);
      },
      removeItem: (key) => storage.removeItem(key),
    }),
  });
  return { window, storage, failOnce };
}

function selectFile(window, text) {
  const input = window.document.getElementById('import-backup');
  const file = new window.File([text], 'backup.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function selectNoFile(window) {
  const input = window.document.getElementById('import-backup');
  Object.defineProperty(input, 'files', { configurable: true, value: [] });
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function stored(storage) {
  return KEYS.map((key) => storage.getItem(key));
}

function countIn(text, label) {
  const match = text.match(new RegExp(`(\\d+)\\s+${label}`));
  return match ? Number(match[1]) : null;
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

test('step 32.3: the Arabic status reports distinct import counts and stays hidden after cancel or failed save', async () => {
  const { window, storage, failOnce } = loadApp();
  const document = window.document;
  const status = document.getElementById('backup-status');
  const errorNode = document.getElementById('import-backup-error');
  const input = document.getElementById('import-backup');
  let confirmResult = true;
  let confirmCalls = 0;
  window.confirm = () => {
    confirmCalls += 1;
    return confirmResult;
  };
  const { renderImportSummary } = window.__mizan;

  assert.equal(status.getAttribute('role'), 'status');
  assert.equal(status.hidden, true);
  renderImportSummary(status, { transactions: 3, categories: 2, limits: 1 });
  assert.equal(status.hidden, false);
  assert.match(status.textContent, ARABIC);
  assert.equal(countIn(status.textContent, 'معاملات'), 3);
  assert.equal(countIn(status.textContent, 'تصنيفات'), 2);
  assert.equal(countIn(status.textContent, 'حدود'), 1);
  assert.equal(status.children.length, 0, 'textContent only, no markup');
  assert.doesNotMatch(status.textContent, /<|>/);
  status.textContent = '';
  status.hidden = true;

  selectFile(window, JSON.stringify(backupA()));
  await waitUntil(() => !status.hidden && /استيراد/.test(status.textContent), 'the success summary');
  assert.equal(confirmCalls, 1);
  assert.match(status.textContent, ARABIC);
  assert.equal(countIn(status.textContent, 'معاملات'), 3);
  assert.equal(countIn(status.textContent, 'تصنيفات'), 2);
  assert.equal(countIn(status.textContent, 'حدود'), 1);
  assert.equal(status.children.length, 0);
  assert.deepEqual(stored(storage), [
    JSON.stringify(backupA().transactions),
    JSON.stringify(backupA().categories),
    JSON.stringify(backupA().limits),
  ]);

  const afterSuccess = stored(storage);
  confirmResult = false;
  selectFile(window, JSON.stringify(backupB()));
  await waitUntil(() => confirmCalls === 2, 'the cancelled confirmation');
  assert.equal(status.hidden, true, 'cancel hides the summary');
  assert.equal(status.textContent, '');
  assert.deepEqual(stored(storage), afterSuccess);
  assert.equal(input.value, '');

  confirmResult = true;
  failOnce.set(KEY, 1);
  selectFile(window, JSON.stringify(backupB()));
  await waitUntil(() => errorNode.textContent !== '', 'the Arabic save error');
  assert.match(errorNode.textContent, ARABIC);
  assert.equal(status.hidden, true, 'a failed save hides the summary');
  assert.equal(status.textContent, '');
  assert.deepEqual(stored(storage), afterSuccess);

  selectNoFile(window);
  assert.equal(errorNode.textContent, '');
  assert.equal(status.hidden, true);
  selectFile(window, '{ broken');
  await waitUntil(() => errorNode.textContent !== '', 'the read error');
  assert.match(errorNode.textContent, ARABIC);
  assert.equal(status.hidden, true, 'a rejected file leaves the summary hidden');
  assert.deepEqual(stored(storage), afterSuccess);

  const body = appSource.match(/function renderImportSummary\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(body, 'renderImportSummary is defined in app.js');
  assert.match(body[0], /textContent/);
  assert.match(body[0], /hidden = false/);
  assert.doesNotMatch(body[0], /innerHTML|createElement/);
  const handler = appSource.match(/async function handleImportChange\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(handler);
  assert.match(handler[0], /clearBackupStatus\(status\)/);
  assert.match(handler[0], /renderImportSummary\(status, counts\)/);
  assert.ok(handler[0].indexOf('applyImportedBackup(') < handler[0].indexOf('renderImportSummary('));
  assert.match(html, /id="backup-status"[^>]*role="status"/);
});
