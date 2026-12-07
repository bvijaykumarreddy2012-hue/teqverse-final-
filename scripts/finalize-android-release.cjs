const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const releaseDir = path.join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release');
const signingConfigured = String(process.env.ANDROID_SIGNING_CONFIGURED || '').toLowerCase() === 'true';
if (!signingConfigured) {
  console.log('[APK release metadata] Stable signing is not configured; keeping production release metadata unchanged. Debug APK remains a CI artifact only.');
  process.exit(0);
}
if (!fs.existsSync(releaseDir)) throw new Error('Signed release APK output directory does not exist despite signing being configured.');

const candidates = fs.readdirSync(releaseDir)
  .filter(name => name.toLowerCase().endsWith('.apk'))
  .map(name => path.join(releaseDir, name));
if (candidates.length === 0) throw new Error('Gradle did not produce a release APK.');

const preferred = candidates.find(file => path.basename(file) === 'app-release.apk') || candidates[0];
const apkBytes = fs.readFileSync(preferred);
const maxBytes = 50 * 1024 * 1024;
if (apkBytes.length > maxBytes) {
  throw new Error(`Release APK size is ${(apkBytes.length / 1048576).toFixed(2)} MiB; maximum allowed is 50 MiB.`);
}
if (apkBytes.length < 100000 || apkBytes[0] !== 0x50 || apkBytes[1] !== 0x4b) {
  throw new Error('Release APK appears empty or invalid (expected a ZIP/APK file).');
}

const sha256 = crypto.createHash('sha256').update(apkBytes).digest('hex');
const sizeBytes = apkBytes.length;
const sizeMb = `${(sizeBytes / 1048576).toFixed(2)} MB`;
const version = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
const timestamp = new Date().toISOString();
const sourceCommit = String(process.env.GITHUB_SHA || 'unknown').slice(0, 12);

function readJson(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

const manifestPath = path.join(root, 'public', 'release-manifest.json');
const manifest = readJson(manifestPath);
Object.assign(manifest, {
  appName: version.appName,
  appId: version.appId,
  versionName: version.versionName,
  versionCode: version.versionCode,
  sourceCommit,
  buildTimestamp: timestamp,
  releaseDate: timestamp.slice(0, 10),
  releaseState: 'RELEASED',
  fileSizeBytes: sizeBytes,
  fileSizeMb: sizeMb,
  sha256Checksum: sha256,
  downloadUrl: '/downloads/teqverse-school-erp-release.apk'
});
writeJson(manifestPath, manifest);
writeJson(path.join(root, 'dist', 'release-manifest.json'), manifest);
const nativeManifest = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'public', 'release-manifest.json');
if (fs.existsSync(path.dirname(nativeManifest))) writeJson(nativeManifest, manifest);

const healthPath = path.join(root, 'public', 'downloads', 'health.json');
const health = readJson(healthPath);
Object.assign(health, {
  version: version.versionName,
  versionCode: version.versionCode,
  sourceCommit,
  buildTimestamp: timestamp,
  releaseState: 'RELEASED',
  androidApkAvailable: true,
  downloadUrl: '/downloads/teqverse-school-erp-release.apk'
});
health.androidApk = {
  ...(health.androidApk || {}),
  available: true,
  filename: 'teqverse-school-erp-release.apk',
  appId: version.appId,
  version: version.versionName,
  versionCode: version.versionCode,
  sizeBytes,
  sizeMb,
  downloadUrl: '/downloads/teqverse-school-erp-release.apk',
  sha256
};
writeJson(healthPath, health);
writeJson(path.join(root, 'dist', 'downloads', 'health.json'), health);

console.log(`[APK release metadata] ${path.basename(preferred)}: ${sizeMb}; SHA-256 ${sha256}; versionCode ${version.versionCode}`);
