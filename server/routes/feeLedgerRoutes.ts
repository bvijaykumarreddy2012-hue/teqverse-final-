import crypto from 'crypto';
import { Router, Response } from 'express';
import { db } from '../db/connection';
import { AuthenticatedRequest, authenticateToken, requirePermission } from '../middleware/auth';
const router = Router();
const postgresOnly = (res: Response): boolean => { if (db.engine === 'PostgreSQL') return true; res.status(503).json({ error: 'PostgreSQL fee ledger is required; no demo fallback is used.', code: 'POSTGRES_REQUIRED' }); return false; };
router.get('/summary', authenticateToken, requirePermission('fees', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!postgresOnly(res)) return;
  try {
    const year = typeof req.query.academicYear === 'string' ? req.query.academicYear : null;
    const rows = await db.query("WITH inv AS (SELECT i.id,i.total_amount,COALESCE(SUM(pa.allocated_amount),0)::numeric(14,2) paid FROM fee_invoices i LEFT JOIN payment_allocations pa ON pa.institution_id=i.institution_id AND pa.invoice_id=i.id WHERE i.institution_id=$1 AND ($2::varchar IS NULL OR i.academic_year=$2) AND i.status NOT IN ('CANCELLED','VOID') GROUP BY i.id,i.total_amount), legacy AS (SELECT COUNT(*)::int count,COALESCE(SUM(p.amount_paid),0)::numeric(14,2) amount FROM fee_payments p WHERE p.institution_id=$1 AND COALESCE(p.is_cancelled,FALSE)=FALSE AND NOT EXISTS(SELECT 1 FROM payment_allocations a WHERE a.institution_id=p.institution_id AND a.payment_id=p.id)) SELECT (SELECT COUNT(*)::int FROM inv) invoice_count,(SELECT COALESCE(SUM(total_amount),0)::numeric(14,2) FROM inv) assessed,(SELECT COALESCE(SUM(paid),0)::numeric(14,2) FROM inv) collected,(SELECT COALESCE(SUM(GREATEST(total_amount-paid,0)),0)::numeric(14,2) FROM inv) outstanding,(SELECT COUNT(*)::int FROM students s WHERE s.institution_id=$1 AND COALESCE(s.is_deleted,FALSE)=FALSE) students,legacy.count legacy_receipts,legacy.amount legacy_amount FROM legacy", [req.user!.institutionId, year]);
    const r = rows[0] || {}; const assessed=Number(r.assessed||0), collected=Number(r.collected||0);
    res.json({ source:'postgresql_fee_invoices_and_payment_allocations', academicYear:year||'ALL', students:Number(r.students||0), invoiceCount:Number(r.invoice_count||0), assessed, collected, outstanding:Number(r.outstanding||0), realizationRate:assessed>0?Math.round(collected/assessed*10000)/100:0, unallocatedLegacyReceipts:Number(r.legacy_receipts||0), unallocatedLegacyAmount:Number(r.legacy_amount||0), note:'Legacy receipts without invoice allocations are reported separately and are not guessed against invoices.' });
  } catch (e:any) { console.error('[Fee Ledger] summary failed:',e?.message||e); res.status(503).json({error:'Authoritative fee summary unavailable; no demo totals returned.',code:'FEE_LEDGER_UNAVAILABLE'}); }
});
router.get('/fee-heads', authenticateToken, requirePermission('fees', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!postgresOnly(res)) return;
  try { const feeHeads=await db.query('SELECT id,code,name,category,description,default_amount AS "defaultAmount",frequency,is_optional AS "isOptional",is_active AS "isActive" FROM fee_heads WHERE institution_id=$1 ORDER BY is_active DESC,name ASC',[req.user!.institutionId]); res.json({source:'postgresql',feeHeads}); }
  catch(e:any) { console.error('[Fee Ledger] fee heads failed:',e?.message||e); res.status(503).json({error:'Fee head configuration unavailable.',code:'FEE_HEADS_UNAVAILABLE'}); }
});
router.post('/fee-heads', authenticateToken, requirePermission('fees', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!postgresOnly(res)) return;
  const b=req.body||{}; const code=String(b.code||'').trim().toUpperCase(); const name=String(b.name||'').trim(); const amount=Number(b.defaultAmount??b.default_amount); const frequency=String(b.frequency||'ANNUAL').toUpperCase();
  if(!/^[A-Z0-9_-]{2,64}$/.test(code)||!name||name.length>128||!Number.isFinite(amount)||amount<0||!['ONE_TIME','MONTHLY','QUARTERLY','TERM','ANNUAL'].includes(frequency)){res.status(400).json({error:'Valid fee code, name, amount and frequency are required.',code:'INVALID_FEE_HEAD'});return;}
  try { const rows=await db.query("INSERT INTO fee_heads(id,institution_id,code,name,category,description,default_amount,frequency,is_optional,is_active,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,$10) ON CONFLICT(institution_id,code) DO UPDATE SET name=EXCLUDED.name,category=EXCLUDED.category,description=EXCLUDED.description,default_amount=EXCLUDED.default_amount,frequency=EXCLUDED.frequency,is_optional=EXCLUDED.is_optional,is_active=TRUE,updated_at=NOW() RETURNING id,code,name,category,description,default_amount AS \"defaultAmount\",frequency,is_optional AS \"isOptional\",is_active AS \"isActive\"",['feehead-'+crypto.randomUUID(),req.user!.institutionId,code,name,String(b.category||'GENERAL').toUpperCase(),b.description||null,amount,frequency,Boolean(b.isOptional??b.is_optional),req.user!.id]); res.json({success:true,source:'postgresql',feeHead:rows[0]}); }
  catch(e:any) { console.error('[Fee Ledger] fee head save failed:',e?.message||e); res.status(503).json({error:'Fee head was not saved.',code:'FEE_HEAD_SAVE_FAILED'}); }
});
export default router;