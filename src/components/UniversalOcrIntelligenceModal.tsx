import React, { useState, useRef } from 'react';
import {
  FileText,
  Upload,
  Camera,
  CheckCircle2,
  AlertTriangle,
  X,
  Sparkles,
  Download,
  FileSpreadsheet,
  FileCode,
  Eye,
  Check,
  RotateCw,
  Search,
  ShieldCheck,
  Copy,
  Layers,
  Award,
  CreditCard,
  UserCheck,
  Building,
  AlertCircle
} from 'lucide-react';
import { SchoolStoreData, OcrExtractedDocument, OcrExtractedField } from '../types';
import {
  processUniversalDocumentOcr,
  exportDocumentToWordDoc,
  exportDocumentToExcelCsv
} from '../services/geminiAiService';

interface UniversalOcrIntelligenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  initialDocumentType?: string;
}

const SUPPORTED_DOC_TYPES = [
  'Aadhaar / National ID',
  'PAN Card',
  'Birth Certificate',
  'Transfer Certificate (TC)',
  'Study / Bonafide Certificate',
  'Academic Marksheet (10th / 12th)',
  'Fee Receipt / Invoices',
  'Teacher / Staff Appointment Letter',
  'Question Paper / Examination Document',
  'General School Circular / Notice'
];

export const UniversalOcrIntelligenceModal: React.FC<UniversalOcrIntelligenceModalProps> = ({
  isOpen,
  onClose,
  store,
  onUpdateStore,
  initialDocumentType
}) => {
  const [selectedDocType, setSelectedDocType] = useState<string>(
    initialDocumentType || 'Aadhaar / National ID'
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [extractedDoc, setExtractedDoc] = useState<OcrExtractedDocument | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'fields' | 'table' | 'rawText'>('fields');
  const [searchFilter, setSearchFilter] = useState('');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  // Link to specific student
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    store.students[0]?.id || ''
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setSaveSuccessMsg(null);
    setDuplicateWarning(null);

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target?.result as string;
      setPreviewDataUrl(base64);

      try {
        const result = await processUniversalDocumentOcr(
          {
            name: file.name,
            type: file.type,
            base64
          },
          selectedDocType
        );

        // Check for duplicates
        const existingDocs = store.ocrDocuments || [];
        const isDuplicate = existingDocs.some(
          d => d.fileName === file.name || (d.extractedFields.some(f => f.fieldKey === 'aadhaarNo' && f.value === result.extractedFields.find(rf => rf.fieldKey === 'aadhaarNo')?.value))
        );

        if (isDuplicate) {
          result.isDuplicate = true;
          setDuplicateWarning(`Duplicate Document Detected: An identical record or Aadhaar number already exists in the institutional repository.`);
        }

        setExtractedDoc(result);
      } catch (err) {
        console.error('OCR processing error:', err);
      } finally {
        setIsProcessing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFieldChange = (index: number, newValue: string) => {
    if (!extractedDoc) return;
    const updated = [...extractedDoc.extractedFields];
    updated[index].value = newValue;
    setExtractedDoc({
      ...extractedDoc,
      extractedFields: updated
    });
  };

  const handleApproveAndSave = () => {
    if (!extractedDoc) return;

    const approvedDoc: OcrExtractedDocument = {
      ...extractedDoc,
      status: 'Approved',
      approvedBy: 'Super Admin (Registrar)',
      approvedAt: new Date().toISOString(),
      mappedStudentId: selectedStudentId
    };

    if (onUpdateStore) {
      onUpdateStore(prev => ({
        ...prev,
        ocrDocuments: [approvedDoc, ...(prev.ocrDocuments || [])],
        // Optionally update student profile if matching fields found
        students: prev.students.map(s => {
          if (s.id === selectedStudentId) {
            const aadhaar = approvedDoc.extractedFields.find(f => f.fieldKey === 'aadhaarNo')?.value;
            const dob = approvedDoc.extractedFields.find(f => f.fieldKey === 'dob')?.value;
            return {
              ...s,
              aadhaarNo: aadhaar || s.aadhaarNo,
              dob: dob || s.dob
            };
          }
          return s;
        })
      }));
    }

    setSaveSuccessMsg(`Verified & Saved: Document has been officially attested and linked to student record.`);
    setTimeout(() => {
      setSaveSuccessMsg(null);
    }, 3500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md overflow-hidden animate-fadeIn">
      <div className="bg-white dark:bg-[#031124] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-6xl shadow-2xl overflow-hidden flex flex-col h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-sky-600 via-indigo-600 to-sky-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-inner">
              <Sparkles className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                  Universal Document OCR &amp; Intelligence Engine
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-white/20 text-white border border-white/20">
                  AI + OCR
                </span>
              </div>
              <p className="text-xs text-sky-100">
                Aadhaar, Marksheets, TC, Invoices, Certificates &amp; Admission Forms • Auto Form-Fill with Human Review
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden File Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.bmp"
          onChange={handleFileUpload}
          className="hidden"
        />

        {/* Body Content */}
        <div className="flex-1 p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Upload & Document Controls */}
          <div className="lg:col-span-4 space-y-4">
            {/* Document Type Selector */}
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Target Document Classification
              </label>
              <select
                value={selectedDocType}
                onChange={e => setSelectedDocType(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500 font-semibold"
              >
                {SUPPORTED_DOC_TYPES.map((t, idx) => (
                  <option key={idx} value={t}>{t}</option>
                ))}
              </select>
            </div>

            {/* Target Student Link */}
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Link to Scholar Registry
              </label>
              <select
                value={selectedStudentId}
                onChange={e => setSelectedStudentId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500"
              >
                {store.students.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} ({s.admissionNo}) • {s.classGrade}-{s.section}
                  </option>
                ))}
              </select>
            </div>

            {/* Upload Area / Dropzone */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-sky-400/60 dark:border-sky-500/40 rounded-3xl p-6 text-center bg-sky-50/30 dark:bg-sky-950/20 hover:bg-sky-50/60 dark:hover:bg-sky-950/40 transition-all cursor-pointer group"
            >
              <div className="w-12 h-12 rounded-2xl bg-sky-500/10 text-sky-500 flex items-center justify-center mx-auto mb-3 group-hover:scale-110 transition-transform">
                <Upload className="w-6 h-6" />
              </div>
              <h4 className="text-xs font-black text-slate-900 dark:text-white">
                Upload Scanned Document or Photo
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                PDF, JPG, PNG, WEBP or Mobile Camera Scan
              </p>
              <span className="inline-block mt-3 px-3 py-1 rounded-lg text-[10px] font-bold bg-sky-600 text-white shadow-xs">
                Select File to Scan
              </span>
            </div>

            {/* Document Thumbnail Preview if loaded */}
            {previewDataUrl && (
              <div className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
                <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1.5">
                  Uploaded Document Scan
                </span>
                <div className="w-full h-36 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 flex items-center justify-center border border-slate-300 dark:border-slate-700">
                  <img
                    src={previewDataUrl}
                    alt="Uploaded preview"
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>
            )}

            {/* Duplicate Notice */}
            {duplicateWarning && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-500 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{duplicateWarning}</span>
              </div>
            )}

            {/* Success Notice */}
            {saveSuccessMsg && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-xs text-emerald-400 flex items-start gap-2 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{saveSuccessMsg}</span>
              </div>
            )}
          </div>

          {/* Right Column: OCR Results & Human Approval Panel */}
          <div className="lg:col-span-8 space-y-4">
            {isProcessing ? (
              <div className="h-96 rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 flex flex-col items-center justify-center p-8 text-center">
                <Sparkles className="w-10 h-10 text-sky-500 animate-spin mb-3" />
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Universal OCR Engine Processing...
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mt-1">
                  Recognizing headings, table matrices, Aadhaar credentials, and academic data points with confidence scoring.
                </p>
              </div>
            ) : extractedDoc ? (
              <div className="space-y-4">
                {/* Result Top Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-sm text-slate-900 dark:text-white">
                        {extractedDoc.documentType}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                        {extractedDoc.confidence}% Confidence
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-400 border border-sky-500/30">
                        {extractedDoc.classification}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Filename: {extractedDoc.fileName} • Human Review &amp; Attestation Required
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={() => exportDocumentToWordDoc(extractedDoc)}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                      title="Export formatted Word Document (.doc)"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Export Word</span>
                    </button>

                    <button
                      onClick={() => exportDocumentToExcelCsv(extractedDoc)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                      title="Export extracted ledger to Excel / CSV"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Export Excel</span>
                    </button>

                    <button
                      onClick={handleApproveAndSave}
                      className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Approve &amp; Save</span>
                    </button>
                  </div>
                </div>

                {/* View Tabs */}
                <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                  <button
                    onClick={() => setActiveTab('fields')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      activeTab === 'fields'
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Extracted Fields ({extractedDoc.extractedFields.length})
                  </button>
                  {extractedDoc.extractedTable && (
                    <button
                      onClick={() => setActiveTab('table')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        activeTab === 'table'
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Tabular Data ({extractedDoc.extractedTable.rows.length} Rows)
                    </button>
                  )}
                  <button
                    onClick={() => setActiveTab('rawText')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      activeTab === 'rawText'
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Raw OCR Transcript
                  </button>
                </div>

                {/* Tab 1: Extracted Fields Grid */}
                {activeTab === 'fields' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[46vh] overflow-y-auto pr-1">
                      {extractedDoc.extractedFields.map((field, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              {field.label}
                            </span>
                            <span
                              className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded font-mono ${
                                field.confidence >= 95
                                  ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                                  : field.confidence >= 85
                                  ? 'bg-sky-500/10 text-sky-400 border border-sky-500/20'
                                  : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                              }`}
                            >
                              {field.confidence}% Confidence
                            </span>
                          </div>

                          <input
                            type="text"
                            value={field.value}
                            onChange={e => handleFieldChange(idx, e.target.value)}
                            className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-sky-500 transition-colors"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tab 2: Tabular Ledger */}
                {activeTab === 'table' && extractedDoc.extractedTable && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden max-h-[46vh] overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100 dark:bg-slate-800 font-bold uppercase text-[10px] text-slate-600 dark:text-slate-300">
                        <tr>
                          {extractedDoc.extractedTable.headers.map((h, i) => (
                            <th key={i} className="p-3">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {extractedDoc.extractedTable.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-900/60">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="p-3 font-medium text-slate-800 dark:text-slate-200">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Tab 3: Raw Transcript */}
                {activeTab === 'rawText' && (
                  <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 max-h-[46vh] overflow-y-auto">
                    <pre className="text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {extractedDoc.rawText}
                    </pre>
                  </div>
                )}
              </div>
            ) : (
              <div className="h-96 rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 flex flex-col items-center justify-center p-8 text-center text-slate-400">
                <FileText className="w-12 h-12 mb-2 opacity-40 text-sky-400" />
                <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  No Document Uploaded Yet
                </h4>
                <p className="text-xs max-w-sm mt-1">
                  Upload an Aadhaar card, board marksheet, transfer certificate, or fee challan on the left to extract structured fields instantly.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Encrypted local processing • AI Extracted → Human Verified → Confirmed</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold cursor-pointer transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
