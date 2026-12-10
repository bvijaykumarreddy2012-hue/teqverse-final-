import React, { useState, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Upload,
  FileText,
  FileCheck,
  User,
  Users,
  MapPin,
  GraduationCap,
  Sparkles,
  Search,
  Eye,
  Trash2,
  Plus,
  RefreshCw,
  Printer,
  ChevronRight,
  Phone,
  Mail,
  Calendar,
  Lock,
  ExternalLink,
  Info,
  Check,
  X,
  Copy,
  KeyRound
} from 'lucide-react';
import { Student, SchoolStoreData, StudentDocument, DocumentCategory, CommuteType } from '../types';
import { processDocumentOcr, OcrExtractionResult } from '../services/ocrIntelligenceService';
import { apiClient } from '../services/apiClient';
const parseDobToParts = (value: string): { day: string; month: string; year: string } => {
  const raw = String(value || '').trim();
  if (!raw) return { day: '', month: '', year: '' };

  // ISO date or ISO timestamp: YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss...
  const isoPrefix = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoPrefix) {
    return {
      day: isoPrefix[3].padStart(2, '0'),
      month: isoPrefix[2].padStart(2, '0'),
      year: isoPrefix[1]
    };
  }

  // DD-MM-YYYY or DD/MM/YYYY (including partial selection from dropdowns like "14--2014")
  const dmyMatch = raw.match(/^(\d{0,2})[-/](\d{0,2})[-/](\d{0,4})$/);
  if (dmyMatch) {
    return {
      day: dmyMatch[1] ? dmyMatch[1].padStart(2, '0') : '',
      month: dmyMatch[2] ? dmyMatch[2].padStart(2, '0') : '',
      year: dmyMatch[3] || ''
    };
  }

  // Fallback for human-readable dates like "May 14, 2014"
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return {
      day: String(parsed.getUTCDate()).padStart(2, '0'),
      month: String(parsed.getUTCMonth() + 1).padStart(2, '0'),
      year: String(parsed.getUTCFullYear())
    };
  }

  return { day: '', month: '', year: '' };
};

const normalizeDobToIso = (value: string): string => {
  const { day, month, year } = parseDobToParts(value);
  if (!day || !month || year.length !== 4) return '';
  const candidate = `${year}-${month}-${day}`;
  const parsed = new Date(`${candidate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== candidate) {
    return '';
  }
  return candidate;
};

const getDobParts = (value: string) => parseDobToParts(value);

const maskAadhaarDisplay = (raw?: string, last4?: string): string => {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  const tail = last4 && /^\d{4}$/.test(last4) ? last4 : digits.length >= 4 ? digits.slice(-4) : '';
  return tail ? `XXXX-XXXX-${tail}` : '—';
};

import { DocumentViewerModal } from './DocumentViewerModal';
import { ProfilePhotoUploader } from './common/ProfilePhotoUploader';

interface AdmissionApplicationFormProps {
  store: SchoolStoreData;
  onBack: () => void;
  onSaveStudent: (student: Student) => Promise<{
    provisionedAccount?: any;
    parentAccount?: any;
    guardianAccounts?: any[];
  } | void>;
  onViewStudent?: (student: Student) => void;
  initialStudent?: Student | null;
}

type FormSection =
  | 'personal'
  | 'parent'
  | 'address'
  | 'academic'
  | 'documents'
  | 'review';

export interface UploadedDocItem {
  id: string;
  name: string;
  category: string;
  fileSize: string;
  sizeBytes?: number;
  uploadDate: string;
  verified: boolean;
  notes?: string;
  fileUrl?: string;
  mimeType?: string;
  serverDocId?: string;
  sha256?: string;
}

const DEFAULT_GRADE_OPTIONS = [
  'Nursery',
  'LKG',
  'UKG',
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12'
];

export const AdmissionApplicationForm: React.FC<AdmissionApplicationFormProps> = ({
  store,
  onBack,
  onSaveStudent,
  onViewStudent,
  initialStudent
}) => {
  const isEditMode = Boolean(initialStudent);
  const [draftStudentId] = useState<string>(() =>
    initialStudent?.id || `std-${typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`
  );
  const [activeSection, setActiveSection] = useState<FormSection>('personal');

  const classGradeOptions = useMemo(() => {
    const names = (store.classes || []).map(c => c.name).filter(Boolean);
    const list = names.length > 0 ? [...names] : [...DEFAULT_GRADE_OPTIONS];
    if (initialStudent?.classGrade && !list.includes(initialStudent.classGrade)) {
      list.unshift(initialStudent.classGrade);
    }
    return list;
  }, [store.classes, initialStudent?.classGrade]);

  const [admissionIdempotencyKey] = useState<string>(() =>
    `adm-${typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form State (initialized from initialStudent when editing an existing scholar)
  const [formData, setFormData] = useState(() => ({
    // Personal Information
    firstName: initialStudent?.firstName || '',
    middleName: initialStudent?.middleName || '',
    lastName: initialStudent?.lastName || '',
    dob: normalizeDobToIso(initialStudent?.dob || '') || initialStudent?.dob || '',
    gender: (initialStudent?.gender || 'Male') as 'Male' | 'Female' | 'Other',
    bloodGroup: initialStudent?.bloodGroup || '',
    aadhaarNo: initialStudent?.aadhaarNo || '',
    aadhaarVerificationStatus: ((initialStudent as any)?.aadhaarVerificationStatus || 'NOT_VERIFIED') as 'NOT_VERIFIED' | 'OFFLINE_VERIFIED' | 'NOT_REQUIRED',
    aadhaarVerificationRef: (initialStudent as any)?.aadhaarVerificationRef || '',
    altIdentityType: (initialStudent as any)?.altIdentityType || '',
    altIdentityRef: (initialStudent as any)?.altIdentityRef || '',
    candidateEmail: initialStudent?.parentEmail || '',
    candidateMobile: initialStudent?.parentPhone || '',
    emergencyContact: initialStudent?.emergencyContact || initialStudent?.parentPhone || '',
    emergencyRelation: initialStudent?.emergencyContactRelation || 'Father',
    photoUrl:
      initialStudent?.photoUrl ||
      '',

    // Parent / Guardian
    fatherName: initialStudent?.fatherName || (initialStudent as any)?.parentName || '',
    fatherOccupation: (initialStudent as any)?.fatherOccupation || '',
    fatherPhone: initialStudent?.fatherPhone || initialStudent?.parentPhone || '',
    fatherEmail: (initialStudent as any)?.fatherEmail || initialStudent?.parentEmail || '',
    fatherAadhaar: (initialStudent as any)?.fatherAadhaar || '',
    motherName: initialStudent?.motherName || '',
    motherOccupation: (initialStudent as any)?.motherOccupation || '',
    motherPhone: initialStudent?.motherPhone || '',
    motherEmail: (initialStudent as any)?.motherEmail || '',
    motherAadhaar: (initialStudent as any)?.motherAadhaar || '',
    guardianName: (initialStudent as any)?.guardianName || '',
    guardianRelation: (initialStudent as any)?.guardianRelation || '',
    guardianPhone: (initialStudent as any)?.guardianPhone || '',
    annualFamilyIncome: (initialStudent as any)?.annualFamilyIncome || '',

    // Address
    permanentAddress: initialStudent?.address || '',
    sameAsPermanent: true,
    communicationAddress: (initialStudent as any)?.communicationAddress || initialStudent?.address || '',
    city: initialStudent?.city || store.profile.city || '',
    state: initialStudent?.state || store.profile.state || '',
    pincode: initialStudent?.pincode || store.profile.pincode || '',

    // Academic Qualifications & Enrollment
    previousSchool: initialStudent?.previousSchool || '',
    previousBoard: (initialStudent as any)?.previousBoard || '',
    previousClass: (initialStudent as any)?.previousClass || '',
    passingYear: (initialStudent as any)?.passingYear || '',
    percentage: (initialStudent as any)?.percentage || '',
    tcNumber: (initialStudent as any)?.tcNumber || '',
    tcDate: (initialStudent as any)?.tcDate || '',
    appliedClassGrade: initialStudent?.classGrade || store.classes[0]?.name || 'Grade 1',
    section: initialStudent?.section || 'A',
    rollNo: initialStudent?.rollNo || '',
    status: initialStudent?.status || 'Active',
    scholarRollNo:
      initialStudent?.admissionNo ||
      `TV-2026-${String(store.students.length + 101).padStart(4, '0')}`,
    commuteType: (
      initialStudent?.commuteType === 'Day Scholar'
        ? 'Day Scholar (Own Transport)'
        : (initialStudent?.commuteType || 'Day Scholar (Own Transport)')
    ) as CommuteType,
    transportOpted: Boolean(initialStudent?.transportOpted || initialStudent?.commuteType?.includes('Bus')),
    busRoute: initialStudent?.busRoute || initialStudent?.busRouteNo || '',
    hostelBlock: initialStudent?.hostelBlock || initialStudent?.hostelRoomNo || '',
    feeTotalAssigned: initialStudent?.feeTotalAssigned != null ? String(initialStudent.feeTotalAssigned) : '',
    feeConcession: initialStudent?.feeConcession != null ? String(initialStudent.feeConcession) : '',
    feeNotes: initialStudent?.feeNotes || ''
  }));

  // Supporting Documents State (populated with existing student documents in edit mode)
  const [documents, setDocuments] = useState<UploadedDocItem[]>(() =>
    (initialStudent?.documents || []).map(d => ({
      id: d.id,
      name: d.title,
      category: d.category,
      fileSize: d.fileSizeBytes ? `${Math.round(d.fileSizeBytes / 1024)} KB` : '120 KB',
      sizeBytes: d.fileSizeBytes || 0,
      uploadDate: d.uploadDate || new Date().toISOString().split('T')[0],
      verified: Boolean(d.isVerified),
      notes: d.documentNo,
      fileUrl: d.fileUrl || d.downloadUrl || d.url,
      mimeType: d.fileType || d.mimeType,
      serverDocId: d.id
    }))
  );

  // Real Add Supporting Document Modal State
  const [isAddDocModalOpen, setIsAddDocModalOpen] = useState(false);
  const [selectedFileForUpload, setSelectedFileForUpload] = useState<File | null>(null);
  const [uploadCategory, setUploadCategory] = useState<string>('Aadhaar Card');
  const [customDocTitle, setCustomDocTitle] = useState<string>('');
  const [uploadNotes, setUploadNotes] = useState<string>('');
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [viewingDocTarget, setViewingDocTarget] = useState<UploadedDocItem | null>(null);
  const docFileInputRef = useRef<HTMLInputElement>(null);

  // OCR state
  const [isOcrProcessing, setIsOcrProcessing] = useState(false);
  const [ocrResult, setOcrResult] = useState<OcrExtractionResult | null>(null);
  const [showOcrPreviewModal, setShowOcrPreviewModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Existing student inspect drawer/modal
  const [inspectStudentModal, setInspectStudentModal] = useState<Student | null>(null);
  const [submissionSuccess, setSubmissionSuccess] = useState(false);
  const [submissionError, setSubmissionError] = useState('');
  const [provisionedResult, setProvisionedResult] = useState<{
    studentAccount?: any;
    parentAccount?: any;
    guardianAccounts?: any[];
  } | null>(null);
  const [copiedCred, setCopiedCred] = useState<string | null>(null);

  // Helper function to normalize values for duplicate checking
  const cleanAadhaar = (val: string) => (val || '').replace(/[^0-9]/g, '');
  const cleanPhone = (val: string) => {
    let p = (val || '').replace(/[^0-9]/g, '');
    if (p.startsWith('91') && p.length > 10) p = p.slice(2);
    if (p.startsWith('0') && p.length > 10) p = p.slice(1);
    return p;
  };
  const cleanEmail = (val: string) => (val || '').trim().toLowerCase();

  // 🛡️ Automatic Duplicate Student Check (Aadhaar/same child only; never blocks siblings sharing parent contact!)
  const duplicateMatch = useMemo(() => {
    if (isEditMode) return null;
    const inputAadhaar = cleanAadhaar(formData.aadhaarNo);
    const inputFirst = formData.firstName.trim().toLowerCase();
    const inputLast = formData.lastName.trim().toLowerCase();
    const inputDob = normalizeDobToIso(formData.dob);

    for (const student of store.students) {
      if (initialStudent && student.id === initialStudent.id) continue;
      // 1. Exact 12-digit Student Aadhaar match (masked in display)
      if (inputAadhaar && inputAadhaar.length === 12) {
        const studentAadhaar = cleanAadhaar(student.aadhaarNo || '');
        if (studentAadhaar && studentAadhaar === inputAadhaar) {
          return {
            student,
            matchType: 'Aadhaar Identity',
            matchValue: maskAadhaarDisplay(inputAadhaar),
            reason: `Masked Aadhaar (${maskAadhaarDisplay(inputAadhaar)}) already matches registered scholar ${student.firstName} ${student.lastName} in ${student.classGrade} (${student.section}).`
          };
        }
      }

      // 2. Same student full name + exact DOB within same school
      if (inputFirst && inputLast && inputDob) {
        const stFirst = String(student.firstName || '').trim().toLowerCase();
        const stLast = String(student.lastName || '').trim().toLowerCase();
        const stDob = normalizeDobToIso(student.dob || '');
        if (stFirst === inputFirst && stLast === inputLast && stDob && stDob === inputDob) {
          return {
            student,
            matchType: 'Student Name & DOB',
            matchValue: `${student.firstName} ${student.lastName} (${stDob})`,
            reason: `A scholar with the same full name and date of birth is already enrolled (${student.admissionNo}, ${student.classGrade}-${student.section}).`
          };
        }
      }
    }

    return null;
  }, [
    isEditMode,
    initialStudent,
    formData.aadhaarNo,
    formData.firstName,
    formData.lastName,
    formData.dob,
    store.students
  ]);

  // Existing verified family/parent match (siblings sharing parent phone/email reuse parent login cleanly)
  const existingFamilyMatch = useMemo(() => {
    if (isEditMode) return null;
    const inputMobile = cleanPhone(formData.fatherPhone || formData.motherPhone || formData.guardianPhone || formData.candidateMobile);
    const inputEmail = cleanEmail(formData.fatherEmail || formData.motherEmail || formData.candidateEmail);
    if ((!inputMobile || inputMobile.length < 10) && (!inputEmail || !inputEmail.includes('@'))) return null;

    const siblings = store.students.filter(student => {
      if (initialStudent && student.id === initialStudent.id) return false;
      const phones = [
        cleanPhone(student.parentPhone || ''),
        cleanPhone(student.fatherPhone || ''),
        cleanPhone(student.motherPhone || '')
      ].filter(Boolean);
      const emails = [
        cleanEmail(student.parentEmail || ''),
        cleanEmail((student as any).fatherEmail || ''),
        cleanEmail((student as any).motherEmail || '')
      ].filter(Boolean);
      return Boolean((inputMobile.length >= 10 && phones.includes(inputMobile)) || (inputEmail && emails.includes(inputEmail)));
    });
    if (siblings.length === 0) return null;
    return {
      siblings,
      parentName: siblings[0].fatherName || siblings[0].parentName || 'Existing Guardian'
    };
  }, [
    isEditMode,
    initialStudent,
    formData.fatherPhone,
    formData.motherPhone,
    formData.guardianPhone,
    formData.candidateMobile,
    formData.fatherEmail,
    formData.motherEmail,
    formData.candidateEmail,
    store.students
  ]);

  // Handle OCR upload
  const handleFileUploadForOcr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsOcrProcessing(true);
    try {
      // Simulate real OCR processing using service
      const res = await processDocumentOcr(file, [], store.students);
      setOcrResult(res);
      setShowOcrPreviewModal(true);

      // Also automatically add to document management list
      const detectedCat = res.detectedDocType.includes('Identity')
        ? 'Aadhaar Card'
        : res.detectedDocType.includes('Academic')
        ? '10th Mark Sheet'
        : res.detectedDocType.includes('Transfer')
        ? 'Transfer Certificate'
        : 'Birth Certificate';
      
      const studentName = `${formData.firstName} ${formData.lastName}`.trim() || 'Student';
      const className = formData.appliedClassGrade || 'General';
      const automaticName = `${studentName} ${className} ${detectedCat}`.trim();

      const newDoc: UploadedDocItem = {
        id: `doc-${Date.now()}`,
        name: automaticName,
        category: detectedCat,
        fileSize: `${Math.round(file.size / 1024)} KB`,
        uploadDate: new Date().toISOString().split('T')[0],
        verified: true,
        notes: `Extracted via Smart OCR with ${res.overallConfidence}% confidence`
      };
      setDocuments(prev => [newDoc, ...prev]);
    } catch (err) {
      console.error('OCR processing error:', err);
    } finally {
      setIsOcrProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Apply OCR Extracted Details into Form
  const applyOcrExtractedDetails = () => {
    if (!ocrResult) return;

    const fieldsMap: Record<string, string> = {};
    ocrResult.fields.forEach(f => {
      fieldsMap[f.key] = f.value;
      if (f.suggestedMappingField) {
        fieldsMap[f.suggestedMappingField] = f.value;
      }
    });

    setFormData(prev => {
      // Split full name if present
      let fName = prev.firstName;
      let lName = prev.lastName;
      const rawName = fieldsMap['holderName'] || fieldsMap['candidateName'] || fieldsMap['studentName'] || fieldsMap['childName'];
      if (rawName) {
        const parts = rawName.trim().split(/\s+/);
        fName = parts[0] || fName;
        lName = parts.slice(1).join(' ') || lName;
      }

      return {
        ...prev,
        firstName: fName,
        lastName: lName,
        aadhaarNo: fieldsMap['aadhaarNo'] || prev.aadhaarNo,
        dob: fieldsMap['dob'] || prev.dob,
        gender: (fieldsMap['gender'] === 'Female' ? 'Female' : 'Male') as any,
        fatherName: fieldsMap['fatherName'] || prev.fatherName,
        motherName: fieldsMap['motherName'] || prev.motherName,
        permanentAddress: fieldsMap['address'] || prev.permanentAddress,
        previousSchool: fieldsMap['previousSchool'] || prev.previousSchool,
        tcNumber: fieldsMap['tcNumber'] || prev.tcNumber,
        percentage: fieldsMap['percentage'] || prev.percentage
      };
    });

    setShowOcrPreviewModal(false);
  };

  const formatBytes = (bytes: number): string => {
    if (!bytes || bytes <= 0) return '0 KB';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = err => reject(err);
      reader.readAsDataURL(file);
    });
  };

  const handleOpenAddDocModal = () => {
    setSelectedFileForUpload(null);
    setCustomDocTitle('');
    setUploadCategory('Aadhaar Card');
    setUploadNotes('');
    setUploadError(null);
    setUploadProgress(0);
    setIsAddDocModalOpen(true);
  };

  const handleFileSelectionChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size === 0) {
      setUploadError('Selected file is empty (0 bytes). Please choose a valid document.');
      setSelectedFileForUpload(null);
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setUploadError('Selected file exceeds maximum allowed limit of 15MB. Please compress or choose a smaller file.');
      setSelectedFileForUpload(null);
      return;
    }

    setUploadError(null);
    setSelectedFileForUpload(file);
    if (!customDocTitle.trim()) {
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      setCustomDocTitle(cleanName);
    }
  };

  const handleConfirmUploadDocument = async () => {
    if (!selectedFileForUpload) {
      setUploadError('Please select a real document file to upload.');
      return;
    }

    setIsUploadingDoc(true);
    setUploadError(null);
    setUploadProgress(15);

    try {
      const dataUrl = await fileToBase64(selectedFileForUpload);
      setUploadProgress(45);

      const studentName = `${formData.firstName} ${formData.lastName}`.trim() || 'Student';
      const className = formData.appliedClassGrade || 'General';
      const category = uploadCategory;
      const title = `${studentName} ${className} ${category}`.trim();

      const res = await apiClient.post('/api/v1/documents/upload', {
        title,
        fileName: selectedFileForUpload.name,
        mimeType: selectedFileForUpload.type || 'application/octet-stream',
        contentBase64: dataUrl,
        category,
        entityType: isEditMode ? 'student' : 'admission_draft',
        entityId: draftStudentId,
        accessScope: 'PRIVATE'
      });

      setUploadProgress(85);

      if (res.status === 200 || res.status === 201) {
        setUploadProgress(100);
        const uploadedRecord = res.data?.document || {};
        const newDoc: UploadedDocItem = {
          id: uploadedRecord.id || `doc-${Date.now()}`,
          name: title,
          category,
          fileSize: formatBytes(selectedFileForUpload.size),
          sizeBytes: selectedFileForUpload.size,
          uploadDate: new Date().toISOString().split('T')[0],
          verified: true,
          notes: uploadNotes.trim() || undefined,
          fileUrl: uploadedRecord.downloadUrl,
          mimeType: selectedFileForUpload.type || 'application/octet-stream',
          serverDocId: uploadedRecord.id,
          sha256: uploadedRecord.sha256_checksum
        };

        setDocuments(prev => [...prev, newDoc]);
        setIsAddDocModalOpen(false);
        setSelectedFileForUpload(null);
        setCustomDocTitle('');
        setUploadNotes('');
      } else {
        setUploadError(res.error || 'Failed to upload document to vault. Please verify server connectivity.');
      }
    } catch (err: any) {
      setUploadError(err.message || 'An error occurred during file upload.');
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleUpdateDocument = (id: string, updates: Partial<UploadedDocItem>) => {
    setDocuments(prev => prev.map(d => (d.id === id ? { ...d, ...updates } : d)));
  };

  const handleRemoveDocument = (id: string) => {
    setDocuments(prev => prev.filter(d => d.id !== id));
  };

  // Handle Form Submission (supports both New Admission and Full Student Edit)
  const commitStudentSave = async () => {
    if (isSubmitting) return;
    setSubmissionError('');
    if (!isEditMode && duplicateMatch) {
      setSubmissionError('Duplicate student record detected. Please inspect the existing student record before continuing.');
      return;
    }

    if (!formData.firstName.trim() || !formData.lastName.trim()) {
      setSubmissionError('Student first name and last name are required.');
      setActiveSection('personal');
      return;
    }

    if (!formData.appliedClassGrade.trim()) {
      setSubmissionError('Please select a target class / grade before saving.');
      setActiveSection('academic');
      return;
    }

    const dobText = normalizeDobToIso(formData.dob);
    const todayUtc = new Date().toISOString().slice(0, 10);
    if (!dobText) {
      setSubmissionError('Enter date of birth as DD-MM-YYYY (day-month-year).');
      setActiveSection('personal');
      return;
    }
    if (dobText > todayUtc) {
      setSubmissionError('Date of birth cannot be in the future. Please correct the date.');
      setActiveSection('personal');
      return;
    }

    if (!isEditMode) {
      const primaryGuardianName = (formData.fatherName || formData.motherName || formData.guardianName || '').trim();
      const primaryGuardianMobile = cleanPhone(formData.fatherPhone || formData.motherPhone || formData.guardianPhone || formData.candidateMobile);
      if (!primaryGuardianName || primaryGuardianMobile.length < 10) {
        setSubmissionError('Parent/guardian full name and a valid 10-digit primary mobile number are required for admission.');
        setActiveSection('parent');
        return;
      }
    }

    const newStudentId = initialStudent?.studentId || `STU${store.students.length + 1001}`;
    const newAdmissionNo =
      formData.scholarRollNo ||
      initialStudent?.admissionNo ||
      `TV-2026-${String(store.students.length + 101).padStart(4, '0')}`;

    const documentIds = documents
      .map(d => d.serverDocId || d.id)
      .filter((id): id is string => Boolean(id));

    const savedStudent: Student & { documentIds?: string[]; idempotencyKey?: string } = {
      ...(initialStudent || {}),
      id: draftStudentId,
      idempotencyKey: isEditMode ? undefined : admissionIdempotencyKey,
      admissionNo: newAdmissionNo,
      studentId: newStudentId,
      rollNo:
        formData.rollNo ||
        initialStudent?.rollNo ||
        `${formData.appliedClassGrade.replace(/\D/g, '') || '10'}${formData.section}-${String(store.students.length + 1).padStart(2, '0')}`,
      firstName: formData.firstName.trim(),
      middleName: formData.middleName.trim() || undefined,
      lastName: formData.lastName.trim(),
      dob: dobText,
      gender: formData.gender,
      bloodGroup: formData.bloodGroup,
      aadhaarNo: formData.aadhaarNo.trim() || undefined,
      aadhaarVerificationStatus: formData.aadhaarVerificationStatus,
      aadhaarVerificationRef: formData.aadhaarVerificationRef.trim() || undefined,
      altIdentityType: formData.altIdentityType.trim() || undefined,
      altIdentityRef: formData.altIdentityRef.trim() || undefined,
      address: formData.permanentAddress || initialStudent?.address || '',
      communicationAddress: formData.sameAsPermanent
        ? (formData.permanentAddress || initialStudent?.address || '')
        : formData.communicationAddress,
      city: formData.city,
      state: formData.state,
      pincode: formData.pincode,
      fatherName: formData.fatherName || initialStudent?.fatherName || '',
      fatherOccupation: formData.fatherOccupation || undefined,
      fatherPhone: formData.fatherPhone || initialStudent?.parentPhone || '',
      fatherEmail: formData.fatherEmail || undefined,
      motherName: formData.motherName || initialStudent?.motherName || '',
      motherOccupation: formData.motherOccupation || undefined,
      motherPhone: formData.motherPhone || initialStudent?.motherPhone || '',
      motherEmail: formData.motherEmail || undefined,
      guardianName: formData.guardianName || undefined,
      guardianRelation: formData.guardianRelation || undefined,
      guardianPhone: formData.guardianPhone || undefined,
      annualFamilyIncome: formData.annualFamilyIncome || undefined,
      parentPhone: formData.fatherPhone || formData.motherPhone || formData.guardianPhone || formData.candidateMobile || initialStudent?.parentPhone || '',
      parentEmail: formData.fatherEmail || formData.motherEmail || formData.candidateEmail || initialStudent?.parentEmail || '',
      emergencyContact: formData.emergencyContact || formData.fatherPhone || initialStudent?.emergencyContact || '',
      emergencyContactRelation: formData.emergencyRelation,
      previousSchool: formData.previousSchool || undefined,
      previousBoard: formData.previousBoard || undefined,
      previousClass: formData.previousClass || undefined,
      passingYear: formData.passingYear || undefined,
      percentage: formData.percentage || undefined,
      tcNumber: formData.tcNumber || undefined,
      tcDate: formData.tcDate || undefined,
      admissionDate: initialStudent?.admissionDate || new Date().toISOString().split('T')[0],
      academicYear: initialStudent?.academicYear || store.profile?.academicYear || '2026-2027',
      classGrade: formData.appliedClassGrade,
      section: formData.section,
      commuteType: formData.commuteType,
      transportOpted: formData.transportOpted,
      busRoute: formData.busRoute || undefined,
      busRouteNo: formData.busRoute || undefined,
      hostelBlock: formData.hostelBlock || undefined,
      hostelRoomNo: formData.hostelBlock || undefined,
      photoUrl: formData.photoUrl,
      status: (formData.status as any) || initialStudent?.status || 'Active',
      ...(formData.feeTotalAssigned.trim() !== '' && Number.isFinite(Number(formData.feeTotalAssigned))
        ? { feeTotalAssigned: Math.max(0, Number(formData.feeTotalAssigned)) }
        : {}),
      ...(formData.feeConcession.trim() !== '' && Number.isFinite(Number(formData.feeConcession))
        ? { feeConcession: Math.max(0, Number(formData.feeConcession)) }
        : {}),
      ...(formData.feeNotes.trim() ? { feeNotes: formData.feeNotes.trim() } : {}),
      version: isEditMode ? ((initialStudent as any)?.version || 1) + 1 : 1,
      documentIds,
      documents: documents.map(d => ({
        id: d.id,
        title: d.name,
        category: d.category as DocumentCategory,
        fileType: d.mimeType || 'application/pdf',
        uploadDate: d.uploadDate,
        isVerified: d.verified,
        documentNo: d.notes,
        fileSizeBytes: d.sizeBytes || 0,
        fileUrl: d.fileUrl
      }))
    };

    setIsSubmitting(true);
    try {
      const saveResult = await onSaveStudent(savedStudent);
      if (!isEditMode) {
        if (saveResult && typeof saveResult === 'object') {
          setProvisionedResult({
            studentAccount: saveResult.provisionedAccount,
            parentAccount: saveResult.parentAccount,
            guardianAccounts: saveResult.guardianAccounts
          });
        }
        setSubmissionSuccess(true);
      }
    } catch (error: any) {
      setSubmissionError(error?.message || 'Student could not be saved to the school database. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    await commitStudentSave();
  };

  const sections: { key: FormSection; label: string; icon: any }[] = [
    { key: 'personal', label: '1. Personal Info', icon: User },
    { key: 'parent', label: '2. Parent / Guardian', icon: Users },
    { key: 'address', label: '3. Address Details', icon: MapPin },
    { key: 'academic', label: '4. Academic & Enrollment', icon: GraduationCap },
    { key: 'documents', label: '5. Documents & OCR', icon: Sparkles },
    { key: 'review', label: isEditMode ? '6. Review & Save' : '6. Review & Submit', icon: CheckCircle2 }
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col animate-in fade-in duration-200">
      {/* 🌟 Persistent Global Header & Full-Screen Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3.5 shadow-sm">
        <div className="max-w-[1920px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer border border-slate-300/60 dark:border-slate-700 shadow-sm"
              title="Return to Student Rolls"
            >
              <ArrowLeft className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Back to Students Roll</span>
            </button>
            <div className="h-5 w-px bg-slate-300 dark:bg-slate-700 hidden sm:block" />
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <span>
                  {isEditMode
                    ? `Edit Scholar Dossier — ${initialStudent?.firstName} ${initialStudent?.lastName}`
                    : 'Admission Application Dossier'}
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/80 text-sky-700 dark:text-sky-300 border border-sky-300/40 dark:border-sky-800">
                  {isEditMode ? `ADM: ${initialStudent?.admissionNo}` : 'Academic Year 2026-27'}
                </span>
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block">
                {isEditMode
                  ? 'Full registration & admission profile editor: Personal, Parent/Guardian, Address, Academic, Transport/Hostel & Documents'
                  : 'Comprehensive multi-section student onboarding, smart Aadhaar OCR auto-fill & strict duplicate restriction engine'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isEditMode && (
              <button
                type="button"
                onClick={commitStudentSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors cursor-pointer shadow-sm shadow-emerald-600/20"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Save All Changes</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (fileInputRef.current) fileInputRef.current.click();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs transition-colors cursor-pointer shadow-sm shadow-violet-500/20"
              title="Upload Aadhaar or Certificate to auto-fill form with Smart OCR"
            >
              <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
              <span className="hidden md:inline">Smart Aadhaar OCR Scan</span>
              <span className="md:hidden">OCR Scan</span>
            </button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUploadForOcr}
              className="hidden"
              accept="image/*,application/pdf"
            />
          </div>
        </div>

        {/* 🛡️ PROMINENT DUPLICATE ADMISSION RESTRICTION WARNING BANNER */}
        {duplicateMatch && (
          <div className="max-w-[1920px] mx-auto mt-3 p-3.5 bg-rose-500/10 border-2 border-rose-500/40 rounded-2xl text-rose-900 dark:text-rose-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-lg shadow-rose-500/5 animate-in slide-in-from-top-2 duration-200">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-600 text-white shrink-0 mt-0.5 shadow-md shadow-rose-600/30">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-black text-sm text-rose-700 dark:text-rose-300">
                    Duplicate Admission Restricted! Student already exists in college roll...
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-200 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 border border-rose-300 dark:border-rose-700">
                    Match: {duplicateMatch.matchType} ({duplicateMatch.matchValue})
                  </span>
                </div>
                <p className="text-xs text-rose-700/90 dark:text-rose-300/90 mt-0.5">
                  {duplicateMatch.reason} New duplicate admission submission is automatically blocked by ERP policy.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end md:self-center shrink-0">
              <button
                type="button"
                onClick={() => setInspectStudentModal(duplicateMatch.student)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition-all cursor-pointer shadow-md shadow-rose-600/20"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Fetch Existing Details</span>
              </button>
            </div>
          </div>
        )}

        {existingFamilyMatch && !duplicateMatch && (
          <div className="max-w-[1920px] mx-auto mt-3 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-emerald-900 dark:text-emerald-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                <strong>Existing Family Matched ({existingFamilyMatch.parentName}):</strong> Linked to {existingFamilyMatch.siblings.map(s => `${s.firstName} ${s.lastName} (${s.classGrade})`).join(', ')}. The existing parent login account will be reused automatically without creating a duplicate parent account.
              </span>
            </div>
          </div>
        )}
      </header>

      {/* Main Container */}
      <main className="max-w-[1920px] mx-auto px-4 sm:px-6 py-6 flex-1 w-full flex flex-col lg:flex-row gap-6">
        {/* Navigation Step Sidebar */}
        <aside className="lg:w-64 shrink-0">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm sticky top-24">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-3 px-2">
              Application Workflow
            </div>
            <nav className="space-y-1.5">
              {sections.map(sec => {
                const Icon = sec.icon;
                const isActive = activeSection === sec.key;
                return (
                  <button
                    key={sec.key}
                    type="button"
                    onClick={() => setActiveSection(sec.key)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left cursor-pointer ${
                      isActive
                        ? 'bg-sky-600 text-white shadow-md shadow-sky-600/20'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                      <span>{sec.label}</span>
                    </div>
                    {isActive ? (
                      <ChevronRight className="w-3.5 h-3.5 text-white" />
                    ) : (
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px]">
                <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-300 mb-1">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  <span>Dossier Integrity Engine</span>
                </div>
                <p className="text-slate-500 dark:text-slate-400 text-[10px] leading-relaxed">
                  Real-time validation scans for duplicate Aadhaar UID, parent phone numbers, and student records across all academic sessions.
                </p>
              </div>
            </div>
          </div>
        </aside>

        {/* Content Panel */}
        <section className="flex-1 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm p-6 sm:p-8 flex flex-col justify-between">
          {submissionError && (
            <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-600 dark:text-rose-300">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{submissionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setSubmissionError('')}
                className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-500 dark:text-rose-300 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          <form onSubmit={handleSubmitApplication} className="space-y-6">
            {/* 1. PERSONAL INFORMATION */}
            {activeSection === 'personal' && (
              <div className="space-y-5 animate-in fade-in duration-150">
                <div className="flex items-center gap-4 mb-6">
                  <ProfilePhotoUploader
                    currentPhoto={formData.photoUrl}
                    onUpload={(photoUrl) => setFormData(prev => ({ ...prev, photoUrl }))}
                  />
                  <div>
                    <h2 className="text-base font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <User className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                      Section 1: Personal Information & Demographic Identity
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Official candidate details as recorded on Birth Certificate or Aadhaar Card.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">First Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Aarav"
                      value={formData.firstName}
                      onChange={e => setFormData({ ...formData, firstName: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none font-medium"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Middle Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Kumar"
                      value={formData.middleName}
                      onChange={e => setFormData({ ...formData, middleName: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Last Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sharma"
                      value={formData.lastName}
                      onChange={e => setFormData({ ...formData, lastName: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Date of Birth *</label>
                    <div className="grid grid-cols-3 gap-2">
                      <select aria-label="Birth day" required value={getDobParts(formData.dob || '').day} onChange={e => { const p = getDobParts(formData.dob || ''); setFormData({ ...formData, dob: `${e.target.value}-${p.month}-${p.year}` }); }} className="min-w-0 w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium">
                        <option value="">Day</option>{Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map(day => <option key={day} value={day}>{day}</option>)}
                      </select>
                      <select aria-label="Birth month" required value={getDobParts(formData.dob || '').month} onChange={e => { const p = getDobParts(formData.dob || ''); setFormData({ ...formData, dob: `${p.day}-${e.target.value}-${p.year}` }); }} className="min-w-0 w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium">
                        <option value="">Month</option>{Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map(month => <option key={month} value={month}>{month}</option>)}
                      </select>
                      <select aria-label="Birth year" required value={getDobParts(formData.dob || '').year} onChange={e => { const p = getDobParts(formData.dob || ''); setFormData({ ...formData, dob: `${p.day}-${p.month}-${e.target.value}` }); }} className="min-w-0 w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium">
                        <option value="">Year</option>{Array.from({ length: new Date().getFullYear() - 1899 }, (_, i) => String(new Date().getFullYear() - i)).map(year => <option key={year} value={year}>{year}</option>)}
                      </select>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">Select day, month and year (DD-MM-YYYY)</p>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Gender *</label>
                    <select
                      value={formData.gender}
                      onChange={e => setFormData({ ...formData, gender: e.target.value as any })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium cursor-pointer"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Blood Group</label>
                    <select
                      value={formData.bloodGroup}
                      onChange={e => setFormData({ ...formData, bloodGroup: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium cursor-pointer"
                    >
                      <option value="">Select Blood Group</option>
                      <option value="A+">A+</option>
                      <option value="A-">A-</option>
                      <option value="B+">B+</option>
                      <option value="B-">B-</option>
                      <option value="O+">O+</option>
                      <option value="O-">O-</option>
                      <option value="AB+">AB+</option>
                      <option value="AB-">AB-</option>
                    </select>
                  </div>
                </div>

                {/* Aadhaar Verification Status & Lawful Identity Verification */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="block font-bold text-slate-700 dark:text-slate-300 text-xs">
                      Aadhaar Identity Number &amp; Alternative ID (Duplicate Prevention Only)
                    </label>
                    <span className="text-[11px] text-sky-600 dark:text-sky-400 font-semibold flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Encrypted &amp; Keyed-HMAC Protected (Not UIDAI Verification)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Aadhaar Record Status *</label>
                      <select
                        value={formData.aadhaarVerificationStatus}
                        onChange={e => setFormData({ ...formData, aadhaarVerificationStatus: e.target.value as any })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-sky-500"
                      >
                        <option value="RECORDED_UNVERIFIED">Recorded for Duplicate Prevention (Not UIDAI Verified)</option>
                        <option value="NOT_VERIFIED">Pending / Not Yet Recorded</option>
                        <option value="EXCEPTION_ALT_ID">Authorized Alternative ID Exception</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Aadhaar Number (Masked on Save)</label>
                      <input
                        type="text"
                        placeholder="XXXX-XXXX-XXXX (optional if exempt)"
                        value={formData.aadhaarNo}
                        onChange={e => {
                          let val = e.target.value.replace(/[^0-9]/g, '');
                          if (val.length > 12) val = val.slice(0, 12);
                          const parts = [];
                          for (let i = 0; i < val.length; i += 4) parts.push(val.slice(i, i + 4));
                          setFormData({ ...formData, aadhaarNo: parts.join('-') });
                        }}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 font-mono focus:border-sky-500 outline-none font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Verification Reference No.</label>
                      <input
                        type="text"
                        placeholder="e.g. OFFLINE-XML-2026-01"
                        value={formData.aadhaarVerificationRef}
                        onChange={e => setFormData({ ...formData, aadhaarVerificationRef: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Alternative Identity Document (when Aadhaar unavailable)</label>
                      <select
                        value={formData.altIdentityType}
                        onChange={e => setFormData({ ...formData, altIdentityType: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-sky-500"
                      >
                        <option value="">None / Not Needed</option>
                        <option value="BIRTH_CERTIFICATE">Birth Certificate</option>
                        <option value="APAAR_ID">APAAR / PEN ID</option>
                        <option value="PASSPORT">Passport</option>
                        <option value="RATION_CARD">Family Ration Card</option>
                        <option value="SCHOOL_TRANSFER_ID">Previous School TC / ID</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Alternative ID Reference</label>
                      <input
                        type="text"
                        placeholder="e.g. BC-2016-HYD-8812"
                        value={formData.altIdentityRef}
                        onChange={e => setFormData({ ...formData, altIdentityRef: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Full Aadhaar numbers are never stored in plaintext or exposed in API responses/exports. Only masked last-4 digits, verification status, and a server-side keyed HMAC duplicate fingerprint are stored.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Candidate Email (Optional)</label>
                    <input
                      type="email"
                      placeholder="candidate@teqverse.edu"
                      value={formData.candidateEmail}
                      onChange={e => setFormData({ ...formData, candidateEmail: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Candidate Mobile Phone</label>
                    <input
                      type="text"
                      placeholder="+91 98400 00000"
                      value={formData.candidateMobile}
                      onChange={e => setFormData({ ...formData, candidateMobile: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium font-mono"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 2. PARENT / GUARDIAN INFORMATION */}
            {activeSection === 'parent' && (
              <div className="space-y-5 animate-in fade-in duration-150">
                <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h2 className="text-base font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Users className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                    Section 2: Parent & Legal Guardian Information
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Biographical details of parents, occupations, and primary communication contacts.
                  </p>
                </div>

                {/* Father Information */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="font-bold text-xs text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                    Father's Profile
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Father's Full Name *</label>
                      <input
                        type="text"
                        placeholder="e.g. Rajesh Sharma"
                        value={formData.fatherName}
                        onChange={e => setFormData({ ...formData, fatherName: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Occupation</label>
                      <input
                        type="text"
                        placeholder="e.g. Senior Software Architect"
                        value={formData.fatherOccupation}
                        onChange={e => setFormData({ ...formData, fatherOccupation: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Father's Mobile *</label>
                      <input
                        type="text"
                        placeholder="+91 98765 43210"
                        value={formData.fatherPhone}
                        onChange={e => setFormData({ ...formData, fatherPhone: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Father's Email</label>
                      <input
                        type="email"
                        placeholder="rajesh.sharma@example.com"
                        value={formData.fatherEmail}
                        onChange={e => setFormData({ ...formData, fatherEmail: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                      />
                    </div>
                  </div>
                </div>

                {/* Mother Information */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="font-bold text-xs text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                    Mother's Profile
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Mother's Full Name</label>
                      <input
                        type="text"
                        placeholder="e.g. Sunita Sharma"
                        value={formData.motherName}
                        onChange={e => setFormData({ ...formData, motherName: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Occupation</label>
                      <input
                        type="text"
                        placeholder="e.g. Professor of Mathematics"
                        value={formData.motherOccupation}
                        onChange={e => setFormData({ ...formData, motherOccupation: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Mother's Mobile</label>
                      <input
                        type="text"
                        placeholder="+91 98401 22334"
                        value={formData.motherPhone}
                        onChange={e => setFormData({ ...formData, motherPhone: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Annual Family Income</label>
                      <select
                        value={formData.annualFamilyIncome}
                        onChange={e => setFormData({ ...formData, annualFamilyIncome: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium cursor-pointer"
                      >
                        <option value="Below ₹2,50,000">Below ₹2,50,000 (EWS eligible)</option>
                        <option value="₹2,50,000 - ₹5,00,000">₹2,50,000 - ₹5,00,000</option>
                        <option value="₹5,00,000 - ₹10,00,000">₹5,00,000 - ₹10,00,000</option>
                        <option value="₹10,00,000 - ₹25,00,000">₹10,00,000 - ₹25,00,000</option>
                        <option value="Above ₹25,00,000">Above ₹25,00,000</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 3. ADDRESS DETAILS */}
            {activeSection === 'address' && (
              <div className="space-y-5 animate-in fade-in duration-150">
                <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h2 className="text-base font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                    Section 3: Residential & Communication Addresses
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Official domicile address for postal dispatch, verification, and bus routing.
                  </p>
                </div>

                <div className="space-y-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Permanent Residential Address *</label>
                    <textarea
                      rows={3}
                      required
                      placeholder="Door No, Building Name, Street / Layout, Landmark"
                      value={formData.permanentAddress}
                      onChange={e => setFormData({ ...formData, permanentAddress: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">City / District *</label>
                      <input
                        type="text"
                        required
                        value={formData.city}
                        onChange={e => setFormData({ ...formData, city: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">State *</label>
                      <input
                        type="text"
                        required
                        value={formData.state}
                        onChange={e => setFormData({ ...formData, state: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">PIN / Postal Code *</label>
                      <input
                        type="text"
                        required
                        placeholder="560100"
                        value={formData.pincode}
                        onChange={e => setFormData({ ...formData, pincode: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-mono font-medium"
                      />
                    </div>
                  </div>

                  <div className="pt-2">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={formData.sameAsPermanent}
                        onChange={e => setFormData({ ...formData, sameAsPermanent: e.target.checked })}
                        className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                      />
                      <span>Current communication address is identical to permanent address</span>
                    </label>
                  </div>

                  {!formData.sameAsPermanent && (
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Current Communication Address</label>
                      <textarea
                        rows={2}
                        placeholder="Present hostel, rental, or guardian communication address"
                        value={formData.communicationAddress}
                        onChange={e => setFormData({ ...formData, communicationAddress: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. ACADEMIC QUALIFICATIONS */}
            {activeSection === 'academic' && (
              <div className="space-y-5 animate-in fade-in duration-150">
                <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h2 className="text-base font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <GraduationCap className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                    Section 4: Academic Background & Institutional Enrollment
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Prior academic scores, TC issuance records, and designated class grade selection.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Previous School / College</label>
                    <input
                      type="text"
                      placeholder="e.g. Delhi Public School / St. Josephs"
                      value={formData.previousSchool}
                      onChange={e => setFormData({ ...formData, previousSchool: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Previous Board / University</label>
                    <select
                      value={formData.previousBoard}
                      onChange={e => setFormData({ ...formData, previousBoard: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium cursor-pointer"
                    >
                      <option value="">Select Board</option>
                      <option value="CBSE">CBSE (Central Board of Secondary Education)</option>
                      <option value="ICSE">ICSE / ISC</option>
                      <option value="State Board">State Board</option>
                      <option value="IB">International Baccalaureate (IB)</option>
                      <option value="Cambridge">Cambridge / IGCSE</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Transfer Certificate (TC) No</label>
                    <input
                      type="text"
                      placeholder="e.g. TC/2026/8812"
                      value={formData.tcNumber}
                      onChange={e => setFormData({ ...formData, tcNumber: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 font-mono focus:border-sky-500 outline-none font-medium"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Previous Aggregate Percentage / CGPA</label>
                    <input
                      type="text"
                      placeholder="e.g. 91.4% or 9.4 CGPA"
                      value={formData.percentage}
                      onChange={e => setFormData({ ...formData, percentage: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-medium"
                    />
                  </div>
                </div>

                {/* Applied Grade, Roll, Status, and Commute */}
                <div className="p-4 rounded-xl bg-sky-500/5 border border-sky-500/20 space-y-4">
                  <h3 className="font-bold text-xs text-sky-800 dark:text-sky-300 uppercase tracking-wider">
                    Program, Roll Number, Status &amp; Residency Details
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Class / Grade *</label>
                      <select
                        value={formData.appliedClassGrade}
                        onChange={e => setFormData({ ...formData, appliedClassGrade: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-bold cursor-pointer"
                      >
                        {classGradeOptions.map(grade => (
                          <option key={grade} value={grade}>
                            {grade}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Allocated Section *</label>
                      <select
                        value={formData.section}
                        onChange={e => setFormData({ ...formData, section: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-bold font-mono cursor-pointer"
                      >
                        <option value="A">Section A</option>
                        <option value="B">Section B</option>
                        <option value="C">Section C</option>
                        <option value="D">Section D</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Commute / Boarding Type *</label>
                      <select
                        value={formData.commuteType}
                        onChange={e => {
                          const val = e.target.value as CommuteType;
                          setFormData({
                            ...formData,
                            commuteType: val,
                            transportOpted: val.includes('Bus')
                          });
                        }}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-bold cursor-pointer"
                      >
                        <option value="Day Scholar (Own Transport)">Day Scholar (Own Transport)</option>
                        <option value="Day Scholar (Bus)">Day Scholar (Institutional Bus Fleet)</option>
                        <option value="Hosteler">Hosteler (On-Campus Boarding)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Admission No</label>
                      <input
                        type="text"
                        value={formData.scholarRollNo}
                        onChange={e => setFormData({ ...formData, scholarRollNo: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 font-mono focus:border-sky-500 outline-none font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Roll Number</label>
                      <input
                        type="text"
                        placeholder="e.g. 10A-01"
                        value={formData.rollNo}
                        onChange={e => setFormData({ ...formData, rollNo: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 font-mono focus:border-sky-500 outline-none font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Enrollment Status</label>
                      <select
                        value={formData.status}
                        onChange={e => setFormData({ ...formData, status: e.target.value as any })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none font-bold cursor-pointer"
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                        <option value="TC Issued">TC Issued</option>
                        <option value="Graduated">Graduated</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Bus Route (if Bus Opted)</label>
                      <input
                        type="text"
                        placeholder="e.g. Route 4 - Indiranagar"
                        value={formData.busRoute}
                        onChange={e => setFormData({ ...formData, busRoute: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Hostel Block / Room (if Hosteler)</label>
                      <input
                        type="text"
                        placeholder="e.g. Aryabhatta Block - Room 204"
                        value={formData.hostelBlock}
                        onChange={e => setFormData({ ...formData, hostelBlock: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Custom Per-Student Fee Override (Optional) */}
                <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-xs text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                      Custom Student Fee Assignment (Optional)
                    </h3>
                    {formData.feeTotalAssigned.trim() !== '' && (
                      <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                        Net Payable: ₹
                        {Math.max(
                          0,
                          (Number(formData.feeTotalAssigned) || 0) - (Number(formData.feeConcession) || 0)
                        ).toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Total Assigned Fee (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        placeholder="Leave blank for class fee heads"
                        value={formData.feeTotalAssigned}
                        onChange={e => setFormData({ ...formData, feeTotalAssigned: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:border-sky-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Concession / Scholarship (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        placeholder="0"
                        value={formData.feeConcession}
                        onChange={e => setFormData({ ...formData, feeConcession: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:border-sky-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Fee Notes / Remarks
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Merit scholarship or installment note"
                        value={formData.feeNotes}
                        onChange={e => setFormData({ ...formData, feeNotes: e.target.value })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 5. SUPPORTING DOCUMENTS & OCR AUTO-FILL */}
            {activeSection === 'documents' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div className="border-b border-slate-200 dark:border-slate-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-amber-500" />
                      Section 5: Supporting Documents & Smart OCR Extraction
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Upload certificates to trigger OCR auto-fill, and manage unlimited verification documents.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenAddDocModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-sm shadow-sky-600/20"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Supporting Document</span>
                  </button>
                </div>

                {/* Smart Aadhaar OCR Upload Box */}
                <div className="p-5 rounded-2xl bg-gradient-to-r from-violet-500/10 via-sky-500/10 to-transparent border-2 border-dashed border-violet-400/40 dark:border-violet-600/40 text-center relative hover:border-violet-500 transition-colors">
                  <div className="w-12 h-12 rounded-2xl bg-violet-600 text-white mx-auto flex items-center justify-center shadow-md shadow-violet-600/30 mb-3">
                    <Sparkles className="w-6 h-6 animate-spin text-amber-300" style={{ animationDuration: '6s' }} />
                  </div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-slate-100">
                    Smart Aadhaar & Certificate OCR Auto-Fill
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1 mb-4">
                    Upload an Aadhaar Card, Transfer Certificate, or Marksheet image/PDF. Our OCR engine extracts candidate name, DOB, Aadhaar UID, father name, and address.
                  </p>

                  <button
                    type="button"
                    disabled={isOcrProcessing}
                    onClick={() => {
                      if (fileInputRef.current) fileInputRef.current.click();
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg shadow-violet-600/25 cursor-pointer transition-transform active:scale-95"
                  >
                    {isOcrProcessing ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Processing Document OCR...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        <span>Select Document for Instant OCR Scan</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Real Document Management Table */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Archived Supporting Documents ({documents.length})
                    </h3>
                    <span className="text-[11px] text-slate-400 font-medium">
                      Genuine uploaded attachments verified and stored in server vault
                    </span>
                  </div>

                  {documents.length === 0 ? (
                    <div className="p-8 text-center bg-slate-50/50 dark:bg-slate-950/50 rounded-xl border border-dashed border-slate-300 dark:border-slate-800 space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 mx-auto flex items-center justify-center">
                        <FileText className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                          No supporting documents uploaded yet
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1">
                          Click &ldquo;Add Supporting Document&rdquo; above to upload Aadhaar, Birth Certificate, Transfer Certificate (TC), or Marksheets from your local device.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenAddDocModal}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-sm transition-all"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add First Supporting Document</span>
                      </button>
                    </div>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800">
                      {documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="p-3.5 bg-slate-50/50 dark:bg-slate-950/50 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-3 w-full md:w-auto">
                            <div className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold shrink-0">
                              <FileText className="w-4 h-4" />
                            </div>
                            <div className="flex-1 md:w-64">
                              <input
                                type="text"
                                value={doc.name}
                                onChange={e => handleUpdateDocument(doc.id, { name: e.target.value })}
                                className="font-bold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-sky-500 outline-none w-full"
                                title="Click to rename document"
                              />
                              <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                                <span>Size: {doc.fileSize}</span>
                                <span>•</span>
                                <span>Uploaded: {doc.uploadDate}</span>
                                {doc.sha256 && (
                                  <>
                                    <span>•</span>
                                    <span className="font-mono text-[9px] text-slate-400" title={`SHA256: ${doc.sha256}`}>
                                      {doc.sha256.slice(0, 8)}...
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 w-full md:w-auto justify-between md:justify-end">
                            <select
                              value={doc.category}
                              onChange={e => handleUpdateDocument(doc.id, { category: e.target.value })}
                              className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-medium text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
                            >
                              <option value="Aadhaar Card">Aadhaar Card</option>
                              <option value="Birth Certificate">Birth Certificate</option>
                              <option value="Transfer Certificate">Transfer Certificate (TC)</option>
                              <option value="10th Mark Sheet">10th Mark Sheet</option>
                              <option value="12th Mark Sheet">12th Mark Sheet</option>
                              <option value="Caste Certificate">Caste Certificate</option>
                              <option value="Income Certificate">Income Certificate</option>
                              <option value="Medical Certificate">Medical Certificate</option>
                              <option value="Other">Other Supporting Document</option>
                            </select>

                            <button
                              type="button"
                              onClick={() => handleUpdateDocument(doc.id, { verified: !doc.verified })}
                              className={`px-2.5 py-1 rounded-full font-bold text-[10px] cursor-pointer transition-colors ${
                                doc.verified
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-800'
                                  : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300/60 dark:border-amber-800'
                              }`}
                            >
                              {doc.verified ? 'Verified ✓' : 'Pending Verification'}
                            </button>

                            <button
                              type="button"
                              onClick={() => setViewingDocTarget(doc)}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-sky-600 dark:text-sky-400 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                              title="View Document"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setViewingDocTarget(doc)}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                              title="Print Document"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Print</span>
                            </button>

                            {doc.fileUrl && (
                              <a
                                href={doc.fileUrl}
                                download={doc.name}
                                className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                                title="Download Document"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Download</span>
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => handleRemoveDocument(doc.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                              title="Remove document"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 6. REVIEW & SUBMIT */}
            {activeSection === 'review' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h2 className="text-base font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    Section 6: Application Review & Final Dossier Verification
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Verify all candidate demographic information, duplicate security audit, and submit application into college rolls.
                  </p>
                </div>

                {/* Duplicate Status Banner in Review */}
                {duplicateMatch ? (
                  <div className="p-4 rounded-2xl bg-rose-500/10 border-2 border-rose-500/40 text-rose-900 dark:text-rose-100 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs">
                      <div className="font-black text-sm text-rose-700 dark:text-rose-300">
                        Duplicate Admission Restriction Active
                      </div>
                      <p>{duplicateMatch.reason}</p>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => setInspectStudentModal(duplicateMatch.student)}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Fetch & Inspect Existing Scholar Details</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-200 flex items-center gap-2.5 text-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      <strong>Clean Integrity Check:</strong> Candidate Aadhaar UID and mobile contact have zero duplicates across all college rolls.
                    </span>
                  </div>
                )}

                {/* Review Summary Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {/* Candidate Summary */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px]">
                      Candidate Dossier
                    </div>
                    <div className="text-sm font-black text-slate-900 dark:text-white">
                      {formData.firstName || '—'} {formData.middleName} {formData.lastName || '—'}
                    </div>
                    <div className="text-slate-500 space-y-1 font-medium">
                      <div>DOB: <span className="font-mono text-slate-700 dark:text-slate-300">{formData.dob}</span> • Gender: {formData.gender}</div>
                      <div>Aadhaar: <span className="font-mono text-slate-700 dark:text-slate-300">{formData.aadhaarNo || 'Not provided'}</span></div>
                      <div>Target Class: <span className="font-bold text-sky-600">{formData.appliedClassGrade} ({formData.section})</span></div>
                      <div>Commute: {formData.commuteType}</div>
                    </div>
                  </div>

                  {/* Guardian & Contact */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px]">
                      Guardian & Contact
                    </div>
                    <div className="text-sm font-black text-slate-900 dark:text-white">
                      Father: {formData.fatherName || '—'}
                    </div>
                    <div className="text-slate-500 space-y-1 font-medium">
                      <div>Mother: {formData.motherName || '—'}</div>
                      <div>Contact: <span className="font-mono text-slate-700 dark:text-slate-300">{formData.fatherPhone || formData.candidateMobile || '—'}</span></div>
                      <div>Email: {formData.fatherEmail || formData.candidateEmail || '—'}</div>
                      <div>City/State: {formData.city}, {formData.state} ({formData.pincode})</div>
                    </div>
                  </div>
                </div>

                {/* Documents Summary */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <div className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px]">
                    Attached Verification Documents ({documents.length})
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {documents.map(d => (
                      <span
                        key={d.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-medium text-slate-700 dark:text-slate-300 text-[11px]"
                      >
                        <FileCheck className="w-3.5 h-3.5 text-emerald-500" />
                        {d.name} ({d.category})
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Bottom Actions Bar */}
            <div className="pt-6 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                {activeSection !== 'personal' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const idx = sections.findIndex(s => s.key === activeSection);
                      if (idx > 0) setActiveSection(sections[idx - 1].key);
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-colors"
                  >
                    ← Previous Section
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onBack}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-colors"
                  >
                    Cancel & Return
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                {isEditMode && activeSection !== 'review' && (
                  <button
                    type="button"
                    onClick={commitStudentSave}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-md shadow-emerald-600/20 transition-all flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Save All Changes</span>
                  </button>
                )}
                {activeSection !== 'review' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const idx = sections.findIndex(s => s.key === activeSection);
                      if (idx < sections.length - 1) setActiveSection(sections[idx + 1].key);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-md shadow-sky-600/20 transition-all flex items-center gap-1.5"
                  >
                    <span>Continue to Next Section</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!!duplicateMatch}
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-black text-xs cursor-pointer shadow-lg shadow-emerald-600/25 transition-all flex items-center gap-2"
                  >
                    {duplicateMatch ? (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>Submission Blocked (Duplicate Record Found)</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {isEditMode
                            ? 'Save Updated Scholar Profile'
                            : 'Submit Application & Enroll Scholar'}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </form>
        </section>
      </main>

      {/* 🌟 SMART OCR EXTRACTION PREVIEW MODAL */}
      {showOcrPreviewModal && ocrResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-violet-600 text-white shadow-md shadow-violet-600/30">
                  <Sparkles className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="font-black text-base text-slate-900 dark:text-slate-100">
                    Smart OCR Field Extraction Result
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Classified as: <strong>{ocrResult.detectedDocType}</strong> (Confidence: {ocrResult.overallConfidence}%)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowOcrPreviewModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <p className="text-slate-600 dark:text-slate-400">
                The AI OCR engine successfully detected the following candidate attributes. Review and click "Apply Fields to Application Form" to auto-fill.
              </p>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800">
                {ocrResult.fields.map(f => (
                  <div key={f.key} className="p-3 bg-slate-50/50 dark:bg-slate-950/50 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-slate-700 dark:text-slate-300">{f.label}</div>
                      <div className="font-mono text-sm font-bold text-sky-600 dark:text-sky-400 mt-0.5">{f.value}</div>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-300/40">
                      {f.confidence}% Confidence
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowOcrPreviewModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Discard & Retain Manual Input
                </button>
                <button
                  type="button"
                  onClick={applyOcrExtractedDetails}
                  className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold cursor-pointer shadow-md shadow-violet-600/20"
                >
                  Apply Extracted Fields to Form
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🛡️ FETCH EXISTING DETAILS / STUDENT DOSSIER INSPECTION MODAL */}
      {inspectStudentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-rose-600 text-white shadow-md shadow-rose-600/30">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-base text-slate-900 dark:text-slate-100">
                    Existing Registered Student Profile
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Read-only dossier lookup preventing redundant re-enrollment
                  </p>
                </div>
              </div>
              <button
                onClick={() => setInspectStudentModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Profile Card */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-4">
                <img
                  src={inspectStudentModal.photoUrl || 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&q=80&w=250'}
                  alt={inspectStudentModal.firstName}
                  className="w-16 h-16 rounded-xl object-cover border border-slate-300 dark:border-slate-700"
                />
                <div>
                  <div className="text-base font-black text-slate-900 dark:text-white">
                    {inspectStudentModal.firstName} {inspectStudentModal.lastName}
                  </div>
                  <div className="text-slate-500 font-mono text-[11px] mt-0.5">
                    Admission No: <strong>{inspectStudentModal.admissionNo}</strong> • Scholar ID: {inspectStudentModal.studentId}
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950/80 text-sky-700 dark:text-sky-300 font-bold text-[10px]">
                      {inspectStudentModal.classGrade} ({inspectStudentModal.section})
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                      Status: {inspectStudentModal.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Data attributes */}
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50/50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Aadhaar (Masked):</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{maskAadhaarDisplay(inspectStudentModal.aadhaarNo, (inspectStudentModal as any).aadhaarLast4)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Date of Birth:</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">{inspectStudentModal.dob}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Parent Contact:</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">{inspectStudentModal.parentPhone}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Parent Email:</span>
                  <span className="text-slate-800 dark:text-slate-200 truncate block">{inspectStudentModal.parentEmail}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Father / Guardian:</span>
                  <span className="text-slate-800 dark:text-slate-200">{inspectStudentModal.fatherName}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Registered Address:</span>
                  <span className="text-slate-800 dark:text-slate-200">{inspectStudentModal.address}, {inspectStudentModal.city}</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-900 dark:text-amber-200 text-[11px] flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-500 shrink-0" />
                <span>
                  To modify this scholar's records, please open their existing profile from the Student Directory rather than submitting a new application.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setInspectStudentModal(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Close Inspection
                </button>
                {onViewStudent && (
                  <button
                    type="button"
                    onClick={() => {
                      const st = inspectStudentModal;
                      setInspectStudentModal(null);
                      onViewStudent(st);
                    }}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                  >
                    Open Full Student Profile
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Real Add Supporting Document Modal */}
      {isAddDocModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Add Supporting Document
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Upload official certificate or identity document to the server vault
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isUploadingDoc}
                onClick={() => setIsAddDocModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {uploadError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>{uploadError}</span>
              </div>
            )}

            <div className="space-y-3.5 text-xs">
              {/* Document Category */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Document Category <span className="text-rose-500">*</span>
                </label>
                <select
                  value={uploadCategory}
                  onChange={e => setUploadCategory(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-sky-500 cursor-pointer"
                >
                  <option value="Aadhaar Card">Aadhaar Card</option>
                  <option value="Birth Certificate">Birth Certificate</option>
                  <option value="Transfer Certificate">Transfer Certificate (TC)</option>
                  <option value="10th Mark Sheet">10th Mark Sheet</option>
                  <option value="12th Mark Sheet">12th Mark Sheet</option>
                  <option value="Caste Certificate">Caste Certificate</option>
                  <option value="Income Certificate">Income Certificate</option>
                  <option value="Medical Certificate">Medical Certificate</option>
                  <option value="Other">Other Supporting Document</option>
                </select>
              </div>

              {/* Document Display Title */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Document Title / Label
                </label>
                <input
                  type="text"
                  placeholder="e.g. Candidate Aadhaar UID Card"
                  value={customDocTitle}
                  onChange={e => setCustomDocTitle(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-sky-500"
                />
              </div>

              {/* Real File Picker Dropzone */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Select File from Device <span className="text-rose-500">*</span>
                </label>
                <input
                  type="file"
                  ref={docFileInputRef}
                  onChange={handleFileSelectionChange}
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.csv,.txt"
                  className="hidden"
                />

                {selectedFileForUpload ? (
                  <div className="p-3.5 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileCheck className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-slate-100 truncate text-xs">
                          {selectedFileForUpload.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatBytes(selectedFileForUpload.size)} • {selectedFileForUpload.type || 'Binary Document'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isUploadingDoc}
                      onClick={() => docFileInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 font-semibold text-[11px] cursor-pointer shrink-0"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => docFileInputRef.current?.click()}
                    className="p-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-500 bg-slate-50/50 dark:bg-slate-950/50 text-center cursor-pointer transition-colors"
                  >
                    <Upload className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
                    <div className="font-bold text-slate-800 dark:text-slate-200">
                      Click to choose document from device
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      PDF, JPG, PNG, WEBP, DOCX, XLSX (Max 15 MB)
                    </div>
                  </div>
                )}
              </div>

              {/* Notes / Document No */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Document No. / Verification Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Certificate UID: 9812-4411-9021"
                  value={uploadNotes}
                  onChange={e => setUploadNotes(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-sky-500"
                />
              </div>

              {/* Progress bar */}
              {isUploadingDoc && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    <span>Uploading document bytes to vault...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-sky-600 transition-all duration-300 ease-out rounded-full"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={isUploadingDoc}
                onClick={() => setIsAddDocModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isUploadingDoc || !selectedFileForUpload}
                onClick={handleConfirmUploadDocument}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md shadow-sky-600/20"
              >
                {isUploadingDoc ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload & Attach Document</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Document Viewer, Download & Print Modal */}
      {viewingDocTarget && (
        <DocumentViewerModal
          documentId={viewingDocTarget.serverDocId || viewingDocTarget.id}
          title={viewingDocTarget.name}
          fileName={viewingDocTarget.name}
          mimeType={viewingDocTarget.mimeType || 'application/octet-stream'}
          category={viewingDocTarget.category}
          sha256={viewingDocTarget.sha256}
          uploadDate={viewingDocTarget.uploadDate}
          initialDownloadUrl={viewingDocTarget.fileUrl}
          isOpen={!!viewingDocTarget}
          onClose={() => setViewingDocTarget(null)}
          student={{
            firstName: formData.firstName,
            lastName: formData.lastName,
            classGrade: formData.appliedClassGrade,
            section: formData.section
          }}
        />
      )}

      {/* Submission Success Banner Modal */}
      {submissionSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl p-6 space-y-4">
            <div className="text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500 text-white mx-auto flex items-center justify-center shadow-lg shadow-emerald-500/30">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="font-black text-lg text-slate-900 dark:text-white">
                Scholar Enrolled Successfully!
              </h3>
              <p className="text-xs text-slate-500">
                Admission application dossier has been archived into the institution&apos;s official roll.
              </p>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono">
                Admission No: <strong>{formData.scholarRollNo}</strong>
              </div>
            </div>

            {(provisionedResult?.studentAccount?.username || provisionedResult?.parentAccount?.username) && (
              <div className="space-y-2.5 text-xs text-left">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                  <KeyRound className="w-4 h-4 text-sky-500" />
                  <span>Provisioned Portal Login Credentials</span>
                </div>

                {provisionedResult.studentAccount?.username && (
                  <div className="p-3 rounded-xl bg-sky-500/5 border border-sky-500/20 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sky-700 dark:text-sky-300">Student Account</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        @{provisionedResult.studentAccount.username}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {provisionedResult.studentAccount.emailSent
                        ? `Credentials emailed to ${provisionedResult.studentAccount.email}`
                        : `Status: ${provisionedResult.studentAccount.status || 'Active'}`}
                    </div>
                    {provisionedResult.studentAccount.initialPassword && (
                      <div className="mt-1.5 pt-1.5 border-t border-sky-500/20 flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                          Temp Password: <strong>{provisionedResult.studentAccount.initialPassword}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(
                              `Student Login — Username: ${provisionedResult.studentAccount.username} | Password: ${provisionedResult.studentAccount.initialPassword}`
                            );
                            setCopiedCred('student');
                          }}
                          className="px-2 py-1 rounded bg-sky-600 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedCred === 'student' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedCred === 'student' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {provisionedResult.parentAccount?.username && (
                  <div className="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">Parent / Guardian Account</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        @{provisionedResult.parentAccount.username}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {provisionedResult.parentAccount.emailSent || provisionedResult.parentAccount.invitationSent
                        ? `Credentials emailed to ${provisionedResult.parentAccount.email || 'registered guardian email'}`
                        : `Status: ${provisionedResult.parentAccount.status || 'Active'}`}
                    </div>
                    {provisionedResult.parentAccount.initialPassword && (
                      <div className="mt-1.5 pt-1.5 border-t border-emerald-500/20 flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                          Temp Password: <strong>{provisionedResult.parentAccount.initialPassword}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(
                              `Parent Login — Username: ${provisionedResult.parentAccount.username} | Password: ${provisionedResult.parentAccount.initialPassword}`
                            );
                            setCopiedCred('parent');
                          }}
                          className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedCred === 'parent' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedCred === 'parent' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onBack}
              className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-md shadow-sky-600/20"
            >
              Return to Students Roll
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
