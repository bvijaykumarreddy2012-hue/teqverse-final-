#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function resolveCommit() {
  const supplied = process.env.BUILD_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA;

  if (supplied && /^[0-9a-f]{7,40}$/i.test(supplied.trim())) {
    return supplied.trim().toLowerCase();
  }

  try {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    if (/^[0-9a-f]{7,40}$/i.test(commit)) return commit.toLowerCase();
  } catch {
    // Fall through to a clear build failure instead of publishing a fake SHA.
  }

  throw new Error('Unable to determine the Git commit SHA. Hostinger must build from a Git checkout.');
}

function runNode(relativePath) {
  const result = spawnSync(process.execPath, [path.join(root, relativePath)], {
    cwd: root,
    env: process.env,
    stdio: 'inherit'
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

function runNpm(args) {
  const npmCli = process.env.npm_execpath;
  const command = npmCli ? process.execPath : (process.platform === 'win32' ? 'npm.cmd' : 'npm');
  const commandArgs = npmCli ? [npmCli, ...args] : args;
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
    shell: process.platform === 'win32' && !npmCli
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

function main() {
  const sourceCommit = resolveCommit();
  const buildTimestamp = new Date().toISOString();
  const generated = [
    '// Generated for each production build. Do not edit manually.',
    'export const BUILD_METADATA = Object.freeze(' + JSON.stringify({
      sourceCommit,
      buildTimestamp
    }, null, 2) + ');',
    ''
  ].join('\n');

  fs.writeFileSync(
    path.join(root, 'src/generatedBuildMetadata.ts'),
    generated,
    'utf8'
  );

  console.log('[Build metadata] Commit: ' + sourceCommit);
  console.log('[Build metadata] Timestamp: ' + buildTimestamp);

  runNode('scripts/update-sitemap-lastmod.cjs');
  runNpm(['exec', '--', 'vite', 'build']);
  runNode('scripts/verify-dist.cjs');
  runNpm(['run', 'build:server']);
}

try {
  main();
} catch (error) {
  console.error('[Hostinger build failed]', error && error.message ? error.message : error);
  process.exit(1);
}
