import React, { useState, useRef, useEffect } from 'react';
import {
  Globe,
  X,
  Send,
  Search,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Copy,
  Check,
  Newspaper,
  Calendar,
  HelpCircle
} from 'lucide-react';
import { queryGoogleSearchAgent, SearchAgentResult, GroundingSource } from '../services/aiSearchAgentService';

interface LiveWebSearchAgentModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark?: boolean;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'agent';
  text: string;
  sources?: GroundingSource[];
  searchQueries?: string[];
  timestamp: string;
  category?: string;
}

const CATEGORIES = [
  { id: 'all', label: 'All Current Events', icon: Globe },
  { id: 'education_news', label: 'Board Circulars & News', icon: Newspaper },
  { id: 'exam_dates', label: 'Exam Schedules & Govt', icon: Calendar },
  { id: 'fact_check', label: 'Fact-Check Claims', icon: ShieldCheck }
];

const SUGGESTED_QUERIES = [
  'Latest CBSE Class 10 & 12 Board Exam circulars for 2026',
  'Fact-check: Has NCERT introduced any new syllabus revisions recently?',
  'Current guidelines for school summer vacation and heatwave alerts',
  'National Education Policy (NEP) implementation updates in schools',
  'Recent government scholarships for school students across India'
];

export const LiveWebSearchAgentModal: React.FC<LiveWebSearchAgentModalProps> = ({
  isOpen,
  onClose,
  isDark = true
}) => {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [inputQuery, setInputQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'agent',
      text: `Hello! I am your **TEQVERSE Live Intelligence & Search Agent**, directly grounded in real-time **Google Search data**.\n\nI can:\n• **Discuss current events** and latest educational updates\n• **Cite recent news** and official board circulars (CBSE, ICSE, State Boards)\n• **Fact-check rumors** or claims regarding exam dates and government education policies\n\nAsk me anything happening right now in education, government policies, or current events!`,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    }
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSend = async (queryToSend?: string) => {
    const q = (queryToSend || inputQuery).trim();
    if (!q || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: q,
      category: selectedCategory !== 'all' ? selectedCategory : undefined,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMsg]);
    setInputQuery('');
    setLoading(true);

    try {
      const result: SearchAgentResult = await queryGoogleSearchAgent(q, selectedCategory !== 'all' ? selectedCategory : undefined);

      const agentMsg: ChatMessage = {
        id: `agent-${Date.now()}`,
        sender: 'agent',
        text: result.answer,
        sources: result.sources,
        searchQueries: result.searchQueries,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
      };

      setMessages(prev => [...prev, agentMsg]);
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: `err-${Date.now()}`,
        sender: 'agent',
        text: `⚠️ **Unable to fetch real-time search results**: ${err?.message || 'Server error'}.\n\nPlease ensure your server has a valid \`GEMINI_API_KEY\` set under **Settings > Secrets**.`,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md overflow-hidden animate-in fade-in duration-200">
      <div
        className={`w-full max-w-4xl h-[90vh] max-h-[850px] rounded-3xl border shadow-2xl flex flex-col overflow-hidden relative ${
          isDark
            ? 'bg-[#06142a] border-slate-700/80 text-slate-100 shadow-slate-950/90'
            : 'bg-white border-slate-200 text-slate-900 shadow-slate-400/40'
        }`}
      >
        {/* Glow backdrop */}
        <div className="absolute top-0 right-0 w-96 h-36 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-0 left-0 w-80 h-28 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Modal Header */}
        <div
          className={`p-4 sm:p-5 border-b flex items-center justify-between relative z-10 ${
            isDark ? 'border-slate-800 bg-[#031329]/70' : 'border-slate-200 bg-slate-50/80'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-blue-600 via-sky-500 to-emerald-500 text-white flex items-center justify-center shadow-lg shadow-sky-600/30 shrink-0">
              <Globe className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black font-['Outfit'] tracking-tight">
                  TEQVERSE Live Web Search Agent
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-sky-500/20 border border-sky-500/30 text-sky-400 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-sky-400" />
                  Google Search Grounded
                </span>
              </div>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Real-time current events, verified news citations & educational fact-checking
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800/80'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Filter Pills */}
        <div
          className={`px-4 sm:px-6 py-2.5 border-b flex items-center gap-2 overflow-x-auto text-xs font-bold scrollbar-none ${
            isDark ? 'border-slate-800/80 bg-slate-900/40' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <span className="text-[11px] uppercase tracking-wider text-slate-400 font-extrabold mr-1 shrink-0">
            Topic:
          </span>
          {CATEGORIES.map(cat => {
            const Icon = cat.icon;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20 font-black'
                    : isDark
                    ? 'bg-slate-800/70 text-slate-300 hover:bg-slate-700/80'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Chat Messages Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {messages.map(msg => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] sm:max-w-[80%] rounded-2xl p-4 text-xs sm:text-sm leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-gradient-to-r from-sky-600 to-blue-600 text-white rounded-br-none shadow-md shadow-sky-600/20'
                    : isDark
                    ? 'bg-slate-900/90 border border-slate-800 text-slate-100 rounded-bl-none shadow-md'
                    : 'bg-slate-100 border border-slate-200 text-slate-900 rounded-bl-none shadow-sm'
                }`}
              >
                {/* Agent Header */}
                {msg.sender === 'agent' && (
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800/60 text-[11px] text-slate-400">
                    <span className="flex items-center gap-1.5 font-bold text-sky-400">
                      <Globe className="w-3.5 h-3.5" />
                      Google Search Grounding
                    </span>
                    <button
                      onClick={() => handleCopy(msg.id, msg.text)}
                      className="hover:text-white transition-colors cursor-pointer flex items-center gap-1"
                      title="Copy response"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span className="text-[10px] text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span className="text-[10px]">Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {/* Message Body */}
                <div className="whitespace-pre-wrap space-y-2">
                  {msg.text}
                </div>

                {/* Grounding Sources (Citations from Google Search) */}
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-800/80">
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                      <Search className="w-3 h-3 text-sky-400" />
                      Verified Web Sources ({msg.sources.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {msg.sources.map((src, idx) => (
                        <a
                          key={idx}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                            isDark
                              ? 'bg-slate-800/90 border-slate-700 text-sky-300 hover:bg-slate-700 hover:text-white'
                              : 'bg-white border-slate-300 text-sky-700 hover:bg-slate-50'
                          }`}
                          title={src.title}
                        >
                          <span className="truncate max-w-[200px]">{src.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Search Queries Used */}
                {msg.searchQueries && msg.searchQueries.length > 0 && (
                  <div className="mt-2 text-[10px] text-slate-500 font-mono">
                    Grounding queries: {msg.searchQueries.join(' • ')}
                  </div>
                )}
              </div>

              <span className="text-[10px] text-slate-500 mt-1 px-1">
                {msg.timestamp}
              </span>
            </div>
          ))}

          {loading && (
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0">
                <Globe className="w-4 h-4 animate-spin" />
              </div>
              <div
                className={`p-3.5 rounded-2xl rounded-bl-none text-xs ${
                  isDark ? 'bg-slate-900 border border-slate-800' : 'bg-slate-100 border border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-sky-400 font-bold mb-1">
                  <Search className="w-3.5 h-3.5 animate-pulse" />
                  <span>Searching Google live data & fact-checking...</span>
                </div>
                <div className="flex gap-1.5 pt-1">
                  <span className="w-2 h-2 rounded-full bg-sky-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 rounded-full bg-sky-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 rounded-full bg-sky-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Suggested Queries Strip */}
        <div
          className={`px-4 sm:px-6 py-2 border-t flex items-center gap-2 overflow-x-auto text-[11px] scrollbar-none ${
            isDark ? 'border-slate-800/80 bg-slate-900/60 text-slate-400' : 'border-slate-200 bg-slate-50 text-slate-600'
          }`}
        >
          <span className="font-bold shrink-0 text-sky-400 flex items-center gap-1">
            <Sparkles className="w-3 h-3" />
            Try:
          </span>
          {SUGGESTED_QUERIES.map((q, idx) => (
            <button
              key={idx}
              onClick={() => handleSend(q)}
              disabled={loading}
              className={`px-2.5 py-1 rounded-lg border text-left truncate max-w-xs shrink-0 cursor-pointer transition-colors ${
                isDark
                  ? 'bg-slate-800/60 border-slate-700/80 hover:bg-slate-800 hover:text-white'
                  : 'bg-white border-slate-200 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {q}
            </button>
          ))}
        </div>

        {/* Input Bar */}
        <div
          className={`p-3 sm:p-4 border-t ${
            isDark ? 'border-slate-800 bg-[#031329]/80' : 'border-slate-200 bg-white'
          }`}
        >
          <form
            onSubmit={e => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="text"
                value={inputQuery}
                onChange={e => setInputQuery(e.target.value)}
                placeholder="Ask about current events, board circulars, or fact-check news..."
                disabled={loading}
                className={`w-full py-3 pl-4 pr-10 rounded-2xl text-xs sm:text-sm border focus:outline-none transition-all ${
                  isDark
                    ? 'bg-slate-900 border-slate-700 text-white placeholder-slate-500 focus:border-sky-500 focus:ring-1 focus:ring-sky-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-1 focus:ring-sky-500'
                }`}
              />
              <Search className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>

            <button
              type="submit"
              disabled={loading || !inputQuery.trim()}
              className="px-4 sm:px-5 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold text-xs sm:text-sm shadow-md shadow-sky-600/30 flex items-center gap-2 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span>Search</span>
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
