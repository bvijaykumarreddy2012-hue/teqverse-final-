import React from 'react';
import { LicenseInfo, SchoolStoreData, UserRole } from '../../types';
import { DashboardView } from '../DashboardView';
import { TeacherDashboardView } from './TeacherDashboardView';
import { AccountantDashboardView } from './AccountantDashboardView';
import { StaffDashboardView } from './StaffDashboardView';
import { StudentParentDashboardView } from './StudentParentDashboardView';

export interface DashboardRouterProps {
  store: SchoolStoreData;
  license: LicenseInfo;
  onNavigate: (tab: any) => void;
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onOpenApkModal?: () => void;
  isSuperAdminUser?: boolean;
  currentUserHandle?: string;
  currentUserIdentity?: any;
}

/**
 * DashboardRouter dynamically routes to role-tailored dashboard views.
 * Non-Admin roles (Teacher, Accountant, Staff, etc.) receive dedicated, simplified dashboards
 * showing only their relevant metrics, shortcuts, and daily operational schedules.
 * Super Admin, School Admin, Principal, Vice Principal & Admin roles retain full executive access.
 */
export const DashboardRouter: React.FC<DashboardRouterProps> = (props) => {
  const { currentRole } = props;

  // Parent and Student identities receive a separate self-service portal, never the
  // executive dashboard or operational ERP workspace.
  if (currentRole === 'Parent' || currentRole === 'Student') {
    return (
      <StudentParentDashboardView
        store={props.store}
        currentRole={currentRole}
        currentUserHandle={props.currentUserHandle || ''}
        currentUserIdentity={props.currentUserIdentity}
        onUpdateStore={props.onUpdateStore || (() => undefined)}
      />
    );
  }

  // 1. Teacher & Class Teacher Role Dashboard
  if (currentRole === 'Teacher' || currentRole === 'Class Teacher') {
    return (
      <TeacherDashboardView
        store={props.store}
        onNavigate={props.onNavigate}
        currentRole={props.currentRole}
      />
    );
  }

  // 2. Accountant & Cashier Role Dashboard
  if (currentRole === 'Accountant' || currentRole === 'Cashier') {
    return (
      <AccountantDashboardView
        store={props.store}
        onNavigate={props.onNavigate}
        currentRole={props.currentRole}
      />
    );
  }

  // 3. Staff & Operational Support Roles Dashboard
  if (
    currentRole === 'Staff' ||
    currentRole === 'Librarian' ||
    currentRole === 'Transport Manager' ||
    currentRole === 'Hostel Warden' ||
    currentRole === 'Driver' ||
    currentRole === 'Receptionist'
  ) {
    return (
      <StaffDashboardView
        store={props.store}
        onNavigate={props.onNavigate}
        currentRole={props.currentRole}
      />
    );
  }

  // 4. Default Executive / Administrative Dashboard (Super Admin, School Admin, Principal, Vice Principal, Admin)
  return <DashboardView {...props} />;
};
