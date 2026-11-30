const path = require('node:path');
const { spawnSync } = require('node:child_process');

const result = spawnSync(process.execPath, ['--test', path.join(__dirname, 'step-8-3.test.js')], {
  stdio: 'inherit',
});

process.exit(result.status === null ? 1 : result.status);
