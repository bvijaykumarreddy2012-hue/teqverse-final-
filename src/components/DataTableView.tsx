import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  X,
  SlidersHorizontal
} from 'lucide-react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  sortable?: boolean;
  sortValue?: (item: T) => string | number | Date | boolean;
  render?: (item: T, index: number) => React.ReactNode;
  align?: 'left' | 'center' | 'right';
  width?: string;
  headerClassName?: string;
  cellClassName?: string;
}

export interface DataTableFilterOption {
  label: string;
  value: string;
}

export interface DataTableFilter<T> {
  id: string;
  label: string;
  options: DataTableFilterOption[];
  filterFn: (item: T, selectedValue: string) => boolean;
  defaultValue?: string;
}

export interface DataTableViewProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  keyExtractor?: (item: T) => string;
  
  // Searching
  searchableFields?: Array<keyof T | ((item: T) => string)>;
  searchPlaceholder?: string;
  onSearchChange?: (term: string) => void;
  externalSearchTerm?: string;
  
  // Filtering
  filters?: DataTableFilter<T>[];
  
  // Sorting
  defaultSortKey?: string;
  defaultSortOrder?: 'asc' | 'desc';
  
  // Drag & Drop Reordering
  enableDragAndDrop?: boolean;
  onReorder?: (reorderedData: T[]) => void;
  
  // Selection
  selectable?: boolean;
  selectedIds?: string[];
  onSelectionChange?: (selectedIds: string[]) => void;
  
  // Pagination
  pagination?: boolean;
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  
  // Header / Actions Bar
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  bulkActions?: (selectedItems: T[]) => React.ReactNode;
  
  // Styling & Empty States
  emptyMessage?: string;
  emptySubMessage?: string;
  emptyIcon?: React.ReactNode;
  className?: string;
  tableClassName?: string;
  cellPadding?: string;
  onRowClick?: (item: T) => void;
}

interface SortableRowProps<T> {
  id: string;
  item: T;
  index: number;
  columns: DataTableColumn<T>[];
  enableDrag: boolean;
  selectable?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (id: string) => void;
  cellPadding?: string;
  onClick?: (item: T) => void;
}

function SortableRow<T>({
  id,
  item,
  index,
  columns,
  enableDrag,
  selectable,
  isSelected,
  onToggleSelect,
  cellPadding = 'px-4 py-3',
  onClick
}: SortableRowProps<T>) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled: !enableDrag });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : 'auto',
    opacity: isDragging ? 0.6 : 1,
  };

  return (
    <tr
      ref={setNodeRef}
      style={style}
      onClick={() => onClick && onClick(item)}
      className={`transition-colors border-b border-slate-100 dark:border-slate-800/80 ${
        isDragging
          ? 'bg-sky-100 dark:bg-sky-950/80 shadow-lg'
          : isSelected
          ? 'bg-sky-50/80 dark:bg-sky-950/40'
          : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/40'
      } ${onClick ? 'cursor-pointer' : ''}`}
    >
      {enableDrag && (
        <td className={`${cellPadding} text-center w-10 shrink-0`} onClick={e => e.stopPropagation()}>
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
            title="Drag & drop to reorder"
          >
            <GripVertical className="w-4 h-4" />
          </button>
        </td>
      )}

      {selectable && (
        <td className={`${cellPadding} text-center w-10 shrink-0`} onClick={e => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={Boolean(isSelected)}
            onChange={() => onToggleSelect && onToggleSelect(id)}
            className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
          />
        </td>
      )}

      {columns.map(col => {
        const value = (item as any)[col.key];
        const content = col.render ? col.render(item, index) : String(value ?? '');
        const alignClass =
          col.align === 'center'
            ? 'text-center'
            : col.align === 'right'
            ? 'text-right'
            : 'text-left';

        return (
          <td
            key={col.key}
            className={`${cellPadding} ${alignClass} ${col.cellClassName || ''}`}
            style={{ width: col.width }}
          >
            {content}
          </td>
        );
      })}
    </tr>
  );
}

export function DataTableView<T extends Record<string, any>>({
  data,
  columns,
  keyExtractor,
  searchableFields,
  searchPlaceholder = 'Search records...',
  onSearchChange,
  externalSearchTerm,
  filters = [],
  defaultSortKey,
  defaultSortOrder = 'asc',
  enableDragAndDrop = false,
  onReorder,
  selectable = false,
  selectedIds = [],
  onSelectionChange,
  pagination = true,
  defaultPageSize = 25,
  pageSizeOptions = [10, 25, 50, 100, 250],
  title,
  subtitle,
  actions,
  bulkActions,
  emptyMessage = 'No records found',
  emptySubMessage = 'Try adjusting your search criteria or filter options.',
  emptyIcon,
  className = '',
  tableClassName = '',
  cellPadding = 'px-4 py-3',
  onRowClick
}: DataTableViewProps<T>) {
  // Local Search state
  const [internalSearchTerm, setInternalSearchTerm] = useState('');
  const searchTerm = externalSearchTerm !== undefined ? externalSearchTerm : internalSearchTerm;

  const handleSearchChange = (term: string) => {
    if (externalSearchTerm === undefined) {
      setInternalSearchTerm(term);
    }
    if (onSearchChange) {
      onSearchChange(term);
    }
  };

  // Filter dropdown state map
  const [filterValues, setFilterValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    filters.forEach(f => {
      initial[f.id] = f.defaultValue || 'All';
    });
    return initial;
  });

  const handleFilterChange = (filterId: string, val: string) => {
    setFilterValues(prev => ({ ...prev, [filterId]: val }));
  };

  const clearAllFilters = () => {
    setInternalSearchTerm('');
    if (onSearchChange) onSearchChange('');
    const reset: Record<string, string> = {};
    filters.forEach(f => {
      reset[f.id] = 'All';
    });
    setFilterValues(reset);
  };

  // Sorting state
  const [sortKey, setSortKey] = useState<string | null>(defaultSortKey || null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(defaultSortOrder);

  const handleHeaderSort = (key: string) => {
    if (sortKey === key) {
      if (sortOrder === 'asc') {
        setSortOrder('desc');
      } else {
        setSortKey(null);
        setSortOrder('asc');
      }
    } else {
      setSortKey(key);
      setSortOrder('asc');
    }
  };

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  // Key extractor
  const getItemId = (item: T, idx: number): string => {
    if (keyExtractor) return keyExtractor(item);
    if (item.id !== undefined && item.id !== null) return String(item.id);
    return `row-${idx}`;
  };

  // 1. Filter data based on search and dropdown filters
  const filteredData = useMemo(() => {
    return data.filter(item => {
      // Search matching
      const cleanSearch = (typeof searchTerm === 'string' ? searchTerm : String(searchTerm || '')).trim();
      if (cleanSearch) {
        const q = cleanSearch.toLowerCase();
        let matches = false;

        if (searchableFields && searchableFields.length > 0) {
          matches = searchableFields.some(field => {
            if (typeof field === 'function') {
              const res = field(item);
              if (res === null || res === undefined) return false;
              return String(res).toLowerCase().includes(q);
            }
            const val = item[field];
            if (val === null || val === undefined) return false;
            return String(val).toLowerCase().includes(q);
          });
        } else {
          // Default: search all object primitive values
          matches = Object.values(item).some(val => {
            if (val === null || val === undefined) return false;
            if (typeof val === 'object') return false;
            return String(val).toLowerCase().includes(q);
          });
        }

        if (!matches) return false;
      }

      // Dropdown filter matching
      for (const filter of filters) {
        const selectedVal = filterValues[filter.id] || 'All';
        if (selectedVal !== 'All' && selectedVal !== '') {
          if (!filter.filterFn(item, selectedVal)) {
            return false;
          }
        }
      }

      return true;
    });
  }, [data, searchTerm, searchableFields, filters, filterValues]);

  // 2. Sort data
  const sortedData = useMemo(() => {
    if (!sortKey) return filteredData;

    const column = columns.find(c => c.key === sortKey);
    return [...filteredData].sort((a, b) => {
      let valA: any;
      let valB: any;

      if (column && column.sortValue) {
        valA = column.sortValue(a);
        valB = column.sortValue(b);
      } else {
        valA = a[sortKey];
        valB = b[sortKey];
      }

      if (valA === valB) return 0;
      if (valA === null || valA === undefined) return 1;
      if (valB === null || valB === undefined) return -1;

      if (typeof valA === 'number' && typeof valB === 'number') {
        return sortOrder === 'asc' ? valA - valB : valB - valA;
      }

      const strA = String(valA).toLowerCase();
      const strB = String(valB).toLowerCase();

      if (sortOrder === 'asc') {
        return strA.localeCompare(strB);
      } else {
        return strB.localeCompare(strA);
      }
    });
  }, [filteredData, sortKey, sortOrder, columns]);

  // 3. Paginate data
  const totalItems = sortedData.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const activePage = Math.min(currentPage, totalPages);

  const paginatedData = useMemo(() => {
    if (!pagination || pageSize <= 0) return sortedData;
    const start = (activePage - 1) * pageSize;
    return sortedData.slice(start, start + pageSize);
  }, [sortedData, pagination, activePage, pageSize]);

  // Selection handlers
  const allFilteredIds = useMemo(() => {
    return sortedData.map((item, idx) => getItemId(item, idx));
  }, [sortedData]);

  const isAllSelected =
    allFilteredIds.length > 0 && allFilteredIds.every(id => selectedIds.includes(id));

  const toggleSelectAll = () => {
    if (!onSelectionChange) return;
    if (isAllSelected) {
      onSelectionChange(selectedIds.filter(id => !allFilteredIds.includes(id)));
    } else {
      const merged = Array.from(new Set([...selectedIds, ...allFilteredIds]));
      onSelectionChange(merged);
    }
  };

  const toggleSelectRow = (id: string) => {
    if (!onSelectionChange) return;
    if (selectedIds.includes(id)) {
      onSelectionChange(selectedIds.filter(i => i !== id));
    } else {
      onSelectionChange([...selectedIds, id]);
    }
  };

  // DnD Sensors setup
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 4,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !onReorder) return;

    const oldIndex = sortedData.findIndex((item, idx) => getItemId(item, idx) === active.id);
    const newIndex = sortedData.findIndex((item, idx) => getItemId(item, idx) === over.id);

    if (oldIndex !== -1 && newIndex !== -1) {
      const newSortedList = arrayMove(sortedData, oldIndex, newIndex);
      onReorder(newSortedList);
    }
  };

  const selectedItems = useMemo(() => {
    return data.filter((item, idx) => selectedIds.includes(getItemId(item, idx)));
  }, [data, selectedIds]);

  const activeFiltersCount =
    (searchTerm.trim() ? 1 : 0) +
    Object.values(filterValues).filter(v => v !== 'All' && v !== '').length;

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Controls Header Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {(title || subtitle) && (
            <div>
              {title && <div className="text-base font-bold text-slate-900 dark:text-white font-['Outfit']">{title}</div>}
              {subtitle && <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</div>}
            </div>
          )}

          {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
        </div>

        {/* Search, Filter, and Bulk Toolbars */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5 flex-wrap w-full sm:w-auto flex-1">
            {/* Search Input */}
            <div className="relative flex-1 min-w-[220px] sm:max-w-xs">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => handleSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-9 pr-8 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs outline-none focus:border-sky-500 transition-colors"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Dropdown Filters */}
            {filters.map(f => (
              <div key={f.id} className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 hidden lg:inline">
                  {f.label}:
                </span>
                <div className="relative">
                  <select
                    value={filterValues[f.id] || 'All'}
                    onChange={e => handleFilterChange(f.id, e.target.value)}
                    className="pl-3 pr-8 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:border-sky-500 appearance-none cursor-pointer"
                  >
                    <option value="All">All {f.label}s</option>
                    {f.options.map(opt => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <Filter className="w-3 h-3 absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
                </div>
              </div>
            ))}

            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold text-[11px] hover:bg-rose-100 flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Reset Filters ({activeFiltersCount})</span>
              </button>
            )}
          </div>

          {/* Record Count Badge */}
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
            Showing <strong className="text-slate-900 dark:text-white font-mono">{sortedData.length}</strong> of{' '}
            <span className="font-mono">{data.length}</span> total entries
          </div>
        </div>

        {/* Selection Bar & Bulk Action Trigger */}
        {selectable && selectedIds.length > 0 && bulkActions && (
          <div className="bg-gradient-to-r from-sky-900 to-indigo-900 text-white p-3 rounded-xl flex items-center justify-between gap-3 text-xs animate-in fade-in duration-150">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span className="font-bold">
                {selectedIds.length} item{selectedIds.length !== 1 ? 's' : ''} selected
              </span>
            </div>
            <div className="flex items-center gap-2">
              {bulkActions(selectedItems)}
              <button
                type="button"
                onClick={() => onSelectionChange && onSelectionChange([])}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold cursor-pointer"
              >
                Deselect All
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Data Table */}
      <div className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs ${tableClassName}`}>
        <div className="overflow-x-auto">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-bold uppercase text-[10.5px] tracking-wide border-b border-slate-200 dark:border-slate-800 select-none">
                <tr>
                  {enableDragAndDrop && (
                    <th className={`${cellPadding} text-center w-10 shrink-0`}>
                      <SlidersHorizontal className="w-3.5 h-3.5 mx-auto text-slate-400" />
                    </th>
                  )}

                  {selectable && (
                    <th className={`${cellPadding} text-center w-10 shrink-0`}>
                      <input
                        type="checkbox"
                        checked={isAllSelected}
                        onChange={toggleSelectAll}
                        className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                      />
                    </th>
                  )}

                  {columns.map(col => {
                    const isSorted = sortKey === col.key;
                    const alignClass =
                      col.align === 'center'
                        ? 'text-center'
                        : col.align === 'right'
                        ? 'text-right'
                        : 'text-left';

                    return (
                      <th
                        key={col.key}
                        className={`${cellPadding} ${alignClass} ${col.headerClassName || ''} ${
                          col.sortable !== false ? 'cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors' : ''
                        }`}
                        style={{ width: col.width }}
                        onClick={() => col.sortable !== false && handleHeaderSort(col.key)}
                      >
                        <div className={`inline-flex items-center gap-1.5 ${col.align === 'center' ? 'justify-center' : col.align === 'right' ? 'justify-end' : 'justify-start'}`}>
                          <span>{col.header}</span>
                          {col.sortable !== false && (
                            <span className="shrink-0 text-slate-400">
                              {isSorted ? (
                                sortOrder === 'asc' ? (
                                  <ArrowUp className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                                ) : (
                                  <ArrowDown className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                                )
                              ) : (
                                <ArrowUpDown className="w-3 h-3 text-slate-300 dark:text-slate-600 opacity-60" />
                              )}
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedData.length > 0 ? (
                  enableDragAndDrop ? (
                    <SortableContext
                      items={paginatedData.map((item, idx) => getItemId(item, idx))}
                      strategy={verticalListSortingStrategy}
                    >
                      {paginatedData.map((item, index) => {
                        const id = getItemId(item, index);
                        return (
                          <SortableRow
                            key={id}
                            id={id}
                            item={item}
                            index={index}
                            columns={columns}
                            enableDrag={enableDragAndDrop}
                            selectable={selectable}
                            isSelected={selectedIds.includes(id)}
                            onToggleSelect={toggleSelectRow}
                            cellPadding={cellPadding}
                            onClick={onRowClick}
                          />
                        );
                      })}
                    </SortableContext>
                  ) : (
                    paginatedData.map((item, index) => {
                      const id = getItemId(item, index);
                      const isSelected = selectedIds.includes(id);

                      return (
                        <tr
                          key={id}
                          onClick={() => onRowClick && onRowClick(item)}
                          className={`transition-colors border-b border-slate-100 dark:border-slate-800/80 ${
                            isSelected
                              ? 'bg-sky-50/80 dark:bg-sky-950/40'
                              : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/40'
                          } ${onRowClick ? 'cursor-pointer' : ''}`}
                        >
                          {selectable && (
                            <td className={`${cellPadding} text-center w-10 shrink-0`} onClick={e => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectRow(id)}
                                className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                              />
                            </td>
                          )}

                          {columns.map(col => {
                            const value = (item as any)[col.key];
                            const content = col.render ? col.render(item, index) : String(value ?? '');
                            const alignClass =
                              col.align === 'center'
                                ? 'text-center'
                                : col.align === 'right'
                                ? 'text-right'
                                : 'text-left';

                            return (
                              <td
                                key={col.key}
                                className={`${cellPadding} ${alignClass} ${col.cellClassName || ''}`}
                                style={{ width: col.width }}
                              >
                                {content}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )
                ) : (
                  <tr>
                    <td
                      colSpan={columns.length + (selectable ? 1 : 0) + (enableDragAndDrop ? 1 : 0)}
                      className="py-12 text-center"
                    >
                      <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                        {emptyIcon ? (
                          emptyIcon
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-1">
                            <Search className="w-6 h-6" />
                          </div>
                        )}
                        <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                          {emptyMessage}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {emptySubMessage}
                        </p>
                        {activeFiltersCount > 0 && (
                          <button
                            type="button"
                            onClick={clearAllFilters}
                            className="mt-2 px-3 py-1.5 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-bold text-xs hover:bg-sky-200 cursor-pointer"
                          >
                            Clear All Filters
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </DndContext>
        </div>

        {/* Footer Pagination Bar */}
        {pagination && sortedData.length > 0 && (
          <div className="bg-slate-50/80 dark:bg-slate-950/60 p-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <span>Show</span>
              <select
                value={pageSize}
                onChange={e => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold outline-none cursor-pointer"
              >
                {pageSizeOptions.map(opt => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <span>entries per page</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400 font-medium mr-2">
                Page <strong className="text-slate-800 dark:text-slate-200 font-mono">{activePage}</strong> of{' '}
                <span className="font-mono">{totalPages}</span>
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={activePage <= 1}
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={activePage >= totalPages}
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
