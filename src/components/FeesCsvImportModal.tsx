import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  CreditCard,
  DollarSign,
  Calendar,
  Check,
  FileText,
  HelpCircle,
  Sparkles,
  Users
} from 'lucide-react';
import { SchoolStoreData, FeePayment, Student } from '../types';
import { exportToCsv, parseCsvString } from '../services/schoolStore';

interface FeesCsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onImportSuccess?: (count: number) => void;
}

interface ParsedFeeRow {
  rowNum: number;
  admissionNo: string;
  studentName: string;
  classGrade: string;
  section: string;
  feeHead: string;
  paidAmount: number;
  date: string;
  paymentMode: string;
  transactionRef: string;
  remarks: string;
  matchedStudent?: Student;
  isValid: boolean;
  errors: string[];
}

export const FeesCsvImportModal: React.FC<FeesCsvImportModalProps> = ({
  isOpen,
  onClose,
  store,
  onUpdateStore,
  onImportSuccess
}) => {
  const [csvText, setCsvText] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [parsedRows, setParsedRows] = useState<ParsedFeeRow[]>([]);
  const [viewFilter, setViewFilter] = useState<'all' | 'valid' | 'invalid'>('all');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Generate and download sample CSV template pre-populated with active students
  const handleDownloadSampleCsv = () => {
    const sampleStudents = store.students.slice(0, 5);
    const today = new Date().toISOString().split('T')[0];

    const sampleRows = sampleStudents.map((s, idx) => ({
      'Admission No': s.admissionNo,
      'Student Name': `${s.firstName} ${s.lastName}`,
      'Class': s.classGrade,
      'Section': s.section || 'A',
      'Fee Head': idx % 2 === 0 ? 'Tuition Fee (Term 1)' : 'Bus Transport Fee (Q2)',
      'Paid Amount': idx % 2 === 0 ? 35000 : 14000,
      'Date': today,
      'Payment Mode': idx % 2 === 0 ? 'UPI / QR' : 'Bank Transfer (NEFT)',
      'Transaction Ref': `TXN-SMP-${1000 + idx}`,
      'Remarks': 'Quarterly fee collection payment'
    }));

    exportToCsv(
      sampleRows,
      `Fee_Collection_Import_Template_${today}.csv`
    );
  };

  const processCsvContent = (content: string, name: string) => {
    setFileName(name);
    setCsvText(content);

    const rawObjects = parseCsvString<Record<string, string>>(content);
    if (rawObjects.length === 0) {
      setParsedRows([]);
      return;
    }

    const studentsMapByAdm = new Map<string, Student>();
    store.students.forEach(s => {
      studentsMapByAdm.set(s.admissionNo.toLowerCase().trim(), s);
      if (s.studentId) studentsMapByAdm.set(s.studentId.toLowerCase().trim(), s);
    });

    const validated: ParsedFeeRow[] = rawObjects.map((raw, index) => {
      const rowNum = index + 2;
      const errors: string[] = [];

      // Normalize key lookup
      const getVal = (possibleKeys: string[]) => {
        for (const k of possibleKeys) {
          const foundKey = Object.keys(raw).find(
            rk => rk.toLowerCase().trim() === k.toLowerCase().trim()
          );
          if (foundKey && raw[foundKey] !== undefined) {
            return raw[foundKey].trim();
          }
        }
        return '';
      };

      const admissionNo = getVal(['Admission No', 'AdmissionNo', 'Adm No', 'Student ID', 'Admission Number']);
      const studentName = getVal(['Student Name', 'StudentName', 'Name', 'Scholar Name']);
      const classGrade = getVal(['Class', 'Grade', 'Class Grade', 'ClassGrade']);
      const section = getVal(['Section', 'Sec']) || 'A';
      const feeHead = getVal(['Fee Head', 'FeeHead', 'Particulars', 'Category', 'Description']) || 'Tuition Fee';
      const rawAmount = getVal(['Paid Amount', 'PaidAmount', 'Amount', 'Fee Paid', 'Paid Amount (₹)']);
      const date = getVal(['Date', 'Payment Date', 'Paid Date']) || new Date().toISOString().split('T')[0];
      const paymentMode = getVal(['Payment Mode', 'PaymentMode', 'Mode', 'Method']) || 'UPI / QR';
      const transactionRef = getVal(['Transaction Ref', 'TransactionRef', 'Txn Ref', 'Reference', 'UTR']) || `TXN-${Date.now()}-${index}`;
      const remarks = getVal(['Remarks', 'Notes', 'Comment']) || 'CSV imported fee payment';

      const amountNum = parseFloat(rawAmount.replace(/[^\d.-]/g, ''));

      if (!admissionNo) {
        errors.push('Admission number is required');
      }

      if (isNaN(amountNum) || amountNum <= 0) {
        errors.push('Valid positive paid amount is required');
      }

      const matchedStudent = admissionNo ? studentsMapByAdm.get(admissionNo.toLowerCase()) : undefined;
      if (!matchedStudent && admissionNo) {
        errors.push(`No student found with admission no "${admissionNo}"`);
      }

      return {
        rowNum,
        admissionNo: admissionNo || matchedStudent?.admissionNo || '',
        studentName: studentName || (matchedStudent ? `${matchedStudent.firstName} ${matchedStudent.lastName}` : 'Unknown Scholar'),
        classGrade: classGrade || matchedStudent?.classGrade || 'Grade 10',
        section: section || matchedStudent?.section || 'A',
        feeHead,
        paidAmount: isNaN(amountNum) ? 0 : amountNum,
        date,
        paymentMode,
        transactionRef,
        remarks,
        matchedStudent,
        isValid: errors.length === 0,
        errors
      };
    });

    setParsedRows(validated);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = event => {
      const content = event.target?.result as string;
      processCsvContent(content, file.name);
    };
    reader.readAsText(file);
  };

  const validRows = parsedRows.filter(r => r.isValid);
  const invalidRows = parsedRows.filter(r => !r.isValid);
  const totalAmountToImport = validRows.reduce((acc, r) => acc + r.paidAmount, 0);

  const displayRows =
    viewFilter === 'valid'
      ? validRows
      : viewFilter === 'invalid'
      ? invalidRows
      : parsedRows;

  const handleExecuteImport = () => {
    if (validRows.length === 0) {
      alert('No valid fee records found to import.');
      return;
    }

    setIsProcessing(true);

    const newPayments: FeePayment[] = validRows.map((r, i) => ({
      id: `pay-csv-${Date.now()}-${i}`,
      receiptNo: `${store.profile.receiptPrefix}-${String(store.payments.length + i + 101).padStart(4, '0')}`,
      studentId: r.matchedStudent?.id || `std-${r.admissionNo}`,
      studentName: r.studentName,
      admissionNo: r.admissionNo,
      classGrade: r.classGrade,
      section: r.section,
      date: r.date,
      feeHead: r.feeHead,
      category: r.feeHead.includes('Bus') ? 'Bus Transport Fee' : 'Tuition Fee',
      items: [
        {
          id: `item-${Date.now()}-${i}`,
          category: r.feeHead.includes('Bus') ? 'Bus Transport Fee' : 'Tuition Fee',
          title: r.feeHead,
          amount: r.paidAmount,
          isCustom: false
        }
      ],
      totalAmount: r.paidAmount,
      discount: 0,
      fine: 0,
      paidAmount: r.paidAmount,
      dueAmount: 0,
      paymentMode: r.paymentMode as any,
      transactionRef: r.transactionRef,
      status: 'Paid',
      collectedBy: 'CSV Bulk Treasury Import',
      remarks: r.remarks
    }));

    onUpdateStore(prev => ({
      ...prev,
      payments: [...newPayments, ...prev.payments]
    }));

    setIsProcessing(false);
    if (onImportSuccess) {
      onImportSuccess(validRows.length);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-emerald-50 via-teal-50/40 to-sky-50/20 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-md shadow-emerald-500/20">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Bulk Import Fee Payment Receipts (CSV)
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                  Treasury Tool
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Upload bank collection spreadsheets or point-of-sale registers for batch receipt generation.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 custom-scrollbar">
          
          {/* Upload Dropzone & Sample Download Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 rounded-2xl p-6 text-center transition-colors bg-slate-50/50 dark:bg-slate-950/40 flex flex-col items-center justify-center">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileUpload}
                className="hidden"
              />
              <Upload className="w-8 h-8 text-emerald-500 mb-2" />
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {fileName ? `Loaded: ${fileName}` : 'Choose Fee Collection CSV File'}
              </div>
              <p className="text-[11px] text-slate-500 mt-1 mb-3">
                Drag and drop CSV with columns: Admission No, Student Name, Fee Head, Paid Amount, Date, Mode
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm cursor-pointer transition-all flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Browse Local CSV</span>
              </button>
            </div>

            {/* Template Card */}
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-emerald-50/30 dark:bg-emerald-950/20 flex flex-col justify-between">
              <div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-1">
                  <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Sample Fee Template
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Download a pre-filled CSV template formatted with active school admission numbers and standard fee heads.
                </p>
              </div>

              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                className="w-full mt-4 py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-slate-700 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Sample CSV</span>
              </button>
            </div>
          </div>

          {/* Parsed Summary Strip */}
          {parsedRows.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-4 flex-wrap text-xs">
                  <div>
                    <span className="text-slate-400 font-semibold block text-[10px]">TOTAL ROWS</span>
                    <span className="text-base font-extrabold text-slate-900 dark:text-white">{parsedRows.length} Records</span>
                  </div>
                  <div className="h-7 w-px bg-slate-200 dark:bg-slate-800" />
                  <div>
                    <span className="text-emerald-500 font-semibold block text-[10px]">VALID TO IMPORT</span>
                    <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">{validRows.length} Receipts</span>
                  </div>
                  <div className="h-7 w-px bg-slate-200 dark:bg-slate-800" />
                  <div>
                    <span className="text-slate-400 font-semibold block text-[10px]">TOTAL REVENUE</span>
                    <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">₹{totalAmountToImport.toLocaleString()}</span>
                  </div>
                  {invalidRows.length > 0 && (
                    <>
                      <div className="h-7 w-px bg-slate-200 dark:border-slate-800" />
                      <div>
                        <span className="text-rose-500 font-semibold block text-[10px]">ISSUES / NOT FOUND</span>
                        <span className="text-base font-extrabold text-rose-600">{invalidRows.length} Rows</span>
                      </div>
                    </>
                  )}
                </div>

                {/* Filter Tabs */}
                <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold">
                  <button
                    onClick={() => setViewFilter('all')}
                    className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                      viewFilter === 'all' ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white' : 'text-slate-400'
                    }`}
                  >
                    All ({parsedRows.length})
                  </button>
                  <button
                    onClick={() => setViewFilter('valid')}
                    className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                      viewFilter === 'valid' ? 'bg-emerald-600 text-white' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    Valid ({validRows.length})
                  </button>
                  {invalidRows.length > 0 && (
                    <button
                      onClick={() => setViewFilter('invalid')}
                      className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                        viewFilter === 'invalid' ? 'bg-rose-600 text-white' : 'text-rose-500'
                      }`}
                    >
                      Errors ({invalidRows.length})
                    </button>
                  )}
                </div>
              </div>

              {/* Table Preview */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
                <div className="overflow-x-auto max-h-[320px]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase font-bold">
                      <tr>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">Admission No</th>
                        <th className="py-2.5 px-3">Scholar Name</th>
                        <th className="py-2.5 px-3">Class & Sec</th>
                        <th className="py-2.5 px-3">Fee Particulars</th>
                        <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Mode</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                      {displayRows.map(row => (
                        <tr
                          key={row.rowNum}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                            !row.isValid ? 'bg-rose-50/40 dark:bg-rose-950/20' : ''
                          }`}
                        >
                          <td className="py-2 px-3">
                            {row.isValid ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Valid
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 text-rose-600 font-bold text-[11px]"
                                title={row.errors.join(', ')}
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {row.errors[0]}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700 dark:text-slate-300">
                            {row.admissionNo || '—'}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                            {row.studentName}
                          </td>
                          <td className="py-2 px-3">
                            {row.classGrade}-{row.section}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-700 dark:text-slate-300">
                            {row.feeHead}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                            ₹{row.paidAmount.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-500">
                            {row.date}
                          </td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                            {row.paymentMode}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {validRows.length > 0 && (
              <span>
                Ready to generate <strong>{validRows.length}</strong> tax payment receipts.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleExecuteImport}
              disabled={validRows.length === 0 || isProcessing}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer transition-all flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>{isProcessing ? 'Importing...' : `Import ${validRows.length} Payments`}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
