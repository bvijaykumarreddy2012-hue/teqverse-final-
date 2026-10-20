import React, { useState, useRef, useEffect } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  ChevronDown,
  CheckCircle2,
  Sliders,
  Loader2,
  Table,
  Check
} from 'lucide-react';
import {
  ImportModule,
  MODULE_SCHEMAS,
  exportCollectionToExcel,
  exportCollectionToCsv,
  generateCsvTemplate,
  triggerFileDownload
} from '../utils/dataImportExport';

interface ExportDataDropdownProps {
  module: ImportModule;
  items: any[];
  allCount?: number;
  filteredCount?: number;
  label?: string;
  className?: string;
  variant?: 'primary' | 'secondary' | 'compact';
  onOpenAdvancedExport?: () => void;
}

export const ExportDataDropdown: React.FC<ExportDataDropdownProps> = ({
  module,
  items,
  allCount,
  filteredCount,
  label = 'Export Data',
  className = '',
  variant = 'primary',
  onOpenAdvancedExport
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isExporting, setIsExporting] = useState<'excel' | 'csv' | null>(null);
  const [justExported, setJustExported] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const schema = MODULE_SCHEMAS[module];
  const count = items.length;
  const isFiltered = filteredCount !== undefined && allCount !== undefined && filteredCount < allCount;

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleExportExcel = () => {
    if (items.length === 0) {
      alert(`No ${schema?.title || 'records'} available to export.`);
      return;
    }

    setIsExporting('excel');
    setTimeout(() => {
      try {
        const dateStr = new Date().toISOString().split('T')[0];
        const filename = `TEQVERSE_${schema.id}_${isFiltered ? 'filtered_' : ''}${dateStr}.xlsx`;
        exportCollectionToExcel(module, items, undefined, filename);
        setJustExported('excel');
        setTimeout(() => setJustExported(null), 2500);
      } catch (err) {
        console.error('Failed to export Excel:', err);
      } finally {
        setIsExporting(null);
        setIsOpen(false);
      }
    }, 200);
  };

  const handleExportCsv = () => {
    if (items.length === 0) {
      alert(`No ${schema?.title || 'records'} available to export.`);
      return;
    }

    setIsExporting('csv');
    setTimeout(() => {
      try {
        const dateStr = new Date().toISOString().split('T')[0];
        const filename = `TEQVERSE_${schema.id}_${isFiltered ? 'filtered_' : ''}${dateStr}.csv`;
        exportCollectionToCsv(module, items, undefined, filename);
        setJustExported('csv');
        setTimeout(() => setJustExported(null), 2500);
      } catch (err) {
        console.error('Failed to export CSV:', err);
      } finally {
        setIsExporting(null);
        setIsOpen(false);
      }
    }, 200);
  };

  const handleDownloadTemplate = () => {
    try {
      const templateCsv = generateCsvTemplate(module);
      const filename = `TEQVERSE_${schema?.id || module}_Import_Template.csv`;
      triggerFileDownload('\uFEFF' + templateCsv, filename, 'text/csv;charset=utf-8;');
      setIsOpen(false);
    } catch (err) {
      console.error('Failed to download template:', err);
    }
  };

  // Button styling based on variant
  const getButtonClasses = () => {
    if (variant === 'compact') {
      return 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs transition-colors cursor-pointer border border-slate-300 dark:border-slate-700';
    }
    if (variant === 'secondary') {
      return 'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs transition-colors cursor-pointer border border-slate-300 dark:border-slate-700 shadow-2xs';
    }
    // Primary
    return 'inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs transition-all shadow-md shadow-emerald-600/20 cursor-pointer';
  };

  return (
    <div className={`relative inline-block ${className}`} ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`${getButtonClasses()} active:scale-95 select-none`}
        aria-expanded={isOpen}
        aria-haspopup="true"
        title={`Export ${count.toLocaleString()} ${schema.singular} records to Excel or CSV`}
      >
        {isExporting ? (
          <Loader2 className="w-4 h-4 animate-spin text-white" />
        ) : justExported ? (
          <Check className="w-4 h-4 text-white animate-in zoom-in" />
        ) : (
          <Download className="w-4 h-4 shrink-0" />
        )}

        <span>{justExported ? 'Downloaded!' : label}</span>

        <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono ${
          variant === 'primary' ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
        }`}>
          {count}
        </span>

        <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150 p-2 text-left">
          {/* Header Info */}
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800/80 mb-1">
            <div className="text-[11px] font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center justify-between">
              <span>Export {schema.singular} Records</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-mono text-[10px] bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/60">
                {count} {count === 1 ? 'record' : 'records'}
              </span>
            </div>
            {isFiltered && (
              <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                • Exporting currently active search/filtered view
              </div>
            )}
          </div>

          {/* Option 1: Excel (.xlsx) */}
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting !== null}
            className="w-full flex items-start gap-3 p-2.5 rounded-xl hover:bg-emerald-50/80 dark:hover:bg-emerald-950/30 text-slate-800 dark:text-slate-200 hover:text-emerald-900 dark:hover:text-emerald-300 transition-colors cursor-pointer group text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-800/80 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
              {isExporting === 'excel' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                  Microsoft Excel (.xlsx)
                </span>
                <span className="text-[9px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/60 px-1.5 py-0.2 rounded font-mono">
                  Recommended
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                Formatted workbook with auto-fit columns for Excel & Sheets.
              </p>
            </div>
          </button>

          {/* Option 2: CSV (.csv) */}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={isExporting !== null}
            className="w-full flex items-start gap-3 p-2.5 rounded-xl hover:bg-sky-50/80 dark:hover:bg-sky-950/30 text-slate-800 dark:text-slate-200 hover:text-sky-900 dark:hover:text-sky-300 transition-colors cursor-pointer group text-left mt-1"
          >
            <div className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-950/80 border border-sky-300 dark:border-sky-800/80 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
              {isExporting === 'csv' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-sky-700 dark:group-hover:text-sky-300">
                  CSV Spreadsheet (.csv)
                </span>
                <span className="text-[9px] font-bold text-sky-700 dark:text-sky-400 bg-sky-100 dark:bg-sky-900/60 px-1.5 py-0.2 rounded font-mono">
                  UTF-8 BOM
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                Universal comma-separated text file for database ingestion.
              </p>
            </div>
          </button>

          {/* Option 3: Download CSV Template */}
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="w-full flex items-start gap-3 p-2.5 rounded-xl hover:bg-teal-50/80 dark:hover:bg-teal-950/30 text-slate-800 dark:text-slate-200 hover:text-teal-900 dark:hover:text-teal-300 transition-colors cursor-pointer group text-left mt-1 border-t border-slate-100 dark:border-slate-800/80 pt-2"
          >
            <div className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-950/80 border border-teal-300 dark:border-teal-800/80 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
              <Download className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-teal-700 dark:group-hover:text-teal-300">
                  Download CSV Template
                </span>
                <span className="text-[9px] font-bold text-teal-700 dark:text-teal-400 bg-teal-100 dark:bg-teal-900/60 px-1.5 py-0.2 rounded font-mono">
                  Sample Data
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                Pre-formatted CSV skeleton with sample {schema.singular.toLowerCase()} records for bulk import.
              </p>
            </div>
          </button>

          {/* Advanced Export Hub */}
          {onOpenAdvancedExport && (
            <div className="pt-1.5 mt-1.5 border-t border-slate-100 dark:border-slate-800/80">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onOpenAdvancedExport();
                }}
                className="w-full flex items-center gap-2 p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer text-xs font-semibold"
              >
                <Sliders className="w-3.5 h-3.5 text-slate-400" />
                <span>Custom Field Selection & Hub...</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
