import React from 'react';
import {
  LayoutDashboard,
  Sparkles,
  Users,
  UserPlus,
  BookOpen,
  CalendarCheck,
  Calendar,
  FileSpreadsheet,
  Ticket,
  IdCard,
  Award,
  Mail,
  IndianRupee,
  History,
  FileText,
  BarChart3,
  Wallet,
  PieChart,
  TrendingUp,
  Cpu,
  MessageSquare,
  Send,
  BellRing,
  Bot,
  Building2,
  Video,
  FolderLock,
  CalendarDays,
  Library,
  Bus,
  Package,
  UserCheck,
  CreditCard,
  Palette,
  ShieldCheck,
  WifiOff,
  DatabaseBackup,
  CloudUpload,
  Network,
  Webhook,
  KeyRound,
  LifeBuoy,
  Wrench,
  GraduationCap,
  PlugZap,
  Layers
} from 'lucide-react';

export type ModuleIconColor =
  | 'blue'
  | 'cyan'
  | 'purple'
  | 'orange'
  | 'indigo'
  | 'teal'
  | 'red'
  | 'pink'
  | 'amber'
  | 'green'
  | 'emerald'
  | string;

export interface ModuleIconProps {
  name: string;
  color?: ModuleIconColor;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  shadow?: boolean;
  className?: string;
  [key: string]: any;
}

const COLOR_STYLES: Record<string, string> = {
  blue: 'bg-blue-500/15 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 border-blue-500/30',
  cyan: 'bg-cyan-500/15 text-cyan-600 dark:bg-cyan-500/20 dark:text-cyan-300 border-cyan-500/30',
  purple: 'bg-purple-500/15 text-purple-600 dark:bg-purple-500/20 dark:text-purple-300 border-purple-500/30',
  orange: 'bg-orange-500/15 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300 border-orange-500/30',
  indigo: 'bg-indigo-500/15 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300 border-indigo-500/30',
  teal: 'bg-teal-500/15 text-teal-600 dark:bg-teal-500/20 dark:text-teal-300 border-teal-500/30',
  red: 'bg-rose-500/15 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300 border-rose-500/30',
  pink: 'bg-pink-500/15 text-pink-600 dark:bg-pink-500/20 dark:text-pink-300 border-pink-500/30',
  amber: 'bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300 border-amber-500/30',
  green: 'bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300 border-emerald-500/30',
  emerald: 'bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300 border-emerald-500/30'
};

const SIZE_STYLES: Record<'xs' | 'sm' | 'md' | 'lg', { box: string; icon: string }> = {
  xs: { box: 'w-5 h-5 rounded-md', icon: 'w-3 h-3' },
  sm: { box: 'w-6 h-6 rounded-lg', icon: 'w-3.5 h-3.5' },
  md: { box: 'w-8 h-8 rounded-xl', icon: 'w-4 h-4' },
  lg: { box: 'w-10 h-10 rounded-2xl', icon: 'w-5 h-5' }
};

function resolveIconComponent(name: string) {
  switch (name) {
    case 'dashboard':
      return LayoutDashboard;
    case 'today':
      return Sparkles;
    case 'students':
      return Users;
    case 'admissions':
      return UserPlus;
    case 'classes':
      return BookOpen;
    case 'attendance':
      return CalendarCheck;
    case 'timetable':
      return Calendar;
    case 'exams':
      return FileSpreadsheet;
    case 'hall-tickets':
      return Ticket;
    case 'id-cards':
      return IdCard;
    case 'certificates':
      return Award;
    case 'invitations':
      return Mail;
    case 'fees':
      return IndianRupee;
    case 'fee-history':
      return History;
    case 'fee-statement':
      return FileText;
    case 'fee-reports':
      return BarChart3;
    case 'accounts':
      return Wallet;
    case 'basic-reports':
      return FileText;
    case 'advanced-reports':
      return PieChart;
    case 'analytics':
      return TrendingUp;
    case 'ai-reports':
      return Cpu;
    case 'sms':
      return MessageSquare;
    case 'whatsapp':
      return Send;
    case 'automation':
    case 'notifications':
      return BellRing;
    case 'teqverse-ai':
    case 'ai-intelligence':
    case 'ai-document-intelligence':
      return Bot;
    case 'hostel':
      return Building2;
    case 'meetings':
      return Video;
    case 'document-vault':
      return FolderLock;
    case 'events':
      return CalendarDays;
    case 'library':
      return Library;
    case 'transport':
      return Bus;
    case 'inventory':
      return Package;
    case 'staff':
      return UserCheck;
    case 'payroll':
      return CreditCard;
    case 'school-branding':
      return Palette;
    case 'user-roles':
      return ShieldCheck;
    case 'lan-offline':
      return WifiOff;
    case 'backup-data':
      return DatabaseBackup;
    case 'advanced-backup':
      return CloudUpload;
    case 'multi-campus':
      return Network;
    case 'api-access':
      return Webhook;
    case 'subscription-license':
      return KeyRound;
    case 'requests':
      return LifeBuoy;
    case 'utilities':
      return Wrench;
    case 'parent-portal':
      return GraduationCap;
    case 'integrations-support':
    case 'integrations':
      return PlugZap;
    default:
      return Layers;
  }
}

export const ModuleIcon: React.FC<ModuleIconProps> = ({
  name,
  color = 'blue',
  size = 'sm',
  shadow = false,
  className = ''
}) => {
  const IconComp = resolveIconComponent(name);
  const sizeSpec = SIZE_STYLES[size] || SIZE_STYLES.sm;
  const colorSpec = COLOR_STYLES[color] || COLOR_STYLES.blue;

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 border transition-all ${sizeSpec.box} ${colorSpec} ${
        shadow ? 'shadow-2xs' : ''
      } ${className}`}
    >
      <IconComp className={sizeSpec.icon} />
    </span>
  );
};
