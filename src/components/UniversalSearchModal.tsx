import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Users,
  GraduationCap,
  CalendarCheck,
  CreditCard,
  FileText,
  Clock,
  BookOpen,
  Bus,
  Package,
  UserCheck,
  Award,
  Calendar,
  Wifi,
  Database,
  KeyRound,
  FileCheck2,
  Upload,
  User,
  ArrowRight,
  Sun,
  Moon,
  Zap,
  Sparkles,
  CheckCircle2,
  X,
  Plus,
  Smartphone,
  Monitor,
  Download,
  Palette,
  ShieldCheck
} from 'lucide-react';
import { NavItemKey } from './Sidebar';
import { SchoolStoreData } from '../types';
import { useTheme } from '../context/ThemeContext';

export interface UniversalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  onNavigate: (tab: NavItemKey) => void;
  onOpenAddStudent?: () => void;
  onOpenImport?: () => void;
  onOpenLicense?: () => void;
  onOpenApkModal?: () => void;
  onOpenWindowsModal?: () => void;
  onOpenPermissionsSettings?: () => void;
  initialQuery?: string;
}

interface SearchResultItem {
  id: string;
  category: 'Pages' | 'Scholars' | 'Staff' | 'Finance' | 'Documents & OCR' | 'Actions';
  title: string;
  subtitle: string;
  badge?: string;
  icon: React.ElementType;
  action: () => void;
}

export const UniversalSearchModal: React.FC<UniversalSearchModalProps> = ({
  isOpen,
  onClose,
  store,
  onNavigate,
  onOpenAddStudent,
  onOpenImport,
  onOpenLicense,
  onOpenApkModal,
  onOpenWindowsModal,
  onOpenPermissionsSettings,
  initialQuery = ''
}) => {
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState(initialQuery);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery(initialQuery || '');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen, initialQuery]);

  // Handle custom event listener with query payload
  useEffect(() => {
    const handleOpenSearch = (e: any) => {
      if (e?.detail?.query) {
        setQuery(e.detail.query);
      }
    };
    window.addEventListener('open-universal-search', handleOpenSearch);
    return () => window.removeEventListener('open-universal-search', handleOpenSearch);
  }, []);

  // Global keyboard shortcut to open search (Cmd+K or Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) {
          onClose();
        } else {
          // Open search
          const event = new CustomEvent('open-universal-search');
          window.dispatchEvent(event);
        }
      } else if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Build searchable items catalogue
  const allItems: SearchResultItem[] = [];

  // 1. Navigation items
  const navItems: { key: NavItemKey; title: string; subtitle: string; icon: React.ElementType }[] = [
    { key: 'today', title: "Today's School Briefing & Daily Action Hub", subtitle: 'Real-time telemetry, attendance rate, fee realization, daily report', icon: Calendar },
    { key: 'dashboard', title: 'Executive Overview Dashboard', subtitle: 'Academic KPIs, attendance analytics, student demographics', icon: GraduationCap },
    { key: 'students', title: 'Student Lifecycle & Admissions', subtitle: 'Student roster, admission logs, RFID cards, parent contacts', icon: Users },
    { key: 'classes', title: 'Classes & Section Matrix', subtitle: 'Grade allocation, classroom capacity, section teachers', icon: BookOpen },
    { key: 'attendance', title: 'Smart Roll-Call Attendance', subtitle: 'Daily scholar attendance, statutory compliance, low-attendance alerts', icon: CalendarCheck },
    { key: 'timetable', title: 'Academic Timetable & Periods', subtitle: 'Class schedules, teacher allocations, bell timings', icon: Clock },
    { key: 'exams', title: 'Automated Examination Controller', subtitle: 'Paper scheduling, invigilation duty, marksheet generation', icon: FileCheck2 },
    { key: 'hall-tickets', title: 'Admit Card & Hall Tickets', subtitle: 'CBSE / Board exam hall passes with barcode security', icon: FileText },
    { key: 'fees', title: 'Treasury & Fee Management', subtitle: 'Fee collection, tax receipts, pending dues, installment plans', icon: CreditCard },
    { key: 'id-cards', title: 'RFID & Barcode ID Card Generator', subtitle: 'Instant photo ID printing for scholars and faculty', icon: Award },
    { key: 'certificates', title: 'Transfer Certificate & Credentials', subtitle: 'TC issuance, bonafide certificates, conduct credentials', icon: FileText },
    { key: 'meetings', title: 'PTA & Faculty Conferences', subtitle: 'Parent-teacher conferences, board meetings, agendas', icon: Calendar },
    { key: 'events', title: 'School Events & Academic Calendar', subtitle: 'Sports day, annual day, examinations, holidays', icon: Calendar },
    { key: 'library', title: 'Automated Library Catalog', subtitle: 'Book circulation, ISBN registry, overdue fine calculator', icon: BookOpen },
    { key: 'transport', title: 'Fleet GPS & Transport Dispatch', subtitle: 'Real-time school bus tracking, route telemetry, stops', icon: Bus },
    { key: 'inventory', title: 'Campus Asset & Inventory Register', subtitle: 'Laboratory apparatus, stationery, uniform supplies', icon: Package },
    { key: 'staff', title: 'Faculty & Staff Directory', subtitle: 'Teacher profiles, designations, contact numbers, biometric status', icon: UserCheck },
    { key: 'payroll', title: 'HR & Payroll Salary Processing', subtitle: 'Staff salary calculation, allowances, statutory deductions', icon: CreditCard },
    { key: 'lan-offline', title: 'LAN Offline & Local Sync Hub', subtitle: 'Local network server, multi-PC offline desktop connection', icon: Wifi },
    { key: 'school-branding', title: 'School Branding & Identity Setup', subtitle: 'Upload custom school logo, primary brand color, academic headers', icon: Palette },
    { key: 'backup-data', title: 'Data Backup & Export Snapshot', subtitle: 'Local encrypted database snapshots, CSV exports', icon: Database },
    { key: 'subscription-license', title: 'Commercial License & Support Node', subtitle: 'Active license node, machine ID verification, renewal', icon: KeyRound }
  ];

  navItems.forEach(item => {
    allItems.push({
      id: `nav-${item.key}`,
      category: 'Pages',
      title: item.title,
      subtitle: item.subtitle,
      icon: item.icon,
      action: () => {
        onNavigate(item.key);
        onClose();
      }
    });
  });

  // 2. Quick Actions
  allItems.push({
    id: 'act-admit-student',
    category: 'Actions',
    title: 'Admit New Scholar',
    subtitle: 'Register new student admission with roll number and class',
    badge: 'Admission',
    icon: Plus,
    action: () => {
      onNavigate('students');
      if (onOpenAddStudent) {
        onOpenAddStudent();
      }
      onClose();
    }
  });

  allItems.push({
    id: 'act-mark-attendance',
    category: 'Actions',
    title: 'Mark Today’s Attendance',
    subtitle: 'Quick roll call and attendance submission for all classes',
    badge: 'Roll Call',
    icon: CalendarCheck,
    action: () => {
      onNavigate('attendance');
      onClose();
    }
  });

  allItems.push({
    id: 'act-collect-fees',
    category: 'Actions',
    title: 'Collect Fee Payment',
    subtitle: 'Issue fee receipt, process tuition, transport or lab fees',
    badge: 'Treasury',
    icon: CreditCard,
    action: () => {
      onNavigate('fees');
      onClose();
    }
  });

  allItems.push({
    id: 'act-generate-id',
    category: 'Actions',
    title: 'Generate Scholar ID Cards',
    subtitle: 'Batch print student and faculty smart barcode cards',
    badge: 'RFID Card',
    icon: Award,
    action: () => {
      onNavigate('id-cards');
      onClose();
    }
  });

  allItems.push({
    id: 'act-toggle-theme',
    category: 'Actions',
    title: `Switch to ${theme === 'dark' ? 'Crisp Light' : 'Enterprise Dark'} Mode`,
    subtitle: `Toggle UI visual appearance between Light and Dark mode`,
    badge: theme === 'dark' ? 'Light Theme' : 'Dark Theme',
    icon: theme === 'dark' ? Sun : Moon,
    action: () => {
      toggleTheme();
      onClose();
    }
  });

  allItems.push({
    id: 'act-import-csv',
    category: 'Actions',
    title: 'Import CSV / Excel Roster',
    subtitle: 'Bulk upload students, faculty or exam records via CSV',
    badge: 'Data Tools',
    icon: Upload,
    action: () => {
      if (onOpenImport) onOpenImport();
      onClose();
    }
  });

  allItems.push({
    id: 'act-permissions-settings',
    category: 'Actions',
    title: 'Hardware & Device Permissions Settings',
    subtitle: 'Manage and test Camera, Microphone, GPS, Notifications and Document Storage',
    badge: 'Permissions',
    icon: ShieldCheck,
    action: () => {
      if (onOpenPermissionsSettings) onOpenPermissionsSettings();
      else window.dispatchEvent(new CustomEvent('open-permissions-settings-modal'));
      onClose();
    }
  });

  allItems.push({
    id: 'act-download-apk',
    category: 'Actions',
    title: 'Download Android APK Release (v1.0.9)',
    subtitle: 'Download installable signed APK for Android mobile devices and tablets',
    badge: 'Mobile APK',
    icon: Smartphone,
    action: () => {
      if (onOpenApkModal) onOpenApkModal();
      else window.dispatchEvent(new CustomEvent('open-apk-download-modal'));
      onClose();
    }
  });

  // 3. Students / Scholars (from active store)
  if (store.students) {
    store.students.slice(0, 50).forEach(s => {
      allItems.push({
        id: `stu-${s.id}`,
        category: 'Scholars',
        title: `${s.firstName} ${s.lastName}`,
        subtitle: `Roll: ${s.rollNo} • Adm: ${s.admissionNo} • ${s.classGrade} (${s.section}) • Phone: ${s.parentPhone}`,
        badge: s.status,
        icon: User,
        action: () => {
          onNavigate('students');
          onClose();
        }
      });
    });
  }

  // 4. Staff members (from active store)
  if (store.staff) {
    store.staff.slice(0, 20).forEach(st => {
      allItems.push({
        id: `stf-${st.id}`,
        category: 'Staff',
        title: `${st.name}`,
        subtitle: `${st.designation} • Dept: ${st.department} • Phone: ${st.phone}`,
        badge: st.role,
        icon: UserCheck,
        action: () => {
          onNavigate('staff');
          onClose();
        }
      });
    });
  }

  // 5. Fee Payments / Receipts
  if (store.payments) {
    store.payments.slice(0, 20).forEach(p => {
      allItems.push({
        id: `fee-${p.id}`,
        category: 'Finance',
        title: `Receipt #${p.receiptNo} - ${p.studentName}`,
        subtitle: `${p.feeHead} • ₹${p.paidAmount.toLocaleString()} • ${p.date} • Mode: ${p.paymentMode}`,
        badge: p.dueAmount > 0 ? `Due ₹${p.dueAmount}` : 'Paid In Full',
        icon: CreditCard,
        action: () => {
          onNavigate('fees');
          onClose();
        }
      });
    });
  }

  // 6. Documents & OCR Extracted Files (Full-text search inside OCR text)
  if (store.ocrDocuments) {
    store.ocrDocuments.forEach(doc => {
      const topFields = doc.extractedFields.slice(0, 3).map(f => `${f.label}: ${f.value}`).join(' • ');
      allItems.push({
        id: `ocr-${doc.id}`,
        category: 'Documents & OCR',
        title: `${doc.documentType} - ${doc.fileName}`,
        subtitle: `${doc.classification} • ${topFields || doc.rawText.slice(0, 70)}...`,
        badge: `${doc.confidence}% OCR`,
        icon: FileText,
        action: () => {
          onNavigate('students');
          onClose();
        }
      });
    });
  }

  // 7. Certificates (TC, Bonafide, Conduct)
  if (store.certificates) {
    store.certificates.forEach(c => {
      allItems.push({
        id: `cert-${c.id}`,
        category: 'Documents & OCR',
        title: `${c.type} Certificate #${c.certificateNo} - ${c.studentName}`,
        subtitle: `Class: ${c.classGrade} (${c.section}) • Issued: ${c.issueDate} • Reason: ${c.reason}`,
        badge: c.type,
        icon: Award,
        action: () => {
          onNavigate('certificates');
          onClose();
        }
      });
    });
  }

  // Filter based on search query
  const q = query.toLowerCase().trim();
  const filteredResults = q
    ? allItems.filter(
        item =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.badge && item.badge.toLowerCase().includes(q))
      )
    : allItems.slice(0, 16); // Show top default recommended items when empty

  // Keyboard navigation within filtered list
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % (filteredResults.length || 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + filteredResults.length) % (filteredResults.length || 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredResults[selectedIndex]) {
        filteredResults[selectedIndex].action();
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-14 sm:pt-20 p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150 select-none"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[80vh] transition-all ${
          theme === 'dark'
            ? 'bg-[#030d1d] border-slate-700 text-slate-100 shadow-cyan-950/40'
            : 'bg-white border-slate-200 text-slate-900 shadow-slate-300/60'
        }`}
        onClick={e => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Header Input */}
        <div
          className={`flex items-center gap-3 px-4 py-3.5 border-b ${
            theme === 'dark' ? 'border-slate-800 bg-[#020b18]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <Search className={`w-5 h-5 shrink-0 ${theme === 'dark' ? 'text-sky-400' : 'text-sky-600'}`} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search scholars, classes, fees, staff, exams, or jump to view..."
            className={`w-full bg-transparent text-sm sm:text-base outline-none font-medium ${
              theme === 'dark'
                ? 'text-white placeholder:text-slate-500'
                : 'text-slate-900 placeholder:text-slate-400'
            }`}
          />
          {query && (
            <button
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className={`p-1 rounded-md cursor-pointer transition-colors ${
                theme === 'dark' ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-200 text-slate-500'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd
            className={`hidden sm:inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-mono font-bold rounded border ${
              theme === 'dark'
                ? 'bg-slate-900 text-slate-400 border-slate-800'
                : 'bg-slate-100 text-slate-600 border-slate-300'
            }`}
          >
            ESC to close
          </kbd>
        </div>

        {/* Results List */}
        <div ref={listRef} className="overflow-y-auto p-2 space-y-1 flex-1 custom-scrollbar">
          {filteredResults.length === 0 ? (
            <div className="py-12 text-center">
              <Search className="w-8 h-8 mx-auto text-slate-500 mb-2 opacity-60" />
              <div
                className={`text-sm font-bold ${
                  theme === 'dark' ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                No matching records found for "{query}"
              </div>
              <div
                className={`text-xs mt-1 ${
                  theme === 'dark' ? 'text-slate-500' : 'text-slate-400'
                }`}
              >
                Try searching by scholar name, roll number, admission code, fee receipt, or department.
              </div>
            </div>
          ) : (
            filteredResults.map((item, index) => {
              const Icon = item.icon;
              const isSelected = index === selectedIndex;

              return (
                <button
                  key={item.id}
                  onClick={item.action}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 transition-all cursor-pointer ${
                    isSelected
                      ? theme === 'dark'
                        ? 'bg-sky-600 text-white shadow-sm'
                        : 'bg-sky-600 text-white shadow-sm'
                      : theme === 'dark'
                      ? 'hover:bg-slate-900/90 text-slate-200'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : theme === 'dark'
                          ? 'bg-slate-900 text-sky-400 border border-slate-800'
                          : 'bg-slate-100 text-sky-600 border border-slate-200'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs sm:text-sm truncate">
                          {item.title}
                        </span>
                        {item.badge && (
                          <span
                            className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded font-mono shrink-0 ${
                              isSelected
                                ? 'bg-white/25 text-white'
                                : theme === 'dark'
                                ? 'bg-slate-900 text-sky-300 border border-slate-800'
                                : 'bg-slate-100 text-sky-800 border border-slate-200'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[11px] truncate mt-0.5 ${
                          isSelected
                            ? 'text-sky-100'
                            : theme === 'dark'
                            ? 'text-slate-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wider ${
                        isSelected
                          ? 'text-white/80'
                          : theme === 'dark'
                          ? 'text-slate-500'
                          : 'text-slate-400'
                      }`}
                    >
                      {item.category}
                    </span>
                    <ArrowRight
                      className={`w-3.5 h-3.5 ${
                        isSelected
                          ? 'text-white translate-x-0.5'
                          : 'text-slate-500 opacity-60'
                      } transition-transform`}
                    />
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Shortcut Bar */}
        <div
          className={`px-4 py-2.5 border-t text-[11px] flex items-center justify-between flex-wrap gap-2 ${
            theme === 'dark'
              ? 'border-slate-800/80 bg-[#020b18] text-slate-400'
              : 'border-slate-200 bg-slate-50 text-slate-500'
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 font-mono">
              <kbd className="px-1.5 py-0.5 rounded border border-current text-[10px]">↑</kbd>
              <kbd className="px-1.5 py-0.5 rounded border border-current text-[10px]">↓</kbd> to navigate
            </span>
            <span className="flex items-center gap-1 font-mono">
              <kbd className="px-1.5 py-0.5 rounded border border-current text-[10px]">↵</kbd> to select
            </span>
          </div>
          <div className="font-medium">
            Teqverse Universal Search • <span className="font-mono text-sky-500">v3.8</span>
          </div>
        </div>
      </div>
    </div>
  );
};
