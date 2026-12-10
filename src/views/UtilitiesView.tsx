import React, { useState, useRef } from 'react';
import {
  Wrench,
  FileText,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Download,
  Database,
  RefreshCw,
  Eye,
  ShieldCheck,
  FileSpreadsheet,
  Layers,
  Copy,
  Check,
  Building,
  Server,
  Activity,
  Cpu,
  HardDrive,
  Camera,
  Bell,
  Mic,
  MapPin,
  Settings,
  ChevronRight,
  Calculator,
  Trash2,
  History,
  RotateCcw,
  Percent,
  Equal,
  Info
} from 'lucide-react';
import { SchoolStoreData, UserRole, StudentDocument, DocumentCategory } from '../types';
import { apiClient } from '../services/apiClient';
import { DevicePermissionsSettingsModal } from '../components/common/DevicePermissionsSettingsModal';
import { androidPermissionService, HardwarePermissionType } from '../services/androidPermissionService';
import { AppInformationUpdateCard } from '../components/AppInformationUpdateCard';

interface UtilitiesViewProps {
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  currentRole: UserRole;
  onNavigate: (tab: any) => void;
}

function safeEvaluateExpression(expr: string): { result?: number; error?: string } {
  const sanitized = expr.replace(/\s+/g, '');
  if (!sanitized) return { result: 0 };
  if (!/^[-+*/.%0-9()]+$/.test(sanitized)) {
    return { error: 'Invalid expression characters' };
  }
  const tokens: (number | string)[] = [];
  let numBuffer = '';
  for (let i = 0; i < sanitized.length; i++) {
    const char = sanitized[i];
    if (/[0-9.]/.test(char)) {
      numBuffer += char;
    } else if (char === '-' && (i === 0 || ['+', '-', '*', '/', '(', '%'].includes(sanitized[i - 1]))) {
      numBuffer += char;
    } else {
      if (numBuffer) {
        const parsed = Number(numBuffer);
        if (isNaN(parsed)) return { error: 'Invalid number' };
        tokens.push(parsed);
        numBuffer = '';
      }
      tokens.push(char);
    }
  }
  if (numBuffer) {
    const parsed = Number(numBuffer);
    if (isNaN(parsed)) return { error: 'Invalid number' };
    tokens.push(parsed);
  }

  const outputQueue: (number | string)[] = [];
  const opStack: string[] = [];
  const precedence: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2 };

  for (const token of tokens) {
    if (typeof token === 'number') {
      outputQueue.push(token);
    } else if (token in precedence) {
      while (
        opStack.length > 0 &&
        opStack[opStack.length - 1] in precedence &&
        precedence[opStack[opStack.length - 1]] >= precedence[token]
      ) {
        outputQueue.push(opStack.pop()!);
      }
      opStack.push(token);
    } else if (token === '(') {
      opStack.push(token);
    } else if (token === ')') {
      while (opStack.length > 0 && opStack[opStack.length - 1] !== '(') {
        outputQueue.push(opStack.pop()!);
      }
      if (opStack.length === 0) return { error: 'Mismatched parentheses' };
      opStack.pop();
    }
  }
  while (opStack.length > 0) {
    const op = opStack.pop()!;
    if (op === '(' || op === ')') return { error: 'Mismatched parentheses' };
    outputQueue.push(op);
  }

  const evalStack: number[] = [];
  for (const token of outputQueue) {
    if (typeof token === 'number') {
      evalStack.push(token);
    } else {
      if (evalStack.length < 2) return { error: 'Malformed expression' };
      const b = evalStack.pop()!;
      const a = evalStack.pop()!;
      if (token === '+') evalStack.push(a + b);
      else if (token === '-') evalStack.push(a - b);
      else if (token === '*') evalStack.push(a * b);
      else if (token === '/') {
        if (b === 0) return { error: 'Cannot divide by zero' };
        evalStack.push(a / b);
      } else if (token === '%') {
        if (b === 0) return { error: 'Cannot divide by zero' };
        evalStack.push(a % b);
      }
    }
  }
  if (evalStack.length !== 1) return { error: 'Calculation error' };
  const res = evalStack[0];
  if (!isFinite(res)) return { error: 'Calculation resulted in infinity' };
  return { result: Math.round(res * 1e10) / 1e10 };
}

export const UtilitiesView: React.FC<UtilitiesViewProps> = ({
  store,
  onUpdateStore,
  currentRole,
  onNavigate
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'ocr' | 'calculator' | 'data_backup' | 'diagnostics' | 'permissions' | 'app_info'>('ocr');
  const [isPermissionsModalOpen, setIsPermissionsModalOpen] = useState(false);

  // Campus Calculator State
  const [calcInput, setCalcInput] = useState<string>('0');
  const [calcExpression, setCalcExpression] = useState<string>('');
  const [calcError, setCalcError] = useState<string | null>(null);
  const [calcHistory, setCalcHistory] = useState<Array<{ id: string; expression: string; result: string; timestamp: string }>>(() => {
    try {
      const saved = localStorage.getItem('teqverse_calc_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const handleCalcAppend = (val: string) => {
    setCalcError(null);
    if (['+', '-', '*', '/', '%'].includes(val)) {
      if (calcInput === '0' && val === '-') {
        setCalcInput('-');
        return;
      }
      setCalcExpression(prev => (prev ? `${prev} ${calcInput} ${val}` : `${calcInput} ${val}`));
      setCalcInput('0');
      return;
    }

    if (val === '.') {
      if (!calcInput.includes('.')) {
        setCalcInput(prev => prev + '.');
      }
      return;
    }

    setCalcInput(prev => (prev === '0' || prev === '-0' ? (prev.startsWith('-') ? `-${val}` : val) : prev + val));
  };

  const handleCalcClear = () => {
    setCalcInput('0');
    setCalcError(null);
  };

  const handleCalcAllClear = () => {
    setCalcInput('0');
    setCalcExpression('');
    setCalcError(null);
  };

  const handleCalcBackspace = () => {
    setCalcError(null);
    setCalcInput(prev => {
      if (prev.length <= 1 || (prev.length === 2 && prev.startsWith('-'))) return '0';
      return prev.slice(0, -1);
    });
  };

  const handleCalcToggleSign = () => {
    setCalcError(null);
    setCalcInput(prev => (prev.startsWith('-') ? prev.slice(1) : prev === '0' ? '0' : `-${prev}`));
  };

  const handleCalcEvaluate = () => {
    const fullExpr = calcExpression ? `${calcExpression} ${calcInput}` : calcInput;
    const { result, error } = safeEvaluateExpression(fullExpr);
    if (error) {
      setCalcError(error);
      return;
    }
    const resultStr = String(result ?? 0);
    const newEntry = {
      id: `calc-${Date.now()}`,
      expression: fullExpr,
      result: resultStr,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    };
    const updatedHistory = [newEntry, ...calcHistory.slice(0, 19)];
    setCalcHistory(updatedHistory);
    try {
      localStorage.setItem('teqverse_calc_history', JSON.stringify(updatedHistory));
    } catch {}
    setCalcInput(resultStr);
    setCalcExpression('');
    setCalcError(null);
  };

  React.useEffect(() => {
    if (activeSubTab !== 'calculator') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(e.key)) {
        handleCalcAppend(e.key);
      } else if (['+', '-', '*', '/'].includes(e.key)) {
        handleCalcAppend(e.key);
      } else if (e.key === '.') {
        handleCalcAppend('.');
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handleCalcEvaluate();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleCalcBackspace();
      } else if (e.key === 'Escape') {
        handleCalcAllClear();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeSubTab, calcInput, calcExpression]);

  // Real OCR State
  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<any | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string>(store.students[0]?.id || '');
  const [docTypeHint, setDocTypeHint] = useState<string>('Aadhaar / National ID');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [textCopied, setTextCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Diagnostics State
  const [healthData, setHealthData] = useState<any | null>(null);
  const [isLoadingHealth, setIsLoadingHealth] = useState(false);

  const handleFetchHealth = async () => {
    setIsLoadingHealth(true);
    try {
      const data = await apiClient.get('/api/health');
      setHealthData(data);
    } catch (err: any) {
      setHealthData({ status: 'degraded', error: err.message });
    } finally {
      setIsLoadingHealth(false);
    }
  };

  React.useEffect(() => {
    if (activeSubTab === 'diagnostics') {
      handleFetchHealth();
    }
  }, [activeSubTab]);

  // Real OCR File Handler
  const handleOcrFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setOcrError(null);
    setOcrResult(null);
    setSaveSuccessMsg(null);

    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64 = reader.result as string;
          const res = await apiClient.post('/api/v1/ocr/process', {
            fileName: file.name,
            mimeType: file.type || 'application/pdf',
            base64,
            docTypeHint
          });

          const payload = res.data;
          if (payload && payload.success) {
            setOcrResult(payload);
          } else {
            setOcrError(res.error || payload?.error || 'Failed to process document OCR.');
          }
        } catch (err: any) {
          setOcrError(err.message || 'Error executing OCR analysis on backend.');
        } finally {
          setIsProcessing(false);
          if (e.target) e.target.value = '';
        }
      };

      reader.onerror = () => {
        setOcrError('Failed to read file from disk.');
        setIsProcessing(false);
      };

      reader.readAsDataURL(file);
    } catch (err: any) {
      setOcrError(err.message || 'Error preparing document file.');
      setIsProcessing(false);
    }
  };

  const handleCopyRawText = () => {
    if (!ocrResult?.rawText) return;
    navigator.clipboard.writeText(ocrResult.rawText);
    setTextCopied(true);
    setTimeout(() => setTextCopied(false), 3000);
  };

  const handleAttachToStudent = () => {
    if (!ocrResult || !selectedStudentId || !onUpdateStore) return;

    const student = store.students.find(s => s.id === selectedStudentId);
    if (!student) {
      alert('Selected student not found.');
      return;
    }

    const docCategory: DocumentCategory =
      ocrResult.documentType?.includes('Aadhaar') ? 'Aadhaar / National ID' :
      ocrResult.documentType?.includes('Marksheet') ? 'Previous Academic Marksheet' :
      ocrResult.documentType?.includes('Certificate') ? 'Transfer Certificate (TC)' :
      'Birth Certificate';

    const newDoc: StudentDocument = {
      id: `doc-${Date.now()}`,
      title: `${ocrResult.documentType || 'Verified Document'} (OCR Analyzed)`,
      category: docCategory,
      fileName: ocrResult.fileName,
      fileSize: ocrResult.fileSize,
      uploadDate: new Date().toISOString().split('T')[0],
      fileUrl: '#',
      verificationStatus: 'Verified',
      verifiedBy: `${currentRole} (Verified via Utilities OCR)`,
      verifiedAt: new Date().toISOString(),
      ocrExtractedText: ocrResult.rawText
    };

    onUpdateStore(prev => ({
      ...prev,
      students: prev.students.map(s => {
        if (s.id === selectedStudentId) {
          return {
            ...s,
            documents: [...(s.documents || []), newDoc]
          };
        }
        return s;
      })
    }));

    setSaveSuccessMsg(`Successfully attached verified document to student ${student.firstName} ${student.lastName}!`);
    setTimeout(() => setSaveSuccessMsg(null), 5000);
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-teal-500/10 dark:bg-teal-500/20 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <Wrench className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              ERP Utilities & System Tools
              <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-300">
                Core Hub
              </span>
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Document OCR intelligence, data backup utilities, database health diagnostics, and system tools.
            </p>
          </div>
        </div>

        {/* Tab Selection */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg shrink-0">
          <button
            onClick={() => setActiveSubTab('ocr')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeSubTab === 'ocr'
                ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Document OCR
          </button>
          <button
            onClick={() => setActiveSubTab('calculator')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeSubTab === 'calculator'
                ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            Campus Calculator
          </button>
          <button
            onClick={() => setActiveSubTab('data_backup')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeSubTab === 'data_backup'
                ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Backup & Export
          </button>
          <button
            onClick={() => setActiveSubTab('diagnostics')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeSubTab === 'diagnostics'
                ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            System Health
          </button>
          <button
            onClick={() => setActiveSubTab('permissions')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeSubTab === 'permissions'
                ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            Hardware &amp; Permissions
          </button>
          <button
            onClick={() => setActiveSubTab('app_info')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeSubTab === 'app_info'
                ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Info className="w-3.5 h-3.5 text-sky-500" />
            App Info &amp; Updates
          </button>
        </div>
      </div>

      {/* SUB-TAB: APP INFORMATION & UPDATES */}
      {activeSubTab === 'app_info' && <AppInformationUpdateCard />}

      {/* SUB-TAB 1: DOCUMENT OCR & INTELLIGENCE */}
      {activeSubTab === 'ocr' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* File Upload Control Panel */}
          <div className="lg:col-span-1 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Upload className="w-4 h-4 text-teal-500" />
              Upload Document for OCR
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Extract genuine text from PDF documents and image scans (PNG, JPG, WEBP).
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Document Category Hint
              </label>
              <select
                value={docTypeHint}
                onChange={e => setDocTypeHint(e.target.value)}
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-teal-500"
              >
                <option value="Aadhaar / National ID">Aadhaar / National Identity Card</option>
                <option value="Academic Marksheet (10th / Board Memo)">Academic Marksheet / Grade Memo</option>
                <option value="Transfer Certificate (TC)">Transfer Certificate (TC)</option>
                <option value="Birth Certificate">Birth Certificate</option>
                <option value="Fee Receipt / Bank Voucher">Fee Receipt / Bank Voucher</option>
              </select>
            </div>

            <input
              type="file"
              ref={fileInputRef}
              accept="application/pdf,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handleOcrFileSelect}
            />

            <button
              disabled={isProcessing}
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-3 px-4 rounded-xl border-2 border-dashed border-teal-300 dark:border-teal-700 hover:border-teal-500 dark:hover:border-teal-500 bg-teal-50/50 dark:bg-teal-950/20 text-teal-700 dark:text-teal-300 font-semibold text-xs transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-6 h-6 text-teal-500 animate-bounce" />
              {isProcessing ? 'Processing Document OCR...' : 'Select Document File (PDF / Image)'}
              <span className="text-[10px] text-slate-400 font-normal">Max File Size: 15 MB</span>
            </button>

            {ocrError && (
              <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">OCR Error</div>
                  <div>{ocrError}</div>
                </div>
              </div>
            )}

            {saveSuccessMsg && (
              <div className="p-3 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 rounded-lg text-xs text-green-700 dark:text-green-300 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>{saveSuccessMsg}</div>
              </div>
            )}
          </div>

          {/* OCR Results Panel */}
          <div className="lg:col-span-2 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-500" />
                Extracted Text & Recognized Fields
              </h2>
              {ocrResult && (
                <span className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
                  Engine: {ocrResult.engine}
                </span>
              )}
            </div>

            {!ocrResult && !isProcessing && (
              <div className="py-16 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                <FileText className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <div className="text-sm font-semibold text-slate-600 dark:text-slate-400">No Document OCR Analyzed Yet</div>
                <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">Select a document file to extract raw text and structured fields.</div>
              </div>
            )}

            {isProcessing && (
              <div className="py-16 text-center space-y-3">
                <RefreshCw className="w-8 h-8 text-teal-500 animate-spin mx-auto" />
                <div className="text-sm font-bold text-slate-700 dark:text-slate-300">Analyzing Document Text...</div>
                <div className="text-xs text-slate-400">Extracting raw character buffers & structured record fields</div>
              </div>
            )}

            {ocrResult && (
              <div className="space-y-4">
                {/* Extracted Fields Grid */}
                <div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Structured Recognized Fields</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(ocrResult.extractedFields || []).map((f: any, idx: number) => (
                      <div key={idx} className="p-3 bg-slate-50 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700">
                        <div className="text-[10px] uppercase font-bold text-slate-400">{f.label}</div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{f.value}</div>
                        <div className="text-[9px] text-teal-600 dark:text-teal-400 mt-1">Confidence: {f.confidence}%</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Raw Text Box */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-300">Full Extracted Text Content</div>
                    <button
                      onClick={handleCopyRawText}
                      className="text-xs text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {textCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {textCopied ? 'Copied' : 'Copy Text'}
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={ocrResult.rawText}
                    rows={6}
                    className="w-full text-xs font-mono p-3 bg-slate-900 text-slate-100 rounded-lg border border-slate-700 focus:outline-none"
                  />
                </div>

                {/* Attachment Control */}
                <div className="p-4 bg-teal-50/50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-xl space-y-3">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Attach Verified Record to Student Dossier</div>
                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    <select
                      value={selectedStudentId}
                      onChange={e => setSelectedStudentId(e.target.value)}
                      className="w-full sm:w-auto text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      {store.students.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.firstName} {s.lastName} ({s.admissionNo || s.studentId}) — {s.classGrade} {s.section}
                        </option>
                      ))}
                    </select>

                    <button
                      onClick={handleAttachToStudent}
                      className="w-full sm:w-auto px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      Approve & Attach Document
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: BACKUP & EXPORT */}
      {activeSubTab === 'data_backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Download className="w-4 h-4 text-teal-500" />
              Database Backup & JSON Export
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Download complete local ERP store data for disaster recovery or offline archiving.
            </p>
            <button
              onClick={() => {
                const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(store, null, 2));
                const downloadAnchor = document.createElement('a');
                downloadAnchor.setAttribute("href", dataStr);
                downloadAnchor.setAttribute("download", `TEQVERSE_ERP_BACKUP_${new Date().toISOString().split('T')[0]}.json`);
                document.body.appendChild(downloadAnchor);
                downloadAnchor.click();
                downloadAnchor.remove();
              }}
              className="px-4 py-2.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              Download Complete Backup (.json)
            </button>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-teal-500" />
              Directory CSV Reports
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Export student directory and staff registry to RFC-4180 compliant CSV files with UTF-8 BOM.
            </p>
            <div className="flex items-center gap-3">
              <button
                onClick={() => onNavigate('students')}
                className="px-3.5 py-2 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-900 dark:text-slate-100 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Students Export
              </button>
              <button
                onClick={() => onNavigate('staff')}
                className="px-3.5 py-2 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-900 dark:text-slate-100 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Staff Export
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: SYSTEM HEALTH */}
      {activeSubTab === 'diagnostics' && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Server className="w-4 h-4 text-teal-500" />
              PostgreSQL & Server Health Diagnostics
            </h2>
            <button
              onClick={handleFetchHealth}
              disabled={isLoadingHealth}
              className="px-3 py-1.5 bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400 text-xs font-bold rounded-lg border border-teal-200 dark:border-teal-800 hover:bg-teal-100 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingHealth ? 'animate-spin' : ''}`} />
              Refresh Health
            </button>
          </div>

          {healthData && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="text-xs text-slate-500">API Status</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 mt-1">
                    <span className={`w-2.5 h-2.5 rounded-full ${healthData.status === 'healthy' ? 'bg-green-500' : 'bg-amber-500'}`} />
                    {healthData.status?.toUpperCase() || 'UNKNOWN'}
                  </div>
                </div>

                <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="text-xs text-slate-500">Database Engine</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                    {healthData.database?.engine || 'PostgreSQL'}
                  </div>
                </div>

                <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="text-xs text-slate-500">Server Uptime</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                    {healthData.serverUptimeSeconds || 0} seconds
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Enabled System Capabilities</div>
                <div className="flex flex-wrap gap-2">
                  {(healthData.capabilities || []).map((cap: string, idx: number) => (
                    <span key={idx} className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300">
                      {cap}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 4: HARDWARE & ANDROID DEVICE PERMISSIONS */}
      {activeSubTab === 'permissions' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-700/80 pb-4">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center text-white shadow-md">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    Android &amp; Device Hardware Permissions
                    <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                      Production Spec
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Live hardware capability audit for Camera, Push Notifications, Storage, Microphone, and GPS Transport Tracking
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsPermissionsModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Settings className="w-4 h-4" />
                <span>Configure &amp; Test Permissions</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Camera Card */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 font-bold text-xs">
                    <Camera className="w-4 h-4" />
                    <span>Camera Hardware</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-mono">
                    android.permission.CAMERA
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Document OCR capture (birth certificates, marksheet digitization) and student photo capture.
                </p>
              </div>

              {/* Push Notifications Card */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs">
                    <Bell className="w-4 h-4" />
                    <span>Push Notifications</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-mono">
                    POST_NOTIFICATIONS
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Instant push alerts for exam schedules, fee dues, bus arrival proximity, and circulars.
                </p>
              </div>

              {/* Storage Card */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-cyan-600 dark:text-cyan-400 font-bold text-xs">
                    <HardDrive className="w-4 h-4" />
                    <span>Document Vault &amp; Storage</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-mono">
                    SCOPED_STORAGE
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Client-side PDF report cards, fee receipts, offline encrypted document cache.
                </p>
              </div>

              {/* Microphone Card */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-xs">
                    <Mic className="w-4 h-4" />
                    <span>Microphone Feed</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono">
                    RECORD_AUDIO
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Virtual classroom 2-way audio, faculty lectures, and voice assistant navigation.
                </p>
              </div>

              {/* Location Card */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                    <MapPin className="w-4 h-4" />
                    <span>GPS Fleet Tracking</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-mono">
                    ACCESS_FINE_LOCATION
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Live school bus GPS routes on OpenStreetMap, geofencing pickup alerts, and safety telemetry.
                </p>
              </div>

              {/* Settings Card */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between space-y-2">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-bold text-xs">
                  <Settings className="w-4 h-4 text-sky-500" />
                  <span>Android System Settings</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Direct shortcut to Android Settings &gt; Apps &gt; TEQVERSE ERP &gt; Permissions.
                </p>
                <button
                  type="button"
                  onClick={() => setIsPermissionsModalOpen(true)}
                  className="w-full py-2 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>Open Permissions Diagnostics</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB: CAMPUS CALCULATOR */}
      {activeSubTab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Calculator Column */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <Calculator className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Campus Calculator &amp; Financial Estimator
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Arithmetic engine with school fee presets, staff daily wages, GST, and safe division handling.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                Keyboard Enabled
              </span>
            </div>

            {/* Display Area */}
            <div className="bg-slate-900 text-white rounded-xl p-4 shadow-inner space-y-1">
              <div className="min-h-[20px] text-xs font-mono text-slate-400 text-right overflow-x-auto whitespace-nowrap">
                {calcExpression || <span>&nbsp;</span>}
              </div>
              <div className="text-3xl font-mono font-bold text-right tracking-wider text-teal-300 overflow-x-auto whitespace-nowrap">
                {calcInput}
              </div>
              {calcError && (
                <div className="mt-2 py-1 px-2.5 rounded bg-rose-900/60 border border-rose-700/80 text-rose-200 text-xs font-medium flex items-center justify-between">
                  <span>{calcError}</span>
                  <button
                    onClick={() => setCalcError(null)}
                    className="text-rose-400 hover:text-white font-bold ml-2"
                  >
                    ×
                  </button>
                </div>
              )}
            </div>

            {/* School Fee & Payroll Quick Presets */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Percent className="w-3.5 h-3.5 text-teal-500" />
                <span>School Financial Presets:</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const currentVal = parseFloat(calcInput) || 0;
                    const calculated = +(currentVal * 1.18).toFixed(2);
                    setCalcInput(String(calculated));
                    setCalcError(null);
                  }}
                  title="Add 18% GST tax to current amount"
                  className="px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/40 dark:hover:bg-teal-900/60 text-teal-700 dark:text-teal-300 text-xs font-semibold border border-teal-200 dark:border-teal-800 transition-colors"
                >
                  +18% GST
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const currentVal = parseFloat(calcInput) || 0;
                    const calculated = +(currentVal * 0.90).toFixed(2);
                    setCalcInput(String(calculated));
                    setCalcError(null);
                  }}
                  title="Apply 10% Sibling/Merit Fee Concession"
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold border border-indigo-200 dark:border-indigo-800 transition-colors"
                >
                  -10% Concession
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const currentVal = parseFloat(calcInput) || 0;
                    const calculated = +(currentVal / 12).toFixed(2);
                    setCalcInput(String(calculated));
                    setCalcError(null);
                  }}
                  title="Divide annual fee across 12 monthly terms"
                  className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 text-xs font-semibold border border-sky-200 dark:border-sky-800 transition-colors"
                >
                  Annual ÷ 12
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const currentVal = parseFloat(calcInput) || 0;
                    const calculated = +(currentVal / 30).toFixed(2);
                    setCalcInput(String(calculated));
                    setCalcError(null);
                  }}
                  title="Calculate staff daily wage from monthly salary (÷ 30)"
                  className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 text-xs font-semibold border border-amber-200 dark:border-amber-800 transition-colors"
                >
                  Daily Wage (÷30)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const currentVal = parseFloat(calcInput) || 0;
                    setCalcInput(String(Math.round(currentVal)));
                    setCalcError(null);
                  }}
                  title="Round to nearest whole Rupee"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/60 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold border border-slate-300 dark:border-slate-600 transition-colors"
                >
                  Round (₹)
                </button>
              </div>
            </div>

            {/* Keypad Grid */}
            <div className="grid grid-cols-4 gap-2 pt-2">
              {/* Row 1 */}
              <button
                type="button"
                onClick={handleCalcAllClear}
                className="py-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 font-bold text-sm border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
              >
                AC
              </button>
              <button
                type="button"
                onClick={handleCalcClear}
                className="py-3 rounded-lg bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm border border-slate-300 dark:border-slate-600 transition-colors cursor-pointer"
              >
                C
              </button>
              <button
                type="button"
                onClick={handleCalcBackspace}
                className="py-3 rounded-lg bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm border border-slate-300 dark:border-slate-600 transition-colors cursor-pointer"
                title="Backspace"
              >
                ⌫
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('/')}
                className="py-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-base transition-colors shadow-xs cursor-pointer"
              >
                ÷
              </button>

              {/* Row 2 */}
              <button
                type="button"
                onClick={() => handleCalcAppend('7')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                7
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('8')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                8
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('9')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                9
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('*')}
                className="py-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-base transition-colors shadow-xs cursor-pointer"
              >
                ×
              </button>

              {/* Row 3 */}
              <button
                type="button"
                onClick={() => handleCalcAppend('4')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                4
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('5')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                5
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('6')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                6
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('-')}
                className="py-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-base transition-colors shadow-xs cursor-pointer"
              >
                −
              </button>

              {/* Row 4 */}
              <button
                type="button"
                onClick={() => handleCalcAppend('1')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                1
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('2')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                2
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('3')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                3
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('+')}
                className="py-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-base transition-colors shadow-xs cursor-pointer"
              >
                +
              </button>

              {/* Row 5 */}
              <button
                type="button"
                onClick={handleCalcToggleSign}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
                title="Toggle positive/negative"
              >
                ±
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('0')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => handleCalcAppend('.')}
                className="py-3 rounded-lg bg-white dark:bg-slate-700/40 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-bold text-base border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer shadow-xs"
              >
                .
              </button>
              <button
                type="button"
                onClick={handleCalcEvaluate}
                className="py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base transition-colors shadow-md cursor-pointer flex items-center justify-center"
              >
                =
              </button>
            </div>
          </div>

          {/* Audit History & Shortcuts Column */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4 shadow-xs flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Calculation Audit Log
                </h3>
              </div>
              {calcHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCalcHistory([]);
                    localStorage.removeItem('teqverse_calc_history');
                  }}
                  className="text-xs text-rose-500 hover:text-rose-600 flex items-center gap-1 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>

            {calcHistory.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 dark:text-slate-500">
                <RotateCcw className="w-8 h-8 stroke-1 mb-2 opacity-50" />
                <p className="text-xs font-medium">No calculation history yet.</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Perform calculations or click presets to build an audit trail.
                </p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-2 max-h-[380px] pr-1">
                {calcHistory.map(item => (
                  <div
                    key={item.id}
                    onClick={() => {
                      setCalcInput(item.result);
                      setCalcError(null);
                    }}
                    className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-700/60 bg-slate-50 dark:bg-slate-900/50 hover:bg-teal-50/50 dark:hover:bg-teal-950/30 hover:border-teal-300 dark:hover:border-teal-700 transition-colors cursor-pointer text-right group"
                    title="Click to load result into calculator"
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono mb-1">
                      <span className="text-teal-600 dark:text-teal-400 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                        <Check className="w-3 h-3" /> Load
                      </span>
                      <span>{item.timestamp}</span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                      {item.expression}
                    </div>
                    <div className="text-sm font-mono font-bold text-slate-800 dark:text-slate-200">
                      = {item.result}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <p className="font-semibold text-slate-700 dark:text-slate-300">Quick Keyboard Keys:</p>
              <div className="grid grid-cols-2 gap-1 text-[11px]">
                <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-700 font-mono text-[10px]">Enter</kbd> / <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-700 font-mono text-[10px]">=</kbd> Evaluate</span>
                <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-700 font-mono text-[10px]">Esc</kbd> All Clear</span>
                <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-700 font-mono text-[10px]">⌫</kbd> Backspace</span>
                <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-700 font-mono text-[10px]">0-9</kbd>, <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-700 font-mono text-[10px]">+-*/</kbd> Arithmetic</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Embedded Full Permissions Modal */}
      {isPermissionsModalOpen && (
        <DevicePermissionsSettingsModal
          isOpen={isPermissionsModalOpen}
          onClose={() => setIsPermissionsModalOpen(false)}
        />
      )}
    </div>
  );
};
