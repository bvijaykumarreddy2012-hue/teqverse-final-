import React, { useState, useEffect, useMemo } from 'react';
import {
  MessageSquare,
  Send,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  X,
  RefreshCw,
  ExternalLink,
  Copy,
  Check,
  Clock,
  Shield,
  Layers,
  FileText,
  User,
  Settings,
  ListOrdered,
  AlertTriangle,
  RotateCcw
} from 'lucide-react';
import {
  sendWhatsAppMessage,
  bulkSendWhatsAppMessages,
  getWhatsAppConfig,
  saveWhatsAppConfig,
  getWhatsAppLogs,
  generateDirectWhatsAppUrl,
  substituteTemplate,
  validatePhoneNumber,
  WhatsAppServiceConfig
} from '../services/whatsappService';
import { WhatsAppMessage, SchoolStoreData } from '../types';

export interface WhatsAppRecipient {
  name: string;
  phone: string;
  role?: string;
  studentId?: string;
  admissionNo?: string;
  classGrade?: string;
  section?: string;
  extraVars?: Record<string, string | number | undefined>;
}

interface WhatsAppDispatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  templateType: 'fee_reminder' | 'fee_receipt' | 'exam_result' | 'hall_ticket' | 'staff_meeting' | 'attendance_alert' | 'certificate_ready' | 'custom';
  defaultMessageTemplate?: string;
  recipients: WhatsAppRecipient[];
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const WhatsAppDispatchModal: React.FC<WhatsAppDispatchModalProps> = ({
  isOpen,
  onClose,
  title = 'Send Official WhatsApp Notification',
  templateType,
  defaultMessageTemplate,
  recipients,
  store,
  onUpdateStore
}) => {
  const [activeTab, setActiveTab] = useState<'compose' | 'recipients' | 'logs' | 'settings'>('compose');
  const [selectedRecipientIndex, setSelectedRecipientIndex] = useState<number>(0);
  const [messageTemplateText, setMessageTemplateText] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [sendSuccessMsg, setSendSuccessMsg] = useState<string | null>(null);
  const [sendErrorMsg, setSendErrorMsg] = useState<string | null>(null);

  // Provider configuration state
  const [config, setConfig] = useState<WhatsAppServiceConfig | null>(null);
  const [cfgPhoneId, setCfgPhoneId] = useState('');
  const [cfgToken, setCfgToken] = useState('');
  const [cfgMockMode, setCfgMockMode] = useState(true);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [configSuccessMsg, setConfigSuccessMsg] = useState<string | null>(null);

  // Logs state
  const [logs, setLogs] = useState<WhatsAppMessage[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  // Initialize template text
  useEffect(() => {
    if (defaultMessageTemplate) {
      setMessageTemplateText(defaultMessageTemplate);
    } else {
      // Default fallback templates
      const defaults: Record<string, string> = {
        fee_reminder: 'Dear Parent of {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}), this is an official reminder from {SCHOOL_NAME}. The pending fee balance is ₹{FEE_DUE}. Kindly clear dues via online counter or school desk. - Finance Dept.',
        fee_receipt: 'Dear Parent, received ₹{AMOUNT_PAID} for {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}) towards {FEE_HEAD}. Receipt No: {RECEIPT_NO}. Balance: ₹{BALANCE_DUE}. - {SCHOOL_NAME}',
        exam_result: 'Dear Parent, examination results for {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}) in {EXAM_NAME} are declared. Total: {TOTAL_OBTAINED}/{TOTAL_MAX} ({PERCENTAGE}%). Grade: {GRADE}. Result: {RESULT_STATUS}. - Examination Cell, {SCHOOL_NAME}',
        hall_ticket: 'Official Admit Card: Hall ticket for {STUDENT_NAME} for {EXAM_NAME} is issued. Hall Ticket No: {HALL_TICKET_NO}, Seat No: {SEAT_NO}, Hall: {EXAM_CENTER}. Report in uniform 15 mins early. - {SCHOOL_NAME}',
        staff_meeting: 'Dear {STAFF_NAME}, you are invited to attend {MEETING_TITLE} on {MEETING_DATE} at {MEETING_TIME} in {MEETING_VENUE}. Agenda: {AGENDA}. - Administration, {SCHOOL_NAME}',
        attendance_alert: 'Attendance Alert: {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}, Roll: {ROLL_NO}) has been marked {ATTENDANCE_STATUS} today ({DATE}). Contact school office if unplanned. - {SCHOOL_NAME}',
        certificate_ready: 'Official Notice: The {CERTIFICATE_TYPE} (No: {CERTIFICATE_NO}) for {STUDENT_NAME} is ready for collection at the administration office. - {SCHOOL_NAME}',
        custom: 'Official Notification from {SCHOOL_NAME}: {CUSTOM_MESSAGE}'
      };
      setMessageTemplateText(defaults[templateType] || defaults.custom);
    }
  }, [defaultMessageTemplate, templateType]);

  // Load config on open
  useEffect(() => {
    if (isOpen) {
      getWhatsAppConfig().then(cfg => {
        setConfig(cfg);
        setCfgPhoneId(cfg.phoneNumberId || '');
        setCfgMockMode(cfg.isMockMode);
      });
      loadLogs();
    }
  }, [isOpen]);

  const loadLogs = async () => {
    setIsLoadingLogs(true);
    const data = await getWhatsAppLogs();
    setLogs(data);
    setIsLoadingLogs(false);
  };

  const currentRecipient = recipients[selectedRecipientIndex] || recipients[0];

  // Dynamically substituted preview message for current selected recipient
  const previewMessage = useMemo(() => {
    if (!currentRecipient) return messageTemplateText;
    const vars: Record<string, any> = {
      SCHOOL_NAME: store.profile?.name || 'TEQVERSE Model School',
      STUDENT_NAME: currentRecipient.name,
      STAFF_NAME: currentRecipient.name,
      ADMISSION_NO: currentRecipient.admissionNo || 'TV-2026-0001',
      CLASS_GRADE: currentRecipient.classGrade || 'Grade 10',
      SECTION: currentRecipient.section || 'A',
      ROLL_NO: currentRecipient.admissionNo?.split('-')?.pop() || '01',
      ...(currentRecipient.extraVars || {})
    };
    return substituteTemplate(messageTemplateText, vars);
  }, [messageTemplateText, currentRecipient, store.profile]);

  const phoneValidation = useMemo(() => {
    if (!currentRecipient) return { isValid: false, formatted: '' };
    return validatePhoneNumber(currentRecipient.phone);
  }, [currentRecipient]);

  const directWaUrl = useMemo(() => {
    if (!currentRecipient) return '#';
    return generateDirectWhatsAppUrl(currentRecipient.phone, previewMessage);
  }, [currentRecipient, previewMessage]);

  const handleCopyLink = () => {
    navigator.clipboard.writeText(directWaUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleSendSingle = async () => {
    if (!currentRecipient) return;
    setIsSending(true);
    setSendSuccessMsg(null);
    setSendErrorMsg(null);

    const res = await sendWhatsAppMessage({
      recipientPhone: currentRecipient.phone,
      recipientName: currentRecipient.name,
      recipientRole: currentRecipient.role || 'Parent',
      studentId: currentRecipient.studentId,
      templateType,
      messageContent: previewMessage
    });

    setIsSending(false);
    if (res.success) {
      setSendSuccessMsg(`Message successfully sent to ${currentRecipient.name} (${currentRecipient.phone})`);
      if (res.message && onUpdateStore) {
        onUpdateStore(prev => ({
          ...prev,
          whatsAppLogs: [res.message!, ...(prev.whatsAppLogs || [])]
        }));
      }
      loadLogs();
    } else {
      setSendErrorMsg(res.error || 'Failed to dispatch message');
    }
  };

  const handleSendBulk = async () => {
    if (recipients.length === 0) return;
    setIsSending(true);
    setSendSuccessMsg(null);
    setSendErrorMsg(null);

    const messages = recipients.map(r => {
      const vars: Record<string, any> = {
        SCHOOL_NAME: store.profile?.name || 'TEQVERSE Model School',
        STUDENT_NAME: r.name,
        STAFF_NAME: r.name,
        ADMISSION_NO: r.admissionNo || 'TV-2026-0001',
        CLASS_GRADE: r.classGrade || 'Grade 10',
        SECTION: r.section || 'A',
        ROLL_NO: r.admissionNo?.split('-')?.pop() || '01',
        ...(r.extraVars || {})
      };
      const text = substituteTemplate(messageTemplateText, vars);
      return {
        recipientPhone: r.phone,
        recipientName: r.name,
        recipientRole: r.role || 'Parent',
        studentId: r.studentId,
        templateType,
        messageContent: text
      };
    });

    const res = await bulkSendWhatsAppMessages({
      messages,
      templateType
    });

    setIsSending(false);
    if (res.success) {
      setSendSuccessMsg(`Dispatched ${res.successful} out of ${res.total} messages successfully!`);
      if (res.records && onUpdateStore) {
        onUpdateStore(prev => ({
          ...prev,
          whatsAppLogs: [...res.records, ...(prev.whatsAppLogs || [])]
        }));
      }
      loadLogs();
    } else {
      setSendErrorMsg('Bulk transmission failed');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingConfig(true);
    setConfigSuccessMsg(null);

    const ok = await saveWhatsAppConfig({
      phoneNumberId: cfgPhoneId,
      accessToken: cfgToken || undefined,
      isMockMode: cfgMockMode
    });

    setIsSavingConfig(false);
    if (ok) {
      setConfigSuccessMsg('Settings saved successfully');
      const updated = await getWhatsAppConfig();
      setConfig(updated);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/30">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {title}
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  Official WhatsApp Hub
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {recipients.length} Recipient{recipients.length !== 1 ? 's' : ''} queued • Multi-Tenant RBAC Security Verified
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-5 pt-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
          <button
            onClick={() => setActiveTab('compose')}
            className={`px-4 py-2 font-bold text-xs border-b-2 transition-all flex items-center gap-2 ${
              activeTab === 'compose'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            Compose & Preview
          </button>
          <button
            onClick={() => setActiveTab('recipients')}
            className={`px-4 py-2 font-bold text-xs border-b-2 transition-all flex items-center gap-2 ${
              activeTab === 'recipients'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            Recipients Queue ({recipients.length})
          </button>
          <button
            onClick={() => { setActiveTab('logs'); loadLogs(); }}
            className={`px-4 py-2 font-bold text-xs border-b-2 transition-all flex items-center gap-2 ${
              activeTab === 'logs'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Transmission Logs
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`px-4 py-2 font-bold text-xs border-b-2 transition-all flex items-center gap-2 ${
              activeTab === 'settings'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Provider Settings
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Status Banners */}
          {sendSuccessMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-200">
              <span className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                {sendSuccessMsg}
              </span>
              <button onClick={() => setSendSuccessMsg(null)} className="text-emerald-500 hover:text-emerald-700">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {sendErrorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between text-xs text-rose-800 dark:text-rose-200">
              <span className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                {sendErrorMsg}
              </span>
              <button onClick={() => setSendErrorMsg(null)} className="text-rose-500 hover:text-rose-700">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* TAB 1: COMPOSE & PREVIEW */}
          {activeTab === 'compose' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              {/* Left Column: Template Editor */}
              <div className="md:col-span-7 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Message Template (Variables in {'{CURLY_BRACKETS}'})
                  </label>
                  <textarea
                    rows={7}
                    value={messageTemplateText}
                    onChange={e => setMessageTemplateText(e.target.value)}
                    className="w-full text-xs font-mono p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Available variables: <span className="font-mono text-emerald-600 dark:text-emerald-400">{'{STUDENT_NAME}'}, {'{ADMISSION_NO}'}, {'{CLASS_GRADE}'}, {'{SECTION}'}, {'{SCHOOL_NAME}'}</span>
                  </p>
                </div>

                {/* Recipient Selector if multiple */}
                {recipients.length > 1 && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Previewing As Recipient ({selectedRecipientIndex + 1} of {recipients.length})
                    </label>
                    <select
                      value={selectedRecipientIndex}
                      onChange={e => setSelectedRecipientIndex(Number(e.target.value))}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                    >
                      {recipients.map((r, i) => (
                        <option key={i} value={i}>
                          {r.name} • {r.phone} ({r.classGrade ? `${r.classGrade}-${r.section}` : r.role || 'Recipient'})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Recipient verification card */}
                {currentRecipient && (
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{currentRecipient.name}</div>
                      <div className="text-slate-500 dark:text-slate-400">
                        Phone: <span className="font-mono font-semibold">{currentRecipient.phone}</span>
                        {phoneValidation.isValid ? (
                          <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-bold inline-flex items-center gap-1">
                            <Check className="w-3 h-3" /> Valid format
                          </span>
                        ) : (
                          <span className="ml-2 text-rose-500 font-bold inline-flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" /> {phoneValidation.error}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                      {currentRecipient.role || 'Parent'}
                    </span>
                  </div>
                )}
              </div>

              {/* Right Column: High-Fidelity WhatsApp Bubble Preview */}
              <div className="md:col-span-5 flex flex-col">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                  <span>WhatsApp Chat Preview</span>
                  <span className="text-[10px] font-normal text-emerald-600 dark:text-emerald-400 font-mono">
                    256-bit TLS Encrypted
                  </span>
                </div>

                {/* Phone Mockup Screen */}
                <div className="flex-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#efeae2] dark:bg-[#0b141a] p-4 flex flex-col justify-between shadow-inner min-h-[280px]">
                  {/* WhatsApp chat top bar */}
                  <div className="bg-[#008069] text-white p-2.5 rounded-xl shadow-xs flex items-center gap-2 mb-3">
                    <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center font-bold text-xs">
                      TV
                    </div>
                    <div className="leading-tight flex-1">
                      <div className="font-bold text-xs">{store.profile?.name || 'TEQVERSE Official Desk'}</div>
                      <div className="text-[10px] text-emerald-100">Verified Business Account</div>
                    </div>
                  </div>

                  {/* Chat bubble */}
                  <div className="bg-white dark:bg-[#1f2c34] text-slate-900 dark:text-white p-3.5 rounded-2xl rounded-tl-xs shadow-md border border-slate-200/50 dark:border-slate-700/50 text-xs leading-relaxed space-y-2">
                    <div className="whitespace-pre-wrap">{previewMessage}</div>
                    <div className="flex items-center justify-end gap-1 text-[10px] text-slate-400 font-mono pt-1">
                      <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    </div>
                  </div>

                  {/* Manual fallback action */}
                  <div className="pt-4 flex items-center gap-2">
                    <a
                      href={directWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-900/10 hover:bg-slate-900/20 dark:bg-white/10 dark:hover:bg-white/20 text-slate-800 dark:text-slate-200 font-bold text-[11px] transition-colors"
                      title="Open in WhatsApp Web or native app"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open WhatsApp Web
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="py-2 px-3 rounded-xl bg-slate-900/10 hover:bg-slate-900/20 dark:bg-white/10 dark:hover:bg-white/20 text-slate-800 dark:text-slate-200 font-bold text-[11px] transition-colors flex items-center gap-1"
                      title="Copy wa.me link to clipboard"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedLink ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: RECIPIENTS QUEUE */}
          {activeTab === 'recipients' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Total Recipients: <strong className="text-slate-900 dark:text-white">{recipients.length}</strong></span>
                <span>Ready to dispatch via official WhatsApp Cloud gateway</span>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3">#</th>
                      <th className="p-3">Recipient Name</th>
                      <th className="p-3">WhatsApp Phone</th>
                      <th className="p-3">Role / Class</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                    {recipients.map((r, i) => {
                      const check = validatePhoneNumber(r.phone);
                      return (
                        <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="p-3 text-slate-400">{i + 1}</td>
                          <td className="p-3 font-bold text-slate-900 dark:text-white">{r.name}</td>
                          <td className="p-3 font-mono">{r.phone}</td>
                          <td className="p-3 text-slate-500">
                            {r.classGrade ? `${r.classGrade}-${r.section}` : r.role || 'Parent'}
                          </td>
                          <td className="p-3">
                            {check.isValid ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="w-3 h-3" /> Valid
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-500">
                                <AlertCircle className="w-3 h-3" /> Invalid Phone
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: TRANSMISSION LOGS */}
          {activeTab === 'logs' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Recent WhatsApp Transmissions ({logs.length})
                </span>
                <button
                  type="button"
                  onClick={loadLogs}
                  disabled={isLoadingLogs}
                  className="inline-flex items-center gap-1 text-xs text-emerald-600 hover:text-emerald-500 font-semibold cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLogs ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {logs.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  No transmissions logged yet. Dispatches will appear here.
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden max-h-[350px] overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 sticky top-0">
                      <tr>
                        <th className="p-3">Time</th>
                        <th className="p-3">Recipient</th>
                        <th className="p-3">Template</th>
                        <th className="p-3">Message Excerpt</th>
                        <th className="p-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                      {logs.map((l, i) => (
                        <tr key={l.id || i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="p-3 text-slate-400 whitespace-nowrap">
                            {new Date(l.sentAt || l.deliveredAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="p-3">
                            <div className="font-bold text-slate-900 dark:text-white">{l.recipientName}</div>
                            <div className="text-[11px] font-mono text-slate-400">{l.recipientPhone}</div>
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                              {l.templateType}
                            </span>
                          </td>
                          <td className="p-3 text-slate-600 dark:text-slate-300 max-w-xs truncate" title={l.messageContent}>
                            {l.messageContent}
                          </td>
                          <td className="p-3">
                            {l.status === 'Delivered' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Delivered
                              </span>
                            ) : l.status === 'Sent' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-600 dark:text-sky-400">
                                <Clock className="w-3.5 h-3.5" /> Sent
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-500">
                                <AlertCircle className="w-3.5 h-3.5" /> {l.status}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: PROVIDER SETTINGS */}
          {activeTab === 'settings' && (
            <form onSubmit={handleSaveConfig} className="space-y-4 max-w-lg">
              {configSuccessMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  {configSuccessMsg}
                </div>
              )}

              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-amber-600" /> Official WhatsApp Cloud API Credentials
                </div>
                <p>
                  Tokens are stored securely on the server and never exposed in the client. When Mock/Sandbox mode is active, deliveries are automatically simulated without Meta account billing.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  WhatsApp Phone Number ID
                </label>
                <input
                  type="text"
                  placeholder="e.g. 10482910492810"
                  value={cfgPhoneId}
                  onChange={e => setCfgPhoneId(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Permanent System User Access Token
                </label>
                <input
                  type="password"
                  placeholder={config?.hasAccessToken ? '•••••••••••••••••••••••• (Leave blank to keep current)' : 'EAAG...'}
                  value={cfgToken}
                  onChange={e => setCfgToken(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <input
                  type="checkbox"
                  id="mockMode"
                  checked={cfgMockMode}
                  onChange={e => setCfgMockMode(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                />
                <label htmlFor="mockMode" className="text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                  Enable Mock Simulator Mode (Free sandbox testing with truthful delivery simulation)
                </label>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSavingConfig}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md transition-colors cursor-pointer"
                >
                  {isSavingConfig ? 'Saving...' : 'Save Configuration'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {recipients.length > 1 ? (
              <span>Queue: <strong>{recipients.length} recipients</strong></span>
            ) : (
              <span>Target: <strong>{currentRecipient?.name}</strong> ({currentRecipient?.phone})</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs transition-colors"
            >
              Close
            </button>

            {recipients.length > 1 ? (
              <button
                type="button"
                disabled={isSending || recipients.length === 0}
                onClick={handleSendBulk}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isSending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Send to All {recipients.length} Recipients</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isSending || !currentRecipient}
                onClick={handleSendSingle}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isSending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Send WhatsApp Message</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
