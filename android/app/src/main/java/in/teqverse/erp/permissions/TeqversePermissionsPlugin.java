package in.teqverse.erp.permissions;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * TEQVERSE School Management ERP — Native Android Runtime Permissions & Settings Bridge Plugin
 *
 * Handles on-demand runtime permission checks, requests, rationale/permanently-denied detection,
 * and direct navigation to Android App Settings for package `in.teqverse.erp`.
 */
@CapacitorPlugin(
    name = "TeqversePermissions",
    permissions = {
        @Permission(
            alias = "camera",
            strings = { Manifest.permission.CAMERA }
        ),
        @Permission(
            alias = "microphone",
            strings = { Manifest.permission.RECORD_AUDIO }
        ),
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        ),
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class TeqversePermissionsPlugin extends Plugin {

    private static final String PREFS_NAME = "TeqverseRuntimePermissionHistory";

    private String resolveManifestPermission(String alias) {
        if ("camera".equalsIgnoreCase(alias)) {
            return Manifest.permission.CAMERA;
        }
        if ("microphone".equalsIgnoreCase(alias)) {
            return Manifest.permission.RECORD_AUDIO;
        }
        if ("location".equalsIgnoreCase(alias)) {
            return Manifest.permission.ACCESS_FINE_LOCATION;
        }
        if ("notifications".equalsIgnoreCase(alias)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                return Manifest.permission.POST_NOTIFICATIONS;
            }
            return null; // Automatically granted on Android 12 (API 32) and below
        }
        return null;
    }

    private boolean wasAskedBefore(String alias) {
        Context ctx = getContext();
        if (ctx == null) return false;
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getBoolean("asked_" + alias, false);
    }

    private void markAsked(String alias) {
        Context ctx = getContext();
        if (ctx == null) return;
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean("asked_" + alias, true).apply();
    }

    private JSObject buildStatusObject(String alias) {
        JSObject ret = new JSObject();
        ret.put("permission", alias);

        if ("storage".equalsIgnoreCase(alias)) {
            // Android Storage Access Framework / System File Picker does not require broad storage permissions
            ret.put("state", "granted");
            ret.put("canAskAgain", true);
            return ret;
        }

        String manifestPerm = resolveManifestPermission(alias);
        if (manifestPerm == null) {
            // Notifications on Android < 13 do not require runtime permission prompt
            if ("notifications".equalsIgnoreCase(alias)) {
                ret.put("state", "granted");
                ret.put("canAskAgain", true);
                return ret;
            }
            ret.put("state", "unsupported");
            ret.put("canAskAgain", false);
            return ret;
        }

        Context context = getContext();
        Activity activity = getActivity();
        if (context == null) {
            ret.put("state", "prompt");
            ret.put("canAskAgain", true);
            return ret;
        }

        int granted = ContextCompat.checkSelfPermission(context, manifestPerm);
        if (granted == PackageManager.PERMISSION_GRANTED) {
            ret.put("state", "granted");
            ret.put("canAskAgain", true);
            return ret;
        }

        // Also treat coarse location as granted if location alias was checked
        if ("location".equalsIgnoreCase(alias)) {
            int coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION);
            if (coarse == PackageManager.PERMISSION_GRANTED) {
                ret.put("state", "granted");
                ret.put("canAskAgain", true);
                return ret;
            }
        }

        boolean askedBefore = wasAskedBefore(alias);
        boolean shouldShowRationale = activity != null &&
                ActivityCompat.shouldShowRequestPermissionRationale(activity, manifestPerm);

        if (!askedBefore) {
            ret.put("state", "prompt");
            ret.put("canAskAgain", true);
        } else if (shouldShowRationale) {
            ret.put("state", "denied");
            ret.put("canAskAgain", true);
        } else {
            ret.put("state", "permanently_denied");
            ret.put("canAskAgain", false);
        }

        return ret;
    }

    @PluginMethod
    public void checkPermission(PluginCall call) {
        String alias = call.getString("permission", "camera");
        call.resolve(buildStatusObject(alias));
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        String alias = call.getString("permission", "camera");

        if ("storage".equalsIgnoreCase(alias)) {
            call.resolve(buildStatusObject("storage"));
            return;
        }

        String manifestPerm = resolveManifestPermission(alias);
        if (manifestPerm == null) {
            call.resolve(buildStatusObject(alias));
            return;
        }

        Context context = getContext();
        if (context != null && ContextCompat.checkSelfPermission(context, manifestPerm) == PackageManager.PERMISSION_GRANTED) {
            call.resolve(buildStatusObject(alias));
            return;
        }

        markAsked(alias);
        requestPermissionForAlias(alias, call, "handlePermissionCallback");
    }

    @PermissionCallback
    private void handlePermissionCallback(PluginCall call) {
        String alias = call.getString("permission", "camera");
        PermissionState state = getPermissionState(alias);
        JSObject result = buildStatusObject(alias);
        if (state == PermissionState.GRANTED) {
            result.put("state", "granted");
            result.put("canAskAgain", true);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Android context unavailable");
            return;
        }

        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            Uri uri = Uri.fromParts("package", context.getPackageName(), null);
            intent.setData(uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);

            JSObject ret = new JSObject();
            ret.put("opened", true);
            ret.put("packageName", context.getPackageName());
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Failed to open Android App Settings: " + ex.getMessage(), ex);
        }
    }
}
