import React from 'react';
import { Search, Filter, X, RotateCcw, Calendar } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
}

export interface GenericFilterToolbarProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;

  // Primary Category Filter (e.g. Class, Department, Category)
  categoryFilter?: string;
  onCategoryChange?: (value: string) => void;
  categoryOptions?: (string | SelectOption)[];
  categoryLabel?: string;

  // Secondary Filter (e.g. Section, Sub-category)
  secondaryFilter?: string;
  onSecondaryChange?: (value: string) => void;
  secondaryOptions?: (string | SelectOption)[];
  secondaryLabel?: string;

  // Status Filter
  statusFilter?: string;
  onStatusChange?: (value: string) => void;
  statusOptions?: (string | SelectOption)[];
  statusLabel?: string;

  // Date Range Filter
  fromDate?: string;
  onFromDateChange?: (value: string) => void;
  toDate?: string;
  onToDateChange?: (value: string) => void;
  showDateFilter?: boolean;

  // Statistics & Count Badges
  totalCount?: number;
  filteredCount?: number;

  // Reset Callback
  onResetFilters?: () => void;

  // Extra Custom Controls
  extraControls?: React.ReactNode;
  className?: string;
}

export const GenericFilterToolbar: React.FC<GenericFilterToolbarProps> = ({
  searchTerm,
  onSearchChange,
  searchPlaceholder = 'Search records by name, ID, or phone...',
  categoryFilter,
  onCategoryChange,
  categoryOptions,
  categoryLabel = 'Category',
  secondaryFilter,
  onSecondaryChange,
  secondaryOptions,
  secondaryLabel = 'Sub-Category',
  statusFilter,
  onStatusChange,
  statusOptions,
  statusLabel = 'Status',
  fromDate,
  onFromDateChange,
  toDate,
  onToDateChange,
  showDateFilter = false,
  totalCount,
  filteredCount,
  onResetFilters,
  extraControls,
  className = ''
}) => {
  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      (categoryFilter && categoryFilter !== 'All') ||
      (secondaryFilter && secondaryFilter !== 'All') ||
      (statusFilter && statusFilter !== 'All') ||
      fromDate ||
      toDate
  );

  const normalizeOptions = (options?: (string | SelectOption)[]): SelectOption[] => {
    if (!options) return [];
    return options.map(opt => {
      if (typeof opt === 'string') {
        return { value: opt, label: opt === 'All' ? `All ${categoryLabel}s` : opt };
      }
      return opt;
    });
  };

  const normCategoryOpts = normalizeOptions(categoryOptions);
  const normSecondaryOpts = normalizeOptions(secondaryOptions);
  const normStatusOpts = normalizeOptions(statusOptions);

  return (
    <div
      className={`bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-3.5 rounded-2xl shadow-xs space-y-3 print:hidden ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Search Input Bar */}
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl pl-9 pr-8 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-sky-500 outline-none transition-colors"
          />
          {searchTerm && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filter Dropdowns Group */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Category Dropdown */}
          {onCategoryChange && categoryOptions && categoryOptions.length > 0 && (
            <select
              value={categoryFilter}
              onChange={e => onCategoryChange(e.target.value)}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 font-medium outline-none cursor-pointer focus:border-sky-500"
            >
              {normCategoryOpts.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          {/* Secondary Dropdown */}
          {onSecondaryChange && secondaryOptions && secondaryOptions.length > 0 && (
            <select
              value={secondaryFilter}
              onChange={e => onSecondaryChange(e.target.value)}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 font-medium outline-none cursor-pointer focus:border-sky-500"
            >
              {normSecondaryOpts.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          {/* Status Dropdown */}
          {onStatusChange && statusOptions && statusOptions.length > 0 && (
            <select
              value={statusFilter}
              onChange={e => onStatusChange(e.target.value)}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 font-bold text-sky-700 dark:text-sky-400 outline-none cursor-pointer focus:border-sky-500"
            >
              {normStatusOpts.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          {/* Date Filter Controls */}
          {showDateFilter && (
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-2 py-1 text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="date"
                value={fromDate || ''}
                onChange={e => onFromDateChange?.(e.target.value)}
                className="bg-transparent text-slate-700 dark:text-slate-300 font-mono text-[11px] outline-none"
              />
              <span className="text-slate-400 text-[10px]">to</span>
              <input
                type="date"
                value={toDate || ''}
                onChange={e => onToDateChange?.(e.target.value)}
                className="bg-transparent text-slate-700 dark:text-slate-300 font-mono text-[11px] outline-none"
              />
            </div>
          )}

          {/* Reset Filters Button */}
          {hasActiveFilters && onResetFilters && (
            <button
              onClick={onResetFilters}
              className="p-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
              title="Reset all filter options"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}

          {/* Extra Custom Controls */}
          {extraControls}
        </div>
      </div>

      {/* Record Counter Badge */}
      {filteredCount !== undefined && totalCount !== undefined && (
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/60 pt-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold">
              Showing <strong className="text-slate-800 dark:text-slate-200">{filteredCount}</strong> of{' '}
              <strong className="text-slate-800 dark:text-slate-200">{totalCount}</strong> records
            </span>
            {hasActiveFilters && (
              <span className="px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 font-bold border border-sky-500/20 text-[10px]">
                Filtered
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
