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
