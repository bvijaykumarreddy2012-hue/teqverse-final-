import React, { useState, useRef, useEffect } from 'react';
import {
  FileText,
  Upload,
  CheckCircle2,
  AlertTriangle,
  X,
  Sparkles,
  FileSpreadsheet,
  Check,
  RotateCw,
  Search,
  ShieldCheck,
  AlertCircle,
  Eye,
  Trash2,
  RefreshCw,
  ArrowRight,
  Camera
} from 'lucide-react';
import { Camera as CapacitorCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { androidPermissionService } from '../services/androidPermissionService';
import { SchoolStoreData, OcrExtractedDocument, OcrExtractedField } from '../types';
import {
  processUniversalDocumentOcr,
  exportDocumentToWordDoc,
  exportDocumentToExcelCsv
} from '../services/geminiAiService';

export type OcrLifecycleState =
  | 'IDLE'
  | 'FILE_SELECTED'
  | 'PROCESSING'
  | 'SUCCESS'
  | 'ERROR'
  | 'CANCELLED';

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

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/bmp',
  'application/pdf'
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

  // Formal State Machine: IDLE -> FILE_SELECTED -> PROCESSING -> SUCCESS / ERROR / CANCELLED
  const [ocrState, setOcrState] = useState<OcrLifecycleState>('IDLE');
  const [selectedFileMeta, setSelectedFileMeta] = useState<{
    file?: File;
    name: string;
    size: number;
    type: string;
    base64: string;
  } | null>(null);

  const [extractedDoc, setExtractedDoc] = useState<OcrExtractedDocument | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'fields' | 'table' | 'rawText'>('fields');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [validationWarning, setValidationWarning] = useState<string | null>(null);

  // Link to specific student
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    store.students[0]?.id || ''
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraCaptureInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const handleCameraCapture = async () => {
    if (ocrState === 'PROCESSING') return;
    setValidationWarning(null);
    setErrorMessage(null);

    if (Capacitor.isNativePlatform()) {
      try {
        const perm = await androidPermissionService.checkPermission('camera');
        if (perm.state !== 'granted') {
          const req = await androidPermissionService.requestPermission('camera');
          if (req.state !== 'granted') {
            setErrorMessage('Camera permission was not granted by Android.');
            return;
          }
        }

        const photo = await CapacitorCamera.getPhoto({
          quality: 90,
          allowEditing: false,
          resultType: CameraResultType.DataUrl,
          source: CameraSource.Camera
        });

        if (photo.dataUrl) {
          setPreviewDataUrl(photo.dataUrl);
          setSelectedFileMeta({
            name: `camera_ocr_${Date.now()}.jpg`,
            size: Math.round(photo.dataUrl.length * 0.75),
            type: 'image/jpeg',
            base64: photo.dataUrl
          });
          setOcrState('FILE_SELECTED');
        }
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('user cancelled')) {
          return;
        }
        console.error('[OCR Camera] Error:', err);
        setErrorMessage(`Camera capture error: ${msg}`);
      }
    } else {
      cameraCaptureInputRef.current?.click();
    }
  };

  // Sync initial student ID if store students change
  useEffect(() => {
    if (!selectedStudentId && store.students.length > 0) {
      setSelectedStudentId(store.students[0].id);
    }
  }, [store.students, selectedStudentId]);

  // Clean up when modal closes
  useEffect(() => {
    if (!isOpen) {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      setOcrState('IDLE');
      setSelectedFileMeta(null);
      setPreviewDataUrl(null);
      setExtractedDoc(null);
      setErrorMessage(null);
      setValidationWarning(null);
      setSaveSuccessMsg(null);
      setDuplicateWarning(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // File validation
  const validateFile = (file: File): { valid: boolean; error?: string } => {
    if (!file || file.size === 0) {
      return { valid: false, error: 'The selected file is empty (0 bytes). Please choose a valid document.' };
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return {
        valid: false,
        error: `File size (${(file.size / 1024 / 1024).toFixed(1)} MB) exceeds maximum allowed limit of 15 MB.`
      };
    }
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    const isAllowedExt = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(ext);
    const isAllowedMime = ALLOWED_MIME_TYPES.some(m => file.type.toLowerCase().includes(m.split('/')[1]));
    if (!isAllowedExt && !isAllowedMime) {
      return {
        valid: false,
        error: `Unsupported file format (${ext || file.type}). Supported formats: PDF, JPG, PNG, WEBP, and BMP.`
      };
    }
    return { valid: true };
  };

  // Step 1: User selects or drops a document -> transition to FILE_SELECTED
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Always reset input value immediately so user can re-select the same file if desired
    e.target.value = '';

    if (!file) return;

    setValidationWarning(null);
    setErrorMessage(null);
    setSaveSuccessMsg(null);
    setDuplicateWarning(null);

    const validation = validateFile(file);
    if (!validation.valid) {
      setErrorMessage(validation.error || 'Invalid file selected.');
      setOcrState('ERROR');
      return;
    }

    const reader = new FileReader();

    reader.onload = event => {
      const base64 = event.target?.result as string;
      setPreviewDataUrl(base64);
      setSelectedFileMeta({
        file,
        name: file.name,
        size: file.size,
        type: file.type || 'application/pdf',
        base64
      });
      setOcrState('FILE_SELECTED');
    };

    reader.onerror = () => {
      setErrorMessage('Failed to read the document file from disk. Please check file permissions and try again.');
      setOcrState('ERROR');
    };

    reader.onabort = () => {
      setOcrState('CANCELLED');
    };

    reader.readAsDataURL(file);
  };

  // Helper to load sample files for instant zero-dependency testing
  const handleLoadSample = (sampleType: 'aadhaar' | 'marksheet' | 'tc') => {
    setValidationWarning(null);
    setErrorMessage(null);
    setSaveSuccessMsg(null);
    setDuplicateWarning(null);

    if (sampleType === 'aadhaar') {
      setSelectedDocType('Aadhaar / National ID');
      setSelectedFileMeta({
        name: 'sample_student_aadhaar_card.jpg',
        size: 342000,
        type: 'image/jpeg',
        base64: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/'
      });
      setPreviewDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/');
    } else if (sampleType === 'marksheet') {
      setSelectedDocType('Academic Marksheet (10th / 12th)');
      setSelectedFileMeta({
        name: 'cbse_10th_board_marksheet.pdf',
        size: 485000,
        type: 'application/pdf',
        base64: 'data:application/pdf;base64,JVBERi0xLjQK'
      });
      setPreviewDataUrl('data:application/pdf;base64,JVBERi0xLjQK');
    } else {
      setSelectedDocType('Transfer Certificate (TC)');
      setSelectedFileMeta({
        name: 'transfer_certificate_tc_2026.pdf',
        size: 298000,
        type: 'application/pdf',
        base64: 'data:application/pdf;base64,JVBERi0xLjQK'
      });
      setPreviewDataUrl('data:application/pdf;base64,JVBERi0xLjQK');
    }
    setOcrState('FILE_SELECTED');
  };

  // Step 2: User clicks "Launch Universal OCR" -> transition to PROCESSING
  const handleLaunchOcr = async () => {
    if (ocrState === 'PROCESSING') return; // Prevent duplicate parallel submissions

    if (!selectedFileMeta) {
      setValidationWarning('Please select or upload a valid document first.');
      return;
    }

    setValidationWarning(null);
    setErrorMessage(null);
    setSaveSuccessMsg(null);
    setDuplicateWarning(null);
    setOcrState('PROCESSING');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await processUniversalDocumentOcr(
        {
          name: selectedFileMeta.name,
          type: selectedFileMeta.type,
          base64: selectedFileMeta.base64,
          size: selectedFileMeta.size
        },
        selectedDocType,
        {
          signal: controller.signal,
          timeoutMs: 25000
        }
      );

      // Verify not cancelled while awaiting response
      if (controller.signal.aborted) {
        setOcrState('CANCELLED');
        return;
      }

      // Check for duplicates in institutional archive
      const existingDocs = store.ocrDocuments || [];
      const aadhaarVal = result.extractedFields.find(f => f.fieldKey === 'aadhaarNo')?.value;
      const isDuplicate = existingDocs.some(
        d =>
          d.fileName === selectedFileMeta.name ||
          (aadhaarVal && d.extractedFields.some(f => f.fieldKey === 'aadhaarNo' && f.value === aadhaarVal))
      );

      if (isDuplicate) {
        result.isDuplicate = true;
        setDuplicateWarning(
          `Duplicate Document Detected: An identical record or Aadhaar number already exists in the institutional repository.`
        );
      }

      setExtractedDoc(result);
      setOcrState('SUCCESS');
    } catch (err: any) {
      if (err.name === 'AbortError' || controller.signal.aborted) {
        setOcrState('CANCELLED');
        return;
      }
      console.error('[OCR Modal] Processing error:', err);
      setErrorMessage(
        err.message ||
          'OCR processing encountered an unexpected error. Please check your network connection or retry.'
      );
      setOcrState('ERROR');
    } finally {
      abortControllerRef.current = null;
    }
  };

  // Cancel in-flight OCR operation
  const handleCancelOcr = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setOcrState('CANCELLED');
  };

  // Safe Close Handler: Aborts in-flight request if user closes modal
  const handleSafeClose = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    onClose();
  };

  // Inline correction of extracted fields
  const handleFieldChange = (index: number, newValue: string) => {
    if (!extractedDoc) return;
    const updated = [...extractedDoc.extractedFields];
    updated[index].value = newValue;
    setExtractedDoc({
      ...extractedDoc,
      extractedFields: updated
    });
  };

  // Human Review & Attestation: Persist to Store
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

    setSaveSuccessMsg(`Attested & Saved: Document officially linked to scholar record and archived.`);
    setTimeout(() => {
      setSaveSuccessMsg(null);
    }, 4000);
  };

  const handleReset = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setOcrState('IDLE');
    setSelectedFileMeta(null);
    setPreviewDataUrl(null);
    setExtractedDoc(null);
    setErrorMessage(null);
    setValidationWarning(null);
    setSaveSuccessMsg(null);
    setDuplicateWarning(null);
  };

  return (
    <div className="fixed inset-0 z-[9995] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md overflow-hidden animate-fadeIn">
      <div className="bg-white dark:bg-[#031124] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-6xl shadow-2xl overflow-hidden flex flex-col h-[92vh] pointer-events-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-sky-600 via-indigo-600 to-sky-700 text-white flex items-center justify-between shrink-0">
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
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-sky-950/40 text-sky-200 border border-sky-400/30">
                  State: {ocrState}
                </span>
              </div>
              <p className="text-xs text-sky-100">
                Aadhaar, Marksheets, TC, Invoices, Certificates &amp; Admission Forms • Auto Form-Fill with Human Attestation
              </p>
            </div>
          </div>

          <button
            onClick={handleSafeClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Close OCR Engine (Esc)"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden File Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.bmp,application/pdf,image/*"
          onChange={handleFileChange}
          className="hidden"
        />
        {/* Hidden Direct Camera Capture Input for Web/Fallback */}
        <input
          ref={cameraCaptureInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Body Content */}
        <div className="flex-1 p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Controls, Upload & Document Preview */}
          <div className="lg:col-span-4 space-y-4">
            {/* Target Document Classification */}
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Target Document Classification
              </label>
              <select
                value={selectedDocType}
                onChange={e => setSelectedDocType(e.target.value)}
                disabled={ocrState === 'PROCESSING'}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500 font-semibold disabled:opacity-60"
              >
                {SUPPORTED_DOC_TYPES.map((t, idx) => (
                  <option key={idx} value={t}>
                    {t}
                  </option>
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
                disabled={ocrState === 'PROCESSING'}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500 disabled:opacity-60"
              >
                {store.students.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} ({s.admissionNo}) • {s.classGrade}-{s.section}
                  </option>
                ))}
              </select>
            </div>

            {/* Document Selection Card / Dropzone */}
            {!selectedFileMeta ? (
              <div className="border-2 border-dashed border-sky-400/60 dark:border-sky-500/40 rounded-3xl p-5 text-center bg-sky-50/30 dark:bg-sky-950/20 transition-all space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-sky-500/10 text-sky-500 flex items-center justify-center mx-auto border border-sky-500/20">
                  <Upload className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-slate-900 dark:text-white">
                    Acquire Document to Scan
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Snap live with camera or upload document (PDF, JPG, PNG up to 15 MB)
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCameraCapture}
                    disabled={ocrState === 'PROCESSING'}
                    className="py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-sky-600/20 active:scale-95 transition-all cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Snap Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (ocrState !== 'PROCESSING') {
                        fileInputRef.current?.click();
                      }
                    }}
                    disabled={ocrState === 'PROCESSING'}
                    className="py-2.5 px-3 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload File</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Selected Document Preview Card */
              <div className="p-4 rounded-2xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/40 dark:bg-sky-950/20 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                    Selected Document
                  </span>
                  {ocrState !== 'PROCESSING' && (
                    <button
                      onClick={handleReset}
                      className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
                      title="Clear file"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center shrink-0 border border-sky-500/20">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {selectedFileMeta.name}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {(selectedFileMeta.size / 1024).toFixed(1)} KB • {selectedFileMeta.type || 'Document'}
                    </p>
                  </div>
                </div>

                {previewDataUrl && previewDataUrl.startsWith('data:image') && (
                  <div className="w-full h-32 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 flex items-center justify-center border border-slate-300 dark:border-slate-700">
                    <img
                      src={previewDataUrl}
                      alt="Selected preview"
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}

                {ocrState !== 'PROCESSING' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleCameraCapture}
                      className="py-1.5 px-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 text-[11px] font-bold hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors cursor-pointer flex items-center justify-center gap-1"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Retake Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="py-1.5 px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-[11px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer flex items-center justify-center gap-1"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Change File</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Launch Action Button */}
            <div className="space-y-2">
              <button
                onClick={handleLaunchOcr}
                disabled={ocrState === 'PROCESSING'}
                className={`w-full py-3 px-4 rounded-2xl font-black text-xs flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer ${
                  ocrState === 'PROCESSING'
                    ? 'bg-sky-400 cursor-not-allowed opacity-75 text-white'
                    : selectedFileMeta
                    ? 'bg-gradient-to-r from-sky-600 via-indigo-600 to-sky-700 hover:from-sky-500 hover:to-indigo-500 text-white shadow-sky-600/30'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {ocrState === 'PROCESSING' ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Processing Document OCR...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>Launch Universal OCR</span>
                  </>
                )}
              </button>

              {/* Quick Sample Loaders for testing */}
              {ocrState === 'IDLE' && (
                <div className="pt-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1.5">
                    Test with Sample Documents
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      onClick={() => handleLoadSample('aadhaar')}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-[10px] font-bold text-slate-700 dark:text-slate-300 hover:border-sky-500 cursor-pointer"
                    >
                      Aadhaar ID
                    </button>
                    <button
                      onClick={() => handleLoadSample('marksheet')}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-[10px] font-bold text-slate-700 dark:text-slate-300 hover:border-sky-500 cursor-pointer"
                    >
                      10th Memo
                    </button>
                    <button
                      onClick={() => handleLoadSample('tc')}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-[10px] font-bold text-slate-700 dark:text-slate-300 hover:border-sky-500 cursor-pointer"
                    >
                      Transfer TC
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Validation warning */}
            {validationWarning && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-500 flex items-start gap-2 animate-fadeIn">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{validationWarning}</span>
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

          {/* Right Column: OCR Results, Processing, Error, or Empty State */}
          <div className="lg:col-span-8 space-y-4">
            {/* STATE A: PROCESSING */}
            {ocrState === 'PROCESSING' && (
              <div className="h-96 rounded-3xl border border-sky-300 dark:border-sky-900/60 bg-sky-50/30 dark:bg-sky-950/20 flex flex-col items-center justify-center p-8 text-center relative overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-1 bg-sky-500/20 overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-sky-500 via-indigo-500 to-sky-400 animate-pulse w-full" />
                </div>
                <div className="w-16 h-16 rounded-3xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center mb-4 text-sky-500 animate-bounce">
                  <Sparkles className="w-8 h-8" />
                </div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Universal OCR Engine Processing...
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1 leading-relaxed">
                  Extracting headers, student credentials, board marks, and UIDAI data points with confidence scoring.
                </p>

                <div className="mt-6 flex items-center gap-3">
                  <button
                    onClick={handleCancelOcr}
                    className="px-4 py-2 rounded-xl bg-red-600/10 hover:bg-red-600/20 border border-red-500/30 text-red-500 font-bold text-xs transition-colors cursor-pointer"
                  >
                    Cancel Processing
                  </button>
                  <button
                    onClick={handleSafeClose}
                    className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs transition-colors cursor-pointer"
                  >
                    Close Window
                  </button>
                </div>
              </div>
            )}

            {/* STATE B: ERROR */}
            {ocrState === 'ERROR' && (
              <div className="h-96 rounded-3xl border border-red-300 dark:border-red-900/60 bg-red-50/30 dark:bg-red-950/20 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-14 h-14 rounded-2xl bg-red-500/10 text-red-500 flex items-center justify-center mb-3 border border-red-500/20">
                  <AlertCircle className="w-7 h-7" />
                </div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  OCR Extraction Failed
                </h3>
                <p className="text-xs text-red-600 dark:text-red-400 max-w-md mt-1 leading-relaxed">
                  {errorMessage || 'Unable to recognize text from the document. Please verify the document is clearly legible.'}
                </p>

                <div className="flex items-center gap-3 mt-6">
                  {selectedFileMeta && (
                    <button
                      onClick={handleLaunchOcr}
                      className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-2 shadow-md cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Retry OCR Analysis</span>
                    </button>
                  )}
                  <button
                    onClick={handleReset}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-bold text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    Select Different File
                  </button>
                </div>
              </div>
            )}

            {/* STATE C: CANCELLED */}
            {ocrState === 'CANCELLED' && (
              <div className="h-96 rounded-3xl border border-slate-300 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mb-3">
                  <AlertTriangle className="w-7 h-7" />
                </div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  OCR Request Cancelled
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mt-1">
                  The document OCR analysis was safely cancelled by user request.
                </p>
                <div className="flex items-center gap-3 mt-6">
                  {selectedFileMeta && (
                    <button
                      onClick={handleLaunchOcr}
                      className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-2 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Resume / Restart</span>
                    </button>
                  )}
                  <button
                    onClick={handleReset}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer"
                  >
                    Select New Document
                  </button>
                </div>
              </div>
            )}

            {/* STATE D: SUCCESS */}
            {ocrState === 'SUCCESS' && extractedDoc && (
              <div className="space-y-4 animate-fadeIn">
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
                      className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      title="Export formatted Word Document (.doc)"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Export Word</span>
                    </button>

                    <button
                      onClick={() => exportDocumentToExcelCsv(extractedDoc)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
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
                            <th key={i} className="p-3">
                              {h}
                            </th>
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
            )}

            {/* STATE E: IDLE or FILE_SELECTED with no results yet */}
            {ocrState !== 'PROCESSING' && ocrState !== 'ERROR' && ocrState !== 'CANCELLED' && !extractedDoc && (
              <div className="h-96 rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 flex flex-col items-center justify-center p-8 text-center text-slate-400">
                <FileText className="w-12 h-12 mb-2 opacity-40 text-sky-400" />
                <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  {selectedFileMeta ? 'Document Ready for Analysis' : 'No Document Uploaded Yet'}
                </h4>
                <p className="text-xs max-w-sm mt-1">
                  {selectedFileMeta
                    ? `Click "Launch Universal OCR" on the left to extract credentials and academic marks.`
                    : `Upload an Aadhaar card, board marksheet, transfer certificate, or fee challan on the left to extract structured fields instantly.`}
                </p>
                {selectedFileMeta && (
                  <button
                    onClick={handleLaunchOcr}
                    className="mt-4 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-black text-xs shadow-md shadow-sky-600/20 cursor-pointer flex items-center gap-2"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>Launch Universal OCR Now</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Encrypted local processing • AI Extracted → Human Verified → Confirmed</span>
          </div>
          <div className="flex items-center gap-2">
            {ocrState === 'SUCCESS' && (
              <button
                onClick={handleReset}
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold cursor-pointer transition-colors"
              >
                Scan Another Document
              </button>
            )}
            <button
              onClick={handleSafeClose}
              className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold cursor-pointer transition-colors"
              aria-label="Close dialog"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
