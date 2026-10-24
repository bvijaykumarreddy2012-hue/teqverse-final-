const fs = require('fs');
const path = require('path');
const { Jimp } = require('jimp');

async function generateAndroidBranding() {
  console.log('================================================================');
  console.log('  TEQVERSE School ERP — Android Native Branding Generator       ');
  console.log('================================================================');

  const rootDir = path.join(__dirname, '..');
  const logoWhitePath = path.join(rootDir, 'public', 'logo-white.png');
  const resDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'res');

  if (!fs.existsSync(logoWhitePath)) {
    throw new Error('Official logo not found at: ' + logoWhitePath);
  }

  const logoWhite = await Jimp.read(logoWhitePath);
  console.log(`Loaded official logo-white.png (${logoWhite.bitmap.width}x${logoWhite.bitmap.height})`);

  // Brand background color (TEQVERSE corporate dark navy: #030d1d)
  const BRAND_BG = 0x030d1dff;

  // Density specifications for Android icons
  const iconDensities = [
    { dir: 'mipmap-mdpi', size: 48, fgSize: 108 },
    { dir: 'mipmap-hdpi', size: 72, fgSize: 162 },
    { dir: 'mipmap-xhdpi', size: 96, fgSize: 216 },
    { dir: 'mipmap-xxhdpi', size: 144, fgSize: 324 },
    { dir: 'mipmap-xxxhdpi', size: 192, fgSize: 432 }
  ];

  // 1. Update ic_launcher_background.xml
  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#030d1d</color>\n</resources>\n',
    'utf-8'
  );
  console.log('Updated values/ic_launcher_background.xml to TEQVERSE brand navy (#030d1d)');

  // Remove conflicting placeholder vector drawables if present
  const obsoleteDrawables = [
    path.join(resDir, 'drawable', 'ic_launcher_background.xml'),
    path.join(resDir, 'drawable-v24', 'ic_launcher_foreground.xml')
  ];
  for (const obsolete of obsoleteDrawables) {
    if (fs.existsSync(obsolete)) {
      fs.unlinkSync(obsolete);
      console.log('Removed placeholder vector drawable:', path.relative(rootDir, obsolete));
    }
  }

  // 2. Generate Mipmap Icons
  for (const { dir, size, fgSize } of iconDensities) {
    const targetDir = path.join(resDir, dir);
    fs.mkdirSync(targetDir, { recursive: true });

    // A. Legacy Full Square Launcher Icon (size x size)
    const legacyIcon = new Jimp({ width: size, height: size, color: BRAND_BG });
    const logoLegacy = logoWhite.clone();
    logoLegacy.resize({ w: Math.round(size * 0.88) });
    const legX = Math.round((size - logoLegacy.bitmap.width) / 2);
    const legY = Math.round((size - logoLegacy.bitmap.height) / 2);
    legacyIcon.composite(logoLegacy, legX, legY);
    await legacyIcon.write(path.join(targetDir, 'ic_launcher.png'));

    // B. Legacy Round Launcher Icon (size x size with circular crop)
    const roundIcon = new Jimp({ width: size, height: size, color: 0x00000000 });
    const center = size / 2;
    const radius = size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - center;
        const dy = y - center;
        if (dx * dx + dy * dy <= radius * radius) {
          roundIcon.setPixelColor(BRAND_BG, x, y);
        }
      }
    }
    const logoRound = logoWhite.clone();
    logoRound.resize({ w: Math.round(size * 0.72) });
    const rndX = Math.round((size - logoRound.bitmap.width) / 2);
    const rndY = Math.round((size - logoRound.bitmap.height) / 2);
    roundIcon.composite(logoRound, rndX, rndY);
    await roundIcon.write(path.join(targetDir, 'ic_launcher_round.png'));

    // C. Adaptive Icon Foreground (fgSize x fgSize with brand dark navy background for guaranteed contrast)
    // Safe zone is inner 66% (72dp of 108dp)
    const fgIcon = new Jimp({ width: fgSize, height: fgSize, color: BRAND_BG });
    const logoFg = logoWhite.clone();
    logoFg.resize({ w: Math.round(fgSize * 0.65) });
    const fgX = Math.round((fgSize - logoFg.bitmap.width) / 2);
    const fgY = Math.round((fgSize - logoFg.bitmap.height) / 2);
    fgIcon.composite(logoFg, fgX, fgY);
    await fgIcon.write(path.join(targetDir, 'ic_launcher_foreground.png'));

    console.log(`Generated ${dir} icons: launcher (${size}x${size}), round (${size}x${size}), foreground (${fgSize}x${fgSize})`);
  }

  // 3. Generate Portrait & Landscape Splash Screens
  const splashScreens = [
    { dir: 'drawable', file: 'splash.png', w: 480, h: 320 },
    { dir: 'drawable-port-mdpi', file: 'splash.png', w: 320, h: 480 },
    { dir: 'drawable-port-hdpi', file: 'splash.png', w: 480, h: 800 },
    { dir: 'drawable-port-xhdpi', file: 'splash.png', w: 720, h: 1280 },
    { dir: 'drawable-port-xxhdpi', file: 'splash.png', w: 960, h: 1600 },
    { dir: 'drawable-port-xxxhdpi', file: 'splash.png', w: 1280, h: 1920 },
    { dir: 'drawable-land-mdpi', file: 'splash.png', w: 480, h: 320 },
    { dir: 'drawable-land-hdpi', file: 'splash.png', w: 800, h: 480 },
    { dir: 'drawable-land-xhdpi', file: 'splash.png', w: 1280, h: 720 },
    { dir: 'drawable-land-xxhdpi', file: 'splash.png', w: 1600, h: 960 },
    { dir: 'drawable-land-xxxhdpi', file: 'splash.png', w: 1920, h: 1280 }
  ];

  for (const { dir, file, w, h } of splashScreens) {
    const splashDir = path.join(resDir, dir);
    fs.mkdirSync(splashDir, { recursive: true });

    const splash = new Jimp({ width: w, height: h, color: BRAND_BG });

    // Radial glow highlight at center
    const maxDim = Math.max(w, h);
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const dx = (x - w / 2) / (w / 2);
        const dy = (y - h / 2) / (h / 2);
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 1.0) {
          const glow = (1 - dist) * 0.4;
          const r = Math.round(3 + 8 * glow);
          const g = Math.round(13 + 28 * glow);
          const b = Math.round(29 + 60 * glow);
          const hex = (r << 24) | (g << 16) | (b << 8) | 0xff;
          splash.setPixelColor(hex >>> 0, x, y);
          if (x + 1 < w) splash.setPixelColor(hex >>> 0, x + 1, y);
          if (y + 1 < h) splash.setPixelColor(hex >>> 0, x, y + 1);
          if (x + 1 < w && y + 1 < h) splash.setPixelColor(hex >>> 0, x + 1, y + 1);
        }
      }
    }

    const minDim = Math.min(w, h);
    const targetW = Math.min(Math.round(minDim * 0.72), 700);
    const logoSplash = logoWhite.clone();
    logoSplash.resize({ w: targetW });

    const sX = Math.round((w - logoSplash.bitmap.width) / 2);
    const sY = Math.round((h - logoSplash.bitmap.height) / 2);
    splash.composite(logoSplash, sX, sY);

    await splash.write(path.join(splashDir, file));
    console.log(`Generated splash: ${dir}/${file} (${w}x${h})`);
  }

  console.log('\nSUCCESS: All native Android TEQVERSE branding assets generated!');
}

generateAndroidBranding().catch(err => {
  console.error('Failed to generate Android branding:', err);
  process.exit(1);
});
