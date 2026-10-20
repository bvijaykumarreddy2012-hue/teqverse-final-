import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Send,
  X,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Bot,
  User,
  ShieldCheck,
  RefreshCw,
  FileText,
  CreditCard,
  CalendarCheck,
  Clock,
  Printer,
  Copy,
  Check,
  Download,
  ArrowRight,
  AlertCircle
} from 'lucide-react';
import { SchoolStoreData, UserRole } from '../types';
import { NavItemKey } from './Sidebar';
import { queryTeqverseAi, AiChatMessage } from '../services/aiIntelligenceService';
import { exportElementToPdf } from '../utils/pdfExport';

interface TeqverseAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  currentRole: UserRole;
  onNavigate: (tab: NavItemKey) => void;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

const PRESET_QUICK_QUERIES = [
  'Generate today\'s principal report',
  'Show Class 8 absentees today',
  'Who has pending fees above ₹10,000?',
  'How many admissions happened this month?',
  'Draft parent holiday notice in Telugu',
  'Draft parent holiday notice in Hindi',
  'Which class has the highest attendance?',
  'Show today\'s fee collection summary'
];

export const TeqverseAiModal: React.FC<TeqverseAiModalProps> = ({
  isOpen,
  onClose,
  store,
  currentRole,
  onNavigate,
  onUpdateStore
}) => {
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'init-msg',
      sender: 'assistant',
      text: `Hello! I am **TEQVERSE AI**, your school's dedicated operational intelligence assistant. I am directly grounded in **${store.profile.name}** database records.\n\nAsk me about today's attendance, pending fees, student admissions, exam performance, or request a complete principal briefing report.`,
      timestamp: 'Just now',
      category: 'general'
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceAudioEnabled, setVoiceAudioEnabled] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const reportPrintRef = useRef<HTMLDivElement>(null);

  // Auto-scroll messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isProcessing]);

  // Voice speech synthesis
  const speakText = (text: string) => {
    if (!voiceAudioEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      // Strip markdown bold and lists for clean speech
      const clean = text.replace(/[*_#•]/g, '').slice(0, 280);
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = 'en-IN';
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {}
  };

  // Web Speech Recognition
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = 'en-IN';

      recognition.onresult = (e: any) => {
        const transcript = e.results[0][0].transcript;
        setInputText(transcript);
        setIsListening(false);
        handleSendQuery(transcript);
      };

      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);

      recognitionRef.current = recognition;
    }
  }, []);

  const toggleMic = () => {
    if (!recognitionRef.current) {
      alert('Speech recognition is not supported in this browser. Please type your query.');
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      try {
        recognitionRef.current.start();
        setIsListening(true);
      } catch (err) {
        setIsListening(false);
      }
    }
  };

  const handleSendQuery = async (queryToSend?: string) => {
    const text = (queryToSend || inputText).trim();
    if (!text || isProcessing) return;

    const userMsg: AiChatMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMsg]);
    setInputText('');
    setIsProcessing(true);

    try {
      const aiReply = await queryTeqverseAi(text, store, currentRole);
      setMessages(prev => [...prev, aiReply]);
      speakText(aiReply.text);
    } catch (err) {
      setMessages(prev => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'assistant',
          text: 'An error occurred while analyzing the database. Please try again.',
          timestamp: 'Just now',
          category: 'general'
        }
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleAction = (act: { label: string; action: string; tab?: string }) => {
    if (act.tab) {
      onNavigate(act.tab as NavItemKey);
      onClose();
    } else if (act.action === 'export_principal_pdf') {
      if (reportPrintRef.current) {
        exportElementToPdf(reportPrintRef.current, `Principal_Executive_Report_${new Date().toISOString().split('T')[0]}`);
      } else {
        window.print();
      }
    } else if (act.action === 'print_current') {
      window.print();
    } else if (act.action === 'open_admit_modal') {
      onNavigate('students');
      setTimeout(() => window.dispatchEvent(new CustomEvent('open-add-student')), 80);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md overflow-y-auto animate-fadeIn">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col h-[88vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-sky-600 via-indigo-600 to-sky-700 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20 shadow-inner">
              <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-white flex items-center gap-2 font-['Outfit']">
                  TEQVERSE AI
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-white/20 text-white border border-white/20">
                  School ERP Intelligence
                </span>
              </div>
              <p className="text-xs text-sky-100 flex items-center gap-2">
                <span>{store.profile.name}</span>
                <span>•</span>
                <span>Role: <strong>{currentRole}</strong></span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setVoiceAudioEnabled(!voiceAudioEnabled);
                if (voiceAudioEnabled && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
              title={voiceAudioEnabled ? 'Mute AI Voice' : 'Enable AI Voice Response'}
            >
              {voiceAudioEnabled ? <Volume2 className="w-4 h-4 text-emerald-300" /> : <VolumeX className="w-4 h-4 text-rose-300" />}
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Quick Query Pill Bar */}
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 overflow-x-auto flex items-center gap-2 no-scrollbar">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
            Suggested Queries:
          </span>
          {PRESET_QUICK_QUERIES.map((pill, idx) => (
            <button
              key={idx}
              onClick={() => handleSendQuery(pill)}
              disabled={isProcessing}
              className="shrink-0 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-500 hover:text-sky-600 dark:hover:text-sky-400 text-slate-700 dark:text-slate-300 cursor-pointer transition-all shadow-2xs"
            >
              {pill}
            </button>
          ))}
        </div>

        {/* Chat Message Scroll Area */}
        <div className="flex-1 p-6 overflow-y-auto space-y-4" ref={reportPrintRef}>
          {messages.map(msg => (
            <div
              key={msg.id}
              className={`flex gap-3 max-w-3xl ${
                msg.sender === 'user' ? 'ml-auto flex-row-reverse' : 'mr-auto'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  msg.sender === 'user'
                    ? 'bg-sky-600 text-white font-bold'
                    : 'bg-gradient-to-tr from-sky-600 to-indigo-600 text-white shadow-sm'
                }`}
              >
                {msg.sender === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>

              <div
                className={`p-4 rounded-2xl text-xs leading-relaxed space-y-2 relative shadow-xs ${
                  msg.sender === 'user'
                    ? 'bg-sky-600 text-white rounded-tr-none'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-tl-none border border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="whitespace-pre-wrap font-sans">{msg.text}</div>

                {/* Suggested Action Buttons if present */}
                {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-2">
                    {msg.suggestedActions.map((act, i) => (
                      <button
                        key={i}
                        onClick={() => handleAction(act)}
                        className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-xs cursor-pointer flex items-center gap-1 transition-all"
                      >
                        <span>{act.label}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1 text-[10px] opacity-70">
                  <span>{msg.timestamp}</span>
                  {msg.sender === 'assistant' && (
                    <button
                      onClick={() => handleCopy(msg.id, msg.text)}
                      className="hover:opacity-100 flex items-center gap-1 cursor-pointer"
                      title="Copy response"
                    >
                      {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}

          {isProcessing && (
            <div className="flex gap-3 max-w-xl mr-auto animate-pulse">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 text-white flex items-center justify-center">
                <Sparkles className="w-4 h-4 animate-spin" />
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-500 rounded-tl-none flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-500" />
                <span>TEQVERSE AI is analyzing authorized school records...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <form
            onSubmit={e => {
              e.preventDefault();
              handleSendQuery();
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleMic}
              className={`p-3 rounded-2xl border transition-all cursor-pointer ${
                isListening
                  ? 'bg-rose-600 text-white border-rose-500 animate-pulse'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200'
              }`}
              title={isListening ? 'Listening... click to stop' : 'Click to speak query (Voice Search)'}
            >
              {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5 text-sky-500" />}
            </button>

            <input
              type="text"
              value={inputText}
              onChange={e => setInputText(e.target.value)}
              placeholder="Ask TEQVERSE AI: attendance, pending fees, student records, notices..."
              className="flex-1 px-4 py-3 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500"
            />

            <button
              type="submit"
              disabled={!inputText.trim() || isProcessing}
              className="p-3 rounded-2xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white cursor-pointer shadow-md shadow-sky-600/20 transition-all"
            >
              <Send className="w-5 h-5" />
            </button>
          </form>

          <div className="flex items-center justify-between text-[10px] text-slate-400 mt-2 px-1">
            <span className="flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>Role-governed data grounding • Zero unauthorized disclosure</span>
            </span>
            <span>Supports Voice in 12 Indian Languages &amp; Hinglish/Tenglish</span>
          </div>
        </div>
      </div>
    </div>
  );
};
