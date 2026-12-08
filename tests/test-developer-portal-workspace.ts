import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const dashboard = fs.readFileSync(path.join(process.cwd(), 'src', 'views', 'dashboards', 'DeveloperDashboardView.tsx'), 'utf8');
const routes = fs.readFileSync(path.join(process.cwd(), 'server', 'routes', 'developerCrmRoutes.ts'), 'utf8');
const ownerDashboard = fs.readFileSync(path.join(process.cwd(), 'src', 'views', 'dashboards', 'PlatformOwnerDashboardView.tsx'), 'utf8');
const developerHealthWorkspace = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'DeveloperSystemHealthWorkspace.tsx'), 'utf8');
// Shared aliases used by the consolidated platform-owner/developer acceptance assertions.
const operationsRoutes = routes;
const developerDashboard = dashboard;

assert.ok(dashboard.includes("'/api/developer-crm/me/clients'"), 'Developer portal must load every client school with an active Developer grant');
assert.ok(dashboard.includes('/api/developer-crm/me/clients/${encodeURIComponent(client.id)}/workspace'), 'Opening a workspace must use the server verification endpoint');
assert.ok(dashboard.includes('permissions.includes(item.permission)'), 'Navigation must be rendered from the server-returned platform capability set');
assert.ok(dashboard.includes("!granted.includes('client.view')"), 'Client workspace entry must require the server-returned client.view capability');
assert.ok(dashboard.includes('Recheck access'), 'Portal must expose an access recheck');
assert.ok(routes.includes("router.get('/me/clients/:institutionId/workspace', requireRole('Developer')"), 'Workspace endpoint must be Developer-role guarded');
assert.ok(routes.includes('WHERE i.id=$1 AND i.id<>\'teqverse-platform\''), 'Workspace endpoint must bind the requested institution to the active Developer client directory');
assert.ok(routes.includes('requireActiveDeveloper(req.user!.id)'), 'Workspace endpoint must revalidate the active Developer identity');
assert.ok(routes.includes('d.expires_at IS NULL OR d.expires_at > CURRENT_TIMESTAMP'), 'Developer access must reject expired Developer accounts');
assert.ok(routes.includes('d.expires_at IS NULL OR d.expires_at > CURRENT_TIMESTAMP'), 'Workspace endpoint must reject expired Developer access');
assert.ok(routes.includes("'client.view'"), 'Developer workspace must expose the full platform capability set');
assert.ok(routes.includes('DEVELOPER_CLIENT_WORKSPACE_OPENED'), 'Workspace opening must be audit logged');


assert.ok(routes.includes("'/me/clients/:institutionId/support/requests'"), 'Support list endpoint must exist');
assert.ok(routes.includes("'/me/clients/:institutionId/support/requests/:requestId'"), 'Support detail endpoint must exist');
assert.ok(routes.includes("'/me/clients/:institutionId/support/requests/:requestId/replies'"), 'Support reply endpoint must exist');
assert.ok(routes.includes("'/me/clients/:institutionId/support/requests/:requestId/status'"), 'Support status endpoint must exist');
assert.ok(routes.includes('(req as any).developerClientGrant = { developer_id: rows[0].developer_id, institution_id: institutionId, permissions: grantedPermissions }'), 'Scoped Developer grants must preserve the actual permission set for downstream APIs');
assert.ok(routes.includes('grantedPermissions.includes(permission)'), 'Every Developer API must enforce the actual permission granted for the selected school');
assert.ok(routes.includes('Active Developer access required.'), 'Support detail and mutation routes must validate active Developer access');
assert.ok(routes.includes("createInstitutionBackup(institutionId, req.user!.id, 'PRE_CHANGE')"), 'Developer support mutations must create a pre-change backup');
assert.ok(routes.includes('CLIENT_PERMISSION_DENIED') || routes.includes('DEVELOPER_ACCESS_DENIED'), 'Unauthorized Developer requests must fail closed');
assert.ok(routes.includes("is_internal_remark = FALSE"), 'Developer support detail must not expose internal remarks');
assert.ok(dashboard.includes('<DeveloperSupportWorkspace institutionId={activeClient.client.id} permissions={permissions} />'), 'Support navigation must render the live support workspace');
assert.ok(dashboard.includes('apiClient.post(\u0060\u0024{base}/\u0024{encodeURIComponent(selected.id)}/replies\u0060'), 'Support workspace must submit replies through its scoped endpoint');


assert.ok(routes.includes("import { ensureLicenseSchema } from '../services/licenseAuthority';"), 'Owner overview must ensure the authoritative license schema before reading trial data');
assert.ok(routes.includes('AS active_trials'), 'Owner overview must report active trial count');
assert.ok(routes.includes('AS active_licenses'), 'Owner overview must report active paid license count');
assert.ok(routes.includes('AS expired_or_blocked_licenses'), 'Owner overview must report expired, suspended, and revoked licenses');
assert.ok(routes.includes('AS licenses_expiring_7_days'), 'Owner overview must flag licenses expiring within seven days');
assert.ok(routes.includes('AS license_expires_at'), 'Owner school rows must include the actual license expiry timestamp');
assert.ok(routes.includes('AS license_days_remaining'), 'Owner school rows must include calculated days remaining');
assert.ok(ownerDashboard.includes("label: 'Active 7-day trials'"), 'Owner dashboard must show active trial count');
assert.ok(ownerDashboard.includes("label: 'Expiring in 7 days'"), 'Owner dashboard must show upcoming license expiry count');
assert.ok(ownerDashboard.includes('school.license_status'), 'Owner school table must show each school license/demo state');
assert.ok(ownerDashboard.includes('school.license_expires_at'), 'Owner school table must show each school expiry date');
assert.ok(routes.includes("router.get('/owner/tasks', requirePlatformOwner"), 'Task assignment list must be restricted to Platform Owner');
assert.ok(routes.includes('FROM developer_client_tasks t'), 'Owner task list must read persisted developer tasks');
assert.ok(routes.includes('JOIN platform_developers d ON d.id = t.developer_id'), 'Owner task list must resolve assigned Developer identity');
assert.ok(routes.includes('JOIN institutions i ON i.id = t.institution_id'), 'Owner task list must resolve client school identity');
assert.ok(ownerDashboard.includes("'/api/developer-crm/owner/tasks'"), 'Owner dashboard must load task assignments from the API');
assert.ok(ownerDashboard.includes('const assignDeveloperTask = async'), 'Owner dashboard must provide a task assignment submit handler');
assert.ok(ownerDashboard.includes('institutionId: selectedClient'), 'Owner task assignment must explicitly bind the selected client institution');
assert.ok(ownerDashboard.includes('client.tasks permission'), 'Owner UI must explain the required task permission');
assert.ok(ownerDashboard.includes('Developer task assignment'), 'Owner dashboard must render the assignment workspace');
assert.ok(ownerDashboard.includes('Assign task'), 'Owner dashboard must expose the assignment action');
assert.ok(ownerDashboard.includes('visibleOwnerTasks.map(task'), 'Owner dashboard must render persisted task assignments');
assert.ok(ownerDashboard.includes('taskSearch'), 'Owner task tracker must provide text search');
assert.ok(ownerDashboard.includes('taskStatusFilter'), 'Owner task tracker must filter by status');
assert.ok(ownerDashboard.includes('taskPriorityFilter'), 'Owner task tracker must filter by priority');
assert.ok(ownerDashboard.includes('ownerTaskCounts'), 'Owner task tracker must summarize task progress');
assert.ok(ownerDashboard.includes('visibleOwnerTasks.map(task'), 'Owner task table must render filtered assignments');
assert.ok(ownerDashboard.includes('No tasks match these filters.'), 'Owner task tracker must explain an empty filtered result');
assert.ok(ownerDashboard.includes("label:'Overdue',value:ownerTaskCounts.overdue"), 'Owner task tracker must count overdue unfinished tasks');
assert.ok(ownerDashboard.includes("' · Overdue'"), 'Owner task table must visibly flag overdue unfinished tasks');
assert.ok(routes.includes("router.post('/owner/developers/:developerId/tasks'"), 'Owner must be able to assign developer tasks');
assert.ok(routes.includes("router.get('/me/clients/:institutionId/tasks'"), 'Developer must load tasks for the selected client');
assert.ok(routes.includes("router.patch('/me/clients/:institutionId/tasks/:taskId/status'"), 'Developer must update a task status');
assert.ok(routes.includes('WHERE developer_id = $1 AND institution_id = $2'), 'Task list must be restricted to developer and client');
assert.ok(routes.includes('WHERE id = $1 AND developer_id = $2 AND institution_id = $3'), 'Task update must reject cross-developer and cross-client task IDs');
assert.ok(routes.includes('DEVELOPER_TASK_STATUS_CHANGED'), 'Task status changes must be audited');
assert.ok(dashboard.includes('<DeveloperTaskWorkspace institutionId={activeClient.client.id} />'), 'Tasks navigation must render the live task workspace');
assert.ok(dashboard.includes('/tasks'), 'Task workspace must call its scoped API');
const migration = fs.readFileSync(path.join(process.cwd(), 'server', 'db', 'migrate.ts'), 'utf8');
assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS developer_client_tasks'), 'Task table migration must be additive and idempotent');
assert.ok(migration.includes('idx_developer_client_tasks_scope'), 'Task lookup must have a scope index');

assert.ok(routes.includes("'/me/clients/:institutionId/overview'"), 'Client overview API must be available');
assert.ok(routes.includes("'/me/clients/:institutionId/health'"), 'Client health API must be available');
assert.ok(routes.includes("'/me/clients/:institutionId/logs'"), 'Client logs API must be available');
assert.ok(routes.includes("}, 'client.view');"), 'Overview must require client.view');
assert.ok(routes.includes("}, 'app.health.view');"), 'Health must require app.health.view');
assert.ok(routes.includes("}, 'app.logs.view');"), 'Logs must require app.logs.view');
assert.ok(routes.includes('WHERE institution_id=$1'), 'Operational data queries must scope records to the requested institution');
assert.ok(dashboard.includes('<DeveloperClientOperationalPanel institutionId={activeClient.client.id} section={activeSection} />'), 'Health and logs views must load live client-scoped data');
assert.ok(dashboard.includes('Payloads and sensitive student information are intentionally excluded'), 'Developer logs view must not expose raw sync payloads');


assert.ok(routes.includes("'/me/clients/:institutionId/data-summary'"), 'Developer data summary endpoint must be available');
assert.ok(routes.includes("'/me/clients/:institutionId/data-export/:dataset'"), 'Developer dataset export endpoint must be available');
assert.ok(routes.includes("'/me/clients/:institutionId/data-import/:dataset'"), 'Developer student/staff import endpoint must be available');
assert.ok(routes.includes("}, 'client.data.export');"), 'Developer exports must require an explicit client.data.export grant');
assert.ok(routes.includes("Dataset view permission is required in addition to export permission."), 'Dataset export must also require the corresponding student or staff visibility permission');
assert.ok(routes.includes("students:permissions.includes('client.students.view')"), 'Student counts must be hidden without student visibility permission');
assert.ok(routes.includes("staff:permissions.includes('client.staff.view')"), 'Staff counts must be hidden without staff visibility permission');
assert.ok(routes.includes("!['students','staff'].includes(dataset)"), 'Developer export must be limited to student and staff datasets');
assert.ok(routes.includes("}, 'client.data.import');"), 'Developer imports must require an explicit client.data.import grant');
assert.ok(routes.includes("ON CONFLICT (institution_id,admission_no) DO NOTHING"), 'Student imports must skip duplicate admission numbers without overwriting existing records');
assert.ok(routes.includes("ON CONFLICT (institution_id,emp_id) DO NOTHING"), 'Staff imports must skip duplicate employee IDs without overwriting existing records');
assert.ok(routes.includes("records.length > 500"), 'Developer import batches must be bounded');
assert.ok(routes.includes("DEVELOPER_CLIENT_DATA_IMPORTED"), 'Developer imports must be audited');
assert.ok(dashboard.includes('DeveloperClientDataWorkspace'), 'Developer portal must expose the institution data centre');
assert.ok(dashboard.includes('Export students CSV'), 'Developer portal must expose student CSV export');
assert.ok(dashboard.includes('Export staff CSV'), 'Developer portal must expose staff CSV export');
assert.ok(dashboard.includes('Choose CSV'), 'Developer portal must expose CSV import');

assert.ok(ownerDashboard.includes('DEVELOPER_ACCESS_PROFILES'), 'Platform Owner must have role-based Developer access presets');
assert.ok(ownerDashboard.includes('Select all capabilities'), 'Platform Owner must be able to select all available Developer capabilities');
assert.ok(ownerDashboard.includes('client.data.import'), 'Platform Owner must be able to grant data import separately');
assert.ok(ownerDashboard.includes('client.data.export'), 'Platform Owner must be able to grant data export separately');


assert.ok(routes.includes("'/me/clients/:institutionId/roles'"), 'Developer school role list endpoint must exist');
assert.ok(routes.includes("'/me/clients/:institutionId/roles/:roleId'"), 'Developer school role permission update endpoint must exist');
assert.ok(routes.includes("}, 'client.roles.view');"), 'School role listing must require explicit client.roles.view');
assert.ok(routes.includes("}, 'client.roles.manage');"), 'School role creation and updates must require explicit client.roles.manage');
assert.ok(routes.includes('WHERE id = $2 AND institution_id = $3'), 'Role updates must be tenant-scoped');
assert.ok(routes.includes('normalizeErpRolePermissions'), 'Role permissions must be validated against the ERP permission catalog');
assert.ok(routes.includes('DEVELOPER_CLIENT_ROLE_PERMISSIONS_UPDATED'), 'School role permission changes must be audit logged');
assert.ok(dashboard.includes('DeveloperSchoolRoleWorkspace'), 'Developer portal must render the school role permission console');
assert.ok(dashboard.includes('Save role permissions'), 'Developer portal must expose role permission saving');
assert.ok(dashboard.includes('client.roles.manage'), 'Developer portal must distinguish role read and manage grants');
assert.ok(ownerDashboard.includes("client.roles.view"), 'Platform Owner must be able to grant school role visibility');
assert.ok(ownerDashboard.includes("client.roles.manage"), 'Platform Owner must be able to grant school role management');


assert.ok(routes.includes("'/owner/developers/:developerId/clients/bulk'"), 'Platform Owner must have a bulk client grant endpoint');
assert.ok(routes.includes('CLIENT_GRANTS_BULK_UPDATED'), 'Bulk client grants must be audit logged');
assert.ok(routes.includes('institutionIds.length > 250'), 'Bulk client grant size must be bounded');
assert.ok(routes.includes('await db.withTransaction(async (client: any)'), 'Bulk client grants must be applied transactionally');
assert.ok(ownerDashboard.includes('applyBulkClientGrant'), 'Platform Owner UI must expose bulk client permission assignment');
assert.ok(ownerDashboard.includes('Apply to all'), 'Platform Owner UI must label bulk grant action');
assert.ok(ownerDashboard.includes('Role manager'), 'Platform Owner must have a school role manager grant preset');


assert.ok(routes.includes("'/me/clients/:institutionId/users'"), 'Developer school user list endpoint must exist');
assert.ok(routes.includes("'/me/clients/:institutionId/users/:userId/role'"), 'Developer school user role assignment endpoint must exist');
assert.ok(routes.includes("}, 'client.roles.view');"), 'School user listing must require role visibility grant');
assert.ok(routes.includes("}, 'client.roles.manage');"), 'School user role assignment must require role management grant');
assert.ok(routes.includes('WHERE id = $4 AND institution_id = $5'), 'User role assignment must be tenant-scoped');
assert.ok(routes.includes('SET role_id = $1'), 'User role assignment must persist role_id');
assert.ok(routes.includes("permissions = CASE WHEN $3 = TRUE THEN '[]'::jsonb"), 'User assignment must explicitly support inheriting role permissions by clearing direct overrides');
assert.ok(routes.includes('DEVELOPER_CLIENT_USER_ROLE_ASSIGNED'), 'User role assignment must be audit logged');
assert.ok(dashboard.includes('Assign school users to roles'), 'Developer role console must include school user assignment');
assert.ok(dashboard.includes('use role permissions'), 'Developer must be able to choose role inheritance');
assert.ok(dashboard.includes('Save assignment'), 'Developer must be able to save a user role assignment');
assert.ok(dashboard.includes('client.roles.manage'), 'User role assignment UI must be hidden from read-only grants');


assert.ok(routes.includes("router.get('/me/clients/:institutionId/finance'"), 'Developer must have client finance overview');
assert.ok(routes.includes("router.post('/me/clients/:institutionId/quotations'"), 'Developer must create client quotations');
assert.ok(routes.includes("router.post('/me/clients/:institutionId/payments'"), 'Developer must record client payment references');
assert.ok(routes.includes("router.get('/me/clients/:institutionId/backups'"), 'Developer must inspect client backup history');
assert.ok(routes.includes("router.put('/me/clients/:institutionId/backups/schedule'"), 'Developer must configure automatic backup schedules');
assert.ok(routes.includes("router.post('/me/clients/:institutionId/backups/run'"), 'Developer must trigger full, incremental and pre-change backups');
assert.ok(routes.includes("router.post('/me/clients/:institutionId/backups/:snapshotId/restore'"), 'Developer must restore a tenant backup after explicit confirmation');
assert.ok(routes.includes('createInstitutionBackup(institutionId, req.user!.id, \'PRE_CHANGE\')'), 'Developer client mutations must take pre-change snapshots');
assert.ok(routes.includes('runDueDeveloperBackups'), 'Scheduled tenant backup runner must be available');
assert.ok(routes.includes('aes-256-gcm'), 'Backups must use authenticated AES-256-GCM encryption');
assert.ok(routes.includes('BACKUP_TENANT_MISMATCH'), 'Restore must reject a snapshot from another tenant');
assert.ok(dashboard.includes('DeveloperClientFinanceWorkspace'), 'Developer portal must render finance and quotation management');
assert.ok(dashboard.includes('DeveloperClientBackupWorkspace'), 'Developer portal must render backup and restore management');
assert.ok(dashboard.includes('Save as pending verification'), 'Payment records must default to pending verification');

assert.ok(routes.includes("router.put('/me/clients/:institutionId/quotations/:quotationId/status'"), 'Developer must issue and track quotation status');
assert.ok(routes.includes('db.runWithTenantContext(institutionId, () => next())'), 'Client operations must execute inside the selected institution database context');
assert.ok(routes.includes('retention_days'), 'Backup retention must be configurable and enforced');
assert.ok(routes.includes('DeleteObjectCommand'), 'Expired backup objects must be removed from durable storage');
assert.ok(dashboard.includes('Download PDF'), 'Developer must download client quotation PDFs');

assert.ok(routes.includes('parent_table') && routes.includes('child_table'), 'Backup restore must query PostgreSQL foreign-key dependencies');
assert.ok(routes.includes('restoreOrder'), 'Backup restore must process parent tables before dependent tables');
assert.ok(routes.includes('BACKUP_RESTORE_DEPENDENCY_CYCLE'), 'Backup restore must stop safely when foreign-key cycles prevent a safe parent-first order');
assert.ok(routes.includes('INCREMENTAL_RESTORE_REQUIRES_BASE'), 'Standalone incremental restore must be rejected');
assert.ok(dashboard.includes("String(b.backup_type).toUpperCase()==='INCREMENTAL'"), 'UI must disable standalone incremental restore');


assert.ok(operationsRoutes.includes("router.get('/me/clients/:institutionId/profile'"), 'Developer must read the selected institution profile');
assert.ok(operationsRoutes.includes("router.patch('/me/clients/:institutionId/profile'"), 'Developer must update approved institution profile fields');
assert.ok(operationsRoutes.includes('DEVELOPER_CLIENT_PROFILE_UPDATED'), 'Institution profile changes must be audited');
assert.ok(operationsRoutes.includes("router.get('/me/clients/:institutionId/operations/:area'"), 'Developer must access tenant-scoped operational inventory');
assert.ok(operationsRoutes.includes('DEVELOPER_OPERATION_TABLES'), 'Operational inventory must use an explicit table allowlist');
assert.ok(operationsRoutes.includes('DEVELOPER_SAFE_COLUMN_DENY'), 'Operational inventory must exclude secrets and sensitive document content');
assert.ok(operationsRoutes.includes("router.get('/me/clients/:institutionId/subscription'"), 'Developer must inspect client subscription and demo expiry');
assert.ok(operationsRoutes.includes("router.patch('/me/clients/:institutionId/subscription'"), 'Developer must manage subscription plan, status and renewal expiry');
assert.ok(operationsRoutes.includes("const status = 'PENDING'"), 'Developer payment entries must remain pending until an external provider verifies receipt');
assert.ok(operationsRoutes.includes("router.post('/me/clients/:institutionId/classes'"), 'Developer must create institution classes');
assert.ok(operationsRoutes.includes("router.patch('/me/clients/:institutionId/classes/:classId'"), 'Developer must update institution classes');
assert.ok(operationsRoutes.includes("router.patch('/me/clients/:institutionId/attendance/:attendanceId'"), 'Developer must manage attendance records');
assert.ok(operationsRoutes.includes("router.post('/me/clients/:institutionId/classes'"), 'Developer must create classes');
assert.ok(operationsRoutes.includes("router.patch('/me/clients/:institutionId/classes/:classId'"), 'Developer must update classes');
assert.ok(operationsRoutes.includes('DEVELOPER_ATTENDANCE_UPDATED'), 'Attendance changes must be audited');
assert.ok(operationsRoutes.includes('preChangeBackup'), 'Developer administration writes must retain pre-change backup evidence');
assert.ok(developerDashboard.includes("id: 'administration'"), 'Developer Portal must expose the institution administration workspace');
assert.ok(developerDashboard.includes('DeveloperClientAdministrationWorkspace'), 'Developer Portal must render institution administration');
assert.ok(developerDashboard.includes('School profile'), 'Institution administration must expose school profile management');
assert.ok(developerDashboard.includes('Classes & academics'), 'Institution administration must expose academic records');
assert.ok(developerDashboard.includes('Attendance'), 'Institution administration must expose attendance records');
assert.ok(developerDashboard.includes('Subscription'), 'Institution administration must expose subscription details');
assert.ok(developerDashboard.includes('Save subscription & renewal'), 'Institution administration must expose subscription renewal controls');
assert.ok(developerDashboard.includes('Add class'), 'Institution administration must expose class creation');
assert.ok(developerDashboard.includes('Mark absent'), 'Institution administration must expose attendance updates');
assert.ok(developerDashboard.includes('Documents'), 'Institution administration must expose authorized document metadata');
const workspaceRouteStart = operationsRoutes.indexOf("router.get('/me/clients/:institutionId/workspace'");
const workspaceRouteEnd = operationsRoutes.indexOf("router.get('/owner/overview'", workspaceRouteStart);
const workspaceRoute = operationsRoutes.slice(workspaceRouteStart, workspaceRouteEnd);
assert.ok(workspaceRoute.includes('c.client_code AS code'), 'Workspace response must return the permanent client code');
assert.ok(workspaceRoute.includes('JOIN developer_client_codes c ON c.institution_id=i.id'), 'Workspace query must join the client-code table before selecting c.client_code');

console.log('Developer Portal administration, finance, backup, tenant-isolation and audit contract tests passed');

assert.ok(dashboard.includes('Client directory'), 'Developer Portal must render the redesigned client directory');
assert.ok(dashboard.includes('Open client workspace'), 'Each assigned client row must expose a workspace action');
assert.ok(dashboard.includes('onClick={()=>void openWorkspace(client)}'), 'A client row must open only the workspace belonging to that selected client');
assert.ok(dashboard.includes('client.code'), 'Client rows must display the permanent client code');
assert.ok(dashboard.includes('rounded-3xl border border-sky-400/20'), 'Developer home must use the redesigned operations hero');
assert.ok(dashboard.includes('Assigned schools'), 'Developer home must summarize owner-granted schools');
assert.ok(dashboard.includes('Granted capabilities'), 'Developer home must summarize granted capabilities');
assert.ok(dashboard.includes('No assigned institutions'), 'Client directory must explain when no owner-granted institutions are available');
assert.ok(dashboard.includes('Global client registrations'), 'Developer home must expose the global school onboarding queue');
assert.ok(dashboard.includes('Active grant') && dashboard.includes('Expiring within 30 days') && dashboard.includes('Expired'), 'Institution register must distinguish active, expiring and expired Developer grants');
assert.ok(dashboard.includes('Search institution, client code, city or state'), 'Client directory must provide searchable institution identification');
assert.ok(routes.includes('CREATE TABLE IF NOT EXISTS developer_client_codes'), 'Client codes must be stored in a dedicated table, separate from the institution code');
assert.ok(routes.includes("'TEQ-CL-' || LPAD(nextval('developer_client_code_seq')::text, 6, '0')"), 'Every registered institution must receive a generated permanent client code');
assert.ok(routes.includes('c.client_code AS code'), 'Client list and workspace APIs must return the permanent client code');


const ownerRegistrationRoute = operationsRoutes.slice(operationsRoutes.indexOf("router.get('/owner/registrations'"));
assert.ok(ownerRegistrationRoute.includes("requirePlatformOwner"), 'School registration queue must be Platform Owner only');
assert.ok(ownerRegistrationRoute.includes("router.post('/owner/registrations/:institutionId/review'"), 'Platform Owner must have a server-side approve/reject endpoint');
assert.ok(ownerRegistrationRoute.includes("'pending developer approval'"), 'Registration review must distinguish verified but unapproved schools');
assert.ok(ownerRegistrationRoute.includes("decision === 'approve' ? 'Active' : 'Rejected'"), 'Approval must activate and rejection must block the school administrator account');
assert.ok(ownerRegistrationRoute.includes('SCHOOL_REGISTRATION_APPROVED') && ownerRegistrationRoute.includes('SCHOOL_REGISTRATION_REJECTED'), 'Both approval decisions must create audit records');
assert.ok(ownerRegistrationRoute.includes('reason.length < 5'), 'Rejection must require a meaningful reason');
assert.ok(ownerDashboard.includes("'/api/developer-crm/owner/registrations'"), 'Platform Owner dashboard must load the self-registration queue');
assert.ok(ownerDashboard.includes('reviewRegistration'), 'Platform Owner dashboard must submit registration decisions');
assert.ok(ownerDashboard.includes('New school registration approvals'), 'Platform Owner dashboard must render a dedicated registration approval panel');
assert.ok(ownerDashboard.includes('Pending approval'), 'Registration queue must filter pending requests');
assert.ok(ownerDashboard.includes('Approval activates only the school administrator account'), 'UI must explain that Developer grants are separate from school approval');


assert.ok(operationsRoutes.includes("router.get('/me/registrations', requireRole('Developer')"), 'Active Developers must be able to view the global school registration directory');
assert.ok(operationsRoutes.includes("router.post('/me/registrations/:institutionId/review', requireRole('Developer')"), 'Active Developers must be able to approve or reject verified school registrations');
assert.ok(operationsRoutes.includes("router.post('/me/registrations/:institutionId/grant-access', requireRole('Developer')"), 'Developers must be able to grant access to already-approved schools');
assert.ok(operationsRoutes.includes('requireActiveDeveloper(req.user!.id)'), 'Global registration APIs must validate active Developer status server-side');
assert.ok(operationsRoutes.includes('DEVELOPER_SCHOOL_REGISTRATION_APPROVED') && operationsRoutes.includes('DEVELOPER_SCHOOL_REGISTRATION_REJECTED'), 'Developer registration decisions must be audit logged');
assert.ok(operationsRoutes.includes('DEVELOPER_FULL_CLIENT_ACCESS_GRANTED'), 'Full client grants must be audit logged');
assert.ok(operationsRoutes.includes('fullDeveloperGrant:decision===\'approve\''), 'School approval must record that a full Developer grant was created');
assert.ok(developerDashboard.includes("'/api/developer-crm/me/registrations'"), 'Developer dashboard must load all school registrations');
assert.ok(developerDashboard.includes('Global client registrations'), 'Developer dashboard must render global school registration management');
assert.ok(developerDashboard.includes('Approve & grant'), 'Developer must approve a pending school and grant client operations access');
assert.ok(developerDashboard.includes('Grant full access'), 'Developer must grant access to an already-approved school');
assert.ok(developerDashboard.includes('Pending review') && developerDashboard.includes('Rejected schools'), 'Global registration panel must distinguish pending, approved and rejected schools');
assert.ok(developerDashboard.includes('reviewSchoolRegistration'), 'Developer dashboard must submit approval and rejection decisions');
assert.ok(developerDashboard.includes('grantExistingSchoolAccess'), 'Developer dashboard must support granting an existing approved school');


assert.ok(operationsRoutes.includes("router.get('/me/clients/:institutionId/monitoring', requireRole('Developer')"), 'Developer monitoring endpoint must be available for the selected client');
assert.ok(operationsRoutes.includes("}, 'app.health.view');"), 'Client monitoring must require the app health permission after server-side grant validation');
assert.ok(operationsRoutes.includes('db.queryWithTenantContext(institutionId'), 'Developer monitoring reads must use the selected institution tenant context');
assert.ok(operationsRoutes.includes('DEVELOPER_CLIENT_MONITORING_VIEWED'), 'Developer monitoring views must be audit logged');
assert.ok(operationsRoutes.includes('presence_status'), 'Monitoring must expose per-staff and per-account presence classifications');
assert.ok(operationsRoutes.includes('activeSessions'), 'Monitoring must distinguish active login sessions from actual online presence');
assert.ok(developerDashboard.includes("id: 'monitoring', label: 'Client & staff monitoring'"), 'Developer workspace must expose client and staff monitoring navigation');
assert.ok(developerDashboard.includes("activeSection === 'monitoring' && <DeveloperClientMonitoringWorkspace"), 'Monitoring navigation must render the monitoring workspace');
assert.ok(developerDashboard.includes('/monitoring'), 'Monitoring UI must call the selected-client monitoring API');
assert.ok(developerDashboard.includes('Recent user activity timeline'), 'Monitoring UI must show the client user activity timeline');
assert.ok(developerDashboard.includes('Staff directory · live activity'), 'Monitoring UI must show per-staff presence and login history');
assert.ok(developerDashboard.includes('Sync activity · last 24 hours'), 'Monitoring UI must graph recent client sync activity');


assert.ok(operationsRoutes.includes("router.get('/me/clients/:institutionId/diagnostics', requireRole('Developer')"), 'Developer diagnostics endpoint must be Developer-role guarded');
assert.ok(operationsRoutes.includes("}, 'app.logs.view');"), 'Developer diagnostics must require the selected-client application logs permission');
assert.ok(operationsRoutes.includes("DEVELOPER_CLIENT_DIAGNOSTICS_VIEWED"), 'Developer diagnostics access must be audit logged');
assert.ok(operationsRoutes.includes('db.queryWithTenantContext(institutionId'), 'Developer diagnostics queries must use selected-client tenant context');
assert.ok(operationsRoutes.includes('FROM sync_operations_log WHERE institution_id=$1'), 'Diagnostics must scope sync operation metrics to the selected institution');
assert.ok(operationsRoutes.includes('FROM sync_conflicts WHERE institution_id=$1'), 'Diagnostics must list only the selected institution sync conflicts');
assert.ok(operationsRoutes.includes('FROM service_requests WHERE institution_id=$1'), 'Developer client reports must be institution scoped');
assert.ok(operationsRoutes.includes('hourlyTrend:trendRows'), 'Diagnostics API must return hourly operational trend data');
assert.ok(operationsRoutes.includes('failures, conflicts, reports'), 'Diagnostics API must return technical failures, sync conflicts and client reports');
assert.ok(developerDashboard.includes("id: 'diagnostics', label: 'Diagnostics & client reports'"), 'Developer navigation must expose diagnostics and client reports');
assert.ok(developerDashboard.includes('<DeveloperClientDiagnosticsWorkspace institutionId={activeClient.client.id} />'), 'Developer dashboard must render the selected-client diagnostics workspace');
assert.ok(developerDashboard.includes('/diagnostics'), 'Diagnostics workspace must load its selected-client API');
assert.ok(developerDashboard.includes('Sync activity & failure trend · last 24 hours'), 'Diagnostics workspace must render the 24-hour graphical trend');
assert.ok(developerDashboard.includes('Recent technical failures'), 'Diagnostics workspace must show recent sync failures');
assert.ok(developerDashboard.includes('Sync conflict register'), 'Diagnostics workspace must show sync conflicts');
assert.ok(developerDashboard.includes('School service requests & client reports'), 'Diagnostics workspace must show client reports');


// Developer client directory is an institution operations register, not a card grid.
assert.ok(developerDashboard.includes('Institution operations register'), 'Developer directory must render the institution operations register');
assert.ok(developerDashboard.includes('min-w-[1260px]'), 'Institution register must use a readable full-width data table');
assert.ok(developerDashboard.includes('Institution timeline'), 'Institution register must show a lifecycle timeline column');
assert.ok(developerDashboard.includes('Institution created'), 'Institution timeline must include the creation event');
assert.ok(developerDashboard.includes('Last device heartbeat'), 'Institution timeline must show the last authenticated heartbeat');
assert.ok(developerDashboard.includes('Grant expiry'), 'Institution timeline must show Developer grant expiry');
assert.ok(operationsRoutes.includes('created_at:row.created_at'), 'Command-center API must return the institution creation timestamp');
assert.ok(operationsRoutes.includes('i.created_at,c.client_code'), 'Command-center query must select the institution creation timestamp');
assert.ok(developerDashboard.includes('Sort: Recent activity'), 'Institution register must support sorting by recent activity');
assert.ok(developerDashboard.includes('Sort: Most students'), 'Institution register must support sorting by student count');
assert.ok(developerDashboard.includes("setExpandedClientId(expanded?null:client.id)"), 'Institution rows must expand to show additional attributes');
assert.ok(developerDashboard.includes('Granted capabilities'), 'Expanded institution details must show granted capabilities');
assert.ok(developerDashboard.includes('Last authenticated heartbeat'), 'Expanded institution details must show its last activity timestamp');


// Developer client lifecycle controls: edit details, activate/deactivate access, and safely remove a grant.
assert.ok(operationsRoutes.includes("router.put('/me/clients/:institutionId'"), 'Developer must have a server-side client details update endpoint');
assert.ok(operationsRoutes.includes("router.patch('/me/clients/:institutionId/status'"), 'Developer must have a server-side activate/deactivate endpoint');
assert.ok(operationsRoutes.includes("router.delete('/me/clients/:institutionId'"), 'Developer must have a server-side remove-client-grant endpoint');
assert.ok(operationsRoutes.includes('DEVELOPER_CLIENT_DETAILS_UPDATED'), 'Client detail updates must be audit logged');
assert.ok(operationsRoutes.includes('DEVELOPER_CLIENT_ACTIVATED') && operationsRoutes.includes('DEVELOPER_CLIENT_DEACTIVATED'), 'Client activation state changes must be audit logged');
assert.ok(operationsRoutes.includes('DEVELOPER_CLIENT_REMOVED'), 'Client grant removal must be audit logged');
assert.ok(operationsRoutes.includes('institution_data_preserved:true'), 'Removing a client must preserve school data and accounts');
assert.ok(operationsRoutes.includes('g.is_active,') && operationsRoutes.includes('is_active:row.is_active===true'), 'Directory API must include inactive grants so they can be reactivated');
assert.ok(developerDashboard.includes('saveClientEdit'), 'Developer directory must support editing institution details');
assert.ok(developerDashboard.includes('setClientActive'), 'Developer directory must support activating and deactivating client access');
assert.ok(developerDashboard.includes('removeClientGrant'), 'Developer directory must support removing a client grant');
assert.ok(developerDashboard.includes("client.is_active===false?'Activate':'Deactivate'"), 'Inactive client rows must expose an Activate action');
assert.ok(developerDashboard.includes('Institution data was preserved'), 'Client removal must clearly communicate that institution data is preserved');

// Client management and platform analytics must be visible in the institution register.
assert.ok(developerDashboard.includes("onClick={()=>beginClientEdit(client)}"), 'Each client row must expose Edit');
assert.ok(developerDashboard.includes("client.is_active===false?'Activate':'Deactivate'"), 'Each client row must expose activate/deactivate');
assert.ok(developerDashboard.includes('removeClientGrant(client.id)'), 'Each client row must expose safe removal');
assert.ok(developerDashboard.includes('days remaining'), 'Grant expiry must include a days-remaining countdown');
assert.ok(developerDashboard.includes('Institution connectivity'), 'Directory must graph online/offline/never-synced institutions');
assert.ok(developerDashboard.includes('Institution-wise student comparison'), 'Directory must graph institution-wise student totals');
assert.ok(operationsRoutes.includes('g.is_active') && operationsRoutes.includes('is_active:row.is_active===true'), 'Inactive grants must remain visible for reactivation');

assert.ok(developerDashboard.includes('Developer modules'), 'Developer home must expose a clear module sidebar');
assert.ok(developerDashboard.includes('id="live-presence"'), 'Sidebar must navigate to live people');
assert.ok(developerDashboard.includes("id:'expiry-renewals'"), 'Sidebar must navigate to expiry and renewal reporting');
assert.ok(developerDashboard.includes('Expiry & renewals'), 'Developer home must expose the expiry and renewals workspace');
assert.ok(developerDashboard.includes('Joined</th>'), 'Expiry register must show institution joining date');
assert.ok(developerDashboard.includes('Developer access expiry'), 'Expiry register must show Developer access expiry date');
assert.ok(developerDashboard.includes('Pending integration'), 'Developer home must disclose pending module integrations');
assert.ok(developerDashboard.includes('Module implementation status'), 'Developer home must expose pending implementation status');
assert.ok(operationsRoutes.includes('i.created_at,c.client_code'), 'Command-center API must label institution registration date as joined date');

// Platform health diagnostics, client visibility and renewal date management.
const systemHealthWorkspace = fs.readFileSync('src/components/DeveloperSystemHealthWorkspace.tsx','utf8');
const licenseWorkspace = fs.readFileSync('src/components/DeveloperLicenseWorkspace.tsx','utf8');
assert.ok(developerDashboard.includes('DeveloperSystemHealthWorkspace'), 'Developer System Health module must mount the diagnostics workspace');
assert.ok(systemHealthWorkspace.includes('/platform-health'), 'System Health must load live selected-client platform health');
assert.ok(systemHealthWorkspace.includes('/application-errors?limit=25&page='), 'System Health must request application telemetry using server-side pagination');
assert.ok(systemHealthWorkspace.includes('logTotal'), 'System Health must display the server-reported total log count');
assert.ok(systemHealthWorkspace.includes('/logs?limit=100'), 'System Health must show recent backend sync logs');
assert.ok(systemHealthWorkspace.includes('Hostinger application runtime'), 'System Health must show Hostinger application runtime status');
assert.ok(systemHealthWorkspace.includes('Neon database'), 'System Health must show PostgreSQL database metrics');
assert.ok(systemHealthWorkspace.includes('Control-panel deployment/build logs: not connected'), 'System Health must clearly disclose unavailable Hostinger control-panel log integration');
assert.ok(operationsRoutes.includes("router.get('/me/clients/:institutionId/application-errors'"), 'Application error history endpoint must exist');
assert.ok(operationsRoutes.includes("LIMIT $7 OFFSET $8"), 'Application error history must use server-side pagination');
assert.ok(operationsRoutes.includes("COUNT(*)::int AS total FROM developer_application_errors WHERE institution_id=$1"), 'Application error history must return a server-side total count');
assert.ok(operationsRoutes.includes("req.query.from") && operationsRoutes.includes("req.query.to"), 'Application error history must support date-range retrieval');
assert.ok(operationsRoutes.includes("CONCAT_WS(' ',message,route,error_code,source,method,status_code::text)"), 'Application error history must filter searches on the server');
assert.ok(operationsRoutes.includes("router.get('/me/clients/:institutionId/platform-health'"), 'Platform health endpoint must exist');
assert.ok(operationsRoutes.includes("},'app.logs.view');") || operationsRoutes.includes("}, 'app.logs.view');"), 'Platform health must require application log permission');
assert.ok(operationsRoutes.includes('pg_database_size(current_database())'), 'Platform health must expose PostgreSQL database size');
assert.ok(operationsRoutes.includes('process.memoryUsage()'), 'Platform health must expose backend process memory metrics');
assert.ok(operationsRoutes.includes('g.is_active,i.created_at,l.expires_at AS subscription_expires_at'), 'Client directory must include inactive grants and subscription expiry');
assert.ok(developerDashboard.includes('subscription_expires_at'), 'Expiry register must display school subscription expiry separately');
assert.ok(licenseWorkspace.includes('saveExpiryDate'), 'School license workspace must allow editing subscription expiry date');
assert.ok(licenseWorkspace.includes('/subscription'), 'Subscription expiry edits must use the audited subscription API');
assert.ok(licenseWorkspace.includes('Developer access grant dates remain controlled by the Platform Owner'), 'Subscription expiry editor must distinguish Developer grant expiry');


// Client workspace authorization: read-only grants cannot edit profiles or administer access.
assert.ok(operationsRoutes.includes("hasDeveloperClientPermission(req.user!.id,institutionId,'client.profile.manage')"), 'Institution profile edits must require the explicit profile-management permission');
assert.ok(operationsRoutes.includes("hasDeveloperClientPermission(req.user!.id,institutionId,'client.grants.manage')"), 'Client grant activation/deactivation must require explicit grant-administration permission');
assert.ok(operationsRoutes.includes("g.is_active=TRUE"), 'Opening a client workspace must reject inactive grants');
assert.ok(operationsRoutes.includes("requiredPermission:'client.profile.manage'"), 'Profile permission denial must identify the missing permission');
assert.ok(operationsRoutes.includes("requiredPermission:'client.grants.manage'"), 'Grant administration denial must identify the missing permission');
assert.ok(developerDashboard.includes("'client.profile.manage'"), 'Client directory must understand profile-management permission');
assert.ok(developerDashboard.includes("'client.grants.manage'"), 'Client directory must understand grant-administration permission');
assert.ok(developerDashboard.includes('canEditProfile&&'), 'Profile edit action must be hidden without profile-management permission');
assert.ok(developerDashboard.includes('canManageGrant&&'), 'Grant administration actions must be hidden without grant-management permission');


// Expiry register must open the existing tenant-scoped subscription editor directly.
assert.ok(developerDashboard.includes('Edit subscription expiry'), 'Expiry register must expose a direct subscription expiry edit action');
assert.ok(developerDashboard.includes("setAdminInitialArea('subscription')"), 'Expiry edit action must open the subscription editor');
assert.ok(developerDashboard.includes("initialArea={adminInitialArea}"), 'Institution administration must accept the requested initial section');
assert.ok(developerDashboard.includes("area==='subscription'?'Edit the school subscription expiry date."), 'Subscription editor must clarify which expiry is being changed');
assert.ok(developerDashboard.includes("expiresAt:subExpires?new Date(subExpires+'T23:59:59').toISOString():null"), 'Subscription editor must submit the selected expiry date');


// Developer application log console: searchable filters, time windows, paging, CSV export and audited resolution.
assert.ok(developerHealthWorkspace.includes('sourceFilter'), 'Application log console must filter by telemetry source');
assert.ok(developerHealthWorkspace.includes('timeRange'), 'Application log console must filter by time range');
assert.ok(developerHealthWorkspace.includes('pagedErrors'), 'Application log console must paginate loaded error records');
assert.ok(developerHealthWorkspace.includes('Export CSV'), 'Application log console must export the currently filtered records');
assert.ok(developerHealthWorkspace.includes('resolveError'), 'Application log console must support resolving errors');
assert.ok(developerHealthWorkspace.includes('resolutionNote.trim().length<5'), 'Error resolution must require a meaningful resolution note');
assert.ok(operationsRoutes.includes("router.patch('/me/clients/:institutionId/application-errors/:errorId/resolve'"), 'Error resolution must use the tenant-scoped audited API');
assert.ok(developerHealthWorkspace.includes('Last 24 hours') && developerHealthWorkspace.includes('Last 7 days') && developerHealthWorkspace.includes('Last 30 days'), 'Application log console must offer practical time filters');


// Date-filtered sync analytics must distinguish recognized outcomes and tenant-scoped conflicts.
assert.ok(operationsRoutes.includes('INVALID_DIAGNOSTICS_DATE_RANGE'), 'Diagnostics must reject invalid or excessive date ranges');
assert.ok(operationsRoutes.includes("'success','succeeded','completed','processed','synced','done'"), 'Diagnostics must count only explicitly recognized successful sync statuses');
assert.ok(operationsRoutes.includes('AS successes'), 'Diagnostics trend must expose successful operation counts');
assert.ok(operationsRoutes.includes('AS failures'), 'Diagnostics trend must expose failed operation counts');
assert.ok(operationsRoutes.includes('AS conflicts'), 'Diagnostics trend must expose conflict counts');
assert.ok(operationsRoutes.includes('dateRange:{ from:rangeStart, to:rangeEnd }'), 'Diagnostics response must return the applied date range');
assert.ok(operationsRoutes.includes('created_at >= $2::timestamptz AND created_at < $3::timestamptz'), 'Conflict analytics must use the selected date range');


// Developer reports workspace: selected date range, outcome series and CSV export.
assert.ok(developerDashboard.includes('type="datetime-local"'), 'Developer reports must provide date and time range controls');
assert.ok(developerDashboard.includes('Apply date range'), 'Developer reports must provide an explicit date-range action');
assert.ok(developerDashboard.includes('Maximum 90 days'), 'Developer reports must disclose the 90-day range limit');
assert.ok(developerDashboard.includes('Recognized successes'), 'Developer reports must show explicitly recognized successful sync operations');
assert.ok(developerDashboard.includes('Selected range outcomes & conflict trend'), 'Developer reports must show sync outcome and conflict trends for the selected range');
assert.ok(developerDashboard.includes('Sync activity & failure trend · last 24 hours'), 'Developer reports must retain the recognizable diagnostics trend heading');
assert.ok(developerDashboard.includes('appliedRange'), 'Date edits must not fetch reports until Apply date range is selected');
assert.ok(developerDashboard.includes('setInterval(()=>void load(true),60000)'), 'Diagnostics must continue refreshing the selected range every 60 seconds');
assert.ok(developerDashboard.includes('Export CSV'), 'Developer reports must provide CSV export');
assert.ok(developerDashboard.includes("['Bucket','Operations','Successes','Failures','Conflicts']"), 'CSV export must include all hourly outcome series');
assert.ok(operationsRoutes.includes("AND processed_at >= $2::timestamptz AND processed_at < $3::timestamptz"), 'Diagnostic failure details must respect the selected date range');
assert.ok(operationsRoutes.includes("FROM sync_conflicts WHERE institution_id=$1 AND created_at >= $2::timestamptz AND created_at < $3::timestamptz"), 'Diagnostic conflict totals must respect the selected date range');
