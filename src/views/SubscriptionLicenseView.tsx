import React, { useState, useEffect } from 'react';
import {
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  Copy,
  Clock,
  Sparkles,
  AlertCircle,
  Building,
  Users,
  Lock,
  ArrowRight,
  Sliders,
  Check,
  FileSpreadsheet,
  Cpu,
  Mail,
  Zap,
  ShieldAlert,
  Info
} from 'lucide-react';
import { CanonicalPlan, LicenseInfo, PlanType, Student, UserRole } from '../types';
import { LicenseActivation } from '../components/LicenseActivation';
import {
  activateLicenseKey,
  calculateAnnualPrice,
  countActiveStudents,
  formatInr,
  getActiveEvaluatedPlan,
  getPreviewPlan,
  MASTER_COMMERCIAL_KEY,
  normalizePlan,
  resetToTrial,
  setPreviewPlan
} from '../services/licenseService';

interface SubscriptionLicenseViewProps {
  license: LicenseInfo;
  students: Student[];
  onUpdateLicense: (lic: LicenseInfo) => void;
  currentRole?: UserRole;
}

export const SubscriptionLicenseView: React.FC<SubscriptionLicenseViewProps> = ({
  license,
  students,
  onUpdateLicense,
  currentRole = 'Super Admin'
}) => {
  const [inputKey, setInputKey] = useState('');
  const [keyResult, setKeyResult] = useState<{ success: boolean; message: string } | null>(null);
  const [copiedMid, setCopiedMid] = useState(false);
  const [copiedMaster, setCopiedMaster] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);

  // Active evaluated plan (handles Super Admin preview test mode)
  const [activePlan, setActivePlan] = useState<CanonicalPlan>(() => getActiveEvaluatedPlan(license));
  const [currentPreviewMode, setCurrentPreviewMode] = useState<CanonicalPlan | null>(() => getPreviewPlan());

  // Interactive student calculator simulator
  const realActiveCount = countActiveStudents(students);
  const [simulatedStudents, setSimulatedStudents] = useState<number>(realActiveCount || 500);

  // Listen to preview plan changes across components
  useEffect(() => {
    const handlePlanChange = () => {
      setActivePlan(getActiveEvaluatedPlan(license));
      setCurrentPreviewMode(getPreviewPlan());
    };
    window.addEventListener('teqverse-preview-plan-changed', handlePlanChange);
    return () => window.removeEventListener('teqverse-preview-plan-changed', handlePlanChange);
  }, [license]);

  const handleCopyMachineId = () => {
    navigator.clipboard.writeText(license.machineId);
    setCopiedMid(true);
    setTimeout(() => setCopiedMid(false), 2000);
  };

  const handleCopyMasterKey = () => {
    navigator.clipboard.writeText(MASTER_COMMERCIAL_KEY);
    setInputKey(MASTER_COMMERCIAL_KEY);
    setCopiedMaster(true);
    setTimeout(() => setCopiedMaster(false), 2000);
  };

  const handleActivate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputKey.trim()) return;

    const res = activateLicenseKey(inputKey, license.schoolName);
    setKeyResult({ success: res.success, message: res.message });
    if (res.success && res.license) {
      onUpdateLicense(res.license);
      setInputKey('');
      setPreviewPlan(null);
      setActivePlan(normalizePlan(res.license.plan));
    }
  };

  const handleResetTrial = () => {
    if (window.confirm('Reset license to a fresh evaluation period?')) {
      const reset = resetToTrial();
      onUpdateLicense(reset);
      setPreviewPlan(null);
      setActivePlan('ENTERPRISE');
      setKeyResult({ success: true, message: 'Reset to Commercial Perpetual Edition.' });
    }
  };

  const handleSwitchPreviewPlan = (plan: CanonicalPlan | null) => {
    setPreviewPlan(plan);
    setCurrentPreviewMode(plan);
    setActivePlan(plan ? plan : normalizePlan(license.plan));
  };

  const isSuperAdmin = (currentRole || '').toLowerCase().includes('admin');

  // License quota vs Active vs Billable calculation
  const licenseQuota = license.studentLimit || 50000;
  const billableStudents = realActiveCount;
  const remainingCapacity = Math.max(0, licenseQuota - realActiveCount);

  // 4 Pricing cards definitions
  const pricingCards: {
    planKey: CanonicalPlan;
    title: string;
    studentLimitText: string;
    ratePerStudent: number | null;
    rateText: string;
    description: string;
    included: string[];
    locked: { text: string; badge: 'PRO' | 'PREMIUM' | 'ENT' }[];
  }[] = [
    {
      planKey: 'BASIC',
      title: 'BASIC',
      studentLimitText: 'Up to 300 active students',
      ratePerStudent: 199,
      rateText: '₹199 / active student / year',
      description: 'Foundational school ERP essentials for up to 300 active scholars.',
      included: [
        'Student Management',
        'Parent Management',
        'Basic Attendance',
        'Basic Fee Collection',
        'Basic Fee Receipt',
        'Basic Examinations',
        'Basic Results',
        'Basic Certificates',
        'Basic ID Cards',
        'Basic Library',
        'Basic Inventory',
        'Basic Reports'
      ],
      locked: [
        { text: 'Payment History', badge: 'PRO' },
        { text: 'Fee Statement', badge: 'PRO' },
        { text: 'Advanced Fee Reports', badge: 'PRO' },
        { text: 'Advanced Attendance', badge: 'PRO' },
        { text: 'Advanced Exports', badge: 'PRO' },
        { text: 'SMS', badge: 'PRO' },
        { text: 'WhatsApp', badge: 'PRO' },
        { text: 'TEQVERSE AI', badge: 'PREMIUM' },
        { text: 'Advanced Analytics', badge: 'PREMIUM' },
        { text: 'Automation', badge: 'PREMIUM' },
        { text: 'Advanced Backup', badge: 'PREMIUM' },
        { text: 'Multi-Campus', badge: 'ENT' },
        { text: 'API Access', badge: 'ENT' },
        { text: 'Custom Integrations', badge: 'ENT' }
      ]
    },
    {
      planKey: 'PRO',
      title: 'PRO',
      studentLimitText: 'Up to 750 active students',
      ratePerStudent: 249,
      rateText: '₹249 / active student / year',
      description: 'Financial ledgers, communication channels, and advanced exports for up to 750 scholars.',
      included: [
        'Everything in BASIC',
        'Payment History',
        'Fee Statements',
        'Advanced Fee Reports',
        'Advanced Attendance',
        'Advanced Examination Reports',
        'Advanced Student Reports',
        'Bulk Excel Export',
        'Advanced PDF Reports',
        'Advanced ID Card Management',
        'Advanced Certificate Management',
        'SMS',
        'WhatsApp',
        'Advanced Communication'
      ],
      locked: [
        { text: 'TEQVERSE AI', badge: 'PREMIUM' },
        { text: 'Advanced Analytics', badge: 'PREMIUM' },
        { text: 'Automation', badge: 'PREMIUM' },
        { text: 'Advanced Backup', badge: 'PREMIUM' },
        { text: 'Multi-Campus', badge: 'ENT' },
        { text: 'API Access', badge: 'ENT' },
        { text: 'Custom Integrations', badge: 'ENT' }
      ]
    },
    {
      planKey: 'PREMIUM',
      title: 'PREMIUM',
      studentLimitText: 'Up to 1,500 active students',
      ratePerStudent: 299,
      rateText: '₹299 / active student / year',
      description: 'Intelligent school management with TEQVERSE AI, analytics, and OCR for up to 1,500 scholars.',
      included: [
        'Everything in PRO',
        'TEQVERSE AI',
        'AI Assistant',
        'AI Reports',
        'Advanced Analytics',
        'Automation',
        'Advanced Backup',
        'Advanced Integrations',
        'Advanced Document Processing',
        'Advanced Communication'
      ],
      locked: [
        { text: 'Multi-Campus', badge: 'ENT' },
        { text: 'Enterprise API', badge: 'ENT' },
        { text: 'Custom Integrations', badge: 'ENT' },
        { text: 'Custom Workflows', badge: 'ENT' }
      ]
    },
    {
      planKey: 'ENTERPRISE',
      title: 'ENTERPRISE',
      studentLimitText: '1,500+ / 5,000+ active students',
      ratePerStudent: null,
      rateText: 'Custom / ₹349 - ₹999 / year',
      description: 'Bespoke multi-campus group infrastructure with dedicated SLAs for 1,500+ / 5,000+ scholars.',
      included: [
        'Everything in PREMIUM',
        'Multi-Campus',
        'Enterprise RBAC',
        'Custom Workflows',
        'Custom Integrations',
        'API Access',
        'Custom Reports',
        'Enterprise Backup',
        'Custom Branding',
        'Dedicated Deployment',
        'Enterprise Support'
      ],
      locked: []
    }
  ];

  // Helper to determine button label & style based on current plan
  const getPlanButtonConfig = (cardPlan: CanonicalPlan) => {
    if (activePlan === 'BASIC') {
      if (cardPlan === 'BASIC') return { label: 'CURRENT PLAN', action: 'current', variant: 'current' };
      if (cardPlan === 'PRO') return { label: 'UPGRADE TO PRO', action: 'upgrade-pro', variant: 'upgrade' };
      if (cardPlan === 'PREMIUM') return { label: 'UPGRADE TO PREMIUM', action: 'upgrade-prem', variant: 'upgrade' };
      return { label: 'CONTACT TEQVERSE', action: 'contact', variant: 'contact' };
    }
    if (activePlan === 'PRO') {
      if (cardPlan === 'BASIC') return { label: 'VIEW', action: 'view', variant: 'view' };
      if (cardPlan === 'PRO') return { label: 'CURRENT PLAN', action: 'current', variant: 'current' };
      if (cardPlan === 'PREMIUM') return { label: 'UPGRADE TO PREMIUM', action: 'upgrade-prem', variant: 'upgrade' };
      return { label: 'CONTACT TEQVERSE', action: 'contact', variant: 'contact' };
    }
    if (activePlan === 'PREMIUM') {
      if (cardPlan === 'BASIC') return { label: 'VIEW', action: 'view', variant: 'view' };
      if (cardPlan === 'PRO') return { label: 'VIEW', action: 'view', variant: 'view' };
      if (cardPlan === 'PREMIUM') return { label: 'CURRENT PLAN', action: 'current', variant: 'current' };
      return { label: 'CONTACT TEQVERSE', action: 'contact', variant: 'contact' };
    }
    // activePlan === 'ENTERPRISE'
    if (cardPlan === 'BASIC') return { label: 'VIEW', action: 'view', variant: 'view' };
    if (cardPlan === 'PRO') return { label: 'VIEW', action: 'view', variant: 'view' };
    if (cardPlan === 'PREMIUM') return { label: 'VIEW', action: 'view', variant: 'view' };
    return { label: 'CURRENT PLAN', action: 'current', variant: 'current' };
  };

  return (
    <div className="space-y-6">
      {/* Top Commercial Header */}
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-400 text-[10px] font-black uppercase tracking-wider">
              COMMERCIAL SUBSCRIPTION • ACTIVE-STUDENT BASED PRICING
            </div>
            <h1 className="text-2xl font-black text-white font-['Outfit'] tracking-tight">
              Pay Only For Your Active Students.
            </h1>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              Transparent, student-headcount pricing for Indian schools (CBSE, ICSE, State Boards).
              No fixed student brackets or idle scholar costs. Billed annually based on real active student enrollments in your school database.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleResetTrial}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 cursor-pointer transition-colors"
            >
              Verify License State
            </button>
            <button
              onClick={() => setContactModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white text-xs font-bold shadow-lg shadow-sky-500/20 cursor-pointer transition-all"
            >
              Contact TEQVERSE
            </button>
          </div>
        </div>

        {/* Live Metrics Ribbon */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-6 pt-5 border-t border-slate-800">
          <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">ACTIVE STUDENTS</div>
            <div className="text-xl font-black text-white font-mono mt-0.5">
              {realActiveCount}
            </div>
            <div className="text-[10px] text-emerald-400 font-semibold mt-0.5">Live Database</div>
          </div>

          <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">BILLABLE STUDENTS</div>
            <div className="text-xl font-black text-sky-400 font-mono mt-0.5">
              {billableStudents}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Used For Pricing</div>
          </div>

          <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">LICENSE QUOTA</div>
            <div className="text-xl font-black text-slate-200 font-mono mt-0.5">
              {licenseQuota.toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Max Student Cap</div>
          </div>

          <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">REMAINING CAPACITY</div>
            <div className="text-xl font-black text-indigo-400 font-mono mt-0.5">
              {remainingCapacity.toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Admissions Left</div>
          </div>

          <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">CURRENT PLAN</div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xl font-black text-emerald-400 font-['Outfit']">
                {activePlan}
              </span>
              {currentPreviewMode && (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold uppercase">
                  Test Mode
                </span>
              )}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">
              Annual Billing Period
            </div>
          </div>
        </div>
      </div>

      {/* SUPER ADMIN LICENSE / PLAN TEST MODE (Developer / QA Sandbox) */}
      {isSuperAdmin && (
        <div className="bg-slate-900/90 border border-amber-500/30 rounded-2xl p-5 relative overflow-hidden">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
                <Sliders className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">Super Admin License & Plan Test Mode</h3>
                  <span className="px-2 py-0.5 rounded text-[9px] font-extrabold uppercase bg-amber-500 text-slate-950">
                    QA Sandbox
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Preview how the application looks and locks features across BASIC, PRO, PREMIUM, and ENTERPRISE without modifying the real production license.
                </p>
              </div>
            </div>

            {currentPreviewMode && (
              <button
                onClick={() => handleSwitchPreviewPlan(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold border border-amber-500/30 cursor-pointer transition-colors"
              >
                Reset to Live Production License
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
            {(['BASIC', 'PRO', 'PREMIUM', 'ENTERPRISE'] as CanonicalPlan[]).map(p => {
              const isSelected = activePlan === p;
              return (
                <button
                  key={p}
                  onClick={() => handleSwitchPreviewPlan(p)}
                  className={`p-2.5 rounded-xl text-left border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300 ring-1 ring-amber-500 shadow-md'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black">{p}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-amber-400" />}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">
                    {p === 'BASIC' && 'Shows 🔒 PRO & 🔒 PREMIUM locks'}
                    {p === 'PRO' && 'Shows 🔒 PREMIUM & 🔒 ENT locks'}
                    {p === 'PREMIUM' && 'Shows 🔒 ENT locks'}
                    {p === 'ENTERPRISE' && 'All ERP features unlocked'}
                  </div>
                </button>
              );
            })}
          </div>

          {currentPreviewMode && (
            <div className="mt-3 p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[11px] text-amber-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Test Mode Active:</strong> Navigation and pages are now demonstrating the <strong>{currentPreviewMode}</strong> feature lock experience. The production license remains safe and perpetual.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Secure 25-Character License Key Activation */}
      <LicenseActivation
        onActivated={(newLic) => {
          onUpdateLicense(newLic);
          setActivePlan(normalizePlan(newLic.plan));
        }}
      />

      {/* Dynamic Annual Price Calculator for Real Database vs Simulated Headcount */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-400" />
              Live Pricing Calculation Based on Real Database Count
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Formula: Active Students × Plan Rate per Student per Year. Updates dynamically whenever new admissions occur.
            </p>
          </div>

          {/* Interactive Calculator Headcount Slider / Simulator */}
          <div className="flex items-center gap-3 bg-slate-950 px-3.5 py-2 rounded-xl border border-slate-800">
            <span className="text-xs font-semibold text-slate-400">Simulate Students:</span>
            <input
              type="number"
              min="1"
              max="10000"
              value={simulatedStudents}
              onChange={e => setSimulatedStudents(Math.max(1, Number(e.target.value) || 1))}
              className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono font-bold text-white text-center focus:border-sky-500 outline-none"
            />
            <button
              onClick={() => setSimulatedStudents(realActiveCount)}
              className="text-[10px] font-bold text-sky-400 hover:text-sky-300 underline cursor-pointer"
              title="Reset simulator to real active database count"
            >
              Reset to Real ({realActiveCount})
            </button>
          </div>
        </div>

        {/* 4 Cards Price Preview Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
          {(['BASIC', 'PRO', 'PREMIUM', 'ENTERPRISE'] as CanonicalPlan[]).map(p => {
            const realCalc = calculateAnnualPrice(p, realActiveCount);
            const simCalc = calculateAnnualPrice(p, simulatedStudents);
            const isCurrent = activePlan === p;

            return (
              <div
                key={p}
                className={`p-4 rounded-xl border transition-all ${
                  isCurrent
                    ? 'bg-sky-500/10 border-sky-500/50 ring-1 ring-sky-500/40'
                    : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1">
                  <span>{p}</span>
                  {isCurrent && (
                    <span className="text-[9px] px-1.5 py-0.2 rounded font-black bg-sky-500 text-white">
                      CURRENT
                    </span>
                  )}
                </div>

                <div className="text-xl font-black text-white font-['Outfit']">
                  {realCalc.formattedTotal}
                  {p !== 'ENTERPRISE' && <span className="text-xs font-normal text-slate-400"> / year</span>}
                </div>

                <div className="text-[11px] text-sky-400 font-mono mt-1">
                  {p === 'ENTERPRISE'
                    ? 'Custom Quote (₹349 - ₹999 / student / yr)'
                    : `${realActiveCount} active students × ${realCalc.formattedRate}`}
                </div>

                {simulatedStudents !== realActiveCount && (
                  <div className="mt-2 pt-2 border-t border-slate-800/80 text-[10px] text-slate-400">
                    If {simulatedStudents} students:{' '}
                    <strong className="text-emerald-400">{simCalc.formattedTotal}/yr</strong>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* FOUR COMMERCIAL PRICING CARDS */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-white font-['Outfit']">
              Commercial Subscription Tiers
            </h2>
            <p className="text-xs text-slate-400">
              Select the plan matching your school's technological requirements.
            </p>
          </div>
          <div className="text-xs text-slate-400">
            Current Active Cohort: <strong className="text-sky-400">{realActiveCount} Active Students</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {pricingCards.map(card => {
            const isCurrent = activePlan === card.planKey;
            const priceCalc = calculateAnnualPrice(card.planKey, realActiveCount);
            const btnConfig = getPlanButtonConfig(card.planKey);

            return (
              <div
                key={card.planKey}
                className={`rounded-2xl border p-5 flex flex-col justify-between transition-all relative ${
                  isCurrent
                    ? 'bg-gradient-to-b from-sky-950/40 to-slate-900 border-sky-500 shadow-xl shadow-sky-950/50 ring-1 ring-sky-500/50'
                    : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Current Badge Header */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-black text-white font-['Outfit'] tracking-wider">
                      {card.title}
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-sky-500 text-white shadow-sm">
                        CURRENT PLAN
                      </span>
                    )}
                  </div>

                  <div className="text-[10px] font-bold text-sky-400 bg-sky-950/50 border border-sky-800/40 rounded-md px-2 py-0.5 mb-2 inline-block">
                    {card.studentLimitText}
                  </div>

                  <p className="text-[11px] text-slate-400 mb-3 min-h-[32px] leading-tight">
                    {card.description}
                  </p>

                  {/* Price Tag */}
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800/80 mb-4">
                    <div className="text-xs font-bold text-sky-400 font-mono">
                      {card.rateText}
                    </div>
                    <div className="text-lg font-black text-white font-['Outfit'] mt-1">
                      {priceCalc.formattedTotal}
                      {card.planKey !== 'ENTERPRISE' && (
                        <span className="text-xs font-normal text-slate-400"> / year</span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                      {card.planKey === 'ENTERPRISE'
                        ? 'Custom campus deployment quotes'
                        : `For your ${realActiveCount} active students`}
                    </div>
                  </div>

                  {/* Included Features List */}
                  <div className="space-y-2 mb-4">
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Included in {card.title}:
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {card.included.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span className="text-[11px] leading-tight text-slate-200">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Explicit Locked Features List */}
                  {card.locked.length > 0 && (
                    <div className="pt-3 border-t border-slate-800/80 space-y-1.5">
                      <div className="text-[10px] font-bold text-amber-400/90 uppercase tracking-wider flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Locked in {card.title}:
                      </div>
                      <ul className="space-y-1 text-xs text-slate-400">
                        {card.locked.map((lockItem, idx) => (
                          <li key={idx} className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400">{lockItem.text}</span>
                            <span className="text-[9px] font-bold font-mono px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                              🔒 {lockItem.badge}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Plan Action Button */}
                <div className="mt-5 pt-4 border-t border-slate-800">
                  <button
                    onClick={() => {
                      if (btnConfig.action === 'contact') {
                        setContactModalOpen(true);
                      } else if (btnConfig.action.startsWith('upgrade')) {
                        setInputKey(MASTER_COMMERCIAL_KEY);
                        handleActivate({ preventDefault: () => {} } as any);
                      }
                    }}
                    disabled={btnConfig.variant === 'current'}
                    className={`w-full py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      btnConfig.variant === 'current'
                        ? 'bg-slate-800 text-slate-400 border border-slate-700 cursor-default'
                        : btnConfig.variant === 'upgrade'
                        ? 'bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white shadow-md shadow-sky-500/20'
                        : btnConfig.variant === 'contact'
                        ? 'bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-600/20'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    {btnConfig.label}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* HARDWARE MACHINE BINDING & COMMERCIAL KEY ACTIVATION */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-2 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-sky-400" />
          Hardware Machine Binding & License Key Activation
        </h3>
        <p className="text-xs text-slate-400 mb-5">
          TEQVERSE School ERP binds directly to this machine hardware fingerprint for offline security compliance.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
          {/* Machine ID */}
          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400">HARDWARE MACHINE ID</span>
              <button
                onClick={handleCopyMachineId}
                className="flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedMid ? 'Copied!' : 'Copy ID'}</span>
              </button>
            </div>
            <div className="font-mono text-xs font-bold text-white bg-slate-900 p-2.5 rounded-lg border border-slate-800 break-all select-all">
              {license.machineId}
            </div>
          </div>

          {/* Master Commercial Key for Instant Verification */}
          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400">OFFICIAL COMMERCIAL LICENSE KEY</span>
              <button
                onClick={handleCopyMasterKey}
                className="flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedMaster ? 'Inserted!' : 'Paste Master Key'}</span>
              </button>
            </div>
            <div className="font-mono text-xs font-bold text-emerald-400 bg-slate-900 p-2.5 rounded-lg border border-slate-800 break-all select-all">
              {MASTER_COMMERCIAL_KEY}
            </div>
          </div>
        </div>

        {/* License Key Input Form */}
        <form onSubmit={handleActivate} className="flex flex-col sm:flex-row gap-3 mb-4">
          <input
            type="text"
            required
            placeholder="Enter commercial key (e.g. BASIC-KEY, PRO-KEY, PREMIUM-KEY, or Master Key)"
            value={inputKey}
            onChange={e => setInputKey(e.target.value)}
            className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 font-mono font-bold focus:border-sky-500 outline-none"
          />
          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold text-xs shadow-md shadow-sky-500/20 cursor-pointer transition-all"
          >
            Activate License
          </button>
        </form>

        {/* Quick Demo & Paid License Code Copier for Each Plan */}
        <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3 mb-5">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-sky-400" />
            <span>Ready-to-Use Demo & Paid Plan License Codes</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              { plan: 'BASIC', code: 'TEQVERSE-BASIC-2026', desc: 'Basic plan trial/paid key' },
              { plan: 'PRO', code: 'TEQVERSE-PRO-2026', desc: 'Professional plan paid key' },
              { plan: 'PREMIUM', code: 'TEQVERSE-PREM-2026', desc: 'Premium AI plan paid key' },
              { plan: 'ENTERPRISE', code: MASTER_COMMERCIAL_KEY, desc: 'Master Perpetual Key' }
            ].map(item => (
              <button
                key={item.plan}
                type="button"
                onClick={() => {
                  setInputKey(item.code);
                  setCopiedMaster(true);
                  setTimeout(() => setCopiedMaster(false), 2000);
                }}
                className="p-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left cursor-pointer transition-all group"
                title="Click to insert license code"
              >
                <div className="flex items-center justify-between text-[11px] font-black text-sky-400">
                  <span>{item.plan}</span>
                  <span className="text-[9px] text-slate-500 group-hover:text-slate-300">Insert</span>
                </div>
                <div className="font-mono text-[10px] text-slate-300 truncate mt-0.5">{item.code}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Single-Device Hardware Binding & Multi-System Deployment Policy */}
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200/90 space-y-2">
          <div className="font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Single-Device Hardware Binding & Multi-System Licensing Terms</span>
          </div>
          <p className="leading-relaxed text-[11px] text-slate-300">
            Each purchased or demo license works strictly on <strong>one hardware device</strong> (fingerprinted securely to this machine ID). 
            If your institution requires deploying and running TEQVERSE ERP across multiple systems, server nodes, or branch terminals, an additional fee of 
            <strong className="text-emerald-400 ml-1">₹5,000 per year per extra device/system</strong> applies, requiring mandatory developer-side installation, machine ID registration, and secure node syncing.
          </p>
        </div>

        {keyResult && (
          <div
            className={`mt-4 p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
              keyResult.success
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
            }`}
          >
            {keyResult.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {keyResult.message}
          </div>
        )}
      </div>

      {/* CONTACT TEQVERSE DIALOG */}
      {contactModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-6 text-white space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center justify-center">
                <Building className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold font-['Outfit']">Contact TEQVERSE</h3>
                <p className="text-xs text-slate-400">Technology Beyond Boundaries • teqverse.in</p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              For Enterprise multi-campus licensing, dedicated server hosting, government board integrations, or custom volume pricing quotes for over 2,500 students:
            </p>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Official Portal:</span>
                <a href="https://teqverse.in" target="_blank" rel="noreferrer" className="text-sky-400 font-bold hover:underline">
                  teqverse.in
                </a>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Licensing Helpdesk:</span>
                <a href="https://teqverse.in" target="_blank" rel="noreferrer" className="font-mono font-bold text-sky-400 hover:underline">
                  support@teqverse.in
                </a>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Support Email:</span>
                <span className="text-slate-200">contact@teqverse.in</span>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setContactModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
