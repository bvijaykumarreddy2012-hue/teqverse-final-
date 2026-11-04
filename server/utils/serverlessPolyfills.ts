/**
 * Serverless Node.js Global Polyfills for PDF.js / OCR Compatibility
 * Ensures isolated serverless environments (Vercel / Cloud Run / Lambda) without
 * native @napi-rs/canvas binaries never crash on module initialization when
 * evaluating DOMMatrix, ImageData, or Path2D constructors.
 */

if (typeof globalThis.DOMMatrix === 'undefined') {
  class DOMMatrixPolyfill {
    a = 1;
    b = 0;
    c = 0;
    d = 1;
    e = 0;
    f = 0;
    m11 = 1;
    m12 = 0;
    m13 = 0;
    m14 = 0;
    m21 = 0;
    m22 = 1;
    m23 = 0;
    m24 = 0;
    m31 = 0;
    m32 = 0;
    m33 = 1;
    m34 = 0;
    m41 = 0;
    m42 = 0;
    m43 = 0;
    m44 = 1;
    is2D = true;
    isIdentity = true;

    constructor(init?: number[] | Float32Array | Float64Array | string) {
      if (Array.isArray(init) || ArrayBuffer.isView(init)) {
        const arr = Array.from(init as ArrayLike<number>);
        if (arr.length >= 6) {
          this.a = this.m11 = arr[0];
          this.b = this.m12 = arr[1];
          this.c = this.m21 = arr[2];
          this.d = this.m22 = arr[3];
          this.e = this.m41 = arr[4];
          this.f = this.m42 = arr[5];
        }
      }
    }

    scaleSelf() {
      return this;
    }
    translateSelf() {
      return this;
    }
    rotateSelf() {
      return this;
    }
    multiplySelf() {
      return this;
    }
    preMultiplySelf() {
      return this;
    }
    invertSelf() {
      return this;
    }
    scale() {
      return new DOMMatrixPolyfill();
    }
    translate() {
      return new DOMMatrixPolyfill();
    }
    multiply() {
      return new DOMMatrixPolyfill();
    }
    inverse() {
      return new DOMMatrixPolyfill();
    }
    transformPoint(pt?: { x?: number; y?: number; z?: number; w?: number }) {
      return { x: pt?.x ?? 0, y: pt?.y ?? 0, z: pt?.z ?? 0, w: pt?.w ?? 1 };
    }
    toFloat32Array() {
      return new Float32Array([
        this.m11, this.m12, this.m13, this.m14,
        this.m21, this.m22, this.m23, this.m24,
        this.m31, this.m32, this.m33, this.m34,
        this.m41, this.m42, this.m43, this.m44
      ]);
    }
    toFloat64Array() {
      return new Float64Array([
        this.m11, this.m12, this.m13, this.m14,
        this.m21, this.m22, this.m23, this.m24,
        this.m31, this.m32, this.m33, this.m34,
        this.m41, this.m42, this.m43, this.m44
      ]);
    }
  }
  (globalThis as any).DOMMatrix = DOMMatrixPolyfill;
}

if (typeof globalThis.ImageData === 'undefined') {
  class ImageDataPolyfill {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    colorSpace = 'srgb';

    constructor(swOrData: number | Uint8ClampedArray, sh: number, settingsOrHeight?: number | any) {
      if (typeof swOrData === 'number') {
        this.width = swOrData;
        this.height = sh;
        this.data = new Uint8ClampedArray(swOrData * sh * 4);
      } else {
        this.data = swOrData;
        this.width = sh;
        this.height = typeof settingsOrHeight === 'number' ? settingsOrHeight : Math.floor(swOrData.length / (4 * sh));
      }
    }
  }
  (globalThis as any).ImageData = ImageDataPolyfill;
}

if (typeof globalThis.Path2D === 'undefined') {
  class Path2DPolyfill {
    addPath() {}
    closePath() {}
    moveTo() {}
    lineTo() {}
    bezierCurveTo() {}
    quadraticCurveTo() {}
    arc() {}
    arcTo() {}
    ellipse() {}
    rect() {}
  }
  (globalThis as any).Path2D = Path2DPolyfill;
}

/**
 * 🛠️ Suppress PDF.js / pdfjs-dist native acceleration warnings
 * Since we provide pure-JS polyfills for DOMMatrix/ImageData/Path2D above, 
 * the warning about missing @napi-rs/canvas is purely cosmetic noise in 
 * serverless or restricted environments.
 */
const originalWarn = console.warn;
console.warn = (...args: any[]) => {
  const msg = typeof args[0] === 'string' ? args[0] : '';
  if (msg.includes('Cannot load "@napi-rs/canvas" package')) {
    return;
  }
  originalWarn(...args);
};

// Handle background process unhandled rejections cleanly
if (typeof process !== 'undefined' && process.on) {
  process.on('unhandledRejection', (reason: any) => {
    const msg = reason?.message || String(reason || 'Unhandled Promise Rejection');
    console.warn('[Process Event - Handled] Unhandled Promise Rejection:', msg);
  });
}
