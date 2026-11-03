import React, { useState, useRef, useMemo } from 'react';
import {
  Award,
  Printer,
  Sparkles,
  QrCode,
  Layers,
  Palette,
  CreditCard,
  Phone,
  Droplet,
  MapPin,
  Building,
  CheckCircle2,
  Upload,
  Camera,
  Trash2,
  Search,
  Filter,
  X,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  User,
  Users,
  GraduationCap,
  Briefcase,
  Check,
  CheckCheck,
  Scissors,
  SlidersHorizontal,
  RefreshCw,
  Home,
  Bus,
  Eye,
  FileText,
  Download,
  FileSpreadsheet
} from 'lucide-react';
import { SchoolStoreData, Student, TeacherStaff } from '../types';
import { renderBarcodeSvg, renderQrSvg } from '../utils/qrBarcode';
import { exportElementToPdf } from '../utils/pdfExport';
import { exportStudentsToCsv, exportToCsv } from '../utils/csvExport';
import { IdCardTemplateSelectorModal } from '../components/IdCardTemplateSelectorModal';

interface IdCardGeneratorViewProps {
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export type IdCardType = 'Student' | 'Teacher' | 'Staff';
export type TemplateId =
  | 'Modern'
  | 'Classic'
  | 'Corporate'
  | 'School Color'
  | 'Minimal'
  | 'Premium'
  | 'Portrait'
  | 'Landscape'
  | 'Royal'
  | 'Gradient'
  | 'Eco'
  | 'Monochrome';

export const IdCardGeneratorView: React.FC<IdCardGeneratorViewProps> = ({ store, onUpdateStore }) => {
  const [cardType, setCardType] = useState<IdCardType>('Student');
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>('Modern');
  const [activeSide, setActiveSide] = useState<'Front' | 'Back'>('Front');
  const [isBulkA4Mode, setIsBulkA4Mode] = useState(false);
  const [bulkPage, setBulkPage] = useState(1);
  const [photoFeedback, setPhotoFeedback] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isTemplateSelectorOpen, setIsTemplateSelectorOpen] = useState(false);

  // Bulk Selection Checkbox System State
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(() => {
    // Pre-select the first 8 students by default so an A4 sheet is immediately ready for printing
    const initialSet = new Set<string>();
    store.students.slice(0, 8).forEach(s => initialSet.add(s.id));
    return initialSet;
  });
  const [selectedStaffIds, setSelectedStaffIds] = useState<Set<string>>(() => {
    const initialSet = new Set<string>();
    store.staff.slice(0, 8).forEach(st => initialSet.add(st.id));
    return initialSet;
  });

  // A4 Sheet Layout & Print Options
  const [a4LayoutCardsPerSheet, setA4LayoutCardsPerSheet] = useState<4 | 6 | 8 | 10>(8);
  const [a4Side, setA4Side] = useState<'Front' | 'Back'>('Front');
  const [showCutMarks, setShowCutMarks] = useState<boolean>(true);
  const [selectionViewMode, setSelectionViewMode] = useState<'ribbon' | 'table'>('ribbon');
  const [filterOnlySelected, setFilterOnlySelected] = useState<boolean>(false);

  const cardPreviewRef = useRef<HTMLDivElement>(null);

  // Student Registry Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dayScholarHostelFilter, setDayScholarHostelFilter] = useState('All');

  // Staff Filters
  const [staffSearchTerm, setStaffSearchTerm] = useState('');
  const [staffDepartmentFilter, setStaffDepartmentFilter] = useState('All');
  const [staffRoleFilter, setStaffRoleFilter] = useState('All');

  // Selection
  const [selectedStudentId, setSelectedStudentId] = useState<string>(store.students[0]?.id || '');
  const [selectedStaffId, setSelectedStaffId] = useState<string>(store.staff[0]?.id || '');

  // Local photo override state for instant feedback & fallback
  const [localStudentPhotos, setLocalStudentPhotos] = useState<Record<string, string>>({});
  const [localStaffPhotos, setLocalStaffPhotos] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Available sections based on selected class
  const currentClassObj = store.classes.find(c => c.name === classFilter);
  const availableSections = useMemo(() => {
    if (currentClassObj) return currentClassObj.sections;
    return Array.from(new Set(store.students.map(s => s.section))).filter(Boolean).sort();
  }, [currentClassObj, store.students]);

  // Filtered Students (matching Student Registry logic + optional only selected filter)
  const filteredStudents = useMemo(() => {
    return store.students.filter(s => {
      if (filterOnlySelected && !selectedStudentIds.has(s.id)) return false;

      const q = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !q ||
        s.firstName.toLowerCase().includes(q) ||
        s.lastName.toLowerCase().includes(q) ||
        (s.admissionNo && s.admissionNo.toLowerCase().includes(q)) ||
        (s.studentId && s.studentId.toLowerCase().includes(q)) ||
        (s.rollNo && s.rollNo.toLowerCase().includes(q));

      const matchesClass = classFilter === 'All' || s.classGrade === classFilter;
      const matchesSection = sectionFilter === 'All' || s.section === sectionFilter;
      const matchesStatus = statusFilter === 'All' || s.status === statusFilter;

      const isHostel = s.commuteType === 'Hosteler';
      const matchesResidency =
        dayScholarHostelFilter === 'All' ||
        (dayScholarHostelFilter === 'Hosteler' && isHostel) ||
        (dayScholarHostelFilter === 'Day Scholar' && !isHostel);

      return matchesSearch && matchesClass && matchesSection && matchesStatus && matchesResidency;
    });
  }, [store.students, searchTerm, classFilter, sectionFilter, statusFilter, dayScholarHostelFilter, filterOnlySelected, selectedStudentIds]);

  // Filtered Staff
  const filteredStaff = useMemo(() => {
    return store.staff.filter(st => {
      const q = staffSearchTerm.toLowerCase().trim();
      const matchesSearch =
        !q ||
        st.name.toLowerCase().includes(q) ||
        st.empId.toLowerCase().includes(q) ||
        st.designation.toLowerCase().includes(q) ||
        st.phone.toLowerCase().includes(q);

      const matchesDept = staffDepartmentFilter === 'All' || st.department === staffDepartmentFilter;
      const matchesRole =
        staffRoleFilter === 'All' ||
        (staffRoleFilter === 'Teacher' && (st.role === 'Teacher' || st.role === 'Class Teacher')) ||
        (staffRoleFilter === 'Admin/Staff' && st.role !== 'Teacher' && st.role !== 'Class Teacher');

      return matchesSearch && matchesDept && matchesRole;
    });
  }, [store.staff, staffSearchTerm, staffDepartmentFilter, staffRoleFilter]);

  // Current active student and staff objects
  const activeStudent = useMemo(() => {
    const found = filteredStudents.find(s => s.id === selectedStudentId);
    if (found) return found;
    return filteredStudents[0] || store.students[0];
  }, [filteredStudents, selectedStudentId, store.students]);

  const activeStaff = useMemo(() => {
    const found = filteredStaff.find(st => st.id === selectedStaffId);
    if (found) return found;
    return filteredStaff[0] || store.staff[0];
  }, [filteredStaff, selectedStaffId, store.staff]);

  // Active individual data
  const isStudent = cardType === 'Student';
  const targetName = isStudent
    ? `${activeStudent?.firstName || ''} ${activeStudent?.lastName || ''}`.trim()
    : activeStaff?.name || '';

  const targetId = isStudent ? activeStudent?.admissionNo || activeStudent?.studentId || '' : activeStaff?.empId || '';
  const targetSub = isStudent
    ? `Class ${activeStudent?.classGrade || '—'} • Sec ${activeStudent?.section || '—'}`
    : `${activeStaff?.designation || '—'} • ${activeStaff?.department || '—'}`;

  const currentPhotoUrl = isStudent
    ? localStudentPhotos[activeStudent?.id] || activeStudent?.photoUrl
    : localStaffPhotos[activeStaff?.id] || activeStaff?.photoUrl;

  const qrData = `TEQVERSE-ID|${store.profile.name}|${cardType}|${targetId}|${targetName}|${store.profile.academicYear}`;
  const qrSvg = renderQrSvg(qrData, 72);
  const barcodeSvg = renderBarcodeSvg(targetId, 130, 30);

  // Photo upload handler
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please upload a valid image file (JPG, PNG, WEBP).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert('Image size exceeds 5MB limit. Please upload a smaller image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;

      if (isStudent && activeStudent) {
        setLocalStudentPhotos(prev => ({ ...prev, [activeStudent.id]: dataUrl }));
        if (onUpdateStore) {
          onUpdateStore(prev => ({
            ...prev,
            students: prev.students.map(s => (s.id === activeStudent.id ? { ...s, photoUrl: dataUrl } : s))
          }));
        }
        setPhotoFeedback(`Updated photo for ${activeStudent.firstName} ${activeStudent.lastName}`);
      } else if (!isStudent && activeStaff) {
        setLocalStaffPhotos(prev => ({ ...prev, [activeStaff.id]: dataUrl }));
        if (onUpdateStore) {
          onUpdateStore(prev => ({
            ...prev,
            staff: prev.staff.map(st => (st.id === activeStaff.id ? { ...st, photoUrl: dataUrl } : st))
          }));
        }
        setPhotoFeedback(`Updated photo for ${activeStaff.name}`);
      }

      setTimeout(() => setPhotoFeedback(null), 3500);
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    if (isStudent && activeStudent) {
      setLocalStudentPhotos(prev => {
        const next = { ...prev };
        delete next[activeStudent.id];
        return next;
      });
      if (onUpdateStore) {
        onUpdateStore(prev => ({
          ...prev,
          students: prev.students.map(s => (s.id === activeStudent.id ? { ...s, photoUrl: undefined } : s))
        }));
      }
      setPhotoFeedback('Photo removed.');
    } else if (!isStudent && activeStaff) {
      setLocalStaffPhotos(prev => {
        const next = { ...prev };
        delete next[activeStaff.id];
        return next;
      });
      if (onUpdateStore) {
        onUpdateStore(prev => ({
          ...prev,
          staff: prev.staff.map(st => (st.id === activeStaff.id ? { ...st, photoUrl: undefined } : st))
        }));
      }
      setPhotoFeedback('Photo removed.');
    }
    setTimeout(() => setPhotoFeedback(null), 3000);
  };

  // Reset Filters
  const handleResetFilters = () => {
    setSearchTerm('');
    setClassFilter('All');
    setSectionFilter('All');
    setStatusFilter('All');
    setDayScholarHostelFilter('All');
    setStaffSearchTerm('');
    setStaffDepartmentFilter('All');
    setStaffRoleFilter('All');
  };

  const hasActiveFilters =
    searchTerm !== '' ||
    classFilter !== 'All' ||
    sectionFilter !== 'All' ||
    statusFilter !== 'All' ||
    dayScholarHostelFilter !== 'All' ||
    staffSearchTerm !== '' ||
    staffDepartmentFilter !== 'All' ||
    staffRoleFilter !== 'All';

  // Navigation handlers for cycling through students/staff
  const handleSelectPrevious = () => {
    if (isStudent) {
      const idx = filteredStudents.findIndex(s => s.id === activeStudent?.id);
      if (idx > 0) {
        setSelectedStudentId(filteredStudents[idx - 1].id);
      } else if (filteredStudents.length > 0) {
        setSelectedStudentId(filteredStudents[filteredStudents.length - 1].id);
      }
    } else {
      const idx = filteredStaff.findIndex(st => st.id === activeStaff?.id);
      if (idx > 0) {
        setSelectedStaffId(filteredStaff[idx - 1].id);
      } else if (filteredStaff.length > 0) {
        setSelectedStaffId(filteredStaff[filteredStaff.length - 1].id);
      }
    }
  };

  const handleSelectNext = () => {
    if (isStudent) {
      const idx = filteredStudents.findIndex(s => s.id === activeStudent?.id);
      if (idx >= 0 && idx < filteredStudents.length - 1) {
        setSelectedStudentId(filteredStudents[idx + 1].id);
      } else if (filteredStudents.length > 0) {
        setSelectedStudentId(filteredStudents[0].id);
      }
    } else {
      const idx = filteredStaff.findIndex(st => st.id === activeStaff?.id);
      if (idx >= 0 && idx < filteredStaff.length - 1) {
        setSelectedStaffId(filteredStaff[idx + 1].id);
      } else if (filteredStaff.length > 0) {
        setSelectedStaffId(filteredStaff[0].id);
      }
    }
  };

  // Unique departments for staff filter
  const staffDepartments = useMemo(() => {
    return Array.from(new Set(store.staff.map(st => st.department))).filter(Boolean);
  }, [store.staff]);

  // Active selection set and item lists
  const activeSelectedIds = isStudent ? selectedStudentIds : selectedStaffIds;
  const currentFilteredList = isStudent ? filteredStudents : filteredStaff;

  const selectedTargetItems = useMemo(() => {
    if (isStudent) {
      return store.students.filter(s => selectedStudentIds.has(s.id));
    } else {
      return store.staff.filter(st => selectedStaffIds.has(st.id));
    }
  }, [isStudent, store.students, store.staff, selectedStudentIds, selectedStaffIds]);

  // If user has specific items selected in the checkbox system, the bulk sheet prints the SELECTED items.
  // If nothing is selected yet, it falls back to the current filtered list.
  const effectiveBulkItems = selectedTargetItems.length > 0
    ? selectedTargetItems
    : (isStudent ? filteredStudents : filteredStaff);

  // Bulk selection action handlers
  const toggleSelectStudent = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedStudentIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectStaff = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedStaffIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    if (isStudent) {
      setSelectedStudentIds(prev => {
        const next = new Set(prev);
        filteredStudents.forEach(s => next.add(s.id));
        return next;
      });
    } else {
      setSelectedStaffIds(prev => {
        const next = new Set(prev);
        filteredStaff.forEach(st => next.add(st.id));
        return next;
      });
    }
  };

  const handleDeselectAll = () => {
    if (isStudent) {
      setSelectedStudentIds(new Set());
    } else {
      setSelectedStaffIds(new Set());
    }
  };

  const handleInvertSelection = () => {
    if (isStudent) {
      setSelectedStudentIds(prev => {
        const next = new Set<string>();
        filteredStudents.forEach(s => {
          if (!prev.has(s.id)) next.add(s.id);
        });
        return next;
      });
    } else {
      setSelectedStaffIds(prev => {
        const next = new Set<string>();
        filteredStaff.forEach(st => {
          if (!prev.has(st.id)) next.add(st.id);
        });
        return next;
      });
    }
  };

  const handleSelectPresetCount = (count: 4 | 6 | 8 | 10) => {
    setA4LayoutCardsPerSheet(count);
    if (isStudent) {
      const next = new Set<string>();
      filteredStudents.slice(0, count).forEach(s => next.add(s.id));
      setSelectedStudentIds(next);
    } else {
      const next = new Set<string>();
      filteredStaff.slice(0, count).forEach(st => next.add(st.id));
      setSelectedStaffIds(next);
    }
    setBulkPage(1);
  };

  const handleFillA4Sheet = () => {
    const needed = a4LayoutCardsPerSheet - (activeSelectedIds.size % a4LayoutCardsPerSheet || a4LayoutCardsPerSheet);
    if (needed === 0) return;
    const candidates = isStudent ? filteredStudents : filteredStaff;
    const unselected = candidates.filter(c => !activeSelectedIds.has(c.id));
    if (unselected.length === 0) return;
    const toAdd = unselected.slice(0, needed);
    if (isStudent) {
      setSelectedStudentIds(prev => {
        const next = new Set(prev);
        toAdd.forEach(item => next.add(item.id));
        return next;
      });
    } else {
      setSelectedStaffIds(prev => {
        const next = new Set(prev);
        toAdd.forEach(item => next.add(item.id));
        return next;
      });
    }
  };

  const allFilteredSelected = currentFilteredList.length > 0 && currentFilteredList.every(item => activeSelectedIds.has(item.id));
  const someFilteredSelected = currentFilteredList.some(item => activeSelectedIds.has(item.id)) && !allFilteredSelected;

  // Bulk mode pagination
  const cardsPerPage = a4LayoutCardsPerSheet;
  const totalBulkCards = effectiveBulkItems.length;
  const totalBulkPages = Math.ceil(totalBulkCards / cardsPerPage) || 1;
  const bulkStartIndex = (bulkPage - 1) * cardsPerPage;
  const bulkItems = effectiveBulkItems.slice(bulkStartIndex, bulkStartIndex + cardsPerPage);

  // Template List metadata
  const templateList: { id: TemplateId; name: string; tag: string; color: string }[] = [
    { id: 'Modern', name: 'Modern Electric', tag: 'Cyan Gradient & Tech RFID', color: 'from-sky-500 to-indigo-600' },
    { id: 'Classic', name: 'Classic Academic', tag: 'Navy & Crimson Scholastic Crest', color: 'from-blue-900 to-amber-600' },
    { id: 'Corporate', name: 'Corporate Executive', tag: 'Dark Slate & Top Lanyard Clip', color: 'from-slate-800 to-blue-900' },
    { id: 'School Color', name: 'School Color Harmony', tag: 'Emerald Green & School Shield', color: 'from-emerald-600 to-teal-800' },
    { id: 'Minimal', name: 'Minimal Clean', tag: 'Swiss Monochrome & High Precision', color: 'from-slate-700 to-slate-900' },
    { id: 'Premium', name: 'Premium Gold Seal', tag: 'Gold Guilloche & Luxury Trim', color: 'from-amber-600 to-yellow-500' },
    { id: 'Portrait', name: 'Vertical Portrait', tag: 'Large Avatar & Vertical Lanyard Slot', color: 'from-indigo-600 to-purple-800' },
    { id: 'Landscape', name: 'Horizontal Landscape', tag: 'Standard CR-80 Two-Column Card', color: 'from-blue-700 to-sky-600' },
    { id: 'Royal', name: 'Royal Crest Academy', tag: 'Heritage navy, burgundy and gold', color: 'from-rose-900 to-amber-700' },
    { id: 'Gradient', name: 'Aurora Gradient', tag: 'Vibrant cyan, violet and magenta', color: 'from-cyan-500 to-fuchsia-700' },
    { id: 'Eco', name: 'Eco Campus', tag: 'Forest green and warm ivory', color: 'from-emerald-800 to-lime-600' },
    { id: 'Monochrome', name: 'Monochrome Elite', tag: 'Graphite, black and white', color: 'from-zinc-950 to-zinc-500' }
  ];

  // Helper to render card details based on template
  const renderCardFront = (
    template: TemplateId,
    studentData?: Student,
    staffData?: TeacherStaff
  ) => {
    const layoutTemplate: TemplateId = template === 'Royal' ? 'Classic' : template === 'Gradient' ? 'Landscape' : template === 'Eco' ? 'School Color' : template === 'Monochrome' ? 'Minimal' : template;
    const s = studentData || activeStudent;
    const st = staffData || activeStaff;
    const isStu = cardType === 'Student';
    const name = isStu ? `${s?.firstName || ''} ${s?.lastName || ''}`.trim() : st?.name || '';
    const idNum = isStu ? s?.admissionNo : st?.empId;
    const subTitle = isStu ? `Class ${s?.classGrade} - ${s?.section}` : `${st?.designation} • ${st?.department}`;
    const photo = isStu
      ? (s && localStudentPhotos[s.id]) || s?.photoUrl
      : (st && localStaffPhotos[st.id]) || st?.photoUrl;
    const initial = name?.[0] || 'T';
    const bCode = idNum ? renderBarcodeSvg(idNum, 120, 26) : '';

    const isHostel = isStu && s?.commuteType === 'Hosteler';

    // 1. LANDSCAPE TEMPLATE (Horizontal Layout: 480px x 300px)
    if (layoutTemplate === 'Landscape') {
      return (
        <div className="w-[490px] h-[305px] rounded-2xl overflow-hidden bg-white text-slate-900 shadow-2xl border-4 border-slate-200 relative flex flex-col justify-between print:border-none print:shadow-none font-sans">
          {/* Top Bar */}
          <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-sky-600 text-white px-4 py-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-white text-blue-900 font-black text-xs flex items-center justify-center font-serif">
                {store.profile?.name?.[0] || 'T'}
              </div>
              <div>
                <div className="text-xs font-black uppercase tracking-wide truncate max-w-[280px]">
                  {store.profile?.name || 'Institution'}
                </div>
                <div className="text-[9px] text-sky-200 truncate">
                  Affiliated to {store.profile?.board || '—'} • Reg #{store.profile?.affiliationNo || '—'}
                </div>
              </div>
            </div>
            <div className="px-2 py-0.5 bg-amber-400 text-slate-950 font-black text-[9px] rounded-full uppercase tracking-wider">
              {cardType} • {store.profile.academicYear}
            </div>
          </div>

          {/* Body Two Columns */}
          <div className="flex-1 p-3.5 grid grid-cols-12 gap-3 items-center">
            {/* Left Photo & Barcode */}
            <div className="col-span-4 flex flex-col items-center justify-center">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="w-24 h-28 rounded-xl bg-slate-100 border-2 border-slate-300 shadow-md overflow-hidden flex items-center justify-center relative group cursor-pointer"
                title="Click to change photo"
              >
                {photo ? (
                  <img src={photo} alt={name} className="w-full h-full object-cover" />
                ) : (
                  <div className="font-black text-3xl text-slate-400">{initial}</div>
                )}
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[9px] font-bold gap-1">
                  <Camera className="w-4 h-4" />
                  <span>Upload</span>
                </div>
              </div>
              <div className="text-[10px] font-mono font-bold text-slate-700 mt-1.5">{idNum || 'ID not assigned'}</div>
            </div>

            {/* Right Details */}
            <div className="col-span-8 flex flex-col justify-between h-full py-1">
              <div>
                <div className="flex items-center justify-between gap-1">
                  <h3 className="text-base font-black text-slate-900 tracking-tight truncate max-w-[200px]">
                    {name}
                  </h3>
                  {isStu && (
                    <span
                      className={`text-[9px] font-extrabold px-2 py-0.5 rounded-md ${
                        isHostel
                          ? 'bg-purple-100 text-purple-700 border border-purple-200'
                          : 'bg-teal-100 text-teal-700 border border-teal-200'
                      }`}
                    >
                      {isHostel ? 'Hosteler' : 'Day Scholar'}
                    </span>
                  )}
                </div>
                <div className="text-xs font-bold text-blue-700">{subTitle}</div>
              </div>

              {/* Detail Matrix */}
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 bg-slate-50 border border-slate-200 p-2 rounded-lg text-[10px] mt-1">
                {isStu ? (
                  <>
                    <div>
                      <span className="text-slate-400 block text-[8px] font-bold uppercase">Roll No</span>
                      <span className="font-bold text-slate-800">{s?.rollNo || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[8px] font-bold uppercase">Blood Group</span>
                      <span className="font-bold text-rose-600 flex items-center gap-0.5">
                        <Droplet className="w-2.5 h-2.5" />
                        {s?.bloodGroup || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[8px] font-bold uppercase">Emergency</span>
                      <span className="font-semibold text-slate-800 truncate block">{s?.emergencyContact || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[8px] font-bold uppercase">Transport / Hostel</span>
                      <span className="font-semibold text-slate-800 truncate block">
                        {isHostel ? `Block ${s?.hostelBlock || 'A'}` : s?.transportOpted ? 'Bus Route' : 'Own Commute'}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <span className="text-slate-400 block text-[8px] font-bold uppercase">Department</span>
                      <span className="font-bold text-slate-800">{st?.department}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[8px] font-bold uppercase">Role</span>
                      <span className="font-bold text-indigo-700">{st?.role}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[8px] font-bold uppercase">Phone</span>
                      <span className="font-semibold text-slate-800">{st?.phone}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[8px] font-bold uppercase">Joining Date</span>
                      <span className="font-semibold text-slate-800">{st?.joiningDate}</span>
                    </div>
                  </>
                )}
              </div>

              {/* Barcode strip */}
              <div className="flex items-center justify-between mt-1 pt-1 border-t border-slate-200">
                <div className="w-28 h-6" dangerouslySetInnerHTML={{ __html: bCode }} />
                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">RFID Enabled</div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // 2. CLASSIC ACADEMIC TEMPLATE (Navy & Crimson with Crest & Gold Frame)
    if (layoutTemplate === 'Classic') {
      return (
        <div className="w-[340px] h-[520px] rounded-2xl overflow-hidden bg-[#faf8f5] text-slate-900 shadow-2xl border-4 border-amber-600/60 relative flex flex-col justify-between print:border-none print:shadow-none font-serif">
          {/* Classic Crest Header */}
          <div className="bg-gradient-to-b from-blue-950 via-blue-900 to-indigo-950 text-amber-300 p-4 text-center relative border-b-2 border-amber-400">
            <div className="w-8 h-8 mx-auto mb-1 rounded-full border-2 border-amber-300 flex items-center justify-center bg-blue-950 shadow-inner">
              <Award className="w-4 h-4 text-amber-300" />
            </div>
            <div className="text-xs font-black tracking-wider uppercase font-serif text-white">
              {store.profile.name}
            </div>
            <div className="text-[9px] text-amber-200/80 mt-0.5 font-sans">
              Est. {store.profile.establishedYear || '—'} • {store.profile.affiliationNo}
            </div>
            <div className="inline-block px-3 py-0.5 bg-amber-500 text-slate-950 font-sans font-black text-[9px] uppercase tracking-wider mt-1.5 rounded">
              Official {cardType} Pass • {store.profile.academicYear}
            </div>
          </div>

          {/* Photo & Identity with Gold Border */}
          <div className="flex flex-col items-center px-4 -mt-2">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="w-28 h-32 rounded-lg bg-amber-50 border-4 border-amber-400 shadow-md overflow-hidden flex items-center justify-center mb-2 relative group cursor-pointer"
              title="Click to change photo"
            >
              {photo ? (
                <img src={photo} alt={name} className="w-full h-full object-cover" />
              ) : (
                <div className="font-black text-3xl text-amber-800/40">{initial}</div>
              )}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[9px] font-bold gap-1 font-sans">
                <Camera className="w-4 h-4" />
                <span>Upload</span>
              </div>
            </div>

            <h3 className="text-base font-black text-slate-900 text-center tracking-tight leading-tight font-serif">
              {name}
            </h3>
            <div className="text-xs font-bold text-blue-900 mt-0.5 font-sans">{subTitle}</div>
            <div className="font-mono text-xs font-bold text-amber-800 mt-0.5 font-sans">ID: {idNum}</div>
            {isStu && (
              <span
                className={`text-[9px] font-bold px-2 py-0.5 rounded-full font-sans mt-1 ${
                  isHostel ? 'bg-purple-100 text-purple-800' : 'bg-teal-100 text-teal-800'
                }`}
              >
                {isHostel ? 'Hosteler' : 'Day Scholar'}
              </span>
            )}
          </div>

          {/* Academic Table Particulars */}
          <div className="px-6 py-2 grid grid-cols-2 gap-y-1.5 text-[11px] text-slate-800 border-t-2 border-b-2 border-amber-200/80 bg-amber-50/50 font-sans">
            {isStu ? (
              <>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Roll Number</span>
                  <span className="font-bold">{s?.rollNo || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Blood Group</span>
                  <span className="font-bold text-rose-700 flex items-center gap-0.5">
                    <Droplet className="w-2.5 h-2.5" />
                    {s?.bloodGroup || 'O+'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Emergency Phone</span>
                  <span className="font-semibold truncate block">{s?.emergencyContact || store.profile.phone}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Residency Status</span>
                  <span className="font-semibold truncate block">{isHostel ? 'Hosteler' : 'Day Scholar'}</span>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Department</span>
                  <span className="font-bold">{st?.department}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Designation</span>
                  <span className="font-bold text-blue-900">{st?.designation}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Contact</span>
                  <span className="font-semibold">{st?.phone}</span>
                </div>
              </>
            )}
          </div>

          {/* Bottom Bar with Barcode */}
          <div className="p-3 bg-[#faf8f5] flex flex-col items-center border-t border-amber-200/60 font-sans">
            <div className="w-36 h-8 mb-1" dangerouslySetInnerHTML={{ __html: bCode }} />
            <span className="font-mono text-[9px] text-slate-600 font-bold">{idNum}</span>
          </div>
        </div>
      );
    }

    // 3. CORPORATE EXECUTIVE TEMPLATE (Dark Slate & Lanyard Slot Simulation)
    if (layoutTemplate === 'Corporate') {
      return (
        <div className="w-[340px] h-[520px] rounded-2xl overflow-hidden bg-slate-900 text-white shadow-2xl border-4 border-slate-700 relative flex flex-col justify-between print:border-none print:shadow-none font-sans">
          {/* Lanyard Cutout Slot */}
          <div className="pt-2 flex justify-center">
            <div className="w-16 h-2 rounded-full bg-slate-800 border border-slate-600 shadow-inner" />
          </div>

          {/* Header */}
          <div className="px-5 py-2 text-center">
            <div className="text-xs font-black tracking-widest uppercase text-sky-400">
              {store.profile.name}
            </div>
            <div className="text-[9px] text-slate-400">Security Credentials & RFID Pass</div>
          </div>

          {/* Photo & Identity */}
          <div className="flex flex-col items-center px-4">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="w-28 h-32 rounded-xl bg-slate-800 border-2 border-sky-400 shadow-xl overflow-hidden flex items-center justify-center mb-3 relative group cursor-pointer"
              title="Click to change photo"
            >
              {photo ? (
                <img src={photo} alt={name} className="w-full h-full object-cover" />
              ) : (
                <div className="font-black text-3xl text-slate-500">{initial}</div>
              )}
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[9px] font-bold gap-1">
                <Camera className="w-4 h-4" />
                <span>Upload</span>
              </div>
            </div>

            <div className="px-2.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 text-[9px] font-black uppercase tracking-wider mb-1">
              {cardType} • {store.profile.academicYear}
            </div>

            <h3 className="text-base font-black text-white text-center tracking-tight leading-tight">
              {name}
            </h3>
            <div className="text-xs font-bold text-sky-400 mt-0.5">{subTitle}</div>
            <div className="font-mono text-xs text-slate-400 mt-0.5 font-bold">ID: {idNum}</div>
          </div>

          {/* Matrix Details */}
          <div className="px-6 py-2.5 grid grid-cols-2 gap-y-2 text-[11px] text-slate-300 border-t border-b border-slate-800 bg-slate-950/60">
            {isStu ? (
              <>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Roll Number</span>
                  <span className="font-bold text-white">{s?.rollNo || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Blood Group</span>
                  <span className="font-bold text-rose-400">{s?.bloodGroup || 'O+'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Emergency</span>
                  <span className="font-medium text-slate-300 truncate block">{s?.emergencyContact || store.profile.phone}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Day Scholar / Hostel</span>
                  <span className="font-bold text-sky-300 truncate block">{isHostel ? 'Hosteler' : 'Day Scholar'}</span>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Department</span>
                  <span className="font-bold text-white">{st?.department}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Joined</span>
                  <span className="font-bold text-white">{st?.joiningDate}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Direct Line</span>
                  <span className="font-medium text-slate-300">{st?.phone}</span>
                </div>
              </>
            )}
          </div>

          {/* Footer Barcode */}
          <div className="p-3 bg-slate-950 flex flex-col items-center">
            <div className="w-36 h-8 mb-1 invert brightness-200" dangerouslySetInnerHTML={{ __html: bCode }} />
            <span className="font-mono text-[9px] text-slate-500">{idNum}</span>
          </div>
        </div>
      );
    }

    // 4. SCHOOL COLOR HARMONY TEMPLATE (Emerald & Gold School Pride Theme)
    if (layoutTemplate === 'School Color') {
      return (
        <div className="w-[340px] h-[520px] rounded-2xl overflow-hidden bg-white text-slate-900 shadow-2xl border-4 border-emerald-500 relative flex flex-col justify-between print:border-none print:shadow-none font-sans">
          {/* Emerald Top Banner */}
          <div className="bg-gradient-to-r from-emerald-700 via-teal-800 to-emerald-900 text-white p-4 text-center relative">
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-400/40 text-emerald-200 text-[8px] uppercase tracking-widest font-bold mb-1">
              <ShieldCheck className="w-3 h-3 text-amber-400" />
              Official School Credential
            </div>
            <div className="text-xs font-black tracking-wider uppercase font-['Outfit']">
              {store.profile.name}
            </div>
            <div className="text-[9px] text-emerald-200 mt-0.5">
              Inspiring Excellence • {store.profile.city}
            </div>
          </div>

          {/* Photo & Identity */}
          <div className="flex flex-col items-center px-4 -mt-2">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="w-28 h-32 rounded-xl bg-emerald-50 border-3 border-emerald-500 shadow-lg overflow-hidden flex items-center justify-center mb-3 relative group cursor-pointer"
              title="Click to change photo"
            >
              {photo ? (
                <img src={photo} alt={name} className="w-full h-full object-cover" />
              ) : (
                <div className="font-black text-3xl text-emerald-600">{initial}</div>
              )}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[9px] font-bold gap-1">
                <Camera className="w-4 h-4" />
                <span>Upload</span>
              </div>
            </div>

            <div className="inline-block px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded font-black text-[9px] uppercase tracking-wider mb-1">
              {cardType} • {store.profile.academicYear}
            </div>

            <h3 className="text-base font-black text-slate-900 text-center tracking-tight leading-tight">
              {name}
            </h3>
            <div className="text-xs font-bold text-emerald-700 mt-0.5">{subTitle}</div>
            <div className="font-mono text-xs font-bold text-slate-600 mt-1">ID: {idNum}</div>
          </div>

          {/* Particulars */}
          <div className="px-6 py-2 grid grid-cols-2 gap-y-1.5 text-[11px] text-slate-700 border-t border-b border-emerald-100 bg-emerald-50/40">
            {isStu ? (
              <>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Roll Number</span>
                  <span className="font-bold text-slate-900">{s?.rollNo || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Blood Group</span>
                  <span className="font-bold text-rose-600 flex items-center gap-0.5">
                    <Droplet className="w-2.5 h-2.5" />
                    {s?.bloodGroup || 'O+'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Emergency</span>
                  <span className="font-semibold text-slate-800 truncate block">{s?.emergencyContact || store.profile.phone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Day Scholar / Hostel</span>
                  <span className="font-bold text-emerald-700 truncate block">{isHostel ? 'Hosteler' : 'Day Scholar'}</span>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Department</span>
                  <span className="font-bold text-slate-900">{st?.department}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Designation</span>
                  <span className="font-bold text-emerald-800">{st?.designation}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Phone</span>
                  <span className="font-semibold text-slate-800">{st?.phone}</span>
                </div>
              </>
            )}
          </div>

          {/* Barcode Footer */}
          <div className="p-3 bg-white flex flex-col items-center">
            <div className="w-36 h-8 mb-1" dangerouslySetInnerHTML={{ __html: bCode }} />
            <span className="font-mono text-[9px] text-slate-500 font-bold">{idNum}</span>
          </div>
        </div>
      );
    }

    // 5. MINIMAL CLEAN TEMPLATE (Swiss Monospaced High-Precision)
    if (layoutTemplate === 'Minimal') {
      return (
        <div className="w-[340px] h-[520px] rounded-2xl overflow-hidden bg-white text-slate-900 shadow-2xl border-2 border-slate-300 relative flex flex-col justify-between p-6 print:border-none print:shadow-none font-mono">
          {/* Header */}
          <div className="border-b-2 border-slate-900 pb-3 flex items-start justify-between">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-900 font-sans">
                {store.profile.name}
              </div>
              <div className="text-[9px] text-slate-500">CREDENTIAL PASS // {store.profile.academicYear}</div>
            </div>
            <div className="px-2 py-0.5 bg-slate-900 text-white text-[9px] font-bold uppercase rounded">
              {cardType}
            </div>
          </div>

          {/* Photo & Identity */}
          <div className="flex flex-col items-center my-3">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="w-28 h-32 bg-slate-100 border-2 border-slate-900 overflow-hidden flex items-center justify-center mb-3 relative group cursor-pointer"
              title="Click to change photo"
            >
              {photo ? (
                <img src={photo} alt={name} className="w-full h-full object-cover" />
              ) : (
                <div className="font-mono text-3xl text-slate-400 font-bold">{initial}</div>
              )}
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[9px] font-sans font-bold gap-1">
                <Camera className="w-4 h-4" />
                <span>Upload</span>
              </div>
            </div>

            <h3 className="text-base font-bold text-slate-900 text-center tracking-tight font-sans">
              {name}
            </h3>
            <div className="text-xs font-medium text-slate-600 mt-0.5">{subTitle}</div>
            <div className="text-xs font-bold text-slate-900 mt-1">ID: {idNum}</div>
          </div>

          {/* Particulars Grid */}
          <div className="py-2.5 border-t border-b border-slate-200 grid grid-cols-2 gap-2 text-[10px]">
            {isStu ? (
              <>
                <div>
                  <span className="text-slate-400 block text-[8px] uppercase">ROLL NO</span>
                  <span className="font-bold">{s?.rollNo || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[8px] uppercase">BLOOD GRP</span>
                  <span className="font-bold text-rose-600">{s?.bloodGroup || 'O+'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[8px] uppercase">EMERGENCY</span>
                  <span className="font-bold truncate block">{s?.emergencyContact || store.profile.phone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[8px] uppercase">RESIDENCY</span>
                  <span className="font-bold truncate block">{isHostel ? 'HOSTEL' : 'DAYSCHOLAR'}</span>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span className="text-slate-400 block text-[8px] uppercase">DEPT</span>
                  <span className="font-bold">{st?.department}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[8px] uppercase">ROLE</span>
                  <span className="font-bold">{st?.role}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-400 block text-[8px] uppercase">PHONE</span>
                  <span className="font-bold">{st?.phone}</span>
                </div>
              </>
            )}
          </div>

          {/* Barcode */}
          <div className="flex flex-col items-center pt-2">
            <div className="w-36 h-7 mb-1" dangerouslySetInnerHTML={{ __html: bCode }} />
            <span className="text-[8px] text-slate-400 font-bold uppercase tracking-widest">AUTHENTICATED RFID CHIP</span>
          </div>
        </div>
      );
    }

    // 6. PREMIUM GOLD SEAL TEMPLATE (Guilloche Border & Luxury Trim)
    if (layoutTemplate === 'Premium') {
      return (
        <div className="w-[340px] h-[520px] rounded-2xl overflow-hidden bg-gradient-to-b from-slate-950 via-slate-900 to-blue-950 text-white shadow-2xl border-4 border-amber-400 relative flex flex-col justify-between print:border-none print:shadow-none font-sans">
          {/* Top Gold Foil Bar */}
          <div className="bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-600 text-slate-950 p-3.5 text-center relative shadow-md">
            <div className="text-xs font-black tracking-widest uppercase">
              {store.profile.name}
            </div>
            <div className="text-[9px] font-bold tracking-wider opacity-90">
              ★ OFFICIAL PREMIUM CREDENTIAL ★
            </div>
          </div>

          {/* Photo & Identity with Gold Trim */}
          <div className="flex flex-col items-center px-4 -mt-1">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="w-28 h-32 rounded-xl bg-slate-900 border-3 border-amber-400 shadow-xl overflow-hidden flex items-center justify-center mb-2.5 relative group cursor-pointer"
              title="Click to change photo"
            >
              {photo ? (
                <img src={photo} alt={name} className="w-full h-full object-cover" />
              ) : (
                <div className="font-black text-3xl text-amber-400">{initial}</div>
              )}
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[9px] font-bold gap-1">
                <Camera className="w-4 h-4" />
                <span>Upload</span>
              </div>
            </div>

            <div className="inline-block px-3 py-0.5 bg-amber-400/20 text-amber-300 border border-amber-400/50 rounded-full font-black text-[9px] uppercase tracking-wider mb-1">
              {cardType} Pass • {store.profile.academicYear}
            </div>

            <h3 className="text-base font-black text-white text-center tracking-tight leading-tight">
              {name}
            </h3>
            <div className="text-xs font-bold text-amber-300 mt-0.5">{subTitle}</div>
            <div className="font-mono text-xs font-bold text-slate-300 mt-1">ID: {idNum}</div>
          </div>

          {/* Key Particulars */}
          <div className="px-6 py-2 grid grid-cols-2 gap-y-1.5 text-[11px] text-slate-200 border-t border-b border-amber-500/30 bg-slate-950/80">
            {isStu ? (
              <>
                <div>
                  <span className="text-amber-400/80 block text-[9px] uppercase font-bold">Roll Number</span>
                  <span className="font-bold text-white">{s?.rollNo || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-amber-400/80 block text-[9px] uppercase font-bold">Blood Group</span>
                  <span className="font-bold text-rose-400 flex items-center gap-0.5">
                    <Droplet className="w-2.5 h-2.5" />
                    {s?.bloodGroup || 'O+'}
                  </span>
                </div>
                <div>
                  <span className="text-amber-400/80 block text-[9px] uppercase font-bold">Emergency Phone</span>
                  <span className="font-semibold truncate block">{s?.emergencyContact || store.profile.phone}</span>
                </div>
                <div>
                  <span className="text-amber-400/80 block text-[9px] uppercase font-bold">Day Scholar / Hostel</span>
                  <span className="font-bold text-amber-300 truncate block">{isHostel ? 'Hosteler' : 'Day Scholar'}</span>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span className="text-amber-400/80 block text-[9px] uppercase font-bold">Department</span>
                  <span className="font-bold text-white">{st?.department}</span>
                </div>
                <div>
                  <span className="text-amber-400/80 block text-[9px] uppercase font-bold">Joined</span>
                  <span className="font-bold text-white">{st?.joiningDate}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-amber-400/80 block text-[9px] uppercase font-bold">Phone</span>
                  <span className="font-semibold text-slate-200">{st?.phone}</span>
                </div>
              </>
            )}
          </div>

          {/* Barcode Footer */}
          <div className="p-3 bg-slate-950 flex flex-col items-center border-t border-amber-500/30">
            <div className="w-36 h-8 mb-1 invert brightness-200" dangerouslySetInnerHTML={{ __html: bCode }} />
            <span className="font-mono text-[9px] text-amber-400 font-bold">{idNum}</span>
          </div>
        </div>
      );
    }

    // 7. VERTICAL PORTRAIT TEMPLATE (Lanyard Slot Punch & Large Avatar)
    if (layoutTemplate === 'Portrait') {
      return (
        <div className="w-[340px] h-[520px] rounded-2xl overflow-hidden bg-white text-slate-900 shadow-2xl border-4 border-indigo-200 relative flex flex-col justify-between print:border-none print:shadow-none font-sans">
          {/* Top Lanyard Clip Indicator */}
          <div className="pt-2 flex justify-center">
            <div className="w-14 h-2.5 rounded-full bg-slate-300 border border-slate-400 shadow-inner" />
          </div>

          {/* School Header */}
          <div className="px-4 py-2 text-center">
            <div className="text-xs font-black tracking-wider uppercase text-indigo-900">
              {store.profile.name}
            </div>
            <div className="text-[9px] text-slate-500 font-medium">
              Academic Session {store.profile.academicYear}
            </div>
          </div>

          {/* Large Photo & Identity */}
          <div className="flex flex-col items-center px-4">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="w-32 h-36 rounded-2xl bg-indigo-50 border-3 border-indigo-600 shadow-lg overflow-hidden flex items-center justify-center mb-2.5 relative group cursor-pointer"
              title="Click to change photo"
            >
              {photo ? (
                <img src={photo} alt={name} className="w-full h-full object-cover" />
              ) : (
                <div className="font-black text-4xl text-indigo-400">{initial}</div>
              )}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[9px] font-bold gap-1">
                <Camera className="w-4 h-4" />
                <span>Upload</span>
              </div>
            </div>

            <h3 className="text-lg font-black text-slate-900 text-center tracking-tight leading-tight">
              {name}
            </h3>
            <div className="text-xs font-bold text-indigo-700 mt-0.5">{subTitle}</div>
            <div className="font-mono text-xs font-bold text-slate-600 mt-0.5">ID: {idNum}</div>
          </div>

          {/* Detail Row */}
          <div className="px-5 py-2 grid grid-cols-2 gap-y-1 text-[11px] text-slate-700 bg-indigo-50/60 border-t border-b border-indigo-100">
            {isStu ? (
              <>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Roll No</span>
                  <span className="font-bold text-slate-900">{s?.rollNo || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Blood Group</span>
                  <span className="font-bold text-rose-600">{s?.bloodGroup || 'O+'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Emergency</span>
                  <span className="font-semibold text-slate-800 truncate block">{s?.emergencyContact || store.profile.phone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Day Scholar / Hostel</span>
                  <span className="font-bold text-indigo-800 truncate block">{isHostel ? 'Hosteler' : 'Day Scholar'}</span>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Department</span>
                  <span className="font-bold text-slate-900">{st?.department}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Designation</span>
                  <span className="font-bold text-indigo-700">{st?.designation}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Phone</span>
                  <span className="font-semibold">{st?.phone}</span>
                </div>
              </>
            )}
          </div>

          {/* Bottom Barcode */}
          <div className="p-3 bg-white flex flex-col items-center">
            <div className="w-36 h-7 mb-1" dangerouslySetInnerHTML={{ __html: bCode }} />
            <span className="font-mono text-[9px] text-slate-500 font-bold">{idNum}</span>
          </div>
        </div>
      );
    }

    // DEFAULT: MODERN ELECTRIC TEMPLATE (Electric Gradient & RFID)
    return (
      <div className="w-[340px] h-[520px] rounded-2xl overflow-hidden bg-white text-slate-900 shadow-2xl border-4 border-slate-200 relative flex flex-col justify-between print:border-none print:shadow-none font-sans">
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-600 via-blue-700 to-indigo-800 text-white p-4 text-center relative overflow-hidden">
          <div className="text-xs font-black tracking-wider uppercase font-['Outfit']">
            {store.profile?.name || 'School Name'}
          </div>
          <div className="text-[9px] opacity-80 mt-0.5">
            Affiliated to {store.profile?.board || 'CBSE'} • Reg #{store.profile?.affiliationNo?.split(' ')?.[0] || '1130492'}
          </div>
          <div className="inline-block px-2.5 py-0.5 bg-amber-400 text-slate-950 rounded-full font-black text-[9px] uppercase tracking-wider mt-1.5">
            {cardType} Pass • {store.profile.academicYear}
          </div>
        </div>

        {/* Photo & Identity */}
        <div className="flex flex-col items-center px-4 -mt-2">
          <div
            onClick={() => fileInputRef.current?.click()}
            className="w-28 h-32 rounded-xl bg-slate-100 border-3 border-white shadow-lg overflow-hidden flex items-center justify-center mb-3 relative group cursor-pointer"
            title="Click to change photo"
          >
            {photo ? (
              <img src={photo} alt={name} className="w-full h-full object-cover" />
            ) : (
              <div className="font-black text-3xl text-slate-400">{initial}</div>
            )}
            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[9px] font-bold gap-1">
              <Camera className="w-4 h-4" />
              <span>Upload</span>
            </div>
          </div>

          <h3 className="text-base font-black text-slate-900 text-center tracking-tight leading-tight">
            {name}
          </h3>
          <div className="text-xs font-bold text-sky-700 mt-0.5">{subTitle}</div>
          <div className="font-mono text-xs font-bold text-slate-600 mt-1">ID: {idNum}</div>
        </div>

        {/* Key Particulars */}
        <div className="px-6 py-2 grid grid-cols-2 gap-y-1.5 text-[11px] text-slate-700 border-t border-b border-slate-100 bg-slate-50/60">
          {isStu ? (
            <>
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Roll Number</span>
                <span className="font-bold">{s?.rollNo || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Blood Group</span>
                <span className="font-bold text-rose-600 flex items-center gap-0.5">
                  <Droplet className="w-2.5 h-2.5" />
                  {s?.bloodGroup || 'O+'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Emergency Phone</span>
                <span className="font-semibold truncate block">{s?.emergencyContact || store.profile.phone}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Day Scholar / Hostel</span>
                <span className="font-bold text-sky-800 truncate block">{isHostel ? 'Hosteler' : 'Day Scholar'}</span>
              </div>
            </>
          ) : (
            <>
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Department</span>
                <span className="font-bold">{st?.department}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Joined</span>
                <span className="font-bold">{st?.joiningDate}</span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Contact</span>
                <span className="font-semibold">{st?.phone}</span>
              </div>
            </>
          )}
        </div>

        {/* Bottom Bar with Barcode */}
        <div className="p-3 bg-white flex flex-col items-center">
          <div className="w-36 h-8 mb-1" dangerouslySetInnerHTML={{ __html: bCode }} />
          <span className="font-mono text-[9px] text-slate-500 font-bold">{idNum}</span>
        </div>
      </div>
    );
  };

  // Helper to render card BACK based on template
  const renderCardBack = (template: TemplateId) => {
    const layoutTemplate: TemplateId = template === 'Royal' ? 'Classic' : template === 'Gradient' ? 'Landscape' : template === 'Eco' ? 'School Color' : template === 'Monochrome' ? 'Minimal' : template;
    if (layoutTemplate === 'Landscape') {
      return (
        <div className="w-[490px] h-[305px] rounded-2xl overflow-hidden bg-white text-slate-900 shadow-2xl border-4 border-slate-200 relative flex flex-col justify-between p-5 print:border-none print:shadow-none font-sans">
          <div className="flex items-start justify-between border-b border-slate-200 pb-2">
            <div>
              <div className="text-xs font-black uppercase text-blue-900">{store.profile.name}</div>
              <div className="text-[9px] text-slate-500">
                {store.profile.address}, {store.profile.city} • Hotline: {store.profile.phone}
              </div>
            </div>
            <span className="text-[9px] font-bold px-2 py-0.5 bg-slate-100 rounded text-slate-700">
              CR-80 Smart RFID Card
            </span>
          </div>

          <div className="grid grid-cols-12 gap-3 items-center my-2">
            <div className="col-span-8 space-y-1.5 text-[9px] text-slate-600">
              <div className="p-2 rounded bg-slate-50 border border-slate-200 leading-relaxed">
                <strong className="text-slate-900 block mb-0.5">Instructions & Rules of Issue:</strong>
                1. This card is non-transferable and must be presented on demand.<br />
                2. Report immediate loss or damage to the School Administrative Office.<br />
                3. If found, please return to school campus address or call the emergency hotline.
              </div>
            </div>
            <div className="col-span-4 flex flex-col items-center justify-center">
              <div className="w-16 h-16" dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <span className="text-[8px] font-mono text-slate-500 mt-1 font-bold">SCAN TO VERIFY</span>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
            <div className="text-[9px] text-slate-500">
              Academic Year: <strong>{store.profile.academicYear}</strong>
            </div>
            <div className="text-center">
              <div className="w-24 border-b border-slate-500 mb-0.5" />
              <span className="text-[9px] font-bold text-slate-800">Principal Signature</span>
            </div>
          </div>
        </div>
      );
    }

    if (layoutTemplate === 'Classic') {
      return (
        <div className="w-[340px] h-[520px] rounded-2xl overflow-hidden bg-[#faf8f5] text-slate-900 shadow-2xl border-4 border-amber-600/60 relative flex flex-col justify-between p-6 print:border-none print:shadow-none font-serif">
          <div>
            <div className="text-center border-b-2 border-amber-300 pb-3 mb-4">
              <div className="text-xs font-black uppercase text-blue-950 font-serif">
                {store.profile.name}
              </div>
              <div className="text-[10px] text-slate-600 mt-0.5 font-sans">
                {store.profile.address}, {store.profile.city}
              </div>
              <div className="text-[10px] text-amber-900 font-semibold font-sans">
                Emergency Helpline: {store.profile.phone}
              </div>
            </div>

            <div className="space-y-3 text-xs text-slate-700 font-sans">
              <div className="p-3 rounded-lg bg-amber-50/80 border border-amber-300 text-[10px] leading-relaxed">
                <span className="font-bold text-slate-900 block mb-1">Scholastic Code & Terms:</span>
                1. This official credential must be displayed visibly on campus at all times.<br />
                2. Misuse or falsification of this card is subject to disciplinary action.<br />
                3. Property of {store.profile.name}. Return upon transfer or graduation.
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t-2 border-amber-200 font-sans">
            <div className="w-16 h-16 shrink-0" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <div className="text-center">
              <div className="w-24 border-b border-amber-800 mb-1" />
              <span className="text-[10px] font-bold text-slate-900 font-serif">Authorized Signatory</span>
            </div>
          </div>
        </div>
      );
    }

    if (layoutTemplate === 'Corporate') {
      return (
        <div className="w-[340px] h-[520px] rounded-2xl overflow-hidden bg-slate-900 text-white shadow-2xl border-4 border-slate-700 relative flex flex-col justify-between p-6 print:border-none print:shadow-none font-sans">
          <div className="pt-2 flex justify-center">
            <div className="w-16 h-2 rounded-full bg-slate-800 border border-slate-600" />
          </div>

          <div>
            <div className="text-center border-b border-slate-800 pb-3 mb-4">
              <div className="text-xs font-black uppercase text-sky-400">{store.profile.name}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Campus: {store.profile.address}, {store.profile.city}
              </div>
              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                HOTLINE: {store.profile.phone}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-[10px] text-slate-300 leading-relaxed space-y-1">
              <span className="font-bold text-white block">Security & Access Policy:</span>
              <p>• Tamper-evident RFID encoded pass. Do not puncture or expose to extreme heat.</p>
              <p>• Unlawful possession or duplication is strictly prohibited under institutional policy.</p>
              <p>• If recovered, drop into any post box or deliver to security gate.</p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-800">
            <div className="w-16 h-16 shrink-0 invert brightness-200" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <div className="text-center">
              <div className="w-24 border-b border-slate-500 mb-1" />
              <span className="text-[10px] font-bold text-sky-400">Security Director</span>
            </div>
          </div>
        </div>
      );
    }

    // Default Back (Modern & others)
    return (
      <div className="w-[340px] h-[520px] rounded-2xl overflow-hidden bg-white text-slate-900 shadow-2xl border-4 border-slate-200 relative flex flex-col justify-between p-6 print:border-none print:shadow-none font-sans">
        <div>
          <div className="text-center border-b border-slate-200 pb-3 mb-4">
            <div className="text-xs font-black uppercase text-sky-800 font-['Outfit']">
              {store.profile.name}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              Campus Address: {store.profile.address}, {store.profile.city}
            </div>
            <div className="text-[10px] text-slate-500 font-medium">
              Emergency Hotline: {store.profile.phone}
            </div>
          </div>

          <div className="space-y-3 text-xs text-slate-700">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[10px] leading-relaxed">
              <span className="font-bold text-slate-900 block mb-0.5">Terms of Issue:</span>
              1. This credential card must be worn visibly at all times within the school premises.<br />
              2. Loss or damage must be reported immediately to the administrative office.<br />
              3. If found, please return to: {store.profile.address}, {store.profile.city}.
            </div>
          </div>
        </div>

        {/* QR and Verification Seal */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-200">
          <div className="w-16 h-16 shrink-0" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <div className="text-center">
            <div className="w-24 border-b border-slate-500 mb-1" />
            <span className="text-[10px] font-bold text-slate-800">Principal Signature</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Hidden File Input for Photo Upload */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handlePhotoUpload}
        accept="image/png,image/jpeg,image/webp,image/jpg"
        className="hidden"
      />

      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-5 rounded-2xl print:hidden">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-sky-400" />
            Smart RFID & Barcode ID Card Generator
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Generate and print tamper-proof identity cards with custom templates, photos, and live student registry filters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Photo upload trigger */}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs transition-all cursor-pointer"
            title="Upload photo for active student/staff"
          >
            <Upload className="w-3.5 h-3.5 text-sky-400" />
            Upload Photo
          </button>

          {currentPhotoUrl && (
            <button
              onClick={handleRemovePhoto}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60 text-xs font-semibold transition-all cursor-pointer"
              title="Remove custom photo"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Bulk Toggle */}
          <button
            onClick={() => setIsBulkA4Mode(!isBulkA4Mode)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center gap-1.5 ${
              isBulkA4Mode
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-sm'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {isBulkA4Mode ? 'Single Card Mode' : `Bulk A4 Sheet Grid (${activeSelectedIds.size} Selected)`}
          </button>

          {/* If in Bulk Mode, show quick A4 layout & cut options */}
          {isBulkA4Mode && (
            <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <span className="text-[10px] uppercase font-bold text-slate-400 px-1.5">A4 Sheet:</span>
              {([4, 6, 8, 10] as const).map(num => (
                <button
                  key={num}
                  onClick={() => {
                    setA4LayoutCardsPerSheet(num);
                    setBulkPage(1);
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    a4LayoutCardsPerSheet === num
                      ? 'bg-sky-500 text-white shadow-xs'
                      : 'text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                  title={`${num} ID cards per single A4 sheet`}
                >
                  {num}/Sheet
                </button>
              ))}

              <div className="h-4 w-px bg-slate-800 mx-0.5" />

              {/* Front / Back Toggle for A4 Sheet */}
              <button
                onClick={() => setA4Side(a4Side === 'Front' ? 'Back' : 'Front')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                  a4Side === 'Front'
                    ? 'bg-indigo-600/30 text-indigo-300 border-indigo-500/40'
                    : 'bg-purple-600/30 text-purple-300 border-purple-500/40'
                }`}
                title="Toggle between Front side and Back side for the entire A4 sheet"
              >
                Side: {a4Side}
              </button>

              {/* Cut Marks Toggle */}
              <button
                onClick={() => setShowCutMarks(!showCutMarks)}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
                  showCutMarks
                    ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-900 text-slate-500 border-slate-800'
                }`}
                title="Toggle dashed cutting lines and scissor guides"
              >
                <Scissors className="w-3 h-3" />
                Cut Lines
              </button>
            </div>
          )}

          {/* Export CSV Button */}
          <button
            onClick={() => {
              if (cardType === 'Student') {
                exportStudentsToCsv(filteredStudents, 'ID_Card_Scholars_Roster.csv');
              } else {
                const rows = filteredStaff.map(s => ({
                  'Emp ID': s.empId,
                  'Name': s.name,
                  'Designation': s.designation,
                  'Department': s.department,
                  'Phone': s.phone,
                  'Email': s.email
                }));
                exportToCsv(rows, 'ID_Card_Staff_Roster.csv');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer transition-all"
            title="Export filtered roster to CSV dataset"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export CSV
          </button>

          {/* Download PDF Button */}
          <button
            onClick={async () => {
              if (!cardPreviewRef.current) return;
              setIsExportingPdf(true);
              try {
                const filename = isBulkA4Mode
                  ? `ID_Cards_A4_Sheet_${a4LayoutCardsPerSheet}_Grid_Page_${bulkPage}`
                  : `ID_Card_${cardType}_Preview`;
                const success = await exportElementToPdf(
                  cardPreviewRef.current,
                  filename,
                  { scale: 2.2, marginMm: 4 }
                );
                if (!success) {
                  window.print();
                }
              } catch (e) {
                console.error('Failed to export ID Card PDF:', e);
                window.print();
              } finally {
                setIsExportingPdf(false);
              }
            }}
            disabled={isExportingPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-bold text-xs shadow-md shadow-indigo-600/20 cursor-pointer transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            {isExportingPdf ? 'Exporting PDF...' : 'Download PDF'}
          </button>

          {/* Print Button */}
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold text-xs shadow-lg shadow-sky-500/25 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print ID Card{isBulkA4Mode ? ` Grid (${a4LayoutCardsPerSheet}/Sheet)` : ''}
          </button>
        </div>
      </div>

      {/* Photo update feedback banner */}
      {photoFeedback && (
        <div className="flex items-center gap-2 p-3 bg-emerald-950/80 border border-emerald-500/50 rounded-xl text-xs text-emerald-300 animate-fadeIn print:hidden">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{photoFeedback}</span>
        </div>
      )}

      {/* Top Controls: Card Type & Template Picker */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-slate-900/90 border border-slate-800 p-4 rounded-2xl print:hidden">
        {/* Category */}
        <div className="md:col-span-3">
          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1">
            <User className="w-3 h-3 text-sky-400" />
            Card Category
          </label>
          <select
            value={cardType}
            onChange={e => {
              setCardType(e.target.value as IdCardType);
            }}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white outline-none cursor-pointer focus:border-sky-500"
          >
            <option value="Student">Student ID Card</option>
            <option value="Teacher">Teacher / Faculty ID</option>
            <option value="Staff">Administrative Staff ID</option>
          </select>
        </div>

        {/* Template Selector */}
        <div className="md:col-span-6">
          <div className="flex items-center justify-between mb-1">
            <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
              <Palette className="w-3 h-3 text-sky-400" />
              Active Design Template ({templateList.length} Styles)
            </label>
            <button
              type="button"
              onClick={() => setIsTemplateSelectorOpen(true)}
              className="text-[10.5px] text-sky-400 hover:text-sky-300 font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>Browse Templates Library (Front &amp; Back)</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedTemplate}
              onChange={e => setSelectedTemplate(e.target.value as TemplateId)}
              className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white outline-none cursor-pointer focus:border-sky-500"
            >
              {templateList.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name} — {t.tag}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIsTemplateSelectorOpen(true)}
              className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-xs cursor-pointer flex items-center gap-1.5 transition-all shrink-0"
              title="Open Front & Back Template Gallery & Mockup Inspector"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Templates</span>
            </button>
          </div>
        </div>

        {/* Side Preview (Front / Back) */}
        <div className="md:col-span-3">
          <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
            Side Preview
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setActiveSide('Front')}
              className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeSide === 'Front'
                  ? 'bg-sky-500 text-white shadow-sm'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              Front Side
            </button>
            <button
              onClick={() => setActiveSide('Back')}
              className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeSide === 'Back'
                  ? 'bg-sky-500 text-white shadow-sm'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              Back Side
            </button>
          </div>
        </div>
      </div>

      {/* STUDENT REGISTRY FILTERS TOOLBAR (Added for easy navigation as requested) */}
      {isStudent ? (
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-3 print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-sky-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                Student Registry Navigation & Filters
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30">
                {filteredStudents.length} of {store.students.length} Scholars
              </span>
            </div>

            <div className="flex items-center gap-2">
              {hasActiveFilters && (
                <button
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Reset Filters
                </button>
              )}

              {/* Prev / Next navigation buttons */}
              <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                <button
                  onClick={handleSelectPrevious}
                  className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors cursor-pointer"
                  title="Previous Student"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-[10px] font-bold text-slate-400 px-1">
                  {filteredStudents.findIndex(s => s.id === activeStudent?.id) + 1} / {filteredStudents.length}
                </span>
                <button
                  onClick={handleSelectNext}
                  className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors cursor-pointer"
                  title="Next Student"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search name, roll, adm no..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-500"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Class Filter */}
            <select
              value={classFilter}
              onChange={e => {
                setClassFilter(e.target.value);
                setSectionFilter('All');
              }}
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer focus:border-sky-500"
            >
              <option value="All">All Classes</option>
              {store.classes.map(c => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            {/* Section Filter */}
            <select
              value={sectionFilter}
              onChange={e => setSectionFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer focus:border-sky-500"
            >
              <option value="All">All Sections</option>
              {availableSections.map(sec => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>

            {/* Day Scholar / Hostel Filter (matches student registry) */}
            <select
              value={dayScholarHostelFilter}
              onChange={e => setDayScholarHostelFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer focus:border-sky-500"
            >
              <option value="All">All (Day Scholar / Hostel)</option>
              <option value="Day Scholar">Day Scholar</option>
              <option value="Hosteler">Hosteler</option>
            </select>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer focus:border-sky-500"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
              <option value="Transferred">Transferred</option>
              <option value="TC Issued">TC Issued</option>
              <option value="Graduated">Graduated</option>
            </select>
          </div>

          {/* BULK SELECTION CONTROL CENTER */}
          <div className="bg-slate-950/90 border border-slate-800 p-3.5 rounded-xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Left: Master Checkbox + Count & Sheet Capacity Badges */}
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-900 hover:bg-slate-850 px-2.5 py-1.5 rounded-lg border border-slate-800 transition-colors">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    ref={input => {
                      if (input) input.indeterminate = someFilteredSelected;
                    }}
                    onChange={() => {
                      if (allFilteredSelected) handleDeselectAll();
                      else handleSelectAllFiltered();
                    }}
                    className="w-4 h-4 rounded text-sky-600 bg-slate-950 border-slate-700 focus:ring-sky-500 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-white">
                    {allFilteredSelected ? 'Deselect All' : 'Select All Filtered'}
                  </span>
                </label>

                {/* Counter Badge */}
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-bold">
                  <CheckCheck className="w-3.5 h-3.5 text-sky-400" />
                  <span>{selectedStudentIds.size} Scholars Selected</span>
                </div>

                {/* A4 Capacity Badge */}
                <div className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-1.5 ${
                  selectedStudentIds.size === a4LayoutCardsPerSheet
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : selectedStudentIds.size > a4LayoutCardsPerSheet
                    ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}>
                  {selectedStudentIds.size === a4LayoutCardsPerSheet ? (
                    <span>✓ Exact 1x A4 Sheet ({a4LayoutCardsPerSheet}/{a4LayoutCardsPerSheet} Full)</span>
                  ) : selectedStudentIds.size === 0 ? (
                    <span>0 selected (Click checkboxes to select)</span>
                  ) : selectedStudentIds.size < a4LayoutCardsPerSheet ? (
                    <>
                      <span>Sheet 1: {selectedStudentIds.size}/{a4LayoutCardsPerSheet} cards</span>
                      <button
                        onClick={handleFillA4Sheet}
                        className="text-[10px] font-bold text-amber-400 hover:text-amber-200 underline cursor-pointer"
                        title="Add more students to complete this A4 sheet"
                      >
                        + Fill Sheet
                      </button>
                    </>
                  ) : (
                    <span>{Math.ceil(selectedStudentIds.size / a4LayoutCardsPerSheet)} A4 Sheets ({selectedStudentIds.size} cards total)</span>
                  )}
                </div>
              </div>

              {/* Right: Quick Action Presets & View Mode Toggle */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] uppercase font-bold text-slate-400">Presets:</span>
                <button
                  onClick={() => handleSelectPresetCount(8)}
                  className="px-2 py-1 rounded-md text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-sky-300 border border-slate-700 cursor-pointer transition-colors"
                  title="Select first 8 scholars to fill standard 8-card A4 sheet"
                >
                  8 (A4 Std)
                </button>
                <button
                  onClick={() => handleSelectPresetCount(6)}
                  className="px-2 py-1 rounded-md text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer transition-colors"
                  title="Select first 6 scholars"
                >
                  6
                </button>
                <button
                  onClick={() => handleSelectPresetCount(4)}
                  className="px-2 py-1 rounded-md text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer transition-colors"
                  title="Select first 4 scholars"
                >
                  4
                </button>
                <button
                  onClick={() => handleSelectPresetCount(10)}
                  className="px-2 py-1 rounded-md text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer transition-colors"
                  title="Select first 10 scholars"
                >
                  10
                </button>
                <button
                  onClick={handleInvertSelection}
                  className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-700 cursor-pointer transition-colors"
                  title="Invert selection among filtered scholars"
                >
                  Invert
                </button>
                {selectedStudentIds.size > 0 && (
                  <button
                    onClick={handleDeselectAll}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 cursor-pointer transition-colors"
                  >
                    Clear
                  </button>
                )}

                <div className="h-4 w-px bg-slate-800" />

                {/* Filter only selected toggle */}
                <button
                  onClick={() => setFilterOnlySelected(!filterOnlySelected)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                    filterOnlySelected
                      ? 'bg-sky-500 text-white border-sky-400'
                      : 'bg-slate-900 text-slate-400 hover:text-white border-slate-800'
                  }`}
                >
                  <Filter className="w-3 h-3" />
                  Only Selected ({selectedStudentIds.size})
                </button>

                {/* Ribbon vs Table View Toggle */}
                <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800">
                  <button
                    onClick={() => setSelectionViewMode('ribbon')}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                      selectionViewMode === 'ribbon'
                        ? 'bg-sky-500 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Ribbon
                  </button>
                  <button
                    onClick={() => setSelectionViewMode('table')}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                      selectionViewMode === 'table'
                        ? 'bg-sky-500 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Batch Table
                  </button>
                </div>

                {/* Switch to Bulk A4 Mode button */}
                {!isBulkA4Mode && (
                  <button
                    onClick={() => setIsBulkA4Mode(true)}
                    className="px-3 py-1 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20 cursor-pointer transition-all flex items-center gap-1.5 ml-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Preview A4 Sheet ({selectedStudentIds.size})
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Quick Student Selection Area: Ribbon or Table View */}
          <div className="pt-1">
            {filteredStudents.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400">
                No scholars found matching the current filters. Please adjust your search criteria or clear the &quot;Only Selected&quot; filter.
              </div>
            ) : selectionViewMode === 'ribbon' ? (
              /* HORIZONTAL RIBBON VIEW WITH CHECKBOXES */
              <div>
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                  <span>Quick Select Scholar ({filteredStudents.length} Available) • Checkbox adds to A4 Sheet</span>
                  <span className="text-[9px] text-slate-500">Click card body to inspect card in preview</span>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-slate-800">
                  {filteredStudents.slice(0, 32).map(s => {
                    const isSelected = s.id === activeStudent?.id;
                    const isChecked = selectedStudentIds.has(s.id);
                    const photo = localStudentPhotos[s.id] || s.photoUrl;
                    const isHostel = s.commuteType === 'Hosteler';

                    return (
                      <div
                        key={s.id}
                        onClick={() => setSelectedStudentId(s.id)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left shrink-0 transition-all cursor-pointer relative ${
                          isSelected
                            ? 'bg-sky-500/20 border-sky-400 text-white shadow-md'
                            : isChecked
                            ? 'bg-slate-900 border-sky-500/60 text-slate-200'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800/80 hover:border-slate-700'
                        }`}
                      >
                        {/* Checkbox for Bulk A4 Printing */}
                        <div
                          onClick={e => toggleSelectStudent(s.id, e)}
                          className="p-1 -ml-1 cursor-pointer"
                          title={isChecked ? 'Uncheck from A4 sheet print' : 'Check to print on A4 sheet'}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}} // Handled by container onClick
                            className="w-4 h-4 rounded text-sky-600 bg-slate-900 border-slate-700 focus:ring-sky-500 cursor-pointer"
                          />
                        </div>

                        <div className="w-8 h-8 rounded-lg bg-slate-800 overflow-hidden flex items-center justify-center font-bold text-xs text-slate-400 shrink-0 border border-slate-700">
                          {photo ? (
                            <img src={photo} alt={s.firstName || 'Student'} className="w-full h-full object-cover" />
                          ) : (
                            s.firstName?.[0] || 'S'
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate max-w-[110px]">
                            {s.firstName} {s.lastName}
                          </div>
                          <div className="text-[9px] text-slate-400 flex items-center gap-1.5">
                            <span>{s.classGrade}-{s.section}</span>
                            <span>•</span>
                            <span className={isHostel ? 'text-purple-400' : 'text-teal-400'}>
                              {isHostel ? 'Hostel' : 'Day'}
                            </span>
                          </div>
                        </div>

                        {isChecked && (
                          <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" title="Selected for A4 print" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* DETAILED BATCH SELECTION TABLE VIEW */
              <div className="overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-slate-800 scrollbar-thin scrollbar-thumb-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-950 sticky top-0 border-b border-slate-800 text-[11px] text-slate-400 font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          ref={input => {
                            if (input) input.indeterminate = someFilteredSelected;
                          }}
                          onChange={() => {
                            if (allFilteredSelected) handleDeselectAll();
                            else handleSelectAllFiltered();
                          }}
                          className="w-4 h-4 rounded text-sky-600 bg-slate-900 border-slate-700 focus:ring-sky-500 cursor-pointer"
                        />
                      </th>
                      <th className="py-2.5 px-3">Scholar</th>
                      <th className="py-2.5 px-3">Admission No</th>
                      <th className="py-2.5 px-3">Class & Sec</th>
                      <th className="py-2.5 px-3">Roll No</th>
                      <th className="py-2.5 px-3">Blood Group</th>
                      <th className="py-2.5 px-3">Commute</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 bg-slate-900/50">
                    {filteredStudents.map(s => {
                      const isSelected = s.id === activeStudent?.id;
                      const isChecked = selectedStudentIds.has(s.id);
                      const photo = localStudentPhotos[s.id] || s.photoUrl;
                      const isHostel = s.commuteType === 'Hosteler';

                      return (
                        <tr
                          key={s.id}
                          onClick={() => toggleSelectStudent(s.id)}
                          className={`hover:bg-slate-800/60 transition-colors cursor-pointer ${
                            isChecked ? 'bg-sky-500/10' : ''
                          } ${isSelected ? 'ring-1 ring-inset ring-sky-500/50' : ''}`}
                        >
                          <td className="py-2 px-3 text-center" onClick={e => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelectStudent(s.id)}
                              className="w-4 h-4 rounded text-sky-600 bg-slate-900 border-slate-700 focus:ring-sky-500 cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-lg bg-slate-800 overflow-hidden flex items-center justify-center font-bold text-xs text-slate-400 shrink-0 border border-slate-700">
                                {photo ? (
                                  <img src={photo} alt={s.firstName || 'Student'} className="w-full h-full object-cover" />
                                ) : (
                                  s.firstName?.[0] || 'S'
                                )}
                              </div>
                              <div className="font-bold text-white">
                                {s.firstName} {s.lastName}
                              </div>
                            </div>
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-sky-300">
                            {s.admissionNo || s.studentId}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-300">
                            {s.classGrade} - {s.section}
                          </td>
                          <td className="py-2 px-3 text-slate-400 font-mono">
                            {s.rollNo || '-'}
                          </td>
                          <td className="py-2 px-3">
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[10px] font-bold border border-rose-500/30">
                              {s.bloodGroup || 'O+'}
                            </span>
                          </td>
                          <td className="py-2 px-3">
                            <span className={`text-[10px] font-bold ${isHostel ? 'text-purple-400' : 'text-teal-400'}`}>
                              {isHostel ? 'Hosteler' : 'Day Scholar'}
                            </span>
                          </td>
                          <td className="py-2 px-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                              {s.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right" onClick={e => e.stopPropagation()}>
                            <button
                              onClick={() => setSelectedStudentId(s.id)}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
                            >
                              Inspect Card
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Teacher / Staff Filters */
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-3 print:hidden">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-sky-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                Staff & Faculty Navigation ({filteredStaff.length} Members)
              </span>
            </div>

            <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800">
              <button
                onClick={handleSelectPrevious}
                className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors cursor-pointer"
                title="Previous Staff"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-[10px] font-bold text-slate-400 px-1">
                {filteredStaff.findIndex(st => st.id === activeStaff?.id) + 1} / {filteredStaff.length}
              </span>
              <button
                onClick={handleSelectNext}
                className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors cursor-pointer"
                title="Next Staff"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={staffSearchTerm}
                onChange={e => setStaffSearchTerm(e.target.value)}
                placeholder="Search staff name, ID, designation..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-500"
              />
            </div>

            <select
              value={staffDepartmentFilter}
              onChange={e => setStaffDepartmentFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer focus:border-sky-500"
            >
              <option value="All">All Departments</option>
              {staffDepartments.map(d => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={staffRoleFilter}
              onChange={e => setStaffRoleFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer focus:border-sky-500"
            >
              <option value="All">All Roles</option>
              <option value="Teacher">Teaching Faculty</option>
              <option value="Admin/Staff">Administration & Ops</option>
            </select>
          </div>

          {/* Quick Staff Selection with Checkboxes */}
          <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-slate-800 pt-1">
            {filteredStaff.map(st => {
              const isSelected = st.id === activeStaff?.id;
              const isChecked = selectedStaffIds.has(st.id);
              const photo = localStaffPhotos[st.id] || st.photoUrl;

              return (
                <div
                  key={st.id}
                  onClick={() => setSelectedStaffId(st.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left shrink-0 transition-all cursor-pointer relative ${
                    isSelected
                      ? 'bg-sky-500/20 border-sky-400 text-white shadow-md'
                      : isChecked
                      ? 'bg-slate-900 border-sky-500/60 text-slate-200'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div
                    onClick={e => toggleSelectStaff(st.id, e)}
                    className="p-1 -ml-1 cursor-pointer"
                    title={isChecked ? 'Uncheck from A4 print' : 'Check to print on A4 sheet'}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => {}}
                      className="w-4 h-4 rounded text-sky-600 bg-slate-900 border-slate-700 focus:ring-sky-500 cursor-pointer"
                    />
                  </div>

                  <div className="w-8 h-8 rounded-lg bg-slate-800 overflow-hidden flex items-center justify-center font-bold text-xs text-slate-400 shrink-0 border border-slate-700">
                    {photo ? (
                      <img src={photo} alt={st.name || 'Staff'} className="w-full h-full object-cover" />
                    ) : (
                      st.name?.[0] || 'T'
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate max-w-[130px]">{st.name}</div>
                    <div className="text-[9px] text-slate-400 truncate max-w-[130px]">{st.designation}</div>
                  </div>

                  {isChecked && (
                    <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" title="Selected for A4 print" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MAIN SINGLE CARD PREVIEW OR BULK A4 SHEET GRID */}
      {!isBulkA4Mode ? (
        <div ref={cardPreviewRef} id="printable-idcard-single" className="flex flex-col items-center justify-center p-8 bg-slate-950/70 rounded-2xl border border-slate-800 shadow-xl">
          {/* Card Info Bar */}
          <div className="w-full max-w-lg flex items-center justify-between mb-4 pb-3 border-b border-slate-800 text-xs print:hidden">
            <div className="flex items-center gap-2 text-slate-300 font-bold">
              <CreditCard className="w-4 h-4 text-sky-400" />
              <span>Template: <span className="text-sky-400">{selectedTemplate}</span></span>
              <span>•</span>
              <span className="text-slate-400">{activeSide} Preview</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300 transition-colors cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                Change Photo
              </button>
            </div>
          </div>

          {/* Render Card based on selected template and side */}
          <div className={
            selectedTemplate === 'Royal' ? 'id-card-theme-royal' :
            selectedTemplate === 'Gradient' ? 'id-card-theme-gradient' :
            selectedTemplate === 'Eco' ? 'id-card-theme-eco' :
            selectedTemplate === 'Monochrome' ? 'id-card-theme-monochrome' : ''
          }>
            {activeSide === 'Front'
              ? renderCardFront(selectedTemplate, activeStudent, activeStaff)
              : renderCardBack(selectedTemplate)}
          </div>

          <div className="mt-6 flex items-center gap-2 text-[11px] text-slate-500 print:hidden">
            <span>Tip: Click on the photo area to upload a new student portrait picture directly.</span>
          </div>
        </div>
      ) : (
        /* BULK A4 SHEET GRID (Multiple Student IDs Printable on Single A4 Sheet) */
        <div ref={cardPreviewRef} id="printable-idcard-grid" className="bg-white text-slate-950 p-6 rounded-2xl border border-slate-300 shadow-xl space-y-4">
          {/* Top Bar for A4 Sheet Grid */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-300 pb-3 print:hidden">
            <div>
              <h3 className="text-base font-black uppercase font-['Outfit'] flex items-center gap-2 text-slate-900">
                <Printer className="w-5 h-5 text-sky-700" />
                Standard A4 Sheet Printable ID Card Grid ({totalBulkCards} {isStudent ? 'Scholars' : 'Staff'} Selected)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Formatted as <span className="font-bold text-sky-800">{a4LayoutCardsPerSheet} Cards per A4 Sheet</span> ({a4LayoutCardsPerSheet === 8 ? '2×4 Standard CR-80 PVC Grid' : a4LayoutCardsPerSheet === 6 ? '2×3 Portrait Badges' : a4LayoutCardsPerSheet === 4 ? '2×2 Large Badges' : '2×5 Pocket Grid'}) • Showing <span className="font-bold text-indigo-700">{a4Side} Side</span>.
              </p>
            </div>

            {/* Quick Sheet Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Pagination Controls */}
              {totalBulkPages > 1 && (
                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
                  <button
                    onClick={() => setBulkPage(p => Math.max(1, p - 1))}
                    disabled={bulkPage === 1}
                    className="px-2 py-1 text-xs font-bold border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <span className="text-xs font-bold text-slate-700 px-1">
                    Sheet {bulkPage} of {totalBulkPages}
                  </span>
                  <button
                    onClick={() => setBulkPage(p => Math.min(totalBulkPages, p + 1))}
                    disabled={bulkPage === totalBulkPages}
                    className="px-2 py-1 text-xs font-bold border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              )}

              {/* Side toggle */}
              <button
                onClick={() => setA4Side(a4Side === 'Front' ? 'Back' : 'Front')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                  a4Side === 'Front'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                    : 'bg-purple-50 text-purple-700 border-purple-300'
                }`}
              >
                <span>Print {a4Side} Side</span>
              </button>

              {/* Cut Marks */}
              <button
                onClick={() => setShowCutMarks(!showCutMarks)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                  showCutMarks
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-slate-100 text-slate-600 border-slate-300'
                }`}
                title="Toggle dashed cutting guidelines for scissors or paper cutter"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Cut Marks: {showCutMarks ? 'ON' : 'OFF'}</span>
              </button>

              {/* Print Button */}
              <button
                onClick={() => window.print()}
                className="px-4 py-1.5 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20 cursor-pointer transition-all flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Print A4 Sheet
              </button>
            </div>
          </div>

          {/* Printable Sheet Information Header (Visible in print for archival) */}
          <div className="hidden print:flex items-center justify-between border-b-2 border-slate-300 pb-2 mb-3 text-[10px] text-slate-600">
            <div>
              <span className="font-bold text-slate-900">{store.profile.name}</span> • Official Student ID Cards ({a4Side} Side)
            </div>
            <div>
              Academic Year: <strong>{store.profile.academicYear}</strong> • Sheet {bulkPage} of {totalBulkPages} • {a4LayoutCardsPerSheet} Cards Grid
            </div>
          </div>

          {/* Dynamic Grid Layout for Single A4 Sheet */}
          <div className={`grid ${
            a4LayoutCardsPerSheet === 4
              ? 'grid-cols-2 gap-4'
              : a4LayoutCardsPerSheet === 6
              ? 'grid-cols-2 md:grid-cols-3 gap-3.5'
              : a4LayoutCardsPerSheet === 10
              ? 'grid-cols-2 md:grid-cols-5 gap-2.5'
              : 'grid-cols-2 md:grid-cols-4 gap-3'
          }`}>
            {bulkItems.map((item, idx) => {
              const isStu = isStudent;
              const s = isStu ? (item as Student) : undefined;
              const st = !isStu ? (item as TeacherStaff) : undefined;
              const name = isStu ? `${s?.firstName} ${s?.lastName}` : st?.name || 'Staff';
              const idNum = isStu ? (s?.admissionNo || s?.studentId || 'TV-2026-0001') : (st?.empId || 'EMP-1001');
              const sub = isStu ? `Class ${s?.classGrade} - ${s?.section}` : `${st?.designation} • ${st?.department}`;
              const photo = isStu
                ? (s && localStudentPhotos[s.id]) || s?.photoUrl
                : (st && localStaffPhotos[st.id]) || st?.photoUrl;
              const isHostel = isStu && s?.commuteType === 'Hosteler';

              // Dynamic QR & Barcode per student
              const itemQrData = `TEQVERSE-ID|${store.profile.name}|${cardType}|${idNum}|${name}|${store.profile.academicYear}`;
              const itemQrSvg = renderQrSvg(itemQrData, a4LayoutCardsPerSheet === 4 ? 64 : 52);
              const itemBarcodeSvg = renderBarcodeSvg(idNum, a4LayoutCardsPerSheet === 4 ? 130 : 100, 22);

              return (
                <div
                  key={item.id}
                  className={`rounded-xl p-3 flex flex-col justify-between text-center bg-slate-50 relative overflow-hidden transition-all ${
                    showCutMarks
                      ? 'border-2 border-dashed border-slate-300 print:border-slate-400'
                      : 'border-2 border-slate-300'
                  } ${a4LayoutCardsPerSheet === 4 ? 'min-h-[290px]' : a4LayoutCardsPerSheet === 6 ? 'min-h-[260px]' : a4LayoutCardsPerSheet === 10 ? 'min-h-[210px]' : 'min-h-[240px]'}`}
                >
                  {/* Interactive Card Action Bar (Hidden in Print) */}
                  <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10 print:hidden bg-white/90 backdrop-blur-xs px-1.5 py-0.5 rounded-lg border border-slate-200 shadow-xs">
                    <label className="flex items-center cursor-pointer" title="Uncheck to remove from A4 sheet">
                      <input
                        type="checkbox"
                        checked={activeSelectedIds.has(item.id)}
                        onChange={() => {
                          if (isStu) toggleSelectStudent(item.id);
                          else toggleSelectStaff(item.id);
                        }}
                        className="w-3.5 h-3.5 rounded text-sky-600 bg-white border-slate-300 focus:ring-sky-500 cursor-pointer"
                      />
                    </label>
                    <button
                      onClick={() => {
                        setSelectedStudentId(item.id);
                        setIsBulkA4Mode(false);
                      }}
                      className="text-slate-500 hover:text-sky-600 text-[10px] font-bold p-0.5 cursor-pointer"
                      title="Inspect full card preview"
                    >
                      <Eye className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => {
                        if (isStu) toggleSelectStudent(item.id);
                        else toggleSelectStaff(item.id);
                      }}
                      className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                      title="Remove from print sheet"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Scissor Cut Indicator in Corner (when cut marks active) */}
                  {showCutMarks && (
                    <div className="absolute bottom-1 left-1.5 text-slate-400 print:text-slate-500 print:hidden flex items-center gap-0.5 text-[8px] font-mono pointer-events-none">
                      <Scissors className="w-2.5 h-2.5 -rotate-45" />
                    </div>
                  )}

                  {/* FRONT SIDE RENDERING */}
                  {a4Side === 'Front' ? (
                    <>
                      {/* Header */}
                      <div className="w-full bg-gradient-to-r from-blue-700 via-indigo-700 to-sky-700 text-white text-[9px] font-black py-1 px-1.5 rounded mb-2 uppercase truncate shadow-xs">
                        {store.profile.name}
                      </div>

                      {/* Photo / Avatar */}
                      <div className="flex justify-center mb-1.5">
                        <div className="w-16 h-20 rounded-lg bg-slate-200 overflow-hidden flex items-center justify-center font-black text-sm text-slate-500 border-2 border-slate-300 shadow-inner">
                          {photo ? (
                            <img src={photo} alt={name || 'Card'} className="w-full h-full object-cover" />
                          ) : (
                            name?.[0] || 'U'
                          )}
                        </div>
                      </div>

                      {/* Student Details */}
                      <div className="font-black text-xs text-slate-900 truncate w-full mb-0.5">
                        {name}
                      </div>
                      <div className="text-[10px] text-sky-800 font-mono font-bold">{idNum}</div>
                      <div className="text-[10px] font-bold text-indigo-800">{sub}</div>

                      {isStu ? (
                        <div className="flex items-center justify-center gap-1.5 mt-1 text-[9px] text-slate-600">
                          <span className="px-1 py-0.2 rounded bg-rose-100 text-rose-800 font-bold border border-rose-200">
                            Blood: {s?.bloodGroup || 'O+'}
                          </span>
                          <span>•</span>
                          <span className={`font-bold ${isHostel ? 'text-purple-700' : 'text-teal-700'}`}>
                            {isHostel ? 'Hosteler' : 'Day Scholar'}
                          </span>
                        </div>
                      ) : (
                        <div className="text-[9px] text-slate-600 mt-1 font-semibold">{st?.department}</div>
                      )}

                      {/* Barcode & Signature */}
                      <div className="mt-2 pt-1 border-t border-slate-200 flex items-center justify-between">
                        <div className="scale-90 origin-left" dangerouslySetInnerHTML={{ __html: itemBarcodeSvg }} />
                        <div className="text-right">
                          <div className="w-12 border-b border-slate-400 mb-0.5" />
                          <span className="text-[7px] font-bold text-slate-500 uppercase">Signatory</span>
                        </div>
                      </div>
                    </>
                  ) : (
                    /* BACK SIDE RENDERING */
                    <div className="flex flex-col justify-between h-full py-1 text-left">
                      {/* Top Institutional Info */}
                      <div className="border-b border-slate-200 pb-1.5 mb-1.5">
                        <div className="text-[10px] font-black uppercase text-blue-900 truncate">
                          {store.profile.name}
                        </div>
                        <div className="text-[8px] text-slate-500 leading-tight">
                          {store.profile.address}, {store.profile.city} • Tel: {store.profile.phone}
                        </div>
                      </div>

                      {/* Instructions / Rules */}
                      <div className="bg-slate-100 p-1.5 rounded text-[8px] text-slate-600 leading-relaxed border border-slate-200 my-1">
                        <strong className="block text-slate-800 font-bold mb-0.5">TERMS & EMERGENCY INFO:</strong>
                        1. Non-transferable official campus identity card.<br />
                        2. If found, please return to school office or call emergency hotline.<br />
                        3. Guardian Phone: <strong>{isStu ? s?.parentPhone : st?.phone || store.profile.phone}</strong>
                      </div>

                      {/* QR Code & Sign */}
                      <div className="flex items-center justify-between pt-1 border-t border-slate-200 mt-auto">
                        <div className="flex items-center gap-1.5">
                          <div className="w-10 h-10 shrink-0" dangerouslySetInnerHTML={{ __html: itemQrSvg }} />
                          <span className="text-[7px] font-mono text-slate-500 font-bold leading-tight">
                            SCAN TO<br />VERIFY
                          </span>
                        </div>
                        <div className="text-right">
                          <div className="w-16 border-b border-slate-400 mb-0.5" />
                          <span className="text-[8px] font-bold text-slate-700">Principal Signature</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Empty Slot Placeholders if current page has unfilled cards */}
            {bulkItems.length < a4LayoutCardsPerSheet &&
              Array.from({ length: a4LayoutCardsPerSheet - bulkItems.length }).map((_, emptyIdx) => {
                const slotNumber = bulkItems.length + emptyIdx + 1;
                return (
                  <div
                    key={`empty-slot-${emptyIdx}`}
                    onClick={handleFillA4Sheet}
                    className="border-2 border-dashed border-slate-300 rounded-xl p-4 flex flex-col items-center justify-center text-center bg-slate-50/60 hover:bg-slate-100/80 transition-colors cursor-pointer print:hidden min-h-[220px]"
                    title="Click to automatically fill this slot from filtered roster"
                  >
                    <div className="w-10 h-10 rounded-full bg-slate-200 flex items-center justify-center text-slate-400 mb-2">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-slate-600">A4 Slot #{slotNumber} (Empty)</span>
                    <span className="text-[10px] text-sky-600 font-semibold mt-1 hover:underline">
                      + Click to fill slot
                    </span>
                  </div>
                );
              })}
          </div>

          {/* Bottom Guidance & Summary Footer */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-200 text-xs text-slate-500 print:hidden">
            <div>
              <span>Printing Tip: Select <strong>Destination: Save as PDF</strong> or your color printer with <strong>A4 Paper Size</strong>, Margins: <strong>Minimum</strong>, and <strong>Background Graphics: ON</strong> for optimal color saturation.</span>
            </div>
            <div className="font-bold text-slate-700 shrink-0">
              {activeSelectedIds.size} Total Selected ({bulkItems.length} on this page)
            </div>
          </div>
        </div>
      )}

      {/* Default ID Card Template Selector Modal (Front & Back Previews) */}
      <IdCardTemplateSelectorModal
        isOpen={isTemplateSelectorOpen}
        onClose={() => setIsTemplateSelectorOpen(false)}
        selectedTemplate={selectedTemplate}
        onSelectTemplate={setSelectedTemplate}
        store={store}
        cardType={cardType}
      />
    </div>
  );
};
