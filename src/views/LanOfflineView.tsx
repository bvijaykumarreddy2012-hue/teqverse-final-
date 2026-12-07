import React from 'react';
import { Wifi, Computer, ShieldCheck, CheckCircle2, Server, Globe, HelpCircle, HardDrive, Laptop } from 'lucide-react';

export const LanOfflineView: React.FC = () => {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Wifi className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            Local Network (LAN) & Multi-Workstation Architecture
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Run TEQVERSE School ERP entirely offline across school computers over your campus Wi-Fi or Ethernet LAN.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 px-3.5 py-1.5 rounded-xl text-emerald-700 dark:text-emerald-400 text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          LAN deployment • Host setup required
        </div>
      </div>

      {/* Network Architecture Diagram Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-4 flex items-center gap-2">
          <Server className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          Campus Network Topology
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-sky-500/40 text-center relative overflow-hidden">
            <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto mb-2 font-bold">
              <Server className="w-5 h-5" />
            </div>
            <div className="text-xs font-bold text-slate-900 dark:text-white">Main School Host PC</div>
            <div className="text-[11px] text-sky-600 dark:text-sky-400 font-mono mt-0.5">SCHOOL_HOST_IP:3000</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-2">
              Primary server hosting the central database & desktop server.
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-center">
            <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center mx-auto mb-2 font-bold">
              <Computer className="w-5 h-5" />
            </div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Reception Counter PC</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Connects via browser</div>
            <div className="text-[10px] text-slate-500 mt-2">
              Admissions, visitor management, and student inquiry handling.
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-center">
            <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center mx-auto mb-2 font-bold">
              <Computer className="w-5 h-5" />
            </div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Accounts & Bursar PC</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Connects via browser</div>
            <div className="text-[10px] text-slate-500 mt-2">
              Daily fee collection, receipt generation, and salary advice slips.
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-center">
            <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center mx-auto mb-2 font-bold">
              <Computer className="w-5 h-5" />
            </div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Principal Office PC</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Connects via browser</div>
            <div className="text-[10px] text-slate-500 mt-2">
              Executive dashboard, circular approval, and academic governance.
            </div>
          </div>
        </div>
      </div>

      {/* Instructions on how to connect */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-xs text-slate-700 dark:text-slate-300 space-y-3 shadow-xs">
        <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
          How to connect other school PCs over your LAN:
        </h4>
        <ol className="list-decimal list-inside space-y-2 text-slate-600 dark:text-slate-400 leading-relaxed">
          <li>
            On the <strong className="text-slate-800 dark:text-slate-200">Main School Host PC</strong>, run <code className="text-amber-600 dark:text-amber-400 font-mono">START_DESKTOP.cmd</code>. Note the host PC's actual local IPv4 address from its network settings; replace <code className="text-sky-600 dark:text-sky-400 font-mono">SCHOOL_HOST_IP</code> in the client URL with that address.
          </li>
          <li>
            Ensure the other school computers are connected to the same Wi-Fi router or Ethernet switch.
          </li>
          <li>
            Open Google Chrome or Microsoft Edge on any office PC and type:
            <code className="text-sky-600 dark:text-sky-400 font-bold bg-slate-100 dark:bg-slate-950 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-800 font-mono">
              http://SCHOOL_HOST_IP:3000
            </code>
          </li>
          <li>
            The TEQVERSE School ERP interface will connect when the host server, firewall, database and client network are configured and reachable.
          </li>
        </ol>
      </div>

      {/* Cloud, Android APK & Private VPN Synchronization */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Globe className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Automatic Cloud & Android APK Synchronization (Shared Backend)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              One authoritative cloud database powers the Android APK and responsive web clients.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api/downloads/android"
              download
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition-colors"
            >
              Download Android APK
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Laptop className="w-4 h-4 text-emerald-400" />
              Android APK Client
            </div>
            <p className="text-slate-600 dark:text-slate-400 text-[11px] leading-relaxed">
              Private enterprise side-load distribution. Connects directly to the shared API, logs attendance and admissions, and receives near-real-time SSE updates.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-indigo-400" />
              Private VPN / Zero Trust
            </div>
            <p className="text-slate-600 dark:text-slate-400 text-[11px] leading-relaxed">
              Secured behind WireGuard or Tailscale VPN. The cloud database has no public ports and is accessible strictly via authenticated backend services.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
