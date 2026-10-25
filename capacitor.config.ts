import type { CapacitorConfig } from '@capacitor/cli';

/**
 * TEQVERSE School Management ERP — Android Capacitor Configuration
 * Connects the Android APK client to the authoritative cloud backend and central database.
 * Supports private enterprise side-load APK distribution without Google Play Store publication.
 */
const config: CapacitorConfig = {
  appId: 'in.teqverse.erp',
  appName: 'TEQVERSE School ERP',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true
  },
  android: {
    allowMixedContent: true,
    captureInput: true,
    webContentsDebuggingEnabled: false
  },
  plugins: {
    CapacitorHttp: {
      enabled: true
    },
    Camera: {
      CameraUsageDescription: 'TEQVERSE ERP needs camera access for document OCR scanning and QR code attendance verification.',
      NSPhotoLibraryUsageDescription: 'TEQVERSE ERP accesses your photo library to attach student documents and report cards.'
    }
  }
};

export default config;
