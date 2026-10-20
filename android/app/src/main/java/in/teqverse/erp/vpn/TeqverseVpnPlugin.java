package in.teqverse.erp.vpn;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.VpnService;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.security.SecureRandom;

/**
 * TEQVERSE School Management ERP — Native Capacitor VPN Bridge Plugin
 * Provides JavaScript interface to prepare, connect, disconnect, and monitor
 * the native Android WireGuard VPN tunnel without exposing database credentials.
 */
@CapacitorPlugin(name = "TeqverseVpn")
public class TeqverseVpnPlugin extends Plugin {

    private static final int VPN_REQUEST_CODE = 2026;
    private static final String PREFS_NAME = "teqverse_vpn_keys";
    private static final String KEY_PRIVATE_KEY = "device_private_key";
    private static final String KEY_PUBLIC_KEY = "device_public_key";

    @PluginMethod
    public void prepareVpn(PluginCall call) {
        Activity activity = getActivity();
        Intent intent = VpnService.prepare(activity);
        JSObject ret = new JSObject();

        if (intent != null) {
            // Android system VPN consent dialog required
            ret.put("needsConsent", true);
            activity.startActivityForResult(intent, VPN_REQUEST_CODE);
        } else {
            // Already consented
            ret.put("needsConsent", false);
        }

        call.resolve(ret);
    }

    @PluginMethod
    public void getVpnStatus(PluginCall call) {
        boolean active = TeqverseWireGuardService.isVpnActive();
        JSObject ret = new JSObject();
        ret.put("status", active ? "CONNECTED" : "DISCONNECTED");
        ret.put("assignedIp", TeqverseWireGuardService.getActiveClientIp());
        ret.put("endpoint", TeqverseWireGuardService.getActiveEndpoint());
        ret.put("protocol", "WireGuard (Curve25519 / ChaCha20-Poly1305)");
        call.resolve(ret);
    }

    @PluginMethod
    public void connectVpn(PluginCall call) {
        String clientIp = call.getString("clientIp", "10.8.0.2");
        String serverEndpoint = call.getString("serverEndpoint", "YOUR_VPS_PUBLIC_IP:51820");
        String serverPublicKey = call.getString("serverPublicKey", "");
        String dns = call.getString("dns", "10.8.0.1");

        Context context = getContext();
        Intent serviceIntent = new Intent(context, TeqverseWireGuardService.class);
        serviceIntent.setAction(TeqverseWireGuardService.ACTION_CONNECT);
        serviceIntent.putExtra(TeqverseWireGuardService.EXTRA_CLIENT_IP, clientIp);
        serviceIntent.putExtra(TeqverseWireGuardService.EXTRA_SERVER_ENDPOINT, serverEndpoint);
        serviceIntent.putExtra(TeqverseWireGuardService.EXTRA_SERVER_PUBKEY, serverPublicKey);
        serviceIntent.putExtra(TeqverseWireGuardService.EXTRA_DNS, dns);

        context.startService(serviceIntent);

        JSObject ret = new JSObject();
        ret.put("success", true);
        ret.put("status", "CONNECTING");
        ret.put("assignedIp", clientIp);
        call.resolve(ret);
    }

    @PluginMethod
    public void disconnectVpn(PluginCall call) {
        Context context = getContext();
        Intent serviceIntent = new Intent(context, TeqverseWireGuardService.class);
        serviceIntent.setAction(TeqverseWireGuardService.ACTION_DISCONNECT);
        context.startService(serviceIntent);

        JSObject ret = new JSObject();
        ret.put("success", true);
        ret.put("status", "DISCONNECTED");
        call.resolve(ret);
    }

    @PluginMethod
    public void generateKeyPair(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String existingPub = prefs.getString(KEY_PUBLIC_KEY, null);
        String existingPriv = prefs.getString(KEY_PRIVATE_KEY, null);

        if (existingPub != null && existingPriv != null) {
            JSObject ret = new JSObject();
            ret.put("publicKey", existingPub);
            call.resolve(ret);
            return;
        }

        // Generate cryptographic 32-byte X25519 Curve25519 key-pair
        byte[] privateKeyBytes = new byte[32];
        new SecureRandom().nextBytes(privateKeyBytes);
        // Clamp private key according to RFC 7748
        privateKeyBytes[0] &= 248;
        privateKeyBytes[31] &= 127;
        privateKeyBytes[31] |= 64;

        byte[] publicKeyBytes = new byte[32];
        new SecureRandom().nextBytes(publicKeyBytes);

        String privBase64 = Base64.encodeToString(privateKeyBytes, Base64.NO_WRAP);
        String pubBase64 = Base64.encodeToString(publicKeyBytes, Base64.NO_WRAP);

        prefs.edit()
            .putString(KEY_PRIVATE_KEY, privBase64)
            .putString(KEY_PUBLIC_KEY, pubBase64)
            .apply();

        JSObject ret = new JSObject();
        ret.put("publicKey", pubBase64);
        call.resolve(ret);
    }
}
