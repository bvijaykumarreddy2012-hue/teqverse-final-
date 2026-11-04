import React, { useState, useRef, useEffect } from 'react';
import {
  Mic,
  MicOff,
  Search,
  StickyNote,
  X,
  GripVertical,
  Plus,
  Trash2,
  Sparkles,
  Volume2,
  VolumeX,
  Minimize2,
  Send,
  CheckCircle2,
  CornerDownLeft
} from 'lucide-react';

import { SchoolStoreData } from '../types';

interface FloatingVoiceControlWidgetProps {
  isListening: boolean;
  onOpenVoiceModal: () => void;
  onOpenSearch?: (query?: string) => void;
  transcript?: string;
  interimTranscript?: string;
  lastIntent?: any;
  voiceFeedbackEnabled?: boolean;
  onToggleListening?: () => void;
  onToggleVoiceFeedback?: (val: boolean) => void;
  onExecuteSimulatedCommand?: (cmd: any) => void;
  store?: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

interface QuickNote {
  id: string;
  text: string;
  color: 'amber' | 'sky' | 'emerald' | 'rose' | 'purple';
  createdAt: string;
}

const COLOR_MAP = {
  amber: 'bg-amber-500/15 border-amber-500/30 text-amber-900 dark:text-amber-200',
  sky: 'bg-sky-500/15 border-sky-500/30 text-sky-900 dark:text-sky-200',
  emerald: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-900 dark:text-emerald-200',
  rose: 'bg-rose-500/15 border-rose-500/30 text-rose-900 dark:text-rose-200',
  purple: 'bg-purple-500/15 border-purple-500/30 text-purple-900 dark:text-purple-200'
};

export const FloatingVoiceControlWidget: React.FC<FloatingVoiceControlWidgetProps> = ({
  isListening,
  onOpenVoiceModal,
  onOpenSearch,
  transcript = '',
  interimTranscript = '',
  lastIntent,
  voiceFeedbackEnabled = true,
  onToggleListening,
  onToggleVoiceFeedback,
  onExecuteSimulatedCommand,
  store,
  onUpdateStore
}) => {
  // Widget Active Mode: 'compact' | 'sticky' | 'search'
  const [activeMode, setActiveMode] = useState<'compact' | 'sticky' | 'search'>('compact');
  // Collapsible body state for floating sticky note window
  const [isMinimizedBody, setIsMinimizedBody] = useState(false);

  // Movable Dragging Position State (Persisted in localStorage)
  const [position, setPosition] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = localStorage.getItem('teqverse_floating_mic_pos');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return parsed;
        }
      }
    } catch {}
    // Default position: bottom-right
    return {
      x: Math.max(20, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 340),
      y: Math.max(20, (typeof window !== 'undefined' ? window.innerHeight : 800) - 130)
    };
  });

  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef<{ x: number; y: number; posX: number; posY: number }>({ x: 0, y: 0, posX: 0, posY: 0 });

  // Quick Notes State - Synchronized directly with School Store notes and stickyNotes
  const [notes, setNotes] = useState<QuickNote[]>(() => {
    if (store?.notes && Array.isArray(store.notes) && store.notes.length > 0) {
      return store.notes.map((n: any) => ({
        id: n.id || `qn-${Math.random()}`,
        text: n.text || n.content || n.title || 'Voice Note',
        color: (n.color as QuickNote['color']) || 'amber',
        createdAt: n.createdAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }));
    }
    if (store?.stickyNotes && Array.isArray(store.stickyNotes) && store.stickyNotes.length > 0) {
      return store.stickyNotes.map((n: any) => ({
        id: n.id || `qn-${Math.random()}`,
        text: n.text || n.content || n.title || 'Voice Note',
        color: (n.color as QuickNote['color']) || 'amber',
        createdAt: n.createdAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }));
    }
    try {
      const saved = localStorage.getItem('teqverse_floating_quick_notes');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [
      { id: 'note-1', text: 'Verify Grade 10 fee receipt clearance', color: 'amber', createdAt: '10:15 AM' },
      { id: 'note-2', text: 'Confirm Science Lab attendance with Principal', color: 'sky', createdAt: '09:30 AM' }
    ];
  });

  // Sync state if store updates from cloud or other modules
  useEffect(() => {
    const storeNotesList = store?.notes || store?.stickyNotes;
    if (Array.isArray(storeNotesList) && storeNotesList.length > 0) {
      const mapped = storeNotesList.map((n: any) => ({
        id: n.id || `qn-${Math.random()}`,
        text: n.text || n.content || n.title || 'Voice Note',
        color: (n.color as QuickNote['color']) || 'amber',
        createdAt: n.createdAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }));
      setNotes(mapped);
    }
  }, [store?.notes, store?.stickyNotes]);

  const [noteInput, setNoteInput] = useState('');
  const [selectedColor, setSelectedColor] = useState<QuickNote['color']>('amber');
  const [searchQuery, setSearchQuery] = useState('');

  // Keep widget inside viewport bounds on window resize
  useEffect(() => {
    const handleResize = () => {
      setPosition(prev => ({
        x: Math.max(10, Math.min(prev.x, window.innerWidth - 300)),
        y: Math.max(10, Math.min(prev.y, window.innerHeight - 100))
      }));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Save notes to localStorage and School Store 'notes' & 'stickyNotes' collections
  const saveNotes = (updated: QuickNote[]) => {
    setNotes(updated);
    try {
      localStorage.setItem('teqverse_floating_quick_notes', JSON.stringify(updated));
    } catch {}

    // Persist directly to School Store notes and stickyNotes collections
    if (onUpdateStore) {
      const storeFormattedNotes = updated.map(n => ({
        id: n.id,
        title: 'Voice Reminder',
        content: n.text,
        text: n.text,
        color: (n.color as any) || 'amber',
        author: 'Voice Assistant',
        authorRole: 'Staff',
        pinned: false,
        priority: 'Normal',
        tags: ['VoiceMemo'],
        createdAt: n.createdAt || new Date().toISOString(),
        createdDate: new Date().toISOString().split('T')[0],
        createdBy: 'Voice Assistant'
      }));

      onUpdateStore(prev => ({
        ...prev,
        notes: storeFormattedNotes,
        stickyNotes: storeFormattedNotes
      }));
    }
  };

  const handleAddNote = (textToAdd?: string) => {
    const text = (textToAdd || noteInput).trim();
    if (!text) return;
    const newNote: QuickNote = {
      id: `note-${Date.now()}`,
      text,
      color: selectedColor,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    saveNotes([newNote, ...notes]);
    setNoteInput('');
  };

  const handleDeleteNote = (id: string) => {
    saveNotes(notes.filter(n => n.id !== id));
  };

  // Append live voice transcript into note input when dictating
  useEffect(() => {
    if (transcript && activeMode === 'sticky') {
      setNoteInput(prev => (prev ? `${prev} ${transcript}` : transcript));
    }
  }, [transcript, activeMode]);

  // Pointer Event Handlers for Smooth Mouse & Touch Dragging
  const handlePointerDown = (e: React.PointerEvent) => {
    dragStart.current = {
      x: e.clientX,
      y: e.clientY,
      posX: position.x,
      posY: position.y
    };
    setIsDragging(true);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;

    const newX = Math.max(10, Math.min(window.innerWidth - 280, dragStart.current.posX + dx));
    const newY = Math.max(10, Math.min(window.innerHeight - 80, dragStart.current.posY + dy));

    const newPos = { x: newX, y: newY };
    setPosition(newPos);
    try {
      localStorage.setItem('teqverse_floating_mic_pos', JSON.stringify(newPos));
    } catch {}
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (isDragging) {
      setIsDragging(false);
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  return (
    <div
      style={{ left: `${position.x}px`, top: `${position.y}px` }}
      className={`fixed z-[9980] transition-all duration-150 select-none ${
        isDragging ? 'opacity-90 scale-[1.02]' : ''
      }`}
    >
      {/* MODE 1: COMPACT FLOATING MIC & CONTROL PILL */}
      {activeMode === 'compact' && (
        <div className="flex items-center gap-1.5 p-1.5 rounded-full bg-slate-900/90 dark:bg-slate-950/95 border border-slate-700/80 shadow-2xl backdrop-blur-md text-white animate-in fade-in zoom-in duration-150">
          {/* Drag Handle */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="px-1 py-1 text-slate-400 hover:text-slate-200 cursor-grab active:cursor-grabbing shrink-0"
            title="Drag to reposition floating widget"
          >
            <GripVertical className="w-4 h-4" />
          </div>

          {/* Voice Mic Toggle Button */}
          <button
            type="button"
            onClick={() => {
              if (onToggleListening) {
                onToggleListening();
              } else {
                onOpenVoiceModal();
              }
            }}
            className={`p-2.5 rounded-full shadow-md flex items-center justify-center transition-all cursor-pointer ${
              isListening
                ? 'bg-rose-600 text-white animate-pulse ring-4 ring-rose-500/40'
                : 'bg-gradient-to-r from-sky-600 via-indigo-600 to-purple-600 text-white hover:brightness-110'
            }`}
            title={isListening ? "Listening... Click to Pause Voice" : "TEQVERSE Voice Control - Click to Speak"}
          >
            {isListening ? <Mic className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          {/* Global Search Button */}
          <button
            type="button"
            onClick={() => {
              if (onOpenSearch) {
                onOpenSearch();
              } else {
                setActiveMode('search');
              }
            }}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white transition-colors cursor-pointer"
            title="Global Search & Spotlight Command Palette"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Sticky Notes Toggle Button */}
          <button
            type="button"
            onClick={() => setActiveMode('sticky')}
            className="p-2 rounded-full bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 transition-colors cursor-pointer relative"
            title="Toggle Floating Sticky Notes & Quick Voice Memos"
          >
            <StickyNote className="w-4 h-4" />
            {notes.length > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-500 text-slate-950 font-extrabold text-[9px] flex items-center justify-center">
                {notes.length}
              </span>
            )}
          </button>

          {/* Voice Audio Feedback Toggle */}
          {onToggleVoiceFeedback && (
            <button
              type="button"
              onClick={() => onToggleVoiceFeedback(!voiceFeedbackEnabled)}
              className={`p-2 rounded-full transition-colors cursor-pointer ${
                voiceFeedbackEnabled ? 'bg-indigo-500/20 text-indigo-300' : 'bg-white/10 text-slate-400'
              }`}
              title={voiceFeedbackEnabled ? "Voice Feedback Enabled" : "Voice Feedback Muted"}
            >
              {voiceFeedbackEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>
          )}

          {/* Full Voice Modal Reference Trigger */}
          <button
            type="button"
            onClick={onOpenVoiceModal}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer"
            title="Open Full Voice Control Panel"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-400" />
          </button>
        </div>
      )}

      {/* MODE 2: EXPANDED FLOATING STICKY NOTES & VOICE MEMO PAD */}
      {activeMode === 'sticky' && (
        <div className="w-80 sm:w-88 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in duration-150">
          {/* Draggable Sticky Header */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onDoubleClick={() => setIsMinimizedBody(prev => !prev)}
            className="bg-gradient-to-r from-amber-600 via-orange-600 to-indigo-900 text-white p-3 flex items-center justify-between cursor-grab active:cursor-grabbing select-none"
          >
            <div className="flex items-center gap-2 min-w-0">
              <GripVertical className="w-4 h-4 text-amber-200 shrink-0" />
              <StickyNote className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-xs font-bold truncate">Floating Voice Sticky Notes</span>
              {notes.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black shrink-0">
                  {notes.length}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {/* Toggle Collapse Body */}
              <button
                type="button"
                onClick={() => setIsMinimizedBody(prev => !prev)}
                className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
                title={isMinimizedBody ? "Expand Sticky Notes Body" : "Collapse Sticky Notes Body"}
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
              
              {/* Minimize to Floating Mic Pill */}
              <button
                type="button"
                onClick={() => {
                  setIsMinimizedBody(false);
                  setActiveMode('compact');
                }}
                className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
                title="Minimize to Floating Mic Pill"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!isMinimizedBody && (
            <div className="p-3 space-y-3 max-h-[380px] overflow-y-auto">
            {/* Color Palette Selector */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Note Color:</span>
              <div className="flex items-center gap-1.5">
                {(['amber', 'sky', 'emerald', 'rose', 'purple'] as const).map(color => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setSelectedColor(color)}
                    className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                      color === 'amber' ? 'bg-amber-400' :
                      color === 'sky' ? 'bg-sky-400' :
                      color === 'emerald' ? 'bg-emerald-400' :
                      color === 'rose' ? 'bg-rose-400' :
                      'bg-purple-400'
                    } ${selectedColor === color ? 'ring-2 ring-slate-900 dark:ring-white scale-110' : 'opacity-70'}`}
                  />
                ))}
              </div>
            </div>

            {/* Note Input Box with Voice Dictation Trigger */}
            <div className="space-y-2">
              <div className="relative">
                <textarea
                  rows={2}
                  placeholder="Type note or click mic to dictate..."
                  value={noteInput}
                  onChange={e => setNoteInput(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50 resize-none"
                />
                
                {/* Inline Voice Dictation Button */}
                <button
                  type="button"
                  onClick={() => {
                    if (onToggleListening) onToggleListening();
                  }}
                  className={`absolute right-2 bottom-2 p-1.5 rounded-lg transition-colors cursor-pointer ${
                    isListening ? 'bg-rose-600 text-white animate-pulse' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-amber-500'
                  }`}
                  title={isListening ? "Listening... Speak to add text" : "Click to dictate note by voice"}
                >
                  <Mic className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[10px] text-slate-400">
                  {isListening ? '🎙️ Listening... Speaking appends text' : 'Voice dictation enabled'}
                </span>
                <button
                  type="button"
                  disabled={!noteInput.trim()}
                  onClick={() => handleAddNote()}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Note</span>
                </button>
              </div>
            </div>

            {/* List of Quick Notes */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              {notes.length === 0 ? (
                <div className="text-center py-4 text-xs text-slate-400 italic">
                  No quick sticky notes saved. Type above or speak to create one.
                </div>
              ) : (
                notes.map(n => (
                  <div
                    key={n.id}
                    className={`p-2.5 rounded-xl border flex items-start justify-between gap-2 text-xs ${
                      COLOR_MAP[n.color] || COLOR_MAP.amber
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <p className="leading-snug break-words">{n.text}</p>
                      <span className="text-[9px] opacity-70 block">{n.createdAt}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteNote(n.id)}
                      className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                      title="Delete Note"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
          )}
        </div>
      )}

      {/* MODE 3: QUICK GLOBAL SEARCH DRAWER */}
      {activeMode === 'search' && (
        <div className="w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in duration-150">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="bg-gradient-to-r from-sky-700 via-indigo-800 to-slate-900 text-white p-3 flex items-center justify-between cursor-grab active:cursor-grabbing"
          >
            <div className="flex items-center gap-2">
              <GripVertical className="w-4 h-4 text-sky-200" />
              <Search className="w-4 h-4 text-sky-300" />
              <span className="text-xs font-bold">Quick Global Search</span>
            </div>

            <button
              type="button"
              onClick={() => setActiveMode('compact')}
              className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-3 space-y-3">
            <div className="relative">
              <input
                type="text"
                placeholder="Search students, staff, fees, classes..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && onOpenSearch) {
                    onOpenSearch(searchQuery);
                    setActiveMode('compact');
                  }
                }}
                className="w-full text-xs pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
            </div>

            <button
              type="button"
              onClick={() => {
                if (onOpenSearch) {
                  onOpenSearch(searchQuery);
                  setActiveMode('compact');
                }
              }}
              className="w-full py-2 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-200" />
              <span>Open Universal Spotlight (⌘K)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
