import React from 'react';
import {
  X,
  ShieldCheck,
  Globe,
  Mail,
  Phone,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Cpu,
  Layers,
  Sparkles,
  Award
} from 'lucide-react';
import { TeqverseLogo } from './TeqverseLogo';
import { TEQVERSE_PRODUCT_NAME, TEQVERSE_PRODUCT_VERSION } from '../services/cryptoLicenseEngine';
import { LicenseInfo } from '../types';

interface AboutModalProps {
  license: LicenseInfo;
  onClose: () => void;
  onOpenDisclaimer?: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ license, onClose, onOpenDisclaimer }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-6 bg-gradient-to-r from-sky-50 via-indigo-50/40 to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <TeqverseLogo variant="auto" size="md" showTagline={true} />
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {TEQVERSE_PRODUCT_NAME}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                v{TEQVERSE_PRODUCT_VERSION}
              </span>
            </div>
            <p className="text-slate-500 dark:text-slate-400 font-medium">
              Commercial Enterprise Edition • Standalone Windows & Web Architecture
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Brand:</span>
              <span className="font-bold text-slate-900 dark:text-white">TEQVERSE Technologies</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Official Tagline:</span>
              <span className="font-semibold text-sky-600 dark:text-sky-400 italic">Technology Beyond Boundaries</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Official Portal:</span>
              <a
                href="https://teqverse.in"
                target="_blank"
                rel="noreferrer"
                className="font-bold text-sky-600 hover:underline flex items-center gap-1"
              >
                <span>https://teqverse.in</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Active License Plan:</span>
              <span className="font-bold text-indigo-600 dark:text-indigo-400">
                {license.plan} ({license.status})
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Licensed Scholar Quota:</span>
              <span className="font-bold text-slate-900 dark:text-white">
                Up to {license.studentLimit.toLocaleString('en-IN')} Active Scholars
              </span>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1.5 leading-relaxed">
            <p>
              Copyright © 2026 TEQVERSE. All rights reserved.
            </p>
            <p>
              This product is protected by copyright law and international treaties. Unauthorized reproduction, distribution, or reverse engineering of this software, or any portion of it, is strictly prohibited and subject to severe civil and criminal penalties under the laws of India.
            </p>
          </div>

          <div className="pt-2 flex items-center justify-between flex-wrap gap-2 text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-3">
              {onOpenDisclaimer && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDisclaimer();
                  }}
                  className="text-xs font-bold text-sky-600 hover:underline cursor-pointer"
                >
                  View Institutional Legal Disclaimer →
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  window.dispatchEvent(new CustomEvent('open-data-diagnostics-modal'));
                }}
                className="text-xs font-bold text-emerald-600 hover:underline cursor-pointer"
              >
                Run Data Consistency Audit →
              </button>
            </div>

            <div className="flex items-center gap-3 ml-auto text-[11px]">
              <a href="https://teqverse.in" target="_blank" rel="noreferrer" className="hover:text-sky-500 transition-colors">
                teqverse.in
              </a>
              <span>•</span>
              <a href="mailto:support@teqverse.in" className="hover:text-sky-500 transition-colors">
                support@teqverse.in
              </a>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 font-bold text-xs text-slate-800 dark:text-slate-200 cursor-pointer transition-all"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
