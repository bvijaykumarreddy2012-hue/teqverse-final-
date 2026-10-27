import React, { useState, useRef, useEffect } from 'react';
import {
  Shield,
  Bell,
  Users,
  Settings,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Globe,
  Sun,
  Moon,
  Download,
  LogOut,
  ChevronDown,
  Upload,
  Search,
  Zap,
  Plus,
  CalendarCheck,
  CreditCard,
  Award,
  FileText,
  Calendar,
  Database,
  Printer,
  Keyboard,
  Smartphone,
  Monitor,
  Mic,
  MicOff,
  Palette,
  Info,
  ShieldCheck,
  Menu,
  Maximize2,
  Minimize2,
  BatteryCharging,
  BatteryFull,
  BatteryMedium,
  BatteryLow,
  BatteryWarning,
  CloudOff,
  CloudUpload,
  RefreshCw
} from 'lucide-react';
import { LicenseInfo, PlanType, UserRole, SchoolStoreData } from '../types';
import { TeqverseLogo } from './TeqverseLogo';
import { useTheme } from '../context/ThemeContext';
import { NavItemKey } from './Sidebar';
import { ConnectionStatusIndicator } from './ConnectionStatusIndicator';
import { DatabaseSyncStatusIndicator } from './DatabaseSyncStatusIndicator';
import { KeyboardShortcutsTooltip } from './KeyboardShortcutsTooltip';
import { NotificationBellPopover } from './NotificationBellPopover';
import { PWAInstallButton } from './PWAInstallButton';
import { VpnStatusBar } from './VpnStatusBar';
import { syncEngine, SyncEngineStatus } from '../services/syncEngine';
import {
  getActiveEvaluatedPlan,
  getPreviewPlan,
  setPreviewPlan,
  CanonicalPlan
} from '../services/licenseService';

interface HeaderProps {
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  activeStudentsCount: number;
  license: LicenseInfo;
  onOpenLicense: () => void;
  onOpenFirstRun: () => void;
  onLogout: () => void;
  institutionName: string;
  institutionLogoUrl?: string;
  onInstitutionChange?: (inst: string) => void;
  onOpenSearch?: () => void;
  onNavigate?: (tab: NavItemKey) => void;
  currentTab?: NavItemKey;
  academicYear?: string;
  onOpenAddStudent?: () => void;
  onOpenApkModal?: () => void;
  onOpenWindowsModal?: () => void;
  onOpenPermissionsSettings?: () => void;
  onToggleVoice?: () => void;
  isVoiceListening?: boolean;
  onOpenVoiceModal?: () => void;
  onOpenAiAssistant?: () => void;
  onOpenSearchAgent?: () => void;
  onOpenOcrModal?: () => void;
  onOpenAiControl?: () => void;
  availableRoles?: string[];
  isSuperAdminUser?: boolean;
  store?: SchoolStoreData;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  isMobileMenuOpen?: boolean;
  onToggleMobileMenu?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  store,
  currentRole,
  onRoleChange,
  activeStudentsCount,
  license,
  onOpenLicense,
  onOpenFirstRun,
  onLogout,
  institutionName,
  institutionLogoUrl,
  onInstitutionChange,
  onOpenSearch,
  onNavigate,
  currentTab = 'dashboard',
  academicYear = '2025-2026',
  onOpenAddStudent,
  onOpenApkModal,
  onOpenWindowsModal,
  onOpenPermissionsSettings,
  onToggleVoice,
  isVoiceListening = false,
  onOpenVoiceModal,
  onOpenAiAssistant,
  onOpenSearchAgent,
  onOpenOcrModal,
  onOpenAiControl,
  availableRoles,
  isSuperAdminUser = true,
  isSidebarCollapsed = false,
  onToggleSidebar,
  isMobileMenuOpen = false,
  onToggleMobileMenu
}) => {
  const { theme, toggleTheme } = useTheme();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isQuickActionsOpen, setIsQuickActionsOpen] = useState(false);
  const quickActionsRef = useRef<HTMLDivElement>(null);
  const rolesList = availableRoles && availableRoles.length > 0 ? availableRoles : ['Super Admin'];

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const [currentPreviewMode, setCurrentPreviewMode] = useState<CanonicalPlan | null>(() => getPreviewPlan());
  const [evaluatedPlan, setEvaluatedPlan] = useState<CanonicalPlan>(() => getActiveEvaluatedPlan(license));

  useEffect(() => {
    const handlePlanChange = () => {
      setCurrentPreviewMode(getPreviewPlan());
      setEvaluatedPlan(getActiveEvaluatedPlan(license));
    };
    window.addEventListener('teqverse-preview-plan-changed', handlePlanChange);
    return () => window.removeEventListener('teqverse-preview-plan-changed', handlePlanChange);
  }, [license]);

  // Device Battery & Offline-to-Online Sync Engine Status State
  const [batteryState, setBatteryState] = useState<{
    level: number | null;
    charging: boolean;
    supported: boolean;
  }>({
    level: 100,
    charging: false,
    supported: false
  });
  const [syncStatus, setSyncStatus] = useState<SyncEngineStatus>(() => syncEngine.getStatus());

  useEffect(() => {
    let batteryManager: any = null;
    const updateBattery = () => {
      if (!batteryManager) return;
      setBatteryState({
        level: Math.round((batteryManager.level ?? 1) * 100),
        charging: Boolean(batteryManager.charging),
        supported: true
      });
    };

    if (typeof navigator !== 'undefined' && typeof (navigator as any).getBattery === 'function') {
      (navigator as any)
        .getBattery()
        .then((bm: any) => {
          batteryManager = bm;
          updateBattery();
          bm.addEventListener('levelchange', updateBattery);
          bm.addEventListener('chargingchange', updateBattery);
        })
        .catch(() => {
          // Battery API unavailable or restricted
        });
    }

    return () => {
      if (batteryManager) {
        batteryManager.removeEventListener('levelchange', updateBattery);
        batteryManager.removeEventListener('chargingchange', updateBattery);
      }
    };
  }, []);

  useEffect(() => {
    const refreshSync = (e?: any) => {
      setSyncStatus(e?.detail || syncEngine.getStatus());
    };
    window.addEventListener('teqverse_sync_updated', refreshSync);
    window.addEventListener('online', refreshSync);
    window.addEventListener('offline', refreshSync);
    return () => {
      window.removeEventListener('teqverse_sync_updated', refreshSync);
      window.removeEventListener('online', refreshSync);
      window.removeEventListener('offline', refreshSync);
    };
  }, []);

  // Close Quick Actions dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (quickActionsRef.current && !quickActionsRef.current.contains(e.target as Node)) {
        setIsQuickActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleQuickAction = (action: () => void) => {
    action();
    setIsQuickActionsOpen(false);
  };

  const isDark = theme === 'dark';

  return (
    <header
      id="teqverse-app-header"
      className={`sticky top-0 z-50 w-full select-none transition-colors duration-150 ${
        isDark
          ? 'bg-[#040e20] border-b border-slate-800 text-slate-100 shadow-md'
          : 'bg-white border-b border-slate-200 text-slate-900 shadow-xs'
      }`}
    >
      {/* Topmost License Status Banner: 7-Day Trial or Commercial Active */}
      <div
        className={`px-4 lg:px-6 py-1 flex items-center justify-between text-[11px] font-medium transition-colors border-b ${
          license.isEvaluation || license.status === 'Trial'
            ? isDark
              ? 'bg-amber-950/40 border-amber-900/60 text-amber-300'
              : 'bg-amber-50 border-amber-200 text-amber-900'
            : isDark
            ? 'bg-[#021827] border-cyan-950/80 text-emerald-400'
            : 'bg-sky-50/70 border-sky-100 text-emerald-700'
        }`}
      >
        <div className="flex items-center gap-2 font-mono flex-wrap">
          <Shield
            className={`w-3.5 h-3.5 shrink-0 ${
              license.isEvaluation || license.status === 'Trial'
                ? 'text-amber-500'
                : isDark
                ? 'text-emerald-400'
                : 'text-emerald-600'
            }`}
          />
          {license.isEvaluation || license.status === 'Trial' ? (
            <>
              <span className="font-extrabold tracking-wider uppercase text-amber-500">
                7-DAY EVALUATION TRIAL / DEMO ACCESS
              </span>
              <span className="px-2 py-0.2 rounded-full font-bold text-[10px] bg-amber-500/20 text-amber-400 border border-amber-500/30">
                {license.daysRemaining} DAYS REMAINING
              </span>
              <span className={`hidden sm:inline ${isDark ? 'text-slate-600' : 'text-slate-300'}`}>|</span>
              <span className={`hidden sm:inline ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                TRIAL QUOTA: <strong>{activeStudentsCount} / {license.studentLimit} STUDENTS</strong>
              </span>
            </>
          ) : (
            <>
              <span
                className={`font-extrabold tracking-wider uppercase ${
                  isDark ? 'text-emerald-300' : 'text-emerald-800'
                }`}
              >
                {license.plan} COMMERCIAL LICENSE ACTIVE
              </span>
              <span className={`hidden sm:inline ${isDark ? 'text-slate-600' : 'text-slate-300'}`}>|</span>
              <span className={`hidden sm:inline ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Node: <strong className="font-mono text-slate-300">{license.machineId}</strong>
              </span>
              <span className={`hidden md:inline ${isDark ? 'text-slate-600' : 'text-slate-300'}`}>•</span>
              <span className={`hidden md:inline ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                {license.daysRemaining} days active
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Super Admin Quick Test Mode Selector */}
          {isSuperAdminUser && (
            <div className="flex items-center gap-1 bg-slate-900/90 border border-amber-500/30 rounded-lg px-2 py-0.5 text-[10px]">
              <span className="text-amber-400 font-bold uppercase text-[9px] mr-0.5">Test Plan:</span>
              {(['BASIC', 'PRO', 'PREMIUM', 'ENTERPRISE'] as CanonicalPlan[]).map(p => {
                const isActive = evaluatedPlan === p;
                return (
                  <button
                    key={p}
                    onClick={() => setPreviewPlan(p)}
                    className={`px-1.5 py-0.2 rounded font-bold cursor-pointer transition-all ${
                      isActive
                        ? 'bg-amber-500 text-slate-950 shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                    title={`Preview ERP in ${p} plan mode`}
                  >
                    {p === 'ENTERPRISE' ? 'ENT' : p}
                  </button>
                );
              })}
              {currentPreviewMode && (
                <button
                  onClick={() => setPreviewPlan(null)}
                  className="ml-1 text-[9px] text-amber-300 underline font-bold hover:text-white cursor-pointer"
                  title="Reset to live license"
                >
                  Live
                </button>
              )}
            </div>
          )}

          <button
            onClick={onOpenLicense}
            className={`px-2.5 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer border ${
              license.isEvaluation || license.status === 'Trial'
                ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40 shadow-xs'
                : isDark
                ? 'bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border-slate-700'
                : 'bg-white hover:bg-sky-100 text-slate-700 hover:text-slate-900 border-sky-200'
            }`}
          >
            {currentPreviewMode ? `Sandbox (${evaluatedPlan})` : 'License & Pricing'}
          </button>
        </div>
      </div>

      {/* Main Header Row */}
      <div className="px-3 sm:px-4 lg:px-6 py-2.5 flex items-center justify-between gap-2 sm:gap-3">
        {/* Left Branding & Institution Picker */}
        <div className="flex items-center gap-2 sm:gap-3 xl:gap-4 shrink-0">
          {/* Responsive Sidebar Toggle / Hamburger Button */}
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1024) {
                onToggleMobileMenu?.();
              } else {
                onToggleSidebar?.();
              }
            }}
            className={`p-2 rounded-xl border transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 shadow-xs'
                : 'bg-white border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-slate-100 shadow-xs'
            }`}
            title="Toggle Sidebar Navigation (Ctrl+B)"
            aria-label="Toggle Sidebar Navigation"
          >
            <Menu className="w-4 h-4" />
          </button>

          {/* TEQVERSE Logo (White logo for dark mode, normal logo for light mode) */}
          <div className="flex items-center gap-2.5">
            <TeqverseLogo variant={isDark ? 'white' : 'normal'} size="sm" showTagline={false} customLogoUrl={institutionLogoUrl} />
            <span
              className={`hidden sm:inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                isDark
                  ? 'bg-sky-500/20 text-sky-400 border-sky-500/30'
                  : 'bg-sky-100 text-sky-700 border-sky-200'
              }`}
            >
              {currentRole}
            </span>
          </div>

          {/* Institution Selector & Quick Branding Access */}
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('school-branding')}
            className={`hidden 2xl:flex items-center gap-2 border rounded-xl px-3 py-1.5 text-xs transition-all cursor-pointer hover:border-sky-500/50 ${
              isDark
                ? 'bg-[#020b18] hover:bg-slate-900 border-slate-800 text-slate-200'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
            }`}
            title="Click to customize School Branding, Logo & Profile Settings"
          >
            <span className={`font-bold font-mono text-[11px] ${isDark ? 'text-sky-400' : 'text-sky-600'}`}>
              SCH -
            </span>
            <div className="text-left">
              <div
                className={`font-bold text-xs truncate max-w-[220px] ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                {institutionName}
              </div>
              <div className={`text-[9px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Custom Branding & Settings
              </div>
            </div>
            <Palette className={`w-3.5 h-3.5 ml-1 ${isDark ? 'text-sky-400' : 'text-sky-600'}`} />
          </button>
        </div>

        {/* Center: Universal Search Bar Trigger */}
        <div className="flex-1 max-w-xl mx-1 sm:mx-3">
          <button
            type="button"
            onClick={onOpenSearch}
            className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl border text-xs cursor-pointer transition-all duration-150 group shadow-xs ${
              isDark
                ? 'bg-[#020b18] hover:bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-400'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 hover:border-slate-300 text-slate-600'
            }`}
            title="Search scholars, classes, fees, staff, exams, or jump to view (Cmd+K)"
          >
            <div className="flex items-center gap-2.5 truncate">
              <Search
                className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                  isDark
                    ? 'text-slate-400 group-hover:text-sky-400'
                    : 'text-slate-500 group-hover:text-sky-600'
                }`}
              />
              <span className="truncate text-[11.5px] font-normal">
                Search scholars, classes, fees, staff, exams, or jump to view...
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 pl-2">
              <kbd
                className={`hidden md:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono font-bold rounded border ${
                  isDark
                    ? 'bg-slate-900 text-slate-400 border-slate-700/80'
                    : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                ⌘K
              </kbd>
            </div>
          </button>
        </div>

        {/* Right Action Tools, Visual Connection Indicator & User Profile */}
        <div className="flex items-center gap-2 text-xs shrink-0">
          {/* Academic Year Selector Pill */}
          <div
            className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border ${
              isDark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
            title="Active Academic Year"
          >
            <Calendar className="w-3.5 h-3.5 text-blue-500" />
            <span>AY: {academicYear}</span>
          </div>

          {/* Institutional Notification Bell with Real-Time Badge Count & Expandable List */}
          <NotificationBellPopover
            store={store}
            onNavigate={onNavigate}
          />

          {/* PWA In-App Install Button */}
          <PWAInstallButton />

          {/* Subtle Device Battery & Offline-to-Online Sync Engine Status Indicator */}
          <button
            type="button"
            onClick={() => {
              if (!syncStatus.isSyncing && syncStatus.isOnline) {
                syncEngine.triggerSync(true);
              }
            }}
            className={`hidden sm:inline-flex items-center gap-2 px-2.5 py-1 rounded-xl border text-[10.5px] font-medium transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-900/70 hover:bg-slate-900 border-slate-800/90 text-slate-300'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-600'
            }`}
            title={
              `Battery: ${batteryState.level ?? 100}%${batteryState.charging ? ' (Charging)' : ''} • ` +
              (syncStatus.isSyncing
                ? 'Sync Engine Active: Synchronizing offline queue to cloud...'
                : !syncStatus.isOnline
                ? `Offline Mode: ${syncStatus.pendingCount} change(s) queued for online sync`
                : syncStatus.pendingCount > 0
                ? `Sync Queued: ${syncStatus.pendingCount} pending record(s) ready to sync (click to sync now)`
                : 'Sync Engine Active: All offline & online records synchronized')
            }
          >
            {/* Battery Icon & Level */}
            <span className="inline-flex items-center gap-1 font-mono">
              {batteryState.charging ? (
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
              ) : (batteryState.level ?? 100) <= 15 ? (
                <BatteryWarning className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
              ) : (batteryState.level ?? 100) <= 35 ? (
                <BatteryLow className="w-3.5 h-3.5 text-amber-400" />
              ) : (batteryState.level ?? 100) <= 75 ? (
                <BatteryMedium className="w-3.5 h-3.5 text-sky-400" />
              ) : (
                <BatteryFull className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span className="text-[10px] font-semibold">
                {batteryState.level ?? 100}%
              </span>
            </span>

            <span className={isDark ? 'text-slate-700' : 'text-slate-300'}>|</span>

            {/* Offline-to-Online Sync Engine Status Icon & State */}
            <span className="inline-flex items-center gap-1">
              {syncStatus.isSyncing ? (
                <>
                  <RefreshCw className="w-3 h-3 text-sky-400 animate-spin" />
                  <span className="text-[10px] font-semibold text-sky-400">Syncing</span>
                </>
              ) : !syncStatus.isOnline ? (
                <>
                  <CloudOff className="w-3 h-3 text-amber-400" />
                  <span className="text-[10px] font-semibold text-amber-400">
                    {syncStatus.pendingCount > 0 ? `Queued (${syncStatus.pendingCount})` : 'Offline'}
                  </span>
                </>
              ) : syncStatus.pendingCount > 0 ? (
                <>
                  <CloudUpload className="w-3 h-3 text-amber-400 animate-pulse" />
                  <span className="text-[10px] font-semibold text-amber-400">
                    Queued ({syncStatus.pendingCount})
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                  <span className="text-[10px] font-semibold text-emerald-400">Active</span>
                </>
              )}
            </span>
          </button>

          {/* Real-Time Database Sync Status Indicator (syncEngine offline/online state) */}
          <DatabaseSyncStatusIndicator
            onOpenConflictModal={() => {
              window.dispatchEvent(new CustomEvent('open-sync-conflict-modal'));
            }}
            onOpenDiagnostics={() => {
              window.dispatchEvent(new CustomEvent('open-data-diagnostics-modal'));
            }}
          />

          {/* Persistent Keyboard Shortcuts Hover Tooltip & Hotkey Matrix */}
          <KeyboardShortcutsTooltip
            onNavigate={onNavigate}
            onOpenSearch={onOpenSearch}
            onOpenAddStudent={onOpenAddStudent}
            onOpenOcrModal={onOpenOcrModal}
            onOpenAiAssistant={onOpenAiAssistant}
            onToggleVoice={onToggleVoice}
          />

          {/* Quick Actions Dropdown Button */}
          <div className="relative" ref={quickActionsRef}>
            <button
              onClick={() => setIsQuickActionsOpen(!isQuickActionsOpen)}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all border shadow-xs ${
                isDark
                  ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/30 text-sky-300'
                  : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
              }`}
              title="Quick Actions"
            >
              <Zap className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
              <span className="hidden sm:inline">Quick Actions</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  isQuickActionsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Quick Actions Menu */}
            {isQuickActionsOpen && (
              <div
                className={`absolute right-0 mt-2 w-56 sm:w-64 rounded-2xl border shadow-2xl p-1.5 z-50 animate-in fade-in duration-100 ${
                  isDark
                    ? 'bg-[#030d1d] border-slate-700 text-slate-100'
                    : 'bg-white border-slate-200 text-slate-900'
                }`}
              >
                <div
                  className={`px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider flex items-center justify-between ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  <span>Frequent Operations</span>
                </div>

                <div className="space-y-0.5">
                  {/* Today's Briefing */}
                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        if (onNavigate) onNavigate('today');
                      })
                    }
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-bold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-sky-400' : 'hover:bg-sky-50 text-sky-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <Calendar className="w-4 h-4 text-sky-400 shrink-0" />
                      <span>Today's Briefing &amp; Actions</span>
                    </div>
                    <span className="text-[9px] font-black uppercase bg-sky-500/20 px-1.5 py-0.2 rounded text-sky-400">Live</span>
                  </button>

                  {/* Ask TEQVERSE AI */}
                  {onOpenAiAssistant && (
                    <button
                      onClick={() => handleQuickAction(onOpenAiAssistant)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-bold cursor-pointer transition-colors ${
                        isDark ? 'hover:bg-slate-900 text-amber-300' : 'hover:bg-amber-50 text-amber-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>Ask TEQVERSE AI Assistant</span>
                      </div>
                      <span className="text-[9px] font-black uppercase bg-amber-500/20 px-1.5 py-0.2 rounded text-amber-400">AI</span>
                    </button>
                  )}

                  {/* Live Web Search & Fact-Check Agent */}
                  {onOpenSearchAgent && (
                    <button
                      onClick={() => handleQuickAction(onOpenSearchAgent)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-bold cursor-pointer transition-colors ${
                        isDark ? 'hover:bg-slate-900 text-emerald-300' : 'hover:bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Live Web Search & Fact-Check</span>
                      </div>
                      <span className="text-[9px] font-black uppercase bg-emerald-500/20 px-1.5 py-0.2 rounded text-emerald-400">Live</span>
                    </button>
                  )}

                  {/* Universal Document OCR */}
                  {onOpenOcrModal && (
                    <button
                      onClick={() => handleQuickAction(onOpenOcrModal)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                        isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                        <span>Universal Document OCR</span>
                      </div>
                      <span className="text-[9px] font-mono text-slate-400">Scan</span>
                    </button>
                  )}

                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        if (onNavigate) onNavigate('students');
                        if (onOpenAddStudent) onOpenAddStudent();
                        window.dispatchEvent(new CustomEvent('open-add-student'));
                      })
                    }
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <Plus className="w-4 h-4 text-sky-500 shrink-0" />
                      <span>Admit New Scholar</span>
                    </div>
                    <kbd className="text-[10px] font-mono font-bold text-slate-400">Ctrl+N</kbd>
                  </button>

                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        if (onNavigate) onNavigate('attendance');
                      })
                    }
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <CalendarCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>Mark Daily Roll Call</span>
                    </div>
                    <kbd className="text-[10px] font-mono font-bold text-slate-400">Ctrl+⇧+A</kbd>
                  </button>

                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        if (onNavigate) onNavigate('fees');
                      })
                    }
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <CreditCard className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>Collect Fee Payment</span>
                    </div>
                    <kbd className="text-[10px] font-mono font-bold text-slate-400">Ctrl+⇧+F</kbd>
                  </button>

                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        window.print();
                      })
                    }
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <Printer className="w-4 h-4 text-teal-500 shrink-0" />
                      <span>Print Active Document</span>
                    </div>
                    <kbd className="text-[10px] font-mono font-bold text-slate-400">Ctrl+P</kbd>
                  </button>

                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        if (onNavigate) onNavigate('id-cards');
                      })
                    }
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <Award className="w-4 h-4 text-purple-500 shrink-0" />
                    <span>Generate ID Cards</span>
                  </button>

                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        if (onNavigate) onNavigate('certificates');
                      })
                    }
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <FileText className="w-4 h-4 text-teal-500 shrink-0" />
                    <span>Issue Transfer Certificate (TC)</span>
                  </button>

                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        if (onNavigate) onNavigate('meetings');
                      })
                    }
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <Calendar className="w-4 h-4 text-blue-500 shrink-0" />
                    <span>Schedule School Meeting</span>
                  </button>

                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        if (onNavigate) onNavigate('school-branding');
                      })
                    }
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <Palette className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>School Branding & Custom Logo</span>
                  </button>

                  {/* No redundant sync option here, use the main indicator */}

                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        window.dispatchEvent(new CustomEvent('open-about-modal'));
                      })
                    }
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <Info className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>About TEQVERSE School ERP</span>
                  </button>

                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        window.dispatchEvent(new CustomEvent('open-disclaimer-modal'));
                      })
                    }
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Institutional EULA &amp; Legal</span>
                  </button>

                  {/* AI & OCR Control Panel Trigger */}
                  {onOpenAiControl && (
                    <button
                      onClick={() => handleQuickAction(onOpenAiControl)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                        isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Settings className="w-4 h-4 text-sky-400 shrink-0" />
                        <span>AI &amp; OCR Control Panel</span>
                      </div>
                      <span className="text-[9px] uppercase tracking-wider bg-sky-500/20 px-1.5 py-0.2 rounded text-sky-400 font-bold">Admin</span>
                    </button>
                  )}

                  {/* Voice Control Quick Action Trigger */}
                  {onToggleVoice && (
                    <button
                      onClick={() => handleQuickAction(onToggleVoice)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-bold cursor-pointer transition-colors ${
                        isVoiceListening
                          ? 'bg-red-500/15 text-red-400'
                          : isDark
                          ? 'hover:bg-slate-900 text-sky-400'
                          : 'hover:bg-sky-50 text-sky-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Mic className={`w-4 h-4 ${isVoiceListening ? 'text-red-400 animate-bounce' : 'text-sky-500'} shrink-0`} />
                        <span>{isVoiceListening ? 'Stop Voice Control' : 'Voice-Controlled Navigation'}</span>
                      </div>
                      <kbd className="text-[10px] font-mono font-bold text-slate-400">Ctrl+⇧+V</kbd>
                    </button>
                  )}

                  {/* Hardware & Permissions Settings Quick Action */}
                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        if (onOpenPermissionsSettings) onOpenPermissionsSettings();
                        else window.dispatchEvent(new CustomEvent('open-permissions-settings-modal'));
                      })
                    }
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-sky-400' : 'hover:bg-slate-100 text-sky-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
                      <span>Hardware &amp; Permissions Settings</span>
                    </div>
                    <span className="text-[9px] uppercase tracking-wider bg-sky-500/20 px-1.5 py-0.2 rounded text-sky-400 font-bold">Sensors</span>
                  </button>

                  {/* Android APK Download Quick Action */}
                  <button
                    onClick={() =>
                      handleQuickAction(() => {
                        if (onOpenApkModal) onOpenApkModal();
                        else window.dispatchEvent(new CustomEvent('open-apk-download-modal'));
                      })
                    }
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-emerald-400' : 'hover:bg-slate-100 text-emerald-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Download Android APK (v1.0.9)</span>
                    </div>
                    <span className="text-[9px] uppercase tracking-wider bg-emerald-500/20 px-1.5 py-0.2 rounded text-emerald-400 font-bold">APK</span>
                  </button>

                  <div className={`my-1 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`} />

                  <button
                    onClick={() => handleQuickAction(toggleTheme)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-900 text-amber-300' : 'hover:bg-slate-100 text-sky-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {isDark ? (
                        <>
                          <Sun className="w-4 h-4 text-amber-400" />
                          <span>Switch to Light Mode</span>
                        </>
                      ) : (
                        <>
                          <Moon className="w-4 h-4 text-sky-600" />
                          <span>Switch to Dark Mode</span>
                        </>
                      )}
                    </div>
                    <kbd className="text-[10px] font-mono font-bold text-slate-400">Ctrl+⇧+D</kbd>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* TEQVERSE AI Assistant Button */}
          {onOpenAiAssistant && (
            <button
              onClick={onOpenAiAssistant}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all shadow-xs bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white shadow-sky-600/20"
              title="TEQVERSE AI Assistant: Ask questions on attendance, fees, exams and operations"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
              <span className="hidden sm:inline">TEQVERSE AI</span>
            </button>
          )}

          {/* Live Google Search Agent & Fact-Checker Button */}
          {onOpenSearchAgent && (
            <button
              onClick={onOpenSearchAgent}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all shadow-xs bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-600/20"
              title="Live Web Search & Fact-Check: Real-time CBSE/State circulars, exam dates, syllabus updates and news"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-200 animate-pulse" />
              <span className="hidden sm:inline">Live Search</span>
            </button>
          )}

          {/* Universal Document OCR Button */}
          {onOpenOcrModal && (
            <button
              onClick={onOpenOcrModal}
              className={`hidden md:flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all shadow-xs border ${
                isDark
                  ? 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
              }`}
              title="Universal Document OCR: Aadhaar, TC, Marksheets & Invoices auto-fill"
            >
              <FileText className="w-3.5 h-3.5 text-sky-400" />
              <span>OCR Scanner</span>
            </button>
          )}

          {/* Voice AI Control Button */}
          {onToggleVoice && (
            <button
              onClick={onToggleVoice}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all shadow-xs border ${
                isVoiceListening
                  ? 'bg-red-500/20 text-red-400 border-red-500/40 animate-pulse ring-1 ring-red-400/50'
                  : isDark
                  ? 'bg-sky-500/10 hover:bg-sky-500/20 border-sky-500/30 text-sky-300'
                  : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
              }`}
              title="Voice Control: Speak commands like 'Open fees' or 'Add student' (Ctrl+Shift+V)"
              aria-label="Voice Control"
            >
              <Mic className={`w-3.5 h-3.5 ${isVoiceListening ? 'text-red-400 animate-bounce' : 'text-sky-500'} shrink-0`} />
              <span className="hidden sm:inline">{isVoiceListening ? 'Listening...' : 'Voice AI'}</span>
            </button>
          )}

          {/* Integrated WireGuard VPN Tunnel Status Pill */}
          <VpnStatusBar isDark={isDark} />

          {/* Hardware & App Permissions Settings Button */}
          <button
            type="button"
            onClick={() => {
              if (onOpenPermissionsSettings) onOpenPermissionsSettings();
              else window.dispatchEvent(new CustomEvent('open-permissions-settings-modal'));
            }}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all border shadow-xs ${
              isDark
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-sky-400 hover:text-sky-300'
                : 'bg-white hover:bg-slate-100 border-slate-300 text-sky-600 hover:text-sky-700'
            }`}
            title="Hardware & Permissions Settings: Camera, Microphone, GPS, Notifications & Storage"
            aria-label="Hardware & Permissions Settings"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden lg:inline">Permissions</span>
          </button>

          {/* Download Android APK Release Button */}
          <button
            type="button"
            onClick={() => {
              if (onOpenApkModal) onOpenApkModal();
              else window.dispatchEvent(new CustomEvent('open-apk-download-modal'));
            }}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all shadow-xs bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20"
            title="Download TEQVERSE Android APK (v1.0.9)"
            aria-label="Download Android APK"
          >
            <Smartphone className="w-3.5 h-3.5 text-white" />
            <span className="hidden sm:inline">Android APK</span>
          </button>

          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all border shadow-xs ${
              isDark
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200 hover:text-white'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
            }`}
            title={`Switch to ${isDark ? 'Light' : 'Dark'} Mode (Ctrl+Shift+D)`}
            aria-label={`Switch to ${isDark ? 'Light' : 'Dark'} Mode`}
          >
            {isDark ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-sky-600" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          {/* Window Screen Fit & Fullscreen Toggle Button */}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all border shadow-xs ${
              isDark
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
                : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700 hover:text-slate-900'
            }`}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fit to Full Window Screen (F11)'}
            aria-label="Toggle Fullscreen"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 text-sky-400" />
                <span className="hidden xl:inline">Standard</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5 text-sky-500" />
                <span className="hidden xl:inline">Fit Screen</span>
              </>
            )}
          </button>

          {/* Import Data button */}
          <button
            onClick={onOpenFirstRun}
            className={`hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition-colors ${
              isDark
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
            }`}
          >
            <Upload className="w-3.5 h-3.5 text-sky-500" />
            <span>Import</span>
          </button>

          {/* Compact User Profile / Role Selector */}
          {(() => {
            const shortRoleName = (r: string) => {
              if (r === 'Super Admin') return 'Admin';
              if (r === 'HR Manager') return 'HR';
              if (r === 'Transport Manager') return 'Transport';
              return r;
            };

            const displayLabel = shortRoleName(currentRole);

            return (
              <div
                className={`flex items-center gap-1.5 border rounded-xl px-2 py-1 ${
                  isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200'
                }`}
              >
                <div className="w-5 h-5 rounded-md bg-gradient-to-tr from-sky-500 to-indigo-600 text-white font-bold flex items-center justify-center text-[10px] overflow-hidden shrink-0">
                  <span>{displayLabel.charAt(0)}</span>
                </div>
                {isSuperAdminUser ? (
                  <select
                    value={currentRole}
                    onChange={e => onRoleChange(e.target.value as UserRole)}
                    className={`bg-transparent text-xs font-semibold outline-none cursor-pointer pr-1 ${
                      isDark ? 'text-slate-200 hover:text-white' : 'text-slate-800 hover:text-slate-950'
                    }`}
                    title="Switch User Role"
                  >
                    {rolesList.map(r => (
                      <option
                        key={r}
                        value={r}
                        className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}
                      >
                        {shortRoleName(r)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span
                    className={`text-xs font-semibold px-1 py-0.5 ${
                      isDark ? 'text-slate-200' : 'text-slate-800'
                    }`}
                  >
                    {displayLabel}
                  </span>
                )}
              </div>
            );
          })()}

          {/* Logout Button */}
          <button
            onClick={onLogout}
            className={`p-1.5 sm:p-2 rounded-xl border transition-colors cursor-pointer ${
              isDark
                ? 'bg-slate-900 hover:bg-rose-500/20 border-slate-800 text-slate-400 hover:text-rose-400'
                : 'bg-slate-100 hover:bg-rose-100 border-slate-200 text-slate-500 hover:text-rose-600'
            }`}
            title="Sign Out of Teqverse School Management"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
