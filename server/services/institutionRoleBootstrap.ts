import crypto from 'crypto';
import { db } from '../db/connection';
import { DEFAULT_ROLE_PERMISSIONS } from '../../src/services/permissionService';

const SCHOOL_ROLE_NAMES = Object.keys(DEFAULT_ROLE_PERMISSIONS).filter(role =>
  !['Platform Owner', 'Developer'].includes(role)
);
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

      if (db.engine === 'PostgreSQL') {
        const inserted = await db.query(
          `INSERT INTO roles (id, institution_id, name, description, is_system, is_active, permissions, created_at, updated_at)
           VALUES ($1, $2, $3, $4, TRUE, TRUE, $5::jsonb, NOW(), NOW())
           ON CONFLICT (institution_id, name) DO NOTHING
           RETURNING id`,
          [id, institutionId, roleName, `TEQVERSE default permissions for ${roleName}`, JSON.stringify(permissions)]
        );
        if (inserted.length > 0) rolesCreated += 1;
      } else {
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
  }

  if (db.engine !== 'PostgreSQL' && rolesCreated > 0) db.saveLocalState();
  return { institutions: institutionIds.length, rolesCreated };
}
