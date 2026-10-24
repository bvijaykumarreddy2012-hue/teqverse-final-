import React, { useState, useEffect } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { X, Camera as CameraIcon, Check, RefreshCw, FileText, Sparkles, AlertCircle, ShieldCheck } from 'lucide-react';
import { Student, StudentDocument, SchoolStoreData, DocumentCategory } from '../types';
import { PermissionExplanationModal } from './common/PermissionExplanationModal';
import { androidPermissionService } from '../services/androidPermissionService';
import { processUniversalDocumentOcr } from '../services/geminiAiService';

interface StudentDocumentScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  initialStudent?: Student | null;
  onSaveDocument: (studentId: string, document: StudentDocument) => void;
}

export const StudentDocumentScannerModal: React.FC<StudentDocumentScannerModalProps> = ({
  isOpen,
  onClose,
  store,
  initialStudent,
  onSaveDocument
}) => {
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [docType, setDocType] = useState<string>('Aadhaar Card');
  const [isPermissionModalOpen, setIsPermissionModalOpen] = useState(false);
  const [ocrResult, setOcrResult] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const students = store.students || [];
  const [selectedStudentId, setSelectedStudentId] = useState<string>(initialStudent?.id || students[0]?.id || '');

  useEffect(() => {
    if (isOpen && !capturedImage) {
      checkAndCapture();
    }
  }, [isOpen]);

  const checkAndCapture = async () => {
    const status = await androidPermissionService.checkPermission('camera');
    if (status.state === 'granted') {
      handleCapture();
    } else {
      setIsPermissionModalOpen(true);
    }
  };

  const handleCapture = async () => {
    try {
      const image = await Camera.getPhoto({
        quality: 90,
        allowEditing: true,
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Camera
      });
      if (image.dataUrl) {
        setCapturedImage(image.dataUrl);
        setErrorMessage(null);
      }
    } catch (err: any) {
      console.error('Camera capture error:', err);
      if (err.message !== 'User cancelled photos app') {
        setErrorMessage('Failed to access camera. Please check permissions.');
      }
    }
  };

  const handleRunOcr = async () => {
    if (!capturedImage) return;
    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const result = await processUniversalDocumentOcr(
        {
          name: `scanned_${docType.toLowerCase().replace(/\s+/g, '_')}_${Date.now()}.jpg`,
          base64: capturedImage,
          type: 'image/jpeg'
        },
        docType
      );
      setOcrResult(result);
    } catch (err: any) {
      setErrorMessage(err.message || 'OCR processing failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmSave = () => {
    if (!capturedImage || !selectedStudentId) return;

    const student = store.students.find(s => s.id === selectedStudentId);
    const studentName = student ? `${student.firstName} ${student.lastName}`.trim() : 'Student';
    const className = student ? (student.classGrade || 'General') : 'General';
    const automaticTitle = `${studentName} ${className} ${docType}`.trim();

    const newDoc: StudentDocument = {
      id: `doc-${Date.now()}`,
      title: automaticTitle,
      category: (docType.includes('Aadhaar') || docType.includes('ID')) ? 'Identity' : 'Academic',
      url: capturedImage,
      uploadDate: new Date().toISOString().split('T')[0],
      isVerified: true,
      notes: ocrResult ? `Auto-extracted via AI OCR (Confidence: ${ocrResult.confidence}%)` : 'Manual scan',
      documentNo: ocrResult?.extractedFields?.find((f: any) => f.fieldKey === 'aadhaarNo' || f.fieldKey === 'documentNo')?.value
    };

    onSaveDocument(selectedStudentId, newDoc);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9995] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <CameraIcon className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white">Smart Document Scanner</h2>
              <p className="text-xs text-slate-500">Capture, AI OCR, and Save to Student Dossier</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 p-6 overflow-y-auto space-y-6">
          {!capturedImage ? (
            <div className="h-64 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl flex flex-col items-center justify-center text-slate-400 gap-4">
              <div className="p-4 rounded-full bg-slate-100 dark:bg-slate-800">
                <CameraIcon className="w-10 h-10" />
              </div>
              <p className="text-sm font-medium">No document captured yet</p>
              <button 
                onClick={handleCapture}
                className="px-6 py-2.5 rounded-xl bg-sky-600 text-white font-bold text-sm shadow-lg shadow-sky-600/20 active:scale-95 transition-all"
              >
                Launch Camera
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="relative group rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                <img src={capturedImage} alt="Scanned" className="w-full h-auto max-h-80 object-contain mx-auto" />
                <button 
                  onClick={() => setCapturedImage(null)}
                  className="absolute top-4 right-4 p-2 rounded-full bg-red-600 text-white shadow-lg hover:bg-red-500 transition-colors"
                  title="Retake Photo"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Document Category</label>
                  <select 
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm font-medium outline-none focus:border-sky-500"
                  >
                    <option value="Aadhaar Card">Aadhaar Card</option>
                    <option value="Birth Certificate">Birth Certificate</option>
                    <option value="Transfer Certificate">Transfer Certificate</option>
                    <option value="10th Marksheet">10th Marksheet</option>
                    <option value="Medical Record">Medical Record</option>
                    <option value="Fee Receipt">Fee Receipt</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Assign to Student</label>
                  <select 
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm font-medium outline-none focus:border-sky-500"
                  >
                    {students.map(s => (
                      <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.admissionNo})</option>
                    ))}
                  </select>
                </div>
              </div>

              {ocrResult ? (
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      AI OCR Data Extracted ({ocrResult.confidence}% Confidence)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-4 text-xs">
                    {ocrResult.extractedFields?.slice(0, 4).map((f: any, i: number) => (
                      <div key={i} className="flex justify-between border-b border-emerald-100 dark:border-emerald-900 pb-1">
                        <span className="text-slate-500">{f.label}:</span>
                        <span className="font-bold text-slate-900 dark:text-white truncate max-w-[120px]">{f.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <button 
                  onClick={handleRunOcr}
                  disabled={isProcessing}
                  className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 disabled:opacity-50 transition-all"
                >
                  {isProcessing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-amber-300" />}
                  <span>Run Universal AI OCR Recognition</span>
                </button>
              )}
            </div>
          )}

          {errorMessage && (
            <div className="p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 rounded-xl text-xs text-red-600 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/40">
          <div className="flex items-center gap-2 text-[10px] text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Encrypted Hardware Processing</span>
          </div>
          <div className="flex gap-3">
            <button 
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button 
              onClick={handleConfirmSave}
              disabled={!capturedImage || isProcessing}
              className="px-6 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-xs flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition-all"
            >
              <Check className="w-4 h-4" />
              <span>Save to Dossier</span>
            </button>
          </div>
        </div>
      </div>

      {/* Pre-flight Permission Dialog */}
      <PermissionExplanationModal 
        isOpen={isPermissionModalOpen}
        permissionType="camera"
        onClose={() => setIsPermissionModalOpen(false)}
        onGranted={() => {
          setIsPermissionModalOpen(false);
          handleCapture();
        }}
      />
    </div>
  );
};
