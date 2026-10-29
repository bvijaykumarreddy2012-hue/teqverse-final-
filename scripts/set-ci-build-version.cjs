const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const runNumber = Number(process.env.GITHUB_RUN_NUMBER);
if (!Number.isSafeInteger(runNumber) || runNumber < 1) {
  throw new Error('GITHUB_RUN_NUMBER must be a positive integer; this script is intended for GitHub Actions.');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

const versionPath = path.join(root, 'version.json');
const version = readJson(versionPath);
const baseVersionName = String(version.versionName || '1.0.0').split('+build.')[0];
const baseVersionCode = Number(version.versionCode || 1);
const nextVersionCode = baseVersionCode + runNumber;
if (!Number.isSafeInteger(nextVersionCode) || nextVersionCode <= baseVersionCode) {
  throw new Error('Unable to generate a valid monotonically increasing Android versionCode.');
}

version.versionName = `${baseVersionName}+build.${runNumber}`;
version.versionCode = nextVersionCode;
writeJson(versionPath, version);

const buildTimestamp = new Date().toISOString();
const sourceCommit = String(process.env.GITHUB_SHA || 'unknown').slice(0, 12);
const releaseManifestPath = path.join(root, 'public', 'release-manifest.json');
if (fs.existsSync(releaseManifestPath)) {
  const manifest = readJson(releaseManifestPath);
  manifest.versionName = version.versionName;
  manifest.versionCode = version.versionCode;
  manifest.sourceCommit = sourceCommit;
  manifest.buildTimestamp = buildTimestamp;
  manifest.releaseState = 'BUILDING';
  writeJson(releaseManifestPath, manifest);
}

const healthPath = path.join(root, 'public', 'downloads', 'health.json');
if (fs.existsSync(healthPath)) {
  const health = readJson(healthPath);
  health.version = version.versionName;
  health.versionCode = version.versionCode;
  health.sourceCommit = sourceCommit;
  health.buildTimestamp = buildTimestamp;
  health.releaseState = 'BUILDING';
  if (health.androidApk && typeof health.androidApk === 'object') {
    health.androidApk.version = version.versionName;
    health.androidApk.versionCode = version.versionCode;
  }
  writeJson(healthPath, health);
}

console.log(`[CI version] Android ${version.versionName} (versionCode ${version.versionCode}), source ${sourceCommit}`);
