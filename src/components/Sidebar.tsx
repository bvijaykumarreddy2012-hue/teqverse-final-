import React, { useState, useEffect } from 'react';
import {
  ChevronDown,
  Upload,
  Fingerprint,
  FileSpreadsheet,
  LogOut,
  Calendar,
  Building,
  Building2,
  GraduationCap,
  X,
  ChevronLeft,
  ChevronRight,
  Menu,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  LayoutGrid,
  Users,
  BookOpen,
  Bus,
  FileText,
  Wrench,
  Wallet,
  UserPlus,
  UserCheck,
  Clock,
  ClipboardCheck,
  Award,
  IdCard,
  FileBadge,
  Sparkles,
  Library,
  Package,
  BarChart3,
  PieChart,
  Video,
  MessageSquare,
  Send,
  BellRing,
  Cpu,
  ScanLine,
  Network,
  Database,
  Cloud,
  ShieldCheck,
  KeyRound,
  CreditCard,
  HelpCircle,
  Palette,
  ClipboardList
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
  | 'parent-portal'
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
  | 'document-vault'
  | 'events'
  | 'invitations'
  | 'library'
  | 'transport'
  | 'inventory'
  | 'staff'
  | 'payroll'
  | 'school-branding'
  | 'audit-history'
  | 'user-roles'
  | 'lan-offline'
  | 'backup-data'
  | 'advanced-backup'
  | 'multi-campus'
  | 'api-access'
  | 'integrations-support'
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
  isAltShortcutsOpen?: boolean;
}

const KEYTIP_MAP: Record<string, string> = {
  dashboard: 'Alt+D',
  students: 'Alt+S',
  staff: 'Alt+H',
  classes: 'Alt+C',
  transport: 'Alt+T',
  hostel: 'Alt+L',
  'ai-intelligence': 'Shift+D',
  inventory: 'Alt+M',
  fees: 'Alt+F',
  admissions: 'Alt+A',
  attendance: 'Shift+A',
  exams: 'Alt+E',
  'hall-tickets': 'Shift+E',
  'id-cards': 'Shift+I',
  certificates: 'Shift+O',
  accounts: 'Alt+B',
  library: 'Alt+G',
  'user-roles': 'Alt+R',
  'parent-portal': 'Alt+P',
  timetable: 'Shift+P',
  'backup-data': 'Shift+B',
  'school-branding': 'Shift+S',
  meetings: 'Shift+M',
  events: 'Shift+V',
  'subscription-license': 'Shift+L',
  utilities: 'Shift+U',
  'lan-offline': 'Shift+X',
  'audit-history': 'Shift+Z',
  today: 'Shift+T'
};

interface NavItemDef {
  key: NavItemKey;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  iconName: string;
  badge?: string;
  color?: ModuleIconColor;
  requiredPlan?: CanonicalPlan;
  featureKey?: FeatureKey;
}

interface NavSectionDef {
  title: string;
  alwaysExpanded?: boolean;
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
  onCloseMobile,
  isAltShortcutsOpen = false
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
      title: 'WORKSPACE',
      alwaysExpanded: true,
      items: [
        { key: 'dashboard', label: 'Dashboard', icon: LayoutGrid, iconName: 'dashboard', color: 'blue' },
        { key: 'students', label: 'Students', icon: GraduationCap, iconName: 'students', color: 'blue' },
        { key: 'staff', label: 'Staff & HR', icon: Users, iconName: 'staff', color: 'pink' },
        { key: 'classes', label: 'Classes', icon: BookOpen, iconName: 'classes', color: 'purple' },
        { key: 'transport', label: 'Transport', icon: Bus, iconName: 'transport', color: 'amber', requiredPlan: 'PRO', featureKey: 'transportFleet' },
        { key: 'hostel', label: 'Hostel', icon: Building2, iconName: 'hostel', color: 'green', requiredPlan: 'PRO', featureKey: 'hostel' },
        { key: 'document-vault', label: 'Documents', icon: FileText, iconName: 'document-vault', color: 'indigo' },
        { key: 'utilities', label: 'Maintenance', icon: Wrench, iconName: 'utilities', color: 'teal' },
        { key: 'fees', label: 'Fee Structures', icon: Wallet, iconName: 'fees', color: 'purple' },
        { key: 'fee-statement', label: 'Student Fees', icon: GraduationCap, iconName: 'fee-statement', color: 'teal', requiredPlan: 'PRO', featureKey: 'feeStatement' },
        { key: 'fee-history', label: 'Fee Payments', icon: Wallet, iconName: 'fee-history', color: 'indigo', requiredPlan: 'PRO', featureKey: 'feePaymentHistory' },
        { key: 'fee-reports', label: 'Fee Reports', icon: FileText, iconName: 'fee-reports', color: 'blue', requiredPlan: 'PRO', featureKey: 'feeAdvancedReports' }
      ]
    },
    {
      title: 'ACADEMICS & ADMISSIONS',
      items: [
        { key: 'today', label: "Today's Briefing", icon: Calendar, iconName: 'today', color: 'cyan' },
        { key: 'admissions', label: 'Admissions & Enrolments', icon: UserPlus, iconName: 'admissions', color: 'emerald' },
        { key: 'parent-portal', label: 'Parent & Student Portal', icon: UserCheck, iconName: 'parent-portal', color: 'teal' },
        { key: 'attendance', label: 'Attendance', icon: ClipboardCheck, iconName: 'attendance', color: 'orange' },
        { key: 'timetable', label: 'Timetable', icon: Clock, iconName: 'timetable', color: 'blue' },
        { key: 'exams', label: 'Exams & Marks', icon: Award, iconName: 'exams', color: 'red' },
        { key: 'hall-tickets', label: 'Hall Tickets', icon: FileBadge, iconName: 'hall-tickets', color: 'red', requiredPlan: 'PRO', featureKey: 'hallTickets' },
        { key: 'id-cards', label: 'ID Cards', icon: IdCard, iconName: 'id-cards', color: 'blue', requiredPlan: 'PRO', featureKey: 'advancedIdCards' },
        { key: 'certificates', label: 'Certificates (TC/Bona)', icon: FileText, iconName: 'certificates', color: 'indigo', requiredPlan: 'PRO', featureKey: 'advancedCertificates' },
        { key: 'invitations', label: 'Event Invitations', icon: Sparkles, iconName: 'invitations', color: 'purple', requiredPlan: 'PRO', featureKey: 'eventsInvitations' }
      ]
    },
    {
      title: 'FINANCE, HR & CAMPUS',
      items: [
        { key: 'accounts', label: 'Accounts & Daybook', icon: Wallet, iconName: 'accounts', color: 'orange', requiredPlan: 'PRO', featureKey: 'feeLedger' },
        { key: 'payroll', label: 'HR & Payroll', icon: CreditCard, iconName: 'payroll', color: 'purple', requiredPlan: 'PREMIUM', featureKey: 'payroll' },
        { key: 'library', label: 'Library', icon: Library, iconName: 'library', color: 'purple', requiredPlan: 'PRO', featureKey: 'libraryBasic' },
        { key: 'inventory', label: 'Inventory & Assets', icon: Package, iconName: 'inventory', color: 'amber', requiredPlan: 'PRO', featureKey: 'inventoryBasic' }
      ]
    },
    {
      title: 'REPORTS & ANALYTICS',
      items: [
        { key: 'basic-reports', label: 'Basic Reports', icon: FileText, iconName: 'basic-reports', color: 'green', featureKey: 'basicReports' },
        { key: 'advanced-reports', label: 'Advanced 100+ Reports', icon: BarChart3, iconName: 'advanced-reports', color: 'green', requiredPlan: 'PRO', featureKey: 'advancedReports' },
        { key: 'analytics', label: 'Visual Analytics', icon: PieChart, iconName: 'analytics', color: 'teal' },
        { key: 'ai-reports', label: 'AI Forecasting Reports', icon: Sparkles, iconName: 'ai-reports', color: 'purple', requiredPlan: 'PREMIUM', featureKey: 'aiReports' }
      ]
    },
    {
      title: 'COMMUNICATION & AI',
      items: [
        { key: 'meetings', label: 'Live Meetings & PTM', icon: Video, iconName: 'meetings', color: 'pink' },
        { key: 'requests', label: 'Service Requests', icon: HelpCircle, iconName: 'requests', color: 'cyan' },
        { key: 'events', label: 'Events & Calendar', icon: Calendar, iconName: 'events', color: 'blue' },
        { key: 'sms', label: 'SMS Gateway', icon: MessageSquare, iconName: 'sms', color: 'blue', requiredPlan: 'PRO', featureKey: 'sms' },
        { key: 'whatsapp', label: 'WhatsApp Dispatcher', icon: Send, iconName: 'whatsapp', color: 'green', requiredPlan: 'PRO', featureKey: 'whatsapp' },
        { key: 'automation', label: 'Automated Alerts', icon: BellRing, iconName: 'automation', color: 'pink', requiredPlan: 'PREMIUM', featureKey: 'automation' },
        { key: 'teqverse-ai', label: 'TEQVERSE AI Copilot', icon: Cpu, iconName: 'teqverse-ai', color: 'purple', requiredPlan: 'PREMIUM', featureKey: 'teqverseAI' },
        { key: 'ai-intelligence', label: 'Document OCR Engine', icon: ScanLine, iconName: 'ai-intelligence', color: 'cyan', requiredPlan: 'PREMIUM', featureKey: 'advancedDocumentProcessing' }
      ]
    },
    {
      title: 'SYSTEM & SECURITY',
      items: [
        { key: 'integrations-support', label: 'Integrations & Support', icon: Network, iconName: 'integrations-support', color: 'indigo' },
        { key: 'audit-history', label: 'Audit History', icon: ClipboardList, iconName: 'audit-history', color: 'cyan' },
        { key: 'backup-data', label: 'Database Backup & Sync', icon: Database, iconName: 'backup-data', color: 'red' },
        { key: 'advanced-backup', label: 'Advanced Cloud Vault', icon: Cloud, iconName: 'advanced-backup', color: 'red', requiredPlan: 'PREMIUM', featureKey: 'advancedBackup' },
        { key: 'multi-campus', label: 'Multi-Campus', icon: Building, iconName: 'multi-campus', color: 'purple', requiredPlan: 'ENTERPRISE', featureKey: 'multiCampus' },
        { key: 'api-access', label: 'Developer API Access', icon: KeyRound, iconName: 'api-access', color: 'indigo', requiredPlan: 'ENTERPRISE', featureKey: 'apiAccess' },
        { key: 'school-branding', label: 'School Branding', icon: Palette, iconName: 'school-branding', color: 'purple', requiredPlan: 'ENTERPRISE', featureKey: 'customBranding' },
        { key: 'user-roles', label: 'Roles & Security RBAC', icon: ShieldCheck, iconName: 'user-roles', color: 'cyan', requiredPlan: 'ENTERPRISE', featureKey: 'enterpriseRbac' },
        { key: 'lan-offline', label: 'Offline LAN Hub', icon: Wrench, iconName: 'lan-offline', color: 'teal', requiredPlan: 'PREMIUM', featureKey: 'advancedBackup' },
        { key: 'subscription-license', label: 'Commercial Licensing', icon: CreditCard, iconName: 'subscription-license', color: 'amber' }
      ]
    }
  ];

  const getSectionForTab = (tab: NavItemKey) => {
    return sections.find(sec => sec.items.some(it => it.key === tab))?.title || 'WORKSPACE';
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
    if (parentSection && !parentSection.alwaysExpanded) {
      setOpenSection(parentSection.title);
    }
  }, [currentTab]);

  const handleToggleSection = (sectionTitle: string) => {
    setOpenSection(prev => (prev === sectionTitle ? null : sectionTitle));
  };

  const handleItemClick = (item: NavItemDef, isLocked: boolean, sectionTitle: string) => {
    if (sectionTitle !== 'WORKSPACE') {
      setOpenSection(sectionTitle);
    }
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
          ${isDark ? 'bg-[#040e20] border-slate-800 text-slate-200' : 'bg-white border-slate-200/80 text-slate-800'}
        `}
      >
        {/* 1. Sidebar Brand Header with Original TEQVERSE Logo Asset */}
        <div className={`p-3.5 pb-2.5 border-b transition-colors ${
          isDark ? 'border-slate-800/80 bg-[#030c1c]' : 'border-slate-100 bg-white'
        }`}>
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              <TeqverseLogo variant="auto" size="sm" showTagline={false} />
              {!isCollapsed && (
                <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border transition-colors ${
                  isDark
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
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
                    isDark ? 'border-slate-700 text-slate-400 hover:text-white' : 'border-slate-200 text-slate-500 hover:text-slate-900'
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
                    isDark ? 'border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white' : 'border-slate-200 hover:bg-slate-100 text-slate-500 hover:text-slate-900'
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
              <div className={`text-xs font-semibold truncate transition-colors ${
                isDark ? 'text-slate-100' : 'text-slate-800'
              }`} title={store.profile.name}>
                {store.profile.name || 'TEQVERSE School Management'}
              </div>
              <div className={`flex items-center justify-between text-[10px] transition-colors ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}>
                <span>AY {store.profile.academicYear || '2025-2026'}</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {currentRole}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 2. Flat Clean WORKSPACE & Modules Navigation Menu */}
        <div className={`px-3 py-3 space-y-5 flex-1 ${isCollapsed ? 'px-1.5' : ''}`}>
          {sections.map(section => {
            const visibleItems = section.items.filter(item =>
              hasPermission(store, currentRole, item.key, 'view')
            );

            if (visibleItems.length === 0) return null;

            const isAlwaysExpanded = Boolean(section.alwaysExpanded);
            const isOpen = isCollapsed || isAlwaysExpanded ? true : openSection === section.title;
            const hasActiveChild = visibleItems.some(item => item.key === currentTab);

            return (
              <div key={section.title} className="space-y-1">
                {!isCollapsed ? (
                  isAlwaysExpanded ? (
                    <div
                      className={`px-3.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] select-none ${
                        isDark ? 'text-slate-400' : 'text-[#8c9bae]'
                      }`}
                    >
                      {section.title}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleSection(section.title)}
                      className={`w-full flex items-center justify-between px-3.5 py-1.5 rounded-lg text-[10.5px] font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer select-none ${
                        isDark
                          ? isOpen || hasActiveChild
                            ? 'text-emerald-400'
                            : 'text-slate-400 hover:text-slate-200'
                          : isOpen || hasActiveChild
                          ? 'text-[#0d826b]'
                          : 'text-[#8c9bae] hover:text-slate-700'
                      }`}
                      title={`Toggle ${section.title}`}
                    >
                      <span className="truncate">{section.title}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          isOpen ? 'rotate-0' : '-rotate-90 opacity-60'
                        }`}
                      />
                    </button>
                  )
                ) : (
                  <div className="my-1.5 border-t border-slate-200 dark:border-slate-800" />
                )}

                {isOpen && (
                  <div className={`space-y-1 ${isCollapsed ? 'flex flex-col items-center' : ''}`}>
                    {visibleItems.map(item => {
                      const isActive = currentTab === item.key;
                      const reqPlan = item.requiredPlan;
                      const reqRank = reqPlan ? (PLAN_RANKS[reqPlan] || 1) : 1;
                      const currRank = PLAN_RANKS[evaluatedPlan] || 4;
                      const isLocked = reqRank > currRank;
                      const IconComponent = item.icon;

                      if (isCollapsed) {
                        return (
                          <button
                            key={`${section.title}-${item.key}-${item.label}`}
                            onClick={() => handleItemClick(item, isLocked, section.title)}
                            title={`${item.label}${isLocked ? ` (${item.requiredPlan} Plan)` : ''}`}
                            className={`w-10 h-10 rounded-xl flex items-center justify-center relative transition-all cursor-pointer ${
                              isActive
                                ? isDark
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : 'bg-[#e8f5f1] text-[#0d826b]'
                                : isDark
                                ? 'hover:bg-slate-800/70 text-slate-400 hover:text-slate-100'
                                : 'hover:bg-slate-100 text-[#64748b] hover:text-slate-900'
                            }`}
                          >
                            <IconComponent className="w-5 h-5" strokeWidth={1.8} />
                            {isAltShortcutsOpen && KEYTIP_MAP[item.key] && (
                              <span className="absolute -top-1 -right-1 px-1 py-0.2 rounded bg-amber-400 text-slate-950 font-mono font-black text-[9px] shadow-sm tracking-wider border border-amber-500 animate-in zoom-in-75 duration-100 z-10">
                                {KEYTIP_MAP[item.key]}
                              </span>
                            )}
                            {isLocked && !isAltShortcutsOpen && (
                              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-500" />
                            )}
                          </button>
                        );
                      }

                      return (
                        <button
                          key={`${section.title}-${item.key}-${item.label}`}
                          onClick={() => handleItemClick(item, isLocked, section.title)}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[13.5px] transition-all cursor-pointer group relative ${
                            isActive
                              ? isDark
                                ? 'bg-emerald-500/15 text-emerald-400 font-semibold'
                                : 'bg-[#e8f5f1] text-[#0d826b] font-semibold'
                              : isDark
                              ? 'text-slate-300 hover:bg-slate-800/60 hover:text-white font-medium'
                              : 'text-[#4a5b70] hover:bg-slate-100/80 hover:text-slate-900 font-medium'
                          }`}
                        >
                          <div className="flex items-center gap-3.5 truncate">
                            <IconComponent
                              className={`w-[19px] h-[19px] shrink-0 transition-colors ${
                                isActive
                                  ? isDark
                                    ? 'text-emerald-400'
                                    : 'text-[#0d826b]'
                                  : isDark
                                  ? 'text-slate-400 group-hover:text-slate-200'
                                  : 'text-[#64748b] group-hover:text-slate-800'
                              }`}
                              strokeWidth={1.8}
                            />
                            <span className="truncate">{item.label}</span>
                          </div>

                          {isAltShortcutsOpen && KEYTIP_MAP[item.key] ? (
                            <span className="shrink-0 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-mono font-black text-[10px] shadow-sm tracking-wider border border-amber-500 animate-in zoom-in-75 duration-100">
                              {KEYTIP_MAP[item.key]}
                            </span>
                          ) : isLocked && item.requiredPlan ? (
                            <div className="shrink-0">
                              <LockBadge requiredPlan={item.requiredPlan} />
                            </div>
                          ) : null}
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
              {onOpenAiAssistant && hasPermission(store, currentRole, 'teqverse-ai', 'view') && (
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

              {onOpenBiometricModal && hasPermission(store, currentRole, 'attendance', 'view') && (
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

              {onOpenBulkWizard && (currentRole === 'Super Admin' || currentRole === 'School Admin' || currentRole === 'Principal' || currentRole === 'Admin' || currentRole === 'Administrative Officer') && (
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
              {onOpenAiAssistant && hasPermission(store, currentRole, 'teqverse-ai', 'view') && (
                <button
                  type="button"
                  onClick={onOpenAiAssistant}
                  title="TEQVERSE AI Copilot"
                  className="w-10 h-10 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 flex items-center justify-center text-white cursor-pointer shadow-xs"
                >
                  <ModuleIcon name="teqverse-ai" size="xs" shadow={false} />
                </button>
              )}
              {onOpenBiometricModal && hasPermission(store, currentRole, 'attendance', 'view') && (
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
