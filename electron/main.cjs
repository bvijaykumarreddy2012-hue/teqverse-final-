const { app, BrowserWindow, Menu, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

let mainWindow = null;

// Generate stable local machine hardware signature
function getLocalHardwareFingerprint() {
  try {
    const interfaces = os.networkInterfaces();
    const macs = [];
    for (const key of Object.keys(interfaces)) {
      for (const iface of interfaces[key] || []) {
        if (!iface.internal && iface.mac && iface.mac !== '00:00:00:00:00:00') {
          macs.push(iface.mac);
        }
      }
    }
    const seed = [
      os.hostname(),
      os.platform(),
      os.arch(),
      macs.sort().join(','),
      os.cpus()[0]?.model || ''
    ].join('|');

    return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 16).toUpperCase();
  } catch {
    return 'STANDARD-HARDWARE-MID';
  }
}

// Secure IPC Handlers
ipcMain.handle('get-machine-id', async () => {
  return getLocalHardwareFingerprint();
});

ipcMain.handle('open-external-url', async (event, url) => {
  if (typeof url === 'string' && (url.startsWith('https://teqverse.in') || url.startsWith('mailto:') || url.startsWith('tel:'))) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'public', 'School_ERP.ico');

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 850,
    minWidth: 1024,
    minHeight: 700,
    title: 'TEQVERSE School Management ERP - Commercial Enterprise Edition',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true
    },
    backgroundColor: '#020617',
    show: false
  });

  // Remove default menu bar for crisp modern native app feel
  Menu.setApplicationMenu(null);

  // Security: Prevent arbitrary navigation away from app
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    const parsed = new URL(navigationUrl);
    if (parsed.protocol !== 'file:' && !parsed.hostname.includes('localhost') && !parsed.hostname.includes('127.0.0.1')) {
      event.preventDefault();
      if (navigationUrl.startsWith('https://teqverse.in')) {
        shell.openExternal(navigationUrl);
      }
    }
  });

  // Security: Prevent new windows from opening arbitrarily
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://teqverse.in')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');

  if (fs.existsSync(distIndex)) {
    mainWindow.loadFile(distIndex);
  } else {
    // In dev mode, load local dev server
    mainWindow.loadURL('http://localhost:3000');
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Single instance lock to prevent duplicate apps
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(createWindow);

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}
