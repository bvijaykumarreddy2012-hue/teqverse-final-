import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const routes = fs.readFileSync(path.join(root, 'server/routes/developerCrmRoutes.ts'), 'utf8');
const reporter = fs.readFileSync(path.join(root, 'src/services/errorTelemetry.ts'), 'utf8');
const boundary = fs.readFileSync(path.join(root, 'src/components/ErrorBoundary.tsx'), 'utf8');
const main = fs.readFileSync(path.join(root, 'src/main.tsx'), 'utf8');
const dashboard = fs.readFileSync(path.join(root, 'src/views/dashboards/DeveloperDashboardView.tsx'), 'utf8');

assert.ok(routes.includes("router.post('/telemetry/errors', authenticateToken"), 'Error ingestion must require an authenticated session');
assert.ok(routes.includes("req.user?.institutionId"), 'Tenant identity must come from the authenticated user');
assert.ok(routes.includes('developer_application_errors'), 'Application error history must be persisted');
assert.ok(routes.includes("router.get('/me/clients/:institutionId/application-errors', requireRole('Developer')"), 'Developer error history endpoint must require Developer role');
assert.ok(routes.includes("}, 'app.logs.view');"), 'Developer error history must require app.logs.view permission');
assert.ok(routes.includes("INTERVAL '1 minute'"), 'Error ingestion must be rate limited');
assert.ok(routes.includes('ORDER BY created_at DESC LIMIT $7 OFFSET $8'), 'Error history must be bounded, newest-first and server-paginated');
assert.ok(routes.includes('COUNT(*)::int AS total FROM developer_application_errors WHERE institution_id=$1'), 'Error history must report the complete matching record count');
assert.ok(reporter.includes('Authorization: \'Bearer \' + token'), 'Client telemetry must send the authenticated session token');
assert.ok(reporter.includes('split(\'?\')[0]'), 'Client telemetry must remove URL query strings');
assert.ok(boundary.includes("source: 'error_boundary'"), 'React error boundaries must report component crashes');
assert.ok(main.includes("source: 'window_error'") && main.includes("source: 'unhandled_rejection'"), 'Global browser errors and unhandled rejections must be reported');
assert.ok(dashboard.includes('/application-errors?limit=50'), 'Developer diagnostics must load application error history');
assert.ok(dashboard.includes('Application errors · frontend & API'), 'Developer diagnostics must display frontend and API errors');
assert.ok(routes.includes("router.patch('/me/clients/:institutionId/application-errors/:errorId/resolve', requireRole('Developer')"), 'Only a Developer may resolve a client application error');
assert.ok(routes.includes("}, 'app.logs.view');"), 'Application error resolution must require the diagnostics permission');
assert.ok(routes.includes('DEVELOPER_APPLICATION_ERROR_RESOLVED'), 'Application error resolution must create an audit event');
assert.ok(routes.includes('resolutionNote'), 'Application error resolution must require and persist a resolution note');
assert.ok(dashboard.includes('Mark resolved'), 'Developer diagnostics must provide an application error resolution action');
assert.ok(dashboard.includes('resolution_note'), 'Developer diagnostics must display the recorded resolution note');
assert.ok(reporter.includes(String.raw`replace(/Bearer\s+`), 'Browser telemetry must redact bearer tokens using a whitespace matcher');
assert.ok(reporter.includes(String.raw`replace(/eyJ[A-Za-z0-9_-]{10,}\.`), 'Browser telemetry must redact JWT-shaped secrets');

console.log('Application error telemetry contract: 22 assertions passed');
