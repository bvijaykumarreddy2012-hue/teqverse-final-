import crypto from 'crypto';
import { db } from '../db/connection';
import { DEFAULT_ROLE_PERMISSIONS } from '../../src/services/permissionService';

// Only four school-scoped roles are provisioned. Developer is a separate
// platform identity and is never inserted into a school's roles table.
export const CANONICAL_SCHOOL_ROLES = [
  'School Admin',
  'Principal',
  'Teacher',
  'Parent'
] as const;
const SCHOOL_ROLE_NAMES = [...CANONICAL_SCHOOL_ROLES];
const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'print'];

/**
 * Ensure every institution has its own system role definitions.
 * Existing custom/system role permissions are never overwritten.
 */
export async function ensureInstitutionRoles(targetInstitutionId?: string): Promise<{ institutions: number; rolesCreated: number }> {
  let institutionIds: string[] = [];
  if (targetInstitutionId) {
    institutionIds = [String(targetInstitutionId)];
  } else if (db.engine === 'PostgreSQL') {
    const rows = await db.query('SELECT id FROM institutions ORDER BY id');
    institutionIds = rows.map((row: any) => String(row.id)).filter(Boolean);
  } else {
    const state = db.getLocalState();
    institutionIds = Array.from(new Set((state.institutions || [])
      .map((row: any) => String(row.id || ''))
      .filter(Boolean)));
  }

  let rolesCreated = 0;

  if (db.engine === 'PostgreSQL') {
    // Bootstrap all institution/role defaults in one database round trip.
    // The previous nested loop performed one INSERT per role per institution,
    // adding substantial latency to every Hostinger cold start.
    const values: unknown[] = [];
    const tuples: string[] = [];
    for (const institutionId of institutionIds) {
      for (const roleName of SCHOOL_ROLE_NAMES) {
        const roleMatrix = DEFAULT_ROLE_PERMISSIONS[roleName] || {};
        const permissions = Object.entries(roleMatrix).flatMap(([module, actions]) => {
          if (!Array.isArray(actions)) return [];
          const entry: Record<string, boolean | string> = { module };
          for (const action of ACTIONS) entry[action] = actions.includes(action);
          return [entry];
        });
        const id = `role-${crypto.createHash('sha256').update(`${institutionId}: ${roleName}`).digest('hex').slice(0, 32)}`;
        const offset = values.length;
        values.push(id, institutionId, roleName, `TEQVERSE default permissions for ${roleName}`, JSON.stringify(permissions));
        tuples.push(`($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, TRUE, TRUE, $${offset + 5}::jsonb, NOW(), NOW())`);
      }
    }

    if (tuples.length > 0) {
      const inserted = await db.query(
        `INSERT INTO roles (id, institution_id, name, description, is_system, is_active, permissions, created_at, updated_at)
         VALUES ${tuples.join(', ')}
         ON CONFLICT (institution_id, name) DO NOTHING
         RETURNING id`,
        values
      );
      rolesCreated = inserted.length;
    }
    return { institutions: institutionIds.length, rolesCreated };
  }

  // Local/offline persistence retains its existing per-institution behavior.
  for (const institutionId of institutionIds) {
    for (const roleName of SCHOOL_ROLE_NAMES) {
      const roleMatrix = DEFAULT_ROLE_PERMISSIONS[roleName] || {};
      const permissions = Object.entries(roleMatrix).flatMap(([module, actions]) => {
        if (!Array.isArray(actions)) return [];
        const entry: Record<string, boolean | string> = { module };
        for (const action of ACTIONS) entry[action] = actions.includes(action);
        return [entry];
      });
      const id = `role-${crypto.createHash('sha256').update(`${institutionId}: ${roleName}`).digest('hex').slice(0, 32)}`;
      const state = db.getLocalState();
      if (!state.roles) state.roles = [];
      const exists = state.roles.some((role: any) =>
        String(role.institution_id || role.institutionId || '') === institutionId &&
        String(role.name || '').toLowerCase() === roleName.toLowerCase()
      );
      if (!exists) {
        state.roles.push({
          id,
          institution_id: institutionId,
          name: roleName,
          description: `TEQVERSE default permissions for ${roleName}`,
          is_system: true,
          is_active: true,
          permissions,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
        rolesCreated += 1;
      }
    }
  }

  if (rolesCreated > 0) db.saveLocalState();
  return { institutions: institutionIds.length, rolesCreated };
}
