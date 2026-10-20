import React from 'react';
import { SchoolProfile, Student } from '../../types';

interface PrintableFeeSummaryReportProps {
  schoolProfile?: SchoolProfile;
  gradeWiseSummary: {
    expected: number;
    collected: number;
    pending: number;
    count: number;
    rate: number;
  };
  students: Student[];
  studentBalances: Record<string, {
    totalExpected: number;
    totalPaid: number;
    balance: number;
    status: string;
    lastPaymentDate?: string;
  }>;
  filters: {
    gradeFilter: string;
    sectionFilter: string;
    statusFilter: string;
    searchTerm?: string;
  };
}

export const PrintableFeeSummaryReport: React.FC<PrintableFeeSummaryReportProps> = ({
  schoolProfile,
  gradeWiseSummary,
  students,
  studentBalances,
  filters
}) => {
  const schoolName = schoolProfile?.name || 'TEQVERSE INTERNATIONAL ACADEMY';
  const schoolAffiliation = schoolProfile?.affiliationNo || 'CBSE/AFF/1130492';
  const schoolBoard = schoolProfile?.board || 'CBSE';
  const schoolYear = schoolProfile?.academicYear || '2025-2026';
  const schoolAddress = `${schoolProfile?.address || '100 Innovation Campus, Tech Boulevard'}, ${schoolProfile?.city || 'Hyderabad'}, ${schoolProfile?.state || 'Telangana'} - ${schoolProfile?.pincode || '500081'}`;
  const schoolContact = `Phone: ${schoolProfile?.phone || '+91 98765 43210'} | Email: ${schoolProfile?.email || 'bursar@teqverse.in'}`;

  const printTimestamp = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  // Calculate detailed collection stats
  let fullyPaidCount = 0;
  let partialPaidCount = 0;
  let unpaidCount = 0;

  students.forEach(s => {
    const bal = studentBalances[s.id];
    if (!bal || bal.totalPaid === 0) {
      unpaidCount++;
    } else if (bal.balance <= 0) {
      fullyPaidCount++;
    } else {
      partialPaidCount++;
    }
  });

  return (
    <div
      id="printable-fee-summary-report"
      className="hidden print:block w-full bg-white text-black p-6 font-sans text-xs leading-normal"
    >
      {/* 1. OFFICIAL INSTITUTIONAL LETTERHEAD */}
      <div
        className="print-header-container print-header border-b-2 border-slate-900 pb-4 mb-4 relative"
        data-generated-on={printTimestamp}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {schoolProfile?.logoUrl ? (
              <img
                src={schoolProfile.logoUrl}
                alt="School Logo"
                className="w-14 h-14 object-contain rounded border border-slate-300"
              />
            ) : (
              <div className="w-14 h-14 rounded bg-slate-900 text-white font-serif font-black text-2xl flex items-center justify-center">
                {schoolName[0] || 'T'}
              </div>
            )}
            <div>
              <h1 className="text-xl font-black uppercase tracking-tight text-slate-950 font-serif">
                {schoolName}
              </h1>
              <div className="text-[11px] font-semibold text-slate-700">
                Affiliation No: <span className="font-mono font-bold">{schoolAffiliation}</span> • Board: <span className="font-bold">{schoolBoard}</span> • Session: <span className="font-mono font-bold">{schoolYear}</span>
              </div>
              <div className="text-[10px] text-slate-600 mt-0.5">
                {schoolAddress}
              </div>
              <div className="text-[10px] text-slate-500">
                {schoolContact}
              </div>
            </div>
          </div>

          <div className="text-right">
            <span className="inline-block px-3 py-1 bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider rounded">
              Institutional Financial Audit
            </span>
            <div className="text-[10px] text-slate-600 mt-1.5 font-mono">
              Printed: {printTimestamp}
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              Ledger Ref: FEE-AUDIT-{new Date().getFullYear()}
            </div>
          </div>
        </div>

        {/* Report Scope Details */}
        <div className="mt-3 pt-2.5 border-t border-slate-200 flex items-center justify-between text-[11px] bg-slate-50 p-2 rounded">
          <div className="flex items-center gap-3">
            <span><strong>Target Grade:</strong> {filters.gradeFilter}</span>
            <span>•</span>
            <span><strong>Section:</strong> {filters.sectionFilter}</span>
            <span>•</span>
            <span><strong>Payment Status:</strong> {filters.statusFilter}</span>
          </div>
          <div>
            <span className="font-bold">Audited Scholars:</span> {students.length} Records in Active Ledger
          </div>
        </div>
      </div>

      {/* 2. FINANCIAL KPI EXECUTIVE SUMMARY CARDS */}
      <div className="grid grid-cols-4 gap-3 mb-5">
        <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            Total Expected Revenue
          </div>
          <div className="text-lg font-black text-slate-900 mt-0.5 font-mono">
            ₹{gradeWiseSummary.expected.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            Scheduled billings for {gradeWiseSummary.count} scholars
          </div>
        </div>

        <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            Total Realized Collections
          </div>
          <div className="text-lg font-black text-emerald-800 mt-0.5 font-mono">
            ₹{gradeWiseSummary.collected.toLocaleString()}
          </div>
          <div className="text-[10px] text-emerald-700 mt-0.5 font-bold">
            {gradeWiseSummary.rate}% Collection Realization Rate
          </div>
        </div>

        <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            Outstanding Due Receivables
          </div>
          <div className="text-lg font-black text-amber-800 mt-0.5 font-mono">
            ₹{gradeWiseSummary.pending.toLocaleString()}
          </div>
          <div className="text-[10px] text-amber-700 mt-0.5">
            Pending collection balance
          </div>
        </div>

        <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            Account Clearance Status
          </div>
          <div className="text-lg font-black text-slate-900 mt-0.5 font-mono">
            {fullyPaidCount} Paid / {partialPaidCount + unpaidCount} Due
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            Full: {fullyPaidCount} • Partial: {partialPaidCount} • Unpaid: {unpaidCount}
          </div>
        </div>
      </div>

      {/* 3. SCHOLAR FEE LEDGER SUMMARY TABLE */}
      <div className="border border-slate-300 rounded overflow-hidden mb-6">
        <table className="w-full text-[10px] text-left border-collapse">
          <thead>
            <tr className="bg-slate-900 text-white font-bold uppercase tracking-wider">
              <th className="py-2 px-2 text-center border-r border-slate-700 w-8">#</th>
              <th className="py-2 px-2.5 border-r border-slate-700 w-24">Adm No</th>
              <th className="py-2 px-2 border-r border-slate-700 w-12 text-center">Roll</th>
              <th className="py-2 px-3 border-r border-slate-700">Scholar Full Name</th>
              <th className="py-2 px-2.5 border-r border-slate-700 w-20">Class & Sec</th>
              <th className="py-2 px-2.5 border-r border-slate-700 text-right w-24">Expected Fee</th>
              <th className="py-2 px-2.5 border-r border-slate-700 text-right w-24">Paid Amount</th>
              <th className="py-2 px-2.5 border-r border-slate-700 text-right w-24">Outstanding</th>
              <th className="py-2 px-2.5 border-r border-slate-700 text-center w-20">Payment Status</th>
              <th className="py-2 px-2.5 text-center w-24 font-mono">Last Payment</th>
            </tr>
          </thead>
          <tbody>
            {students.map((student, idx) => {
              const bal = studentBalances[student.id] || {
                totalExpected: 0,
                totalPaid: 0,
                balance: 0,
                status: 'Unpaid'
              };
              const isEven = idx % 2 === 0;

              return (
                <tr
                  key={student.id}
                  className={`border-b border-slate-200 ${isEven ? 'bg-white' : 'bg-slate-50'}`}
                >
                  <td className="py-1.5 px-2 text-center font-mono text-slate-500 border-r border-slate-200">
                    {idx + 1}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono font-bold text-slate-900 border-r border-slate-200">
                    {student.admissionNo || student.studentId || '-'}
                  </td>
                  <td className="py-1.5 px-2 text-center font-mono text-slate-700 border-r border-slate-200">
                    {student.rollNo || '-'}
                  </td>
                  <td className="py-1.5 px-3 font-semibold text-slate-900 border-r border-slate-200">
                    {student.firstName} {student.lastName}
                  </td>
                  <td className="py-1.5 px-2.5 font-medium text-slate-800 border-r border-slate-200">
                    {student.classGrade} - {student.section}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono font-bold text-right text-slate-900 border-r border-slate-200">
                    ₹{bal.totalExpected.toLocaleString()}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono font-bold text-right text-emerald-800 border-r border-slate-200">
                    ₹{bal.totalPaid.toLocaleString()}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono font-bold text-right border-r border-slate-200 text-slate-900">
                    {bal.balance > 0 ? (
                      <span className="text-amber-800 font-bold">₹{bal.balance.toLocaleString()}</span>
                    ) : (
                      <span className="text-emerald-800">₹0</span>
                    )}
                  </td>
                  <td className="py-1.5 px-2.5 text-center font-bold border-r border-slate-200">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[9px] ${
                        bal.balance <= 0 && bal.totalPaid > 0
                          ? 'text-emerald-800 bg-emerald-50'
                          : bal.totalPaid > 0
                          ? 'text-sky-800 bg-sky-50'
                          : 'text-rose-800 bg-rose-50'
                      }`}
                    >
                      {bal.balance <= 0 && bal.totalPaid > 0 ? 'Fully Paid' : bal.totalPaid > 0 ? 'Partial' : 'Pending'}
                    </span>
                  </td>
                  <td className="py-1.5 px-2.5 text-center font-mono text-slate-700">
                    {bal.lastPaymentDate || 'No Payments'}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 font-bold border-t-2 border-slate-400 text-slate-900">
              <td colSpan={5} className="py-2 px-3 text-right uppercase tracking-wider border-r border-slate-300">
                Grand Summary Totals ({students.length} Scholars):
              </td>
              <td className="py-2 px-2.5 font-mono text-right border-r border-slate-300 text-slate-950 font-black">
                ₹{gradeWiseSummary.expected.toLocaleString()}
              </td>
              <td className="py-2 px-2.5 font-mono text-right border-r border-slate-300 text-emerald-800 font-black">
                ₹{gradeWiseSummary.collected.toLocaleString()}
              </td>
              <td className="py-2 px-2.5 font-mono text-right border-r border-slate-300 text-amber-800 font-black">
                ₹{gradeWiseSummary.pending.toLocaleString()}
              </td>
              <td colSpan={2} className="py-2 px-2.5 text-center font-mono text-[9px] text-slate-600">
                Collection Realization: {gradeWiseSummary.rate}%
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* 4. OFFICIAL FINANCIAL SIGNATURE & AUDIT BLOCK */}
      <div className="pt-6 border-t-2 border-slate-300 mt-6 grid grid-cols-3 gap-6 text-center text-[10px]">
        <div>
          <div className="h-10 border-b border-dashed border-slate-400 mb-1.5" />
          <div className="font-bold uppercase text-slate-900">Prepared By</div>
          <div className="text-slate-500">Cashier / Finance Desk Officer</div>
        </div>

        <div>
          <div className="h-10 border-b border-dashed border-slate-400 mb-1.5" />
          <div className="font-bold uppercase text-slate-900">Audited & Verified By</div>
          <div className="text-slate-500">Bursar / Accounts Superintendent</div>
        </div>

        <div>
          <div className="h-10 border-b border-dashed border-slate-400 mb-1.5" />
          <div className="font-bold uppercase text-slate-900">Approved & Countersigned</div>
          <div className="text-slate-500">Principal / Managing Director</div>
        </div>
      </div>

      {/* Confidentiality Footer */}
      <div className="mt-4 pt-2 border-t border-slate-200 text-center text-[9px] text-slate-400 font-mono">
        Authoritative Financial Fee Ledger — Generated by TEQVERSE School Management ERP • Legal & Financial Audit Document
      </div>
    </div>
  );
};
