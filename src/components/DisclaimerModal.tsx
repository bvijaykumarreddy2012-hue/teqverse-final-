import React from 'react';
import {
  X,
  ShieldAlert,
  AlertCircle,
  FileText,
  Database,
  CheckCircle2,
  Info,
  Building
} from 'lucide-react';
import { TeqverseLogo } from './TeqverseLogo';
import { TEQVERSE_PRODUCT_NAME } from '../services/cryptoLicenseEngine';

interface DisclaimerModalProps {
  onClose: () => void;
}

export const DisclaimerModal: React.FC<DisclaimerModalProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Institutional Legal Disclaimer & Data Notice
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {TEQVERSE_PRODUCT_NAME} • Commercial Enterprise Edition
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/80 text-amber-900 dark:text-amber-300 space-y-1">
            <span className="font-bold flex items-center gap-1.5 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              Important Terms of Software Use:
            </span>
            <p className="text-[11px]">
              By operating this Software, the licensed institution, its administrators, teachers, and staff acknowledge and agree to the statutory provisions described below.
            </p>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>1. Licensed Software Operation</span>
              </h4>
              <p>
                The Software is provided strictly under license by TEQVERSE Technologies. It is not sold. Title and intellectual property rights in the Software remain exclusively with TEQVERSE.
              </p>
            </div>

            <div className="space-y-1">
              <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>2. Mandatory Backup Responsibility</span>
              </h4>
              <p>
                The Institution is solely and exclusively responsible for creating, scheduling, and verifying routine offline and external backups of its database. TEQVERSE shall not be held liable for any data loss resulting from hardware failure, operating system crash, virus infection, accidental deletion, or electrical faults.
              </p>
            </div>

            <div className="space-y-1">
              <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>3. Accuracy of Institutional Records</span>
              </h4>
              <p>
                The Institution and authorized operators are solely responsible for verifying the accuracy, truthfulness, and completeness of all entered scholar profiles, parent contacts, Aadhaar details, fee balances, examination marks, and attendance records.
              </p>
            </div>

            <div className="space-y-1">
              <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>4. AI & OCR Generated Suggestions</span>
              </h4>
              <p>
                Any artificial intelligence, OCR scanning, question paper generation, or document summarization features provide advisory suggestions only. Authorized institutional personnel must inspect and verify all extracted data and generated examination questions prior to official use.
              </p>
            </div>

            <div className="space-y-1">
              <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>5. Security & Supported Versions</span>
              </h4>
              <p>
                TEQVERSE applies commercial defense-in-depth security standards and integrity protection. However, no software environment can guarantee absolute invulnerability. The Institution must maintain supported Windows operating systems, current antivirus protection, and official TEQVERSE updates.
              </p>
            </div>

            <div className="space-y-1">
              <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>6. Legal, Tax, & Academic Compliance</span>
              </h4>
              <p>
                All final decisions regarding state educational board compliance (CBSE/ICSE/State Board), taxation (GST/TDS), statutory PF/ESI deductions, and student promotion policies remain the sole responsibility of the Institution's management and certified advisors.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            TEQVERSE Technologies • Bengaluru, India
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 font-bold text-xs text-white cursor-pointer transition-all shadow-md shadow-sky-600/20"
          >
            I Acknowledge & Understand
          </button>
        </div>
      </div>
    </div>
  );
};
