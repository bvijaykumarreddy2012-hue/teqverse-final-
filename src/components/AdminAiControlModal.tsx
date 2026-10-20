import React, { useState } from 'react';
import {
  Settings,
  Brain,
  X,
  ShieldCheck,
  Check,
  Sliders,
  Database,
  Lock,
  Sparkles,
  Mic,
  FileText,
  Key,
  Eye,
  EyeOff,
  History,
  RotateCcw,
  Zap
} from 'lucide-react';
import { SchoolStoreData, AiControlConfig } from '../types';
import { DEFAULT_AI_SETTINGS } from '../services/geminiAiService';

interface AdminAiControlModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const AdminAiControlModal: React.FC<AdminAiControlModalProps> = ({
  isOpen,
  onClose,
  store,
  onUpdateStore
}) => {
  const currentConfig: AiControlConfig = store.aiSettings || {
    ...DEFAULT_AI_SETTINGS,
    apiKey: localStorage.getItem('teqverse_gemini_api_key') || ''
  };

  const [mode, setMode] = useState<'Hybrid' | 'Online Only' | 'Offline Only'>(
    currentConfig.mode || 'Hybrid'
  );
  const [aiAssistantEnabled, setAiAssistantEnabled] = useState(
    currentConfig.aiAssistantEnabled ?? true
  );
  const [voiceControlEnabled, setVoiceControlEnabled] = useState(
    currentConfig.voiceControlEnabled ?? true
  );
  const [universalOcrEnabled, setUniversalOcrEnabled] = useState(
    currentConfig.universalOcrEnabled ?? true
  );
  const [requireApprovalForOcr, setRequireApprovalForOcr] = useState(
    currentConfig.requireApprovalForOcr ?? true
  );
  const [requireApprovalForFinancial, setRequireApprovalForFinancial] = useState(
    currentConfig.requireApprovalForFinancial ?? true
  );
  const [requireApprovalForNotices, setRequireApprovalForNotices] = useState(
    currentConfig.requireApprovalForNotices ?? true
  );
  const [autoTranslateEnabled, setAutoTranslateEnabled] = useState(
    currentConfig.autoTranslateEnabled ?? true
  );
  const [apiKey, setApiKey] = useState(
    currentConfig.apiKey || localStorage.getItem('teqverse_gemini_api_key') || ''
  );
  const [preferredLanguage, setPreferredLanguage] = useState(
    currentConfig.preferredLanguage || 'English'
  );
  const [showKey, setShowKey] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSave = () => {
    // Save API key
    if (apiKey.trim()) {
      localStorage.setItem('teqverse_gemini_api_key', apiKey.trim());
    } else {
      localStorage.removeItem('teqverse_gemini_api_key');
    }

    const newConfig: AiControlConfig = {
      mode,
      aiAssistantEnabled,
      voiceControlEnabled,
      universalOcrEnabled,
      requireApprovalForOcr,
      requireApprovalForFinancial,
      requireApprovalForNotices,
      autoTranslateEnabled,
      apiKey: apiKey.trim() || undefined,
      preferredLanguage,
      documentRetentionDays: 365
    };

    if (onUpdateStore) {
      onUpdateStore(prev => ({
        ...prev,
        aiSettings: newConfig
      }));
    }

    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 1000);
  };

  const handleResetDefaults = () => {
    setMode('Hybrid');
    setAiAssistantEnabled(true);
    setVoiceControlEnabled(true);
    setUniversalOcrEnabled(true);
    setRequireApprovalForOcr(true);
    setRequireApprovalForFinancial(true);
    setRequireApprovalForNotices(true);
    setAutoTranslateEnabled(true);
    setPreferredLanguage('English');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md overflow-hidden animate-fadeIn">
      <div className="bg-white dark:bg-[#031124] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-sky-600 via-indigo-600 to-sky-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-inner">
              <Brain className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-tight text-white flex items-center gap-2">
                Administrator AI &amp; Document Intelligence Control Panel
              </h2>
              <p className="text-xs text-sky-100">
                Configure processing mode, RBAC approvals, voice recognition, and API settings.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-slate-800 dark:text-slate-200 text-xs sm:text-sm">
          {/* Section 1: Processing Mode */}
          <div className="space-y-2">
            <label className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              1. AI Processing Engine Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'Hybrid',
                  title: 'Hybrid Engine (Recommended)',
                  desc: 'Uses local deterministic rules first, enhanced with Gemini cloud for complex OCR & translation.'
                },
                {
                  id: 'Online Only',
                  title: 'Online Cloud AI',
                  desc: 'All queries and multimodal scans sent to high-precision cloud models.'
                },
                {
                  id: 'Offline Only',
                  title: 'Offline Local Engine',
                  desc: '100% strictly local processing with zero external network transmission.'
                }
              ].map(opt => (
                <div
                  key={opt.id}
                  onClick={() => setMode(opt.id as any)}
                  className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all ${
                    mode === opt.id
                      ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/40 shadow-sm'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-900 dark:text-white">{opt.title}</span>
                    <input
                      type="radio"
                      checked={mode === opt.id}
                      onChange={() => setMode(opt.id as any)}
                      className="text-sky-600"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{opt.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Section 2: Module Feature Toggles */}
          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              2. Core Intelligence Features
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 cursor-pointer">
                <div>
                  <div className="font-bold text-xs text-slate-900 dark:text-white">TEQVERSE AI Assistant</div>
                  <div className="text-[10px] text-slate-400">Contextual Q&amp;A on live school database</div>
                </div>
                <input
                  type="checkbox"
                  checked={aiAssistantEnabled}
                  onChange={e => setAiAssistantEnabled(e.target.checked)}
                  className="w-4 h-4 accent-sky-600"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 cursor-pointer">
                <div>
                  <div className="font-bold text-xs text-slate-900 dark:text-white">Multilingual Voice Commands</div>
                  <div className="text-[10px] text-slate-400">English, Telugu, Hindi voice control</div>
                </div>
                <input
                  type="checkbox"
                  checked={voiceControlEnabled}
                  onChange={e => setVoiceControlEnabled(e.target.checked)}
                  className="w-4 h-4 accent-sky-600"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 cursor-pointer">
                <div>
                  <div className="font-bold text-xs text-slate-900 dark:text-white">Universal Document OCR</div>
                  <div className="text-[10px] text-slate-400">Aadhaar, TC, Marksheets &amp; Invoice extractor</div>
                </div>
                <input
                  type="checkbox"
                  checked={universalOcrEnabled}
                  onChange={e => setUniversalOcrEnabled(e.target.checked)}
                  className="w-4 h-4 accent-sky-600"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 cursor-pointer">
                <div>
                  <div className="font-bold text-xs text-slate-900 dark:text-white">Entity-Safe Auto-Translation</div>
                  <div className="text-[10px] text-slate-400">Preserves names, dates, amounts &amp; IDs</div>
                </div>
                <input
                  type="checkbox"
                  checked={autoTranslateEnabled}
                  onChange={e => setAutoTranslateEnabled(e.target.checked)}
                  className="w-4 h-4 accent-sky-600"
                />
              </label>
            </div>
          </div>

          {/* Section 3: Human Verification & Governance */}
          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <label className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                3. Human Review &amp; Approval Governance
              </label>
            </div>

            <div className="space-y-2">
              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 cursor-pointer">
                <div>
                  <div className="font-bold text-xs text-slate-900 dark:text-white">Require Human Verification for OCR</div>
                  <div className="text-[10px] text-slate-400">Extracted data must be reviewed and attested before saving to student database</div>
                </div>
                <input
                  type="checkbox"
                  checked={requireApprovalForOcr}
                  onChange={e => setRequireApprovalForOcr(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 cursor-pointer">
                <div>
                  <div className="font-bold text-xs text-slate-900 dark:text-white">Require Confirmation for Financial &amp; Fee Actions</div>
                  <div className="text-[10px] text-slate-400">Voice or AI commands cannot modify accounts ledgers without explicit admin confirmation</div>
                </div>
                <input
                  type="checkbox"
                  checked={requireApprovalForFinancial}
                  onChange={e => setRequireApprovalForFinancial(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
            </div>
          </div>

          {/* Section 4: Optional Gemini API Key Configuration */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-amber-500" />
                Google Gemini API Key (Optional)
              </label>
              <span className="text-[10px] text-slate-400">Uses internal key or user key if provided</span>
            </div>

            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={e => setApiKey(e.target.value)}
                placeholder="AIzaSy... (leave empty to use default system configuration)"
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500 pr-10 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-200"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 flex items-center justify-between">
          <button
            onClick={handleResetDefaults}
            className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md cursor-pointer flex items-center gap-1.5 transition-all"
            >
              <Check className="w-4 h-4" />
              <span>{savedSuccess ? 'Saved!' : 'Save AI Configuration'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
