const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const repoOwner = 'earnxpro';
const repoName = 'Teqverse-School-Management-Software';
const token = process.env.TEQVERSE_GITHUB_TOKEN;

async function request(url, accept = 'application/vnd.github+json') {
  const headers = {
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'teqverse-release-sync'
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, {
    headers,
    redirect: 'follow'
  });
  if (!response.ok) throw new Error(`GitHub release request failed (${response.status}) for ${url}`);
  return response;
}

async function downloadAsset(asset) {
  const response = await request(asset.url, 'application/octet-stream');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0) throw new Error(`Release asset ${asset.name} was empty.`);
  return bytes;
}

async function main() {
  const isVercelBuild = process.env.VERCEL === '1';
  let release;
  try {
    const releaseResponse = await request(`https://api.github.com/repos/${repoOwner}/${repoName}/releases/latest`);
    release = await releaseResponse.json();
  } catch (error) {
    if (isVercelBuild) {
      console.warn(`[APK release sync] GitHub release is not accessible during this Vercel build (${error.message}); skipping only APK refresh so web/API deployment can continue.`);
      return;
    }
    throw error;
  }
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const apkAsset = assets.find(asset => asset.name === 'app-release.apk')
    || assets.find(asset => asset.name.toLowerCase().endsWith('.apk'));
  const manifestAsset = assets.find(asset => asset.name === 'release-manifest.json');
  if (!apkAsset || !manifestAsset) {
    const message = 'Latest GitHub release is missing app-release.apk or release-manifest.json. Configure stable signing and complete an Android release first.';
    console.warn(`[APK release sync] ${message} Leaving APK unavailable.`);
    return;
  }

  let apkBytes;
  let manifest;
  let sha256;
  try {
    if (Number(apkAsset.size) > 50 * 1024 * 1024) {
      throw new Error(`Latest signed release APK is ${(Number(apkAsset.size) / 1048576).toFixed(2)} MiB, over the 50 MiB limit.`);
    }
    apkBytes = await downloadAsset(apkAsset);
    if (apkBytes.length > 50 * 1024 * 1024) throw new Error('Downloaded APK exceeds the 50 MiB limit.');
    if (apkBytes[0] !== 0x50 || apkBytes[1] !== 0x4b) throw new Error('Latest release asset is not a valid APK/ZIP file.');
    const manifestBytes = await downloadAsset(manifestAsset);
    manifest = JSON.parse(manifestBytes.toString('utf8'));
    sha256 = crypto.createHash('sha256').update(apkBytes).digest('hex');
    if (manifest.sha256Checksum && manifest.sha256Checksum.toLowerCase() !== sha256.toLowerCase()) {
      throw new Error('APK checksum does not match the release-manifest.json; refusing to publish a mismatched release.');
    }
  } catch (error) {
    if (isVercelBuild) {
      console.warn(`[APK release sync] Stable APK could not be verified (${error.message}); skipping APK refresh so web/API deployment can continue.`);
      return;
    }
    throw error;
  }

  const distDir = path.join(root, 'dist');
  const publicDir = path.join(root, 'public');
  const distDownloadsDir = path.join(distDir, 'downloads');
  const publicDownloadsDir = path.join(publicDir, 'downloads');
  fs.mkdirSync(distDownloadsDir, { recursive: true });
  fs.mkdirSync(publicDownloadsDir, { recursive: true });
  const safeVersion = String(manifest.versionName || 'unknown').replace(/[^A-Za-z0-9._+-]/g, '-');
  const versionedFilename = `TEQVERSE_School_ERP_v${safeVersion}.apk`;
  const latestFilename = 'teqverse-school-erp-release.apk';
  const versionedDownloadUrl = `/downloads/${versionedFilename}`;
  for (const targetDir of [distDownloadsDir, publicDownloadsDir]) {
    fs.writeFileSync(path.join(targetDir, versionedFilename), apkBytes);
    fs.writeFileSync(path.join(targetDir, latestFilename), apkBytes);
  }
  manifest.versionedDownloadUrl = versionedDownloadUrl;
  manifest.downloadUrl = `/downloads/${latestFilename}`;
  manifest.apkFilename = versionedFilename;
  const manifestJson = JSON.stringify(manifest, null, 2) + '\n';
  fs.writeFileSync(path.join(distDir, 'release-manifest.json'), manifestJson);
  fs.writeFileSync(path.join(publicDir, 'release-manifest.json'), manifestJson);

  const healthPath = path.join(publicDownloadsDir, 'health.json');
  let health = {};
  if (fs.existsSync(healthPath)) {
    try { health = JSON.parse(fs.readFileSync(healthPath, 'utf8')); } catch { health = {}; }
  }
  Object.assign(health, {
    version: manifest.versionName,
    versionCode: manifest.versionCode,
    sourceCommit: manifest.sourceCommit,
    buildTimestamp: manifest.buildTimestamp,
    releaseState: 'RELEASED',
    androidApkAvailable: true,
    downloadUrl: '/downloads/teqverse-school-erp-release.apk',
    versionedDownloadUrl
  });
  health.androidApk = {
    ...(health.androidApk || {}),
    available: true,
    filename: versionedFilename,
    appId: manifest.appId,
    version: manifest.versionName,
    versionCode: manifest.versionCode,
    sizeBytes: apkBytes.length,
    sizeMb: `${(apkBytes.length / 1048576).toFixed(2)} MB`,
    downloadUrl: '/downloads/teqverse-school-erp-release.apk',
    versionedDownloadUrl,
    sha256
  };
  const healthJson = JSON.stringify(health, null, 2) + '\n';
  fs.writeFileSync(healthPath, healthJson);
  fs.writeFileSync(path.join(distDownloadsDir, 'health.json'), healthJson);

  console.log(`[APK release sync] Published signed release ${manifest.versionName} (code ${manifest.versionCode}), ${(apkBytes.length / 1048576).toFixed(2)} MiB, from tag ${release.tag_name}.`);
}

main().catch(error => {
  console.error('[APK release sync] FAILED:', error.message);
  process.exitCode = 1;
});
