import React from 'react';
import {
  Search,
  Calendar,
  ArrowUpDown,
  RotateCcw,
  Check,
  X,
  AlertCircle
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

export interface FilterOption {
  label: string;
  value: string;
}

export interface UnifiedFilterToolbarProps {
  // Search
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;

  // Date Range
  showDateRange?: boolean;
  startDate?: string;
  endDate?: string;
  onStartDateChange?: (val: string) => void;
  onEndDateChange?: (val: string) => void;
  onResetCurrentMonth?: () => void;

  // Status
  statusValue?: string;
  onStatusChange?: (val: string) => void;
  statusOptions?: FilterOption[];
  statusLabel?: string;

  // Class & Section
  classValue?: string;
  onClassChange?: (val: string) => void;
  classOptions?: FilterOption[];
  sectionValue?: string;
  onSectionChange?: (val: string) => void;
  sectionOptions?: FilterOption[];

  // Category / Department / Role
  categoryValue?: string;
  onCategoryChange?: (val: string) => void;
  categoryOptions?: FilterOption[];
  categoryLabel?: string;

  // Sort
  sortBy?: string;
  onSortByChange?: (val: string) => void;
  sortOptions?: FilterOption[];
  sortOrder?: 'asc' | 'desc';
  onSortOrderChange?: (order: 'asc' | 'desc') => void;

  // Actions
  onApply?: () => void;
  onReset?: () => void;
  totalCount?: number;
  className?: string;
}

export function getCurrentMonthDateRange(): { startDate: string; endDate: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const lastDay = new Date(year, month, 0).getDate();
  const mStr = String(month).padStart(2, '0');
  return {
    startDate: `${year}-${mStr}-01`,
    endDate: `${year}-${mStr}-${String(lastDay).padStart(2, '0')}`
  };
}

export const UnifiedFilterToolbar: React.FC<UnifiedFilterToolbarProps> = ({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Search records...',
  showDateRange = false,
  startDate = '',
  endDate = '',
  onStartDateChange,
  onEndDateChange,
  onResetCurrentMonth,
  statusValue,
  onStatusChange,
  statusOptions,
  statusLabel = 'Status',
  classValue,
  onClassChange,
  classOptions,
  sectionValue,
  onSectionChange,
  sectionOptions,
  categoryValue,
  onCategoryChange,
  categoryOptions,
  categoryLabel = 'Category',
  sortBy,
  onSortByChange,
  sortOptions,
  sortOrder = 'asc',
  onSortOrderChange,
  onApply,
  onReset,
  totalCount,
  className = ''
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const isDateRangeInvalid =
    Boolean(showDateRange && startDate && endDate && new Date(startDate) > new Date(endDate));

  const activeFiltersCount = [
    searchValue.trim() ? 1 : 0,
    statusValue && statusValue !== 'ALL' && statusValue !== 'All' ? 1 : 0,
    classValue && classValue !== 'ALL' && classValue !== 'All' ? 1 : 0,
    sectionValue && sectionValue !== 'ALL' && sectionValue !== 'All' ? 1 : 0,
    categoryValue && categoryValue !== 'ALL' && categoryValue !== 'All' ? 1 : 0
  ].reduce((a, b) => a + b, 0);

  return (
    <div
      className={`rounded-xl border p-3 transition-all ${
        isDark
          ? 'bg-slate-900/90 border-slate-800 text-slate-200'
          : 'bg-white border-slate-200 text-slate-800 shadow-sm'
      } ${className}`}
      role="region"
      aria-label="Unified Filter, Search and Sort Toolbar"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {/* 1. Search Input */}
        {onSearchChange && (
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchValue}
              onChange={e => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className={`w-full pl-9 pr-8 py-1.5 text-xs rounded-lg border outline-none transition ${
                isDark
                  ? 'bg-slate-800/90 border-slate-700 text-white focus:border-sky-500'
                  : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-sky-500'
              }`}
            />
            {searchValue && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* 2. Date Range Controls */}
        {showDateRange && (
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-400">From:</span>
              <input
                type="date"
                value={startDate}
                onChange={e => onStartDateChange?.(e.target.value)}
                aria-label="Start Date"
                className={`px-2 py-1 text-xs rounded-lg border outline-none ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-white'
                    : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-semibold text-slate-400">To:</span>
              <input
                type="date"
                value={endDate}
                onChange={e => onEndDateChange?.(e.target.value)}
                aria-label="End Date"
                className={`px-2 py-1 text-xs rounded-lg border outline-none ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-white'
                    : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>
            {onResetCurrentMonth && (
              <button
                type="button"
                onClick={onResetCurrentMonth}
                className={`px-2 py-1 text-[11px] font-medium rounded-lg border transition ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-400'
                    : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
                }`}
                title="Reset to Current Month"
              >
                Current Month
              </button>
            )}
          </div>
        )}

        {/* 3. Class Selector */}
        {classOptions && classOptions.length > 0 && onClassChange && (
          <select
            value={classValue || 'ALL'}
            onChange={e => onClassChange(e.target.value)}
            aria-label="Filter by Class"
            className={`px-2.5 py-1.5 text-xs rounded-lg border outline-none ${
              isDark
                ? 'bg-slate-800 border-slate-700 text-white'
                : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          >
            {classOptions.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        {/* 4. Section Selector */}
        {sectionOptions && sectionOptions.length > 0 && onSectionChange && (
          <select
            value={sectionValue || 'ALL'}
            onChange={e => onSectionChange(e.target.value)}
            aria-label="Filter by Section"
            className={`px-2.5 py-1.5 text-xs rounded-lg border outline-none ${
              isDark
                ? 'bg-slate-800 border-slate-700 text-white'
                : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          >
            {sectionOptions.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        {/* 5. Category / Department Selector */}
        {categoryOptions && categoryOptions.length > 0 && onCategoryChange && (
          <select
            value={categoryValue || 'ALL'}
            onChange={e => onCategoryChange(e.target.value)}
            aria-label={`Filter by ${categoryLabel}`}
            className={`px-2.5 py-1.5 text-xs rounded-lg border outline-none ${
              isDark
                ? 'bg-slate-800 border-slate-700 text-white'
                : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          >
            {categoryOptions.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        {/* 6. Status Selector */}
        {statusOptions && statusOptions.length > 0 && onStatusChange && (
          <select
            value={statusValue || 'ALL'}
            onChange={e => onStatusChange(e.target.value)}
            aria-label={`Filter by ${statusLabel}`}
            className={`px-2.5 py-1.5 text-xs rounded-lg border outline-none ${
              isDark
                ? 'bg-slate-800 border-slate-700 text-white'
                : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          >
            {statusOptions.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        {/* 7. Sort Field & Order */}
        {sortOptions && sortOptions.length > 0 && onSortByChange && (
          <div className="flex items-center gap-1">
            <select
              value={sortBy || sortOptions[0]?.value}
              onChange={e => onSortByChange(e.target.value)}
              aria-label="Sort field"
              className={`px-2.5 py-1.5 text-xs rounded-lg border outline-none ${
                isDark
                  ? 'bg-slate-800 border-slate-700 text-white'
                  : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            >
              {sortOptions.map(opt => (
                <option key={opt.value} value={opt.value}>
                  Sort: {opt.label}
                </option>
              ))}
            </select>
            {onSortOrderChange && (
              <button
                type="button"
                onClick={() => onSortOrderChange(sortOrder === 'asc' ? 'desc' : 'asc')}
                aria-label={`Sort order ${sortOrder === 'asc' ? 'Ascending' : 'Descending'}`}
                className={`p-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
                title={sortOrder === 'asc' ? 'Ascending (A-Z / Low-High)' : 'Descending (Z-A / High-Low)'}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>{sortOrder === 'asc' ? 'ASC' : 'DESC'}</span>
              </button>
            )}
          </div>
        )}

        {/* 8. Apply & Reset Buttons */}
        <div className="flex items-center gap-1.5 ml-auto">
          {onApply && (
            <button
              type="button"
              disabled={isDateRangeInvalid}
              onClick={onApply}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition ${
                isDateRangeInvalid
                  ? 'bg-slate-600 text-slate-400 cursor-not-allowed'
                  : 'bg-sky-600 hover:bg-sky-500 text-white shadow-sm'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              <span>Submit</span>
            </button>
          )}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1 transition ${
                isDark
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
          {totalCount !== undefined && (
            <span className="text-[11px] font-bold px-2 py-1 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
              {totalCount} {totalCount === 1 ? 'record' : 'records'}
            </span>
          )}
          {activeFiltersCount > 0 && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
              {activeFiltersCount} active
            </span>
          )}
        </div>
      </div>

      {/* Date Range Validation Error */}
      {isDateRangeInvalid && (
        <div className="mt-2 flex items-center gap-1.5 text-xs text-rose-400 font-medium">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Start Date cannot be after End Date. Please adjust the selected date range.</span>
        </div>
      )}
    </div>
  );
};
