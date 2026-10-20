import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

const router = Router();

const ALLOWED_ARTIFACTS = new Set([
  'teqverse-school-erp-release.apk',
  'TEQVERSE_School_ERP_Setup.exe',
  'TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip'
]);

const getFilePath = (filename: string): string => {
  const safeName = path.basename(filename);
  if (!ALLOWED_ARTIFACTS.has(safeName)) {
    throw new Error('Invalid artifact filename');
  }
  const publicPath = path.join(process.cwd(), 'public', 'downloads', safeName);
  if (fs.existsSync(publicPath)) return publicPath;
  const distPath = path.join(process.cwd(), 'dist', 'downloads', safeName);
  if (fs.existsSync(distPath)) return distPath;
  return publicPath;
};

function getArtifactStats(filename: string) {
  const filePath = getFilePath(filename);
  if (!fs.existsSync(filePath)) {
    return {
      available: false,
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
  return {
    available: true,
    filename,
    sizeBytes,
    sizeMb,
    sha256
  };
}

router.get('/health', (req: Request, res: Response): void => {
  const apkStats = getArtifactStats('teqverse-school-erp-release.apk');
  const winSetupStats = getArtifactStats('TEQVERSE_School_ERP_Setup.exe');
  const winZipStats = getArtifactStats('TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip');

  res.json({
    status: 'online',
    service: 'TEQVERSE Release Artifacts & Downloads API',
    version: '1.0.0',
    androidApkAvailable: apkStats.available,
    windowsSetupAvailable: winSetupStats.available,
    windowsZipAvailable: winZipStats.available,
    downloadUrl: '/downloads/teqverse-school-erp-release.apk',
    androidApk: {
      ...apkStats,
      version: '1.0.0',
      downloadUrl: '/downloads/teqverse-school-erp-release.apk'
    },
    windowsPackage: {
      ...winSetupStats,
      downloadUrl: '/downloads/TEQVERSE_School_ERP_Setup.exe'
    },
    windowsZipPackage: {
      ...winZipStats,
      downloadUrl: '/downloads/TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip'
    },
    timestamp: new Date().toISOString()
  });
});

router.get('/manifest', (req: Request, res: Response): void => {
  const apkStats = getArtifactStats('teqverse-school-erp-release.apk');
  const winSetupStats = getArtifactStats('TEQVERSE_School_ERP_Setup.exe');
  const winZipStats = getArtifactStats('TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip');

  res.json({
    appName: 'TEQVERSE School Management ERP',
    appId: 'in.teqverse.erp',
    versionCode: 100,
    versionName: '1.0.0',
    minSupportedVersionCode: 90,
    forceUpdate: false,
    fileSizeBytes: apkStats.sizeBytes,
    fileSizeMb: apkStats.sizeMb,
    releaseNotes: 'TEQVERSE ERP Production Release with Native Android SDK APK, NSIS Windows Setup, Offline-First Sync & Neon PostgreSQL.',
    downloadUrl: '/downloads/teqverse-school-erp-release.apk',
    windowsSetupUrl: '/downloads/TEQVERSE_School_ERP_Setup.exe',
    windowsSetupSizeBytes: winSetupStats.sizeBytes,
    windowsSetupSha256: winSetupStats.sha256,
    windowsZipUrl: '/downloads/TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip',
    windowsZipSizeBytes: winZipStats.sizeBytes,
    windowsZipSha256: winZipStats.sha256,
    sha256: apkStats.sha256,
    sha256Checksum: apkStats.sha256
  });
});

router.get('/android', (req: Request, res: Response): void => {
  const apkPath = getFilePath('teqverse-school-erp-release.apk');
  if (!fs.existsSync(apkPath)) {
    res.status(404).json({ error: 'Android APK artifact not found on server' });
    return;
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="TEQVERSE_School_ERP_v1.0.apk"');
  res.sendFile(apkPath);
});

router.get('/windows', (req: Request, res: Response): void => {
  const exePath = getFilePath('TEQVERSE_School_ERP_Setup.exe');
  if (!fs.existsSync(exePath)) {
    res.status(404).json({ error: 'Windows installer artifact not found on server' });
    return;
  }
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', 'attachment; filename="TEQVERSE_School_ERP_Setup.exe"');
  res.sendFile(exePath);
});

router.get('/windows-zip', (req: Request, res: Response): void => {
  const zipPath = getFilePath('TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip');
  if (!fs.existsSync(zipPath)) {
    res.status(404).json({ error: 'Windows ZIP artifact not found on server' });
    return;
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip"');
  res.sendFile(zipPath);
});

export default router;
