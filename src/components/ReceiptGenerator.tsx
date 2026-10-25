import React, { useRef, useState } from 'react';
import {
  Printer,
  Download,
  X,
  CheckCircle2,
  Receipt,
  Building,
  CreditCard,
  Calendar,
  User,
  ShieldCheck,
  FileText,
  Copy,
  Check,
  Share2,
  Sparkles,
  Image as ImageIcon
} from 'lucide-react';
import { FeePayment, SchoolStoreData, Student } from '../types';
import { exportElementToPdf, safeHtml2Canvas } from '../utils/pdfExport';
import { generateClientFeeReceiptPdf } from '../utils/clientPdfGenerator';
import { renderBarcodeSvg, renderQrSvg } from '../utils/qrBarcode';

interface ReceiptGeneratorProps {
  receipt: FeePayment;
  store: SchoolStoreData;
  student?: Student;
  onClose: () => void;
}

// Convert numbers to Indian Currency words (e.g. 35000 -> Thirty Five Thousand Rupees Only)
function numberToIndianWords(num: number): string {
  if (!num || num === 0) return 'Zero Rupees Only';
  const a = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const convertTwoDigits = (n: number): string => {
    if (n < 20) return a[n];
    return `${b[Math.floor(n / 10)]} ${a[n % 10]}`.trim();
  };

  const convertThreeDigits = (n: number): string => {
    const hundred = Math.floor(n / 100);
    const rest = n % 100;
    const strHundred = hundred > 0 ? `${a[hundred]} Hundred` : '';
    const strRest = rest > 0 ? convertTwoDigits(rest) : '';
    return `${strHundred} ${strRest}`.trim();
  };

  let str = '';
  let n = Math.floor(num);

  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const remainder = n;

  if (crore > 0) str += `${convertTwoDigits(crore)} Crore `;
  if (lakh > 0) str += `${convertTwoDigits(lakh)} Lakh `;
  if (thousand > 0) str += `${convertTwoDigits(thousand)} Thousand `;
  if (remainder > 0) str += `${convertThreeDigits(remainder)} `;

  return `${str.trim()} Rupees Only`;
}

export const ReceiptGenerator: React.FC<ReceiptGeneratorProps> = ({
  receipt,
  store,
  student,
  onClose
}) => {
  const receiptRef = useRef<HTMLDivElement>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [copyType, setCopyType] = useState<'Parent' | 'Office'>('Parent');
  const [copiedNotification, setCopiedNotification] = useState(false);

  // Fallback to student from store if not provided directly
  const targetStudent =
    student ||
    store.students.find(s => s.id === receipt.studentId || s.admissionNo === receipt.admissionNo);

  const qrData = `TEQVERSE-RECEIPT|${store.profile.name}|${receipt.receiptNo}|${receipt.studentName}|ADM:${receipt.admissionNo}|PAID:₹${receipt.paidAmount}|DATE:${receipt.date}|TXN:${receipt.transactionRef || 'N/A'}`;
  const qrSvg = renderQrSvg(qrData, 76);
  const barcodeSvg = renderBarcodeSvg(receipt.receiptNo, 140, 28);

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    try {
      const doc = generateClientFeeReceiptPdf(receipt, store.profile, targetStudent, { copyType });
      doc.save(`Receipt_${receipt.receiptNo}_${receipt.studentName.replace(/\s+/g, '_')}.pdf`);
    } catch (e) {
      console.error('Error generating vector receipt PDF with jsPDF, trying canvas fallback:', e);
      if (receiptRef.current) {
        const fileName = `Receipt_${receipt.receiptNo}_${receipt.studentName.replace(/\s+/g, '_')}`;
        await exportElementToPdf(receiptRef.current, fileName, {
          format: 'a4',
          orientation: 'portrait',
          marginMm: 6,
          scale: 2.2
        });
      }
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleDownloadImage = async (format: 'png' | 'jpeg' = 'png') => {
    if (!receiptRef.current) return;
    try {
      const canvas = await safeHtml2Canvas(receiptRef.current, {
        scale: 2.5,
        useCORS: true,
        backgroundColor: '#ffffff'
      });
      const imgData = canvas.toDataURL(format === 'jpeg' ? 'image/jpeg' : 'image/png', 0.95);
      const link = document.createElement('a');
      link.href = imgData;
      link.download = `Receipt_${receipt.receiptNo}_${receipt.studentName.replace(/\s+/g, '_')}.${format}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Failed to export receipt image', err);
      alert('Unable to export image directly. You can use the Print or Download PDF option.');
    }
  };

  const handlePrint = () => {
    try {
      generateClientFeeReceiptPdf(receipt, store.profile, targetStudent, { copyType, autoPrint: true });
    } catch {
      window.print();
    }
  };

  const handleCopyDetails = () => {
    const details = `School: ${store.profile.name}\nReceipt No: ${receipt.receiptNo}\nStudent: ${receipt.studentName} (${receipt.admissionNo})\nClass: ${receipt.classGrade} - ${receipt.section}\nPaid Amount: ₹${receipt.paidAmount.toLocaleString()}\nDate: ${receipt.date}\nPayment Mode: ${receipt.paymentMode}\nTxn Ref: ${receipt.transactionRef || 'N/A'}`;
    navigator.clipboard.writeText(details);
    setCopiedNotification(true);
    setTimeout(() => setCopiedNotification(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto print:p-0 print:bg-white print:static print:overflow-visible">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-3xl max-h-[95vh] flex flex-col shadow-2xl overflow-hidden my-auto print:bg-white print:border-none print:shadow-none print:w-full print:max-w-none print:max-h-none print:m-0">
        {/* Top Control Bar (Hidden during Print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-950 border-b border-slate-800 shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30 flex items-center justify-center font-bold">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2 font-['Outfit']">
                Official Fee Payment Receipt Generator
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30">
                  {receipt.status === 'Paid' ? 'PAID IN FULL' : 'PARTIALLY CLEARED'}
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Ready for high-resolution vector PDF export & laser receipt printing
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Toggle Copy (Parent vs Office) */}
            <div className="flex p-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-bold">
              <button
                onClick={() => setCopyType('Parent')}
                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  copyType === 'Parent'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Parent Copy
              </button>
              <button
                onClick={() => setCopyType('Office')}
                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  copyType === 'Office'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Office Copy
              </button>
            </div>

            {/* Copy Details */}
            <button
              onClick={handleCopyDetails}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer transition-all"
              title="Copy receipt details to clipboard"
            >
              {copiedNotification ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400 font-bold">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copy</span>
                </>
              )}
            </button>

            {/* Download PDF Button */}
            <button
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-md shadow-emerald-600/25 transition-all cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}
            </button>

            {/* Download Image Button */}
            <button
              onClick={() => handleDownloadImage('png')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs cursor-pointer transition-all"
              title="Download Receipt as PNG / JPEG Image"
            >
              <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
              <span>Image</span>
            </button>

            {/* Print Button */}
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/25 transition-all cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Receipt
            </button>

            {/* Close */}
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Receipt Body */}
        <div className="overflow-y-auto p-4 sm:p-8 flex justify-center bg-slate-950/40">
          {/* THE OFFICIAL PRINTABLE RECEIPT DOCUMENT CONTAINER */}
          <div
            ref={receiptRef}
            id="official-fee-receipt"
            className="w-full max-w-[700px] bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-300 p-6 sm:p-8 font-sans print:m-0 print:p-6 print:border-none print:shadow-none print:w-full print:max-w-none"
          >
            {/* Copy Type Header Pill */}
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest font-mono">
                CBSE/STATE AFFILIATED INSTITUTION • GST REG: {store.profile.affiliationNo.split(' ')[0]}
              </span>
              <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-slate-900 text-white tracking-wider">
                {copyType.toUpperCase()} COPY
              </span>
            </div>

            {/* School Branding Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
              <div className="flex items-center gap-3.5">
                {/* School Emblem / Seal */}
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-900 via-indigo-950 to-slate-900 text-amber-400 flex items-center justify-center font-black text-2xl font-serif border-2 border-amber-400 shadow-md shrink-0">
                  {store.profile?.name?.[0] || 'T'}
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-slate-950 font-['Outfit'] tracking-tight leading-tight uppercase">
                    {store.profile.name}
                  </h1>
                  <p className="text-xs text-slate-600 font-medium mt-0.5">
                    {store.profile.address}, {store.profile.city} - {store.profile.pincode}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Affiliation: <strong>{store.profile.affiliationNo}</strong> • Board: {store.profile.board} • Helpline: {store.profile.phone}
                  </p>
                </div>
              </div>

              {/* Verified Badge */}
              <div className="text-right shrink-0">
                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Official Receipt
                </div>
                <div className="text-[10px] text-slate-500 font-mono mt-1">
                  Session: {store.profile.academicYear}
                </div>
              </div>
            </div>

            {/* Receipt Title Banner */}
            <div className="bg-slate-100 border-x border-b border-slate-300 py-1.5 px-3 text-center my-3 rounded-md">
              <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900 font-['Outfit']">
                Fee Collection Tax Invoice & Payment Acknowledgement
              </h2>
            </div>

            {/* Meta Particulars Grid (Receipt No, Date, Student Details) */}
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs mb-4">
              <div className="space-y-1.5">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Receipt Number</span>
                  <span className="font-mono font-black text-sm text-sky-800">{receipt.receiptNo}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Scholar Name</span>
                  <span className="font-bold text-slate-900 text-sm">{receipt.studentName}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Admission Number</span>
                  <span className="font-mono font-bold text-slate-700">{receipt.admissionNo}</span>
                </div>
                {targetStudent?.fatherName && (
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Parent / Guardian</span>
                    <span className="font-medium text-slate-800">{targetStudent.fatherName}</span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 text-right">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Payment Date</span>
                  <span className="font-bold text-slate-900">{receipt.date}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Class Grade & Section</span>
                  <span className="font-bold text-slate-900">
                    {receipt.classGrade} - Section {receipt.section}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Payment Channel</span>
                  <span className="inline-block px-2 py-0.5 rounded bg-blue-100 text-blue-900 font-bold text-[10px]">
                    {receipt.paymentMode}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Txn Reference</span>
                  <span className="font-mono text-[11px] text-slate-600 font-bold">
                    {receipt.transactionRef || 'CASH-COUNTER'}
                  </span>
                </div>
              </div>
            </div>

            {/* Fee Itemization Breakdown Table */}
            <div className="border border-slate-300 rounded-xl overflow-hidden mb-4">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 border-b border-slate-300 text-slate-700 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Fee Category & Particulars</th>
                    <th className="py-2.5 px-3">Term / Frequency</th>
                    <th className="py-2.5 px-3 text-right">Gross Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {receipt.items && receipt.items.length > 0 ? (
                    receipt.items.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2 px-3 text-slate-400 font-mono text-[11px]">{idx + 1}</td>
                        <td className="py-2 px-3">
                          <div className="font-bold text-slate-900">{item.title}</div>
                          <div className="text-[10px] text-slate-500">{item.category}</div>
                        </td>
                        <td className="py-2 px-3 text-slate-600 text-[11px]">Academic Term 2026</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                          ₹{item.amount.toLocaleString()}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="py-2 px-3 text-slate-400 font-mono text-[11px]">1</td>
                      <td className="py-2 px-3">
                        <div className="font-bold text-slate-900">{receipt.feeHead}</div>
                        <div className="text-[10px] text-slate-500">{receipt.category || 'Tuition Fee'}</div>
                      </td>
                      <td className="py-2 px-3 text-slate-600 text-[11px]">Academic Session</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                        ₹{receipt.totalAmount.toLocaleString()}
                      </td>
                    </tr>
                  )}

                  {/* Subtotal Calculation Rows */}
                  <tr className="bg-slate-50/70 border-t border-slate-200 text-slate-700">
                    <td colSpan={3} className="py-2 px-3 font-semibold text-right text-xs">
                      Subtotal (Gross Fee Amount):
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold">
                      ₹{receipt.totalAmount.toLocaleString()}
                    </td>
                  </tr>

                  {receipt.discount > 0 && (
                    <tr className="text-emerald-700 bg-emerald-50/50">
                      <td colSpan={3} className="py-1.5 px-3 font-semibold text-right text-xs italic">
                        Merit Scholarship / Concession Discount:
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono font-bold">
                        -₹{receipt.discount.toLocaleString()}
                      </td>
                    </tr>
                  )}

                  {/* Total Paid Row */}
                  <tr className="bg-slate-900 text-white font-bold text-sm">
                    <td colSpan={3} className="py-2.5 px-3 text-right uppercase tracking-wider font-['Outfit']">
                      Net Amount Cleared & Paid:
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-base font-black text-amber-300">
                      ₹{receipt.paidAmount.toLocaleString()}
                    </td>
                  </tr>

                  {/* Outstanding Due Row */}
                  {receipt.dueAmount > 0 && (
                    <tr className="text-amber-800 bg-amber-50">
                      <td colSpan={3} className="py-2 px-3 font-bold text-right text-xs">
                        Remaining Outstanding Balance Due:
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-amber-900">
                        ₹{receipt.dueAmount.toLocaleString()}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Amount In Words */}
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs mb-4 flex items-start gap-2">
              <span className="font-bold text-slate-700 uppercase text-[10px] shrink-0 mt-0.5">
                Amount In Words:
              </span>
              <span className="font-semibold text-sky-900 italic">
                {numberToIndianWords(receipt.paidAmount)}
              </span>
            </div>

            {/* Remarks / Notes */}
            {receipt.remarks && (
              <div className="text-[11px] text-slate-600 mb-4 px-1">
                <strong>Remarks:</strong> {receipt.remarks}
              </div>
            )}

            {/* Terms & Verification Block */}
            <div className="grid grid-cols-12 gap-3 items-center border-t border-b border-slate-200 py-3 mb-5">
              <div className="col-span-8 text-[9px] text-slate-500 leading-relaxed space-y-0.5">
                <strong className="text-slate-800 block text-[10px]">Terms & Conditions:</strong>
                <p>1. Fees once deposited are non-refundable and non-transferable under any circumstances.</p>
                <p>2. Payments via Cheque / UPI / NetBanking are subject to final bank credit and realization.</p>
                <p>3. Please preserve this official tax receipt for Income Tax Rebate deduction u/s 80C.</p>
              </div>

              <div className="col-span-4 flex flex-col items-center justify-center">
                <div className="w-16 h-16" dangerouslySetInnerHTML={{ __html: qrSvg }} />
                <span className="text-[8px] font-mono font-bold text-slate-400 mt-1 uppercase">
                  Scan to Verify
                </span>
              </div>
            </div>

            {/* Barcode & Dual Signatures Block */}
            <div className="flex items-end justify-between pt-2">
              <div className="flex flex-col items-start">
                <div className="w-32 h-6" dangerouslySetInnerHTML={{ __html: barcodeSvg }} />
                <span className="font-mono text-[9px] text-slate-400 font-bold mt-0.5">
                  {receipt.receiptNo}
                </span>
                <span className="text-[9px] text-slate-400">
                  Cashier: {receipt.collectedBy}
                </span>
              </div>

              <div className="text-center">
                <div className="w-28 border-b border-slate-400 mb-1" />
                <span className="text-[10px] font-medium text-slate-600 block">Parent / Depositor</span>
              </div>

              <div className="text-center">
                <div className="w-32 border-b-2 border-slate-900 mb-1" />
                <span className="text-[10px] font-black text-slate-900 uppercase tracking-wider block">
                  Bursar & Accounts Seal
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
