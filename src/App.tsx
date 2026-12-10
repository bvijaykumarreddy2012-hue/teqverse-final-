import React, { useState, useEffect } from 'react';
const FloatingVoiceControlWidget = React.lazy(() => import('./components/FloatingVoiceControlWidget').then(module => ({ default: module.FloatingVoiceControlWidget })));
import { InAppUpdateChecker } from './components/InAppUpdateChecker';
import { LoginPage } from './components/LoginPage';
const DeveloperDashboardView = React.lazy(() => import('./views/dashboards/DeveloperDashboardView').then(module => ({ default: module.DeveloperDashboardView })));
const PlatformOwnerDashboardView = React.lazy(() => import('./views/dashboards/PlatformOwnerDashboardView').then(module => ({ default: module.PlatformOwnerDashboardView })));
import { Header } from './components/Header';
import { Sidebar, NavItemKey, hasSidebarItemPermission } from './components/Sidebar';
import { PlanGate } from './components/PlanGate';
const FirstRunModal = React.lazy(() => import('./components/FirstRunModal').then(module => ({ default: module.FirstRunModal })));
const IdleTimeoutWarningModal = React.lazy(() => import('./components/IdleTimeoutWarningModal').then(module => ({ default: module.IdleTimeoutWarningModal })));
import { useIdleTimeout } from './hooks/useIdleTimeout';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { ErrorBoundary } from './components/ErrorBoundary';
import { APP_VERSION } from './version';
import { hasPermission } from './services/permissionService';

const DashboardView = React.lazy(() => import('./views/DashboardView').then(module => ({ default: module.DashboardView })));
const DashboardRouter = React.lazy(() => import('./views/dashboards/DashboardRouter').then(module => ({ default: module.DashboardRouter })));
const TodayDashboardView = React.lazy(() => import('./views/TodayDashboardView').then(module => ({ default: module.TodayDashboardView })));
const AiDocumentIntelligenceView = React.lazy(() => import('./views/AiDocumentIntelligenceView').then(module => ({ default: module.AiDocumentIntelligenceView })));
const StudentsView = React.lazy(() => import('./views/StudentsView').then(module => ({ default: module.StudentsView })));
const ClassesView = React.lazy(() => import('./views/ClassesView').then(module => ({ default: module.ClassesView })));
const AttendanceView = React.lazy(() => import('./views/AttendanceView').then(module => ({ default: module.AttendanceView })));
const FeesView = React.lazy(() => import('./views/FeesView').then(module => ({ default: module.FeesView })));
const ExamsView = React.lazy(() => import('./views/ExamsView').then(module => ({ default: module.ExamsView })));
const HallTicketView = React.lazy(() => import('./views/HallTicketView').then(module => ({ default: module.HallTicketView })));
const IdCardGeneratorView = React.lazy(() => import('./views/IdCardGeneratorView').then(module => ({ default: module.IdCardGeneratorView })));
const CertificatesView = React.lazy(() => import('./views/CertificatesView').then(module => ({ default: module.CertificatesView })));
const MeetingsView = React.lazy(() => import('./views/MeetingsView').then(module => ({ default: module.MeetingsView })));
const LearningHubView = React.lazy(() => import('./views/LearningHubView').then(module => ({ default: module.LearningHubView })));
const EventsInvitationsView = React.lazy(() => import('./views/EventsInvitationsView').then(module => ({ default: module.EventsInvitationsView })));
const TimetableView = React.lazy(() => import('./views/TimetableView').then(module => ({ default: module.TimetableView })));
const LibraryView = React.lazy(() => import('./views/LibraryView').then(module => ({ default: module.LibraryView })));
const TransportView = React.lazy(() => import('./views/TransportView').then(module => ({ default: module.TransportView })));
const InventoryView = React.lazy(() => import('./views/InventoryView').then(module => ({ default: module.InventoryView })));
const StaffHrView = React.lazy(() => import('./views/StaffHrView').then(module => ({ default: module.StaffHrView })));
const PayrollManagementView = React.lazy(() => import('./views/PayrollManagementView').then(module => ({ default: module.PayrollManagementView })));
const LanOfflineView = React.lazy(() => import('./views/LanOfflineView').then(module => ({ default: module.LanOfflineView })));
const BackupDataView = React.lazy(() => import('./views/BackupDataView').then(module => ({ default: module.BackupDataView })));
const SubscriptionLicenseView = React.lazy(() => import('./views/SubscriptionLicenseView').then(module => ({ default: module.SubscriptionLicenseView })));
const HostelView = React.lazy(() => import('./views/HostelView').then(module => ({ default: module.HostelView })));
const AccountsView = React.lazy(() => import('./views/AccountsView').then(module => ({ default: module.AccountsView })));
const UserRolesView = React.lazy(() => import('./views/UserRolesView').then(module => ({ default: module.UserRolesView })));
const SchoolBrandingView = React.lazy(() => import('./views/SchoolBrandingView').then(module => ({ default: module.SchoolBrandingView })));
const FeedbackRequestsView = React.lazy(() => import('./views/FeedbackRequestsView').then(module => ({ default: module.FeedbackRequestsView })));
const OfflineAnalyticsDashboardView = React.lazy(() => import('./views/OfflineAnalyticsDashboardView').then(module => ({ default: module.OfflineAnalyticsDashboardView })));
const ReportsHubView = React.lazy(() => import('./views/ReportsHubView').then(module => ({ default: module.ReportsHubView })));
const AutomatedAlertsView = React.lazy(() => import('./views/AutomatedAlertsView').then(module => ({ default: module.AutomatedAlertsView })));
const AdmissionsEnrolmentsView = React.lazy(() => import('./views/AdmissionsEnrolmentsView').then(module => ({ default: module.AdmissionsEnrolmentsView })));
const ParentStudentPortalView = React.lazy(() => import('./views/ParentStudentPortalView').then(module => ({ default: module.ParentStudentPortalView })));
const StudentParentDashboardView = React.lazy(() => import('./views/dashboards/StudentParentDashboardView').then(module => ({ default: module.StudentParentDashboardView })));
const IntegrationsSupportView = React.lazy(() => import('./views/IntegrationsSupportView').then(module => ({ default: module.IntegrationsSupportView })));
const AuditHistoryView = React.lazy(() => import('./views/AuditHistoryView').then(module => ({ default: module.AuditHistoryView })));

import {
  LicenseInfo,
  PlanType,
  SchoolProfile,
  SchoolStoreData,
  UserRole
} from './types';
import {
  countActiveStudents,
  loadLicense,
  saveLicense,
  getActiveEvaluatedPlan,
  PLAN_RANKS,
  normalizePlan,
  CanonicalPlan,
  FeatureKey
} from './services/licenseService';
const FeatureLockedUpgradeModal = React.lazy(() => import('./components/FeatureLockedUpgradeModal').then(module => ({ default: module.FeatureLockedUpgradeModal })));
import {
  loadSchoolStore,
  saveSchoolStore,
  resetToCleanSchool,
  setActiveSchoolTenant
} from './services/schoolStore';
import { syncEngine } from './services/syncEngine';
import { apiClient } from './services/apiClient';
import { vpnService } from './services/vpnService';
import { fcmService } from './services/fcmService';
import { ThemeProvider, useTheme } from './context/ThemeContext';
const UniversalSearchModal = React.lazy(() => import('./components/UniversalSearchModal').then(module => ({ default: module.UniversalSearchModal })));
const VoiceAssistantModal = React.lazy(() => import('./components/VoiceAssistantModal').then(module => ({ default: module.VoiceAssistantModal })));
const TeqverseAiAssistantModal = React.lazy(() => import('./components/TeqverseAiAssistantModal').then(module => ({ default: module.TeqverseAiAssistantModal })));
const LiveWebSearchAgentModal = React.lazy(() => import('./components/LiveWebSearchAgentModal').then(module => ({ default: module.LiveWebSearchAgentModal })));
const UniversalOcrIntelligenceModal = React.lazy(() => import('./components/UniversalOcrIntelligenceModal').then(module => ({ default: module.UniversalOcrIntelligenceModal })));
const AdminAiControlModal = React.lazy(() => import('./components/AdminAiControlModal').then(module => ({ default: module.AdminAiControlModal })));
const BiometricAttendanceModal = React.lazy(() => import('./components/BiometricAttendanceModal').then(module => ({ default: module.BiometricAttendanceModal })));
const BulkDataImportExportWizard = React.lazy(() => import('./components/BulkDataImportExportWizard').then(module => ({ default: module.BulkDataImportExportWizard })));
const AboutModal = React.lazy(() => import('./components/AboutModal').then(module => ({ default: module.AboutModal })));
const SyncConflictModal = React.lazy(() => import('./components/SyncConflictModal').then(module => ({ default: module.SyncConflictModal })));
const DataConsistencyDiagnosticsModal = React.lazy(() => import('./components/DataConsistencyDiagnosticsModal').then(module => ({ default: module.DataConsistencyDiagnosticsModal })));
const DisclaimerModal = React.lazy(() => import('./components/DisclaimerModal').then(module => ({ default: module.DisclaimerModal })));
const ApkDownloadModal = React.lazy(() => import('./components/ApkDownloadModal').then(module => ({ default: module.ApkDownloadModal })));
const DevicePermissionsSettingsModal = React.lazy(() => import('./components/common/DevicePermissionsSettingsModal').then(module => ({ default: module.DevicePermissionsSettingsModal })));
const AltShortcutsOverlayModal = React.lazy(() => import('./components/AltShortcutsOverlayModal').then(module => ({ default: module.AltShortcutsOverlayModal })));
import { TamperLockScreen } from './components/TamperLockScreen';
import { performStartupIntegrityCheck } from './services/cryptoLicenseEngine';
import { useVoiceControl } from './hooks/useVoiceControl';
const UtilitiesView = React.lazy(() => import('./views/UtilitiesView').then(module => ({ default: module.UtilitiesView })));
import { ShieldAlert } from 'lucide-react';
import { androidPermissionService } from './services/androidPermissionService';
import { loadGoogleFont } from './utils/fontLoader';

function AppContent() {
  const { theme, toggleTheme } = useTheme();
  const [store, setStore] = useState<SchoolStoreData>(() => loadSchoolStore());
  const [license, setLicense] = useState<LicenseInfo>(() => loadLicense());
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  // Keep the login page hidden until the saved server session has been checked.
  const [isAuthHydrating, setIsAuthHydrating] = useState<boolean>(true);
  const [currentTab, setCurrentTab] = useState<NavItemKey>('dashboard');
  const [currentRole, setCurrentRole] = useState<UserRole>('Super Admin');
  const [loggedInRole, setLoggedInRole] = useState<UserRole>('Super Admin');
  const [currentUserHandle, setCurrentUserHandle] = useState<string>('');
  const [currentUserIdentity, setCurrentUserIdentity] = useState<any>(null);

  // Modals state
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState<string>('');
  const [isFirstRunOpen, setIsFirstRunOpen] = useState<boolean>(false);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState<boolean>(false);
  const [isAiAssistantOpen, setIsAiAssistantOpen] = useState<boolean>(false);
  const [isSearchAgentOpen, setIsSearchAgentOpen] = useState<boolean>(false);
  const [isOcrModalOpen, setIsOcrModalOpen] = useState<boolean>(false);
  const [isAiControlOpen, setIsAiControlOpen] = useState<boolean>(false);
  const [isBiometricModalOpen, setIsBiometricModalOpen] = useState<boolean>(false);
  const [biometricInitialMode, setBiometricInitialMode] = useState<'UNIFIED' | 'STUDENTS' | 'STAFF'>('UNIFIED');
  const [isBulkWizardOpen, setIsBulkWizardOpen] = useState<boolean>(false);
  const [bulkWizardEntity, setBulkWizardEntity] = useState<'students' | 'staff'>('students');
  const [bulkWizardFlow, setBulkWizardFlow] = useState<'import' | 'export'>('import');
  const [isAboutModalOpen, setIsAboutModalOpen] = useState<boolean>(false);
  const [isSyncConflictModalOpen, setIsSyncConflictModalOpen] = useState<boolean>(false);
  const [isDiagnosticsModalOpen, setIsDiagnosticsModalOpen] = useState<boolean>(false);
  const [isDisclaimerModalOpen, setIsDisclaimerModalOpen] = useState<boolean>(false);
  const [isApkModalOpen, setIsApkModalOpen] = useState<boolean>(false);
  const [isPermissionsSettingsOpen, setIsPermissionsSettingsOpen] = useState<boolean>(false);
  const [isAltShortcutsOpen, setIsAltShortcutsOpen] = useState<boolean>(false);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);

  // Desktop sidebar collapse & Mobile drawer state for full window fitting
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  // Application Startup Integrity & Tamper Protection Verification
  const [tamperState, setTamperState] = useState<{ isLocked: boolean; reason?: string; recoveryCode?: string }>(() => {
    const check = performStartupIntegrityCheck(license);
    return {
      isLocked: check.tamperDetected,
      reason: check.reason,
      recoveryCode: check.recoveryCode
    };
  });

  // Five-minute inactivity Auto-Logout Security System
  const handleAutoLogout = React.useCallback(() => {
    // Revoke the server session before clearing the browser token so refresh
    // cannot silently restore a session that was explicitly locked for inactivity.
    void apiClient.post('/api/auth/logout', {}).catch((error) => {
      console.warn('[Auth] Automatic logout server revocation notice:', error);
    });
    apiClient.setToken(null);
    void fcmService.deactivateCurrentDevice().catch((error) => {
      console.warn('[FCM] Automatic logout token cleanup notice:', error);
    });
    setIsAuthenticated(false);
    setCurrentUserHandle('');
    setCurrentUserIdentity(null);
    setCurrentTab('dashboard');
    setSessionExpiredMessage(
      'Security Lockout: Your session was automatically secured and logged out after 5 minutes of inactivity to protect school administrative records.'
    );
  }, []);

  // Prevent echo loops when applying incoming cloud delta updates
  const isApplyingCloudDelta = React.useRef(false);

  const handleUpdateStore = React.useCallback((updater: (prev: SchoolStoreData) => SchoolStoreData) => {
    setStore(prev => {
      const next = updater(prev);
      saveSchoolStore(next);

      // Automatic Sync Engine Outbox Enqueuing (skipped if applying remote cloud delta)
      if (!isApplyingCloudDelta.current) {
        try {
          // Detect Student mutations
          if (next.students !== prev.students) {
            if (next.students.length > prev.students.length) {
              const newItems = next.students.filter(s => !prev.students.some(ps => ps.id === s.id));
              newItems.forEach(s => syncEngine.enqueueOperation('student', 'CREATE', s.id, s, 1));
            } else if (next.students.length < prev.students.length) {
              const removedItems = prev.students.filter(s => !next.students.some(ns => ns.id === s.id));
              removedItems.forEach(s => syncEngine.enqueueOperation('student', 'DELETE', s.id, { id: s.id }, 1));
            } else {
              const updatedItems = next.students.filter(s => {
                const old = prev.students.find(ps => ps.id === s.id);
                return old && JSON.stringify(old) !== JSON.stringify(s);
              });
              updatedItems.forEach(s => syncEngine.enqueueOperation('student', 'UPDATE', s.id, s, ((s as any).version || 1)));
            }
          }

          // Detect Fee Payment mutations
          if (next.payments !== prev.payments) {
            if (next.payments.length > prev.payments.length) {
              const newPayments = next.payments.filter(p => !prev.payments.some(pp => pp.id === p.id));
              newPayments.forEach(p => syncEngine.enqueueOperation('fee_payment', 'CREATE', p.id, {
                ...p,
                amountPaid: p.paidAmount
              }, 1));
            }
          }

          // Detect Staff mutations
          if (next.staff !== prev.staff) {
            if (next.staff.length > prev.staff.length) {
              const newStaff = next.staff.filter(st => !prev.staff.some(pst => pst.id === st.id));
              newStaff.forEach(st => syncEngine.enqueueOperation('staff', 'CREATE', st.id, st, 1));
            } else if (next.staff.length < prev.staff.length) {
              const removedStaff = prev.staff.filter(st => !next.staff.some(nst => nst.id === st.id));
              removedStaff.forEach(st => syncEngine.enqueueOperation('staff', 'DELETE', st.id, { id: st.id }, 1));
            } else {
              const updatedStaff = next.staff.filter(st => {
                const old = prev.staff.find(pst => pst.id === st.id);
                return old && JSON.stringify(old) !== JSON.stringify(st);
              });
              updatedStaff.forEach(st => syncEngine.enqueueOperation('staff', 'UPDATE', st.id, st, ((st as any).version || 1)));
            }
          }

          // Detect Student Attendance CREATE / UPDATE / DELETE mutations.
          // Stable record IDs make daily attendance idempotent across offline retries.
          if (next.attendanceRecords !== prev.attendanceRecords) {
            const oldRecords = prev.attendanceRecords || [];
            const newRecords = next.attendanceRecords || [];
            newRecords.forEach(record => {
              if (!record?.id) return;
              const old = oldRecords.find(item => item.id === record.id);
              if (!old) {
                syncEngine.enqueueOperation('attendance', 'CREATE', record.id, record, 1);
              } else if (JSON.stringify(old) !== JSON.stringify(record)) {
                syncEngine.enqueueOperation('attendance', 'UPDATE', record.id, record, Number(record.version || 1));
              }
            });
            oldRecords.filter(record => record?.id && !newRecords.some(item => item.id === record.id))
              .forEach(record => syncEngine.enqueueOperation('attendance', 'DELETE', record.id, { id: record.id }, Number(record.version || 1)));
          }

          // Exam marks are a first-class cloud sync entity. Push changed rows, not just local storage.
          if (next.marks !== prev.marks) {
            const oldMarks = prev.marks || [];
            const newMarks = next.marks || [];
            newMarks.forEach(mark => {
              if (!mark?.id) return;
              const old = oldMarks.find(item => item.id === mark.id);
              if (!old) {
                syncEngine.enqueueOperation('exam_mark', 'CREATE', mark.id, mark, 1);
              } else if (JSON.stringify(old) !== JSON.stringify(mark)) {
                syncEngine.enqueueOperation('exam_mark', 'UPDATE', mark.id, mark, Number(mark.version || 1));
              }
            });
            oldMarks.filter(mark => mark?.id && !newMarks.some(item => item.id === mark.id))
              .forEach(mark => syncEngine.enqueueOperation('exam_mark', 'DELETE', mark.id, { id: mark.id }, Number(mark.version || 1)));
          }

          // Detect Catalogue Module Mutations (Admissions Enquiries, Homework Assignments, Support Tickets)
          const nextEnq = (next as any).admissionEnquiries as any[] | undefined;
          const prevEnq = (prev as any).admissionEnquiries as any[] | undefined;
          if (nextEnq && nextEnq !== prevEnq) {
            nextEnq.forEach(enq => {
              if (!enq?.id) return;
              const old = (prevEnq || []).find(pe => pe.id === enq.id);
              if (!old) {
                syncEngine.enqueueOperation('admission_enquiry', 'CREATE', enq.id, enq, 1);
              } else if (JSON.stringify(old) !== JSON.stringify(enq)) {
                syncEngine.enqueueOperation('admission_enquiry', 'UPDATE', enq.id, enq, 1);
              }
            });
          }

          const nextHw = (next as any).homeworkAssignments as any[] | undefined;
          const prevHw = (prev as any).homeworkAssignments as any[] | undefined;
          if (nextHw && nextHw !== prevHw) {
            nextHw.forEach(hw => {
              if (!hw?.id) return;
              const old = (prevHw || []).find(ph => ph.id === hw.id);
              if (!old) {
                syncEngine.enqueueOperation('homework_assignment', 'CREATE', hw.id, hw, 1);
              } else if (JSON.stringify(old) !== JSON.stringify(hw)) {
                syncEngine.enqueueOperation('homework_assignment', 'UPDATE', hw.id, hw, 1);
              }
            });
          }

          const nextTk = (next as any).supportTickets as any[] | undefined;
          const prevTk = (prev as any).supportTickets as any[] | undefined;
          if (nextTk && nextTk !== prevTk) {
            nextTk.forEach(tk => {
              if (!tk?.id) return;
              const old = (prevTk || []).find(pt => pt.id === tk.id);
              if (!old) {
                syncEngine.enqueueOperation('support_ticket', 'CREATE', tk.id, tk, 1);
              } else if (JSON.stringify(old) !== JSON.stringify(tk)) {
                syncEngine.enqueueOperation('support_ticket', 'UPDATE', tk.id, tk, 1);
              }
            });
          }

          // Classes, Exams, Library Books & Circulations, Transport Vehicles, Hostel Allocations, Hostel Leaves, Events, Vouchers, Inventory
          const syncArrayMutations = (
            nextArr: any[] | undefined,
            prevArr: any[] | undefined,
            entityType:
              | 'class'
              | 'exam'
              | 'library_book'
              | 'library_circulation'
              | 'transport_vehicle'
              | 'hostel_allocation'
              | 'hostel_leave'
              | 'school_event'
              | 'campus_voucher'
              | 'inventory_asset'
          ) => {
            if (!nextArr || nextArr === prevArr) return;
            const oldList = prevArr || [];
            const oldMap = new Map(oldList.filter(o => o?.id).map(o => [o.id, o]));
            const nextMap = new Map(nextArr.filter(item => item?.id).map(item => [item.id, item]));

            nextArr.forEach(item => {
              if (!item?.id) return;
              const old = oldMap.get(item.id);
              if (!old) {
                syncEngine.enqueueOperation(entityType, 'CREATE', item.id, item, Number(item.version || 1));
              } else if (JSON.stringify(old) !== JSON.stringify(item)) {
                syncEngine.enqueueOperation(entityType, 'UPDATE', item.id, item, Number(item.version || 1));
              }
            });

            oldList.forEach(old => {
              if (old?.id && !nextMap.has(old.id)) {
                syncEngine.enqueueOperation(entityType, 'DELETE', old.id, { id: old.id }, Number(old.version || 1));
              }
            });
          };

          // Class / Section structure & Examinations are authoritative academic configuration.
          // Keep CREATE, UPDATE and DELETE operations in the same tenant-scoped
          // outbox as the other modules so changes survive device switches/offline use.
          syncArrayMutations(next.classes, prev.classes, 'class');
          syncArrayMutations(next.exams, prev.exams, 'exam');

          syncArrayMutations(next.books, prev.books, 'library_book');
          syncArrayMutations(next.bookIssues, prev.bookIssues, 'library_circulation');
          syncArrayMutations(next.vehicles, prev.vehicles, 'transport_vehicle');
          syncArrayMutations(next.hostelStudents, prev.hostelStudents, 'hostel_allocation');
          syncArrayMutations(next.hostelLeaves, prev.hostelLeaves, 'hostel_leave');
          syncArrayMutations(next.events, prev.events, 'school_event');
          syncArrayMutations(next.vouchers, prev.vouchers, 'campus_voucher');
          syncArrayMutations(next.inventory, prev.inventory, 'inventory_asset');
        } catch (e) {
          console.error('[App] Failed to auto-enqueue mutation to sync engine:', e);
        }
      }

      return next;
    });
  }, []);

  // Natural Language Voice Control & Speech-to-Text Layer
  const voice = useVoiceControl({
    store,
    currentRole,
    onUpdateStore: handleUpdateStore,
    onNavigate: (tab) => setCurrentTab(tab),
    onOpenAddStudent: () => {
      setCurrentTab('students');
      setTimeout(() => window.dispatchEvent(new CustomEvent('open-add-student')), 60);
    },
    onOpenImport: () => setIsFirstRunOpen(true),
    onOpenSearch: (initialQuery?: string) => {
      setSearchInitialQuery(initialQuery || '');
      setIsSearchOpen(true);
    },
    onOpenVoiceModal: () => setIsVoiceModalOpen(true),
    onOpenAiAssistant: () => setIsAiAssistantOpen(true),
    onOpenOcrModal: () => setIsOcrModalOpen(true),
    onOpenAiControl: () => setIsAiControlOpen(true),
    onOpenLicense: () => setCurrentTab('subscription-license'),
    onToggleTheme: (targetTheme) => {
      if (targetTheme) {
        if (targetTheme !== theme) toggleTheme();
      } else {
        toggleTheme();
      }
    },
    onLockSession: handleAutoLogout
  });

  const { isWarningVisible, secondsRemaining, resetTimer } = useIdleTimeout({
    onTimeout: handleAutoLogout,
    timeoutMs: 5 * 60 * 1000, // 5 minutes of inactivity
    warningMs: 60 * 1000, // Show warning 60 seconds before lockout
    isEnabled: isAuthenticated
  });

  // Load active school brand Google Font dynamically
  useEffect(() => {
    if (store?.profile?.fontFamily) {
      loadGoogleFont(store.profile.fontFamily);
    }
  }, [store?.profile?.fontFamily]);

  // First-launch device permissions check, prompt, and local store audit logging
  useEffect(() => {
    androidPermissionService.ensureFirstLaunchPermissions().catch((err) => {
      console.warn('[Permissions] First-launch permission check warning:', err);
    });
  }, []);

  // Allow Sync Engine UI to request cloud re-authentication while preserving queued outbox records
  useEffect(() => {
    const handleReauthRequested = () => {
      // Forced re-authentication must invalidate persisted session restoration.
      void apiClient.post('/api/auth/logout', {}).catch((error) => {
        console.warn('[Auth] Re-authentication server revocation notice:', error);
      });
      apiClient.setToken(null);
      try { localStorage.removeItem('teqverse_active_auth_creds'); } catch {}
      void fcmService.deactivateCurrentDevice().catch((error) => {
        console.warn('[FCM] Re-authentication token cleanup notice:', error);
      });
      setIsAuthenticated(false);
      setSessionExpiredMessage(
        'Cloud Authentication Required: Please sign in to synchronize your queued outbox records with the authoritative cloud database.'
      );
    };
    const handleOpenConflictModal = () => setIsSyncConflictModalOpen(true);
    const handleOpenDiagnosticsModal = () => setIsDiagnosticsModalOpen(true);

    window.addEventListener('teqverse_reauth_requested', handleReauthRequested);
    window.addEventListener('open-sync-conflict-modal', handleOpenConflictModal);
    window.addEventListener('open-data-diagnostics-modal', handleOpenDiagnosticsModal);

    return () => {
      window.removeEventListener('teqverse_reauth_requested', handleReauthRequested);
      window.removeEventListener('open-sync-conflict-modal', handleOpenConflictModal);
      window.removeEventListener('open-data-diagnostics-modal', handleOpenDiagnosticsModal);
    };
  }, []);

  // Keep the active UI role tied to the authenticated identity.
  // The configured custom-role list is not authoritative for built-in roles;
  // never promote a user to Super Admin just because their role is absent.
  useEffect(() => {
    const canSwitchRole = loggedInRole === 'Super Admin' || loggedInRole === 'School Admin';
    if (!canSwitchRole && currentRole !== loggedInRole) {
      setCurrentRole(loggedInRole);
    }
  }, [loggedInRole, currentRole]);

  // Android Hardware Back Button & Mobile Drawer Navigation Handler
  useEffect(() => {
    const handleBackNavigation = (ev?: any) => {
      if (isMobileMenuOpen) {
        if (ev?.preventDefault) ev.preventDefault();
        setIsMobileMenuOpen(false);
        return;
      }
      if (
        isSearchOpen ||
        isVoiceModalOpen ||
        isAiAssistantOpen ||
        isOcrModalOpen ||
        isAiControlOpen ||
        isBiometricModalOpen ||
        isBulkWizardOpen ||
        isAboutModalOpen ||
        isSyncConflictModalOpen ||
        isDiagnosticsModalOpen ||
        isDisclaimerModalOpen
      ) {
        if (ev?.preventDefault) ev.preventDefault();
        setIsSearchOpen(false);
        setIsVoiceModalOpen(false);
        setIsAiAssistantOpen(false);
        setIsOcrModalOpen(false);
        setIsAiControlOpen(false);
        setIsBiometricModalOpen(false);
        setIsBulkWizardOpen(false);
        setIsAboutModalOpen(false);
        setIsSyncConflictModalOpen(false);
        setIsDiagnosticsModalOpen(false);
        setIsDisclaimerModalOpen(false);
        return;
      }
      if (isAuthenticated && currentTab !== 'dashboard') {
        if (ev?.preventDefault) ev.preventDefault();
        setCurrentTab('dashboard');
      }
    };

    window.addEventListener('backbutton', handleBackNavigation);
    return () => {
      window.removeEventListener('backbutton', handleBackNavigation);
    };
  }, [
    isMobileMenuOpen,
    isSearchOpen,
    isVoiceModalOpen,
    isAiAssistantOpen,
    isOcrModalOpen,
    isAiControlOpen,
    isBiometricModalOpen,
    isBulkWizardOpen,
    isAboutModalOpen,
    isSyncConflictModalOpen,
    isDiagnosticsModalOpen,
    isDisclaimerModalOpen,
    isAuthenticated,
    currentTab
  ]);

  // Global comprehensive keyboard listener for school staff workflow efficiency
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      // Alt Key: Toggle interactive Heads-Up Shortcuts HUD Overlay
      if (e.key === 'Alt' && !isTyping) {
        e.preventDefault();
        setIsAltShortcutsOpen(prev => !prev);
        return;
      }

      // Do not trigger global navigation shortcuts if typing inside an editable form element
      if (isTyping) {
        if (e.key === 'Escape') {
          if (isSearchOpen) setIsSearchOpen(false);
          if (isFirstRunOpen) setIsFirstRunOpen(false);
          if (isAiAssistantOpen) setIsAiAssistantOpen(false);
          if (isOcrModalOpen) setIsOcrModalOpen(false);
          if (isAiControlOpen) setIsAiControlOpen(false);
          if (isAltShortcutsOpen) setIsAltShortcutsOpen(false);
        }
        return;
      }

      // --- SPECIFIC MODULE & UTILITY SHORTCUTS ---

      // Ctrl/Cmd + K: Universal Search
      if (isCmdOrCtrl && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen(prev => !prev);
        return;
      }

      // Ctrl/Cmd + Shift + D: AI Document Intelligence
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setCurrentTab('ai-intelligence');
        return;
      }

      // Ctrl/Cmd + D: Executive Dashboard
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setCurrentTab('dashboard');
        return;
      }

      // Ctrl/Cmd + S: Students Directory
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setCurrentTab('students');
        return;
      }

      // Ctrl/Cmd + H: Staff & HR
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setCurrentTab('staff');
        return;
      }

      // Ctrl/Cmd + C: Classes & Section Matrix
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setCurrentTab('classes');
        return;
      }

      // Ctrl/Cmd + T: Transport Fleet
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setCurrentTab('transport');
        return;
      }

      // Ctrl/Cmd + L: Hostel & Residential Boarding
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setCurrentTab('hostel');
        return;
      }

      // Ctrl/Cmd + M: Maintenance & Inventory
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setCurrentTab('inventory');
        return;
      }

      // Ctrl/Cmd + Shift + F: Fee Structure & Billing Counter
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setCurrentTab('fees');
        return;
      }

      // Ctrl/Cmd + F: Student Fees Treasury
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setCurrentTab('fees');
        return;
      }

      // Ctrl/Cmd + A: Academics & Admissions
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setCurrentTab('admissions');
        return;
      }

      // Ctrl/Cmd + Shift + A: Attendance
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setCurrentTab('attendance');
        return;
      }

      // Ctrl/Cmd + E: Examinations & Assessment
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setCurrentTab('exams');
        return;
      }

      // Ctrl/Cmd + Shift + E: Hall Tickets
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setCurrentTab('hall-tickets');
        return;
      }

      // Ctrl/Cmd + Shift + I: ID Cards Generator
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setCurrentTab('id-cards');
        return;
      }

      // Ctrl/Cmd + Shift + O: Official Certificates
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setCurrentTab('certificates');
        return;
      }

      // Ctrl/Cmd + B: Accounts & Treasury
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setCurrentTab('accounts');
        return;
      }

      // Ctrl/Cmd + G: Library & Knowledge Center
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setCurrentTab('library');
        return;
      }

      // Ctrl/Cmd + R: User Roles & Access Control
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        setCurrentTab('user-roles');
        return;
      }

      // Ctrl/Cmd + Shift + P: Timetable Schedule
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setCurrentTab('timetable');
        return;
      }

      // Ctrl/Cmd + P: Parent Portal (when shift key is not pressed)
      if (isCmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setCurrentTab('parent-portal');
        return;
      }

      // Ctrl/Cmd + Shift + B: Data Backup & Encryption
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setCurrentTab('backup-data');
        return;
      }

      // Ctrl/Cmd + Shift + S: School Branding
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setCurrentTab('school-branding');
        return;
      }

      // Ctrl/Cmd + Shift + M: Staff Meetings
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setCurrentTab('meetings');
        return;
      }

      // Ctrl/Cmd + Shift + V: School Events
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        setCurrentTab('events');
        return;
      }

      // Ctrl/Cmd + Shift + L: Commercial License
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setCurrentTab('subscription-license');
        return;
      }

      // Ctrl/Cmd + Shift + U: System Utilities
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        setCurrentTab('utilities');
        return;
      }

      // Ctrl/Cmd + Shift + X: LAN / Offline Network Status
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        setCurrentTab('lan-offline');
        return;
      }

      // Ctrl/Cmd + Shift + Z: Audit History Log
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setCurrentTab('audit-history');
        return;
      }

      // Ctrl/Cmd + N: Admit New Student (Register Scholar)
      if (isCmdOrCtrl && e.key.toLowerCase() === 'n' && !e.shiftKey) {
        e.preventDefault();
        setCurrentTab('students');
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('open-add-student'));
        }, 60);
        return;
      }

      // Ctrl/Cmd + Shift + T: Jump to Today's Live Briefing
      if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setCurrentTab('today');
        return;
      }

      // Alt + I: Open TEQVERSE AI Assistant
      if (e.altKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setIsAiAssistantOpen(prev => !prev);
        return;
      }

      // Alt + V: Toggle Natural Language Voice Control
      if (e.altKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        voice.toggleListening();
        return;
      }

      // Escape key: Close modals
      if (e.key === 'Escape') {
        if (isSearchOpen) setIsSearchOpen(false);
        if (isFirstRunOpen) setIsFirstRunOpen(false);
        if (isAiAssistantOpen) setIsAiAssistantOpen(false);
        if (isOcrModalOpen) setIsOcrModalOpen(false);
        if (isAiControlOpen) setIsAiControlOpen(false);
        if (isAltShortcutsOpen) setIsAltShortcutsOpen(false);
      }
    };

    const handleOpenSearch = (e: any) => {
      if (e?.detail?.query) {
        setSearchInitialQuery(e.detail.query);
      } else {
        setSearchInitialQuery('');
      }
      setIsSearchOpen(true);
    };

    const handleOpenOcr = () => setIsOcrModalOpen(true);
    const handleOpenAi = () => setIsAiAssistantOpen(true);
    const handleOpenAiControl = () => setIsAiControlOpen(true);
    const handleOpenAbout = () => setIsAboutModalOpen(true);
    const handleOpenDiagnostics = () => setIsDiagnosticsModalOpen(true);
    const handleOpenDisclaimer = () => setIsDisclaimerModalOpen(true);
    const handleOpenBiometric = (e: any) => {
      if (e?.detail?.mode) setBiometricInitialMode(e.detail.mode);
      setIsBiometricModalOpen(true);
    };
    const handleOpenBulkWizard = (e: any) => {
      if (e?.detail?.entity) setBulkWizardEntity(e.detail.entity);
      if (e?.detail?.flow) setBulkWizardFlow(e.detail.flow);
      setIsBulkWizardOpen(true);
    };
    const handleOpenApk = () => setIsApkModalOpen(true);
    const handleOpenPermissions = () => setIsPermissionsSettingsOpen(true);

    window.addEventListener('keydown', handleGlobalKeyDown);
    window.addEventListener('open-universal-search', handleOpenSearch);
    window.addEventListener('open-ocr-modal', handleOpenOcr);
    window.addEventListener('open-ai-assistant', handleOpenAi);
    window.addEventListener('open-ai-control', handleOpenAiControl);
    window.addEventListener('open-about-modal', handleOpenAbout);
    window.addEventListener('open-data-diagnostics-modal', handleOpenDiagnostics);
    window.addEventListener('open-disclaimer-modal', handleOpenDisclaimer);
    window.addEventListener('open-biometric-attendance', handleOpenBiometric);
    window.addEventListener('open-bulk-wizard', handleOpenBulkWizard);
    window.addEventListener('open-apk-download-modal', handleOpenApk);
    window.addEventListener('open-permissions-settings-modal', handleOpenPermissions);

    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      window.removeEventListener('open-universal-search', handleOpenSearch);
      window.removeEventListener('open-ocr-modal', handleOpenOcr);
      window.removeEventListener('open-ai-assistant', handleOpenAi);
      window.removeEventListener('open-ai-control', handleOpenAiControl);
      window.removeEventListener('open-about-modal', handleOpenAbout);
      window.removeEventListener('open-data-diagnostics-modal', handleOpenDiagnostics);
      window.removeEventListener('open-disclaimer-modal', handleOpenDisclaimer);
      window.removeEventListener('open-biometric-attendance', handleOpenBiometric);
      window.removeEventListener('open-bulk-wizard', handleOpenBulkWizard);
      window.removeEventListener('open-apk-download-modal', handleOpenApk);
      window.removeEventListener('open-permissions-settings-modal', handleOpenPermissions);
    };
  }, [toggleTheme, isSearchOpen, isFirstRunOpen, isAiAssistantOpen, isOcrModalOpen, isAiControlOpen, isAltShortcutsOpen]);

  // Sync state to local storage when changed
  useEffect(() => {
    saveSchoolStore(store);
  }, [store]);

  useEffect(() => {
    saveLicense(license);
  }, [license]);

  // The cloud license authority is the source of truth.
  // Verify at login and every five minutes; loss of authority fails closed.
  useEffect(() => {
    if (!isAuthenticated || currentRole === 'Developer') return;
    let cancelled = false;
    const verifyLicense = () => {
      apiClient.get('/api/license/status').then(result => {
        if (cancelled) return;
        if (result.status === 200 && result.data?.license) {
          const serverLicense = { ...result.data.license, machineId: '' } as LicenseInfo;
          setLicense(serverLicense);
          saveLicense(serverLicense);
        } else {
          console.error('[License] Central license verification failed:', result.error || result.status);
          setLicense(prev => ({ ...prev, status: 'Invalid', daysRemaining: 0 }));
        }
      }).catch(error => {
        if (!cancelled) {
          console.error('[License] Status refresh failed:', error);
          setLicense(prev => ({ ...prev, status: 'Invalid', daysRemaining: 0 }));
        }
      });
    };
    verifyLicense();
    const timer = window.setInterval(verifyLicense, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isAuthenticated, currentUserIdentity?.institutionId]);

  const activeStudentsCount = countActiveStudents(store.students);

  // Active evaluated plan - reflects Super Admin Test Mode / live production license
  const [evaluatedPlan, setEvaluatedPlan] = useState<CanonicalPlan>(() => getActiveEvaluatedPlan(license));

  // Feature Locked Upgrade Modal State
  const [lockedModalData, setLockedModalData] = useState<{
    isOpen: boolean;
    featureKey?: FeatureKey;
    featureName?: string;
    requiredPlan?: CanonicalPlan;
    currentPlan?: CanonicalPlan;
  }>({ isOpen: false });

  // Listen to preview plan changes and locked feature modal events
  useEffect(() => {
    const handlePlanChange = () => {
      setEvaluatedPlan(getActiveEvaluatedPlan(license));
    };
    const handleOpenLocked = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      setLockedModalData({
        isOpen: true,
        featureKey: detail.featureKey,
        featureName: detail.featureName,
        requiredPlan: detail.requiredPlan,
        currentPlan: detail.currentPlan || getActiveEvaluatedPlan(license)
      });
    };
    const handleNavigateSub = () => {
      setCurrentTab('subscription-license');
    };

    window.addEventListener('teqverse-preview-plan-changed', handlePlanChange);
    window.addEventListener('open-feature-locked-modal', handleOpenLocked);
    window.addEventListener('navigate-to-subscription', handleNavigateSub);

    return () => {
      window.removeEventListener('teqverse-preview-plan-changed', handlePlanChange);
      window.removeEventListener('open-feature-locked-modal', handleOpenLocked);
      window.removeEventListener('navigate-to-subscription', handleNavigateSub);
    };
  }, [license]);

  // Plan level check helper - checks against evaluated plan (respects Super Admin test sandbox & real license)
  const canAccess = (minPlan: PlanType): boolean => {
    const currentRank = PLAN_RANKS[evaluatedPlan] || 4;
    const reqRank = PLAN_RANKS[normalizePlan(minPlan)] || 1;
    return currentRank >= reqRank;
  };

  const normalizeCloudStudent = React.useCallback((raw: any, existing?: any) => {
    if (!raw) return raw;
    const base = existing || {};
    return {
      ...base,
      ...raw,
      id: raw.id,
      studentId: raw.student_id || raw.studentId || base.studentId || raw.id,
      firstName: raw.first_name ?? raw.firstName ?? base.firstName ?? '',
      middleName: raw.middle_name ?? raw.middleName ?? base.middleName ?? '',
      lastName: raw.last_name ?? raw.lastName ?? base.lastName ?? '',
      admissionNo: raw.admission_no ?? raw.admissionNo ?? base.admissionNo ?? '',
      classGrade: raw.class_grade ?? raw.classGrade ?? base.classGrade ?? 'Nursery',
      section: raw.section ?? base.section ?? 'A',
      rollNo: raw.roll_no ?? raw.rollNo ?? base.rollNo ?? '',
      parentPhone: raw.parent_phone ?? raw.parentPhone ?? raw.father_phone ?? raw.fatherPhone ?? base.parentPhone ?? '',
      parentEmail: raw.parent_email ?? raw.parentEmail ?? base.parentEmail ?? '',
      parentName: raw.parent_name ?? raw.parentName ?? raw.father_name ?? raw.fatherName ?? base.parentName ?? '',
      fatherName: raw.father_name ?? raw.fatherName ?? base.fatherName ?? '',
      fatherPhone: raw.father_phone ?? raw.fatherPhone ?? base.fatherPhone ?? '',
      fatherOccupation: raw.father_occupation ?? raw.fatherOccupation ?? base.fatherOccupation ?? '',
      fatherEmail: raw.father_email ?? raw.fatherEmail ?? base.fatherEmail ?? '',
      motherName: raw.mother_name ?? raw.motherName ?? base.motherName ?? '',
      motherPhone: raw.mother_phone ?? raw.motherPhone ?? base.motherPhone ?? '',
      motherOccupation: raw.mother_occupation ?? raw.motherOccupation ?? base.motherOccupation ?? '',
      motherEmail: raw.mother_email ?? raw.motherEmail ?? base.motherEmail ?? '',
      guardianName: raw.guardian_name ?? raw.guardianName ?? base.guardianName ?? '',
      guardianRelation: raw.guardian_relation ?? raw.guardianRelation ?? base.guardianRelation ?? '',
      guardianPhone: raw.guardian_phone ?? raw.guardianPhone ?? base.guardianPhone ?? '',
      annualFamilyIncome: raw.annual_family_income ?? raw.annualFamilyIncome ?? base.annualFamilyIncome ?? '',
      emergencyContact: raw.emergency_contact ?? raw.emergencyContact ?? base.emergencyContact ?? '',
      emergencyContactRelation: raw.emergency_contact_relation ?? raw.emergencyContactRelation ?? base.emergencyContactRelation ?? '',
      aadhaarNo: raw.aadhaar_no ?? raw.aadhaarNo ?? base.aadhaarNo ?? '',
      dob: raw.dob ? String(raw.dob).split('T')[0] : (raw.date_of_birth ? String(raw.date_of_birth).split('T')[0] : (base.dob || '')),
      city: raw.city ?? base.city ?? '',
      state: raw.state ?? base.state ?? '',
      pincode: raw.pincode ?? base.pincode ?? '',
      communicationAddress: raw.communication_address ?? raw.communicationAddress ?? base.communicationAddress ?? '',
      status: raw.status ?? base.status ?? 'Active',
      gender: raw.gender ?? base.gender ?? 'Male',
      commuteType: raw.commute_type ?? raw.commuteType ?? base.commuteType ?? 'Day Scholar',
      transportOpted: Boolean(raw.transport_opted ?? raw.transportOpted ?? base.transportOpted ?? false),
      busRoute: raw.bus_route ?? raw.busRoute ?? base.busRoute ?? '',
      busRouteNo: raw.bus_route_no ?? raw.busRouteNo ?? base.busRouteNo ?? '',
      busStop: raw.bus_stop ?? raw.busStop ?? base.busStop ?? '',
      hostelBlock: raw.hostel_block ?? raw.hostelBlock ?? base.hostelBlock ?? '',
      hostelRoomNo: raw.hostel_room_no ?? raw.hostelRoomNo ?? base.hostelRoomNo ?? '',
      hostelBedNo: raw.hostel_bed_no ?? raw.hostelBedNo ?? base.hostelBedNo ?? '',
      previousSchool: raw.previous_school ?? raw.previousSchool ?? base.previousSchool ?? '',
      previousBoard: raw.previous_board ?? raw.previousBoard ?? base.previousBoard ?? '',
      previousClass: raw.previous_class ?? raw.previousClass ?? base.previousClass ?? '',
      passingYear: raw.passing_year ?? raw.passingYear ?? base.passingYear ?? '',
      percentage: raw.percentage ?? base.percentage ?? '',
      tcNumber: raw.tc_number ?? raw.tcNumber ?? base.tcNumber ?? '',
      tcDate: raw.tc_date ?? raw.tcDate ?? base.tcDate ?? '',
      admissionDate: raw.admission_date ? String(raw.admission_date).split('T')[0] : (raw.admissionDate || base.admissionDate || ''),
      academicYear: raw.academic_year ?? raw.academicYear ?? base.academicYear ?? '',
      bloodGroup: raw.blood_group ?? raw.bloodGroup ?? base.bloodGroup ?? '',
      address: raw.address ?? base.address ?? '',
      medicalAlerts: raw.medical_alerts ?? raw.medicalAlerts ?? base.medicalAlerts ?? '',
      photoUrl: raw.photo_url ?? raw.photoUrl ?? base.photoUrl ?? '',
      feeBalance: raw.fee_balance !== undefined ? Number(raw.fee_balance) : (raw.feeBalance !== undefined ? Number(raw.feeBalance) : (base.feeBalance || 0)),
      feeTotalAssigned: raw.fee_total_assigned !== undefined && raw.fee_total_assigned !== null
        ? Number(raw.fee_total_assigned)
        : (raw.feeTotalAssigned !== undefined && raw.feeTotalAssigned !== null ? Number(raw.feeTotalAssigned) : base.feeTotalAssigned ?? null),
      feeConcession: raw.fee_concession !== undefined && raw.fee_concession !== null
        ? Number(raw.fee_concession)
        : (raw.feeConcession !== undefined && raw.feeConcession !== null ? Number(raw.feeConcession) : (base.feeConcession ?? 0)),
      feeBreakdown: raw.fee_breakdown ?? raw.feeBreakdown ?? base.feeBreakdown ?? undefined,
      feeNotes: raw.fee_notes ?? raw.feeNotes ?? base.feeNotes ?? '',
      feeUpdatedAt: raw.fee_updated_at ?? raw.feeUpdatedAt ?? base.feeUpdatedAt ?? undefined,
      isDeleted: Boolean(raw.is_deleted ?? raw.isDeleted ?? false),
      createdAt: raw.created_at ? String(raw.created_at).split('T')[0] : (raw.createdAt || base.createdAt || new Date().toISOString().split('T')[0]),
      institutionId: raw.institution_id ?? raw.institutionId ?? base.institutionId ?? ''
    };
  }, []);

  const normalizeCloudStaff = React.useCallback((raw: any, existing?: any) => {
    if (!raw) return raw;
    const base = existing || {};
    return {
      ...base,
      ...raw,
      id: raw.id,
      empId: raw.emp_id ?? raw.empId ?? raw.employeeCode ?? base.empId ?? raw.id,
      name: raw.name ?? raw.fullName ?? base.name ?? 'Staff Member',
      role: raw.role ?? base.role ?? 'Teacher',
      designation: raw.designation ?? base.designation ?? 'Staff',
      department: raw.department ?? base.department ?? 'General',
      phone: raw.phone ?? base.phone ?? '',
      email: raw.email ?? base.email ?? '',
      qualification: raw.qualification ?? base.qualification ?? '',
      joiningDate: raw.joining_date ? String(raw.joining_date).split('T')[0] : (raw.joiningDate || base.joiningDate || ''),
      salaryBasic: raw.salary_basic !== undefined ? Number(raw.salary_basic) : (raw.salaryBasic !== undefined ? Number(raw.salaryBasic) : (base.salaryBasic || 35000)),
      status: raw.status ?? base.status ?? 'Active',
      photoUrl: raw.photo_url ?? raw.photoUrl ?? base.photoUrl ?? ''
    };
  }, []);

  // Automatic Cloud Delta Listener (triggered via Real-Time SSE, manual sync, or polling)
  useEffect(() => {
    const handleCloudDelta = (e: Event) => {
      const delta = (e as CustomEvent).detail;
      if (!delta) return;

      isApplyingCloudDelta.current = true;
      setStore(prev => {
        let changed = false;
        let nextStudents = [...prev.students];
        let nextStaff = [...prev.staff];
        let nextAttendance = [...(prev.attendanceRecords || [])];
        let nextPayments = [...(prev.payments || [])];

        // 0. If full authoritative students list was fetched during sync, reconcile cleanly
        if (Array.isArray(delta.authoritativeStudents)) {
          const pendingStudentOpIds = new Set(
            syncEngine
              .getOutbox()
              .filter(op => op.entityType === 'student' && (op.status === 'PENDING' || op.status === 'FAILED'))
              .map(op => op.recordId)
          );
          const existingMap = new Map(prev.students.map(s => [s.id, s]));
          const cloudMapped = delta.authoritativeStudents.map((s: any) =>
            normalizeCloudStudent(s, existingMap.get(s.id))
          );
          const cloudIds = new Set(cloudMapped.map((s: any) => s.id));
          // Preserve any local student records still queued in outbox
          const unsyncedLocal = prev.students.filter(
            s => pendingStudentOpIds.has(s.id) && !cloudIds.has(s.id)
          );
          nextStudents = [...unsyncedLocal, ...cloudMapped];
          changed = true;
        } else if (Array.isArray(delta.students) && delta.students.length > 0) {
          // 1. Merge Delta Students from Cloud
          for (const rawStu of delta.students) {
            const idx = nextStudents.findIndex(item => item.id === rawStu.id);
            if (idx !== -1) {
              nextStudents[idx] = normalizeCloudStudent(rawStu, nextStudents[idx]);
            } else {
              nextStudents.unshift(normalizeCloudStudent(rawStu));
            }
            changed = true;
          }
        }

          // 2. Merge Staff from Cloud
        if (Array.isArray(delta.staff) && delta.staff.length > 0) {
          for (const rawSt of delta.staff) {
            const idx = nextStaff.findIndex(item => item.id === rawSt.id);
            if (idx !== -1) {
              nextStaff[idx] = normalizeCloudStaff(rawSt, nextStaff[idx]);
            } else {
              nextStaff.unshift(normalizeCloudStaff(rawSt));
            }
            changed = true;
          }
        }

        // 2b. Reconcile hard-deleted IDs from server sync_operations_log
        if (delta.deletedIds) {
          if (Array.isArray(delta.deletedIds.students) && delta.deletedIds.students.length > 0) {
            const deletedStuSet = new Set<string>(delta.deletedIds.students);
            const beforeLen = nextStudents.length;
            nextStudents = nextStudents.filter(s => !deletedStuSet.has(s.id));
            if (nextStudents.length !== beforeLen) changed = true;
          }
          if (Array.isArray(delta.deletedIds.staff) && delta.deletedIds.staff.length > 0) {
            const deletedStaffSet = new Set<string>(delta.deletedIds.staff);
            const beforeStaffLen = nextStaff.length;
            nextStaff = nextStaff.filter(st => !deletedStaffSet.has(st.id));
            if (nextStaff.length !== beforeStaffLen) changed = true;
          }
        }

        // 3. Merge Attendance from Cloud
        if (Array.isArray(delta.attendance) && delta.attendance.length > 0) {
          for (const a of delta.attendance) {
            const record = {
              id: a.id,
              date: a.date ? String(a.date).split('T')[0] : new Date().toISOString().split('T')[0],
              studentId: a.student_id || a.studentId,
              studentName: a.student_name || a.studentName,
              rollNo: a.roll_no || a.student_id || a.studentId,
              classGrade: a.class_grade || a.classGrade,
              section: a.section,
              status: a.status,
              punchTime: a.punch_time || a.punchTime,
              verificationMode: a.verification_mode || a.verificationMode
            };
            const idx = nextAttendance.findIndex(item => item.id === a.id);
            if (idx !== -1) {
              nextAttendance[idx] = { ...nextAttendance[idx], ...record };
            } else {
              nextAttendance.unshift(record);
            }
            changed = true;
          }
        }

        // 4. Merge Fee Payments from Cloud (preserving partial balance & fee head fields)
        if (Array.isArray(delta.feePayments) && delta.feePayments.length > 0) {
          for (const p of delta.feePayments) {
            const paidVal = Number(p.amount_paid ?? p.paidAmount ?? 0);
            const dueVal = Number(p.due_amount ?? p.dueAmount ?? 0);
            const totalVal = Number(p.total_fee ?? p.totalAmount ?? (paidVal + dueVal));
            const rawDate = p.payment_date || p.paymentDate || p.created_at;
            const isCancelled = Boolean(p.is_cancelled) || String(p.status || '').toUpperCase() === 'CANCELLED';
            const paymentRecord = {
              id: p.id,
              receiptNo: p.receipt_no || p.receiptNo || `REC-${Date.now()}`,
              studentId: p.student_id || p.studentId,
              studentName: p.student_name || p.studentName,
              admissionNo: p.admission_no || p.admissionNo || '',
              classGrade: p.class_grade || p.classGrade || '',
              section: p.section || '',
              date: rawDate ? String(rawDate).split('T')[0] : new Date().toISOString().split('T')[0],
              feeHead: p.fee_head || p.feeHead || p.category || 'Tuition Fee',
              totalAmount: totalVal,
              discount: Number(p.discount ?? 0),
              fine: Number(p.fine ?? 0),
              paidAmount: paidVal,
              dueAmount: dueVal,
              paymentMode: (p.payment_mode || p.paymentMode || 'Cash') as any,
              status: (isCancelled ? 'Cancelled' : dueVal > 0 ? 'Partial' : 'Paid') as 'Paid' | 'Partial' | 'Cancelled',
              collectedBy: p.collected_by || p.collectedBy || 'Cashier'
            };
            const idx = nextPayments.findIndex(item => item.id === p.id);
            if (idx !== -1) {
              nextPayments[idx] = { ...nextPayments[idx], ...paymentRecord };
            } else {
              nextPayments.unshift(paymentRecord);
            }
            changed = true;
          }
        }

        let nextPermAuditLogs = [...(prev.permissionAuditLogs || [])];
        let nextEnquiries = [...((prev as any).admissionEnquiries || [])];
        let nextHomework = [...((prev as any).homeworkAssignments || [])];
        let nextTickets = [...((prev as any).supportTickets || [])];

        // 5. Merge Cross-Platform Permission Settings & Audit Logs
        if (Array.isArray(delta.permissionSettings) && delta.permissionSettings.length > 0) {
          for (const ps of delta.permissionSettings) {
            if (Array.isArray(ps.recentAuditLogs)) {
              const seenIds = new Set(nextPermAuditLogs.map((l: any) => l.id));
              for (const logItem of ps.recentAuditLogs) {
                if (logItem && logItem.id && !seenIds.has(logItem.id)) {
                  nextPermAuditLogs.unshift(logItem);
                  seenIds.add(logItem.id);
                  changed = true;
                }
              }
            }
          }
          nextPermAuditLogs = nextPermAuditLogs.slice(0, 500);
          try {
            localStorage.setItem('teqverse_permission_audit_logs_v1', JSON.stringify(nextPermAuditLogs));
          } catch {}
        }

        // 6. Merge Admission Enquiries, Homework Assignments & Support Tickets
        if (Array.isArray(delta.admissionEnquiries) && delta.admissionEnquiries.length > 0) {
          for (const enq of delta.admissionEnquiries) {
            const idx = nextEnquiries.findIndex((item: any) => item.id === enq.id);
            if (idx !== -1) nextEnquiries[idx] = { ...nextEnquiries[idx], ...enq };
            else nextEnquiries.unshift(enq);
            changed = true;
          }
        }
        if (Array.isArray(delta.homeworkAssignments) && delta.homeworkAssignments.length > 0) {
          for (const hw of delta.homeworkAssignments) {
            const idx = nextHomework.findIndex((item: any) => item.id === hw.id);
            if (idx !== -1) nextHomework[idx] = { ...nextHomework[idx], ...hw };
            else nextHomework.unshift(hw);
            changed = true;
          }
        }
        if (Array.isArray(delta.supportTickets) && delta.supportTickets.length > 0) {
          for (const tk of delta.supportTickets) {
            const idx = nextTickets.findIndex((item: any) => item.id === tk.id);
            if (idx !== -1) nextTickets[idx] = { ...nextTickets[idx], ...tk };
            else nextTickets.unshift(tk);
            changed = true;
          }
        }

        let nextBooks = [...(prev.books || [])];
        let nextVehicles = [...(prev.vehicles || [])];
        let nextHostelStudents = [...(prev.hostelStudents || [])];
        let nextHostelLeaves = [...(prev.hostelLeaves || [])];
        let nextEvents = [...(prev.events || [])];
        let nextVouchers = [...(prev.vouchers || [])];
        let nextInventory = [...(prev.inventory || [])];

        if (Array.isArray(delta.libraryBooks) && delta.libraryBooks.length > 0) {
          for (const b of delta.libraryBooks) {
            const mapped = {
              ...b,
              id: b.id,
              title: b.title || '',
              author: b.author || '',
              isbn: b.isbn || '',
              accessionNo: b.accession_no || b.accessionNo || '',
              category: b.category || 'Academic',
              totalCopies: Number(b.total_copies ?? b.totalCopies ?? 1),
              availableCopies: Number(b.available_copies ?? b.availableCopies ?? 1),
              shelfLocation: b.shelf_no || b.shelf_location || b.shelfLocation || 'A-1',
              status: b.status || 'Available'
            };
            const idx = nextBooks.findIndex((item: any) => item.id === b.id);
            if (idx !== -1) nextBooks[idx] = { ...nextBooks[idx], ...mapped };
            else nextBooks.unshift(mapped);
            changed = true;
          }
        }

        if (Array.isArray(delta.transportVehicles) && delta.transportVehicles.length > 0) {
          for (const v of delta.transportVehicles) {
            const mapped = {
              ...v,
              id: v.id,
              busNo: v.bus_no || v.busNo || 'BUS-01',
              registrationNo: v.registration_no || v.registrationNo || '',
              routeName: v.route_name || v.routeName || '',
              stops: Array.isArray(v.stops) ? v.stops : [],
              driverName: v.driver_name || v.driverName || '',
              driverPhone: v.driver_phone || v.driverPhone || '',
              capacity: Number(v.capacity || 40),
              occupied: Number(v.occupied || 0),
              status: v.status || 'On Route'
            };
            const idx = nextVehicles.findIndex((item: any) => item.id === v.id);
            if (idx !== -1) nextVehicles[idx] = { ...nextVehicles[idx], ...mapped };
            else nextVehicles.unshift(mapped);
            changed = true;
          }
        }

        if (Array.isArray(delta.hostelAllocations) && delta.hostelAllocations.length > 0) {
          for (const ha of delta.hostelAllocations) {
            const mapped = {
              ...ha,
              id: ha.id,
              studentId: ha.student_id || ha.studentId || '',
              studentName: ha.student_name || ha.studentName || '',
              classGrade: ha.class_grade || ha.classGrade || '',
              gender: ha.gender || 'Male',
              block: ha.block_name || ha.blockName || ha.block || 'Block A',
              roomNo: ha.room_no || ha.roomNo || '101',
              bedNo: ha.bed_no || ha.bedNo || 'B1',
              wardenName: ha.warden_name || ha.wardenName || '',
              messPlan: ha.mess_plan || ha.messPlan || 'Veg',
              parentPhone: ha.parent_phone || ha.parentPhone || '',
              roomType: ha.room_type || ha.roomType || 'Non-AC (4 Sharing)',
              hostelFee: Number(ha.hostel_fee ?? ha.hostelFee ?? 0),
              feePaid: Boolean(ha.fee_paid ?? ha.feePaid ?? false),
              status: ha.status || 'In Hostel'
            };
            const idx = nextHostelStudents.findIndex((item: any) => item.id === ha.id);
            if (idx !== -1) nextHostelStudents[idx] = { ...nextHostelStudents[idx], ...mapped };
            else nextHostelStudents.unshift(mapped);
            changed = true;
          }
        }

        if (Array.isArray(delta.hostelLeaves) && delta.hostelLeaves.length > 0) {
          for (const hl of delta.hostelLeaves) {
            const mapped = {
              ...hl,
              id: hl.id,
              hostelStudentId: hl.hostel_student_id || hl.hostelStudentId || '',
              studentName: hl.student_name || hl.studentName || '',
              roomNo: hl.room_no || hl.roomNo || '',
              block: hl.block_name || hl.blockName || hl.block || '',
              leaveType: hl.leave_type || hl.leaveType || 'Weekend Pass',
              reason: hl.reason || '',
              outDate: hl.out_date || hl.outDate || '',
              outTime: hl.out_time || hl.outTime || '09:00',
              expectedReturnDate: hl.expected_return_date || hl.expectedReturnDate || '',
              expectedReturnTime: hl.expected_return_time || hl.expectedReturnTime || '18:00',
              guardianName: hl.guardian_name || hl.guardianName || '',
              guardianPhone: hl.guardian_phone || hl.guardianPhone || '',
              status: hl.status || 'Approved',
              approvedBy: hl.approved_by || hl.approvedBy || ''
            };
            const idx = nextHostelLeaves.findIndex((item: any) => item.id === hl.id);
            if (idx !== -1) nextHostelLeaves[idx] = { ...nextHostelLeaves[idx], ...mapped };
            else nextHostelLeaves.unshift(mapped);
            changed = true;
          }
        }

        if (Array.isArray(delta.schoolEvents) && delta.schoolEvents.length > 0) {
          for (const ev of delta.schoolEvents) {
            const idx = nextEvents.findIndex((item: any) => item.id === ev.id);
            if (idx !== -1) nextEvents[idx] = { ...nextEvents[idx], ...ev };
            else nextEvents.unshift(ev);
            changed = true;
          }
        }

        if (Array.isArray(delta.campusVouchers) && delta.campusVouchers.length > 0) {
          for (const vc of delta.campusVouchers) {
            const mapped = {
              ...vc,
              id: vc.id,
              voucherNo: vc.voucher_no || vc.voucherNo || vc.id,
              paymentMode: vc.payment_mode || vc.paymentMode || 'Bank Transfer',
              authorizedBy: vc.authorized_by || vc.authorizedBy || ''
            };
            const idx = nextVouchers.findIndex((item: any) => item.id === vc.id);
            if (idx !== -1) nextVouchers[idx] = { ...nextVouchers[idx], ...mapped };
            else nextVouchers.unshift(mapped);
            changed = true;
          }
        }

        if (Array.isArray(delta.inventoryAssets) && delta.inventoryAssets.length > 0) {
          for (const ia of delta.inventoryAssets) {
            const mapped = {
              ...ia,
              id: ia.id,
              itemName: ia.item_name || ia.itemName || 'Asset',
              condition: ia.condition_status || ia.condition || 'Good',
              lastUpdated: ia.last_updated || ia.lastUpdated || ''
            };
            const idx = nextInventory.findIndex((item: any) => item.id === ia.id);
            if (idx !== -1) nextInventory[idx] = { ...nextInventory[idx], ...mapped };
            else nextInventory.unshift(mapped);
            changed = true;
          }
        }

        // 7. Reconcile the remaining backend-backed modules into the shared school store.
        // Every role dashboard reads this same store, so one authoritative merge refreshes
        // executive, teacher, accountant, staff, student and parent views consistently.
        const mergeById = (current: any[], incoming: any[]) => {
          const rows = [...(current || [])];
          for (const raw of incoming || []) {
            if (!raw || !raw.id) continue;
            const idx = rows.findIndex((item: any) => item?.id === raw.id);
            if (idx >= 0) rows[idx] = { ...rows[idx], ...raw };
            else rows.unshift(raw);
          }
          return rows;
        };
        const mergeModule = (storeKey: string, deltaKey: string) => {
          if (Array.isArray(delta[deltaKey]) && delta[deltaKey].length > 0) {
            const before = (prev as any)[storeKey] || [];
            const after = mergeById((nextModules[storeKey] || before), delta[deltaKey]);
            nextModules[storeKey] = after;
            changed = true;
          }
        };
        let nextTimetables = { ...((prev as any).timetables || {}) };
        if (Array.isArray(delta.timetables)) {
          for (const row of delta.timetables) {
            const className = row.class_name || row.className;
            const section = row.section;
            if (!className || !section || !Array.isArray(row.schedule)) continue;
            nextTimetables[className + '-' + section] = row.schedule;
            changed = true;
          }
        }
        const nextModules: Record<string, any[]> = {};
        mergeModule('classes', 'classes');
        if (Array.isArray(delta.exams) && delta.exams.length > 0) {
          const normalizedExams = delta.exams.map((ex: any) => ({
            ...ex,
            id: ex.id,
            name: ex.name || 'Examination',
            academicYear: ex.academic_year || ex.academicYear || '2025-2026',
            startDate: ex.start_date ? String(ex.start_date).split('T')[0] : (ex.startDate || ''),
            endDate: ex.end_date ? String(ex.end_date).split('T')[0] : (ex.endDate || ''),
            status: ex.status || 'Upcoming',
            applicableClasses: ex.applicable_classes || ex.applicableClasses || []
          }));
          nextModules.exams = mergeById(prev.exams || [], normalizedExams);
          changed = true;
        }
        if (Array.isArray(delta.examMarks) && delta.examMarks.length > 0) {
          const normalizedMarks = delta.examMarks.map((em: any) => ({
            ...em,
            id: em.id,
            examId: em.exam_id || em.examId,
            studentId: em.student_id || em.studentId,
            subjectId: em.subject_id || em.subjectId || 'Subject',
            subjectName: em.subject_name || em.subjectName || em.subject_id || em.subjectId || 'Subject',
            marksObtained: Number(em.marks_obtained ?? em.marksObtained ?? 0),
            maxMarks: Number(em.max_marks ?? em.maxMarks ?? 100),
            grade: em.grade || '',
            teacherRemarks: em.teacher_remarks || em.teacherRemarks || '',
            approvedBy: em.approved_by || em.approvedBy || ''
          }));
          nextModules.marks = mergeById(prev.marks || [], normalizedMarks);
          changed = true;
        }
        mergeModule('documents', 'documents');
        mergeModule('meetings', 'virtualMeetings');
        mergeModule('serviceRequests', 'serviceRequests');
        mergeModule('documentRequests', 'documentRequests');
        mergeModule('payrollRecords', 'payrollRecords');
        if (Array.isArray(delta.libraryCirculations) && delta.libraryCirculations.length > 0) {
          const normalizedCirculations = delta.libraryCirculations.map((lc: any) => ({
            ...lc,
            id: lc.id,
            bookId: lc.book_id || lc.bookId || '',
            bookTitle: lc.book_title || lc.bookTitle || '',
            accessionNo: lc.accession_no || lc.accessionNo || '',
            borrowerType: lc.borrower_type || lc.borrowerType || 'Student',
            borrowerId: lc.borrower_id || lc.borrowerId || '',
            borrowerName: lc.borrower_name || lc.borrowerName || '',
            classOrDept: lc.class_or_dept || lc.classOrDept || '',
            issueDate: lc.issue_date ? String(lc.issue_date).split('T')[0] : (lc.issueDate || ''),
            dueDate: lc.due_date ? String(lc.due_date).split('T')[0] : (lc.dueDate || ''),
            returnDate: lc.return_date ? String(lc.return_date).split('T')[0] : (lc.returnDate || undefined),
            renewalCount: Number(lc.renewal_count ?? lc.renewalCount ?? 0),
            fineAmount: Number(lc.fine_amount ?? lc.fineAmount ?? 0),
            status: lc.status || 'Issued'
          }));
          nextModules.bookIssues = mergeById(prev.bookIssues || [], normalizedCirculations);
          changed = true;
        }

        // Apply authoritative delete tombstones for every entity the pull API reports.
        const deletedKeyMap: Record<string, string> = {
          classes: 'classes',
          exams: 'exams',
          students: 'students',
          staff: 'staff'
        };
        for (const [entity, storeKey] of Object.entries(deletedKeyMap)) {
          const ids = delta.deletedIds?.[entity];
          if (!Array.isArray(ids) || ids.length === 0) continue;
          const idSet = new Set(ids.map(String));
          if (entity === 'students') {
            const filtered = nextStudents.filter((item: any) => !idSet.has(String(item.id)));
            if (filtered.length !== nextStudents.length) { nextStudents = filtered; changed = true; }
          } else if (entity === 'staff') {
            const filtered = nextStaff.filter((item: any) => !idSet.has(String(item.id)));
            if (filtered.length !== nextStaff.length) { nextStaff = filtered; changed = true; }
          } else {
            const current = nextModules[storeKey] || (prev as any)[storeKey] || [];
            const filtered = current.filter((item: any) => !idSet.has(String(item.id)));
            if (filtered.length !== current.length) { nextModules[storeKey] = filtered; changed = true; }
          }
        }

        if (!changed) return prev;
        const updatedStore = {
          ...prev,
          ...nextModules,
          timetables: nextTimetables,
          students: nextStudents,
          staff: nextStaff,
          attendanceRecords: nextAttendance,
          payments: nextPayments,
          books: nextBooks,
          vehicles: nextVehicles,
          hostelStudents: nextHostelStudents,
          hostelLeaves: nextHostelLeaves,
          events: nextEvents,
          vouchers: nextVouchers,
          inventory: nextInventory,
          permissionAuditLogs: nextPermAuditLogs,
          admissionEnquiries: nextEnquiries,
          homeworkAssignments: nextHomework,
          supportTickets: nextTickets
        };
        saveSchoolStore(updatedStore);
        return updatedStore;
      });

      setTimeout(() => {
        isApplyingCloudDelta.current = false;
      }, 100);
    };

    window.addEventListener('teqverse_cloud_delta_received', handleCloudDelta);
    return () => {
      window.removeEventListener('teqverse_cloud_delta_received', handleCloudDelta);
    };
  }, [normalizeCloudStudent, normalizeCloudStaff]);

  // Start a tenant-scoped delta sync in the background after login; a persisted verified cursor avoids a full roster download.
  const syncAuthoritativeStudents = React.useCallback(async () => {
    try {
      await syncEngine.triggerSync(false);
    } catch (e) {
      console.warn('[App] Authoritative cloud sync notice:', e);
    }
  }, []);

  const lastFocusSyncRef = React.useRef<number>(0);

  const handlePullRefresh = React.useCallback(async () => {
    if (!isAuthenticated || !apiClient.getToken()) return;
    await syncEngine.triggerSync(false);
  }, [isAuthenticated]);

  const pullToRefresh = usePullToRefresh({
    enabled: isAuthenticated,
    onRefresh: handlePullRefresh
  });

  useEffect(() => {
    if (isAuthenticated) {
      syncAuthoritativeStudents();
    }
    const handleForceSync = () => {
      void syncEngine.triggerSync(true).catch((e) => console.warn('[App] Forced full sync notice:', e));
    };
    const triggerThrottledFocusSync = () => {
      if (!isAuthenticated || !apiClient.getToken()) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusSyncRef.current < 15000) return;
      lastFocusSyncRef.current = now;
      void syncEngine.triggerSync(false).catch((e) => console.warn('[App] Focus delta sync notice:', e));
    };

    window.addEventListener('teqverse_force_cloud_sync', handleForceSync);
    window.addEventListener('focus', triggerThrottledFocusSync);
    document.addEventListener('visibilitychange', triggerThrottledFocusSync);
    return () => {
      window.removeEventListener('teqverse_force_cloud_sync', handleForceSync);
      window.removeEventListener('focus', triggerThrottledFocusSync);
      document.removeEventListener('visibilitychange', triggerThrottledFocusSync);
    };
  }, [isAuthenticated, syncAuthoritativeStudents]);

  const handleUpdateLicense = (newLic: LicenseInfo) => {
    setLicense(newLic);
    saveLicense(newLic);
  };

  const handleSaveProfile = async (profile: SchoolProfile) => {
    // PostgreSQL is authoritative for onboarding completion. A browser-local flag
    // is deliberately not used because it does not follow the school to another device.
    if (!apiClient.getToken()) {
      throw new Error('Your secure session has expired. Please sign in again before completing school setup.');
    }
    {
      const response = await apiClient.put('/api/v1/institution', {
        name: profile.name,
        affiliationNo: profile.affiliationNo,
        board: profile.board,
        academicYear: profile.academicYear,
        email: profile.email,
        phone: profile.phone,
        address: profile.address,
        city: profile.city,
        state: profile.state,
        logoUrl: profile.logoUrl,
        settings: { schoolSetupCompleted: true }
      });
      if (response.status !== 200 || !response.data?.success) {
        throw new Error(response.data?.error || response.error || 'School profile could not be saved to the server.');
      }
    }
    handleUpdateStore(prev => ({ ...prev, profile }));
  };

  const handleResetToClean = (schoolName: string) => {
    Object.keys(localStorage).filter(key => key.startsWith('teqverse_school_setup_done:')).forEach(key => localStorage.removeItem(key));
    const clean = resetToCleanSchool(schoolName);
    setStore(clean);
    setIsAuthenticated(false);
    setCurrentUserHandle('');
    setCurrentUserIdentity(null);
  };

  const handleLoadSampleData = () => {
    localStorage.setItem('teqverse_school_setup_done', 'true');
    localStorage.removeItem('teqverse_school_store_v1');
    const fresh = loadSchoolStore();
    setStore(fresh);
  };

  const handleLogin = (role: UserRole, userHandle: string, institutionId?: string, institutionData?: any, identity?: any) => {
    setCurrentUserHandle(userHandle || '');
    setCurrentUserIdentity(identity || null);
    setLoggedInRole(role);
    setCurrentRole(role);
    setIsAuthenticated(true);
    setIsAuthHydrating(false);
    setSessionExpiredMessage(null);
    resetTimer();

    // Switch to the authenticated school's isolated browser store before rendering
    // any operational dashboard. Never carry records from the previous tenant.
    const authenticatedInstitutionId = institutionId || identity?.institutionId || identity?.institution_id || null;
    if (authenticatedInstitutionId && role !== 'Developer') {
      setActiveSchoolTenant(authenticatedInstitutionId);
      syncEngine.setTenantContext(authenticatedInstitutionId);
      const tenantStore = loadSchoolStore(authenticatedInstitutionId);
      setStore({
        ...tenantStore,
        profile: {
          ...tenantStore.profile,
          name: institutionData?.name || tenantStore.profile.name,
          code: institutionData?.code || tenantStore.profile.code,
          academicYear: institutionData?.academicYear || tenantStore.profile.academicYear,
          schoolId: authenticatedInstitutionId
        }
      });
    } else if (role === 'Developer') {
      setActiveSchoolTenant(null);
      syncEngine.setTenantContext(null);
    }

    // Cloud API and live meetings work over standard HTTPS without requiring a VPN.
    // Keep automatic VPN connection opt-in; the VPN module remains available for schools that need it.
    try {
      if (localStorage.getItem('teqverse_vpn_autoconnect') === 'true') {
        vpnService.connect().catch((vpnErr) => {
          console.warn('[VPN] Optional auto-tunnel establishment notice:', vpnErr);
        });
      }
    } catch {
      // Missing storage permission must never block the login flow.
    }

    // Initialize Firebase Cloud Messaging push notifications for mobile/PWA
    fcmService.initialize().catch((fcmErr) => {
      console.warn('[FCM] Push initialization notice:', fcmErr);
    });

    // Default post-login destination: prioritize Dashboard as the primary home view
    // Respect deep link query parameter (?tab=...) if caller possesses valid view permission
    let targetTab: NavItemKey = 'dashboard';
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const deepLink = urlParams.get('tab') as NavItemKey | null;
      const isMeetingInvite = Boolean(urlParams.get('meetingId') && urlParams.get('inviteToken'));
      if (isMeetingInvite) {
        // The backend validates the one-time invitation token and tenant before joining.
        targetTab = 'meetings';
      } else if (deepLink && hasSidebarItemPermission(store, role, deepLink)) {
        targetTab = deepLink;
      } else if (hasPermission(store, role, 'dashboard', 'view')) {
        targetTab = 'dashboard';
      } else {
        const candidateTabs: NavItemKey[] = ['dashboard', 'students', 'fees', 'attendance', 'accounts', 'classes', 'library', 'transport'];
        targetTab = candidateTabs.find(tab => hasSidebarItemPermission(store, role, tab)) || 'dashboard';
      }
    } catch {
      targetTab = hasPermission(store, role, 'dashboard', 'view') ? 'dashboard' : 'students';
    }
    setCurrentTab(targetTab);

    // Hydrate institution branding profile for all authenticated school users and
    // check first-run onboarding state for School Admins.
    if (role !== 'Developer' && apiClient.getToken()) {
      apiClient.get('/api/v1/institution').then(response => {
        if (response.status !== 200) return;
        const inst = response.data?.institution;
        if (inst && typeof inst === 'object') {
          setStore(prev => {
            const nextStore: SchoolStoreData = {
              ...prev,
              profile: {
                ...prev.profile,
                id: inst.id || prev.profile.id,
                schoolId: inst.id || prev.profile.schoolId,
                name: inst.name || prev.profile.name,
                code: inst.code || prev.profile.code,
                affiliationNo: inst.affiliationNo ?? inst.affiliation_no ?? prev.profile.affiliationNo,
                board: inst.board ?? prev.profile.board,
                academicYear: inst.academicYear ?? inst.academic_year ?? prev.profile.academicYear,
                email: inst.email ?? prev.profile.email,
                phone: inst.phone ?? prev.profile.phone,
                address: inst.address ?? prev.profile.address,
                city: inst.city ?? prev.profile.city,
                state: inst.state ?? prev.profile.state,
                pincode: inst.pincode ?? prev.profile.pincode,
                website: inst.website ?? prev.profile.website,
                logoUrl: inst.logoUrl ?? inst.logo_url ?? prev.profile.logoUrl,
                primaryColor: inst.primaryColor ?? inst.primary_color ?? prev.profile.primaryColor,
                tagline: inst.tagline ?? prev.profile.tagline,
                principalName: inst.principalName ?? prev.profile.principalName,
                fontFamily: inst.fontFamily ?? prev.profile.fontFamily,
                receiptPrefix: inst.receiptPrefix ?? prev.profile.receiptPrefix,
                admissionNoPrefix: inst.admissionNoPrefix ?? prev.profile.admissionNoPrefix,
                currency: inst.currency ?? prev.profile.currency,
                establishedYear: inst.establishedYear ?? prev.profile.establishedYear
              }
            };
            saveSchoolStore(nextStore);
            return nextStore;
          });
        }
        if (role === 'School Admin') {
          const settings = inst?.settings;
          const setupCompleted = settings && typeof settings === 'object'
            ? settings.schoolSetupCompleted
            : undefined;
          setIsFirstRunOpen(setupCompleted === false);
        } else {
          setIsFirstRunOpen(false);
        }
      }).catch(error => {
        console.warn('[Institution] Could not hydrate school profile/onboarding state:', error);
      });
    } else {
      setIsFirstRunOpen(false);
    }
  };

  // Restore a valid server session after browser refresh/reopen.
  // Supports both persisted Bearer tokens and HttpOnly session cookies without
  // causing unexpected logout on refresh; transient API failures preserve state.
  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      try {
        const savedToken = apiClient.getToken();
        const isFileProtocol = typeof window !== 'undefined' && window.location.protocol === 'file:';
        if (!savedToken && isFileProtocol) return;
        const response = await apiClient.get('/api/auth/me', savedToken ? 10000 : 5000);
        if (cancelled) return;
        if (response.status === 200 && response.data?.authenticated && response.data?.user) {
          const user = response.data.user;
          const institution = response.data.institution;
          const role = typeof user.role === 'string' ? user.role.trim() : '';
          const username = user.username || user.email || '';
          if (role && username) {
            handleLogin(
              role as UserRole,
              username,
              user.institutionId || user.institution_id || institution?.id,
              {
                name: user.institutionName || institution?.name,
                code: user.institutionCode || institution?.code,
                academicYear: user.academicYear || institution?.academicYear
              },
              user
            );
            return;
          }
        }
        if (response.status === 401) {
          apiClient.setToken(null);
          if (savedToken) {
            setSessionExpiredMessage('Your saved session has expired. Please sign in again.');
          }
        }
        // Do not clear the token for 403/5xx or network failures. Those are
        // account/service issues, not proof that the saved session is invalid.
      } catch (error) {
        if (!cancelled) {
          console.warn('[Auth] Session restoration temporarily unavailable:', error);
        }
      } finally {
        if (!cancelled) setIsAuthHydrating(false);
      }
    };
    void restoreSession();
    return () => { cancelled = true; };
  }, []);

  const handleLogout = async () => {
    // Begin server revocation before clearing the current bearer token.
    const revokeSession = apiClient.post('/api/auth/logout', {}).catch((error) => {
      console.warn('[Auth] Server session revocation notice:', error);
    });
    const deactivatePush = fcmService.deactivateCurrentDevice().catch((error) => {
      console.warn('[FCM] Device-token logout cleanup notice:', error);
    });
    apiClient.setToken(null);
    try { localStorage.removeItem('teqverse_active_auth_creds'); } catch {}
    void vpnService.disconnect().catch((error) => {
      console.warn('[VPN] Logout disconnect:', error);
    });

    setIsAuthenticated(false);
    setCurrentUserHandle('');
    setCurrentUserIdentity(null);
    setLoggedInRole('Super Admin');
    setSessionExpiredMessage(null);
    setCurrentTab('dashboard');
    await Promise.allSettled([revokeSession, deactivatePush]);
  };

  // A valid invite deep link may open the meeting shell; the server validates the token and role.
  const hasMeetingInviteDeepLink = (() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return Boolean(params.get('meetingId') && params.get('inviteToken'));
    } catch {
      return false;
    }
  })();

  // Automatically enforce view permissions if active role or tab changes, except a tokenized meeting invite.
  useEffect(() => {
    if (isAuthenticated && !hasSidebarItemPermission(store, currentRole, currentTab) &&
        !(currentTab === 'meetings' && hasMeetingInviteDeepLink)) {
      const candidateTabs: NavItemKey[] = ['dashboard', 'students', 'fees', 'attendance', 'accounts', 'classes', 'library', 'transport'];
      const firstPermitted = candidateTabs.find(tab => hasSidebarItemPermission(store, currentRole, tab)) || 'dashboard';
      setCurrentTab(firstPermitted);
    }
  }, [currentRole, currentTab, isAuthenticated, store, hasMeetingInviteDeepLink]);

  // If application integrity or tamper protection is triggered, show safe non-destructive TamperLockScreen
  if (tamperState.isLocked) {
    return (
      <TamperLockScreen
        machineId={license.machineId}
        reason={tamperState.reason}
        recoveryCode={tamperState.recoveryCode}
        onRecoverSuccess={() => {
          setTamperState({ isLocked: false });
          const updatedLicense = { ...license, tamperState: { isTampered: false } };
          setLicense(updatedLicense);
          saveLicense(updatedLicense);
        }}
      />
    );
  }

  // Do not flash the login page while a persisted token is being validated.
  if (isAuthHydrating) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-200" role="status" aria-live="polite">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 rounded-full border-2 border-sky-400/30 border-t-sky-400 animate-spin" />
          <span className="text-sm font-semibold">Restoring secure session…</span>
        </div>
      </div>
    );
  }

  // If not logged in, render the standalone login page!
  if (!isAuthenticated) {
    return (
      <LoginPage
        onLogin={handleLogin}
        sessionExpiredMessage={sessionExpiredMessage}
        onClearExpiredMessage={() => setSessionExpiredMessage(null)}
      />
    );
  }

  // The configured master account receives the combined Platform Owner + Developer console.
  if (currentRole === 'Platform Owner') {
    return (
      <ErrorBoundary fallbackTitle="Platform Workspace Error" onReset={() => window.location.reload()}>
        <React.Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading platform workspace…</div>}>
          <PlatformOwnerDashboardView
            fullName={currentUserIdentity?.fullName || currentUserIdentity?.full_name || currentUserHandle}
            email={currentUserIdentity?.email}
            onLogout={handleLogout}
          />
        </React.Suspense>
      </ErrorBoundary>
    );
  }

  // Platform Developers use a separate workspace and are not gated by school-institution licenses.
  if (currentRole === 'Developer') {
    return (
      <ErrorBoundary fallbackTitle="Developer Workspace Error" onReset={() => window.location.reload()}>
        <React.Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading developer workspace…</div>}>
          <DeveloperDashboardView
            fullName={currentUserIdentity?.fullName || currentUserIdentity?.full_name || currentUserHandle}
            email={currentUserIdentity?.email}
            onLogout={handleLogout}
          />
        </React.Suspense>
      </ErrorBoundary>
    );
  }

  // Expired or suspended institutions retain their data but must activate before using ERP modules.
  if (license.status === 'Expired' || license.status === 'Suspended' || license.status === 'Invalid') {
    return (
      <div className="min-h-screen bg-slate-950 text-white p-4 md:p-8">
        <div className="max-w-6xl mx-auto space-y-4">
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
            <h1 className="text-lg font-black text-white">
              {license.status === 'Suspended' ? 'Institution License Suspended' : license.status === 'Invalid' ? 'Online License Verification Required' : '7-Day Demo / License Expired'}
            </h1>
            <p className="text-xs text-slate-300 mt-2">
              ERP access is paused until the TEQVERSE cloud authority verifies this institution and its license. Connect to the internet and retry; your school records and database are preserved and will not be deleted.
            </p>
          </div>
          <ErrorBoundary fallbackTitle="License Screen Error" onReset={() => window.location.reload()}>
            <React.Suspense fallback={<div className="rounded-xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-300">Loading license details…</div>}>
              <SubscriptionLicenseView
                license={license}
                students={store.students || []}
                onUpdateLicense={updated => {
                  setLicense(updated);
                  saveLicense(updated);
                }}
                currentRole={currentRole}
              />
            </React.Suspense>
          </ErrorBoundary>
          <button
            onClick={() => {
              apiClient.post('/api/auth/logout', {}).finally(() => {
                apiClient.setToken(null);
                setIsAuthenticated(false);
              });
            }}
            className="text-xs text-slate-400 hover:text-white underline"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  // Render view router when logged in
  const renderActiveView = () => {
    if (!hasSidebarItemPermission(store, currentRole, currentTab)) {
      return (
        <div className="p-8 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl max-w-2xl mx-auto my-12 space-y-4">
          <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Access Restricted to {currentRole} Role
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Your active role (<strong>{currentRole}</strong>) does not have permission to access the <strong>{currentTab}</strong> module.
          </p>
          <button
            onClick={() => {
              const candidateTabs: NavItemKey[] = ['fees', 'accounts', 'students', 'attendance', 'dashboard'];
              const firstPermitted = candidateTabs.find(tab => hasSidebarItemPermission(store, currentRole, tab)) || 'dashboard';
              setCurrentTab(firstPermitted);
            }}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
          >
            Return to Authorized View
          </button>
        </div>
      );
    }
    switch (currentTab) {
      case 'today':
        return (
          <TodayDashboardView
            store={store}
            onNavigate={tab => setCurrentTab(tab)}
            currentRole={currentRole}
            onOpenOcrModal={() => setIsOcrModalOpen(true)}
            onOpenAiAssistant={() => setIsAiAssistantOpen(true)}
          />
        );

      case 'dashboard':
        return (
          <DashboardRouter
            store={store}
            license={license}
            onNavigate={tab => setCurrentTab(tab)}
            currentRole={currentRole}
            currentUserHandle={currentUserHandle}
            currentUserIdentity={currentUserIdentity}
            onRoleChange={setCurrentRole}
            onUpdateStore={handleUpdateStore}
            onOpenApkModal={() => setIsApkModalOpen(true)}
            isSuperAdminUser={loggedInRole === 'Super Admin' || loggedInRole === 'School Admin'}
          />
        );

      case 'utilities':
        return (
          <UtilitiesView
            store={store}
            onUpdateStore={handleUpdateStore}
            currentRole={currentRole}
            onNavigate={tab => setCurrentTab(tab)}
          />
        );

      case 'ai-intelligence':
      case 'ai-document-intelligence':
        if (!canAccess('PREMIUM')) {
          return (
            <PlanGate
              featureName="TEQVERSE AI Document Intelligence"
              requiredPlan="PREMIUM"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return (
          <AiDocumentIntelligenceView
            store={store}
            onUpdateStore={handleUpdateStore}
            currentRole={currentRole}
            onNavigate={tab => setCurrentTab(tab)}
          />
        );

      case 'teqverse-ai':
        if (!canAccess('PREMIUM')) {
          return (
            <PlanGate
              featureName="TEQVERSE AI Copilot"
              requiredPlan="PREMIUM"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return (
          <TeqverseAiAssistantModal
            isOpen={true}
            onClose={() => setCurrentTab('dashboard')}
            store={store}
            currentRole={currentRole}
            onNavigate={tab => setCurrentTab(tab)}
          />
        );

      case 'students':
        return (
          <StudentsView
            store={store}
            license={license}
            onUpdateStore={handleUpdateStore}
            onOpenLicense={() => setCurrentTab('subscription-license')}
            currentRole={currentRole}
          />
        );

      case 'admissions':
        return (
          <AdmissionsEnrolmentsView
            store={store}
            onUpdateStore={handleUpdateStore}
            onNavigate={tab => setCurrentTab(tab)}
          />
        );

      case 'parent-portal':
        if (currentRole === 'Parent' || currentRole === 'Student') {
          return (
            <StudentParentDashboardView
              store={store}
              currentRole={currentRole}
              currentUserHandle={currentUserHandle}
              currentUserIdentity={currentUserIdentity}
              onUpdateStore={handleUpdateStore}
            />
          );
        }
        return (
          <ParentStudentPortalView
            store={store}
            onUpdateStore={handleUpdateStore}
            onNavigate={tab => setCurrentTab(tab)}
            currentRole={currentRole}
          />
        );

      case 'classes':
        return <ClassesView store={store} onUpdateStore={handleUpdateStore} onNavigate={tab => setCurrentTab(tab)} />;

      case 'attendance':
        return <AttendanceView store={store} onUpdateStore={handleUpdateStore} />;

      case 'fees':
        return <FeesView store={store} onUpdateStore={handleUpdateStore} initialTab="matrix" currentRole={currentRole} />;

      case 'fee-history':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Payment History & Ledger Auditing"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <FeesView store={store} onUpdateStore={handleUpdateStore} initialTab="transactions" />;

      case 'fee-statement':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Student Fee Statements & Dues Aging Breakdown"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <FeesView store={store} onUpdateStore={handleUpdateStore} initialTab="statement" />;

      case 'basic-reports':
        return <ReportsHubView store={store} mode="basic" />;

      case 'advanced-reports':
        if (!canAccess('PRO')) {
          return (
            <PlanGate
              featureName="Advanced 100+ Institutional Reports"
              requiredPlan="PRO"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <ReportsHubView store={store} mode="advanced" />;

      case 'fee-reports':
        if (!canAccess('PRO')) {
          return (
            <PlanGate
              featureName="Advanced Fee Realization & Defaulter Reports"
              requiredPlan="PRO"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <FeesView store={store} onUpdateStore={handleUpdateStore} initialTab="reports" />;

      case 'analytics':
        return (
          <OfflineAnalyticsDashboardView
            store={store}
            onNavigate={(tab) => setCurrentTab(tab)}
            onUpdateStore={handleUpdateStore}
          />
        );

      case 'ai-reports':
        if (!canAccess('PREMIUM')) {
          return (
            <PlanGate
              featureName="AI Executive Operational Briefing & Anomaly Reports"
              requiredPlan="PREMIUM"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return (
          <AiDocumentIntelligenceView
            store={store}
            onUpdateStore={handleUpdateStore}
            currentRole={currentRole}
            onNavigate={tab => setCurrentTab(tab)}
          />
        );

      case 'sms':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Automated SMS Gateway & Parent Notices"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <MeetingsView store={store} onUpdateStore={handleUpdateStore} />;

      case 'whatsapp':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="WhatsApp Broadcast Messaging & Digital Receipts"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <MeetingsView store={store} onUpdateStore={handleUpdateStore} />;

      case 'automation':
        if (!canAccess('PREMIUM')) {
          return (
            <PlanGate
              featureName="Smart ERP Scheduled Automation & Trigger Pipelines"
              requiredPlan="PREMIUM"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        // Attendance alerts include student and guardian contact data. Fail closed
        // unless the active school role has explicit attendance:view permission.
        if (!hasPermission(store, currentRole, 'attendance', 'view')) {
          return (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200" role="alert">
              <h1 className="font-bold">Attendance permission required</h1>
              <p className="mt-1">Your role does not have permission to view attendance records and guardian contact details.</p>
            </section>
          );
        }
        return <AutomatedAlertsView store={store} onNavigate={tab => setCurrentTab(tab)} />;

      case 'accounts':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Accounts & Daybook Treasury Ledgers"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <AccountsView store={store} onUpdateStore={handleUpdateStore} />;

      case 'hostel':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Hostel & Boarding Administration"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <HostelView store={store} onUpdateStore={handleUpdateStore} />;

      case 'audit-history':
        return <AuditHistoryView currentRole={currentRole} />;

      case 'user-roles':
        if (!canAccess('ENTERPRISE')) {
          return (
            <PlanGate
              featureName="Enterprise RBAC & Granular Permissions"
              requiredPlan="ENTERPRISE"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <UserRolesView store={store} onUpdateStore={handleUpdateStore} />;

      case 'exams':
        return <ExamsView store={store} onUpdateStore={handleUpdateStore} />;

      case 'hall-tickets':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Hall Ticket & Admit Card Generator"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <HallTicketView store={store} />;

      case 'id-cards':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Advanced Multi-Template ID Card Generator"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <IdCardGeneratorView store={store} onUpdateStore={handleUpdateStore} />;

      case 'certificates':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Official Certificate Generator (TC & Bonafide)"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <CertificatesView store={store} onUpdateStore={handleUpdateStore} />;

      case 'requests':
        return <FeedbackRequestsView store={store} currentRole={currentRole} />;

      case 'learning-hub':
        return <LearningHubView />;

      case 'meetings':
        return <MeetingsView store={store} onUpdateStore={handleUpdateStore} initialTab="live-classroom" />;

      case 'document-vault':
        return <MeetingsView store={store} onUpdateStore={handleUpdateStore} initialTab="document-vault" />;

      case 'events':
        return <EventsInvitationsView store={store} />;

      case 'invitations':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="18-Design Official Event Invitation Generator"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <EventsInvitationsView store={store} />;

      case 'timetable':
        return <TimetableView store={store} onUpdateStore={handleUpdateStore} />;

      case 'library':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Central Library & Book Circulation"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <LibraryView store={store} onUpdateStore={handleUpdateStore} />;

      case 'transport':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Transport Fleet Logistics & GPS Telemetry"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <TransportView store={store} onUpdateStore={handleUpdateStore} />;

      case 'inventory':
        if (!canAccess('PROFESSIONAL')) {
          return (
            <PlanGate
              featureName="Inventory & Asset Tracking"
              requiredPlan="PROFESSIONAL"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <InventoryView store={store} onUpdateStore={handleUpdateStore} />;

      case 'staff':
        return <StaffHrView store={store} onUpdateStore={handleUpdateStore} onNavigate={(tab) => setCurrentTab(tab as any)} currentRole={currentRole} />;

      case 'payroll':
        if (!canAccess('PREMIUM')) {
          return (
            <PlanGate
              featureName="Staff Payroll & Monthly Salary Payslips"
              requiredPlan="PREMIUM"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return (
          <PayrollManagementView
            store={store}
            onUpdateStore={handleUpdateStore}
            onBack={() => setCurrentTab('staff')}
            currentRole={currentRole}
          />
        );

      case 'lan-offline':
        if (!canAccess('PREMIUM')) {
          return (
            <PlanGate
              featureName="LAN Standalone Server Deployment"
              requiredPlan="PREMIUM"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <LanOfflineView />;

      case 'school-branding':
        if (!canAccess('ENTERPRISE')) {
          return (
            <PlanGate
              featureName="School Branding & White-Label Customization"
              requiredPlan="ENTERPRISE"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <SchoolBrandingView store={store} onUpdateStore={handleUpdateStore} />;

      case 'advanced-backup':
        if (!canAccess('PREMIUM')) {
          return (
            <PlanGate
              featureName="Scheduled Automated Backups & Encrypted Cloud Vault"
              requiredPlan="PREMIUM"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return (
          <BackupDataView
            store={store}
            onRestoreStore={restored => {
              setStore(restored);
              saveSchoolStore(restored);
            }}
            onUpdateStore={handleUpdateStore}
          />
        );

      case 'multi-campus':
        if (!canAccess('ENTERPRISE')) {
          return (
            <PlanGate
              featureName="Multi-Campus Architecture & Group Administration"
              requiredPlan="ENTERPRISE"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <SchoolBrandingView store={store} onUpdateStore={handleUpdateStore} />;

      case 'api-access':
        if (!canAccess('ENTERPRISE')) {
          return (
            <PlanGate
              featureName="Enterprise REST API, OAuth2 & Webhooks"
              requiredPlan="ENTERPRISE"
              currentPlan={evaluatedPlan}
              onUpgradeClick={() => setCurrentTab('subscription-license')}
            />
          );
        }
        return <LanOfflineView />;

      case 'integrations-support':
        return (
          <IntegrationsSupportView
            store={store}
            onUpdateStore={handleUpdateStore}
            onNavigate={tab => setCurrentTab(tab)}
          />
        );

      case 'backup-data':
        return (
          <BackupDataView
            store={store}
            onRestoreStore={restored => {
              setStore(restored);
              saveSchoolStore(restored);
            }}
            onUpdateStore={handleUpdateStore}
          />
        );

      case 'subscription-license':
        return (
          <SubscriptionLicenseView
            license={license}
            students={store.students}
            onUpdateLicense={handleUpdateLicense}
            currentRole={currentRole}
          />
        );

      default:
        // Fail closed: an unknown tab must never fall through to the executive dashboard
        // for Parent/Student or any other non-administrative role.
        return (
          <DashboardRouter
            store={store}
            license={license}
            onNavigate={tab => setCurrentTab(tab)}
            currentRole={currentRole}
            currentUserHandle={currentUserHandle}
            currentUserIdentity={currentUserIdentity}
            onRoleChange={setCurrentRole}
            onUpdateStore={handleUpdateStore}
            onOpenApkModal={() => setIsApkModalOpen(true)}
            isSuperAdminUser={loggedInRole === 'Super Admin' || loggedInRole === 'School Admin'}
          />
        );
    }
  };

  return (
    <div className="h-screen w-full overflow-hidden flex flex-col font-sans selection:bg-sky-500 selection:text-white transition-colors duration-150 bg-slate-50 dark:bg-[#020b18] text-slate-900 dark:text-slate-100">
      {/* Top Header */}
      <Header
        store={store}
        currentRole={currentRole}
        onRoleChange={setCurrentRole}
        isSuperAdminUser={loggedInRole === 'Super Admin'}
        activeStudentsCount={activeStudentsCount}
        license={license}
        onOpenLicense={() => setCurrentTab('subscription-license')}
        onOpenFirstRun={() => setIsFirstRunOpen(true)}
        onLogout={handleLogout}
        institutionName={store.profile.name}
        institutionLogoUrl={store.profile.logoUrl}
        onOpenSearch={() => setIsSearchOpen(true)}
        onNavigate={tab => {
          setCurrentTab(tab);
          setIsMobileMenuOpen(false);
        }}
        currentTab={currentTab}
        academicYear={store.profile.academicYear || '2025-2026'}
        availableRoles={store.roles && store.roles.length > 0 ? store.roles.map(r => r.name) : ['Super Admin']}
        onToggleVoice={voice.toggleListening}
        isVoiceListening={voice.isListening}
        onOpenVoiceModal={() => setIsVoiceModalOpen(true)}
        onOpenAiAssistant={() => setIsAiAssistantOpen(true)}
        onOpenSearchAgent={() => setIsSearchAgentOpen(true)}
        onOpenOcrModal={() => setIsOcrModalOpen(true)}
        onOpenAiControl={() => setIsAiControlOpen(true)}
        onOpenApkModal={() => setIsApkModalOpen(true)}
        onOpenPermissionsSettings={() => setIsPermissionsSettingsOpen(true)}
        onOpenAddStudent={() => {
          setCurrentTab('students');
          setTimeout(() => window.dispatchEvent(new CustomEvent('open-add-student')), 60);
        }}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={() => setIsSidebarCollapsed(prev => !prev)}
        isMobileMenuOpen={isMobileMenuOpen}
        onToggleMobileMenu={() => setIsMobileMenuOpen(prev => !prev)}
        isAltShortcutsOpen={isAltShortcutsOpen}
      />

      {/* Main Body */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Navigation Sidebar */}
        <Sidebar
          currentTab={currentTab}
          onTabChange={tab => {
            setCurrentTab(tab);
            setIsMobileMenuOpen(false);
          }}
          currentPlan={license.plan}
          currentRole={currentRole}
          store={store}
          onOpenImport={() => setIsFirstRunOpen(true)}
          onOpenAiAssistant={() => setIsAiAssistantOpen(true)}
          onOpenOcrModal={() => setIsOcrModalOpen(true)}
          onOpenAiControl={() => setIsAiControlOpen(true)}
          onOpenBiometricModal={() => {
            setBiometricInitialMode('UNIFIED');
            setIsBiometricModalOpen(true);
          }}
          onOpenBulkWizard={(targetEntity) => {
            setBulkWizardEntity(targetEntity || 'students');
            setBulkWizardFlow('import');
            setIsBulkWizardOpen(true);
          }}
          onOpenApkModal={() => setIsApkModalOpen(true)}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(prev => !prev)}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          onLogout={handleLogout}
          isAltShortcutsOpen={isAltShortcutsOpen}
        />

        {/* Center Main Work Area - Fluid Full Width to Fit Window Screen */}
        <main className="flex-1 overflow-y-auto p-3 sm:p-5 lg:p-6 custom-scrollbar transition-colors duration-150 bg-slate-50 dark:bg-[#020a16] text-slate-900 dark:text-slate-100 w-full">
          <div className="w-full max-w-[1920px] mx-auto space-y-6">
            <ErrorBoundary fallbackTitle="Module Error" onReset={() => setCurrentTab('dashboard')}>
              <React.Suspense
                fallback={
                  <div className="flex min-h-[240px] items-center justify-center" role="status" aria-live="polite">
                    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-medium text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-sky-500 border-t-transparent" />
                      Loading module…
                    </div>
                  </div>
                }
              >
                {renderActiveView()}
              </React.Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Universal Search Modal (Command Palette / Spotlight) */}
      {isSearchOpen && (
      <UniversalSearchModal
        isOpen={isSearchOpen}
        onClose={() => {
          setIsSearchOpen(false);
          setSearchInitialQuery('');
        }}
        initialQuery={searchInitialQuery}
        store={store}
        onNavigate={tab => setCurrentTab(tab)}
        onOpenImport={() => setIsFirstRunOpen(true)}
        onOpenLicense={() => setCurrentTab('subscription-license')}
        onOpenAddStudent={() => {
          setCurrentTab('students');
          setTimeout(() => window.dispatchEvent(new CustomEvent('open-add-student')), 60);
        }}
      />
      )}

      {/* First Run & Setup Wizard Modal */}
      {isFirstRunOpen && (
      <FirstRunModal
        isOpen={isFirstRunOpen}
        onClose={() => setIsFirstRunOpen(false)}
        currentProfile={store.profile}
        onSaveProfile={handleSaveProfile}
        onResetToClean={handleResetToClean}
        onLoadSampleData={handleLoadSampleData}
      />
      )}

      {/* 15-Minute Inactivity Warning & Session Lock Modal */}
      {isWarningVisible && (
      <IdleTimeoutWarningModal
        isOpen={isWarningVisible}
        secondsRemaining={secondsRemaining}
        onStaySignedIn={resetTimer}
        onLogoutNow={handleAutoLogout}
      />
      )}

      {/* Load the voice widget only after authentication; it is not needed on the public login screen. */}
      {isAuthenticated && (
      <FloatingVoiceControlWidget
        isListening={voice.isListening}
        transcript={voice.transcript}
        interimTranscript={voice.interimTranscript}
        lastIntent={voice.lastIntent}
        voiceFeedbackEnabled={voice.voiceFeedbackEnabled}
        onToggleListening={voice.toggleListening}
        onToggleVoiceFeedback={voice.setVoiceFeedbackEnabled}
        onOpenVoiceModal={() => setIsVoiceModalOpen(true)}
        onOpenSearch={(query?: string) => {
          setSearchInitialQuery(query || '');
          setIsSearchOpen(true);
        }}
        onExecuteSimulatedCommand={(cmd) => {
          const parsed = voice.parseCommand(cmd);
          voice.executeIntent(parsed);
        }}
        store={store}
        onUpdateStore={handleUpdateStore}
      />
      )}

      {/* Full Voice Assistant & Natural Speech Reference Modal */}
      {isVoiceModalOpen && (
      <VoiceAssistantModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        isListening={voice.isListening}
        transcript={voice.transcript}
        interimTranscript={voice.interimTranscript}
        lastIntent={voice.lastIntent}
        commandHistory={voice.commandHistory}
        voiceFeedbackEnabled={voice.voiceFeedbackEnabled}
        voiceSensitivity={voice.voiceSensitivity}
        wakeWord={voice.wakeWord}
        audioLevel={voice.audioLevel}
        onToggleListening={voice.toggleListening}
        onToggleVoiceFeedback={voice.setVoiceFeedbackEnabled}
        onSensitivityChange={voice.setVoiceSensitivity}
        onWakeWordChange={voice.setWakeWord}
        onExecuteCommand={(cmd) => {
          const parsed = voice.parseCommand(cmd);
          voice.executeIntent(parsed);
        }}
        onNavigate={(tab) => setCurrentTab(tab)}
      />
      )}

      {/* Permanent TEQVERSE AI Personal Assistant Modal */}
      {isAiAssistantOpen && (
      <TeqverseAiAssistantModal
        isOpen={isAiAssistantOpen}
        onClose={() => setIsAiAssistantOpen(false)}
        store={store}
        currentRole={currentRole}
        onNavigate={(tab) => setCurrentTab(tab)}
      />
      )}

      {/* Live Google Search Grounded AI Agent & Fact-Checker Modal */}
      {isSearchAgentOpen && (
      <LiveWebSearchAgentModal
        isOpen={isSearchAgentOpen}
        onClose={() => setIsSearchAgentOpen(false)}
        isDark={theme === 'dark'}
      />
      )}

      {/* Universal Document OCR & Document Intelligence Modal */}
      {isOcrModalOpen && (
      <UniversalOcrIntelligenceModal
        isOpen={isOcrModalOpen}
        onClose={() => setIsOcrModalOpen(false)}
        store={store}
        onUpdateStore={handleUpdateStore}
      />
      )}

      {/* Administrator AI & Document Governance Control Modal */}
      {isAiControlOpen && (
      <AdminAiControlModal
        isOpen={isAiControlOpen}
        onClose={() => setIsAiControlOpen(false)}
        store={store}
        onUpdateStore={handleUpdateStore}
      />
      )}

      {/* Global External USB Biometric Attendance Modal */}
      {isBiometricModalOpen && (
      <BiometricAttendanceModal
        isOpen={isBiometricModalOpen}
        onClose={() => setIsBiometricModalOpen(false)}
        store={store}
        onUpdateStore={handleUpdateStore}
        initialMode={biometricInitialMode}
      />
      )}

      {/* Global Guided CSV/Excel Bulk Import & Export Wizard */}
      {isBulkWizardOpen && (
      <BulkDataImportExportWizard
        isOpen={isBulkWizardOpen}
        onClose={() => setIsBulkWizardOpen(false)}
        store={store}
        onUpdateStore={handleUpdateStore}
        initialEntity={bulkWizardEntity}
        initialFlow={bulkWizardFlow}
      />
      )}

      {/* Central Feature Locked Upgrade Dialog Modal */}
      {lockedModalData.isOpen && (
      <FeatureLockedUpgradeModal
        isOpen={lockedModalData.isOpen}
        onClose={() => setLockedModalData({ isOpen: false })}
        featureKey={lockedModalData.featureKey}
        featureName={lockedModalData.featureName}
        requiredPlan={lockedModalData.requiredPlan}
        currentPlan={lockedModalData.currentPlan || evaluatedPlan}
        activeStudentCount={activeStudentsCount}
        onUpgradeClick={() => {
          setLockedModalData({ isOpen: false });
          setCurrentTab('subscription-license');
        }}
      />
      )}

      {/* About TEQVERSE Modal */}
      {isAboutModalOpen && (
        <AboutModal
          license={license}
          onClose={() => setIsAboutModalOpen(false)}
          onOpenDisclaimer={() => setIsDisclaimerModalOpen(true)}
        />
      )}

      {/* Sync Conflict Adjudication Workbench Modal */}
      {isSyncConflictModalOpen && (
        <SyncConflictModal
          isOpen={isSyncConflictModalOpen}
          onClose={() => setIsSyncConflictModalOpen(false)}
        />
      )}

      {/* Cross-Platform Data Consistency Diagnostics Modal */}
      {isDiagnosticsModalOpen && (
        <DataConsistencyDiagnosticsModal
          onClose={() => setIsDiagnosticsModalOpen(false)}
          clientScholarCount={store.students ? store.students.filter(s => !s.isDeleted).length : 0}
        />
      )}

      {/* Institutional Legal Disclaimer Modal */}
      {isDisclaimerModalOpen && (
        <DisclaimerModal onClose={() => setIsDisclaimerModalOpen(false)} />
      )}

      {/* Android Native APK Package Download Modal */}
      {isApkModalOpen && (
        <ApkDownloadModal
          isOpen={isApkModalOpen}
          onClose={() => setIsApkModalOpen(false)}
          isDark={theme === 'dark'}
        />
      )}

      {/* Central Hardware, Permissions & Sensors Governance Settings Modal */}
      {isPermissionsSettingsOpen && (
        <DevicePermissionsSettingsModal
          isOpen={isPermissionsSettingsOpen}
          onClose={() => setIsPermissionsSettingsOpen(false)}
          isDark={theme === 'dark'}
        />
      )}

      {/* Global Alt Key Interactive Keyboard Shortcuts HUD Overlay */}
      {isAltShortcutsOpen && (
      <AltShortcutsOverlayModal
        isOpen={isAltShortcutsOpen}
        onClose={() => setIsAltShortcutsOpen(false)}
        onNavigate={(tab) => {
          setCurrentTab(tab);
          setIsAltShortcutsOpen(false);
        }}
        onOpenSearch={() => {
          setIsAltShortcutsOpen(false);
          setIsSearchOpen(true);
        }}
        onOpenAddStudent={() => {
          setIsAltShortcutsOpen(false);
          setCurrentTab('students');
          setTimeout(() => window.dispatchEvent(new CustomEvent('open-add-student')), 60);
        }}
        onOpenOcrModal={() => {
          setIsAltShortcutsOpen(false);
          setIsOcrModalOpen(true);
        }}
        onOpenAiAssistant={() => {
          setIsAltShortcutsOpen(false);
          setIsAiAssistantOpen(true);
        }}
        onToggleTheme={toggleTheme}
        isDark={theme === 'dark'}
      />
      )}

      {/* MS Excel-Style KeyTips Active Floating Status Banner */}
      {isAltShortcutsOpen && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-slate-900/95 dark:bg-slate-950/95 border-2 border-amber-400 text-white text-xs font-semibold shadow-2xl flex items-center gap-3.5 backdrop-blur-md animate-in slide-in-from-bottom-4 duration-150">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping shrink-0" />
          <div className="flex items-center gap-2">
            <span className="text-amber-300 font-extrabold tracking-wide">MS Excel KeyTip Mode Active</span>
            <span className="text-slate-300 hidden sm:inline">— Press shortcut key badge on module to navigate</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsAltShortcutsOpen(false)}
              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] cursor-pointer transition-colors"
            >
              Exit KeyTips (Alt / Esc)
            </button>
          </div>
        </div>
      )}

      {/* Touch Pull-to-Refresh Indicator (Non-Disruptive, Preserves Session & Active Forms) */}
      {(pullToRefresh.isPulling || pullToRefresh.isRefreshing) && (
        <div
          className="fixed top-3 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-slate-900/95 border border-sky-500/40 text-sky-200 text-xs font-semibold shadow-xl flex items-center gap-2 backdrop-blur-md pointer-events-none"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              pullToRefresh.isRefreshing
                ? 'bg-emerald-400 animate-ping'
                : pullToRefresh.readyToRelease
                ? 'bg-sky-400'
                : 'bg-slate-400'
            }`}
          />
          <span>
            {pullToRefresh.isRefreshing
              ? 'Syncing latest school data...'
              : pullToRefresh.readyToRelease
              ? 'Release to refresh'
              : 'Pull down to refresh'}
          </span>
        </div>
      )}

      {/* Live In-App Update Notification Checker */}
      <InAppUpdateChecker currentVersionCode={APP_VERSION.versionCode} isDark={theme === 'dark'} />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <React.Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading TEQVERSE…</div>}>
        <AppContent />
      </React.Suspense>
    </ThemeProvider>
  );
}