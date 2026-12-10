package in.teqverse.erp;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.capacitorjs.plugins.app.AppPlugin;
import com.capacitorjs.plugins.camera.CameraPlugin;
import com.capacitorjs.plugins.geolocation.GeolocationPlugin;
import com.capacitorjs.plugins.pushnotifications.PushNotificationsPlugin;
import in.teqverse.erp.permissions.TeqversePermissionsPlugin;
import in.teqverse.erp.updater.TeqverseAppUpdaterPlugin;
import in.teqverse.erp.vpn.TeqverseVpnPlugin;

/**
 * TEQVERSE School Management ERP — Main Capacitor Android Activity
 *
 * Registers core Capacitor plugins and custom native plugins (TeqversePermissions, TeqverseVpn, TeqverseAppUpdater).
 * Runtime permissions are requested contextually on demand when a feature (Camera/OCR, Microphone,
 * GPS Location, or Push Notifications) is invoked by the user, preventing startup permission loops
 * and concurrent request collisions.
 */
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TeqversePermissionsPlugin.class);
        registerPlugin(TeqverseVpnPlugin.class);
        registerPlugin(TeqverseAppUpdaterPlugin.class);
        registerPlugin(CameraPlugin.class);
        registerPlugin(GeolocationPlugin.class);
        registerPlugin(PushNotificationsPlugin.class);
        registerPlugin(AppPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
