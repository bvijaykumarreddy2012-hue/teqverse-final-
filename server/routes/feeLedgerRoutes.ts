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

router.post('/invoices', authenticateToken, requirePermission('fees', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!postgresOnly(res)) return;
  const user=req.user!; const b=req.body||{};
  const studentId=String(b.studentId||''); const year=String(b.academicYear||'');
  const items=Array.isArray(b.items)?b.items:[];
  const discount=Number(b.discountAmount||0); const tax=Number(b.taxAmount||0);
  if(!studentId||!/^\\d{4}-\\d{4}$/.test(year)||!items.length||items.length>100||!Number.isFinite(discount)||discount<0||!Number.isFinite(tax)||tax<0){res.status(400).json({error:'Student, academic year, valid discount/tax and invoice items are required.',code:'INVALID_INVOICE'});return;}
  try {
    const result=await db.withTransaction(async(client:any)=>{
      const student=await client.query('SELECT id,first_name,last_name FROM students WHERE id=$1 AND institution_id=$2 AND COALESCE(is_deleted,FALSE)=FALSE FOR UPDATE',[studentId,user.institutionId]);
      if(!student.rows.length){const e:any=new Error('Student not found in this school.');e.code='STUDENT_NOT_FOUND';throw e;}
      const normalized:any[]=[];
      for(const item of items){
        const headId=item.feeHeadId?String(item.feeHeadId):null;
        const qty=Number(item.quantity||1); const unit=Number(item.unitAmount);
        if(!Number.isFinite(qty)||qty<=0||!Number.isFinite(unit)||unit<0){const e:any=new Error('Invalid invoice item quantity or amount.');e.code='INVALID_ITEM';throw e;}
        let name=String(item.name||'').trim();
        if(headId){const head=await client.query('SELECT name,is_active FROM fee_heads WHERE id=$1 AND institution_id=$2',[headId,user.institutionId]);if(!head.rows.length||!head.rows[0].is_active){const e:any=new Error('Fee head not found or inactive in this school.');e.code='INVALID_HEAD';throw e;}name=head.rows[0].name;}
        if(!name){const e:any=new Error('Fee item name is required.');e.code='INVALID_ITEM';throw e;}
        normalized.push({headId,name,qty,unit,line:Math.round(qty*unit*100)/100});
      }
      const subtotal=Math.round(normalized.reduce((n,x)=>n+x.line,0)*100)/100;
      if(discount>subtotal){const e:any=new Error('Discount cannot exceed invoice subtotal.');e.code='INVALID_TOTAL';throw e;}
      const total=Math.round((subtotal-discount+tax)*100)/100;
      const invoiceId='inv-'+crypto.randomUUID();
      const invoiceNo=String(b.invoiceNumber||('INV-'+Date.now()+'-'+crypto.randomUUID().slice(0,6).toUpperCase()));
      const invoice=await client.query("INSERT INTO fee_invoices(id,institution_id,student_id,invoice_number,academic_year,issue_date,due_date,subtotal,discount_amount,tax_amount,total_amount,status,notes,created_by) VALUES($1,$2,$3,$4,$5,COALESCE($6::date,CURRENT_DATE),$7::date,$8,$9,$10,$11,'ISSUED',$12,$13) RETURNING *",[invoiceId,user.institutionId,studentId,invoiceNo,year,b.issueDate||null,b.dueDate||null,subtotal,discount,tax,total,b.notes||null,user.id]);
      for(const item of normalized){await client.query('INSERT INTO fee_invoice_items(id,institution_id,invoice_id,fee_head_id,fee_head_name,quantity,unit_amount,line_amount) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',['item-'+crypto.randomUUID(),user.institutionId,invoiceId,item.headId,item.name,item.qty,item.unit,item.line]);}
      if(total>0){await client.query("INSERT INTO financial_ledger(id,institution_id,entry_type,source_type,source_id,debit_amount,credit_amount,entry_date,reference_number,description,created_by) VALUES($1,$2,'FEE_ASSESSED','FEE_INVOICE',$3,$4,0,CURRENT_DATE,$5,$6,$7)",['ledger-'+crypto.randomUUID(),user.institutionId,invoiceId,total,invoiceNo,'Fee invoice assessed for '+student.rows[0].first_name+' '+student.rows[0].last_name,user.id]);}
      return {invoice:invoice.rows[0],items:normalized};
    });
    res.status(201).json({success:true,source:'postgresql',...result});
  }catch(e:any){const status=e?.code==='STUDENT_NOT_FOUND'?404:['INVALID_ITEM','INVALID_HEAD','INVALID_TOTAL'].includes(e?.code)?400:e?.code==='23505'?409:503;res.status(status).json({error:e?.message||'Invoice creation failed.',code:e?.code||'INVOICE_CREATE_FAILED'});}
});
router.get('/students/:studentId', authenticateToken, requirePermission('fees', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(!postgresOnly(res)) return;
  try{
    const student=await db.query('SELECT id,first_name,last_name,admission_no,class_grade FROM students WHERE id=$1 AND institution_id=$2 AND COALESCE(is_deleted,FALSE)=FALSE',[req.params.studentId,req.user!.institutionId]);
    if(!student.length){res.status(404).json({error:'Student not found in this school.'});return;}
    const invoices=await db.query("SELECT i.*,COALESCE((SELECT SUM(a.allocated_amount) FROM payment_allocations a WHERE a.institution_id=i.institution_id AND a.invoice_id=i.id),0)::numeric(14,2) AS amount_paid,GREATEST(i.total_amount-COALESCE((SELECT SUM(a.allocated_amount) FROM payment_allocations a WHERE a.institution_id=i.institution_id AND a.invoice_id=i.id),0),0)::numeric(14,2) AS balance_due FROM fee_invoices i WHERE i.institution_id=$1 AND i.student_id=$2 ORDER BY i.issue_date DESC,i.created_at DESC",[req.user!.institutionId,req.params.studentId]);
    res.json({source:'postgresql',student:student[0],invoices});
  }catch(e:any){console.error('[Fee Ledger] student statement failed:',e?.message||e);res.status(503).json({error:'Student fee statement unavailable.',code:'STUDENT_FEE_UNAVAILABLE'});}
});

export default router;