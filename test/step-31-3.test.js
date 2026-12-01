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

const transactions = [
  { id: 'txn-1', type: 'expense', amountMinor: 1250, date: '2026-12-01', categoryId: 'cat-1', note: 'خبز' },
];
const categories = [{ id: 'cat-1', name: 'طعام' }];
const limits = [{ categoryId: 'cat-1', month: '2026-12', amountMinor: 50000 }];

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
  storage.setItem(KEY, JSON.stringify(transactions));
  storage.setItem(CAT_KEY, JSON.stringify(categories));
  storage.setItem(LIMIT_KEY, JSON.stringify(limits));
  window.eval(`${appSource}\nwindow.__mizan = { buildBackup };`);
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
  return { window, api: window.__mizan, writes, storage };
}

test('step 31.3: clicking export downloads a JSON Blob, revokes its URL and leaves storage untouched', async () => {
  const { window, api, writes, storage } = loadApp();
  const raw = [KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key));
  const created = [];
  const revoked = [];
  window.URL.createObjectURL = (blob) => {
    created.push(blob);
    return 'blob:mizan-test-url';
  };
  window.URL.revokeObjectURL = (url) => revoked.push(url);

  let clickedLink = null;
  window.document.addEventListener('click', (event) => {
    if (event.target && event.target.tagName === 'A') {
      clickedLink = {
        download: event.target.getAttribute('download'),
        href: event.target.getAttribute('href'),
      };
    }
  });

  const button = window.document.getElementById('export-backup');
  const status = window.document.getElementById('backup-status');
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  assert.equal(created.length, 1);
  const blob = created[0];
  assert.equal(blob.type, 'application/json');
  assert.deepEqual(normalize(JSON.parse(await blob.text())), normalize(api.buildBackup()));
  assert.match(clickedLink.download, /^mizan-backup-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(clickedLink.href, 'blob:mizan-test-url');
  assert.deepEqual(revoked, ['blob:mizan-test-url']);
  assert.equal(status.hidden, false);
  assert.match(status.textContent, ARABIC);
  assert.match(status.textContent, /نجاح/);
  assert.equal(writes.count, 0);
  assert.deepEqual([KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key)), raw);

  created.length = 0;
  status.textContent = '';
  window.URL.createObjectURL = () => {
    throw new Error('object URL unavailable');
  };
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(status.hidden, false);
  assert.match(status.textContent, ARABIC);
  assert.match(status.textContent, /تعذّر/);
  assert.equal(created.length, 0);
  assert.deepEqual(revoked, ['blob:mizan-test-url']);
  assert.equal(writes.count, 0);
  assert.deepEqual([KEY, CAT_KEY, LIMIT_KEY].map((key) => storage.getItem(key)), raw);
});
