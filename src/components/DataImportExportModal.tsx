import React, { useState, useRef } from 'react';
import {
  Upload,
  Download,
  FileSpreadsheet,
  FileCode,
  CheckCircle2,
  AlertTriangle,
  X,
  Sparkles,
  ArrowRight,
  Database,
  Users,
  CreditCard,
  BookOpen,
  Package,
  Layers,
  Check,
  RefreshCw,
  Eye,
  FileText,
  Sliders,
  Filter,
  Info
} from 'lucide-react';
import {
  ImportModule,
  MODULE_SCHEMAS,
  generateCsvTemplate,
  generateJsonTemplate,
  parseCsvLines,
  autoMapHeaders,
  validateAndTransformRecords,
  exportCollectionToCsv,
  exportCollectionToExcel,
  triggerFileDownload,
  ParsedImportRow
} from '../utils/dataImportExport';
import { SchoolStoreData, Student, TeacherStaff, FeePayment, Book, InventoryItem, UserRole } from '../types';

interface DataImportExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  initialModule?: ImportModule;
  initialTab?: 'import' | 'export' | 'templates';
}

export const DataImportExportModal: React.FC<DataImportExportModalProps> = ({
  isOpen,
  onClose,
  store,
  onUpdateStore,
  initialModule = 'students',
  initialTab = 'import'
}) => {
  const [activeTab, setActiveTab] = useState<'import' | 'export' | 'templates'>(initialTab);
  const [selectedModule, setSelectedModule] = useState<ImportModule>(initialModule);

  // Import flow state
  const [importStep, setImportStep] = useState<'upload' | 'mapping' | 'preview' | 'success'>('upload');
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [importMode, setImportMode] = useState<'append' | 'upsert' | 'replace'>('append');
  const [importSuccessStats, setImportSuccessStats] = useState<{ imported: number; updated: number } | null>(null);

  // Export flow state
  const [exportFormat, setExportFormat] = useState<'excel' | 'csv' | 'json'>('excel');
  const [selectedExportFields, setSelectedExportFields] = useState<string[]>([]);
  const [exportFilterStatus, setExportFilterStatus] = useState<string>('All');

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const currentSchema = MODULE_SCHEMAS[selectedModule];

  // Helper to count records in store
  const getCollectionCount = (mod: ImportModule): number => {
    switch (mod) {
      case 'students':
        return store.students.length;
      case 'staff':
        return store.staff.length;
      case 'payments':
        return store.payments.length;
      case 'books':
        return store.books.length;
      case 'inventory':
        return store.inventory.length;
      default:
        return 0;
    }
  };

  const getCollectionItems = (mod: ImportModule): any[] => {
    switch (mod) {
      case 'students':
        return store.students;
      case 'staff':
        return store.staff;
      case 'payments':
        return store.payments;
      case 'books':
        return store.books;
      case 'inventory':
        return store.inventory;
      default:
        return [];
    }
  };

  // Handle file drop/upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = evt => {
      const text = evt.target?.result as string;
      if (!text) return;

      if (file.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(text);
          const arrayData = Array.isArray(parsed) ? parsed : [parsed];
          if (arrayData.length > 0) {
            const detectedHeaders = Object.keys(arrayData[0]);
            setRawHeaders(detectedHeaders);
            setRawRows(arrayData);
            const mapping = autoMapHeaders(detectedHeaders, currentSchema);
            setColumnMapping(mapping);
            const validated = validateAndTransformRecords(arrayData, mapping, currentSchema);
            setParsedRows(validated);
            setImportStep('preview');
          }
        } catch (err) {
          alert('Failed to parse JSON file. Please check format.');
        }
      } else {
        // CSV parsing
        const csvLines = parseCsvLines(text);
        if (csvLines.length >= 2) {
          const headers = csvLines[0];
          const dataRows = csvLines.slice(1).map(row => {
            const obj: Record<string, any> = {};
            headers.forEach((h, i) => {
              obj[h] = row[i] || '';
            });
            return obj;
          });

          setRawHeaders(headers);
          setRawRows(dataRows);
          const mapping = autoMapHeaders(headers, currentSchema);
          setColumnMapping(mapping);
          const validated = validateAndTransformRecords(dataRows, mapping, currentSchema);
          setParsedRows(validated);
          setImportStep('mapping');
        } else {
          alert('CSV file must contain at least 1 header row and 1 data row.');
        }
      }
    };

    reader.readAsText(file);
    if (e.target) e.target.value = '';
  };

  // Recalculate mapping
  const handleMappingChange = (csvHeader: string, schemaKey: string) => {
    const updated = { ...columnMapping, [csvHeader]: schemaKey };
    setColumnMapping(updated);
    const validated = validateAndTransformRecords(rawRows, updated, currentSchema);
    setParsedRows(validated);
  };

  const handleProceedToPreview = () => {
    const validated = validateAndTransformRecords(rawRows, columnMapping, currentSchema);
    setParsedRows(validated);
    setImportStep('preview');
  };

  // Execute import into store
  const handleExecuteImport = () => {
    const validItems = parsedRows.filter(r => r.isValid).map(r => r.data);
    if (validItems.length === 0) {
      alert('No valid rows found to import. Please ensure all required fields are filled.');
      return;
    }

    let importedCount = 0;
    let updatedCount = 0;

    onUpdateStore(prev => {
      const next = { ...prev };

      if (selectedModule === 'students') {
        let currentStudents = [...prev.students];
        if (importMode === 'replace') {
          currentStudents = [];
        }

        validItems.forEach(item => {
          const existingIndex = currentStudents.findIndex(s => s.admissionNo === item.admissionNo);
          const fullStudent: Student = {
            id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            admissionNo: item.admissionNo || `TV-2026-${String(currentStudents.length + 101).padStart(4, '0')}`,
            studentId: item.studentId || `STU${currentStudents.length + 1001}`,
            rollNo: item.rollNo || '10A-01',
            firstName: item.firstName,
            lastName: item.lastName,
            dob: item.dob || '2011-01-01',
            gender: item.gender || 'Male',
            classGrade: item.classGrade || 'Grade 10',
            section: item.section || 'A',
            fatherName: item.fatherName || 'Guardian',
            parentPhone: item.parentPhone || item.fatherPhone || '9876543210',
            motherName: item.motherName || '',
            parentEmail: item.parentEmail || item.email || '',
            emergencyContact: item.emergencyContact || item.parentPhone || '9876543210',
            address: item.address || 'Bengaluru',
            city: prev.profile.city,
            state: prev.profile.state,
            pincode: prev.profile.pincode,
            bloodGroup: item.bloodGroup || 'O+',
            admissionDate: item.admissionDate || new Date().toISOString().split('T')[0],
            academicYear: prev.profile.academicYear,
            status: item.status || 'Active',
            commuteType: item.commuteType || (item.transportOpted ? 'Day Scholar (Bus)' : 'Day Scholar (Own Transport)'),
            transportOpted: item.transportOpted || false,
            busRoute: item.transportOpted ? 'Route 01' : undefined,
            busRouteNo: item.transportOpted ? (item.busRouteNo || 'Route 01') : undefined
          };

          if (existingIndex >= 0) {
            if (importMode === 'upsert') {
              currentStudents[existingIndex] = { ...currentStudents[existingIndex], ...fullStudent };
              updatedCount++;
            }
          } else {
            currentStudents.push(fullStudent);
            importedCount++;
          }
        });

        next.students = currentStudents;
      } else if (selectedModule === 'staff') {
        let currentStaff = [...prev.staff];
        if (importMode === 'replace') currentStaff = [];

        validItems.forEach(item => {
          const existingIndex = currentStaff.findIndex(s => s.empId === (item.empId || item.staffId));
          const fullStaff: TeacherStaff = {
            id: `stf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            empId: item.empId || item.staffId || `STF-2026-${String(currentStaff.length + 101).padStart(3, '0')}`,
            name: item.name || item.fullName || 'Staff Member',
            role: (item.role as UserRole) || 'Teacher',
            designation: item.designation || 'Teacher',
            department: item.department || 'Academics',
            phone: item.phone || '9876543210',
            email: item.email || 'staff@school.edu',
            qualification: item.qualification || 'B.Ed',
            joiningDate: item.joiningDate || new Date().toISOString().split('T')[0],
            salaryBasic: Number(item.salaryBasic) || Number(item.salary) || 45000,
            salaryHra: Number(item.salaryHra) || 12000,
            salaryAllowances: Number(item.salaryAllowances) || 8000,
            status: item.status || 'Active',
            assignedClasses: ['Grade 10-A'],
            assignedSubjects: ['Mathematics']
          };

          if (existingIndex >= 0) {
            if (importMode === 'upsert') {
              currentStaff[existingIndex] = { ...currentStaff[existingIndex], ...fullStaff };
              updatedCount++;
            }
          } else {
            currentStaff.push(fullStaff);
            importedCount++;
          }
        });

        next.staff = currentStaff;
      } else if (selectedModule === 'payments') {
        let currentPayments = [...prev.payments];
        if (importMode === 'replace') currentPayments = [];

        validItems.forEach(item => {
          const paid = Number(item.paidAmount) || Number(item.amount) || 25000;
          const fullPayment: FeePayment = {
            id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            receiptNo: item.receiptNo || `REC-2026-${String(currentPayments.length + 501).padStart(4, '0')}`,
            studentId: item.studentId || `STU-${item.admissionNo || '001'}`,
            admissionNo: item.admissionNo,
            studentName: item.studentName,
            classGrade: item.classGrade || 'Grade 10',
            section: item.section || 'A',
            feeHead: item.feeHead || 'Tuition & Development Fee',
            totalAmount: paid,
            discount: 0,
            fine: 0,
            paidAmount: paid,
            dueAmount: 0,
            date: item.date || item.paymentDate || new Date().toISOString().split('T')[0],
            paymentMode: item.paymentMode || 'UPI / QR',
            status: item.status || 'Paid',
            collectedBy: 'Manoj Kumar (Accountant)'
          };

          currentPayments.push(fullPayment);
          importedCount++;
        });

        next.payments = currentPayments;
      } else if (selectedModule === 'books') {
        let currentBooks = [...prev.books];
        if (importMode === 'replace') currentBooks = [];

        validItems.forEach(item => {
          const existingIndex = currentBooks.findIndex(b => b.isbn === item.isbn);
          const total = Number(item.totalCopies) || 10;
          const available = item.availableCopies !== undefined ? Number(item.availableCopies) : total;

          const fullBook: Book = {
            id: `book-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            isbn: item.isbn,
            title: item.title,
            author: item.author,
            category: item.category || 'General',
            publisher: item.publisher || 'NCERT',
            totalCopies: total,
            availableCopies: available,
            shelfLocation: item.shelfLocation || 'Rack A-01'
          };

          if (existingIndex >= 0) {
            if (importMode === 'upsert') {
              currentBooks[existingIndex] = { ...currentBooks[existingIndex], ...fullBook };
              updatedCount++;
            }
          } else {
            currentBooks.push(fullBook);
            importedCount++;
          }
        });

        next.books = currentBooks;
      } else if (selectedModule === 'inventory') {
        let currentInv = [...prev.inventory];
        if (importMode === 'replace') currentInv = [];

        validItems.forEach(item => {
          const existingIndex = currentInv.findIndex(i => i.itemCode === item.itemCode);
          const totalQty = Number(item.totalQuantity) || Number(item.quantity) || 1;

          const fullItem: InventoryItem = {
            id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            itemCode: item.itemCode,
            name: item.name,
            category: item.category || 'Computer Lab',
            totalQuantity: totalQty,
            availableQuantity: totalQty,
            unit: item.unit || 'Units',
            reorderLevel: 5,
            supplier: item.supplier || 'Dell Enterprise Solutions',
            lastRestockedDate: new Date().toISOString().split('T')[0]
          };

          if (existingIndex >= 0) {
            if (importMode === 'upsert') {
              currentInv[existingIndex] = { ...currentInv[existingIndex], ...fullItem };
              updatedCount++;
            }
          } else {
            currentInv.push(fullItem);
            importedCount++;
          }
        });

        next.inventory = currentInv;
      }

      return next;
    });

    setImportSuccessStats({ imported: importedCount, updated: updatedCount });
    setImportStep('success');
  };

  // Reset import flow
  const handleResetImport = () => {
    setImportStep('upload');
    setRawHeaders([]);
    setRawRows([]);
    setColumnMapping({});
    setParsedRows([]);
    setImportSuccessStats(null);
  };

  // Handle Export Action
  const handleExecuteExport = () => {
    const rawItems = getCollectionItems(selectedModule);
    let filteredItems = [...rawItems];

    if (exportFilterStatus !== 'All' && selectedModule === 'students') {
      filteredItems = filteredItems.filter(s => s.status === exportFilterStatus);
    }

    if (filteredItems.length === 0) {
      alert('No records matching the selected export filter.');
      return;
    }

    const timestamp = new Date().toISOString().split('T')[0];
    const fieldsToExport = selectedExportFields.length > 0 ? selectedExportFields : undefined;

    if (exportFormat === 'excel') {
      exportCollectionToExcel(
        selectedModule,
        filteredItems,
        fieldsToExport,
        `Teqverse_${currentSchema.id}_records_${timestamp}.xlsx`
      );
    } else if (exportFormat === 'csv') {
      const csvData = exportCollectionToCsv(
        selectedModule,
        filteredItems,
        fieldsToExport
      );
      triggerFileDownload(csvData, `Teqverse_${currentSchema.title.replace(/\s+/g, '_')}_${timestamp}.csv`, 'text/csv;charset=utf-8;');
    } else {
      const jsonData = JSON.stringify(filteredItems, null, 2);
      triggerFileDownload(jsonData, `Teqverse_${currentSchema.title.replace(/\s+/g, '_')}_${timestamp}.json`, 'application/json');
    }
  };

  // Template download helpers
  const handleDownloadCsvTemplate = (mod: ImportModule) => {
    const template = generateCsvTemplate(mod);
    triggerFileDownload(template, `Template_${MODULE_SCHEMAS[mod].singular.replace(/\s+/g, '_')}_Import.csv`, 'text/csv;charset=utf-8;');
  };

  const handleDownloadJsonTemplate = (mod: ImportModule) => {
    const template = generateJsonTemplate(mod);
    triggerFileDownload(template, `Template_${MODULE_SCHEMAS[mod].singular.replace(/\s+/g, '_')}_Import.json`, 'application/json');
  };

  const validCount = parsedRows.filter(r => r.isValid).length;
  const invalidCount = parsedRows.filter(r => !r.isValid).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full max-w-5xl bg-white dark:bg-[#031124] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] my-auto animate-in fade-in zoom-in-95 duration-150">
        
        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Data Import & Export Management Hub
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/10 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/30">
                  Required Fields Schema Engine
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bulk upload, spreadsheet migration, column mapping, and formatted CSV / JSON data extractions.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation & Module Selector */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#020b18] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              onClick={() => {
                setActiveTab('import');
                handleResetImport();
              }}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'import'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Wizard</span>
            </button>

            <button
              onClick={() => setActiveTab('export')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'export'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Engine</span>
            </button>

            <button
              onClick={() => setActiveTab('templates')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'templates'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Required Schemas & Templates</span>
            </button>
          </div>

          {/* Module Selector Chips */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">
              Select Module:
            </span>
            {(Object.keys(MODULE_SCHEMAS) as ImportModule[]).map(modKey => {
              const schema = MODULE_SCHEMAS[modKey];
              const count = getCollectionCount(modKey);
              const isSelected = selectedModule === modKey;

              return (
                <button
                  key={modKey}
                  onClick={() => {
                    setSelectedModule(modKey);
                    handleResetImport();
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    isSelected
                      ? 'bg-sky-500/15 dark:bg-sky-500/25 border-2 border-sky-500 text-sky-600 dark:text-sky-300'
                      : 'bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span>{schema.singular}</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Modal Main Body Scroll Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">

          {/* ========================================================
              TAB 1: IMPORT WIZARD
             ======================================================== */}
          {activeTab === 'import' && (
            <div className="space-y-6">
              {/* Stepper Header */}
              <div className="flex items-center justify-between max-w-2xl mx-auto mb-4">
                <div className={`flex items-center gap-2 ${importStep === 'upload' ? 'text-sky-500 font-bold' : 'text-slate-400'}`}>
                  <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs border border-current">1</span>
                  <span className="text-xs">Upload File</span>
                </div>
                <div className="w-12 h-px bg-slate-200 dark:bg-slate-800" />
                <div className={`flex items-center gap-2 ${importStep === 'mapping' ? 'text-sky-500 font-bold' : 'text-slate-400'}`}>
                  <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs border border-current">2</span>
                  <span className="text-xs">Column Mapping</span>
                </div>
                <div className="w-12 h-px bg-slate-200 dark:bg-slate-800" />
                <div className={`flex items-center gap-2 ${importStep === 'preview' ? 'text-sky-500 font-bold' : 'text-slate-400'}`}>
                  <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs border border-current">3</span>
                  <span className="text-xs">Validation & Review</span>
                </div>
                <div className="w-12 h-px bg-slate-200 dark:bg-slate-800" />
                <div className={`flex items-center gap-2 ${importStep === 'success' ? 'text-emerald-500 font-bold' : 'text-slate-400'}`}>
                  <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs border border-current">4</span>
                  <span className="text-xs">Import Complete</span>
                </div>
              </div>

              {/* STEP 1: Upload */}
              {importStep === 'upload' && (
                <div className="space-y-6">
                  <div className="bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 rounded-2xl p-4 flex items-start gap-3">
                    <Info className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-sky-950 dark:text-sky-200 leading-relaxed">
                      <div className="font-bold mb-1">
                        Importing into: {currentSchema.title} ({currentSchema.singular}s)
                      </div>
                      <div>
                        Ensure your file includes mandatory required fields: <span className="font-bold underline">{currentSchema.fields.filter(f => f.required).map(f => f.label).join(', ')}</span>.
                        Download the official sample template below if needed.
                      </div>
                    </div>
                  </div>

                  {/* Dropzone Container */}
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-400 rounded-3xl p-10 text-center transition-all bg-slate-50/50 dark:bg-slate-900/30 cursor-pointer group"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv, .json, text/csv, application/json"
                      onChange={handleFileUpload}
                      className="hidden"
                    />

                    <div className="w-16 h-16 rounded-3xl bg-sky-500/10 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto mb-4 group-hover:scale-110 transition-transform">
                      <Upload className="w-8 h-8" />
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                      Click or drag and drop CSV or JSON spreadsheet
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-4">
                      Supports comma-separated (.csv) files exported from Excel, Google Sheets, or other ERP systems.
                    </p>

                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 transition-all">
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>Browse Files</span>
                    </div>
                  </div>

                  {/* Quick Action to Download Template */}
                  <div className="flex items-center justify-between p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Need a pre-formatted {currentSchema.singular} template with required headers?
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Contains required headers, field types, and 2 sample valid records.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleDownloadCsvTemplate(selectedModule)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download CSV Template</span>
                      </button>
                      <button
                        onClick={() => handleDownloadJsonTemplate(selectedModule)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all cursor-pointer"
                      >
                        <FileCode className="w-3.5 h-3.5" />
                        <span>JSON Template</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: Column Mapping */}
              {importStep === 'mapping' && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <Sliders className="w-4 h-4 text-sky-500" />
                        Match File Columns to System Fields
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Detected <span className="font-bold text-sky-500">{rawHeaders.length} columns</span> and <span className="font-bold text-sky-500">{rawRows.length} rows</span>.
                        Review and adjust any column associations below.
                      </p>
                    </div>

                    <button
                      onClick={handleProceedToPreview}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-lg shadow-sky-600/25 transition-all cursor-pointer"
                    >
                      <span>Proceed to Preview ({rawRows.length} Rows)</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                    <div className="grid grid-cols-12 gap-4 px-4 py-2.5 bg-slate-50 dark:bg-slate-950 font-bold text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <div className="col-span-4">CSV / FILE HEADER</div>
                      <div className="col-span-4">MAPPED SCHEMA FIELD</div>
                      <div className="col-span-4">SAMPLE DETECTED VALUE (ROW 1)</div>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-80 overflow-y-auto">
                      {rawHeaders.map((header, idx) => {
                        const currentMappedKey = columnMapping[header] || '';
                        const sampleVal = rawRows[0]?.[header];

                        return (
                          <div key={idx} className="grid grid-cols-12 gap-4 px-4 py-3 items-center text-xs hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                            <div className="col-span-4 font-bold text-slate-900 dark:text-white flex items-center gap-2">
                              <span className="w-2 h-2 rounded-full bg-sky-400" />
                              <span>{header}</span>
                            </div>

                            <div className="col-span-4">
                              <select
                                value={currentMappedKey}
                                onChange={e => handleMappingChange(header, e.target.value)}
                                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-sky-500"
                              >
                                <option value="">-- Do Not Import (Ignore) --</option>
                                <optgroup label="Required Mandatory Fields">
                                  {currentSchema.fields
                                    .filter(f => f.required)
                                    .map(f => (
                                      <option key={f.key} value={f.key}>
                                        ★ {f.label} (Required)
                                      </option>
                                    ))}
                                </optgroup>
                                <optgroup label="Optional Fields">
                                  {currentSchema.fields
                                    .filter(f => !f.required)
                                    .map(f => (
                                      <option key={f.key} value={f.key}>
                                        {f.label}
                                      </option>
                                    ))}
                                </optgroup>
                              </select>
                            </div>

                            <div className="col-span-4 text-slate-500 dark:text-slate-400 truncate">
                              {sampleVal !== undefined && sampleVal !== '' ? (
                                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                                  {String(sampleVal)}
                                </span>
                              ) : (
                                <span className="italic text-slate-400">(Empty)</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: Validation Matrix & Preview */}
              {importStep === 'preview' && (
                <div className="space-y-5">
                  {/* Validation Summary Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{validCount} Valid Records</span>
                      </div>

                      {invalidCount > 0 && (
                        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 font-bold text-xs">
                          <AlertTriangle className="w-4 h-4" />
                          <span>{invalidCount} Incomplete (Missing Required Fields)</span>
                        </div>
                      )}
                    </div>

                    {/* Import Mode Selector */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Import Strategy:</span>
                      <select
                        value={importMode}
                        onChange={e => setImportMode(e.target.value as any)}
                        className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                      >
                        <option value="append">Append (Skip Existing IDs)</option>
                        <option value="upsert">Upsert (Overwrite Matching IDs)</option>
                        <option value="replace">Replace Entire Collection</option>
                      </select>
                    </div>
                  </div>

                  {/* Preview Table */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        Record Validation Matrix (First 50 Rows)
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Total Parsed: {parsedRows.length} Rows
                      </span>
                    </div>

                    <div className="overflow-x-auto max-h-80">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100/70 dark:bg-slate-900 text-slate-500 dark:text-slate-400 text-[11px] uppercase font-bold sticky top-0">
                          <tr>
                            <th className="p-3">#</th>
                            <th className="p-3">Status</th>
                            {currentSchema.fields.slice(0, 6).map(f => (
                              <th key={f.key} className="p-3">
                                {f.label} {f.required && <span className="text-rose-500">*</span>}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {parsedRows.slice(0, 50).map((row, idx) => (
                            <tr
                              key={idx}
                              className={
                                row.isValid
                                  ? 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                                  : 'bg-rose-50/40 dark:bg-rose-950/20 hover:bg-rose-50/70 dark:hover:bg-rose-950/40'
                              }
                            >
                              <td className="p-3 font-mono text-slate-400">{row.index}</td>
                              <td className="p-3">
                                {row.isValid ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-[10px]">
                                    <Check className="w-3 h-3" /> Valid
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 font-bold text-[10px]" title={row.missingRequiredFields.join(', ')}>
                                    <AlertTriangle className="w-3 h-3" /> Missing: {row.missingRequiredFields.join(', ')}
                                  </span>
                                )}
                              </td>
                              {currentSchema.fields.slice(0, 6).map(f => (
                                <td key={f.key} className="p-3 text-slate-800 dark:text-slate-200">
                                  {row.data[f.key] !== undefined && row.data[f.key] !== '' ? (
                                    String(row.data[f.key])
                                  ) : (
                                    <span className="text-slate-300 dark:text-slate-600 italic">-</span>
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Actions Footer */}
                  <div className="flex items-center justify-between pt-2">
                    <button
                      onClick={() => setImportStep('mapping')}
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-all cursor-pointer"
                    >
                      Back to Column Mapping
                    </button>

                    <button
                      onClick={handleExecuteImport}
                      disabled={validCount === 0}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg shadow-sky-600/25 transition-all cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Commit Import ({validCount} Valid Records)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 4: Success Message */}
              {importStep === 'success' && (
                <div className="text-center py-12 space-y-4 max-w-md mx-auto">
                  <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>

                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    Bulk Import Completed Successfully!
                  </h3>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Successfully imported <span className="font-bold text-emerald-500">{importSuccessStats?.imported || 0} new records</span> and updated <span className="font-bold text-sky-500">{importSuccessStats?.updated || 0} existing entries</span> in the persistent SchoolStore.
                  </p>

                  <div className="pt-4 flex items-center justify-center gap-3">
                    <button
                      onClick={handleResetImport}
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-all cursor-pointer"
                    >
                      Import Another File
                    </button>

                    <button
                      onClick={onClose}
                      className="px-6 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 transition-all cursor-pointer"
                    >
                      Done & Close
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================
              TAB 2: EXPORT ENGINE
             ======================================================== */}
          {activeTab === 'export' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Download className="w-4 h-4 text-sky-500" />
                      Export {currentSchema.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Total available records in store: <span className="font-bold text-sky-500">{getCollectionCount(selectedModule)} items</span>.
                    </p>
                  </div>

                  {/* Format Switcher */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Format:</span>
                    <div className="flex p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setExportFormat('excel')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          exportFormat === 'excel'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        Excel (.xlsx)
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportFormat('csv')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          exportFormat === 'csv'
                            ? 'bg-sky-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        CSV (.csv)
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportFormat('json')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          exportFormat === 'json'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        JSON
                      </button>
                    </div>
                  </div>
                </div>

                {/* Filters */}
                {selectedModule === 'students' && (
                  <div className="flex items-center gap-3 pt-2">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Filter By Status:</span>
                    <select
                      value={exportFilterStatus}
                      onChange={e => setExportFilterStatus(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      <option value="All">All Scholars (Active, Inactive, Alumni)</option>
                      <option value="Active">Active Enrolled Only</option>
                      <option value="Inactive">Inactive / Suspended Only</option>
                      <option value="Graduated">Graduated / Alumni Only</option>
                    </select>
                  </div>
                )}

                {/* Field Selection Checklist */}
                <div className="pt-2">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Select Columns / Fields to Export:
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setSelectedExportFields(currentSchema.fields.map(f => f.key))}
                        className="text-[11px] text-sky-500 hover:underline font-semibold cursor-pointer"
                      >
                        Select All
                      </button>
                      <span className="text-slate-300 dark:text-slate-700">•</span>
                      <button
                        onClick={() => setSelectedExportFields(currentSchema.fields.filter(f => f.required).map(f => f.key))}
                        className="text-[11px] text-sky-500 hover:underline font-semibold cursor-pointer"
                      >
                        Required Only
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    {currentSchema.fields.map(field => {
                      const isChecked = selectedExportFields.length === 0 || selectedExportFields.includes(field.key);

                      return (
                        <label
                          key={field.key}
                          className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={e => {
                              if (selectedExportFields.length === 0) {
                                const allKeys = currentSchema.fields.map(f => f.key);
                                setSelectedExportFields(allKeys.filter(k => k !== field.key));
                              } else if (e.target.checked) {
                                setSelectedExportFields([...selectedExportFields, field.key]);
                              } else {
                                setSelectedExportFields(selectedExportFields.filter(k => k !== field.key));
                              }
                            }}
                            className="rounded text-sky-600 focus:ring-sky-500"
                          />
                          <span className={field.required ? 'font-bold' : ''}>
                            {field.label} {field.required && <span className="text-rose-500">*</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Download Trigger Button */}
                <div className="pt-4 flex justify-end">
                  <button
                    onClick={handleExecuteExport}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-bold text-xs shadow-lg shadow-sky-600/25 transition-all cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download {exportFormat.toUpperCase()} File</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================
              TAB 3: REQUIRED SCHEMAS & TEMPLATES
             ======================================================== */}
          {activeTab === 'templates' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-sky-500" />
                    {currentSchema.title} Specification & Schema
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Mandatory vs optional field specifications, accepted formats, aliases, and ready-to-use CSV templates.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleDownloadCsvTemplate(selectedModule)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-md shadow-sky-600/20 transition-all cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download CSV Template</span>
                  </button>
                  <button
                    onClick={() => handleDownloadJsonTemplate(selectedModule)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all cursor-pointer"
                  >
                    <FileCode className="w-3.5 h-3.5" />
                    <span>JSON Template</span>
                  </button>
                </div>
              </div>

              {/* Fields Table */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-[11px] uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3.5">Field Name</th>
                      <th className="p-3.5">Key (Code)</th>
                      <th className="p-3.5">Requirement</th>
                      <th className="p-3.5">Data Type</th>
                      <th className="p-3.5">Sample Value</th>
                      <th className="p-3.5">Description & Aliases</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {currentSchema.fields.map((f, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="p-3.5 font-bold text-slate-900 dark:text-white">
                          {f.label}
                        </td>
                        <td className="p-3.5 font-mono text-[11px] text-sky-600 dark:text-sky-400 font-semibold">
                          {f.key}
                        </td>
                        <td className="p-3.5">
                          {f.required ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold text-[10px]">
                              ★ Required
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-medium text-[10px]">
                              Optional
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 capitalize text-slate-600 dark:text-slate-400">
                          {f.type} {f.enumValues && `(${f.enumValues.join(', ')})`}
                        </td>
                        <td className="p-3.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          {String(f.sampleValue)}
                        </td>
                        <td className="p-3.5 text-slate-500 dark:text-slate-400">
                          <div>{f.description}</div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                            Aliases: {f.aliases.slice(0, 4).join(', ')}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>

      </div>
    </div>
  );
};
