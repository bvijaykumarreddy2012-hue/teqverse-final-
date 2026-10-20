const fs = require('fs');
const path = require('path');
const { Jimp } = require('jimp');

async function generateAssets() {
  console.log('Starting OG preview and icon generation with company logo...');

  const logoWhitePath = path.join(__dirname, '../public/logo-white.png');
  const logoWhite = await Jimp.read(logoWhitePath);
  console.log(`Loaded logo-white.png: ${logoWhite.bitmap.width}x${logoWhite.bitmap.height}`);

  // 1. Create OG Image (1200x630) for Social Media Link Previews
  const ogWidth = 1200;
  const ogHeight = 630;
  const ogImage = new Jimp({ width: ogWidth, height: ogHeight, color: 0x030d1dff });

  // Add subtle gradient/vignette background
  for (let y = 0; y < ogHeight; y++) {
    for (let x = 0; x < ogWidth; x++) {
      // Calculate distance from center (normalized 0 to 1)
      const dx = (x - ogWidth / 2) / (ogWidth / 2);
      const dy = (y - ogHeight / 2) / (ogHeight / 2);
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Radial glow effect: Center is #061e3f, outer edge is #020713
      const glow = Math.max(0, 1 - dist * 0.95);
      const r = Math.round(2 + 8 * glow);
      const g = Math.round(7 + 24 * glow);
      const b = Math.round(19 + 48 * glow);
      const hex = (r << 24) | (g << 16) | (b << 8) | 0xff;
      ogImage.setPixelColor(hex >>> 0, x, y);
    }
  }

  // Scale white company logo to fit nicely in the center (width ~820px)
  const targetLogoWidth = 840;
  const logoScaled = logoWhite.clone();
  logoScaled.resize({ w: targetLogoWidth });

  const logoX = Math.round((ogWidth - logoScaled.bitmap.width) / 2);
  const logoY = Math.round((ogHeight - logoScaled.bitmap.height) / 2) - 15;

  ogImage.composite(logoScaled, logoX, logoY);

  const ogOutputPath = path.join(__dirname, '../public/og-image.png');
  await ogImage.write(ogOutputPath);
  console.log('Saved public/og-image.png (1200x630)');

  // Also save og-preview.png as alias
  const ogPreviewPath = path.join(__dirname, '../public/og-preview.png');
  await ogImage.write(ogPreviewPath);
  console.log('Saved public/og-preview.png (1200x630)');

  // 2. Generate Square App Icons (pwa-512x512, pwa-192x192, apple-touch-icon, School_ERP.png)
  async function createSquareIcon(size, filename) {
    const icon = new Jimp({ width: size, height: size, color: 0x030d1dff });
    
    // Radial gradient
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x - size / 2) / (size / 2);
        const dy = (y - size / 2) / (size / 2);
        const dist = Math.sqrt(dx * dx + dy * dy);
        const glow = Math.max(0, 1 - dist * 0.9);
        const r = Math.round(2 + 8 * glow);
        const g = Math.round(8 + 26 * glow);
        const b = Math.round(20 + 52 * glow);
        const hex = (r << 24) | (g << 16) | (b << 8) | 0xff;
        icon.setPixelColor(hex >>> 0, x, y);
      }
    }

    const targetWidth = Math.round(size * 0.84);
    const scaledLogo = logoWhite.clone();
    scaledLogo.resize({ w: targetWidth });

    const posX = Math.round((size - scaledLogo.bitmap.width) / 2);
    const posY = Math.round((size - scaledLogo.bitmap.height) / 2);

    icon.composite(scaledLogo, posX, posY);

    const outPath = path.join(__dirname, `../public/${filename}`);
    await icon.write(outPath);
    console.log(`Saved public/${filename} (${size}x${size})`);
  }

  await createSquareIcon(512, 'pwa-512x512.png');
  await createSquareIcon(512, 'pwa-maskable-512x512.png');
  await createSquareIcon(192, 'pwa-192x192.png');
  await createSquareIcon(180, 'apple-touch-icon.png');
  await createSquareIcon(512, 'School_ERP.png');

  console.log('All company logo site preview and icon assets generated successfully!');
}

generateAssets().catch(err => {
  console.error('Error generating assets:', err);
  process.exit(1);
});
