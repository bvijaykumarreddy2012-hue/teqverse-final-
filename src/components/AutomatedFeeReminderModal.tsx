import React, { useState, useEffect, useMemo } from 'react';
import {
  MessageSquare,
  Send,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  X,
  RefreshCw,
  Bell,
  Check,
  ChevronRight,
  Shield,
  Clock,
  Layers
} from 'lucide-react';
import {
  bulkSendWhatsAppMessages,
  substituteTemplate,
  WhatsAppRecipient
} from '../services/whatsappService';
import { SchoolStoreData, Student } from '../types';
import { apiClient } from '../services/apiClient';

interface AutomatedFeeReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  recipients: WhatsAppRecipient[];
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const AutomatedFeeReminderModal: React.FC<AutomatedFeeReminderModalProps> = ({
  isOpen,
  onClose,
  recipients,
  store,
  onUpdateStore
}) => {
  const [channels, setChannels] = useState({
    whatsapp: true,
    push: true,
    inbox: true
  });
  
  const [isSending, setIsSending] = useState(false);
  const [successCount, setSuccessCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [status, setStatus] = useState<'idle' | 'processing' | 'completed'>('idle');
  
  const [messageTemplate, setMessageTemplate] = useState(
    'Dear Parent of {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}), this is a reminder from {SCHOOL_NAME} regarding pending fees of ₹{FEE_DUE}. Kindly clear the balance to avoid late fees. - Finance Dept'
  );

  if (!isOpen) return null;

  const handleSendReminders = async () => {
    setIsSending(true);
    setStatus('processing');
    setSuccessCount(0);
    setErrorCount(0);

    try {
      // 1. Send WhatsApp if enabled
      if (channels.whatsapp) {
        const whatsappMessages = recipients.map(r => {
          const vars = {
            SCHOOL_NAME: store.profile.name,
            STUDENT_NAME: r.name,
            CLASS_GRADE: r.classGrade,
            SECTION: r.section,
            FEE_DUE: r.extraVars?.FEE_DUE || '0',
            DUE_DATE: r.extraVars?.DUE_DATE || ''
          };
          return {
            recipientPhone: r.phone,
            recipientName: r.name,
            templateType: 'fee_reminder',
            messageContent: substituteTemplate(messageTemplate, vars),
            studentId: r.studentId
          };
        });

        await bulkSendWhatsAppMessages({
          messages: whatsappMessages,
          templateType: 'fee_reminder'
        });
      }

      // 2. Send Push Notifications & Inbox messages via backend
      if (channels.push || channels.inbox) {
        const notificationPayload = recipients.map(r => {
          const vars = {
            SCHOOL_NAME: store.profile.name,
            STUDENT_NAME: r.name,
            CLASS_GRADE: r.classGrade,
            SECTION: r.section,
            FEE_DUE: r.extraVars?.FEE_DUE || '0',
            DUE_DATE: r.extraVars?.DUE_DATE || ''
          };
          return {
            studentId: r.studentId,
            title: 'Fee Payment Reminder',
            message: substituteTemplate(messageTemplate, vars),
            channels: {
              push: channels.push,
              inbox: channels.inbox
            },
            data: {
              type: 'fee_reminder',
              amount: r.extraVars?.FEE_DUE
            }
          };
        });

        const response = await apiClient.post<any>('/api/v1/notifications/bulk-send', {
          notifications: notificationPayload
        });
        const result = response.data || (response as any);
        if (response.status >= 400 || result?.success === false) {
          throw new Error(result?.error || 'Fee reminder notification dispatch failed.');
        }
        setSuccessCount(Number(result?.processedStudentCount || 0));
        setErrorCount(Number(result?.skippedCount || 0));
      } else if (channels.whatsapp) {
        setSuccessCount(recipients.length);
      } else {
        setSuccessCount(0);
      }

      setStatus('completed');
    } catch (err) {
      console.error('Failed to send automated reminders:', err);
      setErrorCount(recipients.length);
      setStatus('completed');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200 dark:border-slate-800">
        <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-sky-500/10 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Automated Fee Reminders</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Dispatching to {recipients.length} students with outstanding dues</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {status === 'idle' && (
            <>
              {/* Channel Selection */}
              <div className="grid grid-cols-3 gap-4">
                <button
                  onClick={() => setChannels(prev => ({ ...prev, whatsapp: !prev.whatsapp }))}
                  className={`p-4 rounded-2xl border transition-all flex flex-col items-center gap-2 ${
                    channels.whatsapp 
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' 
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-400'
                  }`}
                >
                  <MessageSquare className="w-6 h-6" />
                  <span className="text-xs font-bold">WhatsApp</span>
                  {channels.whatsapp && <Check className="w-3 h-3 absolute top-2 right-2" />}
                </button>

                <button
                  onClick={() => setChannels(prev => ({ ...prev, push: !prev.push }))}
                  className={`p-4 rounded-2xl border transition-all flex flex-col items-center gap-2 ${
                    channels.push 
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-400' 
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-400'
                  }`}
                >
                  <Smartphone className="w-6 h-6" />
                  <span className="text-xs font-bold">Push (App)</span>
                </button>

                <button
                  onClick={() => setChannels(prev => ({ ...prev, inbox: !prev.inbox }))}
                  className={`p-4 rounded-2xl border transition-all flex flex-col items-center gap-2 ${
                    channels.inbox 
                    ? 'border-purple-500 bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400' 
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-400'
                  }`}
                >
                  <Bell className="w-6 h-6" />
                  <span className="text-xs font-bold">App Inbox</span>
                </button>
              </div>

              {/* Template Editor */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Message Content</label>
                <textarea
                  value={messageTemplate}
                  onChange={(e) => setMessageTemplate(e.target.value)}
                  className="w-full p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:ring-2 focus:ring-sky-500 outline-none transition-all"
                  rows={4}
                />
                <div className="flex flex-wrap gap-2">
                  {['{STUDENT_NAME}', '{FEE_DUE}', '{SCHOOL_NAME}', '{CLASS_GRADE}'].map(tag => (
                    <button
                      key={tag}
                      onClick={() => setMessageTemplate(prev => prev + tag)}
                      className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-500 hover:text-sky-500"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex gap-3">
                <AlertCircle className="w-5 h-5 text-amber-500 shrink-0" />
                <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                  This action will trigger multi-channel notifications to all selected scholars. Please ensure the message content is accurate before proceeding.
                </p>
              </div>
            </>
          )}

          {status === 'processing' && (
            <div className="py-12 flex flex-col items-center justify-center space-y-4">
              <RefreshCw className="w-12 h-12 text-sky-500 animate-spin" />
              <div className="text-center">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Processing Reminders</h3>
                <p className="text-sm text-slate-500">Communicating with messaging gateways...</p>
              </div>
            </div>
          )}

          {status === 'completed' && (
            <div className="py-8 flex flex-col items-center justify-center space-y-6">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <div className="text-center">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">Workflow Completed</h3>
                <p className="text-sm text-slate-500 mt-1">Successfully dispatched reminders to {successCount} students.</p>
                {errorCount > 0 && <p className="text-xs text-rose-500 mt-1">{errorCount} dispatches failed.</p>}
              </div>
              <button
                onClick={onClose}
                className="px-8 py-3 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-sm"
              >
                Done
              </button>
            </div>
          )}
        </div>

        {status === 'idle' && (
          <div className="p-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-center justify-end gap-3">
            <button
              onClick={onClose}
              className="px-6 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 font-bold text-sm"
            >
              Cancel
            </button>
            <button
              onClick={handleSendReminders}
              disabled={isSending || (!channels.whatsapp && !channels.push && !channels.inbox)}
              className="px-8 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm shadow-lg shadow-sky-600/20 transition-all flex items-center gap-2 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Trigger Workflow
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
