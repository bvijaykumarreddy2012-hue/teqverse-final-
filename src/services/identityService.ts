import { apiClient, ApiResponse } from './apiClient';
import {
  AppUser,
  IdentityPolicy,
  UserAuditEvent,
  BulkProvisionRow,
  BulkProvisionResult,
  RoleModulePermission
} from '../types';

export interface CreateUserPayload {
  fullName: string;
  role: string;
  email?: string;
  phone?: string;
  customUsername?: string;
  designation?: string;
  linkedEntityType?: 'Student' | 'Teacher' | 'Staff' | 'Parent' | 'None';
  linkedEntityId?: string;
  linkedStudentIds?: string[];
  permissions?: RoleModulePermission[];
  requireActivation?: boolean;
  password?: string;
}

class IdentityService {
  /**
   * Fetch all users in the institution with optional filtering
   */
  public async getUsers(params: { role?: string; status?: string; search?: string } = {}): Promise<AppUser[]> {
    const searchParams = new URLSearchParams();
    if (params.role) searchParams.set('role', params.role);
    if (params.status) searchParams.set('status', params.status);
    if (params.search) searchParams.set('search', params.search);

    const query = searchParams.toString();
    const endpoint = `/api/v1/identity/users${query ? `?${query}` : ''}`;
    const res = await apiClient.get<{ total: number; users: AppUser[] }>(endpoint);

    if (res.data?.users) {
      return res.data.users;
    }
    return [];
  }

  /**
   * Create an individual user with auto-generated or custom username
   */
  public async createUser(payload: CreateUserPayload): Promise<ApiResponse<{
    success: boolean;
    user: AppUser;
    message: string;
    invitation?: { sent: boolean; status: string };
    activationToken?: string;
    activationUrl?: string;
    activationExpiresAt?: string;
  }>> {
    return apiClient.post('/api/v1/identity/users', payload);
  }

  /**
   * Preview bulk provisioning from CSV or Excel data with duplicate detection
   */
  public async previewBulk(rows: Partial<BulkProvisionRow>[]): Promise<ApiResponse<{
    totalRows: number;
    validCount: number;
    duplicateCount: number;
    invalidCount: number;
    preview: BulkProvisionRow[];
  }>> {
    return apiClient.post('/api/v1/identity/users/bulk-preview', { rows });
  }

  /**
   * Commit bulk account provisioning atomically
   */
  public async commitBulk(
    rows: Partial<BulkProvisionRow>[],
    createParentAccounts = false
  ): Promise<ApiResponse<BulkProvisionResult>> {
    return apiClient.post('/api/v1/identity/users/bulk-commit', {
      rows,
      createParentAccounts
    });
  }

  /**
   * Update account status (Active, Suspended, Deactivated)
   */
  public async updateStatus(
    userId: string,
    status: 'Active' | 'Suspended' | 'Deactivated',
    reason?: string
  ): Promise<ApiResponse<{ success: boolean; message: string }>> {
    return apiClient.put(`/api/v1/identity/users/${encodeURIComponent(userId)}/status`, {
      status,
      reason
    });
  }

  /**
   * Update editable identity/profile fields for an existing login.
   * Passwords are never returned or overwritten by this endpoint.
   */
  public async updateProfile(
    userId: string,
    payload: {
      fullName: string;
      email?: string;
      phone?: string;
      designation?: string;
    }
  ): Promise<ApiResponse<{ success: boolean; message: string; user: AppUser }>> {
    return apiClient.put(
      `/api/v1/identity/users/${encodeURIComponent(userId)}/profile`,
      payload
    );
  }

  /**
   * Update user role and permissions
   */
  public async updateRole(
    userId: string,
    payload: {
      role: string;
      roleId?: string;
      permissions?: RoleModulePermission[];
      designation?: string;
    }
  ): Promise<ApiResponse<{ success: boolean; message: string }>> {
    return apiClient.put(`/api/v1/identity/users/${encodeURIComponent(userId)}/role`, payload);
  }

  /**
   * Link an existing Teacher/Staff login to its authoritative staff directory record.
   * This avoids creating a second login when an account already exists.
   */
  public async linkUserToDirectory(
    userId: string,
    linkedEntityType: 'Teacher' | 'Staff',
    linkedEntityId: string
  ): Promise<ApiResponse<{
    success: boolean;
    message: string;
    user: { id: string; linkedEntityType: string; linkedEntityId: string; directoryName: string };
  }>> {
    return apiClient.put(
      `/api/v1/identity/users/${encodeURIComponent(userId)}/link-directory`,
      { linkedEntityType, linkedEntityId }
    );
  }

  /**
   * Link a Parent login to one or more student records in the same school.
   */
  public async linkParentToStudents(
    userId: string,
    studentIds: string[]
  ): Promise<ApiResponse<{ success: boolean; message: string; user: any }>> {
    return apiClient.put(
      `/api/v1/identity/users/${encodeURIComponent(userId)}/link-students`,
      { studentIds }
    );
  }

  /**
   * Admin-triggered password reset (returns secure activation/reset token)
   */
  public async resetUserPassword(
    userId: string
  ): Promise<ApiResponse<{ success: boolean; message: string; resetToken: string; expiresAt: string }>> {
    return apiClient.post(`/api/v1/identity/users/${encodeURIComponent(userId)}/reset-password`);
  }

  /**
   * Generate a temporary password for the targeted user, activate account with mustChangePassword,
   * and deliver username + temporary password via email (returns initialPassword only if email transport is unavailable).
   */
  public async sendCredentials(
    userId: string,
    email?: string
  ): Promise<ApiResponse<{
    success: boolean;
    userId: string;
    username: string;
    email: string;
    emailSent: boolean;
    emailStatus: string;
    initialPassword?: string;
  }>> {
    return apiClient.post(
      `/api/v1/identity/users/${encodeURIComponent(userId)}/send-credentials`,
      email ? { email } : {}
    );
  }

  /**
   * Fetch institution identity policy
   */
  public async getPolicy(): Promise<IdentityPolicy | null> {
    const res = await apiClient.get<{ policy: IdentityPolicy }>('/api/v1/identity/policy');
    return res.data?.policy || null;
  }

  /**
   * Update institution identity policy
   */
  public async updatePolicy(policy: Partial<IdentityPolicy>): Promise<ApiResponse<{ success: boolean; policy: IdentityPolicy }>> {
    return apiClient.put('/api/v1/identity/policy', policy);
  }

  /**
   * Fetch security and identity audit logs
   */
  public async getAuditLogs(params: { userId?: string; eventType?: string } = {}): Promise<UserAuditEvent[]> {
    const searchParams = new URLSearchParams();
    if (params.userId) searchParams.set('userId', params.userId);
    if (params.eventType) searchParams.set('eventType', params.eventType);

    const query = searchParams.toString();
    const endpoint = `/api/v1/identity/audit-logs${query ? `?${query}` : ''}`;
    const res = await apiClient.get<{ total: number; logs: UserAuditEvent[] }>(endpoint);

    return res.data?.logs || [];
  }

  /**
   * User Account Activation (forced password change with one-time token + optional custom username)
   */
  public async activateAccount(payload: {
    token: string;
    newPassword: string;
    customUsername?: string;
    securityPhrases?: any;
    phone?: string;
  }): Promise<ApiResponse<{ success: boolean; message: string; token: string; user: any }>> {
    const res = await apiClient.post('/api/auth/activate', payload);
    if (res.data?.token) {
      apiClient.setToken(res.data.token);
    }
    return res;
  }

  /**
   * Post-login custom username change (preserves permanent internal user ID and all ERP links)
   */
  public async changeUsername(newUsername: string): Promise<ApiResponse<{ success: boolean; message: string; userId: string; username: string }>> {
    return apiClient.put('/api/auth/username', { newUsername });
  }

  /**
   * Fetch all authorized linked children for the authenticated Parent (same school or across multiple schools)
   */
  public async getParentChildren(): Promise<ApiResponse<{
    success: boolean;
    parentUserId: string;
    total: number;
    children: Array<{
      studentId: string;
      publicId: string | null;
      admissionNo: string;
      studentName: string;
      classGrade: string;
      section: string;
      institutionId: string;
      institutionName: string;
    }>;
  }>> {
    return apiClient.get('/api/v1/identity/parent/children');
  }

  /**
   * User Self Password Reset Request
   */
  public async requestPasswordReset(usernameOrEmail: string): Promise<ApiResponse<{ success: boolean; message: string; resetToken?: string }>> {
    return apiClient.post('/api/auth/reset-password/request', { usernameOrEmail });
  }

  /**
   * Confirm password reset with token
   */
  public async confirmPasswordReset(resetToken: string, newPassword: string): Promise<ApiResponse<{ success: boolean; message: string }>> {
    return apiClient.post('/api/auth/reset-password/confirm', { resetToken, newPassword });
  }

  /**
   * Check for potential same-school or minimum-disclosure cross-school duplicate identities
   */
  public async checkDuplicates(payload: {
    entityType: 'student' | 'staff' | 'guardian';
    aadhaarNo?: string;
    altIdentityType?: string;
    altIdentityRef?: string;
    fullName?: string;
    dob?: string;
    createReviewOnMatch?: boolean;
  }): Promise<ApiResponse<{
    hasDuplicates: boolean;
    matches: Array<{
      scope: 'SAME_INSTITUTION' | 'CROSS_INSTITUTION';
      entityType: string;
      matchReason: string;
      recordId?: string;
      publicId?: string | null;
      maskedName?: string;
      aadhaarMasked?: string | null;
      message: string;
    }>;
    crossInstitutionMatchCount: number;
    reviewId?: string;
  }>> {
    return apiClient.post('/api/v1/identity/duplicate-check', payload);
  }

  /**
   * Fetch pending/resolved duplicate identity reviews for this school
   */
  public async getDuplicateReviews(): Promise<ApiResponse<{ total: number; reviews: any[] }>> {
    return apiClient.get('/api/v1/identity/duplicate-reviews');
  }

  /**
   * Approve override, reject, or resolve a duplicate identity warning
   */
  public async resolveDuplicateReview(
    reviewId: string,
    payload: { status: 'APPROVED_OVERRIDE' | 'REJECTED' | 'RESOLVED'; resolutionNotes?: string }
  ): Promise<ApiResponse<{ success: boolean; review: any }>> {
    return apiClient.put(`/api/v1/identity/duplicate-reviews/${encodeURIComponent(reviewId)}`, payload);
  }

  /**
   * Fetch centralized onboarding overview (students, parents, staff, pending activations, duplicate reviews, recovery requests)
   */
  public async getOnboardingOverview(): Promise<ApiResponse<{
    summary: {
      totalStudents: number;
      studentsProvisioned: number;
      studentsMissingLogin: number;
      totalParents: number;
      totalStaff: number;
      staffProvisioned: number;
      staffMissingLogin: number;
      pendingActivationsCount: number;
      pendingDuplicateReviewsCount: number;
      recoveryRequestsCount: number;
    };
    students: any[];
    parents: any[];
    staff: any[];
    pendingActivations: any[];
    duplicateReviews: any[];
    recoveryRequests: any[];
  }>> {
    return apiClient.get('/api/v1/identity/onboarding-overview');
  }

  /**
   * Retry failed or missing login provisioning without duplicating the student or staff record
   */
  public async retryProvisioning(payload: {
    entityType: 'student' | 'staff';
    entityId: string;
  }): Promise<ApiResponse<{
    success: boolean;
    alreadyProvisioned?: boolean;
    account: {
      userId: string;
      username: string;
      publicId?: string | null;
      role: string;
      status: string;
      activationChannel?: string;
    };
  }>> {
    return apiClient.post('/api/v1/identity/provisioning/retry', payload);
  }

  /**
   * Issue a fresh single-use activation handover token for users without email (never returns a plaintext password)
   */
  public async issueHandoverActivation(userId: string): Promise<ApiResponse<{
    success: boolean;
    userId: string;
    username: string;
    role: string;
    activationChannel: string;
    activationToken: string;
    expiresAt: string;
    message: string;
  }>> {
    return apiClient.post(`/api/v1/identity/users/${encodeURIComponent(userId)}/handover-activation`);
  }

  /**
   * Run read-only existing school and account onboarding audit (zero mutations)
   */
  public async getOnboardingAudit(): Promise<ApiResponse<{ readOnly: true; report: any }>> {
    return apiClient.get('/api/v1/identity/onboarding-audit');
  }

  public async getRoles(): Promise<ApiResponse<{ success: boolean; roles: any[] }>> {
    return apiClient.get('/api/v1/identity/roles');
  }

  public async createRoleDefinition(payload: {
    name: string;
    description?: string;
    dataScope?: 'institution' | 'department' | 'class' | 'self';
    permissions: RoleModulePermission[];
  }): Promise<ApiResponse<{ success: boolean; role: any; conflicts: any[] }>> {
    return apiClient.post('/api/v1/identity/roles', payload);
  }

  public async updateRoleDefinition(
    roleId: string,
    payload: { name?: string; description?: string; permissions: RoleModulePermission[] }
  ): Promise<ApiResponse<{ success: boolean; role: any; conflicts: any[] }>> {
    return apiClient.put(`/api/v1/identity/roles/${encodeURIComponent(roleId)}`, payload);
  }

  public async deleteRoleDefinition(roleId: string): Promise<ApiResponse<{ success: boolean; deletedRoleId: string }>> {
    return apiClient.delete(`/api/v1/identity/roles/${encodeURIComponent(roleId)}`);
  }

  public async getEffectivePermissions(userId: string): Promise<ApiResponse<{
    success: boolean;
    user: any;
    source: string;
    hasOverrides: boolean;
    effectivePermissions: RoleModulePermission[];
    conflicts: any[];
  }>> {
    return apiClient.get(`/api/v1/identity/users/${encodeURIComponent(userId)}/effective-permissions`);
  }

  public async bulkAssignPermissions(payload: {
    userIds: string[];
    role?: string;
    permissions: RoleModulePermission[];
  }): Promise<ApiResponse<{ success: boolean; updatedCount: number; updatedIds: string[]; skipped: any[]; conflicts: any[] }>> {
    return apiClient.post('/api/v1/identity/permissions/bulk-assign', payload);
  }
}

export const identityService = new IdentityService();
