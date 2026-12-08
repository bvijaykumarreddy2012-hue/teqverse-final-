import React, { useState, useEffect, useRef } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { X, Camera as CameraIcon, Check, RefreshCw, FileText, Sparkles, AlertCircle, ShieldCheck, Upload, Folder } from 'lucide-react';
import { Student, StudentDocument, SchoolStoreData, DocumentCategory } from '../types';
import { PermissionExplanationModal } from './common/PermissionExplanationModal';
import { androidPermissionService } from '../services/androidPermissionService';
import { processUniversalDocumentOcr } from '../services/geminiAiService';
import { apiClient } from '../services/apiClient';

interface StudentDocumentScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  initialStudent?: Student | null;
  onSaveDocument: (studentId: string, document: StudentDocument) => void | Promise<void>;
}

export const StudentDocumentScannerModal: React.FC<StudentDocumentScannerModalProps> = ({
  isOpen,
  onClose,
  store,
  initialStudent,
  onSaveDocument
}) => {
  const cameraCaptureRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [docType, setDocType] = useState<string>('Aadhaar Card');
  const [isPermissionModalOpen, setIsPermissionModalOpen] = useState(false);
  const [ocrResult, setOcrResult] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const students = store.students || [];
  const [selectedStudentId, setSelectedStudentId] = useState<string>(String(initialStudent?.id || students[0]?.id || ''));

  // Reset transient state when modal opens
  useEffect(() => {
    if (isOpen) {
      setErrorMessage(null);
      if (initialStudent?.id) {
        setSelectedStudentId(initialStudent.id);
      } else if (students[0]?.id && !students.some(student => String(student.id) === String(selectedStudentId))) {
        setSelectedStudentId(String(students[0].id));
      }
    }
  }, [isOpen, initialStudent?.id, students, selectedStudentId]);

  const [diagnostics, setDiagnostics] = useState<{
    platform: string;
    isNative: boolean;
    permissionState?: string;
    lastOperation?: string;
    lastError?: string;
  } | null>(null);

  const handleLaunchCamera = async () => {
    setErrorMessage(null);
    setDiagnostics(null);

    // On web, direct file/camera capture via HTML5 capture="environment" bypasses WebRTC iframe restrictions
    if (!Capacitor.isNativePlatform()) {
      cameraCaptureRef.current?.click();
      return;
    }

    await checkAndCapture();
  };

  const checkAndCapture = async () => {
    setErrorMessage(null);
    try {
      const status = await androidPermissionService.checkPermission('camera', 'student-document-scanner');
      setDiagnostics({
        platform: Capacitor.getPlatform(),
        isNative: Capacitor.isNativePlatform(),
        permissionState: status.state,
        lastOperation: 'androidPermissionService.checkPermission'
      });

      if (status.state === 'granted') {
        // Permission is already granted by Android OS! Immediately launch the real camera
        await handleCapture();
      } else {
        // Permission is prompt or denied - open explanation modal
        setIsPermissionModalOpen(true);
      }
    } catch (checkErr: any) {
      console.warn('[Scanner] Camera check exception, attempting direct launch:', checkErr);
      await handleCapture();
    }
  };

  const handleCapture = async () => {
    try {
      console.info('[Scanner] Launching Capacitor Camera.getPhoto...');
      setDiagnostics(prev => ({
        ...prev,
        platform: Capacitor.getPlatform(),
        isNative: Capacitor.isNativePlatform(),
        lastOperation: 'Camera.getPhoto'
      }));

      const image = await Camera.getPhoto({
        quality: 90,
        // CRITICAL: allowEditing must be false on Android to avoid ActivityNotFoundException on com.android.camera.action.CROP
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Camera
      });

      if (image?.dataUrl) {
        setCapturedImage(image.dataUrl);
        setErrorMessage(null);
        setDiagnostics(prev => ({
          ...prev,
          lastOperation: 'Camera.getPhoto (SUCCESS)'
        }));
      }
    } catch (err: any) {
      console.warn('[Scanner] Camera capture error or user action:', err);
      const errMsg = err?.message || String(err);

      // 1. User simply cancelled or dismissed the camera app - not an error
      if (
        errMsg.toLowerCase().includes('cancel') ||
        errMsg.toLowerCase().includes('closed') ||
        errMsg.toLowerCase().includes('user cancelled')
      ) {
        return;
      }

      // 2. Genuine OS permission denial
      if (
        errMsg.toLowerCase().includes('permission') ||
        errMsg.toLowerCase().includes('denied')
      ) {
        setIsPermissionModalOpen(true);
        return;
      }

      // 3. Plugin, Activity resolution, or storage exception - report accurately WITHOUT falsely claiming permission denial
      setErrorMessage(`Camera capture notice: ${errMsg}. You can also snap a photo or choose a document directly below.`);
      setDiagnostics(prev => ({
        ...prev,
        platform: Capacitor.getPlatform(),
        isNative: Capacitor.isNativePlatform(),
        lastOperation: 'Camera.getPhoto (FAILED)',
        lastError: errMsg
      }));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setCapturedImage(result);
      setErrorMessage(null);
    };
    reader.readAsDataURL(file);
  };

  const handleRunOcr = async () => {
    if (!capturedImage) return;
    if (!capturedImage.startsWith('data:image/')) {
      setErrorMessage('OCR is available for image scans only. PDF files can still be uploaded and stored securely.');
      return;
    }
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

  const handleConfirmSave = async () => {
    if (!capturedImage || !selectedStudentId || isProcessing) return;

    const student = store.students.find(s => String(s.id) === String(selectedStudentId));
    if (!student) {
      setErrorMessage('Select a valid student before uploading this document.');
      return;
    }

    const resolvedStudentId = String(student.id || '').trim();
    if (!resolvedStudentId) {
      setErrorMessage('The selected student has no valid server record ID. Refresh the student directory and try again.');
      return;
    }
    const studentName = `${student.firstName} ${student.lastName}`.trim();
    const className = student.classGrade || 'General';
    const automaticTitle = `${studentName} ${className} ${docType}`.trim();
    const dataUrlMatch = capturedImage.match(/^data:([^;,]+);base64,(.+)$/i);
    if (!dataUrlMatch) {
      setErrorMessage('The selected file could not be read. Please select or scan it again.');
      return;
    }

    const mimeType = dataUrlMatch[1].toLowerCase();
    const extensionByMime: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'application/pdf': 'pdf'
    };
    const extension = extensionByMime[mimeType];
    if (!extension) {
      setErrorMessage('Unsupported file type. Upload a PDF, JPG, PNG, or WEBP file.');
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const category = (docType.includes('Aadhaar') || docType.includes('ID')) ? 'Identity' : 'Academic';
      const response = await apiClient.post<{ success?: boolean; document?: any }>('/api/v1/documents/upload', {
        title: automaticTitle,
        category,
        entityType: 'student',
        entityId: resolvedStudentId,
        fileName: `${student.admissionNo || selectedStudentId}_${docType.replace(/[^A-Za-z0-9]+/g, '_')}.${extension}`,
        mimeType,
        accessScope: 'PRIVATE',
        contentBase64: capturedImage,
        studentName,
        classSection: `${student.classGrade || ''}${student.section || ''}`
      });

      const stored = response.data?.document;
      if (response.status < 200 || response.status >= 300 || !stored?.id || !stored?.downloadUrl) {
        throw new Error(response.error || 'The server did not confirm persistent document storage.');
      }

      const newDoc: StudentDocument = {
        id: String(stored.id),
        title: String(stored.title || automaticTitle),
        category: stored.category || category,
        type: mimeType,
        fileType: mimeType,
        mimeType,
        fileName: stored.file_name || stored.fileName || stored.original_filename,
        fileSizeBytes: Number(stored.size_bytes || stored.sizeBytes || 0),
        url: stored.downloadUrl,
        downloadUrl: stored.downloadUrl,
        uploadedAt: stored.created_at || new Date().toISOString(),
        uploadDate: new Date().toISOString().split('T')[0],
        isVerified: false,
        notes: 'Stored in the institution document vault. Verification has not been performed.'
      };

      await onSaveDocument(resolvedStudentId, newDoc);
      onClose();
    } catch (error: any) {
      setErrorMessage(error?.message || 'Document upload failed. Your scan has not been marked as saved.');
    } finally {
      setIsProcessing(false);
    }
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
          <input
            type="file"
            ref={cameraCaptureRef}
            onChange={handleFileChange}
            accept="image/*"
            capture="environment"
            className="hidden"
          />
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*,application/pdf"
            className="hidden"
          />

          {!capturedImage ? (
            <div className="h-72 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl flex flex-col items-center justify-center text-slate-400 gap-4 p-6 text-center">
              <div className="p-4 rounded-full bg-slate-100 dark:bg-slate-800 text-sky-500">
                <CameraIcon className="w-10 h-10" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">No document captured yet</p>
                <p className="text-xs text-slate-500 mt-1">Scan directly with camera or upload an existing file from device</p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
                <button 
                  type="button"
                  onClick={handleLaunchCamera}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-lg shadow-sky-600/20 active:scale-95 transition-all"
                >
                  <CameraIcon className="w-4 h-4" />
                  <span>Launch Camera</span>
                </button>

                <button 
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-400 font-bold text-xs active:scale-95 transition-all"
                >
                  <Folder className="w-4 h-4" />
                  <span>Select Document / Photo</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="relative group rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                <img src={capturedImage} alt="Scanned" className="w-full h-auto max-h-80 object-contain mx-auto" />
                <button 
                  onClick={() => setCapturedImage(null)}
                  className="absolute top-4 right-4 p-2 rounded-full bg-red-600 text-white shadow-lg hover:bg-red-500 transition-colors"
                  title="Retake or Replace Document"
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
            <div className="p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 rounded-xl text-xs text-red-600 dark:text-red-400 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
              <button 
                type="button" 
                onClick={() => fileInputRef.current?.click()}
                className="shrink-0 font-bold underline hover:no-underline text-sky-500"
              >
                Choose File Instead
              </button>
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

      {/* Pre-flight Permission Dialog with file fallback */}
      {isPermissionModalOpen && (
        <PermissionExplanationModal 
          isOpen={isPermissionModalOpen}
          permissionType="camera"
          onClose={() => setIsPermissionModalOpen(false)}
          onGranted={() => {
            setIsPermissionModalOpen(false);
            handleCapture();
          }}
          onFileFallback={(dataUrl) => {
            setCapturedImage(dataUrl);
            setErrorMessage(null);
            setIsPermissionModalOpen(false);
          }}
        />
      )}
    </div>
  );
};
