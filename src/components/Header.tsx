import React, { useState, useRef, useEffect } from 'react';
import {
  Shield,
  Settings,
  Sparkles,
  CheckCircle2,
  Globe,
  Sun,
  Moon,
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
  Printer,
  Smartphone,
  Palette,
  Info,
  ShieldCheck,
  Menu,
  Maximize2,
  Minimize2,
  Wifi,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import { LicenseInfo, UserRole, SchoolStoreData } from '../types';
import { TeqverseLogo } from './TeqverseLogo';
import { useTheme } from '../context/ThemeContext';
import { NavItemKey } from './Sidebar';
import { DatabaseSyncStatusIndicator } from './DatabaseSyncStatusIndicator';
import { NotificationBellPopover } from './NotificationBellPopover';
import { PWAInstallButton } from './PWAInstallButton';
import { hasPermission } from '../services/permissionService';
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
  isAltShortcutsOpen?: boolean;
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
  onOpenSearch,
  onNavigate,
  academicYear = '2025-2026',
  onOpenAddStudent,
  onOpenApkModal,
  onOpenPermissionsSettings,
  onToggleVoice,
  isVoiceListening = false,
  onOpenAiAssistant,
  onOpenSearchAgent,
  onOpenOcrModal,
  onOpenAiControl,
  availableRoles,
  isSuperAdminUser = false,
  isSidebarCollapsed = false,
  onToggleSidebar,
  onToggleMobileMenu,
  isAltShortcutsOpen = false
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
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<SyncEngineStatus>(() => syncEngine.getStatus());

  useEffect(() => {
    const handleSyncUpdated = (e: any) => {
      setSyncStatus(e?.detail || syncEngine.getStatus());
      if (typeof navigator !== 'undefined') {
        setIsBrowserOnline(navigator.onLine);
      }
    };
    const handleBrowserOnline = () => {
      setIsBrowserOnline(true);
      setSyncStatus(syncEngine.getStatus());
    };
    const handleBrowserOffline = () => {
      setIsBrowserOnline(false);
      setSyncStatus(syncEngine.getStatus());
    };

    window.addEventListener('teqverse_sync_updated', handleSyncUpdated);
    window.addEventListener('online', handleBrowserOnline);
    window.addEventListener('offline', handleBrowserOffline);

    return () => {
      window.removeEventListener('teqverse_sync_updated', handleSyncUpdated);
      window.removeEventListener('online', handleBrowserOnline);
      window.removeEventListener('offline', handleBrowserOffline);
    };
  }, []);

  const connectivityMode: 'online' | 'syncing' | 'offline' =
    !isBrowserOnline || !syncStatus.isOnline
      ? 'offline'
      : syncStatus.isSyncing
      ? 'syncing'
      : 'online';

  useEffect(() => {
    const handlePlanChange = () => {
      setCurrentPreviewMode(getPreviewPlan());
      setEvaluatedPlan(getActiveEvaluatedPlan(license));
    };
    window.addEventListener('teqverse-preview-plan-changed', handlePlanChange);
    return () => window.removeEventListener('teqverse-preview-plan-changed', handlePlanChange);
  }, [license]);

  // Close dropdowns when clicking outside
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
      className={`sticky top-0 z-50 w-full max-w-full select-none transition-colors duration-150 no-print print:hidden ${
        isDark
          ? 'bg-[#040e20] border-b border-slate-800 text-slate-100 shadow-md'
          : 'bg-white border-b border-slate-200 text-slate-900 shadow-xs'
      }`}
    >
      {/* Topmost License Status Banner: Fits 100% screen width */}
      <div
        className={`w-full px-3 sm:px-5 py-1 flex items-center justify-between gap-2 text-[11px] font-medium transition-colors border-b ${
          license.isEvaluation || license.status === 'Trial'
            ? isDark
              ? 'bg-amber-950/40 border-amber-900/60 text-amber-300'
              : 'bg-amber-50 border-amber-200 text-amber-900'
            : isDark
            ? 'bg-[#021827] border-cyan-950/80 text-emerald-400'
            : 'bg-sky-50/70 border-sky-100 text-emerald-700'
        }`}
      >
        <div className="flex items-center gap-2 font-mono min-w-0 truncate">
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
              <span className="font-extrabold tracking-wider uppercase text-amber-500 truncate">
                7-DAY EVALUATION TRIAL
              </span>
              <span className="px-2 py-0.2 rounded-full font-bold text-[10px] bg-amber-500/20 text-amber-400 border border-amber-500/30 shrink-0">
                {license.daysRemaining} DAYS LEFT
              </span>
              <span className={`hidden md:inline ${isDark ? 'text-slate-600' : 'text-slate-300'}`}>|</span>
              <span className={`hidden md:inline truncate ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                QUOTA: <strong>{activeStudentsCount} / {license.studentLimit} STUDENTS</strong>
              </span>
            </>
          ) : (
            <>
              <span
                className={`font-extrabold tracking-wider uppercase truncate ${
                  isDark ? 'text-emerald-300' : 'text-emerald-800'
                }`}
              >
                {license.plan} COMMERCIAL LICENSE ACTIVE
              </span>
              <span className={`hidden sm:inline ${isDark ? 'text-slate-600' : 'text-slate-300'}`}>|</span>
              <span className={`hidden sm:inline truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Node: <strong className="font-mono text-slate-300">{license.machineId}</strong>
              </span>
              <span className={`hidden lg:inline ${isDark ? 'text-slate-600' : 'text-slate-300'}`}>•</span>
              <span className={`hidden lg:inline shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                {license.daysRemaining} days active
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Persistent Connectivity & Offline-Readiness Status Badge (Green: Online, Yellow: Syncing, Red: Offline) */}
          <div
            data-testid="header-connectivity-badge"
            data-connectivity-status={connectivityMode}
            onClick={() => {
              if (!syncStatus.isSyncing) {
                syncEngine.triggerSync(true);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer select-none ${
              connectivityMode === 'online'
                ? isDark
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                : connectivityMode === 'syncing'
                ? isDark
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                : isDark
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25'
                : 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100'
            }`}
            title={
              connectivityMode === 'online'
                ? `Online & Offline-Ready • Local outbox & cache active (${syncStatus.pendingCount} pending)`
                : connectivityMode === 'syncing'
                ? `Syncing changes with authoritative database (${syncStatus.pendingCount} pending)...`
                : `Offline Mode Active • ERP ready for offline operation (${syncStatus.pendingCount} queued in outbox)`
            }
          >
            <span className="relative flex h-2 w-2 shrink-0">
              {connectivityMode !== 'offline' && (
                <span
                  className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                    connectivityMode === 'online' ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
              )}
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  connectivityMode === 'online'
                    ? 'bg-emerald-500'
                    : connectivityMode === 'syncing'
                    ? 'bg-amber-400'
                    : 'bg-rose-500'
                }`}
              />
            </span>
            {connectivityMode === 'syncing' ? (
              <RefreshCw className="w-3 h-3 animate-spin text-amber-400 shrink-0" />
            ) : connectivityMode === 'online' ? (
              <Wifi className="w-3 h-3 text-emerald-500 shrink-0" />
            ) : (
              <WifiOff className="w-3 h-3 text-rose-400 shrink-0" />
            )}
            <span>
              {connectivityMode === 'online'
                ? 'Online'
                : connectivityMode === 'syncing'
                ? 'Syncing'
                : 'Offline'}
            </span>
            <span className="hidden md:inline opacity-80 font-mono text-[9px]">
              {connectivityMode === 'online'
                ? '• Offline Ready'
                : connectivityMode === 'syncing'
                ? `• ${syncStatus.pendingCount} queued`
                : `• Local Outbox (${syncStatus.pendingCount})`}
            </span>
          </div>

          {isSuperAdminUser && (
            <div className="hidden sm:flex items-center gap-1 bg-slate-900/90 border border-amber-500/30 rounded-lg px-2 py-0.5 text-[10px]">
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
            className={`px-2.5 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer border shrink-0 ${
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

      {/* Main Header Row: Fits 100% of screen width with zero horizontal overflow */}
      <div className="w-full px-3 sm:px-5 py-2 flex items-center justify-between gap-2">
        {/* Left Branding & Sidebar Toggle */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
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

          <div className="flex items-center gap-2">
            <TeqverseLogo
              variant={isDark ? 'white' : 'normal'}
              size="sm"
              showTagline={false}
              customLogoUrl={institutionLogoUrl}
            />
            <span
              className={`hidden md:inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                isDark
                  ? 'bg-sky-500/20 text-sky-400 border-sky-500/30'
                  : 'bg-sky-100 text-sky-700 border-sky-200'
              }`}
            >
              {currentRole}
            </span>
          </div>
        </div>

        {/* Center: Universal Search Bar Trigger (Fluid width so header always fits screen) */}
        <div className="flex-1 min-w-[120px] max-w-md mx-1 sm:mx-2">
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
            <div className="flex items-center gap-2 truncate min-w-0">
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

            <kbd
              className={`hidden sm:inline-flex items-center gap-0.5 ml-2 px-1.5 py-0.5 text-[10px] font-mono font-bold rounded border shrink-0 ${
                isDark
                  ? 'bg-slate-900 text-slate-400 border-slate-700/80'
                  : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Right Action Tools: Compact, balanced, fits equal to screen width */}
        <div className="flex items-center gap-1.5 sm:gap-2 text-xs shrink-0">
          {/* Academic Year Badge */}
          <div
            className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border ${
              isDark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
            title="Active Academic Year"
          >
            <Calendar className="w-3.5 h-3.5 text-blue-500" />
            <span>AY: {academicYear}</span>
          </div>

          {/* Notification Bell */}
          <NotificationBellPopover store={store} onNavigate={onNavigate} />

          {/* PWA Install Button (if installable) */}
          <PWAInstallButton />

          {/* Single Authoritative Sync Engine Status Indicator (Battery icon removed) */}
          <DatabaseSyncStatusIndicator
            onOpenConflictModal={() => {
              window.dispatchEvent(new CustomEvent('open-sync-conflict-modal'));
            }}
            onOpenDiagnostics={() => {
              window.dispatchEvent(new CustomEvent('open-data-diagnostics-modal'));
            }}
          />



          {/* Quick Actions Dropdown Button */}
          <div className="relative" ref={quickActionsRef}>
            <button
              onClick={() => setIsQuickActionsOpen(!isQuickActionsOpen)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all border shadow-xs ${
                isDark
                  ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/30 text-sky-300'
                  : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
              }`}
              title="Quick Actions & Tools"
            >
              <Zap className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
              <span className="hidden md:inline">Quick Actions</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  isQuickActionsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isQuickActionsOpen && (
              <div
                className={`absolute right-0 mt-2 w-60 sm:w-64 rounded-2xl border shadow-2xl p-1.5 z-50 animate-in fade-in duration-100 max-h-[80vh] overflow-y-auto ${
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
                      <span>Today&apos;s Briefing &amp; Actions</span>
                    </div>
                    <span className="text-[9px] font-black uppercase bg-sky-500/20 px-1.5 py-0.2 rounded text-sky-400">Live</span>
                  </button>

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

                  {onOpenSearchAgent && (
                    <button
                      onClick={() => handleQuickAction(onOpenSearchAgent)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-bold cursor-pointer transition-colors ${
                        isDark ? 'hover:bg-slate-900 text-emerald-300' : 'hover:bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Live Web Search &amp; Fact-Check</span>
                      </div>
                      <span className="text-[9px] font-black uppercase bg-emerald-500/20 px-1.5 py-0.2 rounded text-emerald-400">Live</span>
                    </button>
                  )}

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

                  {/* Quick Action Item 1: Admit New Scholar */}
                  {hasPermission(store, currentRole, 'students', 'create') && (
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
                  )}

                  {/* Quick Action Item 2: Mark Daily Roll Call */}
                  {hasPermission(store, currentRole, 'attendance', 'view') && (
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
                  )}

                  {/* Quick Action Item 3: Collect Fee Payment */}
                  {hasPermission(store, currentRole, 'fees', 'view') && (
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
                  )}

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

                  {/* Generate ID Cards */}
                  {hasPermission(store, currentRole, 'id-cards', 'view') && (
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
                  )}

                  {/* Issue Transfer Certificate */}
                  {hasPermission(store, currentRole, 'certificates', 'view') && (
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
                  )}

                  {/* Admin-only branding */}
                  {(isSuperAdminUser || currentRole === 'Super Admin' || currentRole === 'School Admin') && (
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
                      <span>School Branding &amp; Custom Logo ({institutionName})</span>
                    </button>
                  )}

                  {/* Admin-only data import */}
                  {(isSuperAdminUser || currentRole === 'Super Admin' || currentRole === 'School Admin') && (
                    <button
                      onClick={() => handleQuickAction(onOpenFirstRun)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors ${
                        isDark ? 'hover:bg-slate-900 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <Upload className="w-4 h-4 text-sky-500 shrink-0" />
                      <span>Import Bulk Student / ERP Data</span>
                    </button>
                  )}

                  {/* Admin-only AI Control Panel */}
                  {(isSuperAdminUser || currentRole === 'Super Admin' || currentRole === 'School Admin') && onOpenAiControl && (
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
                      <span>Download Android APK (v1.1.2)</span>
                    </div>
                    <span className="text-[9px] uppercase tracking-wider bg-emerald-500/20 px-1.5 py-0.2 rounded text-emerald-400 font-bold">APK</span>
                  </button>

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
                </div>
              </div>
            )}
          </div>

          {/* TEQVERSE AI Assistant Button */}
          {onOpenAiAssistant && (
            <button
              onClick={onOpenAiAssistant}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-bold text-xs cursor-pointer transition-all shadow-xs bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white shadow-sky-600/20"
              title="TEQVERSE AI Assistant"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden lg:inline">TEQVERSE AI</span>
            </button>
          )}

          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            className={`p-1.5 sm:p-2 rounded-xl border transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200 hover:text-white'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
            }`}
            title={`Switch to ${isDark ? 'Light' : 'Dark'} Mode (Ctrl+Shift+D)`}
            aria-label={`Switch to ${isDark ? 'Light' : 'Dark'} Mode`}
          >
            {isDark ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-sky-600" />
            )}
          </button>

          {/* Fullscreen Toggle Button */}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className={`hidden sm:flex p-2 rounded-xl border transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
                : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700 hover:text-slate-900'
            }`}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fit to Full Window Screen (F11)'}
            aria-label="Toggle Fullscreen"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5 text-sky-400" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-sky-500" />
            )}
          </button>

          {/* Compact User Role Selector */}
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
