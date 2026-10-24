import React, { useState, useEffect } from 'react';
import {
  ChevronDown,
  Upload,
  Fingerprint,
  FileSpreadsheet,
  LogOut,
  Calendar,
  Building,
  GraduationCap,
  X,
  ChevronLeft,
  ChevronRight,
  Menu,
  RefreshCw,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { PlanType, UserRole, SchoolStoreData, CanonicalPlan } from '../types';
import { useTheme } from '../context/ThemeContext';
import { hasPermission } from '../services/permissionService';
import { getActiveEvaluatedPlan, PLAN_RANKS, FeatureKey } from '../services/licenseService';
import { syncEngine, SyncEngineStatus } from '../services/syncEngine';
import { LockBadge } from './common/LockBadge';
import { ModuleIcon, ModuleIconColor } from './common/ModuleIcon';
import { TeqverseLogo } from './TeqverseLogo';

export type NavItemKey =
  | 'today'
  | 'dashboard'
  | 'ai-intelligence'
  | 'ai-document-intelligence'
  | 'students'
  | 'admissions'
  | 'classes'
  | 'attendance'
  | 'timetable'
  | 'exams'
  | 'hall-tickets'
  | 'fees'
  | 'fee-history'
  | 'fee-statement'
  | 'fee-reports'
  | 'accounts'
  | 'basic-reports'
  | 'advanced-reports'
  | 'analytics'
  | 'ai-reports'
  | 'sms'
  | 'whatsapp'
  | 'automation'
  | 'teqverse-ai'
  | 'hostel'
  | 'id-cards'
  | 'certificates'
  | 'meetings'
  | 'events'
  | 'invitations'
  | 'library'
  | 'transport'
  | 'inventory'
  | 'staff'
  | 'payroll'
  | 'school-branding'
  | 'user-roles'
  | 'lan-offline'
  | 'backup-data'
  | 'advanced-backup'
  | 'multi-campus'
  | 'api-access'
  | 'subscription-license'
  | 'requests'
  | 'utilities';

interface SidebarProps {
  currentTab: NavItemKey;
  onTabChange: (tab: NavItemKey) => void;
  currentPlan: PlanType;
  currentRole?: UserRole;
  store: SchoolStoreData;
  onOpenImport?: () => void;
  onOpenApkModal?: () => void;
  onOpenOcrModal?: () => void;
  onOpenAiAssistant?: () => void;
  onOpenAiControl?: () => void;
  onOpenBiometricModal?: () => void;
  onOpenBulkWizard?: (entity?: 'students' | 'staff') => void;
  onLogout?: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItemDef {
  key: NavItemKey;
  label: string;
  iconName: string;
  badge?: string;
  color?: ModuleIconColor;
  requiredPlan?: CanonicalPlan;
  featureKey?: FeatureKey;
}

interface NavSectionDef {
  title: string;
  items: NavItemDef[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onTabChange,
  currentPlan,
  currentRole = 'Super Admin',
  store,
  onOpenImport,
  onOpenApkModal,
  onOpenOcrModal,
  onOpenAiAssistant,
  onOpenAiControl,
  onOpenBiometricModal,
  onOpenBulkWizard,
  onLogout,
  isCollapsed = false,
  onToggleCollapse,
  isMobileOpen = false,
  onCloseMobile
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [evaluatedPlan, setEvaluatedPlan] = useState<CanonicalPlan>(() => getActiveEvaluatedPlan());

  useEffect(() => {
    const handlePlanChange = () => {
      setEvaluatedPlan(getActiveEvaluatedPlan());
    };
    window.addEventListener('teqverse-preview-plan-changed', handlePlanChange);
    return () => window.removeEventListener('teqverse-preview-plan-changed', handlePlanChange);
  }, []);

  const sections: NavSectionDef[] = [
    {
      title: 'DAILY OPERATIONS & INTELLIGENCE',
      items: [
        { key: 'dashboard', label: 'Executive Dashboard', iconName: 'dashboard', color: 'blue' },
        { key: 'today', label: "Today's Briefing & Actions", iconName: 'today', color: 'cyan', badge: 'Live' },
        { key: 'students', label: 'Students Directory', iconName: 'students', color: 'blue', badge: 'Active' },
        { key: 'classes', label: 'Classes & Sections', iconName: 'classes', color: 'purple' },
        { key: 'attendance', label: 'Attendance Registry', iconName: 'attendance', color: 'orange' }
      ]
    },
    {
      title: 'FEES & TREASURY',
      items: [
        { key: 'fees', label: 'Collect Fee & Receipts', iconName: 'fees', color: 'purple', badge: 'Cashier' },
        { key: 'fee-history', label: 'Payment History Ledger', iconName: 'fee-history', color: 'indigo', requiredPlan: 'PRO', featureKey: 'feePaymentHistory' },
        { key: 'fee-statement', label: 'Student Fee Statement', iconName: 'fee-statement', color: 'teal', requiredPlan: 'PRO', featureKey: 'feeStatement' },
        { key: 'fee-reports', label: 'Advanced Fee Reports', iconName: 'fee-reports', color: 'blue', requiredPlan: 'PRO', featureKey: 'feeAdvancedReports' },
        { key: 'accounts', label: 'Accounts & Daybook', iconName: 'accounts', color: 'orange', badge: 'Ledger', requiredPlan: 'PRO', featureKey: 'feeLedger' }
      ]
    },
    {
      title: 'EXAMS & ACADEMICS',
      items: [
        { key: 'timetable', label: 'Class Timetable', iconName: 'timetable', color: 'blue' },
        { key: 'exams', label: 'Exams & Marks', iconName: 'exams', color: 'red' },
        { key: 'hall-tickets', label: 'Hall Ticket Generator', iconName: 'hall-tickets', color: 'red', badge: 'Admit', requiredPlan: 'PRO', featureKey: 'hallTickets' },
        { key: 'id-cards', label: 'ID Cards Generator', iconName: 'id-cards', color: 'blue', badge: 'Badges', requiredPlan: 'PRO', featureKey: 'advancedIdCards' },
        { key: 'certificates', label: 'Certificate Generator', iconName: 'certificates', color: 'indigo', badge: 'TC/Bona', requiredPlan: 'PRO', featureKey: 'advancedCertificates' },
        { key: 'invitations', label: 'Event Invitations', iconName: 'invitations', color: 'purple', badge: '18 Styles', requiredPlan: 'PRO', featureKey: 'eventsInvitations' }
      ]
    },
    {
      title: 'CAMPUS & LOGISTICS',
      items: [
        { key: 'staff', label: 'Staff Directory', iconName: 'staff', color: 'pink' },
        { key: 'payroll', label: 'HR & Payroll Payslips', iconName: 'payroll', color: 'purple', requiredPlan: 'PREMIUM', featureKey: 'payroll' },
        { key: 'transport', label: 'Transport Fleet & GPS', iconName: 'transport', color: 'amber', requiredPlan: 'PRO', featureKey: 'transportFleet' },
        { key: 'library', label: 'Central Library', iconName: 'library', color: 'purple', requiredPlan: 'PRO', featureKey: 'libraryBasic' },
        { key: 'hostel', label: 'Hostel & Boarding', iconName: 'hostel', color: 'green', requiredPlan: 'PRO', featureKey: 'hostel' },
        { key: 'inventory', label: 'Inventory & Assets', iconName: 'inventory', color: 'amber', requiredPlan: 'PRO', featureKey: 'inventoryBasic' }
      ]
    },
    {
      title: 'REPORTS & INSIGHTS',
      items: [
        { key: 'basic-reports', label: 'Basic Reports', iconName: 'basic-reports', color: 'green', featureKey: 'basicReports' },
        { key: 'advanced-reports', label: 'Advanced 100+ Reports', iconName: 'advanced-reports', color: 'green', requiredPlan: 'PRO', featureKey: 'advancedReports' },
        { key: 'analytics', label: 'Visual Analytics', iconName: 'analytics', color: 'teal', requiredPlan: 'PREMIUM', featureKey: 'advancedAnalytics' },
        { key: 'ai-reports', label: 'AI Forecasting Reports', iconName: 'ai-reports', color: 'purple', requiredPlan: 'PREMIUM', featureKey: 'aiReports' }
      ]
    },
    {
      title: 'COMMUNICATION & NOTICES',
      items: [
        { key: 'requests', label: 'Feedback & Service Requests', iconName: 'meetings', color: 'cyan', badge: 'Helpdesk' },
        { key: 'meetings', label: 'Official Circulars & Notices', iconName: 'meetings', color: 'pink', badge: 'Notices' },
        { key: 'events', label: 'Events & Calendar', iconName: 'events', color: 'blue' },
        { key: 'sms', label: 'SMS Gateway', iconName: 'sms', color: 'blue', requiredPlan: 'PRO', featureKey: 'sms' },
        { key: 'whatsapp', label: 'WhatsApp Dispatcher', iconName: 'whatsapp', color: 'green', requiredPlan: 'PRO', featureKey: 'whatsapp' },
        { key: 'automation', label: 'Automated Parent Alerts', iconName: 'notifications', color: 'pink', requiredPlan: 'PREMIUM', featureKey: 'automation' }
      ]
    },
    {
      title: 'UTILITIES & INTELLIGENCE',
      items: [
        { key: 'utilities', label: 'Utilities & System Tools', iconName: 'utilities', color: 'teal', badge: 'Tools' },
        { key: 'teqverse-ai', label: 'TEQVERSE AI Copilot', iconName: 'teqverse-ai', color: 'purple', badge: 'AI Copilot', requiredPlan: 'PREMIUM', featureKey: 'teqverseAI' },
        { key: 'ai-intelligence', label: 'Document OCR & Intelligence', iconName: 'ai-intelligence', color: 'cyan', badge: 'OCR Engine', requiredPlan: 'PREMIUM', featureKey: 'advancedDocumentProcessing' }
      ]
    },
    {
      title: 'SYSTEM & SECURITY',
      items: [
        { key: 'backup-data', label: 'Database Backup & Sync', iconName: 'backup-data', color: 'red' },
        { key: 'advanced-backup', label: 'Advanced Cloud Vault', iconName: 'advanced-backup', color: 'red', requiredPlan: 'PREMIUM', featureKey: 'advancedBackup' },
        { key: 'multi-campus', label: 'Multi-Campus Support', iconName: 'multi-campus', color: 'purple', requiredPlan: 'ENTERPRISE', featureKey: 'multiCampus' },
        { key: 'api-access', label: 'Developer API Access', iconName: 'api-access', color: 'indigo', requiredPlan: 'ENTERPRISE', featureKey: 'apiAccess' },
        { key: 'school-branding', label: 'School Identity & Crest', iconName: 'school-branding', color: 'purple', badge: 'Brand', requiredPlan: 'ENTERPRISE', featureKey: 'customBranding' },
        { key: 'user-roles', label: 'Roles & Security RBAC', iconName: 'user-roles', color: 'cyan', badge: 'Security', requiredPlan: 'ENTERPRISE', featureKey: 'enterpriseRbac' },
        { key: 'lan-offline', label: 'Offline LAN Standalone Hub', iconName: 'lan-offline', color: 'teal', requiredPlan: 'PREMIUM', featureKey: 'advancedBackup' },
        { key: 'subscription-license', label: 'Commercial Licensing', iconName: 'subscription-license', color: 'amber', badge: 'Tier' }
      ]
    }
  ];

  const getSectionForTab = (tab: NavItemKey) => {
    return sections.find(sec => sec.items.some(it => it.key === tab))?.title || 'DAILY OPERATIONS & INTELLIGENCE';
  };

  const [openSection, setOpenSection] = useState<string | null>(() => getSectionForTab(currentTab));
  const [syncStatus, setSyncStatus] = useState<SyncEngineStatus>(() => syncEngine.getStatus());
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const handleSyncUpdate = (e: any) => {
      setSyncStatus(e.detail || syncEngine.getStatus());
    };
    window.addEventListener('teqverse_sync_updated', handleSyncUpdate);
    return () => window.removeEventListener('teqverse_sync_updated', handleSyncUpdate);
  }, []);

  const handleManualCloudSync = async () => {
    if (syncStatus.isSyncing) return;
    setSyncFeedback(null);
    const res = await syncEngine.triggerSync(true);
    if (res.success) {
      const msg =
        res.message ||
        `Synced with Cloud (${res.pushed} pushed, ${res.pulled} pulled)`;
      setSyncFeedback({ type: 'success', text: msg });
      setTimeout(() => setSyncFeedback(null), 5000);
    } else {
      setSyncFeedback({
        type: 'error',
        text: res.error || res.message || 'Cloud sync failed. Check connection.'
      });
    }
  };

  useEffect(() => {
    const parentSection = sections.find(sec => sec.items.some(it => it.key === currentTab));
    if (parentSection) {
      setOpenSection(parentSection.title);
    }
  }, [currentTab]);

  const handleToggleSection = (sectionTitle: string) => {
    setOpenSection(prev => (prev === sectionTitle ? null : sectionTitle));
  };

  const handleItemClick = (item: NavItemDef, isLocked: boolean, sectionTitle: string) => {
    setOpenSection(sectionTitle);
    if (isLocked) {
      window.dispatchEvent(
        new CustomEvent('open-feature-locked-modal', {
          detail: {
            featureKey: item.featureKey,
            featureName: item.label,
            requiredPlan: item.requiredPlan,
            currentPlan: evaluatedPlan
          }
        })
      );
      return;
    }
    onTabChange(item.key);
    onCloseMobile?.();
  };

  return (
    <>
      {/* Mobile Drawer Overlay Backdrop */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-40 lg:hidden animate-in fade-in duration-200"
          aria-hidden="true"
        />
      )}

      <aside
        className={`
          ${isMobileOpen ? 'fixed inset-y-0 left-0 z-50 w-72 translate-x-0 shadow-2xl' : 'fixed lg:static inset-y-0 left-0 -translate-x-full lg:translate-x-0'}
          ${isCollapsed ? 'lg:w-18' : 'lg:w-64 xl:w-68'}
          shrink-0 flex flex-col h-full overflow-y-auto custom-scrollbar select-none transition-all duration-200 border-r
          ${isDark ? 'bg-[#040e20] border-slate-800 text-slate-200' : 'bg-white border-slate-200 text-slate-800 shadow-sm'}
        `}
      >
        {/* 1. Sidebar Brand Header with Original TEQVERSE Logo Asset */}
        <div className={`p-3.5 pb-2 border-b transition-colors ${
          isDark ? 'border-slate-800/80 bg-[#030c1c]' : 'border-slate-200/90 bg-slate-50/80'
        }`}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <TeqverseLogo variant="auto" size="sm" showTagline={false} />
              {!isCollapsed && (
                <span className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded border transition-colors ${
                  isDark
                    ? 'bg-blue-500/20 text-cyan-300 border-cyan-400/30'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}>
                  {store.profile.board || 'CBSE'}
                </span>
              )}
            </div>

            {/* Mobile Close Button (X) or Desktop Collapse Toggle */}
            <div className="flex items-center gap-1">
              {isMobileOpen && (
                <button
                  type="button"
                  onClick={onCloseMobile}
                  className={`lg:hidden p-1.5 rounded-lg border cursor-pointer ${
                    isDark ? 'border-slate-700 text-slate-400 hover:text-white' : 'border-slate-300 text-slate-600 hover:text-slate-900'
                  }`}
                  aria-label="Close Sidebar"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              {onToggleCollapse && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  className={`hidden lg:flex p-1.5 rounded-lg border transition-colors cursor-pointer ${
                    isDark ? 'border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white' : 'border-slate-200 hover:bg-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                  title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar to Icon Rail'}
                  aria-label="Toggle Collapse"
                >
                  {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </div>

          {!isCollapsed && (
            <div className="space-y-0.5">
              <div className={`text-xs font-bold truncate transition-colors ${
                isDark ? 'text-white' : 'text-slate-900'
              }`} title={store.profile.name}>
                {store.profile.name || 'TEQVERSE School Management'}
              </div>
              <div className={`flex items-center justify-between text-[10px] transition-colors ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}>
                <span>Academic: {store.profile.academicYear || '2025-2026'}</span>
                <span className="text-emerald-500 font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Online
                </span>
              </div>
            </div>
          )}
        </div>

        <div className={`p-2.5 space-y-3 flex-1 ${isCollapsed ? 'px-1.5' : ''}`}>
          {/* Administrator Node Profile Card */}
          {!isCollapsed ? (
            <div className={`p-2.5 rounded-xl border transition-colors ${
              isDark
                ? 'border-slate-800 bg-slate-900/60 shadow-xs'
                : 'border-slate-200 bg-slate-50/80 shadow-xs'
            }`}>
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-black flex items-center justify-center text-[11px] shrink-0 shadow-xs">
                  {currentRole.slice(0, 2).toUpperCase()}
                </div>
                <div className="truncate">
                  <div className={`text-xs font-bold truncate transition-colors ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}>
                    {currentRole === 'Super Admin' ? 'Admin Node' : `${currentRole}`}
                  </div>
                  <div className={`text-[10px] font-medium truncate transition-colors ${
                    isDark ? 'text-cyan-300' : 'text-blue-600'
                  }`}>
                    Role: {currentRole}
                  </div>
                </div>
              </div>

              {onOpenImport && (
                <button
                  onClick={onOpenImport}
                  className={`w-full mt-2 py-1 px-2 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors border ${
                    isDark
                      ? 'bg-slate-800/80 hover:bg-slate-800 text-cyan-200 border-cyan-400/20'
                      : 'bg-white hover:bg-slate-100 text-blue-700 border-slate-200 shadow-xs'
                  }`}
                >
                  <Upload className={`w-3 h-3 ${isDark ? 'text-cyan-300' : 'text-blue-600'}`} />
                  <span>Import Students / Staff CSV</span>
                </button>
              )}
            </div>
          ) : (
            <div
              className={`w-10 h-10 mx-auto rounded-xl border flex items-center justify-center text-xs font-black shadow-xs cursor-pointer ${
                isDark ? 'bg-slate-900 border-slate-800 text-sky-400' : 'bg-slate-100 border-slate-200 text-sky-700'
              }`}
              title={`Logged in as ${currentRole}`}
            >
              {currentRole.slice(0, 2).toUpperCase()}
            </div>
          )}

          {/* Navigation Sections with Accordion Toggles & Colorful Icons */}
          {sections.map(section => {
            const visibleItems = section.items.filter(item =>
              hasPermission(store, currentRole, item.key, 'view')
            );

            if (visibleItems.length === 0) return null;

            const isOpen = isCollapsed ? true : openSection === section.title;
            const hasActiveChild = visibleItems.some(item => item.key === currentTab);

            return (
              <div key={section.title} className="space-y-1">
                {!isCollapsed ? (
                  <button
                    type="button"
                    onClick={() => handleToggleSection(section.title)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer select-none group ${
                      isDark
                        ? isOpen
                          ? 'text-cyan-300 bg-slate-800/80'
                          : hasActiveChild
                          ? 'text-blue-400 font-extrabold'
                          : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
                        : isOpen
                        ? 'text-blue-700 bg-blue-50/90 font-black'
                        : hasActiveChild
                        ? 'text-blue-600 font-extrabold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                    title={`Toggle ${section.title} section`}
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      {hasActiveChild && (
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isDark ? 'bg-cyan-400' : 'bg-blue-600'}`} />
                      )}
                      <span className="truncate">{section.title}</span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className={`text-[9px] font-mono px-1.5 py-0.2 rounded transition-colors ${
                        isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200/80 text-slate-700'
                      }`}>
                        {visibleItems.length}
                      </span>
                      <ChevronDown
                        className={`w-3 h-3 transition-transform duration-200 ${
                          isOpen
                            ? isDark ? 'rotate-0 text-cyan-300' : 'rotate-0 text-blue-600'
                            : '-rotate-90 opacity-60'
                        }`}
                      />
                    </div>
                  </button>
                ) : (
                  <div className="my-1.5 border-t border-slate-700/40 dark:border-slate-800" />
                )}

                {isOpen && (
                  <div className={`space-y-0.5 animate-in fade-in slide-in-from-top-1 duration-150 ${isCollapsed ? 'flex flex-col items-center' : 'pl-0.5'}`}>
                    {visibleItems.map(item => {
                      const isActive = currentTab === item.key;
                      const reqPlan = item.requiredPlan;
                      const reqRank = reqPlan ? (PLAN_RANKS[reqPlan] || 1) : 1;
                      const currRank = PLAN_RANKS[evaluatedPlan] || 4;
                      const isLocked = reqRank > currRank;

                      if (isCollapsed) {
                        return (
                          <button
                            key={`${section.title}-${item.key}-${item.label}`}
                            onClick={() => handleItemClick(item, isLocked, section.title)}
                            title={`${item.label}${isLocked ? ` (${item.requiredPlan} Plan)` : ''}`}
                            className={`w-10 h-10 rounded-xl flex items-center justify-center relative transition-all cursor-pointer ${
                              isActive
                                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 ring-2 ring-blue-400'
                                : isDark
                                ? 'hover:bg-slate-800/80 text-slate-300 hover:text-white'
                                : 'hover:bg-slate-100 text-slate-700 hover:text-slate-900'
                            }`}
                          >
                            <ModuleIcon
                              name={item.iconName}
                              color={item.color}
                              size="sm"
                              shadow={!isActive}
                              className={isActive ? 'ring-1 ring-white/40' : ''}
                            />
                            {isLocked && (
                              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-500" />
                            )}
                          </button>
                        );
                      }

                      return (
                        <button
                          key={`${section.title}-${item.key}-${item.label}`}
                          onClick={() => handleItemClick(item, isLocked, section.title)}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                            isActive
                              ? 'bg-blue-600 text-white font-bold shadow-md shadow-blue-600/30 ring-1 ring-blue-400/50'
                              : isDark
                              ? 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                              : 'text-slate-700 hover:bg-slate-100/90 hover:text-slate-900'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <ModuleIcon
                              name={item.iconName}
                              color={item.color}
                              size="sm"
                              shadow={!isActive}
                              className={isActive ? 'ring-1 ring-white/40' : ''}
                            />
                            <span className={`truncate text-[11px] ${isActive ? 'font-bold text-white' : ''}`}>
                              {item.label}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isLocked && item.requiredPlan && (
                              <LockBadge requiredPlan={item.requiredPlan} />
                            )}
                            {!isLocked && item.badge && (
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full transition-colors ${
                                  isActive
                                    ? 'bg-white/20 text-white'
                                    : isDark
                                    ? 'bg-slate-800 text-slate-300'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Quick Action Tools Hub */}
        <div className={`p-2.5 border-t space-y-1.5 transition-colors ${
          isDark ? 'border-slate-800 bg-[#030c1c]' : 'border-slate-200 bg-slate-50/80'
        }`}>
          {!isCollapsed ? (
            <>
              {onOpenAiAssistant && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenAiAssistant();
                    onCloseMobile?.();
                  }}
                  className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs shadow-xs cursor-pointer transition-all"
                >
                  <div className="flex items-center gap-1.5">
                    <ModuleIcon name="teqverse-ai" size="xs" shadow={false} />
                    <span>TEQVERSE AI Copilot</span>
                  </div>
                  <span className="text-[9px] uppercase tracking-wider bg-white/20 px-1 py-0.2 rounded font-black">
                    Ask AI
                  </span>
                </button>
              )}

              {onOpenBiometricModal && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenBiometricModal();
                    onCloseMobile?.();
                  }}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                    isDark
                      ? 'border-emerald-500/30 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-300'
                      : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100/70 text-emerald-800'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <Fingerprint className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                    <span className="text-[11px]">Biometric Scanner</span>
                  </div>
                  <span className={`text-[9px] font-mono font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>USB Hub</span>
                </button>
              )}

              {onOpenBulkWizard && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenBulkWizard('students');
                    onCloseMobile?.();
                  }}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                    isDark
                      ? 'border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-200'
                      : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700 shadow-xs'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <FileSpreadsheet className={`w-3.5 h-3.5 ${isDark ? 'text-cyan-400' : 'text-blue-600'}`} />
                    <span className="text-[11px]">Bulk Data Wizard</span>
                  </div>
                  <span className={`text-[9px] font-mono font-bold ${isDark ? 'text-cyan-300' : 'text-slate-500'}`}>CSV/XLSX</span>
                </button>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center gap-2">
              {onOpenAiAssistant && (
                <button
                  type="button"
                  onClick={onOpenAiAssistant}
                  title="TEQVERSE AI Copilot"
                  className="w-10 h-10 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 flex items-center justify-center text-white cursor-pointer shadow-xs"
                >
                  <ModuleIcon name="teqverse-ai" size="xs" shadow={false} />
                </button>
              )}
              {onOpenBiometricModal && (
                <button
                  type="button"
                  onClick={onOpenBiometricModal}
                  title="Biometric Scanner"
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer ${
                    isDark ? 'border-emerald-500/30 text-emerald-400' : 'border-emerald-200 text-emerald-700'
                  }`}
                >
                  <Fingerprint className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer Status Strip with About, Legal Links & Logout */}
        {!isCollapsed && (
          <div className={`p-2.5 border-t text-[10px] space-y-2 transition-colors ${
            isDark ? 'border-slate-800 bg-[#020814] text-slate-400' : 'border-slate-200 bg-slate-100 text-slate-600'
          }`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('open-about-modal'))}
                  className={`font-semibold cursor-pointer transition-colors ${
                    isDark ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="About TEQVERSE School Management ERP"
                >
                  About
                </button>
              </div>

              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-disclaimer-modal'))}
                className={`font-mono text-[9px] font-bold px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
                  isDark
                    ? 'border-slate-700 text-cyan-300 hover:bg-slate-800'
                    : 'border-slate-300 text-blue-700 bg-white hover:bg-slate-50 shadow-xs'
                }`}
                title="End User License Agreement (EULA)"
              >
                EULA
              </button>
            </div>

            <button
              type="button"
              onClick={handleManualCloudSync}
              disabled={syncStatus.isSyncing}
              className={`w-full py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer border ${
                syncStatus.isSyncing
                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/40 opacity-80 cursor-wait'
                  : isDark
                  ? 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/30 shadow-xs'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200 shadow-2xs'
              }`}
              title="Manually trigger cloud backend sync and outbox flush"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncStatus.isSyncing ? 'animate-spin text-sky-400' : ''}`} />
              <span>{syncStatus.isSyncing ? 'Syncing with Cloud DB...' : 'Manual Cloud Sync'}</span>
              {syncStatus.pendingCount > 0 && !syncStatus.isSyncing && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full text-[9px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {syncStatus.pendingCount}
                </span>
              )}
            </button>

            {syncFeedback && (
              <div
                className={`p-2 rounded-lg text-[10px] font-semibold flex items-start gap-1.5 border ${
                  syncFeedback.type === 'success'
                    ? isDark
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : isDark
                    ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {syncFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                )}
                <span className="leading-tight">{syncFeedback.text}</span>
              </div>
            )}

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className={`w-full py-1.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer border ${
                  isDark
                    ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30'
                    : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200 shadow-2xs'
                }`}
                title="Sign out of ERP session"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout Session</span>
              </button>
            )}
          </div>
        )}
        {isCollapsed && (
          <div className="p-2 border-t border-slate-800 text-center space-y-2">
            <button
              type="button"
              onClick={handleManualCloudSync}
              disabled={syncStatus.isSyncing}
              className="w-9 h-9 mx-auto rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 flex items-center justify-center cursor-pointer transition-colors"
              title={syncStatus.isSyncing ? 'Syncing with Cloud DB...' : 'Manual Cloud Sync'}
            >
              <RefreshCw className={`w-4 h-4 ${syncStatus.isSyncing ? 'animate-spin' : ''}`} />
            </button>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="w-9 h-9 mx-auto rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center cursor-pointer transition-colors"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </aside>
    </>
  );
};
