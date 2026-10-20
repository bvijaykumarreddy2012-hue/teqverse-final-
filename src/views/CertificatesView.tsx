import React from 'react';
import { SchoolStoreData, LicenseInfo, UserRole } from '../types';
import { Award, Printer } from 'lucide-react';

interface CertificatesViewProps {
  store: SchoolStoreData;
  license?: LicenseInfo;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  currentRole?: UserRole;
}

export const CertificatesView: React.FC<CertificatesViewProps> = ({ store }) => {
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-6 h-6 text-amber-500" />
            <span>Digital Certificates & Testimonials</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Generate official school transfer certificates, conduct certificates, and merit awards for {store.profile.name}.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {['Transfer Certificate (TC)', 'Conduct & Character Certificate', 'Merit & Achievement Award'].map((cert, idx) => (
          <div key={idx} className="p-5 rounded-2xl border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center font-bold">
              {idx + 1}
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{cert}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Official templated certificate with digital seal, sequential numbering, and instant PDF print export.
            </p>
            <button
              onClick={() => alert(`Generating ${cert} template...`)}
              className="w-full py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Generate Certificate</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
