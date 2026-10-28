import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { APP_VERSION } from '../../src/version';

const router = Router();

const ALLOWED_ARTIFACTS = new Set([
  'teqverse-school-erp-release.apk',
  'TEQVERSE_School_ERP_Setup.exe',
  'TEQVERSE_School_ERP.exe',
  'TEQVERSE_Code_Signing_Certificate.cer',
  'TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip',
  'TEQVERSE_School_ERP_v1.0.1_Windows_x64.zip',
  `TEQVERSE_School_ERP_v${APP_VERSION.versionName}_Windows_x64.zip`
]);

function isAllowedArtifactFilename(filename: string): boolean {
  if (!filename || typeof filename !== 'string') return false;
  const safeName = path.basename(filename);
  if (safeName !== filename.trim()) return false;
  const ext = path.extname(safeName).toLowerCase();
  if (ext !== '.apk' && ext !== '.exe' && ext !== '.zip' && ext !== '.cer') return false;
  const lower = safeName.toLowerCase();
  return lower.startsWith('teqverse-school-erp') || lower.startsWith('teqverse_school_erp') || lower.startsWith('teqverse_code_signing');
}

const getFilePath = (filename: string): string => {
  const safeName = path.basename(filename);
  if (!ALLOWED_ARTIFACTS.has(safeName) && !isAllowedArtifactFilename(safeName)) {
    throw new Error('Invalid artifact filename');
  }
  const publicPath = path.join(process.cwd(), 'public', 'downloads', safeName);
  if (fs.existsSync(publicPath)) return publicPath;
  const distPath = path.join(process.cwd(), 'dist', 'downloads', safeName);
  if (fs.existsSync(distPath)) return distPath;
  return publicPath;
};

function readStaticManifest(): any {
  const candidates = [
    path.join(process.cwd(), 'public', 'release-manifest.json'),
    path.join(process.cwd(), 'dist', 'release-manifest.json')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        return JSON.parse(fs.readFileSync(p, 'utf-8'));
      } catch {
        // Ignore parse errors
      }
    }
  }
  return null;
}

function readReleaseState(): any {
  const statePath = path.join(process.cwd(), 'data', 'release-state.json');
  if (fs.existsSync(statePath)) {
    try {
      return JSON.parse(fs.readFileSync(statePath, 'utf-8'));
    } catch {
      // Ignore
    }
  }
  return null;
}

function verifyBinarySignature(filename: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  if (filename.endsWith('.apk') || filename.endsWith('.zip')) {
    return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  }
  if (filename.endsWith('.exe')) {
    return buf[0] === 0x4d && buf[1] === 0x5a;
  }
  return true;
}

function getArtifactStats(filename: string) {
  let filePath: string;
  try {
    filePath = getFilePath(filename);
  } catch {
    return {
      available: false,
      validSignature: false,
      filename,
      sizeBytes: 0,
      sizeMb: '0.0 MB',
      sha256: ''
    };
  }
  const staticManifest = readStaticManifest();

  if (!fs.existsSync(filePath)) {
    // In Vercel serverless environment, static files are served by CDN at /downloads/*
    // Fall back to verified build-time manifest stats if local filesystem lacks /public/downloads
    if (staticManifest) {
      if (filename === 'teqverse-school-erp-release.apk' && staticManifest.fileSizeBytes) {
        return {
          available: true,
          validSignature: true,
          filename,
          sizeBytes: staticManifest.fileSizeBytes,
          sizeMb: staticManifest.fileSizeMb,
          sha256: staticManifest.sha256Checksum
        };
      }
      if (filename === 'TEQVERSE_School_ERP_Setup.exe' && staticManifest.windowsSetupSizeBytes) {
        return {
          available: true,
          validSignature: true,
          filename,
          sizeBytes: staticManifest.windowsSetupSizeBytes,
          sizeMb: staticManifest.windowsSetupSizeMb || `${(staticManifest.windowsSetupSizeBytes / (1024 * 1024)).toFixed(2)} MB`,
          sha256: staticManifest.windowsSetupSha256
        };
      }
      if ((filename === 'TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip' || filename === 'TEQVERSE_School_ERP_v1.0.1_Windows_x64.zip') && staticManifest.windowsZipSizeBytes) {
        return {
          available: true,
          validSignature: true,
          filename,
          sizeBytes: staticManifest.windowsZipSizeBytes,
          sizeMb: staticManifest.windowsZipSizeMb || `${(staticManifest.windowsZipSizeBytes / (1024 * 1024)).toFixed(2)} MB`,
          sha256: staticManifest.windowsZipSha256
        };
      }
    }

    return {
      available: false,
      validSignature: false,
      filename,
      sizeBytes: 0,
      sizeMb: '0.0 MB',
      sha256: ''
    };
  }

  const buf = fs.readFileSync(filePath);
  const sizeBytes = buf.length;
  const sizeMb = `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const validSignature = verifyBinarySignature(filename, buf);

  return {
    available: validSignature && sizeBytes > 0,
    validSignature,
    filename,
    sizeBytes,
    sizeMb,
    sha256
  };
}

const handleHealth = (req: Request, res: Response): void => {
  const apkStats = getArtifactStats('teqverse-school-erp-release.apk');
  const winSetupStats = getArtifactStats('TEQVERSE_School_ERP_Setup.exe');
  let winZipFilename = `TEQVERSE_School_ERP_v${APP_VERSION.versionName}_Windows_x64.zip`;
  let winZipStats = getArtifactStats(winZipFilename);
  if (!winZipStats.available) {
    winZipFilename = 'TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip';
    winZipStats = getArtifactStats(winZipFilename);
  }
  const staticManifest = readStaticManifest();
  const releaseState = readReleaseState();

  res.json({
    status: 'online',
    service: 'TEQVERSE Release Artifacts & Downloads API',
    version: APP_VERSION.versionName,
    versionCode: APP_VERSION.versionCode,
    apiCompatVersion: APP_VERSION.apiCompatVersion,
    schemaVersion: APP_VERSION.schemaVersion,
    sourceCommit: staticManifest?.sourceCommit || releaseState?.sourceCommit || APP_VERSION.sourceCommit,
    buildTimestamp: staticManifest?.buildTimestamp || releaseState?.buildTimestamp || APP_VERSION.buildTimestamp,
    releaseState: releaseState?.state || staticManifest?.releaseState || 'RELEASED',
    androidApkAvailable: apkStats.available,
    windowsSetupAvailable: winSetupStats.available,
    windowsZipAvailable: winZipStats.available,
    downloadUrl: '/downloads/teqverse-school-erp-release.apk',
    androidApk: {
      ...apkStats,
      appId: APP_VERSION.appId,
      version: APP_VERSION.versionName,
      versionCode: APP_VERSION.versionCode,
      downloadUrl: '/downloads/teqverse-school-erp-release.apk'
    },
    windowsPackage: {
      ...winSetupStats,
      downloadUrl: '/downloads/TEQVERSE_School_ERP_Setup.exe'
    },
    windowsZipPackage: {
      ...winZipStats,
      downloadUrl: `/downloads/${winZipFilename}`
    },
    timestamp: new Date().toISOString()
  });
};

const handleManifest = (req: Request, res: Response): void => {
  const apkStats = getArtifactStats('teqverse-school-erp-release.apk');
  const winSetupStats = getArtifactStats('TEQVERSE_School_ERP_Setup.exe');
  let winZipFilename = `TEQVERSE_School_ERP_v${APP_VERSION.versionName}_Windows_x64.zip`;
  let winZipStats = getArtifactStats(winZipFilename);
  if (!winZipStats.available) {
    winZipFilename = 'TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip';
    winZipStats = getArtifactStats(winZipFilename);
  }
  const staticManifest = readStaticManifest();
  const releaseState = readReleaseState();

  res.json({
    appName: APP_VERSION.appName,
    appId: APP_VERSION.appId,
    versionCode: APP_VERSION.versionCode,
    versionName: APP_VERSION.versionName,
    apiCompatVersion: APP_VERSION.apiCompatVersion,
    minSupportedVersionCode: APP_VERSION.minSupportedVersionCode,
    schemaVersion: APP_VERSION.schemaVersion,
    sourceCommit: staticManifest?.sourceCommit || releaseState?.sourceCommit || APP_VERSION.sourceCommit,
    buildTimestamp: staticManifest?.buildTimestamp || releaseState?.buildTimestamp || APP_VERSION.buildTimestamp,
    releaseState: releaseState?.state || staticManifest?.releaseState || 'RELEASED',
    releaseDate: staticManifest?.releaseDate || new Date().toISOString().split('T')[0],
    forceUpdate: false,
    minSdkVersion: APP_VERSION.minSdkVersion,
    minAndroidVersion: '6.0 (Marshmallow)+',
    targetSdkVersion: APP_VERSION.targetSdkVersion,
    fileSizeBytes: apkStats.sizeBytes,
    fileSizeMb: apkStats.sizeMb,
    signingKeyType: 'Android SDK apksigner RSA-2048 (v1 JAR + v2 Signed)',
    publisher: 'TEQVERSE Technologies (teqverse.in)',
    releaseNotes: staticManifest?.releaseNotes || [
      `Full synchronization with TEQVERSE ERP Cloud v${APP_VERSION.versionName}`,
      'Native Android SDK APK compiled from unified canonical source commit',
      'Native Windows x64 NSIS Setup Installer with embedded WinSock2 HTTP/Local State host',
      'Idempotent offline outbox queue and duplicate transaction protection'
    ],
    entitlementRequirement: 'Requires active Premium or Enterprise school subscription on account login.',
    rollbackSupported: true,
    downloadUrl: '/downloads/teqverse-school-erp-release.apk',
    windowsSetupUrl: '/downloads/TEQVERSE_School_ERP_Setup.exe',
    windowsSetupSizeBytes: winSetupStats.sizeBytes,
    windowsSetupSizeMb: winSetupStats.sizeMb,
    windowsSetupSha256: winSetupStats.sha256,
    windowsZipUrl: `/downloads/${winZipFilename}`,
    windowsZipSizeBytes: winZipStats.sizeBytes,
    windowsZipSizeMb: winZipStats.sizeMb,
    windowsZipSha256: winZipStats.sha256,
    sha256: apkStats.sha256,
    sha256Checksum: apkStats.sha256
  });
};

function serveAndroidApk(req: Request, res: Response): void {
  let apkPath: string;
  try {
    apkPath = getFilePath('teqverse-school-erp-release.apk');
  } catch {
    apkPath = path.join(process.cwd(), 'public', 'downloads', 'teqverse-school-erp-release.apk');
  }

  if (!fs.existsSync(apkPath)) {
    // Attempt automatic self-healing build if script exists
    try {
      const scriptPath = path.join(process.cwd(), 'scripts', 'package-android-apk.cjs');
      if (fs.existsSync(scriptPath)) {
        const { execSync } = require('child_process');
        execSync(`node "${scriptPath}"`, { stdio: 'pipe' });
      }
    } catch (e: any) {
      console.warn('[DownloadRoutes] Auto-packaging APK warning:', e.message);
    }
  }

  if (!fs.existsSync(apkPath)) {
    const altPath = path.join(process.cwd(), 'dist', 'downloads', 'teqverse-school-erp-release.apk');
    if (fs.existsSync(altPath)) {
      apkPath = altPath;
    }
  }

  if (!fs.existsSync(apkPath)) {
    // If running in isolated serverless node without bundled APK, redirect to production mirror
    const productionUrl = `${APP_VERSION.productionOrigin}/downloads/teqverse-school-erp-release.apk`;
    if (req.headers.host && !req.headers.host.includes('teqverse-school-management-software.vercel.app')) {
      res.redirect(302, productionUrl);
      return;
    }
    res.status(404).json({ error: 'Android APK artifact not found on server' });
    return;
  }

  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="TEQVERSE_School_ERP_v${APP_VERSION.versionName}.apk"`);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(apkPath);
}

function serveWindowsExe(req: Request, res: Response): void {
  const exePath = getFilePath('TEQVERSE_School_ERP_Setup.exe');
  if (!fs.existsSync(exePath)) {
    res.status(404).json({ error: 'Windows installer artifact not found on server' });
    return;
  }
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', 'attachment; filename="TEQVERSE_School_ERP_Setup.exe"');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(exePath);
}

function serveWindowsZip(req: Request, res: Response): void {
  let zipFilename = `TEQVERSE_School_ERP_v${APP_VERSION.versionName}_Windows_x64.zip`;
  let zipPath = getFilePath(zipFilename);
  if (!fs.existsSync(zipPath)) {
    zipFilename = 'TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip';
    zipPath = getFilePath(zipFilename);
  }
  if (!fs.existsSync(zipPath)) {
    res.status(404).json({ error: 'Windows ZIP artifact not found on server' });
    return;
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(zipPath);
}

router.get('/health', handleHealth);
router.get('/health.json', handleHealth);
router.get('/manifest', handleManifest);
router.get('/release-manifest.json', handleManifest);

router.get('/release-status', (req: Request, res: Response): void => {
  const releaseState = readReleaseState();
  const staticManifest = readStaticManifest();
  res.json({
    appName: APP_VERSION.appName,
    versionName: APP_VERSION.versionName,
    versionCode: APP_VERSION.versionCode,
    apiCompatVersion: APP_VERSION.apiCompatVersion,
    schemaVersion: APP_VERSION.schemaVersion,
    sourceCommit: releaseState?.sourceCommit || staticManifest?.sourceCommit || APP_VERSION.sourceCommit,
    buildTimestamp: releaseState?.buildTimestamp || staticManifest?.buildTimestamp || APP_VERSION.buildTimestamp,
    state: releaseState?.state || staticManifest?.releaseState || 'RELEASED',
    gates: releaseState?.gates || []
  });
});

router.get(['/android', '/teqverse-school-erp-release.apk', '/teqverse-school-erp-release'], serveAndroidApk);
router.get(['/windows', '/TEQVERSE_School_ERP_Setup.exe', '/TEQVERSE_School_ERP.exe'], serveWindowsExe);
router.get(
  [
    '/windows-zip',
    '/TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip',
    '/TEQVERSE_School_ERP_v1.0.1_Windows_x64.zip',
    `/TEQVERSE_School_ERP_v${APP_VERSION.versionName}_Windows_x64.zip`
  ],
  serveWindowsZip
);

router.get('/:filename', (req: Request, res: Response, next) => {
  const filename = req.params.filename;
  if (filename === 'teqverse-school-erp-release.apk' || filename === 'android') {
    return serveAndroidApk(req, res);
  }
  if (filename === 'TEQVERSE_School_ERP_Setup.exe' || filename === 'TEQVERSE_School_ERP.exe' || filename === 'windows') {
    return serveWindowsExe(req, res);
  }
  if (filename.endsWith('.zip')) {
    return serveWindowsZip(req, res);
  }
  if (filename === 'health.json' || filename === 'health') {
    return handleHealth(req, res);
  }
  if (filename === 'release-manifest.json' || filename === 'manifest') {
    return handleManifest(req, res);
  }
  try {
    const filePath = getFilePath(filename);
    if (fs.existsSync(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.sendFile(filePath);
    }
  } catch {
    // Next
  }
  next();
});

export default router;
