#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const vitestBin = path.join(path.dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
const reportFile = path.join(os.tmpdir(), `vitest-fail-only-${process.pid}-${Date.now()}.json`);

const result = spawnSync(
  process.execPath,
  [vitestBin, 'run', '--reporter=json', `--outputFile=${reportFile}`, ...process.argv.slice(2)],
  { encoding: 'utf8' }
);

let report = null;
try {
  report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
} catch {
  // Fall through to forwarding raw output when the report is unavailable.
} finally {
  fs.rmSync(reportFile, { force: true });
}

if (!report) {
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exit(typeof result.status === 'number' ? result.status : result.error ? 1 : 0);
}

const failures = [];

for (const fileResult of report.testResults ?? []) {
  const failedAssertions = (fileResult.assertionResults ?? []).filter((assertion) => assertion.status === 'failed');

  if (failedAssertions.length > 0) {
    for (const assertion of failedAssertions) {
      failures.push({
        file: fileResult.name,
        name: assertion.fullName || assertion.title || 'unknown test',
        messages: assertion.failureMessages ?? [],
      });
    }
  } else if (fileResult.status === 'failed') {
    failures.push({
      file: fileResult.name,
      name: fileResult.name,
      messages: fileResult.message ? [fileResult.message] : [],
    });
  }
}

for (const failure of failures) {
  console.log(`FAIL ${failure.name} (${path.relative(process.cwd(), failure.file)})`);
  for (const message of failure.messages) {
    console.log(message);
  }
}

const status = typeof result.status === 'number' ? result.status : result.error ? 1 : 0;
process.exit(status || (report.success === false ? 1 : 0));
