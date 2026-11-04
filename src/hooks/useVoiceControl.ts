import { useState, useEffect, useRef, useCallback } from 'react';
import { NavItemKey } from '../components/Sidebar';
import { SchoolStoreData } from '../types';
import { hasPermission, PermissionActionType } from '../services/permissionService';
import { androidPermissionService } from '../services/androidPermissionService';
import { recordCommandUsage } from '../utils/voiceUsageTracker';

export interface VoiceParsedIntent {
  rawTranscript: string;
  actionType:
    | 'navigate'
    | 'open_modal'
    | 'toggle_theme'
    | 'print'
    | 'search'
    | 'data_entry'
    | 'voice_setting'
    | 'filter'
    | 'quick_action'
    | 'unknown';
  targetTab?: NavItemKey;
  modalName?:
    | 'add-student'
    | 'shortcuts'
    | 'apk'
    | 'windows'
    | 'import'
    | 'search'
    | 'voice-modal'
    | 'license'
    | 'lan-offline'
    | 'lock'
    | 'ai-assistant'
    | 'ocr-modal'
    | 'ai-control';
  searchQuery?: string;
  dataPayload?: Record<string, string>;
  filterGrade?: string;
  feedbackMessage: string;
  confidence: number;
  timestamp?: string;
}

export interface VoiceControlOptions {
  store?: SchoolStoreData;
  currentRole?: string;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onNavigate?: (tab: NavItemKey) => void;
  onOpenAddStudent?: () => void;
  onOpenShortcuts?: () => void;
  onOpenApkModal?: () => void;
  onOpenWindowsModal?: () => void;
  onOpenImport?: () => void;
  onOpenSearch?: (initialQuery?: string) => void;
  onOpenVoiceModal?: () => void;
  onOpenLicense?: () => void;
  onOpenAiAssistant?: () => void;
  onOpenOcrModal?: () => void;
  onOpenAiControl?: () => void;
  onToggleTheme?: (targetTheme?: 'light' | 'dark') => void;
  onLockSession?: () => void;
  enableVoiceFeedback?: boolean;
}

// Check speech recognition browser compatibility
const SpeechRecognition =
  typeof window !== 'undefined'
    ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    : null;

export function useVoiceControl(options: VoiceControlOptions = {}) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lastIntent, setLastIntent] = useState<VoiceParsedIntent | null>(null);
  const [isSupported] = useState<boolean>(!!SpeechRecognition);
  const [voiceFeedbackEnabled, setVoiceFeedbackEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  
  // Persisted Last 10-20 Executed Commands History
  const [commandHistory, setCommandHistory] = useState<VoiceParsedIntent[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = localStorage.getItem('teqverse_voice_command_history');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [
      {
        rawTranscript: 'universal search Aarav',
        actionType: 'search',
        searchQuery: 'Aarav',
        feedbackMessage: 'Universal Search for "Aarav"',
        confidence: 0.98,
        timestamp: '10:15 AM'
      },
      {
        rawTranscript: 'open fees',
        actionType: 'navigate',
        targetTab: 'fees',
        feedbackMessage: 'Navigating to Fee Treasury & Billing Portal',
        confidence: 0.96,
        timestamp: '09:42 AM'
      }
    ];
  });
  
  const [audioLevel, setAudioLevel] = useState<number>(0);

  // Custom Wake Word Activation Phrase (stored in school store settings and localStorage)
  const [wakeWord, setWakeWordState] = useState<string>(() => {
    if (typeof window === 'undefined') return 'Hello Teqverse';
    try {
      if (options.store?.voiceSettings?.wakeWord) return options.store.voiceSettings.wakeWord;
      if (options.store?.profile?.wakeWord) return options.store.profile.wakeWord;
      const saved = localStorage.getItem('teqverse_voice_wake_word');
      return saved && saved.trim() ? saved.trim() : 'Hello Teqverse';
    } catch {
      return 'Hello Teqverse';
    }
  });

  const setWakeWord = useCallback((newWord: string) => {
    const trimmed = newWord.trim() || 'Hello Teqverse';
    setWakeWordState(trimmed);
    try {
      localStorage.setItem('teqverse_voice_wake_word', trimmed);
    } catch (e) {
      // ignore
    }

    // Persist directly into School Store Settings
    if (options.onUpdateStore) {
      options.onUpdateStore(prev => ({
        ...prev,
        profile: {
          ...prev.profile,
          wakeWord: trimmed
        },
        voiceSettings: {
          ...(prev.voiceSettings || {}),
          wakeWord: trimmed
        }
      }));
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('voice-wake-word-updated', {
          detail: { wakeWord: trimmed }
        })
      );
    }
  }, [options.onUpdateStore]);

  // Voice Sensitivity state (10% to 100%, default 65%)
  const [voiceSensitivity, setVoiceSensitivityState] = useState<number>(() => {
    if (typeof window === 'undefined') return 65;
    try {
      const saved = localStorage.getItem('teqverse_voice_sensitivity');
      return saved ? Math.max(10, Math.min(100, Number(saved))) : 65;
    } catch {
      return 65;
    }
  });

  const setVoiceSensitivity = useCallback((val: number) => {
    const clamped = Math.max(10, Math.min(100, Math.round(val)));
    setVoiceSensitivityState(clamped);
    try {
      localStorage.setItem('teqverse_voice_sensitivity', String(clamped));
    } catch (e) {
      // ignore
    }
  }, []);

  const recognitionRef = useRef<any>(null);
  const isManuallyStoppedRef = useRef(false);
  const hasPermissionErrorRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Optional voice audio confirmation
  const speakFeedback = useCallback((text: string) => {
    if (!voiceFeedbackEnabled || typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.05;
      utterance.pitch = 1.0;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('Speech synthesis not available', e);
    }
  }, [voiceFeedbackEnabled]);

  // Parse natural language voice commands
  const parseCommand = useCallback(
    (text: string): VoiceParsedIntent => {
      let normalized = text.toLowerCase().trim();
      const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      // Check custom wake word or common activation variations
      const cleanCustomWakeWord = wakeWord.toLowerCase().trim();
      const wakeWordVariations = Array.from(
        new Set([
          cleanCustomWakeWord,
          'hello teqverse',
          'hey teqverse',
          'hi teqverse',
          'ok teqverse',
          'teqverse'
        ])
      );

      // Check if the input is exclusively the wake word
      for (const ww of wakeWordVariations) {
        if (normalized === ww || normalized === ww + '.' || normalized === ww + '!') {
          return {
            rawTranscript: text,
            actionType: 'voice_setting',
            feedbackMessage: `Wake word "${wakeWord}" active! Ready for command. Try saying "Universal search Aarav" or "Open fees".`,
            confidence: 0.99,
            timestamp: nowTime
          };
        }
      }

      // If spoken phrase begins with the wake word, strip the wake word prefix before parsing
      for (const ww of wakeWordVariations) {
        if (normalized.startsWith(ww + ' ') || normalized.startsWith(ww + ',') || normalized.startsWith(ww + ':')) {
          normalized = normalized.slice(ww.length + 1).trim();
          break;
        }
      }

      // Voice setting: Change / Set Wake Word via Voice Command
      const changeWakeMatch = normalized.match(/(?:change|set|update)\s+wake\s+word\s+(?:to|as)\s+([a-z0-9\s]+)/i);
      if (changeWakeMatch && changeWakeMatch[1]) {
        const rawNewWord = changeWakeMatch[1].trim();
        const formattedWord = rawNewWord.charAt(0).toUpperCase() + rawNewWord.slice(1);
        return {
          rawTranscript: text,
          actionType: 'voice_setting',
          dataPayload: { wakeWord: formattedWord },
          feedbackMessage: `Activation trigger wake word updated to "${formattedWord}"`,
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // 1. Universal Search Commands (Explicit & Query Searches)
      // e.g. "universal search Aarav", "search for Vihaan", "find invoice 2026", "lookup bus route 5", "who is Sharma"
      const searchPrefixMatch = normalized.match(/^(?:universal\s+search|search\s+for|search\s+scholar|search\s+student|search\s+staff|search\s+teacher|search\s+bus|search\s+book|search\s+fee|search\s+invoice|search\s+role|search|find|lookup|locate|query|who\s+is|where\s+is)\s+(.+)$/i);
      
      if (searchPrefixMatch && searchPrefixMatch[1]) {
        let query = searchPrefixMatch[1].trim();
        // Clean leading auxiliary words if present
        query = query.replace(/^(?:for|the|scholar|student|staff|teacher|record|in\s+database)\s+/i, '').trim();

        if (query) {
          return {
            rawTranscript: text,
            actionType: 'search',
            searchQuery: query,
            feedbackMessage: `Universal Search for "${query}"`,
            confidence: 0.96,
            timestamp: nowTime
          };
        }
      }

      // Standalone Universal Search Modal Triggers
      if (
        normalized === 'universal search' ||
        normalized === 'open universal search' ||
        normalized === 'open search' ||
        normalized === 'show search' ||
        normalized === 'search bar' ||
        normalized === 'search box' ||
        normalized === 'command palette' ||
        normalized === 'spotlight search' ||
        normalized === 'find anywhere' ||
        normalized === 'quick search' ||
        normalized === 'global search' ||
        normalized.includes('open search modal')
      ) {
        return {
          rawTranscript: text,
          actionType: 'search',
          searchQuery: '',
          feedbackMessage: 'Opening Universal Search & Command Palette',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // 2. Admit / Add New Student Commands
      if (
        normalized.includes('add new student') ||
        normalized.includes('add student') ||
        normalized.includes('new admission') ||
        normalized.includes('admit student') ||
        normalized.includes('register scholar') ||
        normalized.includes('admit scholar') ||
        normalized.includes('new student') ||
        normalized.includes('register student') ||
        normalized.includes('admission form')
      ) {
        return {
          rawTranscript: text,
          actionType: 'open_modal',
          modalName: 'add-student',
          feedbackMessage: 'Opening New Student Admission Form',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // TEQVERSE AI School Assistant (Multilingual: English, Telugu, Hindi, Tamil)
      if (
        normalized.includes('ask ai') ||
        normalized.includes('open ai') ||
        normalized.includes('teqverse ai') ||
        normalized.includes('ai assistant') ||
        normalized.includes('school ai') ||
        normalized.includes('ai help') ||
        normalized.includes('talk to ai') ||
        normalized.includes('tell ai') ||
        normalized.includes('how many students absent') ||
        normalized.includes('who has pending fees') ||
        normalized.includes('show class 8 absentees') ||
        normalized.includes('show fee collection') ||
        normalized.includes('principal report') ||
        normalized.includes('attendance report generate') ||
        normalized.includes('notice prepare') ||
        normalized.includes('ఏఐ అసిస్టెంట్') ||
        normalized.includes('ఏఐ ఓపెన్') ||
        normalized.includes('ఎంతమంది ఆబ్సెంట్') ||
        normalized.includes('ఫీజు పెండింగ్') ||
        normalized.includes('एआई सहायक') ||
        normalized.includes('एआई से पूछो') ||
        normalized.includes('செயற்கை நுண்ணறிவு') ||
        normalized.includes('கேளுங்கள்')
      ) {
        return {
          rawTranscript: text,
          actionType: 'open_modal',
          modalName: 'ai-assistant',
          feedbackMessage: 'Opening TEQVERSE AI School Assistant',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // Universal OCR & Document Intelligence Engine
      if (
        normalized.includes('open ocr') ||
        normalized.includes('document ocr') ||
        normalized.includes('ocr scanner') ||
        normalized.includes('scan document') ||
        normalized.includes('scan aadhaar') ||
        normalized.includes('scan marksheet') ||
        normalized.includes('universal ocr') ||
        normalized.includes('document scanner') ||
        normalized.includes('extract document') ||
        normalized.includes('doc to word') ||
        normalized.includes('doc to excel') ||
        normalized.includes('డాక్యుమెంట్ స్కాన్') ||
        normalized.includes('ఓసీఆర్') ||
        normalized.includes('दस्तावेज़ स्कैन') ||
        normalized.includes('ஆவணம் ஸ்கேன்')
      ) {
        return {
          rawTranscript: text,
          actionType: 'open_modal',
          modalName: 'ocr-modal',
          feedbackMessage: 'Opening Universal OCR & Document Intelligence Engine',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // AI Document Hub Workspace
      if (
        normalized.includes('ai hub') ||
        normalized.includes('ai document hub') ||
        normalized.includes('document hub') ||
        normalized.includes('document intelligence hub')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'ai-intelligence',
          feedbackMessage: 'Navigating to AI & Document Intelligence Workspace',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // Admin AI Control Panel
      if (
        normalized.includes('ai control') ||
        normalized.includes('ai settings') ||
        normalized.includes('ai governance') ||
        normalized.includes('admin ai')
      ) {
        return {
          rawTranscript: text,
          actionType: 'open_modal',
          modalName: 'ai-control',
          feedbackMessage: 'Opening AI & Document Governance Control Panel',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // Today Dashboard & Daily Operations Briefing (Multilingual)
      if (
        normalized.includes('today') ||
        normalized.includes('daily briefing') ||
        normalized.includes('daily report') ||
        normalized.includes('today screen') ||
        normalized.includes('today dashboard') ||
        normalized.includes('ఈరోజు') ||
        normalized.includes('today report') ||
        normalized.includes('आज') ||
        normalized.includes('இன்று')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'today',
          feedbackMessage: "Opening Today's School Briefing & Daily Action Hub",
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // 3. Navigation Commands across all modules
      // Fee Treasury & Financial Ledger (English, Telugu, Hindi, Tamil)
      if (
        normalized.includes('open fee') ||
        normalized.includes('go to fee') ||
        normalized.includes('show fee') ||
        normalized.includes('fee treasury') ||
        normalized.includes('collect fee') ||
        normalized.includes('fee collection') ||
        normalized.includes('fee invoice') ||
        normalized.includes('fee structure') ||
        normalized.includes('fee ledger') ||
        normalized.includes('fee counter') ||
        normalized.includes('fee dues') ||
        normalized.includes('defaulter') ||
        normalized.includes('fees pending') ||
        normalized.includes('fees pending unna') ||
        normalized.includes('ఫీజు') ||
        normalized.includes('బకాయి') ||
        normalized.includes('फीस बकाया') ||
        normalized.includes('फीस') ||
        normalized.includes('fees pending students')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'fees',
          feedbackMessage: 'Navigating to Fee Treasury & Billing Portal',
          confidence: 0.96,
          timestamp: nowTime
        };
      }

      // Students Directory & Lifecycle
      if (
        normalized.includes('open student') ||
        normalized.includes('show student') ||
        normalized.includes('student directory') ||
        normalized.includes('student list') ||
        normalized.includes('students roster') ||
        normalized.includes('scholar directory') ||
        normalized.includes('view scholars') ||
        normalized.includes('all students') ||
        normalized.includes('విద్యార్థులు') ||
        normalized.includes('छात्र')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'students',
          feedbackMessage: 'Opening Students Directory & Lifecycle Registry',
          confidence: 0.96,
          timestamp: nowTime
        };
      }

      // Roll-Call Attendance (English, Telugu, Hindi, Tamil)
      if (
        normalized.includes('attendance') ||
        normalized.includes('roll call') ||
        normalized.includes('mark present') ||
        normalized.includes('attendance register') ||
        normalized.includes('daily attendance') ||
        normalized.includes('student attendance') ||
        normalized.includes('absent list') ||
        normalized.includes('absent అయిన') ||
        normalized.includes('గైర్హాజరు') ||
        normalized.includes('హాజరు') ||
        normalized.includes('अनुपस्थित') ||
        normalized.includes('उपस्थिति') ||
        normalized.includes('வருகைப்பதிவு')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'attendance',
          feedbackMessage: 'Opening Daily Roll-Call & Attendance Register',
          confidence: 0.96,
          timestamp: nowTime
        };
      }

      // Exams & Report Cards
      if (
        normalized.includes('exam') ||
        normalized.includes('marks') ||
        normalized.includes('report card') ||
        normalized.includes('grade sheet') ||
        normalized.includes('exam controller') ||
        normalized.includes('test schedule') ||
        normalized.includes('exam results')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'exams',
          feedbackMessage: 'Opening Exams & Marks Controller',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // Class Timetable & Bell Timing
      if (
        normalized.includes('timetable') ||
        normalized.includes('schedule') ||
        normalized.includes('period table') ||
        normalized.includes('bell timing') ||
        normalized.includes('class routine') ||
        normalized.includes('weekly schedule')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'timetable',
          feedbackMessage: 'Opening Class Timetable & Bell Timing Schedules',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // ID Cards Generator
      if (
        normalized.includes('id card') ||
        normalized.includes('smart card') ||
        normalized.includes('generate id') ||
        normalized.includes('student id') ||
        normalized.includes('staff id') ||
        normalized.includes('badge maker')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'id-cards',
          feedbackMessage: 'Opening ID Cards & RFID Generator',
          confidence: 0.96,
          timestamp: nowTime
        };
      }

      // Hall Tickets & Board Admit Cards
      if (
        normalized.includes('hall ticket') ||
        normalized.includes('admit card') ||
        normalized.includes('exam pass') ||
        normalized.includes('board pass')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'hall-tickets',
          feedbackMessage: 'Opening Hall Ticket & Admit Card Generator',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // Official Certificates & Transfer Certificates (TC)
      if (
        normalized.includes('certificate') ||
        normalized.includes('transfer certificate') ||
        normalized.includes('issue tc') ||
        normalized.includes('bonafide') ||
        normalized.includes('character certificate') ||
        normalized.includes('school leaving')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'certificates',
          feedbackMessage: 'Opening Certificate & TC Generator',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // Parent Teacher Meetings (PTM) & Minutes
      if (
        normalized.includes('meeting') ||
        normalized.includes('ptm') ||
        normalized.includes('parent teacher') ||
        normalized.includes('faculty meeting')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'meetings',
          feedbackMessage: 'Opening Meetings & Minutes (PTM)',
          confidence: 0.94,
          timestamp: nowTime
        };
      }

      // Events, Invitations & School Notices
      if (
        normalized.includes('event') ||
        normalized.includes('invitation') ||
        normalized.includes('calendar') ||
        normalized.includes('school notice') ||
        normalized.includes('circular') ||
        normalized.includes('annual day')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'events',
          feedbackMessage: 'Opening School Events, Notices & Invitations',
          confidence: 0.94,
          timestamp: nowTime
        };
      }

      // Classes & Sections Matrix
      if (
        normalized.includes('class') ||
        normalized.includes('classroom') ||
        normalized.includes('sections') ||
        normalized.includes('manage classes')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'classes',
          feedbackMessage: 'Opening Classes & Sections Matrix',
          confidence: 0.94,
          timestamp: nowTime
        };
      }

      // Staff & Faculty Directory
      if (
        normalized.includes('staff') ||
        normalized.includes('faculty') ||
        normalized.includes('teacher') ||
        normalized.includes('employee') ||
        normalized.includes('instructors')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'staff',
          feedbackMessage: 'Opening Staff & Faculty Directory',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // Staff Payroll & Payslips
      if (
        normalized.includes('payroll') ||
        normalized.includes('salary') ||
        normalized.includes('payslip') ||
        normalized.includes('compensation') ||
        normalized.includes('disburse salary')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'payroll',
          feedbackMessage: 'Opening Staff Payroll & Payslips Ledger',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // Transport, Bus Fleet & Routes
      if (
        normalized.includes('transport') ||
        normalized.includes('bus') ||
        normalized.includes('fleet') ||
        normalized.includes('van') ||
        normalized.includes('driver') ||
        normalized.includes('route')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'transport',
          feedbackMessage: 'Opening Transport Fleet, Routes & Bus Tracking',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // Central Library Catalog & Circulation
      if (
        normalized.includes('library') ||
        normalized.includes('book') ||
        normalized.includes('circulation') ||
        normalized.includes('issue book') ||
        normalized.includes('return book')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'library',
          feedbackMessage: 'Opening Central Library Catalog & Circulation',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // Hostel & Boarding Management
      if (
        normalized.includes('hostel') ||
        normalized.includes('dormitory') ||
        normalized.includes('boarding') ||
        normalized.includes('warden') ||
        normalized.includes('mess')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'hostel',
          feedbackMessage: 'Opening Hostel & Boarding Management',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // Campus Inventory & Asset Management
      if (
        normalized.includes('inventory') ||
        normalized.includes('asset') ||
        normalized.includes('stock') ||
        normalized.includes('equipment') ||
        normalized.includes('lab stock')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'inventory',
          feedbackMessage: 'Opening Inventory & Campus Assets Register',
          confidence: 0.94,
          timestamp: nowTime
        };
      }

      // Accounts & Daybook Ledgers
      if (
        normalized.includes('account') ||
        normalized.includes('daybook') ||
        normalized.includes('ledger') ||
        normalized.includes('expense') ||
        normalized.includes('cashbook') ||
        normalized.includes('voucher') ||
        normalized.includes('financial')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'accounts',
          feedbackMessage: 'Opening Accounts & Daybook Financial Ledgers',
          confidence: 0.94,
          timestamp: nowTime
        };
      }

      // Executive Dashboard & Overview
      if (
        normalized.includes('dashboard') ||
        normalized.includes('home') ||
        normalized.includes('overview') ||
        normalized.includes('main page') ||
        normalized.includes('analytics') ||
        normalized.includes('kpi')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'dashboard',
          feedbackMessage: 'Navigating to Executive Dashboard',
          confidence: 0.96,
          timestamp: nowTime
        };
      }

      // User Roles, RBAC & Permission Heatmap
      if (
        normalized.includes('role') ||
        normalized.includes('permission') ||
        normalized.includes('rbac') ||
        normalized.includes('heatmap') ||
        normalized.includes('access control') ||
        normalized.includes('audit log')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'user-roles',
          feedbackMessage: 'Opening User Roles, Permissions & Heatmap View',
          confidence: 0.96,
          timestamp: nowTime
        };
      }

      // School Branding, Custom Logo & Profile
      if (
        normalized.includes('branding') ||
        normalized.includes('brand') ||
        normalized.includes('school logo') ||
        normalized.includes('custom logo') ||
        normalized.includes('school identity') ||
        normalized.includes('school profile') ||
        normalized.includes('change logo') ||
        normalized.includes('school colors')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'school-branding',
          feedbackMessage: 'Opening School Branding & Custom Identity Setup',
          confidence: 0.96,
          timestamp: nowTime
        };
      }

      // Backup & Database Snapshot
      if (
        normalized.includes('backup') ||
        normalized.includes('restore') ||
        normalized.includes('export data') ||
        normalized.includes('database snapshot')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'backup-data',
          feedbackMessage: 'Opening Data Backup & System Restore Hub',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // Commercial License & Subscription
      if (
        normalized.includes('license') ||
        normalized.includes('subscription') ||
        normalized.includes('plan') ||
        normalized.includes('pricing') ||
        normalized.includes('upgrade')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'subscription-license',
          feedbackMessage: 'Opening Commercial License & Support Plans',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // LAN & Offline Node Status
      if (
        normalized.includes('lan') ||
        normalized.includes('offline mode') ||
        normalized.includes('standalone') ||
        normalized.includes('network status') ||
        normalized.includes('local server')
      ) {
        return {
          rawTranscript: text,
          actionType: 'navigate',
          targetTab: 'lan-offline',
          feedbackMessage: 'Opening LAN & Offline Node Status Hub',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      // 4. Action Modals & System Tools
      if (
        normalized.includes('shortcut') ||
        normalized.includes('hotkey') ||
        normalized.includes('cheat sheet') ||
        normalized.includes('key binding')
      ) {
        return {
          rawTranscript: text,
          actionType: 'open_modal',
          modalName: 'shortcuts',
          feedbackMessage: 'Opening Keyboard Shortcuts Cheat Sheet',
          confidence: 0.96,
          timestamp: nowTime
        };
      }

      if (
        normalized.includes('import') ||
        normalized.includes('upload csv') ||
        normalized.includes('upload roster') ||
        normalized.includes('setup wizard') ||
        normalized.includes('first run')
      ) {
        return {
          rawTranscript: text,
          actionType: 'open_modal',
          modalName: 'import',
          feedbackMessage: 'Opening Data Import & School Setup Wizard',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      if (
        normalized.includes('download apk') ||
        normalized.includes('android app') ||
        normalized.includes('mobile app') ||
        normalized.includes('install apk')
      ) {
        return {
          rawTranscript: text,
          actionType: 'open_modal',
          modalName: 'apk',
          feedbackMessage: 'Opening Android APK & Mobile App Installation Hub',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      if (
        normalized.includes('windows app') ||
        normalized.includes('desktop app') ||
        normalized.includes('download pc') ||
        normalized.includes('offline installer')
      ) {
        return {
          rawTranscript: text,
          actionType: 'open_modal',
          modalName: 'windows',
          feedbackMessage: 'Opening Windows Desktop Offline Application Hub',
          confidence: 0.95,
          timestamp: nowTime
        };
      }

      if (
        normalized.includes('voice help') ||
        normalized.includes('voice assistant') ||
        normalized.includes('list voice commands') ||
        normalized.includes('what can i say') ||
        normalized.includes('show voice commands')
      ) {
        return {
          rawTranscript: text,
          actionType: 'open_modal',
          modalName: 'voice-modal',
          feedbackMessage: 'Opening Voice Commands & Speech-to-Text Reference',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      if (
        normalized.includes('lock screen') ||
        normalized.includes('lock session') ||
        normalized.includes('secure session') ||
        normalized.includes('logout') ||
        normalized.includes('sign out')
      ) {
        return {
          rawTranscript: text,
          actionType: 'quick_action',
          modalName: 'lock',
          feedbackMessage: 'Locking session and securing school administrative records',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // 5. Voice Sensitivity & Audio Settings (Sliders & Presets)
      const sensMatch = normalized.match(/(?:set\s+)?(?:voice\s+)?sensitivity(?:\s+to)?\s+([0-9]+)/i);
      if (sensMatch && sensMatch[1]) {
        const num = parseInt(sensMatch[1], 10);
        return {
          rawTranscript: text,
          actionType: 'voice_setting',
          dataPayload: { sensitivity: String(num) },
          feedbackMessage: `Voice input sensitivity adjusted to ${num}%`,
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      if (normalized.includes('noisy environment mode') || normalized.includes('low sensitivity') || normalized.includes('noisy mode')) {
        return {
          rawTranscript: text,
          actionType: 'voice_setting',
          dataPayload: { sensitivity: '30' },
          feedbackMessage: 'Voice sensitivity set to 30% (Noisy Environment Filter Mode)',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      if (normalized.includes('whisper mode') || normalized.includes('high sensitivity') || normalized.includes('quiet room mode')) {
        return {
          rawTranscript: text,
          actionType: 'voice_setting',
          dataPayload: { sensitivity: '90' },
          feedbackMessage: 'Voice sensitivity set to 90% (Quiet / Whisper Mode)',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      if (
        normalized.includes('mute voice') ||
        normalized.includes('turn off speech') ||
        normalized.includes('disable voice feedback') ||
        normalized.includes('silent mode') ||
        normalized.includes('stop speaking')
      ) {
        return {
          rawTranscript: text,
          actionType: 'voice_setting',
          dataPayload: { voiceFeedback: 'false' },
          feedbackMessage: 'Voice Audio Feedback Muted',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      if (
        normalized.includes('unmute voice') ||
        normalized.includes('turn on speech') ||
        normalized.includes('enable voice feedback') ||
        normalized.includes('speak audio') ||
        normalized.includes('audio on')
      ) {
        return {
          rawTranscript: text,
          actionType: 'voice_setting',
          dataPayload: { voiceFeedback: 'true' },
          feedbackMessage: 'Voice Audio Feedback Enabled',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // 6. Visual Theme Controls
      if (normalized.includes('dark mode') || normalized.includes('night mode') || normalized.includes('set dark')) {
        return {
          rawTranscript: text,
          actionType: 'toggle_theme',
          dataPayload: { theme: 'dark' },
          feedbackMessage: 'Switching to Dark Mode Theme',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      if (normalized.includes('light mode') || normalized.includes('day mode') || normalized.includes('set light')) {
        return {
          rawTranscript: text,
          actionType: 'toggle_theme',
          dataPayload: { theme: 'light' },
          feedbackMessage: 'Switching to Light Mode Theme',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      if (normalized.includes('toggle theme') || normalized.includes('switch mode') || normalized.includes('switch theme')) {
        return {
          rawTranscript: text,
          actionType: 'toggle_theme',
          feedbackMessage: 'Toggling application visual theme',
          confidence: 0.98,
          timestamp: nowTime
        };
      }

      // 7. Instant Printing
      if (
        normalized.includes('print page') ||
        normalized.includes('print document') ||
        normalized.includes('print receipt') ||
        normalized.includes('print invoice') ||
        normalized.includes('print report') ||
        normalized.includes('print certificate') ||
        normalized.includes('print hall ticket') ||
        normalized.includes('print now') ||
        normalized === 'print'
      ) {
        return {
          rawTranscript: text,
          actionType: 'print',
          feedbackMessage: 'Printing current document / official record',
          confidence: 0.97,
          timestamp: nowTime
        };
      }

      // 8. Quick Grade / Class Filter Commands (e.g. "filter Grade 10", "show class 5")
      const filterMatch = normalized.match(/(?:filter|show|view)\s+(?:grade|class)\s+([0-9a-z]+)/i);
      if (filterMatch && filterMatch[1]) {
        const gradeVal = filterMatch[1].trim();
        return {
          rawTranscript: text,
          actionType: 'filter',
          targetTab: 'students',
          filterGrade: `Grade ${gradeVal}`,
          feedbackMessage: `Filtering students by Grade ${gradeVal}`,
          confidence: 0.92,
          timestamp: nowTime
        };
      }

      // 9. Structured Data Entry Extraction (e.g. "student name John Doe class 10 section A phone 9876543210")
      const nameMatch = normalized.match(/(?:name|student|scholar)\s+([a-z\s]+?)(?=\s+(?:class|grade|phone|section|mobile|roll)|$)/i);
      const classMatch = normalized.match(/(?:class|grade)\s+([0-9a-z]+)/i);
      const sectionMatch = normalized.match(/(?:section|sec)\s+([a-z])/i);
      const phoneMatch = normalized.match(/(?:phone|mobile|number|contact)\s+([0-9\s]+)/i);

      if (nameMatch || classMatch || phoneMatch || sectionMatch) {
        const payload: Record<string, string> = {};
        if (nameMatch) payload.name = nameMatch[1].trim();
        if (classMatch) payload.classGrade = `Grade ${classMatch[1].trim()}`;
        if (sectionMatch) payload.section = sectionMatch[1].toUpperCase().trim();
        if (phoneMatch) payload.phone = phoneMatch[1].replace(/\s+/g, '').trim();

        return {
          rawTranscript: text,
          actionType: 'data_entry',
          dataPayload: payload,
          feedbackMessage: `Parsed student details: ${Object.entries(payload).map(([k, v]) => `${k}: ${v}`).join(', ')}`,
          confidence: 0.90,
          timestamp: nowTime
        };
      }

      // Fallback: If not recognized, recommend Universal Search or standard phrases
      return {
        rawTranscript: text,
        actionType: 'unknown',
        feedbackMessage: `Command "${text}" not recognized. Try "${wakeWord} universal search Aarav", "Open fees", or "Add student".`,
        confidence: 0.3,
        timestamp: nowTime
      };
    },
    [wakeWord]
  );

  // Helper to append and persist executed command in history
  const recordHistoryItem = useCallback((intent: VoiceParsedIntent) => {
    setLastIntent(intent);
    setCommandHistory(prev => {
      const updated = [intent, ...prev.filter(item => item.rawTranscript !== intent.rawTranscript || item.timestamp !== intent.timestamp).slice(0, 19)];
      try {
        localStorage.setItem('teqverse_voice_command_history', JSON.stringify(updated.slice(0, 20)));
      } catch (e) {}
      return updated;
    });
  }, []);

  // Execute recognized intent
  const executeIntent = useCallback(
    (intent: VoiceParsedIntent) => {
      // Record command usage tracking for suggestions
      if (intent.actionType !== 'unknown') {
        recordCommandUsage(intent.rawTranscript || intent.feedbackMessage);
      }

      // Permission check helper
      const checkTabPermission = (targetTab: NavItemKey, action: PermissionActionType = 'view'): boolean => {
        if (options.store && options.currentRole) {
          const permitted = hasPermission(options.store, options.currentRole, targetTab, action);
          if (!permitted) {
            const deniedMsg = `Access Denied: Role '${options.currentRole}' is restricted from accessing ${targetTab}.`;
            speakFeedback(deniedMsg);
            const deniedIntent: VoiceParsedIntent = {
              ...intent,
              feedbackMessage: deniedMsg
            };
            recordHistoryItem(deniedIntent);
            return false;
          }
        }
        return true;
      };

      if (intent.actionType === 'navigate' && intent.targetTab) {
        if (!checkTabPermission(intent.targetTab, 'view')) return;
        recordHistoryItem(intent);
        speakFeedback(intent.feedbackMessage);
        if (options.onNavigate) options.onNavigate(intent.targetTab);
      } else if (intent.actionType === 'open_modal') {
        if (intent.modalName === 'add-student') {
          if (!checkTabPermission('students', 'create')) return;
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
          if (options.onNavigate) options.onNavigate('students');
          if (options.onOpenAddStudent) options.onOpenAddStudent();
          window.dispatchEvent(new CustomEvent('open-add-student'));
        } else if (intent.modalName === 'voice-modal') {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
          if (options.onOpenVoiceModal) options.onOpenVoiceModal();
        } else if (intent.modalName === 'shortcuts' && options.onOpenShortcuts) {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
          options.onOpenShortcuts();
        } else if (intent.modalName === 'apk' && options.onOpenApkModal) {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
          options.onOpenApkModal();
        } else if (intent.modalName === 'windows' && options.onOpenWindowsModal) {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
          options.onOpenWindowsModal();
        } else if (intent.modalName === 'import' && options.onOpenImport) {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
          options.onOpenImport();
        } else if (intent.modalName === 'ai-assistant') {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
          if (options.onOpenAiAssistant) {
            options.onOpenAiAssistant();
          } else {
            window.dispatchEvent(new CustomEvent('open-ai-assistant'));
          }
        } else if (intent.modalName === 'ocr-modal') {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
          if (options.onOpenOcrModal) {
            options.onOpenOcrModal();
          } else {
            window.dispatchEvent(new CustomEvent('open-ocr-modal'));
          }
        } else if (intent.modalName === 'ai-control') {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
          if (options.onOpenAiControl) {
            options.onOpenAiControl();
          } else {
            window.dispatchEvent(new CustomEvent('open-ai-control'));
          }
        } else {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
        }
      } else if (intent.actionType === 'search') {
        recordHistoryItem(intent);
        speakFeedback(intent.feedbackMessage);
        if (options.onOpenSearch) {
          options.onOpenSearch(intent.searchQuery);
        } else {
          window.dispatchEvent(
            new CustomEvent('open-universal-search', {
              detail: { query: intent.searchQuery }
            })
          );
        }
      } else if (intent.actionType === 'voice_setting') {
        if (intent.dataPayload?.wakeWord) {
          setWakeWord(intent.dataPayload.wakeWord);
        }

        if (intent.dataPayload?.sensitivity) {
          const val = parseInt(intent.dataPayload.sensitivity, 10);
          if (!isNaN(val)) {
            setVoiceSensitivity(val);
          }
        }

        if (intent.dataPayload?.voiceFeedback === 'false') {
          setVoiceFeedbackEnabled(false);
          recordHistoryItem(intent);
        } else if (intent.dataPayload?.voiceFeedback === 'true') {
          setVoiceFeedbackEnabled(true);
          recordHistoryItem(intent);
          speakFeedback('Voice feedback audio enabled.');
        } else {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
        }
      } else if (intent.actionType === 'toggle_theme') {
        recordHistoryItem(intent);
        speakFeedback(intent.feedbackMessage);
        if (options.onToggleTheme) {
          options.onToggleTheme(intent.dataPayload?.theme as 'light' | 'dark' | undefined);
        }
      } else if (intent.actionType === 'print') {
        recordHistoryItem(intent);
        speakFeedback(intent.feedbackMessage);
        window.print();
      } else if (intent.actionType === 'filter') {
        recordHistoryItem(intent);
        speakFeedback(intent.feedbackMessage);
        if (options.onNavigate) options.onNavigate('students');
        window.dispatchEvent(
          new CustomEvent('voice-filter-grade', {
            detail: { grade: intent.filterGrade }
          })
        );
      } else if (intent.actionType === 'quick_action') {
        if (intent.modalName === 'lock' && options.onLockSession) {
          recordHistoryItem(intent);
          speakFeedback(intent.feedbackMessage);
          options.onLockSession();
        }
      } else if (intent.actionType === 'data_entry') {
        if (!checkTabPermission('students', 'edit')) return;
        recordHistoryItem(intent);
        speakFeedback(intent.feedbackMessage);
        if (options.onNavigate) options.onNavigate('students');
        window.dispatchEvent(
          new CustomEvent('voice-data-entry-student', {
            detail: intent.dataPayload
          })
        );
      } else {
        recordHistoryItem(intent);
        speakFeedback(intent.feedbackMessage);
      }
    },
    [options, recordHistoryItem, setVoiceSensitivity, setWakeWord, speakFeedback]
  );

  // Initialize and start speech recognition with live audio level meter
  const startListening = useCallback(async () => {
    const micPerm = await androidPermissionService.requestPermission('microphone', 'voice-control');
    if (micPerm.state !== 'granted') {
      hasPermissionErrorRef.current = true;
      setIsListening(false);
      setLastIntent({
        rawTranscript: '',
        actionType: 'unknown',
        feedbackMessage: micPerm.message || 'Microphone permission is required to use Voice Control.',
        confidence: 0,
        timestamp: new Date().toLocaleTimeString()
      });
      return;
    }

    if (!SpeechRecognition) {
      setLastIntent({
        rawTranscript: '',
        actionType: 'unknown',
        feedbackMessage: 'Speech recognition is not supported in this browser or WebView.',
        confidence: 0,
        timestamp: new Date().toLocaleTimeString()
      });
      return;
    }

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }

      hasPermissionErrorRef.current = false;
      isManuallyStoppedRef.current = false;
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      // Start Web Audio API for audio level analysis
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices
          .getUserMedia({ audio: true })
          .then(stream => {
            mediaStreamRef.current = stream;
            const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
            if (AudioCtx) {
              const audioCtx = new AudioCtx();
              audioContextRef.current = audioCtx;
              const source = audioCtx.createMediaStreamSource(stream);
              const analyser = audioCtx.createAnalyser();
              analyser.fftSize = 128;
              source.connect(analyser);
              analyserRef.current = analyser;

              const dataArray = new Uint8Array(analyser.frequencyBinCount);
              const updateAudioLevel = () => {
                if (!analyserRef.current) return;
                analyserRef.current.getByteFrequencyData(dataArray);
                let sum = 0;
                for (let i = 0; i < dataArray.length; i++) {
                  sum += dataArray[i];
                }
                const avg = sum / dataArray.length;
                const normalized = Math.min(100, Math.round((avg / 128) * 100));
                setAudioLevel(normalized);
                animationFrameRef.current = requestAnimationFrame(updateAudioLevel);
              };
              updateAudioLevel();
            }
          })
          .catch(() => {
            // Simulated subtle level if mic stream cannot be independently attached
          });
      }

      recognition.onstart = () => {
        setIsListening(true);
        setInterimTranscript('');
      };

      recognition.onresult = (event: any) => {
        let final = '';
        let interim = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            final += res[0].transcript;
          } else {
            interim += res[0].transcript;
          }
        }

        if (interim) {
          setInterimTranscript(interim);
        }

        if (final.trim()) {
          const clean = final.trim();
          setTranscript(clean);
          setInterimTranscript('');
          const parsed = parseCommand(clean);
          executeIntent(parsed);
        }
      };

      recognition.onerror = (event: any) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          hasPermissionErrorRef.current = true;
          isManuallyStoppedRef.current = true;
          setIsListening(false);
          return;
        } else if (event.error === 'no-speech' || event.error === 'aborted') {
          setIsListening(false);
        } else {
          setIsListening(false);
        }
      };

      recognition.onend = () => {
        if (!hasPermissionErrorRef.current && !isManuallyStoppedRef.current && isListening) {
          try {
            recognition.start();
          } catch {
            setIsListening(false);
          }
        } else {
          setIsListening(false);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (e) {
      console.error('Failed to start speech recognition', e);
      setIsListening(false);
    }
  }, [parseCommand, executeIntent, isListening]);

  const stopListening = useCallback(() => {
    isManuallyStoppedRef.current = true;
    setIsListening(false);
    setInterimTranscript('');
    setAudioLevel(0);

    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }

    if (audioContextRef.current) {
      try {
        audioContextRef.current.close();
      } catch {
        // ignore
      }
      audioContextRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
  }, []);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(track => track.stop());
      }
      if (audioContextRef.current) {
        try {
          audioContextRef.current.close();
        } catch {
          // ignore
        }
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    transcript,
    interimTranscript,
    lastIntent,
    commandHistory,
    voiceFeedbackEnabled,
    isSpeaking,
    voiceSensitivity,
    wakeWord,
    audioLevel,
    setWakeWord,
    setVoiceSensitivity,
    startListening,
    stopListening,
    toggleListening,
    setVoiceFeedbackEnabled,
    parseCommand,
    executeIntent
  };
}
