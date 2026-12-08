import React, { useEffect, useState } from 'react';
import {
  X,
  School,
  Sparkles,
  CheckCircle2,
  Trash2,
  Database,
  ArrowRight,
  ShieldCheck,
  Building,
  UserCheck
} from 'lucide-react';
import { SchoolProfile } from '../types';

interface FirstRunModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentProfile: SchoolProfile;
  onSaveProfile: (profile: SchoolProfile) => void | Promise<void>;
  onResetToClean: (schoolName: string) => void;
  onLoadSampleData: () => void;
}

export const FirstRunModal: React.FC<FirstRunModalProps> = ({
  isOpen,
  onClose,
  currentProfile,
  onSaveProfile,
  onResetToClean,
  onLoadSampleData
}) => {
  const [profile, setProfile] = useState<SchoolProfile>({ ...currentProfile });
  const [cleanSchoolName, setCleanSchoolName] = useState('Bright Future Public School');
  const [activeTab, setActiveTab] = useState<'profile' | 'clean' | 'sample'>('profile');

  // Refresh the form when the authenticated institution profile arrives after login.
  useEffect(() => {
    if (isOpen) {
      setProfile({ ...currentProfile });
      setActiveTab('profile');
    }
  }, [isOpen, currentProfile]);

  const [saveError, setSaveError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    try {
      await onSaveProfile(profile);
      onClose();
    } catch (error: any) {
      console.error('[School Setup] Profile save failed:', error);
      setSaveError(error?.message || 'Unable to save school profile. Please check the form and try again.');
    }
  };

  const handleCleanStart = () => {
    if (!import.meta.env.DEV) return;
    if (
      window.confirm(
        `Are you sure you want to start a CLEAN production database for "${cleanSchoolName}"? All existing demo student, staff, and fee records will be cleared for your real school deployment.`
      )
    ) {
      onResetToClean(cleanSchoolName);
      onClose();
    }
  };

  const handleSampleLoad = () => {
    if (!import.meta.env.DEV) return;
    if (
      window.confirm(
        'Load realistic evaluation sample data with students, staff, exams, timetable, and attendance records?'
      )
    ) {
      onLoadSampleData();
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl custom-scrollbar animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <School className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                School Configuration & Data Management
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                TEQVERSE School Management ERP • Standalone Edition
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switchers */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/20 px-5 pt-3 gap-4 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('profile')}
            className={`pb-2.5 transition-colors cursor-pointer border-b-2 ${
              activeTab === 'profile'
                ? 'border-sky-500 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            School Profile
          </button>
          {import.meta.env.DEV && (
          <button
            onClick={() => setActiveTab('clean')}
            className={`pb-2.5 transition-colors cursor-pointer border-b-2 ${
              activeTab === 'clean'
                ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Start Clean Database (Production)
          </button>
          )}
          {import.meta.env.DEV && (
          <button
            onClick={() => setActiveTab('sample')}
            className={`pb-2.5 transition-colors cursor-pointer border-b-2 ${
              activeTab === 'sample'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Load Sample Evaluation Data
          </button>
          )}
        </div>

        {/* Body content */}
        <div className="p-5 text-xs text-slate-700 dark:text-slate-300">
          {activeTab === 'profile' && (
            <form onSubmit={handleSubmitProfile} className="space-y-4">
              {saveError && (
                <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                  {saveError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">
                    School / Institution Official Name
                  </label>
                  <input
                    type="text"
                    required
                    value={profile.name}
                    onChange={e => setProfile({ ...profile, name: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-slate-100 font-medium focus:border-sky-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">Affiliation / Registration Code</label>
                  <input
                    type="text"
                    value={profile.affiliationNo}
                    onChange={e => setProfile({ ...profile, affiliationNo: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-slate-100 font-medium focus:border-sky-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">Education Board</label>
                  <select
                    value={profile.board}
                    onChange={e => setProfile({ ...profile, board: e.target.value as any })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-slate-100 font-medium focus:border-sky-500 outline-none cursor-pointer"
                  >
                    <option value="CBSE">CBSE (Central Board of Secondary Education)</option>
                    <option value="ICSE">ICSE / CISCE</option>
                    <option value="State Board">State Board</option>
                    <option value="IB">International Baccalaureate (IB)</option>
                    <option value="Cambridge">Cambridge / IGCSE</option>
                    <option value="Other">Other National / Autonomous</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">Academic Year</label>
                  <input
                    type="text"
                    value={profile.academicYear}
                    onChange={e => setProfile({ ...profile, academicYear: e.target.value })}
                    placeholder="2026-2027"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-slate-100 font-medium focus:border-sky-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">Principal / Headmaster Name</label>
                  <input
                    type="text"
                    value={profile.principalName}
                    onChange={e => setProfile({ ...profile, principalName: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-slate-100 font-medium focus:border-sky-500 outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">Campus Physical Address</label>
                  <input
                    type="text"
                    value={profile.address}
                    onChange={e => setProfile({ ...profile, address: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-slate-100 font-medium focus:border-sky-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">City & State</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={profile.city}
                      onChange={e => setProfile({ ...profile, city: e.target.value })}
                      placeholder="City"
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-2 text-slate-900 dark:text-slate-100 font-medium focus:border-sky-500 outline-none"
                    />
                    <input
                      type="text"
                      value={profile.state}
                      onChange={e => setProfile({ ...profile, state: e.target.value })}
                      placeholder="State"
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-2 text-slate-900 dark:text-slate-100 font-medium focus:border-sky-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">Contact Phone</label>
                  <input
                    type="text"
                    value={profile.phone}
                    onChange={e => setProfile({ ...profile, phone: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-slate-100 font-medium focus:border-sky-500 outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer border border-slate-200 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-500/20"
                >
                  Save Profile Settings
                </button>
              </div>
            </form>
          )}

          {activeTab === 'clean' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300">
                <h3 className="font-bold text-sm mb-1 flex items-center gap-1.5">
                  <Building className="w-4 h-4 text-amber-600 dark:text-amber-400" /> Production Deployment: Clean Database
                </h3>
                <p className="text-xs text-amber-700 dark:text-amber-200/80 leading-relaxed">
                  Per strict school requirements, customer production installations should start with zero fake or demo records.
                  This resets the school database to an initial clean slate: empty students, fresh fee ledgers, and clean attendance records.
                </p>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">
                  Enter Your School / Institution Name:
                </label>
                <input
                  type="text"
                  value={cleanSchoolName}
                  onChange={e => setCleanSchoolName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-slate-100 font-medium focus:border-amber-500 outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleCleanStart}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs shadow-lg transition-all cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Initialize Clean Production School Database
              </button>
            </div>
          )}

          {activeTab === 'sample' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                <h3 className="font-bold text-sm mb-1 flex items-center gap-1.5">
                  <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Evaluation Mode: Sample Dataset
                </h3>
                <p className="text-xs text-emerald-700 dark:text-emerald-200/80 leading-relaxed">
                  Populate realistic test scholars across Grades 8-10, sample fee receipts, examination schedules, ID card records, PTM meetings, and transport bus fleet for evaluation.
                </p>
              </div>

              <button
                type="button"
                onClick={handleSampleLoad}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Load Complete Evaluation Sample Dataset
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
