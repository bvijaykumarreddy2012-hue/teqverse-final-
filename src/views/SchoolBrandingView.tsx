import React, { useState, useEffect } from 'react';
import {
  Palette,
  Upload,
  Image as ImageIcon,
  CheckCircle2,
  Sparkles,
  Building,
  GraduationCap,
  Phone,
  Mail,
  Globe,
  MapPin,
  FileText,
  CreditCard,
  Award,
  RefreshCw,
  Check,
  Eye,
  Sliders,
  Type,
  Download,
  Archive,
  BookOpen,
  Layers,
  FolderArchive
} from 'lucide-react';
import { SchoolProfile, SchoolStoreData } from '../types';
import { TeqverseLogo } from '../components/TeqverseLogo';
import {
  CURATED_GOOGLE_FONTS,
  loadGoogleFont,
  getFontFamilyCss,
  GoogleFontOption
} from '../utils/fontLoader';
import { exportBrandKitZip } from '../utils/brandKitExport';
import { apiClient } from '../services/apiClient';

interface SchoolBrandingViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const SchoolBrandingView: React.FC<SchoolBrandingViewProps> = ({ store, onUpdateStore }) => {
  const [profile, setProfile] = useState<SchoolProfile>({
    ...store.profile,
    primaryColor: store.profile.primaryColor || '#0ea5e9',
    fontFamily: store.profile.fontFamily || 'Outfit'
  });

  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [isExportingKit, setIsExportingKit] = useState<boolean>(false);
  const [selectedFontCategory, setSelectedFontCategory] = useState<'All' | 'Serif' | 'Sans-Serif' | 'Display' | 'Slab'>('All');
  const [activePreviewDoc, setActivePreviewDoc] = useState<'idcard' | 'receipt' | 'report' | 'certificate'>('idcard');

  // Hydrate authoritative institution branding from backend on mount
  useEffect(() => {
    let cancelled = false;
    const loadInstitution = async () => {
      if (!apiClient.getToken()) return;
      try {
        const res = await apiClient.get<{ institution?: any }>('/api/v1/institution');
        if (cancelled || res.status !== 200 || !res.data?.institution) return;
        const inst = res.data.institution;
        setProfile(prev => {
          const merged: SchoolProfile = {
            ...prev,
            id: inst.id || prev.id,
            schoolId: inst.id || prev.schoolId,
            name: inst.name || prev.name,
            code: inst.code || prev.code,
            affiliationNo: inst.affiliationNo ?? inst.affiliation_no ?? prev.affiliationNo,
            board: inst.board ?? prev.board,
            academicYear: inst.academicYear ?? inst.academic_year ?? prev.academicYear,
            email: inst.email ?? prev.email,
            phone: inst.phone ?? prev.phone,
            address: inst.address ?? prev.address,
            city: inst.city ?? prev.city,
            state: inst.state ?? prev.state,
            pincode: inst.pincode ?? prev.pincode,
            website: inst.website ?? prev.website,
            logoUrl: inst.logoUrl ?? inst.logo_url ?? prev.logoUrl ?? '',
            primaryColor: inst.primaryColor ?? inst.primary_color ?? prev.primaryColor ?? '#0ea5e9',
            tagline: inst.tagline ?? prev.tagline,
            principalName: inst.principalName ?? prev.principalName,
            fontFamily: inst.fontFamily ?? prev.fontFamily ?? 'Outfit',
            receiptPrefix: inst.receiptPrefix ?? prev.receiptPrefix,
            admissionNoPrefix: inst.admissionNoPrefix ?? prev.admissionNoPrefix,
            currency: inst.currency ?? prev.currency,
            establishedYear: inst.establishedYear ?? prev.establishedYear
          };
          onUpdateStore(s => ({ ...s, profile: merged }));
          return merged;
        });
      } catch {
        // Keep store profile as fallback if offline
      }
    };
    void loadInstitution();
    return () => {
      cancelled = true;
    };
  }, [onUpdateStore]);

  // Load active font on mount & when changed
  useEffect(() => {
    if (profile.fontFamily) {
      loadGoogleFont(profile.fontFamily);
    }
  }, [profile.fontFamily]);

  const presetColors = [
    { name: 'Ocean Blue', value: '#0ea5e9', desc: 'Modern & Trustworthy' },
    { name: 'Emerald Campus', value: '#059669', desc: 'Academic & Vibrant' },
    { name: 'Royal Indigo', value: '#4f46e5', desc: 'Prestigious & Scholastic' },
    { name: 'Imperial Purple', value: '#7c3aed', desc: 'Distinguished & Bold' },
    { name: 'Crimson Pride', value: '#e11d48', desc: 'Dynamic & Traditional' },
    { name: 'Amber Gold', value: '#d97706', desc: 'Warm & Renowned' },
    { name: 'Midnight Slate', value: '#0f172a', desc: 'Sleek & Executive' },
    { name: 'Forest Teal', value: '#0d9488', desc: 'Natural & Balanced' }
  ];

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = evt => {
      const dataUrl = evt.target?.result as string;
      if (dataUrl) {
        setProfile(prev => ({ ...prev, logoUrl: dataUrl }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorNotice(null);
    setSavedNotice(null);
    setIsSaving(true);
    try {
      let nextProfile: SchoolProfile = { ...profile };
      if (apiClient.getToken()) {
        const res = await apiClient.put<{ success?: boolean; institution?: any; error?: string }>(
          '/api/v1/institution',
          nextProfile
        );
        if (res.status < 200 || res.status >= 300) {
          throw new Error(res.error || 'Failed to save school branding to server.');
        }
        if (res.data?.institution) {
          nextProfile = { ...nextProfile, ...res.data.institution };
        }
      }
      setProfile(nextProfile);
      onUpdateStore(prev => ({
        ...prev,
        profile: nextProfile
      }));
      setSavedNotice('School Branding, Colors & Google Fonts saved to server and applied across all devices!');
      setTimeout(() => setSavedNotice(null), 4000);
    } catch (err: any) {
      setErrorNotice(err?.message || 'Unable to save school branding changes.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportBrandKit = async () => {
    setIsExportingKit(true);
    const success = await exportBrandKitZip(profile);
    setIsExportingKit(false);
    if (success) {
      setSavedNotice('Brand Kit ZIP Archive generated successfully (contains logo, JSON palette & CSS tokens)!');
      setTimeout(() => setSavedNotice(null), 4500);
    }
  };

  const handleResetDefaults = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    setErrorNotice(null);
    const defaultProf: SchoolProfile = {
      ...profile,
      logoUrl: '',
      primaryColor: '#0ea5e9',
      fontFamily: 'Outfit'
    };
    setProfile(defaultProf);
    onUpdateStore(prev => ({ ...prev, profile: defaultProf }));
    if (apiClient.getToken()) {
      try {
        const res = await apiClient.put<{ institution?: any }>('/api/v1/institution', defaultProf);
        if (res.status >= 200 && res.status < 300 && res.data?.institution) {
          const synced = { ...defaultProf, ...res.data.institution };
          setProfile(synced);
          onUpdateStore(prev => ({ ...prev, profile: synced }));
        }
      } catch (err: any) {
        setErrorNotice(err?.message || 'Reset applied locally, but server sync failed.');
      }
    }
    setSavedNotice('Branding reset to default theme.');
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const filteredFonts = CURATED_GOOGLE_FONTS.filter(f => {
    if (selectedFontCategory === 'All') return true;
    return f.category === selectedFontCategory;
  });

  const sampleStudent = store.students[0] || {
    firstName: 'Aarav',
    lastName: 'Sharma',
    admissionNo: 'ADM-2024-001',
    classGrade: 'Grade 10',
    section: 'A',
    rollNo: '1001',
    gender: 'Male',
    parentName: 'Rajesh Sharma',
    parentPhone: '+91 98765 43210',
    bloodGroup: 'O+'
  };

  const activeFontFamilyCss = getFontFamilyCss(profile.fontFamily);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md shadow-sky-500/20 transition-all duration-300"
            style={{ backgroundColor: profile.primaryColor || '#0ea5e9' }}
          >
            <Palette className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 font-['Outfit']">
              School Branding, Typographic Fonts & Brand Kit
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Customize institution crests, Google Fonts, brand color schemes, and export standalone Brand Kit ZIP packages for offline and secondary systems.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {confirmReset ? (
            <div className="flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 rounded-xl">
              <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Reset theme?</span>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleResetDefaults}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportBrandKit}
            disabled={isExportingKit}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs border border-slate-300 dark:border-slate-700 cursor-pointer transition-all flex items-center gap-1.5"
            title="Download full Brand Kit ZIP containing uploaded logo, JSON colors, and CSS tokens"
          >
            <FolderArchive className="w-4 h-4 text-sky-500" />
            <span>{isExportingKit ? 'Packaging Brand Kit...' : 'Export Brand Kit (.zip)'}</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 disabled:opacity-60 text-white font-bold text-xs shadow-lg shadow-sky-600/20 cursor-pointer transition-all flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>{isSaving ? 'Saving...' : 'Save & Apply Branding'}</span>
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-2 shadow-xs animate-in fade-in duration-150">
          <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {errorNotice && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs font-bold flex items-center gap-2 shadow-xs">
          <span>{errorNotice}</span>
        </div>
      )}

      {/* Main Grid: Form Controls (Left 7 cols) & Live Interactive Document Preview (Right 5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Settings Panels (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          <form onSubmit={handleSave} className="space-y-6">
            {/* 1. Logo & Emblem Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-sky-500" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    1. Official School Logo & Crest
                  </h3>
                </div>
                {profile.logoUrl && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    Custom Logo Active
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
                {/* Logo Display Box */}
                <div className="w-24 h-24 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-2 flex items-center justify-center shrink-0 overflow-hidden shadow-inner relative group">
                  {profile.logoUrl ? (
                    <img
                      src={profile.logoUrl}
                      alt="School Emblem"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <div className="text-center p-2">
                      <TeqverseLogo variant="normal" size="xs" showTagline={false} />
                      <span className="text-[9px] text-slate-400 block mt-1">Default Logo</span>
                    </div>
                  )}
                </div>

                {/* Upload & Direct URL Controls */}
                <div className="flex-1 space-y-3 w-full">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all shrink-0">
                      <Upload className="w-4 h-4" />
                      <span>Upload Logo File</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>

                    {profile.logoUrl && (
                      <button
                        type="button"
                        onClick={() => setProfile(p => ({ ...p, logoUrl: '' }))}
                        className="px-3 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Remove Logo
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Or Paste Logo Image URL (PNG / SVG / JPEG):
                    </label>
                    <input
                      type="url"
                      value={profile.logoUrl || ''}
                      onChange={e => setProfile(p => ({ ...p, logoUrl: e.target.value }))}
                      placeholder="https://your-school-domain.com/logo.png"
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <p className="text-[10.5px] text-slate-400">
                    Transparent PNG or SVG formatted at 250×250 px produces the crispest resolution on exported PDF ID cards and certificates.
                  </p>
                </div>
              </div>
            </div>

            {/* 2. Professional Google Fonts Section */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Type className="w-4 h-4 text-sky-500" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    2. Professional Google Fonts (Reports, Certificates & Cards)
                  </h3>
                </div>
                <span className="text-xs font-mono font-bold text-sky-600 dark:text-sky-400">
                  Active Font: {profile.fontFamily || 'Outfit'}
                </span>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select a curated academic font. The font will dynamically load via Google Fonts and apply across student ID card passes, fee receipts, examination report cards, and transfer certificates.
              </p>

              {/* Category Filter Chips */}
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                {(['All', 'Sans-Serif', 'Serif', 'Display', 'Slab'] as const).map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedFontCategory(cat)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      selectedFontCategory === cat
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Google Fonts Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto custom-scrollbar pr-1">
                {filteredFonts.map(font => {
                  const isSelected = (profile.fontFamily || 'Outfit').toLowerCase() === font.googleFontFamily.toLowerCase();
                  return (
                    <div
                      key={font.id}
                      onClick={() => {
                        setProfile(p => ({ ...p, fontFamily: font.googleFontFamily }));
                        loadGoogleFont(font.googleFontFamily);
                      }}
                      className={`p-3.5 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between ${
                        isSelected
                          ? 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/30 ring-2 ring-sky-500/30 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                              {font.name}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                              {font.category}
                            </span>
                          </div>
                          {isSelected && (
                            <span className="w-5 h-5 rounded-full bg-sky-600 text-white flex items-center justify-center shrink-0">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mb-2">
                          {font.description}
                        </p>
                      </div>

                      {/* Font Specimen Preview */}
                      <div
                        className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800/80 text-slate-800 dark:text-slate-100 text-xs font-semibold truncate"
                        style={{ fontFamily: getFontFamilyCss(font.googleFontFamily) }}
                      >
                        {font.previewSample}
                      </div>

                      <div className="mt-2 text-[9.5px] text-slate-400 truncate">
                        Recommended: <strong className="text-slate-600 dark:text-slate-300">{font.recommendedFor}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Primary Brand Color Palette */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 text-sky-500" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    3. Primary Brand Color Scheme
                  </h3>
                </div>
                <span className="text-xs font-mono font-bold text-sky-600 dark:text-sky-400">
                  {profile.primaryColor || '#0ea5e9'}
                </span>
              </div>

              {/* Color Presets Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {presetColors.map(preset => {
                  const isSelected = (profile.primaryColor || '#0ea5e9').toLowerCase() === preset.value.toLowerCase();
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setProfile(p => ({ ...p, primaryColor: preset.value }))}
                      className={`p-3 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between ${
                        isSelected
                          ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/20 ring-2 ring-sky-500/20 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className="w-6 h-6 rounded-lg shadow-sm border border-black/10 shrink-0"
                          style={{ backgroundColor: preset.value }}
                        />
                        {isSelected && <Check className="w-4 h-4 text-sky-600 dark:text-sky-400" />}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">{preset.name}</div>
                        <div className="text-[10px] text-slate-400">{preset.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Custom Color Picker input */}
              <div className="flex items-center gap-3 pt-2">
                <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-xl">
                  <input
                    type="color"
                    value={profile.primaryColor || '#0ea5e9'}
                    onChange={e => setProfile(p => ({ ...p, primaryColor: e.target.value }))}
                    className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                  />
                  <input
                    type="text"
                    value={profile.primaryColor || '#0ea5e9'}
                    onChange={e => setProfile(p => ({ ...p, primaryColor: e.target.value }))}
                    className="w-24 bg-transparent text-xs font-mono font-bold text-slate-800 dark:text-slate-200 focus:outline-none uppercase"
                  />
                </div>
                <span className="text-xs text-slate-500">Pick any custom institution hex color code</span>
              </div>
            </div>

            {/* 4. Institution Core Identity & Affiliation */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <Building className="w-4 h-4 text-sky-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  4. Institution Details & Affiliation
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Official School / Institution Name
                  </label>
                  <input
                    type="text"
                    required
                    value={profile.name}
                    onChange={e => setProfile(p => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Greenwood International Academy"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Affiliation / Registration No.
                  </label>
                  <input
                    type="text"
                    value={profile.affiliationNo}
                    onChange={e => setProfile(p => ({ ...p, affiliationNo: e.target.value }))}
                    placeholder="e.g. CBSE/AFF/1930482"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Educational Board
                  </label>
                  <select
                    value={profile.board}
                    onChange={e => setProfile(p => ({ ...p, board: e.target.value as any }))}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="CBSE">CBSE (Central Board)</option>
                    <option value="ICSE">ICSE / CISCE</option>
                    <option value="State Board">State Board</option>
                    <option value="IB">International Baccalaureate (IB)</option>
                    <option value="Cambridge">Cambridge (IGCSE)</option>
                    <option value="Other">Autonomous / Other</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Established Year
                  </label>
                  <input
                    type="text"
                    value={profile.establishedYear}
                    onChange={e => setProfile(p => ({ ...p, establishedYear: e.target.value }))}
                    placeholder="2008"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Current Academic Session
                  </label>
                  <input
                    type="text"
                    value={profile.academicYear}
                    onChange={e => setProfile(p => ({ ...p, academicYear: e.target.value }))}
                    placeholder="2026-2027"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Principal / Authority Name
                  </label>
                  <input
                    type="text"
                    value={profile.principalName}
                    onChange={e => setProfile(p => ({ ...p, principalName: e.target.value }))}
                    placeholder="Dr. K. S. Ramanathan, M.Sc., M.Ed., Ph.D."
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Official Helpline Phone
                  </label>
                  <input
                    type="tel"
                    value={profile.phone}
                    onChange={e => setProfile(p => ({ ...p, phone: e.target.value }))}
                    placeholder="+91 80 2846 1100"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>
            </div>

            {/* 5. Document Prefixes & Identifiers */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <Sliders className="w-4 h-4 text-sky-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  5. Document Prefixes & Accounting Identifiers
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Fee Receipt Prefix
                  </label>
                  <input
                    type="text"
                    value={profile.receiptPrefix}
                    onChange={e => setProfile(p => ({ ...p, receiptPrefix: e.target.value }))}
                    placeholder="REC-"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Admission No. Prefix
                  </label>
                  <input
                    type="text"
                    value={profile.admissionNoPrefix}
                    onChange={e => setProfile(p => ({ ...p, admissionNoPrefix: e.target.value }))}
                    placeholder="ADM-"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Currency Symbol
                  </label>
                  <input
                    type="text"
                    value={profile.currency}
                    onChange={e => setProfile(p => ({ ...p, currency: e.target.value }))}
                    placeholder="₹"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <div className="pt-4 flex items-center justify-between flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleExportBrandKit}
                  disabled={isExportingKit}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs border border-slate-300 dark:border-slate-700 cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-sky-500" />
                  <span>Export Brand Kit ZIP</span>
                </button>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-6 py-3 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 disabled:opacity-60 text-white font-black text-xs shadow-lg shadow-sky-600/20 cursor-pointer transition-all flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{isSaving ? 'Saving...' : 'Save All Branding Changes'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Right Live Interactive Document Preview (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs sticky top-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <Eye className="w-4 h-4 text-sky-500" />
                Live Document Previews
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300">
                Font: {profile.fontFamily || 'Outfit'}
              </span>
            </div>

            {/* Preview Document Tabs */}
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setActivePreviewDoc('idcard')}
                className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                  activePreviewDoc === 'idcard' ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                ID Card
              </button>
              <button
                type="button"
                onClick={() => setActivePreviewDoc('receipt')}
                className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                  activePreviewDoc === 'receipt' ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Receipt
              </button>
              <button
                type="button"
                onClick={() => setActivePreviewDoc('report')}
                className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                  activePreviewDoc === 'report' ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Report
              </button>
              <button
                type="button"
                onClick={() => setActivePreviewDoc('certificate')}
                className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                  activePreviewDoc === 'certificate' ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Certificate
              </button>
            </div>

            {/* DOCUMENT 1: STUDENT ID CARD PREVIEW */}
            {activePreviewDoc === 'idcard' && (
              <div
                className="p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col items-center transition-all"
                style={{ fontFamily: activeFontFamilyCss }}
              >
                <div
                  className="w-full max-w-[320px] rounded-2xl shadow-lg overflow-hidden border border-slate-300 dark:border-slate-700 text-slate-900 bg-white"
                  style={{ borderTop: `6px solid ${profile.primaryColor || '#0ea5e9'}` }}
                >
                  {/* Card Header */}
                  <div
                    className="p-3 text-white flex items-center justify-between"
                    style={{ backgroundColor: profile.primaryColor || '#0ea5e9' }}
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-white/20 p-1 flex items-center justify-center overflow-hidden shrink-0">
                        {profile.logoUrl ? (
                          <img src={profile.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                        ) : (
                          <TeqverseLogo variant="white" size="xs" showTagline={false} />
                        )}
                      </div>
                      <div className="truncate">
                        <div className="text-xs font-black truncate">{profile.name}</div>
                        <div className="text-[8px] text-white/80">Affiliation: {profile.affiliationNo}</div>
                      </div>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-14 h-16 rounded-xl bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-400 overflow-hidden shrink-0">
                        PHOTO
                      </div>
                      <div className="space-y-0.5 text-xs truncate">
                        <div className="font-extrabold text-sm">{sampleStudent.firstName} {sampleStudent.lastName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">Adm: {sampleStudent.admissionNo}</div>
                        <div className="text-[11px] font-bold text-sky-600">Class: {sampleStudent.classGrade} - {sampleStudent.section}</div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-1 text-[10px] text-slate-600">
                      <div>Blood Group: <strong className="text-rose-600">{sampleStudent.bloodGroup}</strong></div>
                      <div>Roll No: <strong>{sampleStudent.rollNo}</strong></div>
                      <div className="col-span-2 truncate">Emergency: {sampleStudent.parentPhone}</div>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="bg-slate-100 p-2 text-center text-[9px] text-slate-500 font-medium">
                    Valid for Academic Year {profile.academicYear}
                  </div>
                </div>
              </div>
            )}

            {/* DOCUMENT 2: FEE RECEIPT PREVIEW */}
            {activePreviewDoc === 'receipt' && (
              <div
                className="p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 transition-all"
                style={{ fontFamily: activeFontFamilyCss }}
              >
                <div className="bg-white p-4 rounded-xl shadow-md border border-slate-200 text-slate-900 space-y-3 text-xs">
                  {/* Receipt Header */}
                  <div className="flex items-center justify-between pb-3 border-b-2" style={{ borderColor: profile.primaryColor || '#0ea5e9' }}>
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg p-0.5 flex items-center justify-center overflow-hidden">
                        {profile.logoUrl ? (
                          <img src={profile.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                        ) : (
                          <TeqverseLogo variant="normal" size="xs" showTagline={false} />
                        )}
                      </div>
                      <div>
                        <div className="font-extrabold text-xs">{profile.name}</div>
                        <div className="text-[9px] text-slate-400">{profile.address}, {profile.city}</div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded text-white" style={{ backgroundColor: profile.primaryColor || '#0ea5e9' }}>
                      {profile.receiptPrefix}8492
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1 text-[10px]">
                    <div>Scholar: <strong>{sampleStudent.firstName} {sampleStudent.lastName}</strong></div>
                    <div>Grade: <strong>{sampleStudent.classGrade}</strong></div>
                    <div>Payment: <strong>Term Tuition & Lab Fee</strong></div>
                    <div>Status: <strong className="text-emerald-600">PAID</strong></div>
                  </div>

                  <div className="p-2 rounded bg-slate-50 flex items-center justify-between font-black text-xs">
                    <span>Total Amount Paid:</span>
                    <span style={{ color: profile.primaryColor || '#0ea5e9' }}>{profile.currency} 24,500.00</span>
                  </div>
                </div>
              </div>
            )}

            {/* DOCUMENT 3: PROGRESS CARD PREVIEW */}
            {activePreviewDoc === 'report' && (
              <div
                className="p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 transition-all"
                style={{ fontFamily: activeFontFamilyCss }}
              >
                <div className="bg-white p-4 rounded-xl shadow-md border border-slate-200 text-slate-900 space-y-3 text-xs">
                  <div className="text-center pb-2 border-b">
                    <div className="font-black text-sm" style={{ color: profile.primaryColor || '#0ea5e9' }}>{profile.name}</div>
                    <div className="text-[10px] text-slate-500">Official Report Card • Session {profile.academicYear}</div>
                  </div>

                  <div className="space-y-1 text-[10px]">
                    <div className="flex justify-between py-0.5 border-b border-slate-100">
                      <span>Mathematics</span>
                      <strong>96 / 100 (A1)</strong>
                    </div>
                    <div className="flex justify-between py-0.5 border-b border-slate-100">
                      <span>Science & Robotics</span>
                      <strong>92 / 100 (A1)</strong>
                    </div>
                    <div className="flex justify-between py-0.5 border-b border-slate-100">
                      <span>English Literature</span>
                      <strong>88 / 100 (A2)</strong>
                    </div>
                  </div>

                  <div className="p-2 rounded text-center text-[10px] font-bold text-white" style={{ backgroundColor: profile.primaryColor || '#0ea5e9' }}>
                    Aggregate Grade: A1 (92.0% Exemplary)
                  </div>
                </div>
              </div>
            )}

            {/* DOCUMENT 4: CERTIFICATE PREVIEW */}
            {activePreviewDoc === 'certificate' && (
              <div
                className="p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 transition-all"
                style={{ fontFamily: activeFontFamilyCss }}
              >
                <div
                  className="bg-amber-50/40 p-4 rounded-xl shadow-md border-4 border-double text-center text-slate-900 space-y-2"
                  style={{ borderColor: profile.primaryColor || '#0ea5e9' }}
                >
                  <div className="font-black text-xs uppercase tracking-widest text-amber-900">
                    Certificate of Excellence
                  </div>
                  <div className="font-extrabold text-sm" style={{ color: profile.primaryColor || '#0ea5e9' }}>
                    {profile.name}
                  </div>
                  <p className="text-[9px] text-slate-600 italic">
                    Awarded to <strong>{sampleStudent.firstName} {sampleStudent.lastName}</strong> for outstanding scholastic achievements in Academic Session {profile.academicYear}.
                  </p>
                  <div className="pt-2 border-t border-slate-200 text-[8px] text-slate-500">
                    Principal: {profile.principalName}
                  </div>
                </div>
              </div>
            )}

            {/* Brand Kit Card */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-500/10 via-indigo-500/10 to-purple-500/10 border border-sky-500/20 text-[11px] text-slate-700 dark:text-slate-200 space-y-2.5">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FolderArchive className="w-4 h-4 text-sky-500" />
                <span>Exportable Standalone Brand Kit</span>
              </div>
              <p className="text-[10.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                Package your high-resolution emblem, primary hex color definitions, active Google Font (<span className="font-bold text-sky-600 dark:text-sky-400">{profile.fontFamily || 'Outfit'}</span>), and CSS theme variables into a ready-to-use <code className="font-mono text-amber-600">.zip</code> archive.
              </p>
              <button
                type="button"
                onClick={handleExportBrandKit}
                disabled={isExportingKit}
                className="w-full py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExportingKit ? 'Generating Zip Package...' : 'Download Brand Kit (.zip)'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
