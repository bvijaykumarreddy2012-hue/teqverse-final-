import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const auth = fs.readFileSync(path.join(process.cwd(), 'server', 'middleware', 'auth.ts'), 'utf8');
const routes = fs.readFileSync(path.join(process.cwd(), 'server', 'routes', 'developerCrmRoutes.ts'), 'utf8');
const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8');

assert.ok(auth.includes('TEQVERSE_PLATFORM_OWNER_USER_ID'), 'Dual-role owner must be explicitly configured by immutable user ID');
assert.ok(auth.includes("role === 'platform owner'"), 'Only the configured owner identity receives platform-owner role override');
assert.ok(auth.includes("allowed.includes('developer')"), 'Configured master account must retain Developer API capability');
assert.ok(auth.includes('TEQVERSE_PLATFORM_OWNER_INSTITUTION_ID'), 'Owner identity must be constrained to its platform institution');
assert.ok(routes.includes('TEQVERSE_PLATFORM_OWNER_USER_ID'), 'Owner API middleware must verify configured master identity');
assert.ok(routes.includes("req.user.role || '').toLowerCase() !== 'platform owner'"), 'Owner APIs must require the platform-owner identity');
assert.ok(routes.includes("router.get('/me/clients', requireRole('Developer')"), 'Developer client workspace must remain role-guarded');
assert.ok(app.indexOf("if (currentRole === 'Platform Owner')") < app.indexOf("if (currentRole === 'Developer')"), 'Master account must route to combined owner console');
assert.ok(!auth.includes("UPDATE users SET role = 'Platform Owner'"), 'Implementation must not mutate school-level role data');

console.log('Dual-role platform master contract tests: 9 passed, 0 failed');
