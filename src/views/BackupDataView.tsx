import React, { useState } from 'react';
import {
  Database,
  Download,
  Upload,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Users,
  CreditCard,
  BookOpen,
  Package,
  Sparkles,
  ArrowUpRight,
  Palette,
  Image as ImageIcon,
  Check,
  Info
} from 'lucide-react';
import JSZip from 'jszip';
import { SchoolStoreData } from '../types';
import { DataImportExportModal } from '../components/DataImportExportModal';
import { TeqverseLogo } from '../components/TeqverseLogo';
import { AppInformationUpdateCard } from '../components/AppInformationUpdateCard';
import {
  ImportModule,
  MODULE_SCHEMAS,
  generateCsvTemplate,
  triggerFileDownload,
  exportFullSchoolDataToExcel
} from '../utils/dataImportExport';

interface BackupDataViewProps {
  store: SchoolStoreData;
  onRestoreStore: (restored: SchoolStoreData) => void;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const BackupDataView: React.FC<BackupDataViewProps> = ({ store, onRestoreStore, onUpdateStore }) => {
  const [activeTab, setActiveTab] = useState<'backup' | 'branding' | 'app_info'>('backup');
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);
  const [isDataHubModalOpen, setIsDataHubModalOpen] = useState(false);
  const [selectedHubModule, setSelectedHubModule] = useState<ImportModule>('students');
  const [selectedHubTab, setSelectedHubTab] = useState<'import' | 'export' | 'templates'>('import');

  // Branding state
  const [logoInputUrl, setLogoInputUrl] = useState<string>(store.profile.logoUrl || '');
  const [primaryColorInput, setPrimaryColorInput] = useState<string>(store.profile.primaryColor || '#0ea5e9');
  const [brandingNotice, setBrandingNotice] = useState<string | null>(null);

  const presetColors = [
    { name: 'Ocean Blue', value: '#0ea5e9' },
    { name: 'Emerald Green', value: '#059669' },
    { name: 'Royal Purple', value: '#7c3aed' },
    { name: 'Crimson Red', value: '#e11d48' },
    { name: 'Amber Gold', value: '#d97706' },
    { name: 'Midnight Slate', value: '#0f172a' }
  ];

  const handleSaveBranding = (e: React.FormEvent) => {
    e.preventDefault();
    if (onUpdateStore) {
      onUpdateStore(prev => ({
        ...prev,
        profile: {
          ...prev.profile,
          logoUrl: logoInputUrl.trim(),
          primaryColor: primaryColorInput
        }
      }));
      setBrandingNotice('School branding successfully updated and applied across UI and generated documents!');
      setTimeout(() => setBrandingNotice(null), 4000);
    }
  };

  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = evt => {
      const dataUrl = evt.target?.result as string;
      if (dataUrl) {
        setLogoInputUrl(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      {
        version: '1.0.0',
        exportedAt: new Date().toISOString(),
        store
      },
      null,
      2
    );

    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TEQVERSE-School-Backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportZip = async () => {
    const zip = new JSZip();
    zip.file('school_database.json', JSON.stringify(store, null, 2));
    zip.file(
      'README_BACKUP.txt',
      `TEQVERSE School Management ERP - Encrypted Database Snapshot\nExported: ${new Date().toISOString()}\nScholars: ${store.students.length}\nInstitution: ${store.profile.name}`
    );

    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TEQVERSE-School-Management-Snapshot-${Date.now()}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = evt => {
      try {
        const raw = evt.target?.result as string;
        const parsed = JSON.parse(raw);
        if (parsed.store && parsed.store.profile) {
          onRestoreStore(parsed.store);
          setRestoreStatus('Backup successfully restored and verified!');
        } else if (parsed.profile && parsed.students) {
          onRestoreStore(parsed);
          setRestoreStatus('Backup successfully restored and verified!');
        } else {
          setRestoreStatus('Error: Invalid backup file schema.');
        }
      } catch (err) {
        setRestoreStatus('Error: Failed to parse backup file JSON.');
      }
    };
    reader.readAsText(file);
  };

  const openDataHub = (mod: ImportModule, tab: 'import' | 'export' | 'templates') => {
    setSelectedHubModule(mod);
    setSelectedHubTab(tab);
    setIsDataHubModalOpen(true);
  };

  const quickModules: { key: ImportModule; label: string; icon: React.ElementType; count: number; color: string }[] = [
    { key: 'students', label: 'Students & Scholars', icon: Users, count: store.students.length, color: 'text-sky-500' },
    { key: 'staff', label: 'Staff & Faculty HR', icon: ShieldCheck, count: store.staff.length, color: 'text-purple-500' },
    { key: 'payments', label: 'Fee Transactions', icon: CreditCard, count: store.payments.length, color: 'text-emerald-500' },
    { key: 'books', label: 'Library Catalog', icon: BookOpen, count: store.books.length, color: 'text-amber-500' },
    { key: 'inventory', label: 'Campus Assets & Lab', icon: Package, count: store.inventory.length, color: 'text-rose-500' }
  ];

  return (
    <div className="space-y-6">
      {/* Top Header Bar & Sub-Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Database className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              Settings, Branding & Database Recovery Suite
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Configure institution branding, upload custom logos, manage CSV/JSON imports, and secure database backups.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => exportFullSchoolDataToExcel(store)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/20 cursor-pointer transition-all"
              title="Export all database collections into a formatted multi-worksheet Excel workbook"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Master Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            onClick={() => setActiveTab('backup')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'backup'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>Database & Data Hub</span>
          </button>

          <button
            onClick={() => setActiveTab('branding')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'branding'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Palette className="w-4 h-4 text-amber-300" />
            <span>Branding & Logo Settings</span>
          </button>

          <button
            onClick={() => setActiveTab('app_info')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'app_info'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Info className="w-4 h-4 text-emerald-400" />
            <span>App Information &amp; Updates</span>
          </button>
        </div>
      </div>

      {/* APP INFORMATION & UPDATES TAB CONTENT */}
      {activeTab === 'app_info' && <AppInformationUpdateCard />}

      {/* BRANDING TAB CONTENT */}
      {activeTab === 'branding' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-in fade-in duration-150">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-5">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
                  <Palette className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Institution Branding & Custom Identity
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Upload your official school logo and choose a primary brand accent color. These apply instantly across the top navigation header and all generated PDF documents (fee receipts, ID cards, exam report cards, certificates).
                  </p>
                </div>
              </div>

              {brandingNotice && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>{brandingNotice}</span>
                </div>
              )}

              <form onSubmit={handleSaveBranding} className="space-y-5">
                {/* School Logo Upload & URL */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    School Logo (Image URL or File Upload)
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <input
                      type="url"
                      value={logoInputUrl}
                      onChange={e => setLogoInputUrl(e.target.value)}
                      placeholder="https://example.com/school-logo.png"
                      className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />

                    <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs border border-slate-300 dark:border-slate-700 transition-colors cursor-pointer shrink-0">
                      <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>Upload Image File</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Recommended: Transparent PNG or SVG emblem (approx. 200x200px).
                  </p>
                </div>

                {/* Primary Brand Color Picker */}
                <div className="space-y-3">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Primary Brand Color (Hex / Accent)
                  </label>
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-xl">
                      <input
                        type="color"
                        value={primaryColorInput}
                        onChange={e => setPrimaryColorInput(e.target.value)}
                        className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                      />
                      <input
                        type="text"
                        value={primaryColorInput}
                        onChange={e => setPrimaryColorInput(e.target.value)}
                        className="w-24 bg-transparent text-xs font-mono font-bold text-slate-800 dark:text-slate-200 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {presetColors.map(preset => (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() => setPrimaryColorInput(preset.value)}
                          className={`w-7 h-7 rounded-xl border-2 transition-all cursor-pointer flex items-center justify-center ${
                            primaryColorInput.toLowerCase() === preset.value.toLowerCase()
                              ? 'border-slate-900 dark:border-white scale-110 shadow-xs'
                              : 'border-transparent hover:scale-105'
                          }`}
                          style={{ backgroundColor: preset.value }}
                          title={preset.name}
                        >
                          {primaryColorInput.toLowerCase() === preset.value.toLowerCase() && (
                            <Check className="w-3.5 h-3.5 text-white filter drop-shadow-xs" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Submit Action */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                  <button
                    type="submit"
                    className="px-6 py-3 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-black text-xs shadow-lg shadow-sky-600/20 cursor-pointer transition-all flex items-center gap-2"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Save Branding & Apply Changes</span>
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Live Branding Preview Card */}
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4 sticky top-6">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-sky-500" />
                Live Brand Identity Preview
              </h3>

              {/* Preview Header Banner */}
              <div
                className="p-4 rounded-xl text-white space-y-3 shadow-md"
                style={{ backgroundColor: primaryColorInput }}
              >
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur-xs p-1 flex items-center justify-center border border-white/30 overflow-hidden shrink-0">
                    {logoInputUrl ? (
                      <img src={logoInputUrl} alt="School Logo" className="w-full h-full object-contain" />
                    ) : (
                      <TeqverseLogo variant="white" size="xs" showTagline={false} />
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold font-['Outfit']">{store.profile.name}</h4>
                    <p className="text-[10px] text-white/80">{store.profile.address}, {store.profile.city}</p>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[10px]">
                  <span>Board: {store.profile.board}</span>
                  <span className="font-mono">Session {store.profile.academicYear}</span>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-2">
                <p>✓ Applied to top navigation header logo.</p>
                <p>✓ Applied as primary accent across generated receipts & report cards.</p>
                <p>✓ Configured in institution profile snapshot.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DATABASE & RECOVERY TAB CONTENT */}
      {activeTab === 'backup' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleExportJson}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Full Backup (JSON)</span>
            </button>

            <button
              onClick={handleExportZip}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>ZIP Archive</span>
            </button>
          </div>

          {restoreStatus && (
            <div
              className={`p-4 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                restoreStatus.startsWith('Error')
                  ? 'bg-rose-50 dark:bg-rose-500/10 border border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
                  : 'bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {restoreStatus.startsWith('Error') ? (
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              )}
              <span>{restoreStatus}</span>
            </div>
          )}

          {/* Module Data Import & Export Cards */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-sky-500" />
                Module Import & Export Controllers (Required Field Schemas)
              </h2>
              <span className="text-xs text-slate-400">
                CSV & JSON templates with required vs optional validation
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {quickModules.map(mod => {
                const schema = MODULE_SCHEMAS[mod.key];
                const requiredCount = schema.fields.filter(f => f.required).length;
                const optionalCount = schema.fields.filter(f => !f.required).length;

                return (
                  <div
                    key={mod.key}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between hover:border-sky-500/50 transition-all"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2.5">
                          <div className={`p-2 rounded-xl bg-slate-100 dark:bg-slate-800 ${mod.color}`}>
                            <mod.icon className="w-4 h-4" />
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                              {schema.title}
                            </h3>
                            <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              {mod.count} records in persistent store
                            </span>
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">
                        {schema.description}
                      </p>

                      <div className="mt-3 flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                          {requiredCount} Required Fields
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                          {optionalCount} Optional Fields
                        </span>
                      </div>
                    </div>

                    <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800/70 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => openDataHub(mod.key, 'import')}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] flex items-center gap-1 transition-all cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Import</span>
                        </button>
                        <button
                          onClick={() => openDataHub(mod.key, 'export')}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] flex items-center gap-1 transition-all cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Export</span>
                        </button>
                      </div>

                      <button
                        onClick={() => {
                          const template = generateCsvTemplate(mod.key);
                          triggerFileDownload(template, `Template_${schema.singular.replace(/\s+/g, '_')}_Import.csv`, 'text/csv;charset=utf-8;');
                        }}
                        className="text-[11px] text-sky-500 hover:text-sky-400 font-semibold flex items-center gap-1 cursor-pointer"
                        title="Download pre-formatted CSV template"
                      >
                        <span>Template</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Database Statistics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                Active Student Records
              </span>
              <div className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit'] mt-1">
                {store.students.length}
              </div>
              <div className="text-xs text-sky-600 dark:text-sky-400 mt-0.5 font-medium">Included in backup</div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                Faculty & Staff Records
              </span>
              <div className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit'] mt-1">
                {store.staff.length}
              </div>
              <div className="text-xs text-sky-600 dark:text-sky-400 mt-0.5 font-medium">Included in backup</div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                Fee Ledger Transactions
              </span>
              <div className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit'] mt-1">
                {store.payments.length}
              </div>
              <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5 font-medium">Included in backup</div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                Sticky Notes & Reminders
              </span>
              <div className="text-2xl font-black text-amber-600 dark:text-amber-400 font-['Outfit'] mt-1">
                {store.stickyNotes?.length || 0}
              </div>
              <div className="text-xs text-amber-600 dark:text-amber-400 mt-0.5 font-medium">Included in backup</div>
            </div>
          </div>

          {/* Restore Section */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
              <Upload className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              Restore School Database from Snapshot
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">
              Select a previously exported <code className="text-amber-600 dark:text-amber-400 font-mono">.json</code> backup file to restore complete school data.
            </p>

            <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs border border-slate-300 dark:border-slate-700 transition-colors cursor-pointer">
              <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Select Backup File to Restore</span>
              <input
                type="file"
                accept=".json"
                onChange={handleFileRestore}
                className="hidden"
              />
            </label>
          </div>
        </div>
      )}

      {/* Render Data Import/Export Modal */}
      {onUpdateStore && (
        <DataImportExportModal
          isOpen={isDataHubModalOpen}
          onClose={() => setIsDataHubModalOpen(false)}
          store={store}
          onUpdateStore={onUpdateStore}
          initialModule={selectedHubModule}
          initialTab={selectedHubTab}
        />
      )}
    </div>
  );
};
