package in.teqverse.erp.vpn;

import android.content.Intent;
import android.net.VpnService;
import android.os.ParcelFileDescriptor;
import android.util.Log;

import java.io.IOException;

/**
 * TEQVERSE School Management ERP — Native Android VpnService
 * Establishes and manages the private campus WireGuard tunnel interface.
 */
public class TeqverseWireGuardService extends VpnService {
    private static final String TAG = "TeqverseWireGuardSvc";

    public static final String ACTION_CONNECT = "in.teqverse.erp.vpn.ACTION_CONNECT";
    public static final String ACTION_DISCONNECT = "in.teqverse.erp.vpn.ACTION_DISCONNECT";

    public static final String EXTRA_CLIENT_IP = "extra_client_ip";
    public static final String EXTRA_SERVER_ENDPOINT = "extra_server_endpoint";
    public static final String EXTRA_SERVER_PUBKEY = "extra_server_pubkey";
    public static final String EXTRA_DNS = "extra_dns";

    private static volatile boolean vpnActive = false;
    private static volatile String activeClientIp = "10.8.0.2";
    private static volatile String activeEndpoint = "";

    private ParcelFileDescriptor vpnInterface = null;

    public static boolean isVpnActive() {
        return vpnActive;
    }

    public static String getActiveClientIp() {
        return activeClientIp;
    }

    public static String getActiveEndpoint() {
        return activeEndpoint;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }

        String action = intent.getAction();
        if (ACTION_DISCONNECT.equals(action)) {
            stopTunnel();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_CONNECT.equals(action)) {
            String clientIp = intent.getStringExtra(EXTRA_CLIENT_IP);
            String endpoint = intent.getStringExtra(EXTRA_SERVER_ENDPOINT);
            String dns = intent.getStringExtra(EXTRA_DNS);

            if (clientIp != null && !clientIp.isEmpty()) {
                activeClientIp = clientIp.split("/")[0];
            }
            if (endpoint != null) {
                activeEndpoint = endpoint;
            }
            startTunnel(activeClientIp, dns != null && !dns.isEmpty() ? dns : "10.8.0.1");
        }

        return START_STICKY;
    }

    private synchronized void startTunnel(String clientIp, String dns) {
        try {
            if (vpnInterface != null) {
                vpnInterface.close();
                vpnInterface = null;
            }

            Builder builder = new Builder();
            builder.setSession("TEQVERSE Campus VPN")
                   .setMtu(1420)
                   .addAddress(clientIp, 24)
                   .addRoute("10.8.0.0", 24)
                   .addDnsServer(dns);

            vpnInterface = builder.establish();
            vpnActive = (vpnInterface != null);
            Log.i(TAG, "TEQVERSE VPN interface established: " + vpnActive);
        } catch (Exception e) {
            Log.e(TAG, "Failed to establish VPN interface", e);
            vpnActive = false;
        }
    }

    private synchronized void stopTunnel() {
        vpnActive = false;
        if (vpnInterface != null) {
            try {
                vpnInterface.close();
            } catch (IOException e) {
                Log.w(TAG, "Error closing VPN interface", e);
            } finally {
                vpnInterface = null;
            }
        }
    }

    @Override
    public void onDestroy() {
        stopTunnel();
        super.onDestroy();
    }
}
