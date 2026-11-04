import React, { useState, useMemo, useEffect } from 'react';
import {
  Mic,
  Volume2,
  VolumeX,
  X,
  Sparkles,
  Zap,
  CheckCircle2,
  Search,
  CreditCard,
  Plus,
  Users,
  GraduationCap,
  CalendarCheck,
  FileText,
  Clock,
  BookOpen,
  Bus,
  ShieldCheck,
  Keyboard,
  Sun,
  Moon,
  Printer,
  Smartphone,
  Check,
  Copy,
  ArrowRight,
  Info,
  History,
  Lock,
  Database,
  Wifi,
  DollarSign,
  Award,
  Calendar,
  Building,
  Box,
  Monitor,
  Flame,
  RotateCcw,
  BarChart3,
  TrendingUp,
  Sliders,
  Radio,
  SlidersHorizontal,
  Volume1,
  Waves,
  MessageSquare,
  Settings,
  HelpCircle,
  Play
} from 'lucide-react';
import { NavItemKey } from './Sidebar';
import { VoiceParsedIntent } from '../hooks/useVoiceControl';
import {
  getTopUsedCommands,
  recordCommandUsage,
  resetCommandUsage,
  CommandUsageItem,
  getCommandUsageMap
} from '../utils/voiceUsageTracker';

interface VoiceAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  isListening: boolean;
  transcript: string;
  interimTranscript: string;
  lastIntent: VoiceParsedIntent | null;
  commandHistory?: VoiceParsedIntent[];
  voiceFeedbackEnabled: boolean;
  voiceSensitivity?: number;
  wakeWord?: string;
  audioLevel?: number;
  onToggleListening: () => void;
  onToggleVoiceFeedback: (enabled: boolean) => void;
  onSensitivityChange?: (value: number) => void;
  onWakeWordChange?: (word: string) => void;
  onExecuteCommand: (cmd: string) => void;
  onNavigate: (tab: NavItemKey) => void;
}

export const VoiceAssistantModal: React.FC<VoiceAssistantModalProps> = ({
  isOpen,
  onClose,
  isListening,
  transcript,
  interimTranscript,
  lastIntent,
  commandHistory = [],
  voiceFeedbackEnabled,
  voiceSensitivity = 65,
  wakeWord = 'Hello Teqverse',
  audioLevel = 0,
  onToggleListening,
  onToggleVoiceFeedback,
  onSensitivityChange,
  onWakeWordChange,
  onExecuteCommand,
  onNavigate
}) => {
  const [activeTab, setActiveTab] = useState<'commands' | 'data-entry' | 'settings' | 'history'>('commands');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [topCommands, setTopCommands] = useState<CommandUsageItem[]>(() => getTopUsedCommands(5));
  const [usageMap, setUsageMap] = useState<Record<string, number>>(() => getCommandUsageMap());
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [localSensitivity, setLocalSensitivity] = useState<number>(voiceSensitivity);
  const [customWakeWordInput, setCustomWakeWordInput] = useState<string>(wakeWord);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);

  // Sync sensitivity and wake word prop changes
  useEffect(() => {
    setLocalSensitivity(voiceSensitivity);
  }, [voiceSensitivity]);

  useEffect(() => {
    setCustomWakeWordInput(wakeWord);
  }, [wakeWord]);

  // Sync command usage whenever event occurs or modal opens
  useEffect(() => {
    if (isOpen) {
      setTopCommands(getTopUsedCommands(5));
      setUsageMap(getCommandUsageMap());
    }

    const handleUsageUpdated = () => {
      setTopCommands(getTopUsedCommands(5));
      setUsageMap(getCommandUsageMap());
    };

    window.addEventListener('voice-command-usage-updated', handleUsageUpdated);
    return () => window.removeEventListener('voice-command-usage-updated', handleUsageUpdated);
  }, [isOpen]);

  // Dictation test state
  const [dictationText, setDictationText] = useState('Aarav Sharma Grade 10 Section A Phone 9876543210');
  const [extractedData, setExtractedData] = useState<Record<string, string>>({
    name: 'Aarav Sharma',
    classGrade: 'Grade 10',
    section: 'A',
    phone: '9876543210'
  });

  if (!isOpen) return null;

  const handleCopy = (cmd: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd(null), 2500);
  };

  const handleExecuteQuickAction = (phrase: string) => {
    recordCommandUsage(phrase);
    setTopCommands(getTopUsedCommands(5));
    setUsageMap(getCommandUsageMap());
    onExecuteCommand(phrase);
    onClose();
  };

  const handleResetUsageStats = () => {
    const fresh = resetCommandUsage();
    setTopCommands(fresh);
    setUsageMap(getCommandUsageMap());
    setShowResetConfirm(false);
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setLocalSensitivity(val);
    if (onSensitivityChange) {
      onSensitivityChange(val);
    }
  };

  const handlePresetSensitivity = (val: number) => {
    setLocalSensitivity(val);
    if (onSensitivityChange) {
      onSensitivityChange(val);
    }
  };

  const handleSaveWakeWord = (phraseToSave?: string) => {
    const targetWord = (phraseToSave || customWakeWordInput).trim() || 'Hello Teqverse';
    setCustomWakeWordInput(targetWord);
    if (onWakeWordChange) {
      onWakeWordChange(targetWord);
    }
    setSaveSuccessNotice(`Activation trigger wake-word updated to "${targetWord}" and saved to School Store Settings!`);
    setTimeout(() => setSaveSuccessNotice(null), 3500);
  };

  const handleResetWakeWord = () => {
    const defaultWord = 'Hello Teqverse';
    setCustomWakeWordInput(defaultWord);
    if (onWakeWordChange) {
      onWakeWordChange(defaultWord);
    }
    setSaveSuccessNotice(`Reset to default activation trigger: "${defaultWord}" and saved to School Store Settings!`);
    setTimeout(() => setSaveSuccessNotice(null), 3500);
  };

  const handleTestWakeWord = () => {
    onExecuteCommand(customWakeWordInput);
  };

  const handleParseDictation = (text: string) => {
    setDictationText(text);
    const payload: Record<string, string> = {};
    const nameM = text.match(/(?:name\s+)?([a-z\s]+?)(?=\s+(?:grade|class|phone|section)|$)/i);
    const classM = text.match(/(?:grade|class)\s+([0-9a-z]+)/i);
    const secM = text.match(/section\s+([a-z])/i);
    const phoneM = text.match(/(?:phone|mobile)\s+([0-9\s]+)/i);

    if (nameM) payload.name = nameM[1].trim();
    if (classM) payload.classGrade = `Grade ${classM[1]}`.trim();
    if (secM) payload.section = secM[1].toUpperCase().trim();
    if (phoneM) payload.phone = phoneM[1].replace(/\s+/g, '').trim();

    setExtractedData(payload);
  };

  // Helper to map icon name to Lucide Component
  const renderIconByName = (name: string, className = "w-4 h-4") => {
    switch (name) {
      case 'Search': return <Search className={className} />;
      case 'CreditCard': return <CreditCard className={className} />;
      case 'DollarSign': return <DollarSign className={className} />;
      case 'Plus': return <Plus className={className} />;
      case 'Users': return <Users className={className} />;
      case 'CalendarCheck': return <CalendarCheck className={className} />;
      case 'Clock': return <Clock className={className} />;
      case 'GraduationCap': return <GraduationCap className={className} />;
      case 'FileText': return <FileText className={className} />;
      case 'Award': return <Award className={className} />;
      case 'Printer': return <Printer className={className} />;
      case 'Moon': return <Moon className={className} />;
      case 'Sun': return <Sun className={className} />;
      case 'ShieldCheck': return <ShieldCheck className={className} />;
      case 'Bus': return <Bus className={className} />;
      case 'BookOpen': return <BookOpen className={className} />;
      case 'Keyboard': return <Keyboard className={className} />;
      case 'Smartphone': return <Smartphone className={className} />;
      case 'Lock': return <Lock className={className} />;
      default: return <Sparkles className={className} />;
    }
  };

  const wakeWordPresets = [
    { label: '👋 Hello Teqverse (Default)', phrase: 'Hello Teqverse' },
    { label: '⚡ Hey Teqverse', phrase: 'Hey Teqverse' },
    { label: '🎙️ OK Teqverse', phrase: 'OK Teqverse' },
    { label: '🏫 Hey School', phrase: 'Hey School' },
    { label: '🤖 Assistant', phrase: 'Assistant' },
    { label: '🌟 School Copilot', phrase: 'School Copilot' }
  ];

  const voiceCommandCategories = [
    {
      category: 'Universal Search & Fast Lookup',
      badge: 'High Priority',
      badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
      items: [
        { phrase: 'Universal search Aarav', action: 'Runs universal instant spotlight search for Aarav', icon: Search, tag: 'Universal' },
        { phrase: 'Search for Grade 10', action: 'Searches all scholars, classes & marks for Grade 10', icon: Search, tag: 'Universal' },
        { phrase: 'Search fee invoice 2026', action: 'Queries fee transactions and invoices by number', icon: CreditCard, tag: 'Finance' },
        { phrase: 'Lookup bus route 5', action: 'Locates transport vehicle, stops & driver info', icon: Bus, tag: 'Transport' },
        { phrase: 'Who is Dr. Sharma', action: 'Finds faculty profile, designation and subject assignment', icon: Users, tag: 'Staff' },
        { phrase: 'Search book Physics', action: 'Finds library books, authors and shelf locations', icon: BookOpen, tag: 'Library' },
        { phrase: 'Open universal search', action: 'Opens interactive Command Palette & Search Modal', icon: Search, tag: 'Command Palette' }
      ]
    },
    {
      category: 'Student Lifecycle & Admissions',
      badge: 'Academic',
      badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
      items: [
        { phrase: 'Add new student', action: 'Opens New Scholar Admission Registration Modal', icon: Plus, tag: 'Admission' },
        { phrase: 'Open students directory', action: 'Navigates to comprehensive Scholar Roster', icon: Users, tag: 'Navigation' },
        { phrase: 'Mark attendance', action: 'Opens Daily Roll-Call & Statutory Attendance Registry', icon: CalendarCheck, tag: 'Attendance' },
        { phrase: 'Open timetable', action: 'Displays Class Timetable & Bell Timing Schedules', icon: Clock, tag: 'Schedule' },
        { phrase: 'Generate ID cards', action: 'Navigates to Student & Staff RFID ID Card Generator', icon: GraduationCap, tag: 'Cards' },
        { phrase: 'Classes and sections', action: 'Opens Grade Matrix, Classrooms & Section Allocations', icon: BookOpen, tag: 'Classes' },
        { phrase: 'Filter Grade 10', action: 'Instantly filters active student directory by Grade 10', icon: Search, tag: 'Filter' }
      ]
    },
    {
      category: 'Financial Intelligence & Treasury',
      badge: 'Treasury',
      badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
      items: [
        { phrase: 'Open fees', action: 'Navigates to Fee Treasury, Collection & Billing Ledger', icon: CreditCard, tag: 'Fees' },
        { phrase: 'Collect fees', action: 'Opens Multi-Head Fee Collection & Tax Invoice counter', icon: DollarSign, tag: 'Collection' },
        { phrase: 'Open accounts', action: 'Navigates to Accounts, Daybook, Cashbook & Vouchers', icon: CreditCard, tag: 'Accounts' },
        { phrase: 'Open payroll', action: 'Navigates to Staff Payroll, Salary Calculation & Payslips', icon: CreditCard, tag: 'Payroll' }
      ]
    },
    {
      category: 'Examinations, Hall Tickets & Certificates',
      badge: 'Controller',
      badgeColor: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
      items: [
        { phrase: 'Open exams controller', action: 'Navigates to Examination Controller & Marks Entry', icon: FileText, tag: 'Exams' },
        { phrase: 'Generate hall tickets', action: 'Opens Board Exam Hall Ticket & Admit Card Generator', icon: FileText, tag: 'Hall Ticket' },
        { phrase: 'Issue transfer certificate', action: 'Opens Transfer Certificate (TC) & Bonafide Generator', icon: Award, tag: 'Certificate' },
        { phrase: 'Print document', action: 'Triggers instant document printing for active screen', icon: Printer, tag: 'Print' }
      ]
    },
    {
      category: 'Campus Logistics & Facilities',
      badge: 'Logistics',
      badgeColor: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
      items: [
        { phrase: 'Open transport', action: 'Opens Transport Fleet, Vehicle GPS Routes & Bus Stops', icon: Bus, tag: 'Transport' },
        { phrase: 'Open library', action: 'Navigates to Central Library Catalog & Book Circulation', icon: BookOpen, tag: 'Library' },
        { phrase: 'Open hostel', action: 'Opens Hostel, Boarding Rooms & Mess Management', icon: Building, tag: 'Hostel' },
        { phrase: 'Open inventory', action: 'Opens Campus Inventory & Lab Equipment Asset Register', icon: Box, tag: 'Inventory' },
        { phrase: 'Parent teacher meeting', action: 'Opens PTM Schedules, Agenda & Minutes Registry', icon: Calendar, tag: 'Meetings' },
        { phrase: 'School events', action: 'Opens Events Calendar, Invitations & Notice Circulars', icon: Calendar, tag: 'Events' }
      ]
    },
    {
      category: 'Administration & Security Governance',
      badge: 'Admin',
      badgeColor: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
      items: [
        { phrase: 'User roles', action: 'Opens RBAC Matrix, Permission Heatmap & Logs', icon: ShieldCheck, tag: 'RBAC' },
        { phrase: 'Data backup', action: 'Navigates to JSON Database Backup & System Snapshot', icon: Database, tag: 'Backup' },
        { phrase: 'Commercial license', action: 'Opens Commercial License, Quota Status & Upgrade Plans', icon: Award, tag: 'License' },
        { phrase: 'LAN offline mode', action: 'Opens LAN & Local Standalone Node Connection Status', icon: Wifi, tag: 'LAN' },
        { phrase: 'Lock session', action: 'Locks active screen to protect confidential school records', icon: Lock, tag: 'Security' }
      ]
    },
    {
      category: 'System Tools & Theme Controls',
      badge: 'Tools',
      badgeColor: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
      items: [
        { phrase: 'Switch to dark mode', action: 'Switches application visual theme to Dark Mode', icon: Moon, tag: 'Theme' },
        { phrase: 'Switch to light mode', action: 'Switches application visual theme to Light Mode', icon: Sun, tag: 'Theme' },
        { phrase: 'Toggle theme', action: 'Toggles between Dark and Light visual theme', icon: Moon, tag: 'Theme' },
        { phrase: 'Show keyboard shortcuts', action: 'Opens Comprehensive Keyboard Hotkeys Cheat Sheet', icon: Keyboard, tag: 'Shortcuts' },
        { phrase: 'Download APK', action: 'Opens Android APK Mobile App Hub', icon: Smartphone, tag: 'Mobile' },
        { phrase: 'Windows desktop app', action: 'Opens Windows PC Standalone Installer Hub', icon: Monitor, tag: 'Desktop' },
        { phrase: 'Mute voice feedback', action: 'Silences audio speech synthesis confirmations', icon: VolumeX, tag: 'Audio' },
        { phrase: 'Unmute voice feedback', action: 'Enables spoken audio confirmations', icon: Volume2, tag: 'Audio' }
      ]
    }
  ];

  // Filter commands by search query and category
  const filteredCategories = useMemo(() => {
    return voiceCommandCategories
      .map(cat => {
        if (selectedCategory !== 'All' && cat.category !== selectedCategory) {
          return null;
        }

        const filteredItems = cat.items.filter(item => {
          if (!searchTerm) return true;
          const term = searchTerm.toLowerCase();
          return (
            item.phrase.toLowerCase().includes(term) ||
            item.action.toLowerCase().includes(term) ||
            item.tag.toLowerCase().includes(term)
          );
        });

        if (filteredItems.length === 0) return null;

        return {
          ...cat,
          items: filteredItems
        };
      })
      .filter(Boolean) as typeof voiceCommandCategories;
  }, [searchTerm, selectedCategory]);

  const allCategoryNames = ['All', ...voiceCommandCategories.map(c => c.category)];

  // Compute total executions across all commands
  const totalExecutions = useMemo(() => {
    return Object.values(usageMap).reduce((sum, v) => sum + v, 0);
  }, [usageMap]);

  // Voice Sensitivity classification labels
  const sensitivityLabel = useMemo(() => {
    if (localSensitivity <= 40) {
      return {
        title: 'Noisy Environment Mode',
        desc: 'High noise gating. Filters out loud classroom, hallway, and background chatter.',
        color: 'text-amber-500 dark:text-amber-400',
        badgeBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
      };
    } else if (localSensitivity <= 75) {
      return {
        title: 'Balanced Normal',
        desc: 'Standard audio sensitivity for office, desk, or medium room volume.',
        color: 'text-sky-500 dark:text-sky-400',
        badgeBg: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30'
      };
    } else {
      return {
        title: 'Quiet / Whisper Mode',
        desc: 'Low threshold boost. Picks up soft speech, quiet voices, or distant microphones.',
        color: 'text-emerald-500 dark:text-emerald-400',
        badgeBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
      };
    }
  }, [localSensitivity]);

  const triggerThreshold = Math.max(10, 100 - localSensitivity);
  const isGateOpen = audioLevel >= triggerThreshold;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-xs overflow-y-auto animate-in fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-sky-50 via-indigo-50/40 to-slate-50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800">
          <div className="flex items-center gap-3">
            <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-white shadow-lg transition-all ${
              isListening
                ? 'bg-gradient-to-br from-red-500 to-rose-600 shadow-red-500/30 animate-pulse'
                : 'bg-gradient-to-br from-sky-500 to-indigo-600 shadow-sky-500/20'
            }`}>
              <Mic className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  Voice-Controlled Navigation & Universal Voice AI
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 font-mono flex items-center gap-1">
                  <MessageSquare className="w-2.5 h-2.5" />
                  Wake: "{customWakeWordInput}"
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Say "{customWakeWordInput} [command]" (e.g. "{customWakeWordInput} universal search Aarav" or "{customWakeWordInput} open fees") to trigger actions.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => onToggleVoiceFeedback(!voiceFeedbackEnabled)}
              className={`p-2 rounded-xl border transition-colors cursor-pointer text-xs flex items-center gap-1.5 font-bold ${
                voiceFeedbackEnabled
                  ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-300 dark:border-slate-700'
              }`}
              title="Toggle Spoken Audio Confirmation"
            >
              {voiceFeedbackEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span className="hidden sm:inline">{voiceFeedbackEnabled ? 'Audio ON' : 'Audio Muted'}</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Live Speech Recognition Waveform & Action Banner */}
        <div className="p-4 sm:p-5 bg-slate-900 text-white border-b border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 w-full sm:w-auto">
            <button
              onClick={onToggleListening}
              className={`px-5 py-3 rounded-2xl font-black text-xs shadow-lg flex items-center justify-center gap-2.5 cursor-pointer transition-all active:scale-95 ${
                isListening
                  ? 'bg-gradient-to-r from-red-500 to-rose-600 text-white shadow-red-500/30 ring-2 ring-red-400/60 animate-pulse'
                  : 'bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white shadow-sky-500/20'
              }`}
            >
              <Mic className="w-4 h-4" />
              <span>{isListening ? 'Stop Listening' : 'Start Voice Control'}</span>
            </button>

            {/* Pulsing Audio Waveform Simulation */}
            <div className="flex items-center gap-1 h-6">
              {[40, 70, 30, 90, 60, 100, 50, 80, 40].map((h, i) => (
                <span
                  key={i}
                  className={`w-1 rounded-full transition-all duration-150 ${
                    isListening ? 'bg-sky-400 animate-pulse' : 'bg-slate-700'
                  }`}
                  style={{
                    height: isListening ? `${Math.max(20, (h * (i % 2 === 0 ? 1 : 0.6)))}%` : '20%',
                    animationDelay: `${i * 80}ms`
                  }}
                />
              ))}
            </div>
          </div>

          {/* Real-time speech transcript feedback */}
          <div className="flex-1 text-right max-w-md w-full">
            <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
              {isListening ? '🎙️ Listening to microphone...' : 'Speech Status: Standby'}
            </div>
            <div className="text-sm font-semibold truncate text-sky-300">
              {interimTranscript ? (
                <span>"{interimTranscript}..."</span>
              ) : transcript ? (
                <span>"{transcript}"</span>
              ) : (
                <span className="text-slate-500 italic text-xs">Say "{customWakeWordInput} open fees" or "{customWakeWordInput} universal search"...</span>
              )}
            </div>
          </div>
        </div>

        {/* Tab Navigation & Search Bar */}
        <div className="px-6 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 overflow-x-auto text-xs font-bold">
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setActiveTab('commands')}
              className={`px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'commands'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>Voice Directory & Suggestions</span>
            </button>

            <button
              onClick={() => setActiveTab('settings')}
              className={`px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Trigger & Audio Settings</span>
            </button>

            <button
              onClick={() => setActiveTab('data-entry')}
              className={`px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'data-entry'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Zap className="w-4 h-4" />
              <span>Speech-to-Text Data Entry</span>
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Usage Tracker & Logs ({commandHistory.length})</span>
            </button>
          </div>

          {activeTab === 'commands' && (
            <div className="relative w-48 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Filter voice commands..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-sky-500"
              />
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6 custom-scrollbar">
          
          {/* TAB 1: Voice Commands Directory with Top 5 Quick Actions */}
          {activeTab === 'commands' && (
            <div className="space-y-6">

              {/* TOP 5 MOST FREQUENTLY USED COMMANDS SECTION (Usage Tracker Quick Actions) */}
              <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-slate-50 dark:from-amber-950/30 dark:via-orange-950/15 dark:to-slate-900 border border-amber-500/30 dark:border-amber-500/20 shadow-sm space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center text-white shadow-md shadow-amber-500/20">
                      <Flame className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                          Top 5 Most Frequently Used Voice Commands
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 uppercase tracking-wider font-mono">
                          Live AI Tracker
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Ranked dynamically by your usage frequency. Click any button to execute instantly.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {showResetConfirm ? (
                      <div className="flex items-center gap-1.5 text-xs bg-white dark:bg-slate-900 p-1 rounded-xl border border-rose-500/30">
                        <span className="text-[10px] text-rose-500 px-1 font-bold">Reset stats?</span>
                        <button
                          onClick={handleResetUsageStats}
                          className="px-2 py-0.5 bg-rose-500 text-white rounded-lg text-[10px] font-bold hover:bg-rose-600 cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          onClick={() => setShowResetConfirm(false)}
                          className="px-2 py-0.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg text-[10px] font-bold hover:bg-slate-300 cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setShowResetConfirm(true)}
                        className="px-2.5 py-1.5 rounded-xl text-[10.5px] font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 bg-white/70 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex items-center gap-1.5 hover:bg-white dark:hover:bg-slate-900 transition-colors cursor-pointer"
                        title="Reset command usage frequencies"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span className="hidden sm:inline">Reset Stats</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 5 Quick Action Grid Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5 pt-1">
                  {topCommands.map((cmd, index) => {
                    const rankBadgeColors = [
                      'bg-amber-500 text-white border-amber-400 shadow-amber-500/30', // #1 Gold
                      'bg-slate-300 dark:bg-slate-700 text-slate-900 dark:text-white border-slate-400', // #2 Silver
                      'bg-orange-600 text-white border-orange-500', // #3 Bronze
                      'bg-sky-500 text-white border-sky-400', // #4 Sky
                      'bg-purple-500 text-white border-purple-400' // #5 Purple
                    ];

                    const rankLabels = ['#1', '#2', '#3', '#4', '#5'];

                    return (
                      <button
                        key={cmd.phrase}
                        onClick={() => handleExecuteQuickAction(cmd.phrase)}
                        className="group relative p-3 rounded-2xl bg-white dark:bg-slate-900 border border-amber-500/20 dark:border-slate-800 hover:border-amber-500 hover:shadow-lg dark:hover:border-amber-400/60 transition-all duration-150 text-left flex flex-col justify-between cursor-pointer overflow-hidden"
                      >
                        {/* Top Meta row */}
                        <div className="flex items-center justify-between gap-1 mb-2">
                          <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black border shadow-xs ${rankBadgeColors[index] || 'bg-slate-500 text-white'}`}>
                            {rankLabels[index] || `#${index + 1}`}
                          </span>

                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center gap-1 font-mono">
                            <Flame className="w-2.5 h-2.5" />
                            {cmd.count} uses
                          </span>
                        </div>

                        {/* Middle Action title */}
                        <div className="space-y-1 my-1">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                              {renderIconByName(cmd.iconName, "w-3.5 h-3.5")}
                            </div>
                            <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                              "{cmd.phrase}"
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-tight">
                            {cmd.action}
                          </p>
                        </div>

                        {/* Bottom Quick-Action Run Button */}
                        <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10.5px] font-bold text-amber-600 dark:text-amber-400 group-hover:text-amber-500">
                          <span>Quick Action</span>
                          <div className="w-5 h-5 rounded-full bg-amber-500/10 flex items-center justify-center group-hover:translate-x-0.5 transition-transform">
                            <ArrowRight className="w-3 h-3" />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Category Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
                {allCategoryNames.map(catName => (
                  <button
                    key={catName}
                    onClick={() => setSelectedCategory(catName)}
                    className={`px-3 py-1 rounded-full font-bold whitespace-nowrap transition-colors cursor-pointer text-[11px] ${
                      selectedCategory === catName
                        ? 'bg-sky-500 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {catName}
                  </button>
                ))}
              </div>

              {filteredCategories.length === 0 ? (
                <div className="p-12 text-center text-slate-400 text-xs">
                  No voice commands match "{searchTerm}". Try "universal search", "fees", "student", or "dark mode".
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredCategories.map(cat => (
                    <div
                      key={cat.category}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-sky-500" />
                          {cat.category}
                        </h3>
                        {cat.badge && (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${cat.badgeColor}`}>
                            {cat.badge}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        {cat.items.map(item => {
                          const Icon = item.icon;
                          const isCopied = copiedCmd === item.phrase;
                          const itemUsage = usageMap[item.phrase] || 0;

                          return (
                            <div
                              key={item.phrase}
                              className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 hover:border-sky-500/40 transition-colors group"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <div className="w-7 h-7 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                                  <Icon className="w-3.5 h-3.5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate flex items-center gap-1.5">
                                    <span>"{item.phrase}"</span>
                                    {itemUsage > 0 && (
                                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-mono font-bold">
                                        {itemUsage}x
                                      </span>
                                    )}
                                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono">
                                      {item.tag}
                                    </span>
                                  </div>
                                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                                    {item.action}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  onClick={() => handleCopy(item.phrase)}
                                  className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                                  title="Copy Voice Phrase"
                                >
                                  {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                                </button>

                                <button
                                  onClick={() => handleExecuteQuickAction(item.phrase)}
                                  className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 font-bold text-[10.5px] flex items-center gap-1 cursor-pointer transition-all"
                                >
                                  <span>Try</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: TRIGGER & AUDIO SETTINGS (Custom Wake Word & Voice Sensitivity) */}
          {activeTab === 'settings' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              
              {/* Success Notification */}
              {saveSuccessNotice && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-2 animate-in slide-in-from-top-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>{saveSuccessNotice}</span>
                </div>
              )}

              {/* CARD 1: Custom Wake Word / Activation Trigger Phrase Configuration */}
              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">
                          Custom Voice Activation Trigger ("Wake Word")
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 font-mono">
                          Active: "{customWakeWordInput}"
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Customize the phrase that activates your voice assistant instead of the default "Hello Teqverse".
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={handleResetWakeWord}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-750 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset to Default</span>
                  </button>
                </div>

                {/* Wake Word Input & Save Row */}
                <div className="space-y-2 pt-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Activation Phrase / Custom Trigger Name</span>
                    <span className="text-[11px] font-normal text-slate-400 font-mono">
                      e.g., "Hello Teqverse", "Hey Teqverse", "School Copilot"
                    </span>
                  </label>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Mic className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={customWakeWordInput}
                        onChange={e => setCustomWakeWordInput(e.target.value)}
                        placeholder="Enter custom activation phrase (e.g. Hello Teqverse, Hey School)..."
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl text-xs font-bold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                      />
                    </div>

                    <button
                      onClick={() => handleSaveWakeWord()}
                      className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-sky-600/20 cursor-pointer transition-all active:scale-95 shrink-0"
                    >
                      <Check className="w-4 h-4" />
                      <span>Save Trigger</span>
                    </button>

                    <button
                      onClick={handleTestWakeWord}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all shrink-0"
                      title="Simulate speaking the wake word trigger"
                    >
                      <Zap className="w-3.5 h-3.5 text-amber-500" />
                      <span>Test Trigger</span>
                    </button>
                  </div>
                </div>

                {/* Quick Presets for Wake Word */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-[10.5px] font-bold text-slate-400 uppercase font-mono tracking-wider">
                    Quick Trigger Presets:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {wakeWordPresets.map(preset => (
                      <button
                        key={preset.phrase}
                        onClick={() => {
                          setCustomWakeWordInput(preset.phrase);
                          handleSaveWakeWord(preset.phrase);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          customWakeWordInput.toLowerCase() === preset.phrase.toLowerCase()
                            ? 'bg-sky-500 text-white border-sky-400 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-950 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Usage Example Help Note */}
                <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 text-xs text-sky-900 dark:text-sky-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    How to Use Your Custom Trigger:
                  </div>
                  <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    Say your custom trigger before any voice command — for example: 
                    <code className="mx-1 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 text-sky-600 dark:text-sky-300 font-bold font-mono">
                      "{customWakeWordInput} universal search Aarav"
                    </code> or 
                    <code className="mx-1 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 text-sky-600 dark:text-sky-300 font-bold font-mono">
                      "{customWakeWordInput} open fees"
                    </code>.
                  </p>
                </div>
              </div>

              {/* CARD 2: Voice Sensitivity & Noise Gate Threshold */}
              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                      <SlidersHorizontal className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">
                          Microphone Input Sensitivity & Noise Filter
                        </h3>
                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border font-mono ${sensitivityLabel.badgeBg}`}>
                          {localSensitivity}% • {sensitivityLabel.title}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {sensitivityLabel.desc}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Sensitivity Slider Controls */}
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      Audio Gain / Sensitivity Threshold
                    </span>
                    <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                      {localSensitivity}%
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                      <span>10% (Max Noise Gate)</span>
                      <span>50% (Normal)</span>
                      <span>100% (High Sensitivity / Whisper)</span>
                    </div>
                    <input
                      type="range"
                      min="10"
                      max="100"
                      step="5"
                      value={localSensitivity}
                      onChange={handleSliderChange}
                      className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-sky-500 focus:outline-hidden"
                    />
                  </div>

                  {/* Environment Presets */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      onClick={() => handlePresetSensitivity(30)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        localSensitivity === 30
                          ? 'bg-amber-500 text-white border-amber-400 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      🔇 Noisy Environment (30%)
                    </button>
                    <button
                      onClick={() => handlePresetSensitivity(65)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        localSensitivity === 65
                          ? 'bg-sky-500 text-white border-sky-400 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      ⚖️ Balanced Normal (65%)
                    </button>
                    <button
                      onClick={() => handlePresetSensitivity(90)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        localSensitivity === 90
                          ? 'bg-emerald-500 text-white border-emerald-400 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      📢 Quiet Room / Whisper (90%)
                    </button>
                  </div>

                  {/* Real-Time Audio Level & Gate Status Box */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1.5 font-bold">
                        <Waves className="w-3.5 h-3.5 text-sky-500" />
                        Live Microphone VU Level & Gate Trigger
                      </span>
                      <span className={isListening && isGateOpen ? 'text-emerald-500 font-bold' : 'text-slate-400'}>
                        {isListening
                          ? isGateOpen
                            ? '🟢 Voice Gate: Capturing Speech'
                            : '⚪ Room Noise Filtered Out'
                          : 'Mic Standby (Press Start to Test)'}
                      </span>
                    </div>

                    <div className="relative w-full h-3 rounded-full bg-slate-200 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-75 rounded-full ${
                          isGateOpen
                            ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-sky-400'
                            : 'bg-slate-400 dark:bg-slate-700'
                        }`}
                        style={{ width: `${isListening ? Math.max(4, audioLevel) : 4}%` }}
                      />

                      {/* Threshold Line */}
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-10 shadow-xs"
                        style={{ left: `${triggerThreshold}%` }}
                        title={`Voice Trigger Threshold: ${triggerThreshold}%`}
                      />
                    </div>
                  </div>
                </div>
              </div>

            </div>
          )}

          {/* TAB 3: Speech-to-Text Data Entry */}
          {activeTab === 'data-entry' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 flex items-start gap-3">
                <Info className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <div className="text-xs text-sky-900 dark:text-sky-200 leading-relaxed">
                  <strong>Hands-Free Speech Data Entry</strong>: Staff can dictate scholar admission details or fee payments continuously. The natural language parser automatically isolates Scholar Name, Class Grade, Section, and Phone Number.
                </div>
              </div>

              {/* Dictation Playground */}
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Mic className="w-4 h-4 text-emerald-500" />
                    Speech Input Transcript
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    Real-time NLP Entity Parser
                  </span>
                </div>

                <textarea
                  rows={3}
                  value={dictationText}
                  onChange={e => handleParseDictation(e.target.value)}
                  placeholder="Dictate student admission details (e.g. 'Rahul Sharma Grade 10 Section A Phone 9876543210')..."
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs font-sans focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                />

                {/* Extracted Structured Entity Chips */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Extracted Scholar Form Attributes:
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 block font-mono">SCHOLAR NAME</span>
                      <span className="text-xs font-bold text-sky-600 dark:text-sky-400 truncate block">
                        {extractedData.name || '—'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 block font-mono">CLASS GRADE</span>
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 truncate block">
                        {extractedData.classGrade || '—'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 block font-mono">SECTION</span>
                      <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 truncate block">
                        {extractedData.section || '—'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 block font-mono">PARENT PHONE</span>
                      <span className="text-xs font-bold text-amber-600 dark:text-amber-400 truncate block">
                        {extractedData.phone || '—'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={() => {
                      onNavigate('students');
                      window.dispatchEvent(
                        new CustomEvent('voice-data-entry-student', {
                          detail: extractedData
                        })
                      );
                      onClose();
                    }}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-md shadow-emerald-600/20"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Apply to Student Admission Form</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Command Usage Tracker Analytics & Voice Logs */}
          {activeTab === 'history' && (
            <div className="space-y-6">

              {/* Usage Analytics Breakdown Banner */}
              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                        Command Frequency & Usage Analytics
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Tracks cumulative usage across voice commands and one-click quick actions.
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-xs font-mono text-slate-400">Total Recorded Calls</span>
                    <div className="text-base font-black text-sky-600 dark:text-sky-400 font-mono">
                      {totalExecutions}
                    </div>
                  </div>
                </div>

                {/* Frequency Leaderboard Progress Bars */}
                <div className="space-y-2.5 pt-2">
                  <span className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider block">
                    Top 5 Frequently Used Commands Breakdown
                  </span>
                  <div className="space-y-2">
                    {topCommands.map((cmd, idx) => {
                      const percentage = totalExecutions > 0 ? Math.round((cmd.count / totalExecutions) * 100) : 0;
                      const barColors = [
                        'bg-amber-500',
                        'bg-sky-500',
                        'bg-emerald-500',
                        'bg-purple-500',
                        'bg-rose-500'
                      ];

                      return (
                        <div key={cmd.phrase} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200">
                              <span className="w-4 text-slate-400 font-mono text-[11px]">#{idx + 1}</span>
                              <span>"{cmd.phrase}"</span>
                              <span className="text-[10px] text-slate-400 font-normal">({cmd.category})</span>
                            </div>
                            <div className="flex items-center gap-2 font-mono text-[11px]">
                              <span className="font-bold text-slate-700 dark:text-slate-300">{cmd.count} uses</span>
                              <span className="text-slate-400">({percentage}%)</span>
                            </div>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${barColors[idx] || 'bg-sky-500'}`}
                              style={{ width: `${Math.max(5, percentage)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Command History Log (Last 10 Executed Voice Commands with One-Click Re-Trigger) */}
              <div className="space-y-3.5 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8.5 h-8.5 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                      <History className="w-4.5 h-4.5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                          Command History Log
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 uppercase font-mono">
                          Last 10 Executed Commands
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Displays recent executed voice commands. Click "Re-trigger Action" to instantly re-run any command.
                      </p>
                    </div>
                  </div>

                  <span className="text-xs font-mono font-bold text-slate-400">
                    {commandHistory.length} total captured
                  </span>
                </div>

                {commandHistory.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 text-slate-400 text-xs">
                    No voice commands executed yet. Speak or click any command in the directory to populate your history log.
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    {commandHistory.slice(0, 10).map((item, idx) => (
                      <div
                        key={`${item.rawTranscript}-${idx}`}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-indigo-500/40 transition-all flex items-center justify-between gap-3 text-xs group"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-6 h-6 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-mono font-bold text-[10px] shrink-0">
                            #{idx + 1}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-slate-900 dark:text-white text-xs">
                                "{item.rawTranscript}"
                              </span>
                              <span className="px-2 py-0.2 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-[9px] uppercase font-bold">
                                {item.actionType}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {item.feedbackMessage}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.timestamp && (
                            <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
                              {item.timestamp}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => handleExecuteQuickAction(item.rawTranscript)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[10.5px] flex items-center gap-1.5 cursor-pointer transition-all shadow-xs shrink-0 active:scale-95"
                            title={`Re-trigger command: "${item.rawTranscript}"`}
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Re-trigger Action</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 px-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Keyboard className="w-4 h-4 text-sky-500" />
            <span>Shortcut: Press <strong>Ctrl + Shift + V</strong> anywhere to toggle voice listener</span>
          </div>

          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};
