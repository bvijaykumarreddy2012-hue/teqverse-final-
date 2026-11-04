import React, { useState, useRef, useMemo } from 'react';
import {
  StickyNote as StickyNoteIcon,
  Plus,
  Pin,
  PinOff,
  Trash2,
  Edit2,
  Download,
  Upload,
  Calendar,
  Tag,
  Search,
  Check,
  AlertCircle,
  X,
  FileSpreadsheet,
  FileCode,
  Sparkles,
  Filter,
  CheckCircle2
} from 'lucide-react';
import { StickyNote, StickyNoteColor, UserRole } from '../types';
import { useTheme } from '../context/ThemeContext';

interface StickyNotesWidgetProps {
  notes: StickyNote[];
  onUpdateNotes: (notes: StickyNote[]) => void;
  currentRole: UserRole;
  authorName?: string;
}

const COLOR_STYLES: Record<
  string,
  {
    bg: string;
    border: string;
    text: string;
    header: string;
    badge: string;
    dot: string;
  }
> = {
  yellow: {
    bg: 'bg-amber-50 dark:bg-amber-950/40',
    border: 'border-amber-200 dark:border-amber-700/60',
    text: 'text-amber-950 dark:text-amber-100',
    header: 'text-amber-900 dark:text-amber-200',
    badge: 'bg-amber-200/70 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200',
    dot: 'bg-amber-400'
  },
  amber: {
    bg: 'bg-orange-50 dark:bg-orange-950/40',
    border: 'border-orange-200 dark:border-orange-700/60',
    text: 'text-orange-950 dark:text-orange-100',
    header: 'text-orange-900 dark:text-orange-200',
    badge: 'bg-orange-200/70 dark:bg-orange-900/60 text-orange-900 dark:text-orange-200',
    dot: 'bg-orange-400'
  },
  blue: {
    bg: 'bg-sky-50 dark:bg-sky-950/40',
    border: 'border-sky-200 dark:border-sky-700/60',
    text: 'text-sky-950 dark:text-sky-100',
    header: 'text-sky-900 dark:text-sky-200',
    badge: 'bg-sky-200/70 dark:bg-sky-900/60 text-sky-900 dark:text-sky-200',
    dot: 'bg-sky-400'
  },
  sky: {
    bg: 'bg-sky-50 dark:bg-sky-950/40',
    border: 'border-sky-200 dark:border-sky-700/60',
    text: 'text-sky-950 dark:text-sky-100',
    header: 'text-sky-900 dark:text-sky-200',
    badge: 'bg-sky-200/70 dark:bg-sky-900/60 text-sky-900 dark:text-sky-200',
    dot: 'bg-sky-400'
  },
  green: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/40',
    border: 'border-emerald-200 dark:border-emerald-700/60',
    text: 'text-emerald-950 dark:text-emerald-100',
    header: 'text-emerald-900 dark:text-emerald-200',
    badge: 'bg-emerald-200/70 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200',
    dot: 'bg-emerald-400'
  },
  emerald: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/40',
    border: 'border-emerald-200 dark:border-emerald-700/60',
    text: 'text-emerald-950 dark:text-emerald-100',
    header: 'text-emerald-900 dark:text-emerald-200',
    badge: 'bg-emerald-200/70 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200',
    dot: 'bg-emerald-400'
  },
  purple: {
    bg: 'bg-purple-50 dark:bg-purple-950/40',
    border: 'border-purple-200 dark:border-purple-700/60',
    text: 'text-purple-950 dark:text-purple-100',
    header: 'text-purple-900 dark:text-purple-200',
    badge: 'bg-purple-200/70 dark:bg-purple-900/60 text-purple-900 dark:text-purple-200',
    dot: 'bg-purple-400'
  },
  pink: {
    bg: 'bg-pink-50 dark:bg-pink-950/40',
    border: 'border-pink-200 dark:border-pink-700/60',
    text: 'text-pink-950 dark:text-pink-100',
    header: 'text-pink-900 dark:text-pink-200',
    badge: 'bg-pink-200/70 dark:bg-pink-900/60 text-pink-900 dark:text-pink-200',
    dot: 'bg-pink-400'
  },
  rose: {
    bg: 'bg-rose-50 dark:bg-rose-950/40',
    border: 'border-rose-200 dark:border-rose-700/60',
    text: 'text-rose-950 dark:text-rose-100',
    header: 'text-rose-900 dark:text-rose-200',
    badge: 'bg-rose-200/70 dark:bg-rose-900/60 text-rose-900 dark:text-rose-200',
    dot: 'bg-rose-400'
  },
  teal: {
    bg: 'bg-teal-50 dark:bg-teal-950/40',
    border: 'border-teal-200 dark:border-teal-700/60',
    text: 'text-teal-950 dark:text-teal-100',
    header: 'text-teal-900 dark:text-teal-200',
    badge: 'bg-teal-200/70 dark:bg-teal-900/60 text-teal-900 dark:text-teal-200',
    dot: 'bg-teal-400'
  }
};

export const StickyNotesWidget: React.FC<StickyNotesWidgetProps> = ({
  notes = [],
  onUpdateNotes,
  currentRole,
  authorName = 'Staff Member'
}) => {
  const safeNotes = Array.isArray(notes) ? notes : [];
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedColor, setSelectedColor] = useState<string>('all');
  const [selectedPriority, setSelectedPriority] = useState<string>('all');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<StickyNote | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form State for creating/editing note
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formColor, setFormColor] = useState<StickyNoteColor>('yellow');
  const [formPriority, setFormPriority] = useState<'Normal' | 'High' | 'Urgent'>('Normal');
  const [formTags, setFormTags] = useState('');
  const [formDueDate, setFormDueDate] = useState('');

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  const handleOpenCreate = () => {
    setEditingNote(null);
    setFormTitle('');
    setFormContent('');
    setFormColor('yellow');
    setFormPriority('Normal');
    setFormTags('');
    setFormDueDate('');
    setIsCreateModalOpen(true);
  };

  const handleOpenEdit = (note: StickyNote) => {
    setEditingNote(note);
    setFormTitle(note.title || '');
    setFormContent(note.content || '');
    setFormColor(note.color || 'yellow');
    setFormPriority(note.priority || 'Normal');
    const safeTags = Array.isArray(note.tags)
      ? note.tags
      : typeof note.tags === 'string'
      ? (note.tags as string).split(',').map((s: string) => s.trim().replace(/^#/, '')).filter(Boolean)
      : [];
    setFormTags(safeTags.join(', '));
    setFormDueDate(note.dueDate || '');
    setIsCreateModalOpen(true);
  };

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formContent.trim()) return;

    const parsedTags = formTags
      .split(',')
      .map(t => t.trim().replace(/^#/, ''))
      .filter(Boolean);

    const now = new Date().toISOString();

    if (editingNote) {
      // Update existing
      const updated = safeNotes.map(n =>
        n.id === editingNote.id
          ? {
              ...n,
              title: formTitle.trim() || 'Quick Memo',
              content: formContent.trim(),
              color: formColor,
              priority: formPriority,
              tags: parsedTags,
              dueDate: formDueDate || undefined,
              updatedAt: now
            }
          : n
      );
      onUpdateNotes(updated);
      showNotification('Sticky note successfully updated');
    } else {
      // Create new
      const newNote: StickyNote = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: formTitle.trim() || 'Quick Memo',
        content: formContent.trim(),
        color: formColor,
        author: authorName,
        authorRole: currentRole,
        pinned: false,
        priority: formPriority,
        tags: parsedTags,
        dueDate: formDueDate || undefined,
        createdAt: now,
        updatedAt: now
      };
      onUpdateNotes([newNote, ...safeNotes]);
      showNotification('New sticky note pinned to board');
    }

    setIsCreateModalOpen(false);
  };

  const handleTogglePin = (id: string) => {
    const updated = safeNotes.map(n => (n.id === id ? { ...n, pinned: !n.pinned } : n));
    onUpdateNotes(updated);
  };

  const handleDeleteNote = (id: string) => {
    if (window.confirm('Delete this sticky note reminder?')) {
      const updated = safeNotes.filter(n => n.id !== id);
      onUpdateNotes(updated);
      showNotification('Sticky note removed');
    }
  };

  // Export Notes as JSON
  const handleExportJson = () => {
    const dataStr = JSON.stringify(safeNotes, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `teqverse-sticky-notes-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotification(`Exported ${safeNotes.length} sticky notes to JSON`);
  };

  // Export Notes as CSV
  const handleExportCsv = () => {
    const headers = ['ID', 'Title', 'Content', 'Priority', 'Color', 'Author', 'Role', 'Pinned', 'Tags', 'DueDate', 'CreatedAt'];
    const rows = safeNotes.map(n => [
      `"${n.id}"`,
      `"${(n.title || '').replace(/"/g, '""')}"`,
      `"${(n.content || '').replace(/"/g, '""')}"`,
      `"${n.priority}"`,
      `"${n.color}"`,
      `"${n.author}"`,
      `"${n.authorRole || ''}"`,
      `"${n.pinned ? 'Yes' : 'No'}"`,
      `"${(Array.isArray(n.tags) ? n.tags : []).join(';')}"`,
      `"${n.dueDate || ''}"`,
      `"${n.createdAt || ''}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `teqverse-sticky-notes-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotification(`Exported ${safeNotes.length} sticky notes to CSV`);
  };

  // Import Notes from JSON file
  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = event => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (Array.isArray(parsed)) {
          // Merge imported notes, avoiding duplicate IDs
          const existingIds = new Set(safeNotes.map(n => n.id));
          const newNotes: StickyNote[] = [];

          parsed.forEach((item: any) => {
            if (item && item.content) {
              const noteId = item.id && !existingIds.has(item.id) ? item.id : `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              newNotes.push({
                id: noteId,
                title: item.title || 'Imported Note',
                content: item.content,
                color: (item.color as StickyNoteColor) || 'yellow',
                author: item.author || authorName,
                authorRole: item.authorRole || currentRole,
                pinned: Boolean(item.pinned),
                priority: item.priority || 'Normal',
                tags: Array.isArray(item.tags) ? item.tags : [],
                dueDate: item.dueDate || undefined,
                createdAt: item.createdAt || new Date().toISOString(),
                updatedAt: new Date().toISOString()
              });
              existingIds.add(noteId);
            }
          });

          onUpdateNotes([...newNotes, ...safeNotes]);
          showNotification(`Successfully imported ${newNotes.length} sticky notes!`);
        } else {
          alert('Invalid JSON file format. Expected an array of sticky notes.');
        }
      } catch (err) {
        console.error('Import parse error:', err);
        alert('Could not parse the selected JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Normalize incoming notes with defensive defaults
  const normalizedNotes = useMemo(() => {
    if (!Array.isArray(safeNotes)) return [];
    return safeNotes
      .filter(Boolean)
      .map(n => {
        const safeTags: string[] = Array.isArray(n?.tags)
          ? n.tags
          : typeof n?.tags === 'string'
          ? (n.tags as string).split(',').map((s: string) => s.trim().replace(/^#/, '')).filter(Boolean)
          : [];

        return {
          ...n,
          id: n?.id || `note-${Math.random().toString(36).slice(2, 7)}`,
          title: n?.title || (n as any)?.subject || 'Quick Memo',
          content: n?.content || (n as any)?.text || '',
          color: ((n?.color as string) || 'yellow') as StickyNoteColor,
          author: n?.author || (n as any)?.createdBy || authorName,
          authorRole: n?.authorRole || currentRole,
          pinned: Boolean(n?.pinned),
          priority: (n?.priority as 'Normal' | 'High' | 'Urgent') || 'Normal',
          tags: safeTags,
          dueDate: n?.dueDate || undefined,
          createdAt: n?.createdAt || new Date().toISOString(),
          updatedAt: n?.updatedAt || new Date().toISOString()
        };
      });
  }, [safeNotes, authorName, currentRole]);

  // Filter and sort notes (pinned first, then newest)
  const filteredNotes = useMemo(() => {
    return normalizedNotes
      .filter(n => {
        const matchesSearch =
          searchQuery.trim() === '' ||
          (n.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
          (n.content || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
          (Array.isArray(n.tags) && n.tags.some(t => (t || '').toLowerCase().includes(searchQuery.toLowerCase()))) ||
          (n.author || '').toLowerCase().includes(searchQuery.toLowerCase());

        const matchesColor = selectedColor === 'all' || n.color === selectedColor;
        const matchesPriority = selectedPriority === 'all' || n.priority === selectedPriority;

        return matchesSearch && matchesColor && matchesPriority;
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [normalizedNotes, searchQuery, selectedColor, selectedPriority]);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
      {/* Widget Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
            <StickyNoteIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-black font-['Outfit'] text-slate-900 dark:text-slate-100">
                Staff Sticky Notes & Reminders
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                {normalizedNotes.length} Active Notes
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Persistent, local-only administrative memos, follow-ups, and internal reminders.
            </p>
          </div>
        </div>

        {/* Action Buttons: Add, Import, Export */}
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleImportFile}
            accept=".json"
            className="hidden"
          />

          <button
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Import notes from JSON backup"
          >
            <Upload className="w-3.5 h-3.5 text-sky-500" />
            <span className="hidden md:inline">Import</span>
          </button>

          <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <button
              onClick={handleExportJson}
              className="px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1 cursor-pointer transition-colors border-r border-slate-200 dark:border-slate-700"
              title="Export sticky notes to JSON"
            >
              <FileCode className="w-3.5 h-3.5 text-amber-500" />
              <span>Export JSON</span>
            </button>
            <button
              onClick={handleExportCsv}
              className="px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1 cursor-pointer transition-colors"
              title="Export sticky notes to CSV spreadsheet"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
              <span>CSV</span>
            </button>
          </div>

          <button
            onClick={handleOpenCreate}
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-500 text-white font-bold text-xs shadow-md shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>New Note</span>
          </button>
        </div>
      </div>

      {/* Notification Toast */}
      {notification && (
        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-medium flex items-center gap-2 animate-in fade-in duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{notification}</span>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-50 dark:bg-slate-950/60 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
          <input
            type="text"
            placeholder="Search notes, tags (#Exams), author..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 rounded-lg pl-8 pr-2.5 py-1 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Color Filter */}
          <div className="flex items-center gap-1">
            <span className="text-[10px] uppercase font-bold text-slate-400">Color:</span>
            <select
              value={selectedColor}
              onChange={e => setSelectedColor(e.target.value)}
              className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 rounded-lg px-2 py-1 text-xs text-slate-700 dark:text-slate-300 outline-none cursor-pointer"
            >
              <option value="all">All Colors</option>
              <option value="yellow">Yellow</option>
              <option value="amber">Amber</option>
              <option value="blue">Blue</option>
              <option value="green">Green</option>
              <option value="purple">Purple</option>
              <option value="pink">Pink</option>
              <option value="rose">Rose</option>
              <option value="teal">Teal</option>
            </select>
          </div>

          {/* Priority Filter */}
          <div className="flex items-center gap-1">
            <span className="text-[10px] uppercase font-bold text-slate-400">Priority:</span>
            <select
              value={selectedPriority}
              onChange={e => setSelectedPriority(e.target.value)}
              className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 rounded-lg px-2 py-1 text-xs text-slate-700 dark:text-slate-300 outline-none cursor-pointer"
            >
              <option value="all">All Priorities</option>
              <option value="Urgent">Urgent Only</option>
              <option value="High">High Priority</option>
              <option value="Normal">Normal</option>
            </select>
          </div>
        </div>
      </div>

      {/* Sticky Notes Cards Grid */}
      {filteredNotes.length === 0 ? (
        <div className="py-10 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6">
          <StickyNoteIcon className="w-8 h-8 mx-auto text-slate-400 mb-2 opacity-60" />
          <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
            {normalizedNotes.length === 0 ? 'No sticky notes created yet' : 'No notes match your filter'}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            {normalizedNotes.length === 0
              ? 'Click "+ New Note" to create short reminders for fee deadlines, hall ticket schedules, or staff duties.'
              : 'Try clearing the search query or switching the color/priority filter.'}
          </p>
          {normalizedNotes.length === 0 && (
            <button
              onClick={handleOpenCreate}
              className="mt-3 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Sticky Note</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {filteredNotes.map(note => {
            const style = (note?.color && COLOR_STYLES[note.color]) || COLOR_STYLES.yellow;

            return (
              <div
                key={note.id}
                className={`relative rounded-2xl border p-4 transition-all duration-150 shadow-xs hover:shadow-md flex flex-col justify-between group ${style.bg} ${style.border}`}
              >
                {/* Note Top Bar: Title, Pin, Actions */}
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-2 h-2 rounded-full ${style.dot} shrink-0`} />
                      <h4 className={`font-bold text-xs truncate ${style.header}`}>
                        {note.title}
                      </h4>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {/* Pin Button */}
                      <button
                        onClick={() => handleTogglePin(note.id)}
                        className={`p-1 rounded-md transition-colors cursor-pointer ${
                          note.pinned
                            ? 'text-amber-600 dark:text-amber-400 bg-amber-200/50 dark:bg-amber-900/40'
                            : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                        }`}
                        title={note.pinned ? 'Unpin note' : 'Pin note to top'}
                      >
                        {note.pinned ? <Pin className="w-3.5 h-3.5 fill-current" /> : <PinOff className="w-3.5 h-3.5" />}
                      </button>

                      {/* Edit Button */}
                      <button
                        onClick={() => handleOpenEdit(note)}
                        className="p-1 text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 rounded-md cursor-pointer transition-colors"
                        title="Edit note"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      {/* Delete Button */}
                      <button
                        onClick={() => handleDeleteNote(note.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer transition-colors"
                        title="Delete note"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Priority & Due Date Badges */}
                  <div className="flex items-center gap-1.5 flex-wrap mb-2.5">
                    {note.priority === 'Urgent' && (
                      <span className="text-[9.5px] font-extrabold uppercase px-1.5 py-0.2 rounded-md bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 animate-pulse">
                        Urgent
                      </span>
                    )}
                    {note.priority === 'High' && (
                      <span className="text-[9.5px] font-bold uppercase px-1.5 py-0.2 rounded-md bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                        High Priority
                      </span>
                    )}
                    {note.dueDate && (
                      <span className="text-[9.5px] font-medium px-1.5 py-0.2 rounded-md bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <Calendar className="w-2.5 h-2.5" />
                        Due: {note.dueDate}
                      </span>
                    )}
                  </div>

                  {/* Content Body */}
                  <p className={`text-xs leading-relaxed whitespace-pre-wrap ${style.text}`}>
                    {note.content}
                  </p>
                </div>

                {/* Footer: Tags & Author info */}
                <div className="pt-3 mt-3 border-t border-slate-200/60 dark:border-slate-800/80">
                  {Array.isArray(note?.tags) && note.tags.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap mb-1.5">
                      {note.tags.filter(Boolean).map((tag, tIdx) => (
                        <span
                          key={tIdx}
                          className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${style.badge}`}
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[9.5px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">
                      {note.author || 'Staff'} ({note.authorRole || 'Teacher'})
                    </span>
                    <span className="shrink-0 font-mono">
                      {note.createdAt && !isNaN(new Date(note.createdAt).getTime()) ? new Date(note.createdAt).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric'
                      }) : (note.createdAt || 'Today')}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Sticky Note Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl p-5 text-xs animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <StickyNoteIcon className="w-4 h-4 text-amber-500" />
                {editingNote ? 'Edit Sticky Note' : 'Create Staff Sticky Note'}
              </h3>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNote} className="space-y-3.5">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                  Title / Subject (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. CBSE Marksheet Deadline, Bus 4 Route Check"
                  value={formTitle}
                  onChange={e => setFormTitle(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                  Note Content <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder="Write your reminder or administrative note here..."
                  value={formContent}
                  onChange={e => setFormContent(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-slate-100 outline-none focus:border-amber-500 resize-none"
                />
              </div>

              {/* Note Color Picker */}
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1.5">
                  Card Theme Color
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {(['yellow', 'amber', 'blue', 'green', 'purple', 'pink', 'rose', 'teal'] as StickyNoteColor[]).map(
                    col => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setFormColor(col)}
                        className={`w-6 h-6 rounded-full border-2 transition-all cursor-pointer ${
                          formColor === col ? 'scale-110 border-slate-900 dark:border-white shadow-sm' : 'border-transparent'
                        }`}
                        style={{
                          backgroundColor:
                            col === 'yellow'
                              ? '#fef08a'
                              : col === 'amber'
                              ? '#fed7aa'
                              : col === 'blue'
                              ? '#bae6fd'
                              : col === 'green'
                              ? '#bbf7d0'
                              : col === 'purple'
                              ? '#e9d5ff'
                              : col === 'pink'
                              ? '#fbcfe8'
                              : col === 'rose'
                              ? '#fecdd3'
                              : '#99f6e4'
                        }}
                        title={col}
                      />
                    )
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                    Priority Level
                  </label>
                  <select
                    value={formPriority}
                    onChange={e => setFormPriority(e.target.value as any)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 outline-none cursor-pointer"
                  >
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                    Target Due Date
                  </label>
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={e => setFormDueDate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-slate-100 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                  Tags (Comma-separated)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Fees, Exam, Staff, Transport"
                  value={formTags}
                  onChange={e => setFormTags(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer border border-slate-200 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold cursor-pointer shadow-md shadow-amber-500/20"
                >
                  {editingNote ? 'Save Changes' : 'Pin Note to Board'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
