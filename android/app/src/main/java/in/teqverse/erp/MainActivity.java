package in.teqverse.erp;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import in.teqverse.erp.vpn.TeqverseVpnPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TeqverseVpnPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
