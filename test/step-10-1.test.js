const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

if (!process.env.MIZAN_TEST_SUBPROCESS) {
  test('step 10.1: the app still loads through index.html in jsdom', () => {
    const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
    dom.window.eval(appSource);
    dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
    const emptyState = dom.window.document.querySelector('#transaction-list .empty-state');
    assert.ok(emptyState, 'the app must render the empty state on load');
    assert.match(emptyState.textContent, /لا توجد معاملات بعد/);
  });

  test('step 10.1: node --test test/*.test.js discovers every test file and passes', () => {
    const discovered = fs.readdirSync(path.join(__dirname)).filter((name) => name.endsWith('.test.js')).sort();
    const expected = [
      'step-7-1.test.js',
      'step-7-2.test.js',
      'step-7-3.test.js',
      'step-8-1.test.js',
      'step-8-2.test.js',
      'step-8-3.test.js',
      'step-10-1.test.js',
    ];
    for (const name of expected) {
      assert.ok(discovered.includes(name), `${name} must end in .test.js so the glob finds it`);
    }
    assert.ok(!discovered.some((name) => name.startsWith('test-')), 'legacy test-*.js names must not be relied on');

    const childEnv = { ...process.env, MIZAN_TEST_SUBPROCESS: '1' };
    delete childEnv.NODE_TEST_CONTEXT;
    const result = spawnSync('/bin/sh', ['-c', 'node --test test/*.test.js'], {
      cwd: root,
      encoding: 'utf8',
      env: childEnv,
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const tests = Number(result.stdout.match(/^# tests (\d+)$/m)?.[1]);
    const pass = Number(result.stdout.match(/^# pass (\d+)$/m)?.[1]);
    const fail = Number(result.stdout.match(/^# fail (\d+)$/m)?.[1]);
    assert.ok(tests > 0, 'the glob must run tests, not exit green with zero');
    assert.equal(fail, 0, result.stdout);
    assert.equal(pass, tests, result.stdout);
  });
}

const KEY = 'mizan.transactions.v1';

function record(id, date) {
  return { id, type: 'expense', amountMinor: 1234, date, categoryId: null, note: '' };
}

function loadApp(raw) {
  const dom = new JSDOM(html, { url: 'https://mizan.local/', runScripts: 'outside-only' });
  if (raw !== undefined) {
    dom.window.localStorage.setItem(KEY, raw);
  }
  dom.window.eval(`${appSource}\nwindow.__mizan = { sortTransactionsByDate, renderTransactions, loadTransactions };`);
  return { window: dom.window, api: dom.window.__mizan };
}

if (!process.env.MIZAN_TEST_SUBPROCESS) {
  test('step 15.1: sorting returns a copy with ISO dates newest first', () => {
    const { api } = loadApp();
    const records = [record('txn-old', '2026-01-02'), record('txn-new', '2026-12-31'), record('txn-mid', '2026-06-15')];
    const before = JSON.stringify(records);
    const sorted = api.sortTransactionsByDate(records);

    assert.deepEqual(Array.from(sorted, (item) => item.id), ['txn-new', 'txn-mid', 'txn-old']);
    assert.notEqual(sorted, records);
    assert.equal(JSON.stringify(records), before);
    assert.deepEqual(Array.from(sorted, (item) => item.date), ['2026-12-31', '2026-06-15', '2026-01-02']);
  });

  test('step 15.1: equal dates keep their stored order', () => {
    const { api } = loadApp();
    const records = [record('txn-z', '2026-11-30'), record('txn-a', '2026-11-30'), record('txn-m', '2026-11-30')];
    const sorted = api.sortTransactionsByDate(records);

    assert.deepEqual(Array.from(sorted, (item) => item.id), ['txn-z', 'txn-a', 'txn-m']);
    assert.deepEqual(Array.from(records, (item) => item.id), ['txn-z', 'txn-a', 'txn-m']);
  });

  test('step 15.1: sorting an empty array returns an empty copy', () => {
    const { api } = loadApp();
    const records = [];
    const sorted = api.sortTransactionsByDate(records);
    assert.equal(sorted.length, 0);
    assert.notEqual(sorted, records);
  });

  test('step 15.1: rendering uses the sorted view without changing storage or the loaded array', () => {
    const records = [record('txn-old', '2026-01-02'), record('txn-new', '2026-12-31')];
    const raw = JSON.stringify(records);
    const { window, api } = loadApp(raw);
    const list = window.document.getElementById('transaction-list');

    const storedBefore = window.localStorage.getItem(KEY);
    const loaded = api.loadTransactions();
    const loadedBefore = JSON.stringify(loaded);
    api.renderTransactions(list, loaded);

    assert.deepEqual(Array.from(list.querySelectorAll('[data-id]'), (item) => item.dataset.id), ['txn-new', 'txn-old']);
    assert.equal(JSON.stringify(loaded), loadedBefore);
    assert.equal(window.localStorage.getItem(KEY), storedBefore);
    assert.equal(window.localStorage.getItem(KEY), raw);
  });
}
