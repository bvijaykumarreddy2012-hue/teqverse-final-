import React, { useState } from 'react';
import {
  X,
  Sparkles,
  Check,
  CreditCard,
  Layers,
  Palette,
  Eye,
  Award,
  ShieldCheck,
  RotateCw,
  Printer,
  Download,
  CheckCircle2,
  SlidersHorizontal,
  Bookmark
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { TemplateId, IdCardType } from '../views/IdCardGeneratorView';

interface IdCardTemplateSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedTemplate: TemplateId;
  onSelectTemplate: (template: TemplateId) => void;
  store: SchoolStoreData;
  cardType: IdCardType;
}

interface TemplatePresetInfo {
  id: TemplateId;
  title: string;
  subtitle: string;
  orientation: 'Portrait' | 'Landscape';
  accentGradient: string;
  badgeColor: string;
  features: string[];
  description: string;
  frontPreviewBg: string;
  backPreviewBg: string;
}

const TEMPLATE_PRESETS: TemplatePresetInfo[] = [
  {
    id: 'Modern',
    title: 'Modern Electric Cyber',
    subtitle: 'Cyan gradient with digital micro-patterns & dynamic QR barcode',
    orientation: 'Portrait',
    accentGradient: 'from-sky-500 via-blue-600 to-indigo-700',
    badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
    features: ['High-contrast photo frame', 'Dynamic digital barcode', 'Security hologram spot', 'Dual-color reverse side'],
    description: 'Designed for contemporary STEM, tech-forward institutions, and high schools needing modern identity aesthetics.',
    frontPreviewBg: 'bg-gradient-to-b from-sky-600 to-indigo-900',
    backPreviewBg: 'bg-slate-50'
  },
  {
    id: 'Classic',
    title: 'Classic Academic Prestige',
    subtitle: 'Scholastic navy & crimson crest with gold foil guilloche frame',
    orientation: 'Portrait',
    accentGradient: 'from-blue-950 via-blue-900 to-amber-600',
    badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    features: ['Gold-embossed crest header', 'Traditional serif typography', 'Statutory conduct terms', 'Principal seal block'],
    description: 'Perfect for heritage academies, boarding institutions, CBSE/ICSE schools with traditional scholastic standards.',
    frontPreviewBg: 'bg-gradient-to-b from-blue-950 to-indigo-950',
    backPreviewBg: 'bg-[#faf8f5]'
  },
  {
    id: 'Corporate',
    title: 'Executive Dark Slate',
    subtitle: 'Tamper-evident dark slate with simulated lanyard cutout clip',
    orientation: 'Portrait',
    accentGradient: 'from-slate-900 via-slate-800 to-blue-950',
    badgeColor: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
    features: ['Lanyard cutout slot indicator', 'High-security dark theme', 'Emergency security hotline', 'RFID chip layout'],
    description: 'Tailored for senior secondary faculty, campus administrators, non-teaching executives, and visiting dignitaries.',
    frontPreviewBg: 'bg-slate-900',
    backPreviewBg: 'bg-slate-950'
  },
  {
    id: 'School Color',
    title: 'School Botanical Harmony',
    subtitle: 'Emerald green & teal shield with eco-campus motifs',
    orientation: 'Portrait',
    accentGradient: 'from-emerald-600 via-teal-700 to-emerald-900',
    badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    features: ['Eco-friendly green theme', 'Department & house tags', 'Clean medical info box', 'Return postage block'],
    description: 'Fresh and energetic aesthetic for primary, middle schools, and eco-certified campuses.',
    frontPreviewBg: 'bg-gradient-to-b from-emerald-700 to-teal-950',
    backPreviewBg: 'bg-emerald-50/50'
  },
  {
    id: 'Minimal',
    title: 'Minimal Swiss Precision',
    subtitle: 'High-contrast monochrome typography with geometric discipline',
    orientation: 'Portrait',
    accentGradient: 'from-slate-800 via-zinc-900 to-neutral-950',
    badgeColor: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30',
    features: ['Maximal readability typography', 'Zero visual clutter', 'High-density barcode strip', 'Clean contact grid'],
    description: 'Ideal for industrial design, high-volume automated barcode scanning kiosks, and rapid batch printing.',
    frontPreviewBg: 'bg-zinc-900',
    backPreviewBg: 'bg-white'
  },
  {
    id: 'Premium',
    title: 'Premium Gold Seal',
    subtitle: 'Luxury gold guilloche border with holographic institutional seal',
    orientation: 'Portrait',
    accentGradient: 'from-amber-600 via-yellow-600 to-amber-800',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    features: ['Metallic gold edge trim', 'Certified tamper-proof seal', 'Watermark lattice texture', 'Signature attestation'],
    description: 'Prestigious identity badge for university entrance, student council leaders, and distinguished faculty.',
    frontPreviewBg: 'bg-gradient-to-b from-amber-700 to-yellow-950',
    backPreviewBg: 'bg-amber-50/60'
  },
  {
    id: 'Portrait',
    title: 'Vertical Portrait Pro',
    subtitle: 'Maximized photo avatar area with vertical lanyard slot',
    orientation: 'Portrait',
    accentGradient: 'from-indigo-600 via-purple-700 to-indigo-900',
    badgeColor: 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30',
    features: ['Extra-large scholar avatar', 'Quick emergency pill', 'Bus route & hostel status', 'Full-width barcode'],
    description: 'Optimized for campus security guards to identify scholars quickly from a distance at main entry gates.',
    frontPreviewBg: 'bg-gradient-to-b from-indigo-700 to-purple-950',
    backPreviewBg: 'bg-indigo-50/40'
  },
  {
    id: 'Royal',
    title: 'Royal Crest Academy',
    subtitle: 'Heritage crest styling with ceremonial navy and burgundy identity',
    orientation: 'Portrait',
    accentGradient: 'from-rose-900 via-red-800 to-amber-700',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    features: ['Formal crest-led identity', 'High-contrast portrait', 'Academic identity details', 'Signature-ready reverse'],
    description: 'A formal academic identity style for schools preferring a traditional crest and ceremonial palette.',
    frontPreviewBg: 'bg-gradient-to-b from-rose-950 to-amber-900',
    backPreviewBg: 'bg-rose-50'
  },
  {
    id: 'Gradient',
    title: 'Aurora Gradient',
    subtitle: 'Contemporary layered gradient with clean geometric accents',
    orientation: 'Landscape',
    accentGradient: 'from-cyan-500 via-violet-600 to-fuchsia-700',
    badgeColor: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
    features: ['Vibrant gradient identity', 'Clear role and class hierarchy', 'QR and barcode ready', 'Landscape-friendly'],
    description: 'A modern, colorful design for technology-focused campuses and contemporary staff badges.',
    frontPreviewBg: 'bg-gradient-to-r from-cyan-700 via-violet-800 to-fuchsia-900',
    backPreviewBg: 'bg-violet-50'
  },
  {
    id: 'Eco',
    title: 'Eco Campus',
    subtitle: 'Nature-inspired forest green and warm ivory campus identity',
    orientation: 'Portrait',
    accentGradient: 'from-emerald-800 via-green-700 to-lime-600',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    features: ['Nature-inspired palette', 'Readable information blocks', 'Portrait photo area', 'Reverse-side contact panel'],
    description: 'A calm, approachable campus identity for schools with green or sustainability-led branding.',
    frontPreviewBg: 'bg-gradient-to-b from-emerald-900 to-lime-800',
    backPreviewBg: 'bg-emerald-50'
  },
  {
    id: 'Monochrome',
    title: 'Monochrome Elite',
    subtitle: 'Minimal black, white and graphite high-contrast identity',
    orientation: 'Portrait',
    accentGradient: 'from-zinc-950 via-zinc-700 to-zinc-500',
    badgeColor: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30',
    features: ['Black-and-white contrast', 'Minimal visual noise', 'Compact identity layout', 'Printer-friendly palette'],
    description: 'A restrained monochrome identity for economical printing and professional staff or student cards.',
    frontPreviewBg: 'bg-gradient-to-b from-zinc-950 to-zinc-600',
    backPreviewBg: 'bg-zinc-100'
  },
  {
    id: 'Landscape',
    title: 'CR-80 Horizontal Landscape',
    subtitle: 'Standard wallet CR-80 card format with side-by-side photo and data columns',
    orientation: 'Landscape',
    accentGradient: 'from-blue-700 via-indigo-600 to-sky-600',
    badgeColor: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    features: ['Two-column horizontal layout', 'Fits standard card holders', 'Integrated RFID badge', 'Compact reverse side'],
    description: 'The industry-standard horizontal card layout favored by RFID turnstiles and library check-in counters.',
    frontPreviewBg: 'bg-gradient-to-r from-blue-800 to-indigo-900',
    backPreviewBg: 'bg-slate-50'
  }
];

export const IdCardTemplateSelectorModal: React.FC<IdCardTemplateSelectorModalProps> = ({
  isOpen,
  onClose,
  selectedTemplate,
  onSelectTemplate,
  store,
  cardType
}) => {
  const [activePreviewSide, setActivePreviewSide] = useState<'Front' | 'Back'>('Front');
  const [previewTemplate, setPreviewTemplate] = useState<TemplatePresetInfo>(
    TEMPLATE_PRESETS.find(t => t.id === selectedTemplate) || TEMPLATE_PRESETS[0]
  );

  if (!isOpen) return null;

  const handleApply = (templateId: TemplateId) => {
    onSelectTemplate(templateId);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md overflow-y-auto animate-fadeIn">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-6xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Banner */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-sky-600 via-indigo-600 to-sky-700 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20 shadow-inner">
              <Palette className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-white flex items-center gap-2">
                  Default School ID Card Template Library
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-white/20 text-white border border-white/20">
                  8 Presets
                </span>
              </div>
              <p className="text-xs text-sky-100">
                Select from our curated set of professional Front &amp; Back identity card templates for {cardType}s.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body: Left presets grid, Right interactive Dual-Sided Mockup preview */}
        <div className="p-6 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Preset Template Cards List */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Available Card Layouts ({TEMPLATE_PRESETS.length})
              </span>
              <span className="text-[11px] text-slate-400 font-medium">Click to preview details</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto pr-1">
              {TEMPLATE_PRESETS.map(preset => {
                const isSelected = selectedTemplate === preset.id;
                const isCurrentPreview = previewTemplate.id === preset.id;

                return (
                  <div
                    key={preset.id}
                    onClick={() => setPreviewTemplate(preset)}
                    className={`p-4 rounded-2xl border-2 transition-all cursor-pointer relative flex flex-col justify-between space-y-3 group ${
                      isCurrentPreview
                        ? 'border-sky-500 bg-sky-50/40 dark:bg-sky-950/40 shadow-md ring-2 ring-sky-500/20'
                        : isSelected
                        ? 'border-emerald-500 bg-emerald-50/20 dark:bg-emerald-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div>
                      {/* Top Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className={`w-3.5 h-3.5 rounded-full bg-gradient-to-tr ${preset.accentGradient}`} />
                          <h4 className="font-bold text-xs text-slate-900 dark:text-white group-hover:text-sky-600 transition-colors">
                            {preset.title}
                          </h4>
                        </div>
                        {isSelected && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-emerald-500 text-white shrink-0">
                            Active
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                        {preset.subtitle}
                      </p>
                    </div>

                    {/* Features Badges */}
                    <div className="flex flex-wrap gap-1 pt-1">
                      {preset.features.slice(0, 2).map((feat, i) => (
                        <span
                          key={i}
                          className="text-[9px] font-semibold px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                        >
                          {feat}
                        </span>
                      ))}
                    </div>

                    {/* Action Bar */}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 dark:border-slate-800/80 text-[11px]">
                      <span className="font-mono text-[10px] text-slate-400 font-bold uppercase">
                        {preset.orientation}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleApply(preset.id);
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                          isSelected
                            ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                            : 'bg-sky-600 hover:bg-sky-500 text-white shadow-xs'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isSelected ? 'Applied' : 'Select'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: High-Fidelity Front & Back Template Graphic Mockup */}
          <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 flex flex-col items-center justify-between space-y-4">
            <div className="w-full flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-sky-500" />
                  {previewTemplate.title}
                </h3>
                <span className="text-[10px] text-slate-400">Template Spec &amp; Layout Inspection</span>
              </div>

              {/* Front / Back Side Switcher */}
              <div className="inline-flex rounded-xl bg-slate-200 dark:bg-slate-800 p-0.5 text-xs font-bold">
                <button
                  onClick={() => setActivePreviewSide('Front')}
                  className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                    activePreviewSide === 'Front'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-white'
                  }`}
                >
                  Front Side
                </button>
                <button
                  onClick={() => setActivePreviewSide('Back')}
                  className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                    activePreviewSide === 'Back'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-white'
                  }`}
                >
                  Back Side
                </button>
              </div>
            </div>

            {/* Graphic Template Preview Card Container */}
            <div className="py-2 flex items-center justify-center w-full">
              {/* FRONT SIDE VECTOR TEMPLATE */}
              {activePreviewSide === 'Front' && (
                <div
                  className={`w-64 ${
                    previewTemplate.orientation === 'Landscape' ? 'w-80 h-52' : 'h-96'
                  } rounded-2xl shadow-2xl border-2 border-slate-300 dark:border-slate-700 overflow-hidden relative flex flex-col justify-between p-4 text-white bg-gradient-to-br ${
                    previewTemplate.accentGradient
                  } transition-all`}
                >
                  {/* Lanyard Cutout Slot */}
                  <div className="w-12 h-1.5 rounded-full bg-white/30 mx-auto -mt-1 shadow-inner" />

                  {/* Header Branding */}
                  <div className="text-center pt-2">
                    <div className="text-[11px] font-black uppercase tracking-wider text-white">
                      {store.profile.name}
                    </div>
                    <div className="text-[8px] text-sky-200 uppercase">
                      Official {cardType} Identity Card • {store.profile.academicYear}
                    </div>
                  </div>

                  {/* Photo Area */}
                  <div className="flex flex-col items-center my-auto space-y-2">
                    <div className="w-20 h-24 rounded-xl bg-white/20 border-2 border-white/60 shadow-lg flex items-center justify-center backdrop-blur-xs relative">
                      <div className="w-12 h-12 rounded-full bg-white/30 flex items-center justify-center text-white font-black text-xl">
                        A
                      </div>
                      <div className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-sky-500 text-[7px] font-bold text-white uppercase">
                        Active
                      </div>
                    </div>

                    <div className="text-center">
                      <div className="font-black text-sm text-white">Aarav Sharma</div>
                      <div className="text-[10px] text-sky-200 font-medium">Class Grade 10 - Section A</div>
                      <div className="font-mono text-[9px] text-white/90 font-bold mt-0.5">ADM: TV-2026-0105</div>
                    </div>
                  </div>

                  {/* Bottom Strip: RFID & Barcode */}
                  <div className="bg-black/30 backdrop-blur-md -mx-4 -mb-4 p-2.5 flex items-center justify-between border-t border-white/20">
                    <div className="font-mono text-[8px] text-sky-200">
                      ROLL: 10A-05 • O+ POSITIVE
                    </div>
                    <div className="px-2 py-0.5 rounded bg-white text-slate-900 font-mono text-[8px] font-black">
                      |||||||||||
                    </div>
                  </div>
                </div>
              )}

              {/* BACK SIDE VECTOR TEMPLATE */}
              {activePreviewSide === 'Back' && (
                <div
                  className={`w-64 ${
                    previewTemplate.orientation === 'Landscape' ? 'w-80 h-52' : 'h-96'
                  } rounded-2xl shadow-2xl border-2 border-slate-300 dark:border-slate-700 overflow-hidden relative flex flex-col justify-between p-4 text-slate-900 bg-white dark:bg-slate-900 dark:text-white transition-all`}
                >
                  <div>
                    {/* Magnetic Stripe on Top */}
                    <div className="h-6 bg-slate-900 dark:bg-black -mx-4 -mt-4 mb-3 border-b border-slate-700 shadow-inner flex items-center justify-end px-3">
                      <span className="font-mono text-[8px] text-amber-400 font-bold">CARD NO: 4092-8819-0105</span>
                    </div>

                    <div className="text-center pb-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] font-black uppercase text-sky-700 dark:text-sky-400">
                        {store.profile.name}
                      </div>
                      <div className="text-[8px] text-slate-500 dark:text-slate-400 truncate">
                        {store.profile.address}, {store.profile.city}
                      </div>
                    </div>

                    <div className="py-2 space-y-1.5 text-[8.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      <div className="font-bold text-slate-900 dark:text-white uppercase text-[8px]">
                        Cardholder Terms &amp; Security:
                      </div>
                      <p>1. Must be displayed on campus at all times during academic hours.</p>
                      <p>2. Report loss immediately to Administration: {store.profile.phone}.</p>
                      <p>3. If found, please return to the school front desk.</p>
                    </div>
                  </div>

                  {/* QR & Principal Signature Block */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center font-mono text-[7px] text-slate-500">
                      [QR CODE]
                    </div>
                    <div className="text-center">
                      <div className="w-20 border-b border-slate-400 dark:border-slate-600 mb-0.5" />
                      <span className="text-[8px] font-bold text-slate-800 dark:text-slate-200">
                        Principal Signature
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            <div className="w-full pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {previewTemplate.description}
              </span>

              <button
                type="button"
                onClick={() => handleApply(previewTemplate.id)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-black text-xs shadow-lg shadow-sky-600/25 cursor-pointer flex items-center gap-1.5 transition-all"
              >
                <Check className="w-4 h-4" />
                <span>Apply {previewTemplate.title}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/80 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Standard CR-80 format • Vector print resolution • Browser Print &amp; PDF ready</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold cursor-pointer transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
