import React from 'react';

type CartoonModuleIconProps = {
  name: string;
  className?: string;
  size?: number;
};

const PALETTES: Record<string, { bg: string; main: string; light: string; dark: string; accent: string }> = {
  blue: { bg: '#dbeafe', main: '#3b82f6', light: '#bfdbfe', dark: '#1d4ed8', accent: '#fbbf24' },
  pink: { bg: '#fce7f3', main: '#ec4899', light: '#fbcfe8', dark: '#be185d', accent: '#f9a8d4' },
  purple: { bg: '#ede9fe', main: '#8b5cf6', light: '#ddd6fe', dark: '#6d28d9', accent: '#fbbf24' },
  amber: { bg: '#fef3c7', main: '#f59e0b', light: '#fde68a', dark: '#b45309', accent: '#60a5fa' },
  green: { bg: '#d1fae5', main: '#10b981', light: '#a7f3d0', dark: '#047857', accent: '#fbbf24' },
  teal: { bg: '#ccfbf1', main: '#14b8a6', light: '#99f6e4', dark: '#0f766e', accent: '#f59e0b' },
  orange: { bg: '#ffedd5', main: '#f97316', light: '#fed7aa', dark: '#c2410c', accent: '#3b82f6' },
  indigo: { bg: '#e0e7ff', main: '#6366f1', light: '#c7d2fe', dark: '#4338ca', accent: '#fbbf24' },
  cyan: { bg: '#cffafe', main: '#06b6d4', light: '#a5f3fc', dark: '#0e7490', accent: '#f59e0b' },
  red: { bg: '#fee2e2', main: '#ef4444', light: '#fecaca', dark: '#b91c1c', accent: '#fbbf24' }
};

const getKind = (name: string): string => {
  if (['dashboard', 'basic-reports', 'advanced-reports', 'analytics', 'ai-reports'].includes(name)) return 'chart';
  if (['students', 'parent-portal', 'staff', 'admissions'].includes(name)) return name === 'staff' ? 'teacher' : name === 'parent-portal' ? 'family' : 'student';
  if (['classes', 'library', 'learning-hub'].includes(name)) return name === 'learning-hub' ? 'screen' : 'books';
  if (['transport'].includes(name)) return 'bus';
  if (['hostel', 'multi-campus'].includes(name)) return 'building';
  if (['fees', 'fee-statement', 'fee-history', 'fee-reports', 'accounts', 'payroll', 'subscription-license'].includes(name)) return 'wallet';
  if (['document-vault', 'basic-reports', 'hall-tickets', 'id-cards', 'certificates', 'invitations'].includes(name)) return name === 'invitations' ? 'gift' : 'document';
  if (['utilities', 'lan-offline'].includes(name)) return 'tools';
  if (['today', 'events', 'timetable'].includes(name)) return name === 'timetable' ? 'clock' : 'calendar';
  if (['attendance'].includes(name)) return 'attendance';
  if (['exams'].includes(name)) return 'exam';
  if (['inventory'].includes(name)) return 'box';
  if (['meetings'].includes(name)) return 'video';
  if (['requests', 'sms', 'whatsapp'].includes(name)) return 'message';
  if (['automation'].includes(name)) return 'bell';
  if (['teqverse-ai', 'ai-intelligence', 'ai-document-intelligence'].includes(name)) return 'ai';
  if (['integrations-support', 'api-access'].includes(name)) return 'network';
  if (['audit-history', 'user-roles'].includes(name)) return name === 'user-roles' ? 'shield' : 'audit';
  if (['backup-data', 'advanced-backup'].includes(name)) return 'cloud';
  if (['school-branding'].includes(name)) return 'palette';
  return 'document';
};

export const CartoonModuleIcon: React.FC<CartoonModuleIconProps> = ({ name, className = '', size = 26 }) => {
  const kind = getKind(name);
  const paletteKey = kind === 'student' || kind === 'books' ? 'blue'
    : kind === 'teacher' || kind === 'family' ? 'pink'
    : kind === 'bus' || kind === 'wallet' || kind === 'gift' ? 'amber'
    : kind === 'building' || kind === 'box' || kind === 'cloud' ? 'green'
    : kind === 'message' || kind === 'attendance' || kind === 'calendar' ? 'teal'
    : kind === 'exam' || kind === 'document' || kind === 'audit' ? 'indigo'
    : kind === 'ai' || kind === 'network' || kind === 'screen' ? 'purple'
    : kind === 'tools' || kind === 'clock' || kind === 'video' ? 'cyan'
    : kind === 'shield' || kind === 'bell' ? 'red' : 'blue';
  const p = PALETTES[paletteKey];

  const art = (() => {
    switch (kind) {
      case 'student':
        return <><path d="M10 29c1-6 5-9 10-9s9 3 10 9v3H10z" fill={p.main}/><circle cx="20" cy="15" r="7" fill="#f6c7a7"/><path d="M13 15c0-6 3-9 8-9 4 0 7 3 7 8-2-1-4-3-5-5-2 3-5 5-10 6z" fill="#334155"/><path d="M15 17h1m8 0h1" stroke="#334155" strokeWidth="1.4" strokeLinecap="round"/><path d="M17 21q3 2 6 0" stroke="#be6b58" strokeWidth="1.2" fill="none" strokeLinecap="round"/><path d="M8 30l4-3m20 3-4-3" stroke={p.dark} strokeWidth="2" strokeLinecap="round"/></>;
      case 'teacher':
        return <><path d="M9 31c1-6 5-9 11-9s10 3 11 9v2H9z" fill={p.main}/><circle cx="20" cy="14" r="7" fill="#f4c6a6"/><path d="M12 14c0-7 4-10 9-10 5 0 8 4 8 9l-4-3-3-4c-2 4-5 6-10 7z" fill="#475569"/><path d="M17 16h1m7 0h1" stroke="#334155" strokeWidth="1.3" strokeLinecap="round"/><path d="M17 21l3 3 3-3" fill="none" stroke="#fff" strokeWidth="1.5"/><path d="M20 24l-2 7 2 2 2-2z" fill={p.accent}/></>;
      case 'family':
        return <><circle cx="14" cy="14" r="5" fill="#f3c4a2"/><circle cx="27" cy="15" r="4.5" fill="#dca47f"/><path d="M5 31c1-6 4-9 9-9s8 3 9 9v2H5z" fill={p.main}/><path d="M21 31c.5-5 3-8 7-8s7 3 8 8v2H21z" fill={p.dark}/><path d="M9 13c0-4 2-7 6-7 3 0 5 2 5 6-3-1-5-2-7-4-1 2-2 4-4 5z" fill="#475569"/><path d="M25 13c0-3 2-5 5-5 2 0 4 2 4 5-3-1-5-2-6-4z" fill="#7c4a36"/></>;
      case 'books':
        return <><rect x="8" y="10" width="9" height="21" rx="2" fill={p.main}/><rect x="18" y="7" width="9" height="24" rx="2" fill={p.dark}/><rect x="28" y="12" width="5" height="19" rx="1.5" fill={p.accent}/><path d="M10 14h5M20 12h5M20 16h5M10 27h5" stroke="#fff" strokeWidth="1.3" strokeLinecap="round"/><path d="M7 32h27" stroke="#64748b" strokeWidth="2" strokeLinecap="round"/></>;
      case 'bus':
        return <><rect x="5" y="10" width="30" height="19" rx="5" fill={p.main}/><path d="M9 13h22v9H9z" fill="#dff6ff"/><path d="M11 15h7v5h-7zm10 0h8v5h-8z" fill="#7dd3fc"/><path d="M7 24h26v3H7z" fill={p.dark}/><circle cx="12" cy="30" r="3" fill="#334155"/><circle cx="28" cy="30" r="3" fill="#334155"/><path d="M9 25h4m14 0h4" stroke="#fff" strokeWidth="1.5"/></>;
      case 'building':
        return <><path d="M7 33V13l13-8 13 8v20z" fill={p.main}/><path d="M12 16h5v5h-5zm11 0h5v5h-5zM12 24h5v5h-5zm11 0h5v5h-5z" fill="#e0f2fe"/><path d="M17 33v-7h6v7" fill={p.dark}/><path d="M4 13l16-10 16 10" fill="none" stroke={p.dark} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></>;
      case 'wallet':
        return <><rect x="7" y="11" width="26" height="21" rx="4" fill={p.main}/><path d="M9 11V8q0-2 3-2h17" fill="none" stroke={p.dark} strokeWidth="2" strokeLinecap="round"/><path d="M24 17h11v9H24a4.5 4.5 0 010-9z" fill={p.dark}/><circle cx="27" cy="21.5" r="1.2" fill="#fff"/><circle cx="15" cy="20" r="5" fill={p.accent}/><path d="M15 17v6m-2-4h3a1 1 0 010 2h-3" stroke="#92400e" strokeWidth="1" fill="none" strokeLinecap="round"/></>;
      case 'document':
        return <><path d="M11 5h13l7 7v22H11z" fill={p.main}/><path d="M24 5v8h7" fill={p.light}/><path d="M15 19h12M15 23h12M15 27h8" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/><path d="M24 5l7 7" stroke={p.dark} strokeWidth="1.5"/></>;
      case 'calendar':
        return <><rect x="7" y="9" width="26" height="24" rx="4" fill={p.main}/><path d="M7 14h26" stroke="#fff" strokeWidth="2"/><path d="M13 6v6m14-6v6" stroke={p.dark} strokeWidth="2.5" strokeLinecap="round"/><path d="M13 19h4v4h-4zm8 0h4v4h-4zm-8 7h4v4h-4z" fill="#fff"/><circle cx="28" cy="28" r="4" fill={p.accent}/></>;
      case 'attendance':
        return <><rect x="9" y="7" width="22" height="27" rx="4" fill={p.main}/><rect x="14" y="5" width="12" height="5" rx="2" fill={p.dark}/><path d="M14 17h12M14 22h7" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/><circle cx="26" cy="27" r="6" fill={p.accent}/><path d="M23 27l2 2 4-5" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round"/></>;
      case 'exam':
        return <><path d="M8 11l19-5 6 23-19 5z" fill={p.main}/><path d="M13 14l13-3m-12 8 13-3m-12 8 8-2" stroke="#fff" strokeWidth="1.6" strokeLinecap="round"/><path d="M26 7l6 23" stroke={p.dark} strokeWidth="1.5"/><path d="M8 11l4-5 4 4" fill={p.accent}/></>;
      case 'screen':
        return <><rect x="5" y="8" width="30" height="21" rx="4" fill={p.dark}/><rect x="8" y="11" width="24" height="15" rx="2" fill="#dbeafe"/><path d="M17 32h6m-3-3v3" stroke={p.dark} strokeWidth="2" strokeLinecap="round"/><path d="M17 15l8 4-8 4z" fill={p.main}/></>;
      case 'gift':
        return <><rect x="8" y="17" width="24" height="17" rx="3" fill={p.main}/><rect x="6" y="13" width="28" height="7" rx="2" fill={p.dark}/><path d="M20 13c-8 0-10-7-5-7 3 0 5 4 5 7zm0 0c0-7 7-9 8-5 1 3-4 5-8 5z" fill={p.accent}/><path d="M18 17h4v17h-4z" fill="#fff" opacity=".85"/></>;
      case 'box':
        return <><path d="M6 13l14-7 14 7-14 8z" fill={p.light}/><path d="M6 13v16l14 7V21z" fill={p.main}/><path d="M34 13v16l-14 7V21z" fill={p.dark}/><path d="M14 9l14 8" stroke="#fff" strokeWidth="1.5"/></>;
      case 'clock':
        return <><circle cx="20" cy="20" r="14" fill={p.main}/><circle cx="20" cy="20" r="10" fill="#fff"/><path d="M20 12v8l6 4" stroke={p.dark} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round"/><circle cx="20" cy="20" r="1.5" fill={p.accent}/></>;
      case 'video':
        return <><rect x="5" y="10" width="23" height="21" rx="4" fill={p.main}/><path d="M28 16l8-5v19l-8-5z" fill={p.dark}/><circle cx="16" cy="20" r="5" fill="#fff"/><path d="M14 17l6 3-6 3z" fill={p.accent}/></>;
      case 'message':
        return <><path d="M6 9q0-3 4-3h16q4 0 4 4v11q0 4-4 4H15l-7 6v-6q-2-1-2-4z" fill={p.main}/><path d="M12 14h12m-12 5h8" stroke="#fff" strokeWidth="2" strokeLinecap="round"/><circle cx="31" cy="29" r="5" fill={p.accent}/><path d="M29 29h4" stroke="#fff" strokeWidth="1.5" strokeLinecap="round"/></>;
      case 'bell':
        return <><path d="M10 27q3-4 3-11a7 7 0 0114 0q0 7 3 11l2 2H8z" fill={p.main}/><path d="M16 31q4 5 8 0" fill="none" stroke={p.dark} strokeWidth="2" strokeLinecap="round"/><circle cx="29" cy="10" r="5" fill={p.accent}/><path d="M29 7v3m0 2h.01" stroke="#fff" strokeWidth="1.5" strokeLinecap="round"/></>;
      case 'ai':
        return <><path d="M20 5l3.5 9.5L33 18l-9.5 3.5L20 31l-3.5-9.5L7 18l9.5-3.5z" fill={p.main}/><path d="M31 25l1.5 4L36 30l-3.5 1.5L31 35l-1.5-3.5L26 30l3.5-1z" fill={p.accent}/><circle cx="20" cy="18" r="4" fill="#fff"/><path d="M18 18h4m-2-2v4" stroke={p.dark} strokeWidth="1.2" strokeLinecap="round"/></>;
      case 'network':
        return <><path d="M12 12l16 4M12 12l7 17m16-13-7 17M19 29l9-13" stroke={p.dark} strokeWidth="2" fill="none"/><circle cx="12" cy="12" r="5" fill={p.main}/><circle cx="28" cy="16" r="5" fill={p.accent}/><circle cx="19" cy="29" r="5" fill={p.dark}/><circle cx="35" cy="29" r="4" fill={p.main}/></>;
      case 'shield':
        return <><path d="M20 5l13 5v9q0 10-13 16Q7 29 7 19v-9z" fill={p.main}/><path d="M20 9l9 3v7q0 7-9 11-9-4-9-11v-7z" fill={p.light}/><path d="M15 20l4 4 7-8" stroke={p.dark} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></>;
      case 'audit':
        return <><rect x="9" y="7" width="22" height="27" rx="3" fill={p.main}/><rect x="15" y="5" width="10" height="5" rx="2" fill={p.dark}/><path d="M14 16h12m-12 5h12m-12 5h7" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/><path d="M25 28l2 2 4-5" stroke={p.accent} strokeWidth="2" fill="none" strokeLinecap="round"/></>;
      case 'cloud':
        return <><path d="M11 29a7 7 0 01-1-14 11 11 0 0121 3 6 6 0 01-1 11z" fill={p.main}/><path d="M20 17v12m-5-5 5 5 5-5" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/><path d="M20 6v4" stroke={p.accent} strokeWidth="2" strokeLinecap="round"/></>;
      case 'palette':
        return <><path d="M20 5a15 15 0 100 30h3a4 4 0 003-6c-1-2 0-4 3-4a6 6 0 006-6C35 11 28 5 20 5z" fill={p.main}/><circle cx="13" cy="17" r="2.5" fill="#fef08a"/><circle cx="20" cy="12" r="2.5" fill="#fda4af"/><circle cx="27" cy="16" r="2.5" fill="#a7f3d0"/><circle cx="14" cy="25" r="2.5" fill="#bfdbfe"/></>;
      case 'tools':
        return <><path d="M24 7a9 9 0 00-10 11L6 26l7 7 8-8a9 9 0 0011-10l-6 6-6-2-2-6z" fill={p.main}/><path d="M8 28l4 4" stroke="#fff" strokeWidth="2" strokeLinecap="round"/><circle cx="25" cy="14" r="2" fill="#fff"/></>;
      default:
        return <><rect x="9" y="7" width="22" height="27" rx="4" fill={p.main}/><path d="M14 15h12m-12 6h12m-12 6h8" stroke="#fff" strokeWidth="2" strokeLinecap="round"/></>;
    }
  })();

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 40 40"
      width={size}
      height={size}
      className={`shrink-0 drop-shadow-sm ${className}`}
      fill="none"
    >
      <rect x="1" y="1" width="38" height="38" rx="12" fill={p.bg} />
      <circle cx="32" cy="8" r="2" fill="#fff" opacity=".8" />
      {art}
    </svg>
  );
};

export default CartoonModuleIcon;
