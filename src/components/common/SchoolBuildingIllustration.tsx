import React from 'react';

export const SchoolBuildingIllustration: React.FC<{ className?: string }> = ({ className = '' }) => {
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-gradient-to-b from-sky-400 via-sky-300 to-sky-100 p-2 border border-sky-300 shadow-sm ${className}`}>
      {/* Sun / Clouds */}
      <div className="absolute top-2 right-4 w-7 h-7 rounded-full bg-amber-300/90 blur-[1px] shadow-sm" />
      <div className="absolute top-3 left-4 w-10 h-3 rounded-full bg-white/70" />
      <div className="absolute top-4 left-7 w-6 h-3 rounded-full bg-white/80" />

      {/* SVG School Building Graphic matching the phone mockup */}
      <svg
        viewBox="0 0 320 130"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-auto max-h-24 object-contain mx-auto drop-shadow-sm select-none"
      >
        {/* Grass / Ground */}
        <path d="M0 120 Q80 116 160 120 T320 120 L320 130 L0 130 Z" fill="#10B981" />
        <path d="M0 123 Q80 120 160 123 T320 123 L320 130 L0 130 Z" fill="#059669" />

        {/* Trees Left */}
        <circle cx="28" cy="100" r="14" fill="#047857" />
        <circle cx="22" cy="104" r="12" fill="#10B981" />
        <rect x="25" y="108" width="5" height="15" fill="#78350F" rx="1" />

        {/* Trees Right */}
        <circle cx="292" cy="100" r="14" fill="#047857" />
        <circle cx="298" cy="104" r="12" fill="#10B981" />
        <rect x="290" y="108" width="5" height="15" fill="#78350F" rx="1" />

        {/* Left Wing Building */}
        <rect x="52" y="70" width="70" height="52" fill="#FEF08A" stroke="#F59E0B" strokeWidth="1.5" rx="2" />
        {/* Left Roof */}
        <path d="M48 70 L87 48 L126 70 Z" fill="#EF4444" stroke="#B91C1C" strokeWidth="1.5" />
        {/* Left Windows */}
        <rect x="62" y="78" width="12" height="12" fill="#38BDF8" rx="1.5" />
        <rect x="82" y="78" width="12" height="12" fill="#38BDF8" rx="1.5" />
        <rect x="102" y="78" width="12" height="12" fill="#38BDF8" rx="1.5" />
        <rect x="62" y="98" width="12" height="12" fill="#38BDF8" rx="1.5" />
        <rect x="102" y="98" width="12" height="12" fill="#38BDF8" rx="1.5" />

        {/* Right Wing Building */}
        <rect x="198" y="70" width="70" height="52" fill="#FEF08A" stroke="#F59E0B" strokeWidth="1.5" rx="2" />
        {/* Right Roof */}
        <path d="M194 70 L233 48 L272 70 Z" fill="#EF4444" stroke="#B91C1C" strokeWidth="1.5" />
        {/* Right Windows */}
        <rect x="206" y="78" width="12" height="12" fill="#38BDF8" rx="1.5" />
        <rect x="226" y="78" width="12" height="12" fill="#38BDF8" rx="1.5" />
        <rect x="246" y="78" width="12" height="12" fill="#38BDF8" rx="1.5" />
        <rect x="206" y="98" width="12" height="12" fill="#38BDF8" rx="1.5" />
        <rect x="246" y="98" width="12" height="12" fill="#38BDF8" rx="1.5" />

        {/* Main Central Tower */}
        <rect x="120" y="46" width="80" height="76" fill="#FDE047" stroke="#D97706" strokeWidth="1.5" rx="2" />
        {/* Central Triangle Roof / Pediment */}
        <path d="M114 46 L160 16 L206 46 Z" fill="#DC2626" stroke="#991B1B" strokeWidth="1.5" />
        {/* Flag Pole */}
        <line x1="160" y1="16" x2="160" y2="2" stroke="#475569" strokeWidth="1.5" />
        <polygon points="160,2 174,6 160,11" fill="#F97316" />

        {/* Clock Tower Circle */}
        <circle cx="160" cy="36" r="8" fill="#FFFFFF" stroke="#D97706" strokeWidth="1.2" />
        <line x1="160" y1="36" x2="160" y2="31" stroke="#1E293B" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="160" y1="36" x2="164" y2="36" stroke="#1E293B" strokeWidth="1.2" strokeLinecap="round" />

        {/* Central Entrance Double Door */}
        <path d="M148 122 L148 94 Q160 88 172 94 L172 122 Z" fill="#B45309" stroke="#78350F" strokeWidth="1.2" />
        <line x1="160" y1="91" x2="160" y2="122" stroke="#78350F" strokeWidth="1" />
        <circle cx="157" cy="108" r="1" fill="#FEF08A" />
        <circle cx="163" cy="108" r="1" fill="#FEF08A" />

        {/* Central Upper Windows */}
        <rect x="134" y="56" width="14" height="18" fill="#38BDF8" rx="1.5" />
        <rect x="172" y="56" width="14" height="18" fill="#38BDF8" rx="1.5" />

        {/* Entrance Steps */}
        <rect x="142" y="122" width="36" height="3" fill="#94A3B8" rx="0.5" />
        <rect x="138" y="125" width="44" height="3" fill="#64748B" rx="0.5" />
      </svg>
    </div>
  );
};
