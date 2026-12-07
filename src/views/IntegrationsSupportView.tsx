import React, { useState, useMemo } from 'react';
import {
  PlugZap,
  Fingerprint,
  MessageSquare,
  CreditCard,
  Mail,
  MapPin,
  Send,
  DatabaseBackup,
  ShieldCheck,
  Cloud,
  Server,
  Layers,
  Headphones,
  BookOpen,
  CheckCircle2,
  RefreshCw,
  Plus,
  Wrench,
  Activity,
  Download
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { syncEngine } from '../services/syncEngine';
import { apiClient } from '../services/apiClient';

export interface SupportTicketItem {
  id: string;
  ticketNo: string;
  subject: string;
  type: 'Support' | 'Technical' | 'Customization';
  status: 'Resolved' | 'In Progress' | 'Open';
  date: string;
  notes?: string;
}

const DEFAULT_TICKETS: SupportTicketItem[] = [
  {
    id: 'tkt-1',
    ticketNo: '#1',
    subject: 'Fee module configuration',
    type: 'Support',
    status: 'Resolved',
    date: '2026-06-20',
    notes: 'Term 1 & Term 2 installment slabs verified.'
  },
  {
    id: 'tkt-2',
    ticketNo: '#2',
    subject: 'Biometric device setup (ZKTeco / eSSL)',
    type: 'Technical',
    status: 'In Progress',
    date: '2026-06-19',
    notes: 'Real-time push listener active on port 3000.'
  },
  {
    id: 'tkt-3',
    ticketNo: '#3',
    subject: 'SMS integration DLT template registration',
    type: 'Support',
    status: 'Resolved',
    date: '2026-06-18',
    notes: 'DLT sender ID TEQVRS approved.'
  },
  {
    id: 'tkt-4',
    ticketNo: '#4',
    subject: 'Report card customization with school crest',
    type: 'Customization',
    status: 'Open',
    date: '2026-06-17',
    notes: 'CBSE Term-wise grading scale applied.'
  }
];

interface IntegrationsSupportViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onNavigate: (tab: any) => void;
}

export const IntegrationsSupportView: React.FC<IntegrationsSupportViewProps> = ({
  store,
  onUpdateStore,
  onNavigate
}) => {
  const [deploymentMode, setDeploymentMode] = useState<'Cloud' | 'On-Premise' | 'Hybrid'>(
    (store as any).deploymentMode || 'Hybrid'
  );
  const [isNewTicketOpen, setIsNewTicketOpen] = useState(false);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketType, setTicketType] = useState<SupportTicketItem['type']>('Support');
  const [ticketNotes, setTicketNotes] = useState('');

  const [integrations, setIntegrations] = useState<Record<string, boolean>>(() => ({
    biometric: false,
    smsGateway: false,
    paymentGateway: false,
    emailService: false,
    gpsTracking: false,
    whatsappApi: false,
    accountingSoftware: false,
    apiAccess: false,
    ...((store as any).integrationToggles || {})
  }));

  const tickets: SupportTicketItem[] = useMemo(() => {
    if (Array.isArray(store.supportTickets) && store.supportTickets.length > 0) {
      return store.supportTickets;
    }
    return DEFAULT_TICKETS;
  }, [store.supportTickets]);

  const handleToggleIntegration = (key: string) => {
    const next = { ...integrations, [key]: !integrations[key] };
    setIntegrations(next);
    onUpdateStore(prev => ({
      ...prev,
      integrationToggles: next
    }));
  };

  const handleSelectDeployment = (mode: 'Cloud' | 'On-Premise' | 'Hybrid') => {
    setDeploymentMode(mode);
    onUpdateStore(prev => ({
      ...prev,
      deploymentMode: mode
    }));
  };

  const handleCreateTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim()) return;
    const newTicket: SupportTicketItem = {
      id: `tkt-${Date.now()}`,
      ticketNo: `#${tickets.length + 1}`,
      subject: ticketSubject.trim(),
      type: ticketType,
      status: 'Open',
      date: new Date().toISOString().split('T')[0],
      notes: ticketNotes.trim()
    };
    const updated = [newTicket, ...tickets];
    onUpdateStore(prev => ({ ...prev, supportTickets: updated }));
    syncEngine.enqueueOperation('support_ticket' as any, 'CREATE', newTicket.id, newTicket, 1);
    apiClient.post('/api/erp/support-tickets', newTicket).catch(() => {});
    setTicketSubject('');
    setTicketNotes('');
    setIsNewTicketOpen(false);
  };

  const integrationCards = [
    {
      key: 'biometric',
      title: 'Biometric Attendance',
      subtitle: 'ZKTeco, eSSL, Suprema, Mantra',
      icon: Fingerprint,
      color: 'text-emerald-600 bg-emerald-500/10'
    },
    {
      key: 'smsGateway',
      title: 'SMS Gateway',
      subtitle: 'Instant Parent & Staff Alerts',
      icon: MessageSquare,
      color: 'text-blue-600 bg-blue-500/10'
    },
    {
      key: 'paymentGateway',
      title: 'Payment Gateway',
      subtitle: 'UPI, Cards, Net Banking, Wallet',
      icon: CreditCard,
      color: 'text-purple-600 bg-purple-500/10'
    },
    {
      key: 'emailService',
      title: 'Email Service',
      subtitle: 'SMTP Circulars & Fee Receipts',
      icon: Mail,
      color: 'text-amber-600 bg-amber-500/10'
    },
    {
      key: 'gpsTracking',
      title: 'GPS Tracking (Transport)',
      subtitle: 'Live Fleet Telemetry & ETA',
      icon: MapPin,
      color: 'text-rose-600 bg-rose-500/10'
    },
    {
      key: 'whatsappApi',
      title: 'WhatsApp Business API',
      subtitle: 'Automated Receipts & Notices',
      icon: Send,
      color: 'text-emerald-600 bg-emerald-500/10'
    },
    {
      key: 'accountingSoftware',
      title: 'Accounting Software Bridge',
      subtitle: 'Tally / Ledger Voucher Export',
      icon: Layers,
      color: 'text-indigo-600 bg-indigo-500/10'
    },
    {
      key: 'apiAccess',
      title: 'Custom API & Webhooks',
      subtitle: 'REST Endpoints & SSO Sync',
      icon: PlugZap,
      color: 'text-cyan-600 bg-cyan-500/10'
    }
  ];

  return (
    <div className="space-y-5">
      {/* Header (Matching Catalogue Page 19 — Module 18) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-cyan-300 border border-blue-500/20">
              MODULE 18
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Flexible • Powerful • Always with You
            </span>
          </div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white mt-1 flex items-center gap-2">
            <PlugZap className="w-5 h-5 text-blue-600 dark:text-cyan-400" />
            Deployment, Integrations & Technical Support
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage third-party hardware/software integrations, Cloud/On-Premise/Hybrid deployment topology, and technical support tickets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('open-permissions-settings-modal'))}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            Hardware & Device Permissions
          </button>
          <button
            type="button"
            onClick={() => setIsNewTicketOpen(true)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Raise Support Ticket
          </button>
        </div>
      </div>

      {/* Third-Party Integrations Grid (Matching Catalogue Page 19) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {integrationCards.map(card => {
          const Icon = card.icon;
          const isEnabled = integrations[card.key] === true;
          return (
            <div
              key={card.key}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`p-2.5 rounded-xl shrink-0 ${card.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="truncate">
                  <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                    {card.title}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">{card.subtitle}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleIntegration(card.key)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer shrink-0 ${
                  isEnabled
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {isEnabled ? 'Enabled • unverified' : 'Not configured'}
              </button>
            </div>
          );
        })}
      </div>

      {/* System Status & Recent Support Tickets (Matching Catalogue Page 19) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* System Health & Deployment Options */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-500" />
              System Status & Deployment Mode
            </h3>
            <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">Live health checks not connected</span>
          </div>

          <div className="grid grid-cols-4 gap-3 text-center">
            {[
              { label: 'Uptime', value: 'N/A', ring: 'border-slate-400 text-slate-500' },
              { label: 'Server Load', value: 'N/A', ring: 'border-slate-400 text-slate-500' },
              { label: 'Database', value: 'N/A', ring: 'border-slate-400 text-slate-500' },
              { label: 'Backup', value: 'Unverified', ring: 'border-amber-500 text-amber-600' }
            ].map(stat => (
              <div
                key={stat.label}
                className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 flex flex-col items-center"
              >
                <div
                  className={`w-14 h-14 rounded-full border-4 ${stat.ring} flex items-center justify-center text-xs font-black`}
                >
                  {stat.value}
                </div>
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 mt-1.5">
                  {stat.label}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-2 space-y-2">
            <div className="text-xs font-black text-slate-800 dark:text-slate-200">
              Active Deployment Architecture
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                {
                  mode: 'Cloud' as const,
                  title: 'Cloud Deployment',
                  desc: 'Access anywhere • Auto updates'
                },
                {
                  mode: 'On-Premise' as const,
                  title: 'On-Premise Server',
                  desc: 'Local LAN • Works offline'
                },
                {
                  mode: 'Hybrid' as const,
                  title: 'Hybrid Deployment',
                  desc: 'Cloud + Offline Desktop/APK sync'
                }
              ].map(opt => (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => handleSelectDeployment(opt.mode)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    deploymentMode === opt.mode
                      ? 'border-blue-600 bg-blue-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="text-xs font-black text-slate-900 dark:text-white">{opt.title}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Recent Support Tickets */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Headphones className="w-4 h-4 text-blue-600" />
              Recent Support & Onboarding Tickets
            </h3>
            <span className="text-xs font-bold text-slate-500">+91 9676142165 • support@teqverse.in</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-black uppercase text-slate-500">
                  <th className="py-2 px-2.5">#</th>
                  <th className="py-2 px-2.5">Subject</th>
                  <th className="py-2 px-2.5">Type</th>
                  <th className="py-2 px-2.5">Status</th>
                  <th className="py-2 px-2.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                {tickets.map(t => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-2.5 font-mono font-bold text-slate-500">{t.ticketNo}</td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-bold text-slate-900 dark:text-white">{t.subject}</div>
                      {t.notes && <div className="text-[10px] text-slate-500">{t.notes}</div>}
                    </td>
                    <td className="py-2.5 px-2.5">{t.type}</td>
                    <td className="py-2.5 px-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          t.status === 'Resolved'
                            ? 'bg-emerald-500/15 text-emerald-600'
                            : t.status === 'In Progress'
                            ? 'bg-amber-500/15 text-amber-600'
                            : 'bg-rose-500/15 text-rose-600'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-500">{t.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* New Support Ticket Modal */}
      {isNewTicketOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              Raise Dedicated Technical Support Ticket
            </h3>
            <form onSubmit={handleCreateTicket} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Subject *</label>
                <input
                  type="text"
                  required
                  value={ticketSubject}
                  onChange={e => setTicketSubject(e.target.value)}
                  placeholder="e.g. Biometric device IP configuration"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Category</label>
                <select
                  value={ticketType}
                  onChange={e => setTicketType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                >
                  <option value="Support">Support</option>
                  <option value="Technical">Technical</option>
                  <option value="Customization">Customization</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Details / Description</label>
                <textarea
                  rows={3}
                  value={ticketNotes}
                  onChange={e => setTicketNotes(e.target.value)}
                  placeholder="Describe the requirement or assistance needed..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewTicketOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                >
                  Submit Ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
