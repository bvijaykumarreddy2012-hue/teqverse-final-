import crypto from 'crypto';
import { Router, Response } from 'express';
import { db } from '../db/connection';
import { LocalPersistence } from '../db/localPersistence';
import { AuthenticatedRequest, authenticateToken } from '../middleware/auth';

const router = Router();

const VALID_CATEGORIES = ['Electrical', 'Plumbing', 'Civil', 'IT & Lab', 'Furniture', 'HVAC', 'Safety', 'Transport Yard', 'Other'];
const VALID_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
const VALID_STATUSES = ['Open', 'Assigned', 'In Progress', 'Pending Approval', 'Resolved', 'Closed', 'Cancelled'];

const canManageMaintenance = (user: NonNullable<AuthenticatedRequest['user']>): boolean => {
  const role = String(user.role || '').trim().toLowerCase();
  if (['super admin', 'platform owner', 'school admin', 'principal', 'vice principal', 'administrative officer', 'operations manager'].includes(role)) {
    return true;
  }
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.some((p: any) => ['utilities', 'maintenance', 'inventory'].includes(String(p?.module || '').toLowerCase()) && (p?.edit || p?.manage || p?.approve));
};

const canApproveCost = (user: NonNullable<AuthenticatedRequest['user']>): boolean => {
  const role = String(user.role || '').trim().toLowerCase();
  if (['super admin', 'platform owner', 'school admin', 'principal'].includes(role)) return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.some((p: any) => ['utilities', 'maintenance'].includes(String(p?.module || '').toLowerCase()) && p?.approve);
};

async function writeMaintenanceAudit(
  institutionId: string,
  user: NonNullable<AuthenticatedRequest['user']>,
  action: string,
  details: string
) {
  const id = `audit-${crypto.randomUUID()}`;
  const ts = new Date().toISOString();
  if (db.engine === 'PostgreSQL') {
    await db.query(
      `INSERT INTO audit_logs (id, institution_id, action, category, actor_id, actor_name, actor_role, details, timestamp)
       VALUES ($1,$2,$3,'CAMPUS',$4,$5,$6,$7,NOW())`,
      [id, institutionId, action, user.id, user.fullName || user.username, user.role, details]
    ).catch(() => {});
  } else {
    const state = LocalPersistence.readState();
    state.audit_logs = state.audit_logs || [];
    state.audit_logs.unshift({
      id,
      institution_id: institutionId,
      action,
      category: 'CAMPUS',
      actor_id: user.id,
      actor_name: user.fullName || user.username,
      actor_role: user.role,
      details,
      timestamp: ts
    });
    LocalPersistence.writeState(state);
  }
}

function mapRow(r: any) {
  const parseJson = (v: any, fallback: any) => {
    if (Array.isArray(v) || (v && typeof v === 'object')) return v;
    if (typeof v === 'string') {
      try { return JSON.parse(v); } catch { return fallback; }
    }
    return fallback;
  };
  return {
    id: r.id,
    institutionId: r.institution_id,
    ticketNo: r.ticket_no,
    assetOrFacility: r.asset_or_facility,
    category: r.category,
    description: r.description,
    priority: r.priority,
    reportedById: r.reported_by_id,
    reportedByName: r.reported_by_name,
    assignedStaffId: r.assigned_staff_id || null,
    assignedStaffName: r.assigned_staff_name || null,
    status: r.status,
    dueDate: r.due_date ? String(r.due_date).slice(0, 10) : null,
    resolutionNotes: r.resolution_notes || '',
    attachments: parseJson(r.attachments, []),
    estimatedCost: Number(r.estimated_cost || 0),
    approvedCost: r.approved_cost !== null && r.approved_cost !== undefined ? Number(r.approved_cost) : null,
    costApprovedBy: r.cost_approved_by || null,
    costApprovedAt: r.cost_approved_at || null,
    auditHistory: parseJson(r.audit_history, []),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

// ============================================================================
// 1. LIST MAINTENANCE REQUESTS & KPI SUMMARY
// ============================================================================
router.get('/', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const statusFilter = typeof req.query.status === 'string' && req.query.status !== 'All' ? req.query.status : null;
  const priorityFilter = typeof req.query.priority === 'string' && req.query.priority !== 'All' ? req.query.priority : null;
  const categoryFilter = typeof req.query.category === 'string' && req.query.category !== 'All' ? req.query.category : null;
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  try {
    let rows: any[] = [];
    if (db.engine === 'PostgreSQL') {
      rows = await db.query(
        'SELECT * FROM maintenance_requests WHERE institution_id = $1 ORDER BY created_at DESC',
        [user.institutionId]
      );
    } else {
      const state = LocalPersistence.readState();
      rows = (state.maintenance_requests || []).filter((r: any) => r.institution_id === user.institutionId);
      rows.sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    }

    const allMapped = rows.map(mapRow);
    const filtered = allMapped.filter((item) => {
      if (statusFilter && item.status !== statusFilter) return false;
      if (priorityFilter && item.priority !== priorityFilter) return false;
      if (categoryFilter && item.category !== categoryFilter) return false;
      if (search) {
        const hay = `${item.ticketNo} ${item.assetOrFacility} ${item.category} ${item.description} ${item.reportedByName} ${item.assignedStaffName || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const summary = {
      total: allMapped.length,
      open: allMapped.filter(r => r.status === 'Open').length,
      assigned: allMapped.filter(r => r.status === 'Assigned').length,
      inProgress: allMapped.filter(r => r.status === 'In Progress').length,
      pendingApproval: allMapped.filter(r => r.status === 'Pending Approval').length,
      resolved: allMapped.filter(r => ['Resolved', 'Closed'].includes(r.status)).length,
      highCritical: allMapped.filter(r => ['High', 'Critical'].includes(r.priority) && !['Resolved', 'Closed', 'Cancelled'].includes(r.status)).length,
      totalApprovedCost: allMapped.reduce((sum, r) => sum + Number(r.approvedCost || 0), 0)
    };

    res.json({
      source: db.engine === 'PostgreSQL' ? 'postgresql' : 'local_store',
      requests: filtered,
      summary,
      permissions: {
        canManage: canManageMaintenance(user),
        canApproveCost: canApproveCost(user)
      }
    });
  } catch (e: any) {
    console.error('[Maintenance] list failed:', e?.message || e);
    res.status(503).json({ error: 'Maintenance requests unavailable.', code: 'MAINTENANCE_LIST_FAILED' });
  }
});

// ============================================================================
// 2. CREATE MAINTENANCE REQUEST
// ============================================================================
router.post('/', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const b = req.body || {};
  const assetOrFacility = String(b.assetOrFacility || '').trim();
  const category = VALID_CATEGORIES.includes(String(b.category || '')) ? String(b.category) : 'Other';
  const description = String(b.description || '').trim();
  const priority = VALID_PRIORITIES.includes(String(b.priority || '')) ? String(b.priority) : 'Medium';
  const dueDate = b.dueDate ? String(b.dueDate).slice(0, 10) : null;
  const estimatedCost = Math.max(0, Number(b.estimatedCost || 0));
  const attachments = Array.isArray(b.attachments) ? b.attachments.slice(0, 10) : [];

  if (!assetOrFacility || assetOrFacility.length < 2) {
    res.status(400).json({ error: 'Asset or facility reference is required.', code: 'ASSET_REQUIRED' });
    return;
  }
  if (!description || description.length < 5) {
    res.status(400).json({ error: 'Issue description (minimum 5 characters) is required.', code: 'DESCRIPTION_REQUIRED' });
    return;
  }

  const nowIso = new Date().toISOString();
  const id = `mnt-${crypto.randomUUID()}`;
  const ticketNo = `MNT-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const initialHistory = [{
    id: `hist-${crypto.randomUUID().slice(0, 8)}`,
    action: 'CREATED',
    actorId: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    note: `Reported ${priority} priority ${category} maintenance request for ${assetOrFacility}`,
    timestamp: nowIso
  }];

  const row = {
    id,
    institution_id: user.institutionId,
    ticket_no: ticketNo,
    asset_or_facility: assetOrFacility,
    category,
    description,
    priority,
    reported_by_id: user.id,
    reported_by_name: user.fullName || user.username,
    assigned_staff_id: b.assignedStaffId ? String(b.assignedStaffId) : null,
    assigned_staff_name: b.assignedStaffName ? String(b.assignedStaffName) : null,
    status: b.assignedStaffId ? 'Assigned' : 'Open',
    due_date: dueDate,
    resolution_notes: '',
    attachments,
    estimated_cost: Number.isFinite(estimatedCost) ? estimatedCost : 0,
    approved_cost: null,
    cost_approved_by: null,
    cost_approved_at: null,
    audit_history: initialHistory,
    created_at: nowIso,
    updated_at: nowIso
  };

  try {
    if (db.engine === 'PostgreSQL') {
      await db.query(
        `INSERT INTO maintenance_requests (
          id, institution_id, ticket_no, asset_or_facility, category, description, priority,
          reported_by_id, reported_by_name, assigned_staff_id, assigned_staff_name, status,
          due_date, resolution_notes, attachments, estimated_cost, audit_history, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17::jsonb,NOW(),NOW())`,
        [
          row.id, row.institution_id, row.ticket_no, row.asset_or_facility, row.category, row.description, row.priority,
          row.reported_by_id, row.reported_by_name, row.assigned_staff_id, row.assigned_staff_name, row.status,
          row.due_date, row.resolution_notes, JSON.stringify(row.attachments), row.estimated_cost, JSON.stringify(row.audit_history)
        ]
      );
    } else {
      const state = LocalPersistence.readState();
      state.maintenance_requests = state.maintenance_requests || [];
      state.maintenance_requests.unshift(row);
      LocalPersistence.writeState(state);
    }

    await writeMaintenanceAudit(user.institutionId, user, 'MAINTENANCE_REQUEST_CREATED', `Created ticket ${ticketNo} (${category}, ${priority}) for ${assetOrFacility}`);
    res.status(201).json({ success: true, request: mapRow(row) });
  } catch (e: any) {
    console.error('[Maintenance] create failed:', e?.message || e);
    res.status(503).json({ error: 'Maintenance request could not be saved.', code: 'MAINTENANCE_CREATE_FAILED' });
  }
});

// ============================================================================
// 3. ASSIGN STAFF TO MAINTENANCE REQUEST
// ============================================================================
router.post('/:id/assign', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (!canManageMaintenance(user)) {
    res.status(403).json({ error: 'Only authorized administrators can assign maintenance staff.', code: 'MAINTENANCE_ASSIGN_FORBIDDEN' });
    return;
  }
  const id = String(req.params.id || '').trim();
  const staffId = String(req.body?.assignedStaffId || '').trim();
  const staffName = String(req.body?.assignedStaffName || '').trim();
  if (!staffId || !staffName) {
    res.status(400).json({ error: 'assignedStaffId and assignedStaffName are required.', code: 'STAFF_REQUIRED' });
    return;
  }

  const nowIso = new Date().toISOString();
  const histEntry = {
    id: `hist-${crypto.randomUUID().slice(0, 8)}`,
    action: 'ASSIGNED',
    actorId: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    note: `Assigned technician/staff: ${staffName}`,
    timestamp: nowIso
  };

  try {
    if (db.engine === 'PostgreSQL') {
      const existing = await db.query('SELECT * FROM maintenance_requests WHERE id=$1 AND institution_id=$2', [id, user.institutionId]);
      if (!existing.length) { res.status(404).json({ error: 'Maintenance request not found.' }); return; }
      const cur = mapRow(existing[0]);
      const nextStatus = cur.status === 'Open' ? 'Assigned' : cur.status;
      const nextHistory = [...cur.auditHistory, histEntry];
      const updated = await db.query(
        `UPDATE maintenance_requests SET assigned_staff_id=$1, assigned_staff_name=$2, status=$3, audit_history=$4::jsonb, updated_at=NOW()
         WHERE id=$5 AND institution_id=$6 RETURNING *`,
        [staffId, staffName, nextStatus, JSON.stringify(nextHistory), id, user.institutionId]
      );
      await writeMaintenanceAudit(user.institutionId, user, 'MAINTENANCE_ASSIGNED', `Assigned ${staffName} to ${cur.ticketNo}`);
      res.json({ success: true, request: mapRow(updated[0]) });
      return;
    }

    const state = LocalPersistence.readState();
    const idx = (state.maintenance_requests || []).findIndex((r: any) => r.id === id && r.institution_id === user.institutionId);
    if (idx === -1) { res.status(404).json({ error: 'Maintenance request not found.' }); return; }
    const cur = state.maintenance_requests[idx];
    const nextStatus = cur.status === 'Open' ? 'Assigned' : cur.status;
    state.maintenance_requests[idx] = {
      ...cur,
      assigned_staff_id: staffId,
      assigned_staff_name: staffName,
      status: nextStatus,
      audit_history: [...(cur.audit_history || []), histEntry],
      updated_at: nowIso
    };
    LocalPersistence.writeState(state);
    await writeMaintenanceAudit(user.institutionId, user, 'MAINTENANCE_ASSIGNED', `Assigned ${staffName} to ${cur.ticket_no}`);
    res.json({ success: true, request: mapRow(state.maintenance_requests[idx]) });
  } catch (e: any) {
    console.error('[Maintenance] assign failed:', e?.message || e);
    res.status(503).json({ error: 'Staff assignment failed.', code: 'MAINTENANCE_ASSIGN_FAILED' });
  }
});

// ============================================================================
// 4. UPDATE STATUS & RESOLUTION NOTES
// ============================================================================
router.post('/:id/status', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const id = String(req.params.id || '').trim();
  const status = String(req.body?.status || '').trim();
  const resolutionNotes = req.body?.resolutionNotes !== undefined ? String(req.body.resolutionNotes).trim() : undefined;
  const dueDate = req.body?.dueDate !== undefined ? (req.body.dueDate ? String(req.body.dueDate).slice(0, 10) : null) : undefined;
  const estimatedCost = req.body?.estimatedCost !== undefined ? Math.max(0, Number(req.body.estimatedCost)) : undefined;

  if (!VALID_STATUSES.includes(status)) {
    res.status(400).json({ error: `Invalid status. Allowed: ${VALID_STATUSES.join(', ')}`, code: 'INVALID_STATUS' });
    return;
  }

  const nowIso = new Date().toISOString();
  const histEntry = {
    id: `hist-${crypto.randomUUID().slice(0, 8)}`,
    action: 'STATUS_UPDATED',
    actorId: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    note: `Status changed to ${status}${resolutionNotes ? ` — ${resolutionNotes}` : ''}`,
    timestamp: nowIso
  };

  try {
    if (db.engine === 'PostgreSQL') {
      const existing = await db.query('SELECT * FROM maintenance_requests WHERE id=$1 AND institution_id=$2', [id, user.institutionId]);
      if (!existing.length) { res.status(404).json({ error: 'Maintenance request not found.' }); return; }
      const cur = mapRow(existing[0]);
      if (!canManageMaintenance(user) && String(cur.assignedStaffId || '') !== String(user.linkedEntityId || user.id)) {
        res.status(403).json({ error: 'Only assigned staff or administrators can update maintenance status.', code: 'MAINTENANCE_STATUS_FORBIDDEN' });
        return;
      }
      const nextHistory = [...cur.auditHistory, histEntry];
      const updated = await db.query(
        `UPDATE maintenance_requests
         SET status=$1, resolution_notes=COALESCE($2, resolution_notes), due_date=COALESCE($3, due_date),
             estimated_cost=COALESCE($4, estimated_cost), audit_history=$5::jsonb, updated_at=NOW()
         WHERE id=$6 AND institution_id=$7 RETURNING *`,
        [status, resolutionNotes ?? null, dueDate ?? null, estimatedCost ?? null, JSON.stringify(nextHistory), id, user.institutionId]
      );
      await writeMaintenanceAudit(user.institutionId, user, 'MAINTENANCE_STATUS_UPDATED', `Updated ${cur.ticketNo} to ${status}`);
      res.json({ success: true, request: mapRow(updated[0]) });
      return;
    }

    const state = LocalPersistence.readState();
    const idx = (state.maintenance_requests || []).findIndex((r: any) => r.id === id && r.institution_id === user.institutionId);
    if (idx === -1) { res.status(404).json({ error: 'Maintenance request not found.' }); return; }
    const cur = state.maintenance_requests[idx];
    if (!canManageMaintenance(user) && String(cur.assigned_staff_id || '') !== String(user.linkedEntityId || user.id)) {
      res.status(403).json({ error: 'Only assigned staff or administrators can update maintenance status.', code: 'MAINTENANCE_STATUS_FORBIDDEN' });
      return;
    }
    state.maintenance_requests[idx] = {
      ...cur,
      status,
      ...(resolutionNotes !== undefined ? { resolution_notes: resolutionNotes } : {}),
      ...(dueDate !== undefined ? { due_date: dueDate } : {}),
      ...(estimatedCost !== undefined ? { estimated_cost: estimatedCost } : {}),
      audit_history: [...(cur.audit_history || []), histEntry],
      updated_at: nowIso
    };
    LocalPersistence.writeState(state);
    await writeMaintenanceAudit(user.institutionId, user, 'MAINTENANCE_STATUS_UPDATED', `Updated ${cur.ticket_no} to ${status}`);
    res.json({ success: true, request: mapRow(state.maintenance_requests[idx]) });
  } catch (e: any) {
    console.error('[Maintenance] status update failed:', e?.message || e);
    res.status(503).json({ error: 'Status update failed.', code: 'MAINTENANCE_STATUS_FAILED' });
  }
});

// ============================================================================
// 5. APPROVE MAINTENANCE COST (ADMIN / SUPER ADMIN ONLY)
// ============================================================================
router.post('/:id/approve-cost', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (!canApproveCost(user)) {
    res.status(403).json({ error: 'Only School Admin / Super Admin / Principal can approve maintenance costs.', code: 'MAINTENANCE_COST_FORBIDDEN' });
    return;
  }
  const id = String(req.params.id || '').trim();
  const approvedCost = Number(req.body?.approvedCost);
  const note = String(req.body?.note || '').trim();
  if (!Number.isFinite(approvedCost) || approvedCost < 0) {
    res.status(400).json({ error: 'Valid non-negative approvedCost is required.', code: 'INVALID_COST' });
    return;
  }

  const nowIso = new Date().toISOString();
  const histEntry = {
    id: `hist-${crypto.randomUUID().slice(0, 8)}`,
    action: 'COST_APPROVED',
    actorId: user.id,
    actorName: user.fullName || user.username,
    actorRole: user.role,
    note: `Approved maintenance expenditure of ₹${approvedCost}${note ? ` (${note})` : ''}`,
    timestamp: nowIso
  };

  try {
    if (db.engine === 'PostgreSQL') {
      const existing = await db.query('SELECT * FROM maintenance_requests WHERE id=$1 AND institution_id=$2', [id, user.institutionId]);
      if (!existing.length) { res.status(404).json({ error: 'Maintenance request not found.' }); return; }
      const cur = mapRow(existing[0]);
      const nextHistory = [...cur.auditHistory, histEntry];
      const nextStatus = cur.status === 'Pending Approval' ? 'In Progress' : cur.status;
      const updated = await db.query(
        `UPDATE maintenance_requests
         SET approved_cost=$1, cost_approved_by=$2, cost_approved_at=NOW(), status=$3, audit_history=$4::jsonb, updated_at=NOW()
         WHERE id=$5 AND institution_id=$6 RETURNING *`,
        [approvedCost, user.fullName || user.username, nextStatus, JSON.stringify(nextHistory), id, user.institutionId]
      );
      await writeMaintenanceAudit(user.institutionId, user, 'MAINTENANCE_COST_APPROVED', `Approved ₹${approvedCost} for ticket ${cur.ticketNo}`);
      res.json({ success: true, request: mapRow(updated[0]) });
      return;
    }

    const state = LocalPersistence.readState();
    const idx = (state.maintenance_requests || []).findIndex((r: any) => r.id === id && r.institution_id === user.institutionId);
    if (idx === -1) { res.status(404).json({ error: 'Maintenance request not found.' }); return; }
    const cur = state.maintenance_requests[idx];
    const nextStatus = cur.status === 'Pending Approval' ? 'In Progress' : cur.status;
    state.maintenance_requests[idx] = {
      ...cur,
      approved_cost: approvedCost,
      cost_approved_by: user.fullName || user.username,
      cost_approved_at: nowIso,
      status: nextStatus,
      audit_history: [...(cur.audit_history || []), histEntry],
      updated_at: nowIso
    };
    LocalPersistence.writeState(state);
    await writeMaintenanceAudit(user.institutionId, user, 'MAINTENANCE_COST_APPROVED', `Approved ₹${approvedCost} for ticket ${cur.ticket_no}`);
    res.json({ success: true, request: mapRow(state.maintenance_requests[idx]) });
  } catch (e: any) {
    console.error('[Maintenance] cost approval failed:', e?.message || e);
    res.status(503).json({ error: 'Cost approval failed.', code: 'MAINTENANCE_APPROVAL_FAILED' });
  }
});

// ============================================================================
// 6. GET AUDIT HISTORY FOR A MAINTENANCE TICKET
// ============================================================================
router.get('/:id/history', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const id = String(req.params.id || '').trim();
  try {
    let row: any = null;
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query('SELECT * FROM maintenance_requests WHERE id=$1 AND institution_id=$2', [id, user.institutionId]);
      row = rows[0] || null;
    } else {
      const state = LocalPersistence.readState();
      row = (state.maintenance_requests || []).find((r: any) => r.id === id && r.institution_id === user.institutionId) || null;
    }
    if (!row) { res.status(404).json({ error: 'Maintenance request not found.' }); return; }
    const mapped = mapRow(row);
    res.json({ ticketNo: mapped.ticketNo, status: mapped.status, history: mapped.auditHistory });
  } catch (e: any) {
    res.status(503).json({ error: 'Maintenance history unavailable.' });
  }
});

export default router;
