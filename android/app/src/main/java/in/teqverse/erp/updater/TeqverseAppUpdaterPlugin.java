package in.teqverse.erp.updater;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

/**
 * TEQVERSE School ERP — Native Android In-Place APK Updater Plugin
 *
 * Enables seamless in-place APK upgrades from Settings -> App Information -> Check for Updates
 * without requiring users to uninstall the existing application.
 *
 * Security Guarantees:
 * 1. Enforces HTTPS download URLs (only permitting loopback during local emulator testing).
 * 2. Requires a valid 64-character SHA-256 checksum and verifies the downloaded binary before install.
 * 3. Verifies the downloaded APK's packageName strictly matches in.teqverse.erp and prevents downgrade.
 * 4. Delegates installation to the official Android Package Installer via FileProvider so Android
 *    cryptographically verifies the signing certificate matches the installed app before updating.
 */
@CapacitorPlugin(name = "TeqverseAppUpdater")
public class TeqverseAppUpdaterPlugin extends Plugin {

    private static final Pattern SHA256_HEX_PATTERN = Pattern.compile("^[0-9a-fA-F]{64}$");
    private static final String UPDATES_SUBDIR = "updates";
    private static final String UPDATE_APK_FILENAME = "teqverse-erp-update.apk";
    private static final int CONNECT_TIMEOUT_MS = 20000;
    private static final int READ_TIMEOUT_MS = 60000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getInstalledAppInfo(PluginCall call) {
        try {
            Context context = getContext();
            PackageManager pm = context.getPackageManager();
            PackageInfo pInfo = pm.getPackageInfo(context.getPackageName(), 0);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pInfo.getLongVersionCode()
                : pInfo.versionCode;
            boolean canInstall = Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                || pm.canRequestPackageInstalls();

            JSObject result = new JSObject();
            result.put("packageName", context.getPackageName());
            result.put("versionName", pInfo.versionName != null ? pInfo.versionName : "1.0.0");
            result.put("versionCode", versionCode);
            result.put("canRequestPackageInstalls", canInstall);
            result.put("sdkInt", Build.VERSION.SDK_INT);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Unable to inspect installed application version: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Context context = getContext();
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + context.getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            }
            JSObject result = new JSObject();
            result.put("opened", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Unable to open install unknown apps permission settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        final String downloadUrl = call.getString("downloadUrl", "").trim();
        final String expectedSha256 = call.getString("expectedSha256", "").trim().toLowerCase(Locale.US);

        if (downloadUrl.isEmpty()) {
            call.reject("Missing APK download URL.", "INVALID_URL");
            return;
        }
        if (!isAllowedDownloadUrl(downloadUrl)) {
            call.reject("APK updates must be downloaded over HTTPS.", "INSECURE_URL");
            return;
        }
        if (!SHA256_HEX_PATTERN.matcher(expectedSha256).matches()) {
            call.reject(
                "Missing or invalid SHA-256 release checksum. In-place installation blocked for security.",
                "MISSING_CHECKSUM"
            );
            return;
        }

        executor.execute(() -> {
            File apkFile = getUpdateApkFile();
            File tempFile = new File(apkFile.getParentFile(), UPDATE_APK_FILENAME + ".part");
            HttpURLConnection connection = null;

            try {
                File parentDir = apkFile.getParentFile();
                if (parentDir != null && !parentDir.exists()) {
                    parentDir.mkdirs();
                }
                if (tempFile.exists()) {
                    tempFile.delete();
                }

                emitProgress("DOWNLOADING", 0, 0, -1);

                URL url = new URL(downloadUrl);
                connection = (HttpURLConnection) url.openConnection();
                connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
                connection.setReadTimeout(READ_TIMEOUT_MS);
                connection.setInstanceFollowRedirects(true);
                connection.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream");
                connection.connect();

                int responseCode = connection.getResponseCode();
                if (responseCode < 200 || responseCode >= 300) {
                    call.reject("APK download failed with HTTP status " + responseCode, "DOWNLOAD_HTTP_ERROR");
                    return;
                }

                long totalBytes = connection.getContentLengthLong();
                long downloadedBytes = 0;
                int lastReportedPercent = -1;

                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                byte[] buffer = new byte[16384];

                try (
                    InputStream input = new BufferedInputStream(connection.getInputStream());
                    FileOutputStream output = new FileOutputStream(tempFile)
                ) {
                    int bytesRead;
                    while ((bytesRead = input.read(buffer)) != -1) {
                        output.write(buffer, 0, bytesRead);
                        digest.update(buffer, 0, bytesRead);
                        downloadedBytes += bytesRead;

                        int percent = totalBytes > 0
                            ? (int) Math.min(100, (downloadedBytes * 100L) / totalBytes)
                            : -1;
                        if (percent != lastReportedPercent) {
                            lastReportedPercent = percent;
                            emitProgress("DOWNLOADING", Math.max(0, percent), downloadedBytes, totalBytes);
                        }
                    }
                    output.flush();
                }

                emitProgress("VERIFYING", 100, downloadedBytes, totalBytes);

                String actualSha256 = toHex(digest.digest());
                if (!actualSha256.equalsIgnoreCase(expectedSha256)) {
                    tempFile.delete();
                    call.reject(
                        "Downloaded APK failed SHA-256 integrity verification and was discarded.",
                        "CHECKSUM_MISMATCH"
                    );
                    return;
                }

                if (apkFile.exists()) {
                    apkFile.delete();
                }
                if (!tempFile.renameTo(apkFile)) {
                    tempFile.delete();
                    call.reject("Unable to finalize verified APK update file.", "FILE_MOVE_ERROR");
                    return;
                }

                String validationError = validateArchiveForInPlaceUpgrade(apkFile);
                if (validationError != null) {
                    apkFile.delete();
                    call.reject(validationError, "PACKAGE_VALIDATION_FAILED");
                    return;
                }

                launchOrRequestInstallPermission(apkFile, actualSha256, call);
            } catch (Exception e) {
                if (tempFile.exists()) {
                    tempFile.delete();
                }
                call.reject("Update download failed: " + e.getMessage(), "DOWNLOAD_EXCEPTION");
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void installCachedApk(PluginCall call) {
        final String expectedSha256 = call.getString("expectedSha256", "").trim().toLowerCase(Locale.US);
        if (!SHA256_HEX_PATTERN.matcher(expectedSha256).matches()) {
            call.reject("Missing or invalid SHA-256 checksum for cached APK.", "MISSING_CHECKSUM");
            return;
        }

        executor.execute(() -> {
            File apkFile = getUpdateApkFile();
            if (!apkFile.exists() || apkFile.length() <= 0) {
                call.reject("No downloaded APK update found in cache.", "CACHE_MISSING");
                return;
            }
            try {
                String actualSha256 = computeFileSha256(apkFile);
                if (!actualSha256.equalsIgnoreCase(expectedSha256)) {
                    apkFile.delete();
                    call.reject("Cached APK failed SHA-256 verification and was removed.", "CHECKSUM_MISMATCH");
                    return;
                }
                String validationError = validateArchiveForInPlaceUpgrade(apkFile);
                if (validationError != null) {
                    apkFile.delete();
                    call.reject(validationError, "PACKAGE_VALIDATION_FAILED");
                    return;
                }
                launchOrRequestInstallPermission(apkFile, actualSha256, call);
            } catch (Exception e) {
                call.reject("Failed to verify cached APK: " + e.getMessage(), "VERIFY_EXCEPTION");
            }
        });
    }

    private void launchOrRequestInstallPermission(File apkFile, String verifiedSha256, PluginCall call) {
        Context context = getContext();
        PackageManager pm = context.getPackageManager();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !pm.canRequestPackageInstalls()) {
            JSObject result = new JSObject();
            result.put("status", "PERMISSION_REQUIRED");
            result.put("requiresPermission", true);
            result.put("verifiedSha256", verifiedSha256);
            call.resolve(result);
            return;
        }

        emitProgress("INSTALLING", 100, apkFile.length(), apkFile.length());

        Uri apkUri = FileProvider.getUriForFile(
            context,
            context.getPackageName() + ".fileprovider",
            apkFile
        );

        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        installIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
        context.startActivity(installIntent);

        JSObject result = new JSObject();
        result.put("status", "INSTALLER_LAUNCHED");
        result.put("requiresPermission", false);
        result.put("verifiedSha256", verifiedSha256);
        call.resolve(result);
    }

    private String validateArchiveForInPlaceUpgrade(File apkFile) {
        Context context = getContext();
        PackageManager pm = context.getPackageManager();
        PackageInfo archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), 0);
        if (archiveInfo == null || archiveInfo.packageName == null) {
            return "Downloaded file is not a valid Android APK archive.";
        }
        String installedPackage = context.getPackageName();
        if (!installedPackage.equals(archiveInfo.packageName)) {
            return "APK package ID mismatch (" + archiveInfo.packageName + " != " + installedPackage + ").";
        }
        try {
            PackageInfo installedInfo = pm.getPackageInfo(installedPackage, 0);
            long installedCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? installedInfo.getLongVersionCode()
                : installedInfo.versionCode;
            long archiveCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? archiveInfo.getLongVersionCode()
                : archiveInfo.versionCode;
            if (archiveCode < installedCode) {
                return "Refusing downgrade from versionCode " + installedCode + " to " + archiveCode + ".";
            }
        } catch (Exception ignored) {
            // If installed package lookup fails unexpectedly, Android installer still enforces upgrade checks
        }
        return null;
    }

    private File getUpdateApkFile() {
        File dir = new File(getContext().getCacheDir(), UPDATES_SUBDIR);
        return new File(dir, UPDATE_APK_FILENAME);
    }

    private boolean isAllowedDownloadUrl(String rawUrl) {
        try {
            URL url = new URL(rawUrl);
            String protocol = url.getProtocol() != null ? url.getProtocol().toLowerCase(Locale.US) : "";
            if ("https".equals(protocol)) {
                return true;
            }
            if ("http".equals(protocol)) {
                String host = url.getHost() != null ? url.getHost().toLowerCase(Locale.US) : "";
                return "localhost".equals(host) || "127.0.0.1".equals(host) || "10.0.2.2".equals(host);
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    private String computeFileSha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] buffer = new byte[16384];
        try (InputStream in = new BufferedInputStream(new FileInputStream(file))) {
            int read;
            while ((read = in.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
        }
        return toHex(digest.digest());
    }

    private String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.US, "%02x", b));
        }
        return sb.toString();
    }

    private void emitProgress(String stage, int percent, long bytesDownloaded, long totalBytes) {
        JSObject payload = new JSObject();
        payload.put("stage", stage);
        payload.put("percent", percent);
        payload.put("bytesDownloaded", bytesDownloaded);
        payload.put("totalBytes", totalBytes);
        notifyListeners("downloadProgress", payload);
    }
}
