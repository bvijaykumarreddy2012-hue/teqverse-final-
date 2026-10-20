import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  GripVertical,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  Sparkles,
  Layers
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export interface DashboardWidgetConfig {
  id: string;
  title: string;
  description: string;
  category: string;
  visible: boolean;
}

interface DashboardSortableWidgetProps {
  widget: DashboardWidgetConfig;
  isCustomizing: boolean;
  onToggleVisibility: (id: string) => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  isFirst?: boolean;
  isLast?: boolean;
  children: React.ReactNode;
}

export const DashboardSortableWidget: React.FC<DashboardSortableWidgetProps> = ({
  widget,
  isCustomizing,
  onToggleVisibility,
  onMoveUp,
  onMoveDown,
  isFirst = false,
  isLast = false,
  children
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: widget.id, disabled: !isCustomizing });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 40 : 'auto',
    opacity: isDragging ? 0.6 : widget.visible ? 1 : 0.4
  };

  if (!widget.visible && !isCustomizing) {
    return null;
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`relative transition-all duration-200 ${
        isCustomizing
          ? `rounded-3xl border-2 p-3 ${
              isDragging
                ? 'border-sky-500 shadow-2xl scale-[1.01] bg-sky-50/20 dark:bg-sky-950/40 ring-4 ring-sky-500/20'
                : widget.visible
                ? isDark
                  ? 'border-dashed border-sky-500/50 bg-[#031124]/60 shadow-lg'
                  : 'border-dashed border-sky-400/80 bg-sky-50/30 shadow-md'
                : isDark
                ? 'border-dashed border-slate-800 bg-slate-950/40'
                : 'border-dashed border-slate-300 bg-slate-100/60'
            }`
          : ''
      }`}
    >
      {/* Customization Drag & Action Bar */}
      {isCustomizing && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 mb-3 rounded-2xl border transition-colors ${
            isDark
              ? 'bg-slate-900 border-slate-800 text-white shadow-sm'
              : 'bg-white border-slate-200 text-slate-900 shadow-xs'
          }`}
        >
          {/* Drag Handle & Info */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="p-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-500 cursor-grab active:cursor-grabbing transition-colors"
              title="Drag to reorder this widget"
            >
              <GripVertical className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-black text-xs tracking-tight truncate">{widget.title}</span>
                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded uppercase bg-sky-500/10 text-sky-400 border border-sky-500/20">
                  {widget.category}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 truncate">{widget.description}</p>
            </div>
          </div>

          {/* Up / Down Reorder & Visibility Actions */}
          <div className="flex items-center gap-1 shrink-0">
            {onMoveUp && (
              <button
                type="button"
                onClick={onMoveUp}
                disabled={isFirst}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer text-slate-600 dark:text-slate-300 transition-colors"
                title="Move Up"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            )}

            {onMoveDown && (
              <button
                type="button"
                onClick={onMoveDown}
                disabled={isLast}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer text-slate-600 dark:text-slate-300 transition-colors"
                title="Move Down"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleVisibility(widget.id)}
              className={`p-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                widget.visible
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-400'
              }`}
              title={widget.visible ? 'Hide this widget from dashboard' : 'Show this widget on dashboard'}
            >
              {widget.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span className="text-[10px] hidden sm:inline">{widget.visible ? 'Visible' : 'Hidden'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Widget Content Body */}
      <div className={!widget.visible && isCustomizing ? 'pointer-events-none' : ''}>
        {children}
      </div>
    </div>
  );
};
