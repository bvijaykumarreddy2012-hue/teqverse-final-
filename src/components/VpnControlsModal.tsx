import React, { useState, useEffect } from 'react';
import {
  Shield,
  ShieldAlert,
  ShieldCheck,
  X,
  Power,
  RefreshCw,
  Server,
  Activity,
  Lock,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  ArrowRight,
  Wifi,
  WifiOff,
  Layers,
  HelpCircle,
  Trash2
} from 'lucide-react';
import { vpnService, VpnState } from '../services/vpnService';

interface VpnControlsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark?: boolean;
}

export const VpnControlsModal: React.FC<VpnControlsModalProps> = ({
  isOpen,
  onClose,
  isDark = true
}) => {
  const [vpnState, setVpnState] = useState<VpnState>(() => vpnService.getState());
  const [activeTab, setActiveTab] = useState<'control' | 'device' | 'architecture' | 'diagnostics'>('control');
  const [isProcessing, setIsProcessing] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [pingResult, setPingResult] = useState<{ reachable: boolean; latencyMs: number } | null>(null);
  const [isPinging, setIsPinging] = useState(false);

  useEffect(() => {
    const handleStateChange = (e: any) => {
      setVpnState(e.detail || vpnService.getState());
    };

    window.addEventListener('teqverse_vpn_state_changed', handleStateChange);
    setVpnState(vpnService.getState());

    return () => {
      window.removeEventListener('teqverse_vpn_state_changed', handleStateChange);
    };
  }, []);

  if (!isOpen) return null;

  const handleToggleVpn = async () => {
    setIsProcessing(true);
    try {
      if (vpnState.status === 'CONNECTED') {
        await vpnService.disconnect();
      } else {
        await vpnService.connect();
      }
    } finally {
      setIsProcessing(false);
      setVpnState(vpnService.getState());
    }
  };

  const handleCopyKey = async (text: string) => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // fallback
    }
  };

  const handleRunPingTest = async () => {
    setIsPinging(true);
    setPingResult(null);
    try {
      const res = await vpnService.checkGatewayHealth();
      setPingResult(res);
    } finally {
      setIsPinging(false);
    }
  };

  const handleRevokeDevice = async () => {
    if (!window.confirm('Are you sure you want to revoke this device? It will be disconnected and will require re-enrollment.')) {
      return;
    }
    setIsProcessing(true);
    try {
      await vpnService.revokeDevice();
      setVpnState(vpnService.getState());
    } finally {
      setIsProcessing(false);
    }
  };

  const isConnected = vpnState.status === 'CONNECTED';
  const isConnecting = vpnState.status === 'CONNECTING';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div
        className={`w-full max-w-2xl rounded-3xl border shadow-2xl relative my-auto overflow-hidden transition-all ${
          isDark
            ? 'bg-[#06142a] border-slate-700/80 text-slate-100 shadow-slate-950/90'
            : 'bg-white border-slate-200 text-slate-900 shadow-slate-400/40'
        }`}
      >
        {/* Glow Effects */}
        <div className={`absolute top-0 right-0 w-80 h-32 rounded-full blur-3xl pointer-events-none ${
          isConnected ? 'bg-emerald-500/15' : 'bg-sky-500/10'
        }`} />

        {/* Modal Header */}
        <div
          className={`p-5 sm:p-6 border-b flex items-center justify-between relative z-10 ${
            isDark ? 'border-slate-800 bg-[#031329]/60' : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-lg shrink-0 ${
              isConnected
                ? 'bg-gradient-to-tr from-emerald-600 to-teal-500 text-white shadow-emerald-600/30'
                : isConnecting
                ? 'bg-gradient-to-tr from-amber-600 to-yellow-500 text-white shadow-amber-600/30'
                : 'bg-gradient-to-tr from-slate-700 to-slate-600 text-slate-300'
            }`}>
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg sm:text-xl font-black font-['Outfit'] tracking-tight">
                  TEQVERSE WireGuard VPN
                </h3>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border ${
                  isConnected
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : isConnecting
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-400 animate-pulse'
                    : 'bg-slate-500/15 border-slate-500/30 text-slate-400'
                }`}>
                  {vpnState.status}
                </span>
              </div>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Integrated Android Tunnel Client • Secure Private Enclave (10.8.0.0/24)
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800/80'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div
          className={`px-6 pt-3 flex gap-2 border-b text-xs font-bold ${
            isDark ? 'border-slate-800 bg-[#031329]/40' : 'border-slate-200 bg-slate-50/40'
          }`}
        >
          <button
            onClick={() => setActiveTab('control')}
            className={`pb-3 px-3 border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'control'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : isDark
                ? 'border-transparent text-slate-400 hover:text-slate-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>VPN Tunnel Controls</span>
          </button>

          <button
            onClick={() => setActiveTab('device')}
            className={`pb-3 px-3 border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'device'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : isDark
                ? 'border-transparent text-slate-400 hover:text-slate-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Device Enrollment</span>
          </button>

          <button
            onClick={() => setActiveTab('architecture')}
            className={`pb-3 px-3 border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'architecture'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : isDark
                ? 'border-transparent text-slate-400 hover:text-slate-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>No-Domain Deployment</span>
          </button>

          <button
            onClick={() => setActiveTab('diagnostics')}
            className={`pb-3 px-3 border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'diagnostics'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : isDark
                ? 'border-transparent text-slate-400 hover:text-slate-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Diagnostics</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-6 max-h-[68vh] overflow-y-auto">
          {/* TAB 1: CONTROLS & TELEMETRY */}
          {activeTab === 'control' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Main Connect / Disconnect Action Card */}
              <div
                className={`p-6 rounded-3xl border flex flex-col items-center justify-center text-center relative overflow-hidden transition-all ${
                  isConnected
                    ? isDark
                      ? 'bg-gradient-to-b from-emerald-950/40 to-[#041527] border-emerald-500/40 shadow-lg shadow-emerald-950/50'
                      : 'bg-emerald-50/60 border-emerald-300 shadow-md'
                    : isDark
                    ? 'bg-slate-900/60 border-slate-800'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                {/* Large Toggle Power Button */}
                <button
                  type="button"
                  onClick={handleToggleVpn}
                  disabled={isProcessing}
                  className={`w-24 h-24 rounded-full flex flex-col items-center justify-center transition-all cursor-pointer shadow-xl transform active:scale-95 ${
                    isConnected
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/40 ring-8 ring-emerald-500/20'
                      : isConnecting
                      ? 'bg-amber-600 text-white shadow-amber-600/40 animate-pulse'
                      : isDark
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-700'
                      : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-300'
                  }`}
                  aria-label={isConnected ? 'Disconnect VPN' : 'Connect VPN'}
                >
                  <Power className={`w-8 h-8 ${isProcessing ? 'animate-spin' : ''}`} />
                  <span className="text-[10px] font-black uppercase mt-1 tracking-wider">
                    {isConnected ? 'Disconnect' : isConnecting ? 'Connecting' : 'Connect'}
                  </span>
                </button>

                <div className="mt-4 space-y-1">
                  <h4 className="text-base font-black font-['Outfit']">
                    {isConnected
                      ? 'Secure WireGuard Enclave Active'
                      : isConnecting
                      ? 'Negotiating WireGuard Handshake...'
                      : 'VPN Tunnel Disconnected'}
                  </h4>
                  <p className={`text-xs max-w-sm ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {isConnected
                      ? 'All Android ERP traffic is encrypted and routed directly to the authoritative school database & API.'
                      : 'Tap Connect to establish an encrypted tunnel to the private school VPS gateway.'}
                  </p>
                </div>

                {vpnState.lastError && (
                  <div className="mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{vpnState.lastError}</span>
                  </div>
                )}
              </div>

              {/* Live Telemetry Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className={`p-3.5 rounded-2xl border ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Private IP</span>
                  <span className="text-xs font-mono font-bold text-emerald-400">
                    {vpnState.assignedIp || '10.8.0.2'}
                  </span>
                </div>

                <div className={`p-3.5 rounded-2xl border ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Gateway</span>
                  <span className="text-xs font-mono font-bold text-sky-400">
                    10.8.0.1
                  </span>
                </div>

                <div className={`p-3.5 rounded-2xl border ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Latency</span>
                  <span className="text-xs font-mono font-bold text-purple-400">
                    {isConnected ? `${vpnState.latencyMs || 15} ms` : '—'}
                  </span>
                </div>

                <div className={`p-3.5 rounded-2xl border ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Encryption</span>
                  <span className="text-xs font-mono font-bold text-amber-400">
                    ChaCha20
                  </span>
                </div>
              </div>

              {/* Data Transferred & Security Notice */}
              <div className={`p-4 rounded-2xl border text-xs flex items-center justify-between ${
                isDark ? 'bg-slate-950/70 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}>
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-400" />
                  <span>
                    Transferred: <strong>{Math.round(vpnState.bytesIn / 1024)} KB</strong> in / <strong>{Math.round(vpnState.bytesOut / 1024)} KB</strong> out
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  Subnet: 10.8.0.0/24
                </span>
              </div>
            </div>
          )}

          {/* TAB 2: DEVICE ENROLLMENT */}
          {activeTab === 'device' && (
            <div className="space-y-4 animate-in fade-in duration-150 text-xs">
              <div className={`p-3.5 rounded-2xl border flex items-center gap-2.5 ${
                isDark ? 'bg-sky-500/10 border-sky-500/20 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-800'
              }`}>
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>
                  Each Android APK generates its own unique <strong>Curve25519 cryptographic key-pair</strong> stored in
                  protected device storage. Shared private keys are never hardcoded.
                </span>
              </div>

              <div className={`p-4 rounded-2xl border space-y-3 ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                    Device Identifier (Hardware Unique)
                  </label>
                  <code className="text-xs font-mono p-2 rounded-lg bg-slate-950 border border-slate-800 block text-sky-300">
                    {vpnState.deviceId}
                  </code>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-bold uppercase text-slate-400 block">
                      Device Curve25519 Public Key
                    </label>
                    <button
                      type="button"
                      onClick={() => handleCopyKey(vpnState.publicKey || '')}
                      className="text-[10px] font-bold text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <code className="text-xs font-mono p-2 rounded-lg bg-slate-950 border border-slate-800 block text-emerald-300 break-all">
                    {vpnState.publicKey || 'Generating cryptographically secure keypair...'}
                  </code>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800/60">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Enrollment Status</span>
                    <span className="font-bold text-emerald-400">
                      {vpnState.enrollmentId ? 'Active Enclave Peer' : 'Pending Enrollment'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Assigned Private IP</span>
                    <span className="font-mono font-bold text-sky-400">
                      {vpnState.assignedIp || '10.8.0.2'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Device Actions */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => vpnService.enrollDevice()}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Re-enroll Device</span>
                </button>

                <button
                  type="button"
                  onClick={handleRevokeDevice}
                  className="px-4 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-400 border border-rose-500/30 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Revoke Device Access</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: NO-DOMAIN DEPLOYMENT ARCHITECTURE */}
          {activeTab === 'architecture' && (
            <div className="space-y-4 animate-in fade-in duration-150 text-xs">
              <p className={`leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                TEQVERSE ERP is engineered to work <strong>without purchasing a domain</strong> by binding directly
                to your cloud VPS public IP address and a secure private subnet:
              </p>

              <div className="space-y-3">
                <div className={`p-4 rounded-2xl border space-y-2 ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}>
                  <div className="font-bold text-sky-400 flex items-center gap-1.5">
                    <Server className="w-4 h-4" />
                    <span>1. Cloud VPS Endpoint Configuration</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    WireGuard listens exclusively on <code>UDP 51820</code> on your VPS public IP.
                    No public HTTP or database ports are exposed.
                  </p>
                  <code className="block p-2 rounded-lg bg-slate-950 font-mono text-[11px] text-slate-300">
                    Endpoint: {vpnState.serverEndpoint}
                  </code>
                </div>

                <div className={`p-4 rounded-2xl border space-y-2 ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}>
                  <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>2. Strict HTTPS without Domain (IP SAN Certificate)</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    The ERP API is accessible over HTTPS at <code>https://10.8.0.1:3000</code>.
                    Android validates the TLS certificate through the embedded <code>network_security_config.xml</code> and
                    private Root CA (<code>@raw/teqverse_root_ca</code>). Cleartext HTTP is never used.
                  </p>
                </div>

                <div className={`p-4 rounded-2xl border space-y-2 ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}>
                  <div className="font-bold text-purple-400 flex items-center gap-1.5">
                    <Lock className="w-4 h-4" />
                    <span>3. Database Protection</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    PostgreSQL binds strictly to <code>127.0.0.1:5432</code> or the private VPN adapter.
                    Neither the public internet nor the Android APK ever connects directly to PostgreSQL.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: DIAGNOSTICS & PING */}
          {activeTab === 'diagnostics' && (
            <div className="space-y-4 animate-in fade-in duration-150 text-xs">
              <div className={`p-4 rounded-2xl border space-y-3 ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}>
                <div className="flex items-center justify-between">
                  <span className="font-bold">Private Gateway Connectivity Test</span>
                  <button
                    type="button"
                    onClick={handleRunPingTest}
                    disabled={isPinging}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isPinging ? 'animate-spin' : ''}`} />
                    <span>{isPinging ? 'Pinging...' : 'Run Diagnostics'}</span>
                  </button>
                </div>

                {pingResult && (
                  <div className={`p-3 rounded-xl border flex items-center justify-between ${
                    pingResult.reachable
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                  }`}>
                    <div className="flex items-center gap-2">
                      {pingResult.reachable ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {pingResult.reachable
                          ? 'Private Gateway (10.8.0.1) Responded in 200 OK'
                          : 'Gateway unreachable (check internet or VPN connection)'}
                      </span>
                    </div>
                    <span className="font-mono font-bold">{pingResult.latencyMs} ms</span>
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-slate-800/60">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Android VpnService Engine:</span>
                    <span className="font-bold text-slate-200">
                      {vpnState.isNativeAndroid ? 'Native WireGuard Tunnel (Active)' : 'Web/Workstation Bridge Emulation'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Private Subnet Route:</span>
                    <span className="font-mono font-bold text-sky-400">10.8.0.0/24 (via wg0)</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">TLS SubjectAltName (SAN):</span>
                    <span className="font-mono font-bold text-emerald-400">IP:10.8.0.1, DNS:erp.internal</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          className={`p-4 sm:p-5 border-t flex items-center justify-between text-xs ${
            isDark ? 'border-slate-800 bg-[#031329]/70 text-slate-400' : 'border-slate-200 bg-slate-50 text-slate-600'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
            <span>Tunnel: {isConnected ? `Active (${vpnState.assignedIp})` : 'Disconnected'}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2 rounded-xl border font-bold cursor-pointer transition-colors ${
              isDark
                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
