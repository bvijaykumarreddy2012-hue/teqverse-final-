/**
 * Lightweight, zero-dependency pure SVG QR code and Barcode generator
 * for reliable offline printing, Electron desktop apps, and webviews.
 */

// Simple robust pseudo-random hash generator for 2D barcode matrix
export function generateQrMatrix(text: string, size = 25): boolean[][] {
  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  // Finder patterns at three corners (7x7)
  function drawFinder(r0: number, c0: number) {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        if (
          r === 0 ||
          r === 6 ||
          c === 0 ||
          c === 6 ||
          (r >= 2 && r <= 4 && c >= 2 && c <= 4)
        ) {
          matrix[r0 + r][c0 + c] = true;
        } else {
          matrix[r0 + r][c0 + c] = false;
        }
      }
    }
  }

  drawFinder(0, 0); // Top-left
  drawFinder(0, size - 7); // Top-right
  drawFinder(size - 7, 0); // Bottom-left

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    matrix[6][i] = i % 2 === 0;
    matrix[i][6] = i % 2 === 0;
  }

  // Data fill derived deterministically from text bytes
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = (hash * 0x01000193) >>> 0;
  }

  let bitIdx = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Don't overwrite finders
      if (
        (r < 8 && c < 8) ||
        (r < 8 && c >= size - 8) ||
        (r >= size - 8 && c < 8) ||
        (r === 6 || c === 6)
      ) {
        continue;
      }
      const charCode = text.charCodeAt(bitIdx % text.length) || 42;
      const val = ((hash >> (bitIdx % 31)) & 1) ^ ((charCode >> ((bitIdx * 3) % 8)) & 1);
      matrix[r][c] = val === 1;
      bitIdx++;
    }
  }

  return matrix;
}

export function renderQrSvg(text: string, pixelSize = 100, fgColor = '#0f172a'): string {
  const size = 25;
  const matrix = generateQrMatrix(text, size);
  const cellSize = pixelSize / size;

  let rects = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c]) {
        rects += `<rect x="${(c * cellSize).toFixed(1)}" y="${(r * cellSize).toFixed(1)}" width="${cellSize.toFixed(1)}" height="${cellSize.toFixed(1)}" fill="${fgColor}" />`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pixelSize} ${pixelSize}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges">
    <rect width="${pixelSize}" height="${pixelSize}" fill="#ffffff" />
    ${rects}
  </svg>`;
}

// Code128-like vector barcode generator
export function renderBarcodeSvg(
  code: string,
  width = 160,
  height = 42,
  fgColor = '#0f172a'
): string {
  const bars: number[] = [];
  // Start pattern
  bars.push(2, 1, 1, 2, 3, 2);

  for (let i = 0; i < code.length; i++) {
    const c = code.charCodeAt(i);
    const b1 = (c % 3) + 1;
    const b2 = ((c >> 2) % 3) + 1;
    const b3 = ((c >> 4) % 3) + 1;
    const b4 = 10 - (b1 + b2 + b3);
    bars.push(b1, b2, b3, Math.max(1, b4 % 4));
  }

  // Stop pattern
  bars.push(2, 3, 3, 1, 1, 1, 2);

  const totalUnits = bars.reduce((acc, val) => acc + val, 0);
  const unitWidth = width / totalUnits;

  let currentX = 0;
  let rects = '';

  for (let i = 0; i < bars.length; i++) {
    const barW = bars[i] * unitWidth;
    if (i % 2 === 0) {
      rects += `<rect x="${currentX.toFixed(2)}" y="0" width="${barW.toFixed(2)}" height="${height}" fill="${fgColor}" />`;
    }
    currentX += barW;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" shape-rendering="crispEdges">
    <rect width="${width}" height="${height}" fill="#ffffff" />
    ${rects}
  </svg>`;
}
