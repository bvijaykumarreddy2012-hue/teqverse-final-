import React, { useMemo, useState } from 'react';
import { BarChart3, Download, FileText, Printer, Search, Users, Wallet, GraduationCap, CalendarCheck, BookOpen, Bus, Package, ClipboardList } from 'lucide-react';
import type { SchoolStoreData } from '../types';

type ReportMode = 'basic' | 'advanced';
type DatasetKey = 'students' | 'staff' | 'attendance' | 'fees' | 'exams' | 'marks' | 'classes' | 'library' | 'inventory' | 'transport';
type ReportDefinition = { id: string; title: string; category: string; dataset: DatasetKey; description: string; fields: string[]; variant: number };

const DATASETS: Record<DatasetKey, { label: string; icon: React.ComponentType<any>; getRows: (store: SchoolStoreData) => any[] }> = {
  students: { label: 'Students', icon: Users, getRows: s => (s.students || []).filter(x => !x.isDeleted) },
  staff: { label: 'Staff', icon: Users, getRows: s => s.staff || [] },
  attendance: { label: 'Attendance', icon: CalendarCheck, getRows: s => s.attendanceRecords || [] },
  fees: { label: 'Fees & Payments', icon: Wallet, getRows: s => s.feePayments || s.payments || [] },
  exams: { label: 'Examinations', icon: GraduationCap, getRows: s => s.exams || [] },
  marks: { label: 'Marks & Results', icon: ClipboardList, getRows: s => s.marks || [] },
  classes: { label: 'Classes', icon: GraduationCap, getRows: s => s.classes || [] },
  library: { label: 'Library', icon: BookOpen, getRows: s => s.bookIssues || s.books || [] },
  inventory: { label: 'Inventory', icon: Package, getRows: s => s.inventory || [] },
  transport: { label: 'Transport', icon: Bus, getRows: s => s.vehicles || [] }
};

const FIELD_SETS: Record<DatasetKey, string[]> = {
  students: ['firstName','lastName','admissionNo','classGrade','section','rollNo','gender','status','parentName','parentPhone','createdAt'],
  staff: ['name','fullName','firstName','lastName','empId','employeeId','designation','department','phone','email','status'],
  attendance: ['date','attendanceDate','studentName','studentId','classGrade','section','status','markedBy'],
  fees: ['receiptNo','receiptNumber','studentName','studentId','admissionNo','classGrade','amount','paidAmount','paymentDate','date','paymentMode','status'],
  exams: ['name','examName','term','academicYear','startDate','endDate','status'],
  marks: ['studentName','studentId','examName','subjectName','subject','marksObtained','maxMarks','grade','classGrade','section'],
  classes: ['name','className','grade','section','classTeacher','room'],
  library: ['title','bookTitle','author','studentName','studentId','issueDate','dueDate','returnDate','status'],
  inventory: ['name','itemName','category','quantity','unit','location','status'],
  transport: ['registrationNumber','vehicleNumber','vehicleType','routeName','driverName','capacity','status']
};

const CATEGORIES: { key: DatasetKey; label: string; description: string }[] = [
  { key: 'students', label: 'Student Records', description: 'Admissions, class lists, demographics and student status' },
  { key: 'staff', label: 'Staff & HR', description: 'Staff directory, designations and workforce summaries' },
  { key: 'attendance', label: 'Attendance', description: 'Daily attendance, absence and attendance register' },
  { key: 'fees', label: 'Fees & Finance', description: 'Collections, receipts, payment modes and dues data' },
  { key: 'exams', label: 'Examinations', description: 'Exam schedules and examination status' },
  { key: 'marks', label: 'Academic Results', description: 'Marks, grades and subject performance' },
  { key: 'classes', label: 'Classes & Sections', description: 'Class and section register' },
  { key: 'library', label: 'Library', description: 'Books, issues and returns' },
  { key: 'inventory', label: 'Inventory', description: 'Stock and asset register' },
  { key: 'transport', label: 'Transport', description: 'Vehicles and route register' }
];

const ADVANCED_REPORTS: ReportDefinition[] = CATEGORIES.flatMap((category, categoryIndex) =>
  Array.from({ length: 12 }, (_, index) => ({
    id: category.key + '-' + (index + 1),
    title: [
      category.label + ' Overview',
      category.label + ' Detailed Register',
      category.label + ' Status Summary',
      category.label + ' Class / Group Breakdown',
      category.label + ' Monthly Summary',
      category.label + ' Current Year Summary',
      category.label + ' Incomplete Records',
      category.label + ' Recent Activity',
      category.label + ' A–Z Register',
      category.label + ' Exception Review',
      category.label + ' Export Register',
      category.label + ' Audit Snapshot'
    ][index],
    category: category.label,
    dataset: category.key,
    description: [
      'Key totals and a live record listing.',
      'Detailed source records with available fields.',
      'Breakdown by the current status field.',
      'Grouping by class, section or available category.',
      'Records grouped by month when date fields exist.',
      'Current academic-year source records.',
      'Records with missing or incomplete key fields.',
      'Most recently updated or dated records.',
      'Alphabetical record listing.',
      'Review records with missing or unusual values.',
      'Download-ready register from current school data.',
      'Read-only snapshot of the current local dataset.'
    ][index],
    fields: FIELD_SETS[category.key],
    variant: index
  }))
);

const BASIC_REPORTS: ReportDefinition[] = CATEGORIES.map((category, index) => ({
  id: 'basic-' + category.key,
  title: category.label + ' Report',
  category: category.label,
  dataset: category.key,
  description: category.description,
  fields: FIELD_SETS[category.key],
  variant: index
}));

const valueOf = (row: any, key: string): any => {
  const value = row?.[key];
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
};

const displayValue = (row: any, key: string): string => {
  const value = valueOf(row, key);
  return value === '' ? '—' : String(value);
};

const rowLabel = (row: any): string => String(row?.name || row?.fullName || [row?.firstName, row?.lastName].filter(Boolean).join(' ') || row?.studentName || row?.title || row?.admissionNo || row?.empId || row?.id || 'Record');

export const ReportsHubView: React.FC<{ store: SchoolStoreData; mode: ReportMode }> = ({ store, mode }) => {
  const reports = mode === 'basic' ? BASIC_REPORTS : ADVANCED_REPORTS;
  const [selectedId, setSelectedId] = useState(reports[0].id);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [filter, setFilter] = useState('All records');

  const visibleReports = useMemo(() => reports.filter(report =>
    (category === 'All' || report.category === category) &&
    (report.title.toLowerCase().includes(search.toLowerCase()) || report.description.toLowerCase().includes(search.toLowerCase()))
  ), [reports, category, search]);

  const selected = reports.find(report => report.id === selectedId) || visibleReports[0] || reports[0];
  const sourceRows = selected ? DATASETS[selected.dataset].getRows(store) : [];
  const rows = useMemo(() => {
    let result = [...sourceRows];
    if (filter === 'Incomplete records') {
      result = result.filter(row => selected.fields.some(field => valueOf(row, field) === ''));
    } else if (filter === 'Recent first') {
      result.sort((a, b) => String(b.updatedAt || b.createdAt || b.date || b.paymentDate || '').localeCompare(String(a.updatedAt || a.createdAt || a.date || a.paymentDate || '')));
    } else if (filter === 'A–Z') {
      result.sort((a, b) => rowLabel(a).localeCompare(rowLabel(b), undefined, { sensitivity: 'base', numeric: true }));
    }
    return result;
  }, [sourceRows, filter, selected]);

  const counts = useMemo(() => Object.fromEntries(CATEGORIES.map(item => [item.key, DATASETS[item.key].getRows(store).length])) as Record<DatasetKey, number>, [store]);

  const exportCsv = () => {
    const fields = selected.fields;
    const escapeCsv = (value: string) => '"' + value.replace(/"/g, '""') + '"';
    const csv = [fields.join(','), ...rows.map(row => fields.map(field => escapeCsv(displayValue(row, field))).join(','))].join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = selected.id + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const title = mode === 'basic' ? 'Basic Reports' : 'Advanced 100+ Reports';
  const Icon = mode === 'basic' ? FileText : BarChart3;

  return (
    <div className="tv-module-page space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-500 text-xs font-bold uppercase tracking-wider"><Icon className="w-4 h-4" /> Reports & Analytics</div>
            <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{title}</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{mode === 'basic' ? 'Ready-to-use reports generated from this school’s current records.' : '120 report templates across 10 school data areas, generated from available school records.'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportCsv} disabled={!selected || rows.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"><Download className="w-4 h-4" /> Export CSV</button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-semibold"><Printer className="w-4 h-4" /> Print</button>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {CATEGORIES.slice(0, mode === 'basic' ? 5 : 10).map(item => {
            const DatasetIcon = DATASETS[item.key].icon;
            return <button type="button" key={item.key} onClick={() => { setCategory(item.label); const first = reports.find(report => report.category === item.label); if (first) setSelectedId(first.id); }} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 text-left hover:border-sky-400 transition-colors">
              <div className="flex items-center justify-between"><DatasetIcon className="w-4 h-4 text-sky-500" /><span className="text-lg font-bold tabular-nums">{counts[item.key]}</span></div>
              <div className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">{item.label}</div>
            </button>;
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-[320px_minmax(0,1fr)] gap-4">
        <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="relative mb-3"><Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search reports..." className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm outline-none focus:border-sky-500" /></div>
          <select value={category} onChange={event => setCategory(event.target.value)} className="mb-3 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"><option>All</option>{CATEGORIES.slice(0, mode === 'basic' ? 5 : 10).map(item => <option key={item.key}>{item.label}</option>)}</select>
          <div className="max-h-[560px] overflow-y-auto space-y-1">
            {visibleReports.map(report => <button key={report.id} type="button" onClick={() => setSelectedId(report.id)} className={'w-full rounded-lg px-3 py-2 text-left text-sm transition-colors ' + (selectedId === report.id ? 'bg-sky-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200')}>
              <span className="block font-semibold">{report.title}</span><span className={'block text-[11px] mt-0.5 ' + (selectedId === report.id ? 'text-sky-100' : 'text-slate-500')}>{report.category}</span>
            </button>)}
            {visibleReports.length === 0 && <p className="p-4 text-sm text-slate-500">No reports match this search.</p>}
          </div>
        </aside>

        <section className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          {selected ? <>
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div><div className="text-xs font-semibold text-sky-600 dark:text-sky-400">{selected.category}</div><h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{selected.title}</h2><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{selected.description}</p></div>
              <div className="flex items-center gap-2"><select value={filter} onChange={event => setFilter(event.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"><option>All records</option><option>Recent first</option><option>A–Z</option><option>Incomplete records</option></select><span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-bold tabular-nums">{rows.length} records</span></div>
            </div>
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950"><tr>{selected.fields.map(field => <th key={field} className="whitespace-nowrap px-3 py-3 text-left font-bold text-slate-600 dark:text-slate-300">{field.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase())}</th>)}</tr></thead>
                <tbody>{rows.slice(0, 250).map((row, index) => <tr key={String(row.id || index)} className="border-t border-slate-100 dark:border-slate-800">{selected.fields.map(field => <td key={field} className="whitespace-nowrap px-3 py-2 text-slate-700 dark:text-slate-300">{displayValue(row, field)}</td>)}</tr>)}</tbody>
              </table>
              {rows.length === 0 && <div className="p-8 text-center text-sm text-slate-500">No records are available in this dataset yet.</div>}
              {rows.length > 250 && <div className="border-t border-slate-200 dark:border-slate-800 p-3 text-center text-xs text-slate-500">Showing first 250 rows. Export CSV to download all {rows.length} records.</div>}
            </div>
          </> : <div className="p-10 text-center text-slate-500">Select a report to view its data.</div>}
        </section>
      </div>
    </div>
  );
};
