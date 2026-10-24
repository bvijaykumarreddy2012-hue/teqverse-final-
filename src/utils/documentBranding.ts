import { SchoolProfile } from '../types';

export type BrandedDocumentType =
  | 'PAYSLIP'
  | 'FEE_RECEIPT'
  | 'HALL_TICKET'
  | 'CERTIFICATE'
  | 'ADMISSION_ACKNOWLEDGEMENT'
  | 'NOTICE'
  | 'INVITATION'
  | 'ATTENDANCE_REPORT';

export interface BrandedDocumentOptions {
  documentType: BrandedDocumentType;
  documentTitle: string;
  referenceNo: string;
  issueDate?: string;
  academicYear?: string;
  reportingPeriod?: string;
  institution: Partial<SchoolProfile>;
  signatories?: Array<{
    roleTitle: string;
    name?: string;
  }>;
  bodyHtml: string;
  footerNotes?: string;
}

/**
 * Generates print-safe, authoritative institutional header and footer branding
 * for all official ERP documents (Payslips, Receipts, Hall Tickets, Certificates,
 * Notices, Invitations, and Reports).
 *
 * Print Safety Guarantee:
 * - Does not rely on CSS background-image or background-only colors for essential info.
 * - Uses explicit border rules, high-contrast typography, and inline SVG/img crest.
 * - Distinguishes Institution Branding (Header/Crest/Signatories) from
 *   TEQVERSE Software Attribution (Footer).
 */
export function generateBrandedDocumentHtml(options: BrandedDocumentOptions): string {
  const inst = options.institution || {};
  const schoolName = inst.name || 'TEQVERSE MODEL PUBLIC SCHOOL';
  const affiliationNo = inst.affiliationNo ? `Affiliation No: ${inst.affiliationNo}` : 'Affiliated to CBSE / ICSE Board';
  const addressParts = [inst.address, inst.city, inst.state, inst.pincode].filter(Boolean);
  const fullAddress = addressParts.length > 0 ? addressParts.join(', ') : 'Main Institutional Campus';
  const contactParts = [
    inst.phone ? `Tel: ${inst.phone}` : '',
    inst.email ? `Email: ${inst.email}` : '',
    inst.website ? `Web: ${inst.website}` : ''
  ].filter(Boolean);
  const contactLine = contactParts.join(' | ');
  const logoUrl = inst.logoUrl || '/logo.png';
  const issueDate = options.issueDate || new Date().toISOString().split('T')[0];
  const academicYear = options.academicYear || inst.academicYear || '2025-2026';

  const defaultSignatories = getDefaultSignatories(options.documentType, inst.principalName);
  const signatories = options.signatories && options.signatories.length > 0 ? options.signatories : defaultSignatories;

  const signatoryHtml = signatories
    .map(
      sig => `
      <div class="brand-sig-box">
        <div class="brand-sig-line"></div>
        <div class="brand-sig-role">${escapeHtml(sig.roleTitle)}</div>
        ${sig.name ? `<div class="brand-sig-name">${escapeHtml(sig.name)}</div>` : ''}
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(options.documentTitle)} — ${escapeHtml(options.referenceNo)}</title>
  <style>
    @page {
      size: A4;
      margin: 12mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: 'Inter', 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 12px;
      line-height: 1.5;
    }
    .brand-page-container {
      border: 2px solid #0f172a;
      padding: 20px;
      max-width: 210mm;
      margin: 0 auto;
      background: #ffffff;
    }
    .brand-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 14px;
      margin-bottom: 14px;
    }
    .brand-logo-wrap {
      width: 68px;
      height: 68px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      flex-shrink: 0;
    }
    .brand-logo-wrap img {
      max-width: 60px;
      max-height: 60px;
      object-fit: contain;
    }
    .brand-inst-details {
      flex: 1;
      text-align: center;
      padding: 0 16px;
    }
    .brand-inst-name {
      font-size: 20px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #0f172a;
      margin: 0 0 2px 0;
    }
    .brand-inst-affil {
      font-size: 11px;
      font-weight: 700;
      color: #334155;
      margin-bottom: 2px;
    }
    .brand-inst-address {
      font-size: 11px;
      color: #475569;
    }
    .brand-inst-contact {
      font-size: 10px;
      color: #475569;
      margin-top: 2px;
    }
    .brand-doc-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border: 1px solid #0f172a;
      padding: 8px 12px;
      margin-bottom: 16px;
      background: #f8fafc;
    }
    .brand-doc-title {
      font-size: 14px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      color: #0f172a;
    }
    .brand-doc-meta {
      text-align: right;
      font-size: 11px;
      color: #1e293b;
    }
    .brand-body-section {
      min-height: 180px;
      margin-bottom: 24px;
    }
    .brand-signatories {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-top: 36px;
      padding-top: 16px;
      page-break-inside: avoid;
    }
    .brand-sig-box {
      text-align: center;
      min-width: 150px;
    }
    .brand-sig-line {
      border-bottom: 1px solid #0f172a;
      height: 32px;
      margin-bottom: 6px;
    }
    .brand-sig-role {
      font-size: 11px;
      font-weight: 700;
      color: #0f172a;
    }
    .brand-sig-name {
      font-size: 10px;
      color: #475569;
    }
    .brand-footer {
      border-top: 1px solid #cbd5e1;
      margin-top: 20px;
      padding-top: 8px;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: #64748b;
      page-break-inside: avoid;
    }
    table.brand-table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
    }
    table.brand-table th,
    table.brand-table td {
      border: 1px solid #334155;
      padding: 6px 10px;
      text-align: left;
      font-size: 11.5px;
    }
    table.brand-table th {
      font-weight: 700;
      background: #f1f5f9;
    }
  </style>
</head>
<body>
  <div class="brand-page-container" data-branded-doc="${escapeHtml(options.documentType)}">
    <!-- Institutional Header -->
    <div class="brand-header">
      <div class="brand-logo-wrap">
        <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(schoolName)} Crest" onerror="this.style.display='none'" />
      </div>
      <div class="brand-inst-details">
        <h1 class="brand-inst-name">${escapeHtml(schoolName)}</h1>
        <div class="brand-inst-affil">${escapeHtml(affiliationNo)}</div>
        <div class="brand-inst-address">${escapeHtml(fullAddress)}</div>
        ${contactLine ? `<div class="brand-inst-contact">${escapeHtml(contactLine)}</div>` : ''}
      </div>
      <div class="brand-logo-wrap" style="font-size:10px;font-weight:800;text-align:center;padding:4px;">
        OFFICIAL<br/>SEAL
      </div>
    </div>

    <!-- Document Title & Reference Banner -->
    <div class="brand-doc-banner">
      <div>
        <div class="brand-doc-title">${escapeHtml(options.documentTitle)}</div>
        <div style="font-size:10.5px;color:#475569;">
          Academic Session: <strong>${escapeHtml(academicYear)}</strong>
          ${options.reportingPeriod ? ` | Period: <strong>${escapeHtml(options.reportingPeriod)}</strong>` : ''}
        </div>
      </div>
      <div class="brand-doc-meta">
        <div>Ref No: <strong>${escapeHtml(options.referenceNo)}</strong></div>
        <div>Issue Date: <strong>${escapeHtml(issueDate)}</strong></div>
      </div>
    </div>

    <!-- Main Document Body -->
    <div class="brand-body-section">
      ${options.bodyHtml}
    </div>

    <!-- Authorized Signatories -->
    <div class="brand-signatories">
      ${signatoryHtml}
    </div>

    <!-- TEQVERSE Software Attribution & Page Footer -->
    <div class="brand-footer">
      <div>${escapeHtml(options.footerNotes || 'Official computer-generated institutional record.')}</div>
      <div>Generated via <strong>TEQVERSE School Management ERP</strong> | Ref: ${escapeHtml(options.referenceNo)} | Page 1 of 1</div>
    </div>
  </div>
</body>
</html>`;
}

function getDefaultSignatories(
  docType: BrandedDocumentType,
  principalName?: string
): Array<{ roleTitle: string; name?: string }> {
  switch (docType) {
    case 'PAYSLIP':
      return [
        { roleTitle: 'Employee Signature' },
        { roleTitle: 'Accounts & Payroll Officer' },
        { roleTitle: 'Principal / Authorized Signatory', name: principalName }
      ];
    case 'FEE_RECEIPT':
      return [
        { roleTitle: 'Parent / Remitter' },
        { roleTitle: 'Authorized Cashier / Accounts' }
      ];
    case 'HALL_TICKET':
      return [
        { roleTitle: 'Candidate Signature' },
        { roleTitle: 'Class Teacher' },
        { roleTitle: 'Controller of Examinations / Principal', name: principalName }
      ];
    case 'CERTIFICATE':
      return [
        { roleTitle: 'Checked By (Office)' },
        { roleTitle: 'Principal & Institutional Seal', name: principalName }
      ];
    default:
      return [
        { roleTitle: 'Prepared By' },
        { roleTitle: 'Principal / Authorized Signatory', name: principalName }
      ];
  }
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
