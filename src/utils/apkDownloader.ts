/**
 * TEQVERSE School Management ERP — Android APK In-Browser Downloader
 * Downloads the full ~18.2 MB Android APK directly inside the authenticated browser session
 * to prevent Android System Download Manager from dropping session cookies or receiving 11 KB 403 error pages.
 */

export interface ApkDownloadProgress {
  percent: number;
  loadedMb: string;
  totalMb: string;
}

export function triggerBlobDownload(blob: Blob, filename = 'TEQVERSE_School_ERP_v1.0.apk') {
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
  '/downloads/teqverse-school-erp-release.apk',
  '/api/downloads/android'
];

export async function downloadAndroidApkWithProgress(
  onProgress?: (p: ApkDownloadProgress) => void
): Promise<{ success: boolean; sizeBytes: number; error?: string }> {
  try {
    let response: Response | null = null;
    let lastErrorStatus: string | null = null;

    for (const candidateUrl of CANDIDATE_APK_URLS) {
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
    const contentLength = rawLength && rawLength > 0 ? rawLength : 19047445;
    const totalMb = (contentLength / (1024 * 1024)).toFixed(1);

    const reader = response.body?.getReader();
    if (!reader) {
      const blob = await response.blob();
      if (blob.size < 50000) {
        throw new Error(`Downloaded file is only ${(blob.size / 1024).toFixed(1)} KB (package may still be building).`);
      }
      triggerBlobDownload(blob);
      return { success: true, sizeBytes: blob.size };
    }

    let receivedLength = 0;
    const chunks: Uint8Array[] = [];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      chunks.push(value);
      receivedLength += value.length;

      if (onProgress) {
        const percent = Math.min(100, Math.round((receivedLength / contentLength) * 100));
        const loadedMb = (receivedLength / (1024 * 1024)).toFixed(1);
        onProgress({ percent, loadedMb, totalMb });
      }
    }

    const completeBlob = new Blob(chunks as any[], { type: 'application/vnd.android.package-archive' });

    if (completeBlob.size < 500000) {
      throw new Error(`Downloaded package is unexpectedly small (${(completeBlob.size / 1024).toFixed(1)} KB). Expected complete APK package.`);
    }

    triggerBlobDownload(completeBlob);
    return { success: true, sizeBytes: completeBlob.size };
  } catch (err: any) {
    console.error('[APK Download Error]:', err);
    return { success: false, sizeBytes: 0, error: err.message || 'Download failed' };
  }
}
