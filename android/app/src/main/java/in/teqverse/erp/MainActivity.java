package in.teqverse.erp;

import android.Manifest;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.capacitorjs.plugins.camera.CameraPlugin;
import com.capacitorjs.plugins.app.AppPlugin;
import in.teqverse.erp.vpn.TeqverseVpnPlugin;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int PERMISSION_REQUEST_CODE = 1001;
    private static final String PREFS_NAME = "TeqversePermissionPrefs";
    private static final String KEY_FIRST_LAUNCH_PROMPTED = "first_launch_permissions_prompted_v1";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TeqverseVpnPlugin.class);
        registerPlugin(CameraPlugin.class);
        registerPlugin(AppPlugin.class);
        super.onCreate(savedInstanceState);

        promptEssentialPermissionsOnFirstLaunch();
    }

    /**
     * Prompts the user on first launch for all necessary runtime permissions:
     * Camera, Microphone, Location (Fine/Coarse), Storage/Media, and Push Notifications.
     */
    private void promptEssentialPermissionsOnFirstLaunch() {
        List<String> permissionsToRequest = new ArrayList<>();

        // 1. Camera Permission (OCR, ID Cards, Biometrics)
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            permissionsToRequest.add(Manifest.permission.CAMERA);
        }

        // 2. Microphone Permission (Live Classroom, Voice Control)
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            permissionsToRequest.add(Manifest.permission.RECORD_AUDIO);
        }

        // 3. Location Permissions (Live Bus GPS Tracking & Geofence Attendance)
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            permissionsToRequest.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            permissionsToRequest.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }

        // 4. Push Notifications Permission (Android 13 / API 33+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                permissionsToRequest.add(Manifest.permission.POST_NOTIFICATIONS);
            }
            // Scoped Storage Media Permissions (Android 13 / API 33+)
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES)
                    != PackageManager.PERMISSION_GRANTED) {
                permissionsToRequest.add(Manifest.permission.READ_MEDIA_IMAGES);
            }
        } else {
            // Legacy Storage Permissions (Android 12 and below)
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE)
                    != PackageManager.PERMISSION_GRANTED) {
                permissionsToRequest.add(Manifest.permission.READ_EXTERNAL_STORAGE);
            }
            if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                    != PackageManager.PERMISSION_GRANTED) {
                permissionsToRequest.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
            }
        }

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        boolean alreadyPrompted = prefs.getBoolean(KEY_FIRST_LAUNCH_PROMPTED, false);

        if (!permissionsToRequest.isEmpty() && !alreadyPrompted) {
            prefs.edit().putBoolean(KEY_FIRST_LAUNCH_PROMPTED, true).apply();
            ActivityCompat.requestPermissions(
                    this,
                    permissionsToRequest.toArray(new String[0]),
                    PERMISSION_REQUEST_CODE
            );
        }
    }
}
