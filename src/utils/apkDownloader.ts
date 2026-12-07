/**
 * TEQVERSE School Management ERP — Android APK In-Browser Downloader
 * Streams the genuine Android APK binary directly inside the browser session,
 * verifies ZIP/APK magic header (PK\x03\x04), and validates SHA-256 integrity.
 */
import { calculateSha256Buffer } from '../services/appUpdateService';
import { APP_VERSION } from '../version';

export interface ApkDownloadProgress {
  percent: number;
  loadedMb: string;
  totalMb: string;
}

export interface ApkDownloadOptions {
  downloadUrl?: string;
  expectedSha256?: string;
  expectedSizeBytes?: number;
  versionName?: string;
}

export function triggerBlobDownload(blob: Blob, filename = 'TEQVERSE_School_ERP_v1.0.0.apk') {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  }, 2000);
}

const CANDIDATE_APK_URLS = [
  '/api/downloads/android',
  '/downloads/teqverse-school-erp-release.apk',
  '/api/downloads/teqverse-school-erp-release.apk'
];

function hasValidZipApkMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  return (
    bytes[0] === 0x50 && // 'P'
    bytes[1] === 0x4b && // 'K'
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

export async function verifyApkDownloadIntegrity(
  buffer: ArrayBuffer,
  expectedSha256: string,
  expectedSizeBytes?: number
): Promise<string> {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 500000) {
    throw new Error('Downloaded package is unexpectedly small. Expected a valid signed APK package.');
  }
  if (!hasValidZipApkMagicBytes(bytes)) {
    throw new Error('Downloaded file failed binary APK signature check (missing PK\\x03\\x04 archive header).');
  }

  const expected = String(expectedSha256 || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expected)) {
    throw new Error('The release manifest does not contain a valid SHA-256 checksum. Download blocked.');
  }
  if (expectedSizeBytes && bytes.byteLength !== expectedSizeBytes) {
    throw new Error(
      `APK size verification failed. Expected ${expectedSizeBytes} bytes but received ${bytes.byteLength} bytes.`
    );
  }

  const actual = await calculateSha256Buffer(buffer);
  if (!actual) {
    throw new Error('This device cannot calculate SHA-256. The APK cannot be verified safely.');
  }
  if (actual.toLowerCase() !== expected) {
    throw new Error(
      `APK SHA-256 verification failed. Expected ${expected.slice(0, 12)}… but received ${actual.slice(0, 12)}…`
    );
  }
  return actual;
}

export async function downloadAndroidApkWithProgress(
  onProgress?: (p: ApkDownloadProgress) => void,
  options: ApkDownloadOptions = {}
): Promise<{ success: boolean; sizeBytes: number; sha256?: string; error?: string }> {
  try {
    let response: Response | null = null;
    let lastErrorStatus: string | null = null;

    const candidateUrls = Array.from(
      new Set([options.downloadUrl?.trim(), ...CANDIDATE_APK_URLS].filter((url): url is string => Boolean(url)))
    );

    for (const candidateUrl of candidateUrls) {
      try {
        const res = await fetch(candidateUrl, {
          credentials: 'same-origin',
          headers: {
            Accept: 'application/vnd.android.package-archive, application/octet-stream, */*'
          }
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && !ct.includes('text/html') && !ct.includes('application/json')) {
          response = res;
          break;
        } else {
          lastErrorStatus = `HTTP ${res.status}${res.statusText ? ` (${res.statusText})` : ''}`;
        }
      } catch (err: any) {
        lastErrorStatus = err?.message || 'Network request failed';
      }
    }

    if (!response || !response.ok) {
      throw new Error(`APK download failed: ${lastErrorStatus || 'Artifact endpoint unreachable'}`);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      throw new Error('Received non-binary response instead of APK package.');
    }

    const rawLength = Number(response.headers.get('content-length'));
    const contentLength =
      rawLength && rawLength > 0
        ? rawLength
        : options.expectedSizeBytes && options.expectedSizeBytes > 0
        ? options.expectedSizeBytes
        : 0;
    const totalMb = (contentLength / (1024 * 1024)).toFixed(2);
    const downloadFilename = `TEQVERSE_School_ERP_v${options.versionName || '1.0.0'}.apk`;

    const reader = response.body?.getReader();
    let completeBuffer: ArrayBuffer;

    if (!reader) {
      const blob = await response.blob();
      completeBuffer = await blob.arrayBuffer();
    } else {
      let receivedLength = 0;
      const chunks: Uint8Array[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        chunks.push(value);
        receivedLength += value.length;

        if (onProgress) {
          const percent = Math.min(100, Math.round((receivedLength / contentLength) * 100));
          const loadedMb = (receivedLength / (1024 * 1024)).toFixed(2);
          onProgress({ percent, loadedMb, totalMb });
        }
      }

      const merged = new Uint8Array(receivedLength);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      completeBuffer = merged.buffer;
    }

    const byteView = new Uint8Array(completeBuffer);
    const actualSha256 = await verifyApkDownloadIntegrity(
      completeBuffer,
      options.expectedSha256 || '',
      options.expectedSizeBytes
    );

    const completeBlob = new Blob([completeBuffer], { type: 'application/vnd.android.package-archive' });
    triggerBlobDownload(completeBlob, downloadFilename);
    return {
      success: true,
      sizeBytes: byteView.byteLength,
      sha256: actualSha256 || options.expectedSha256
    };
  } catch (err: any) {
    console.error('[APK Download Error]:', err);
    return { success: false, sizeBytes: 0, error: err.message || 'Download failed' };
  }
}
