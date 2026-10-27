import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Bell,
  IndianRupee,
  Calendar,
  Package,
  AlertTriangle,
  CheckCircle2,
  X,
  ChevronRight,
  Clock,
  Sparkles,
  ArrowRight,
  Check,
  Filter
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { loadSchoolStore } from '../services/schoolStore';
import { useTheme } from '../context/ThemeContext';
import { NavItemKey } from './Sidebar';

export interface AlertItem {
  id: string;
  category: 'fees' | 'events' | 'inventory' | 'notices' | 'attendance';
  title: string;
  description: string;
  timestamp: string;
  urgency: 'high' | 'medium' | 'low';
  actionLabel: string;
  targetTab: NavItemKey;
  amount?: number;
  itemCount?: number;
}

interface NotificationBellPopoverProps {
  store?: SchoolStoreData;
  onNavigate?: (tab: NavItemKey) => void;
  className?: string;
}

export const NotificationBellPopover: React.FC<NotificationBellPopoverProps> = ({
  store: propStore,
  onNavigate,
  className = ''
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'fees' | 'events' | 'inventory' | 'attendance'>('all');
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const [serverNotifications, setServerNotifications] = useState<AlertItem[]>([]);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    import('../services/apiClient').then(({ apiClient }) => {
      apiClient
        .get<{ notifications: any[] }>('/api/v1/notifications?limit=15')
        .then(res => {
          const list = res.data?.notifications || (res as any).notifications;
          if (Array.isArray(list)) {
            const mapped: AlertItem[] = list.map((n: any) => ({
              id: n.id,
              category:
                n.category === 'FEES'
                  ? 'fees'
                  : n.category === 'SALARY'
                  ? 'fees'
                  : n.category === 'ATTENDANCE_DEFICIT'
                  ? 'attendance'
                  : 'notices',
              title: n.title,
              description: n.body,
              timestamp: n.created_at ? new Date(n.created_at).toLocaleDateString('en-IN') : 'Recent',
              urgency: n.priority === 'HIGH' || n.priority === 'URGENT' || n.category === 'ATTENDANCE_DEFICIT' ? 'high' : 'medium',
              actionLabel:
                n.category === 'SALARY'
                  ? 'View Payslip'
                  : n.category === 'REQUEST'
                  ? 'Open Helpdesk'
                  : n.category === 'ATTENDANCE_DEFICIT'
                  ? 'Roll Call (<75%)'
                  : 'View Details',
              targetTab:
                n.category === 'SALARY'
                  ? 'payroll'
                  : n.category === 'FEES'
                  ? 'fees'
                  : n.category === 'ATTENDANCE_DEFICIT'
                  ? 'attendance'
                  : 'requests'
            }));
            setServerNotifications(mapped);
          }
        })
        .catch(() => {});
    });
  }, [isOpen]);

  // Fallback to loaded store if not passed in props
  const store = useMemo(() => {
    return propStore || loadSchoolStore();
  }, [propStore]);

  // Compute pending institutional alerts dynamically from store
  const allAlerts = useMemo<AlertItem[]>(() => {
    const list: AlertItem[] = [...serverNotifications];

    // 1. Fee Dues Alerts (Students with pending or partial fees)
    if (store.payments && store.payments.length > 0) {
      const pendingFees = store.payments.filter(
        p => (p.dueAmount && p.dueAmount > 0) || p.status === 'Pending' || p.status === 'Partial'
      );

      pendingFees.slice(0, 3).forEach((p, idx) => {
        const dueVal = p.dueAmount || (p.totalAmount - (p.paidAmount || 0));
        list.push({
          id: `fee-${p.id || idx}`,
          category: 'fees',
          title: `Fee Due: ${p.studentName}`,
          description: `₹${dueVal.toLocaleString()} balance due for ${p.feeHead || 'Tuition Fee'} (${p.classGrade}-${p.section})`,
          timestamp: 'Due Now',
          urgency: 'high',
          actionLabel: 'Collect Fee',
          targetTab: 'fees',
          amount: dueVal
        });
      });
    }

    // Default fee alert if none found
    if (list.filter(a => a.category === 'fees').length === 0) {
      list.push({
        id: 'fee-default-1',
        category: 'fees',
        title: 'Fee Dues: Term 2 Tuition',
        description: '14 students in Grade 10-A have pending second installment vouchers totaling ₹63,000.',
        timestamp: 'Due Oct 15',
        urgency: 'high',
        actionLabel: 'Open Treasury',
        targetTab: 'fees',
        amount: 63000
      });
    }

    // 2. Upcoming Events & School Calendar
    if (store.events && store.events.length > 0) {
      store.events.slice(0, 2).forEach((ev, idx) => {
        list.push({
          id: `event-${ev.id || idx}`,
          category: 'events',
          title: ev.title,
          description: `${ev.category} scheduled on ${ev.date} at ${ev.venue}. Target: ${ev.targetAudience}.`,
          timestamp: ev.date || 'Upcoming',
          urgency: 'medium',
          actionLabel: 'View Event',
          targetTab: 'events'
        });
      });
    } else {
      list.push({
        id: 'event-default-1',
        category: 'events',
        title: 'Annual Science & Tech Exhibition',
        description: 'Inter-house project presentations and robotics showcase in Central Auditorium.',
        timestamp: 'In 3 Days',
        urgency: 'medium',
        actionLabel: 'View Schedule',
        targetTab: 'events'
      });
    }

    // 3. Low Inventory Items (Items near or below reorder level)
    if (store.inventory && store.inventory.length > 0) {
      const lowStock = store.inventory.filter(
        item => item.availableQuantity <= (item.reorderLevel || 10)
      );

      lowStock.slice(0, 2).forEach((item, idx) => {
        list.push({
          id: `inv-${item.id || idx}`,
          category: 'inventory',
          title: `Low Stock: ${item.name}`,
          description: `Only ${item.availableQuantity} ${item.unit} remaining (Reorder threshold: ${item.reorderLevel}).`,
          timestamp: 'Restock Required',
          urgency: 'high',
          actionLabel: 'Reorder Item',
          targetTab: 'inventory',
          itemCount: item.availableQuantity
        });
      });
    }

    // Default inventory alert if none found
    if (list.filter(a => a.category === 'inventory').length === 0) {
      list.push({
        id: 'inv-default-1',
        category: 'inventory',
        title: 'Low Stock: A4 Administrative Paper',
        description: '4 reams remaining in Central Stationery Vault. Reorder point is 15 reams.',
        timestamp: 'Critical',
        urgency: 'high',
        actionLabel: 'Restock Vault',
        targetTab: 'inventory',
        itemCount: 4
      });
    }

    // 4. Official Notices / Meetings
    if (store.meetings && store.meetings.length > 0) {
      const upcomingMeetings = store.meetings.filter(m => m.status === 'Scheduled');
      if (upcomingMeetings.length > 0) {
        const m = upcomingMeetings[0];
        list.push({
          id: `notice-${m.id}`,
          category: 'notices',
          title: `Notice: ${m.title}`,
          description: `${m.type} on ${m.date} at ${m.time}. Venue: ${m.venue}.`,
          timestamp: m.date || 'Upcoming',
          urgency: 'medium',
          actionLabel: 'View Circular',
          targetTab: 'meetings'
        });
      }
    } else {
      list.push({
        id: 'notice-default-1',
        category: 'notices',
        title: 'Parent-Teacher Consultative Council',
        description: 'Term 1 progress discussions scheduled for Grades 9 & 10 parents this Saturday.',
        timestamp: 'Saturday 10:00 AM',
        urgency: 'medium',
        actionLabel: 'Read Notice',
        targetTab: 'meetings'
      });
    }

    return list;
  }, [store]);

  // Filter out dismissed alerts
  const activeAlerts = useMemo(() => {
    return allAlerts.filter(a => !dismissedIds.has(a.id));
  }, [allAlerts, dismissedIds]);

  // Unread badge count
  const unreadCount = useMemo(() => {
    return activeAlerts.filter(a => !readIds.has(a.id)).length;
  }, [activeAlerts, readIds]);

  // Filtered by active tab
  const displayedAlerts = useMemo(() => {
    if (activeFilter === 'all') return activeAlerts;
    return activeAlerts.filter(a => a.category === activeFilter);
  }, [activeAlerts, activeFilter]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleToggle = () => {
    setIsOpen(prev => !prev);
  };

  const handleMarkAllRead = () => {
    setReadIds(new Set(activeAlerts.map(a => a.id)));
  };

  const handleDismiss = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDismissedIds(prev => new Set(prev).add(id));
  };

  const handleItemAction = (alert: AlertItem) => {
    setReadIds(prev => new Set(prev).add(alert.id));
    setIsOpen(false);
    if (onNavigate) {
      onNavigate(alert.targetTab);
    }
  };

  const getCategoryIcon = (category: AlertItem['category']) => {
    switch (category) {
      case 'fees':
        return <IndianRupee className="w-4 h-4 text-purple-400" />;
      case 'events':
        return <Calendar className="w-4 h-4 text-blue-400" />;
      case 'inventory':
        return <Package className="w-4 h-4 text-amber-400" />;
      case 'attendance':
        return <AlertTriangle className="w-4 h-4 text-rose-500" />;
      case 'notices':
      default:
        return <Bell className="w-4 h-4 text-rose-400" />;
    }
  };

  const getCategoryBadgeClass = (category: AlertItem['category']) => {
    switch (category) {
      case 'fees':
        return 'bg-purple-500/15 text-purple-400 border-purple-500/30';
      case 'events':
        return 'bg-blue-500/15 text-blue-400 border-blue-500/30';
      case 'inventory':
        return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
      case 'attendance':
        return 'bg-rose-500/15 text-rose-400 border-rose-500/30 font-bold';
      case 'notices':
      default:
        return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    }
  };

  return (
    <div className={`relative ${className}`} ref={popoverRef}>
      {/* Notification Bell Icon Button */}
      <button
        type="button"
        onClick={handleToggle}
        className={`relative p-1.5 sm:p-2 rounded-xl border transition-all cursor-pointer select-none ${
          isOpen
            ? isDark
              ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 ring-1 ring-amber-400/30'
              : 'bg-amber-50 border-amber-300 text-amber-800 ring-1 ring-amber-300'
            : isDark
            ? 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
            : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700 hover:text-slate-900'
        }`}
        title={`Pending Institutional Alerts (${unreadCount} unread)`}
        aria-label="Pending Institutional Alerts"
        aria-expanded={isOpen}
      >
        <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-amber-500 animate-pulse' : 'text-slate-400'}`} />

        {/* Unread Alert Badge Count */}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center shadow-xs animate-in zoom-in-75 duration-150">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Expandable Notification Center Popover */}
      {isOpen && (
        <div
          className={`absolute right-0 mt-2 w-84 sm:w-96 rounded-2xl border shadow-2xl p-4 z-50 animate-in fade-in zoom-in-95 duration-150 select-none ${
            isDark
              ? 'bg-[#041226] border-slate-800 text-slate-100 shadow-slate-950/90'
              : 'bg-white border-slate-200 text-slate-900 shadow-slate-400/30'
          }`}
        >
          {/* Top Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800/80 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold font-['Outfit']">Institutional Alerts</h4>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-rose-500/20 text-rose-400 border border-rose-500/30">
                      {unreadCount} Unread
                    </span>
                  )}
                </div>
                <p className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Real-time fee dues, events &amp; inventory warnings
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className={`text-[10px] font-bold px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                    isDark
                      ? 'text-sky-400 hover:bg-slate-800'
                      : 'text-sky-600 hover:bg-slate-100'
                  }`}
                  title="Mark all notifications as read"
                >
                  Mark read
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 pb-2.5 overflow-x-auto custom-scrollbar text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer shrink-0 ${
                activeFilter === 'all'
                  ? 'bg-blue-600 text-white font-extrabold shadow-xs'
                  : isDark
                  ? 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All ({activeAlerts.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('fees')}
              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer shrink-0 flex items-center gap-1 ${
                activeFilter === 'fees'
                  ? 'bg-purple-600 text-white font-extrabold shadow-xs'
                  : isDark
                  ? 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <span>Fee Dues</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('events')}
              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer shrink-0 flex items-center gap-1 ${
                activeFilter === 'events'
                  ? 'bg-blue-600 text-white font-extrabold shadow-xs'
                  : isDark
                  ? 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <span>Events</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('inventory')}
              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer shrink-0 flex items-center gap-1 ${
                activeFilter === 'inventory'
                  ? 'bg-amber-600 text-white font-extrabold shadow-xs'
                  : isDark
                  ? 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <span>Inventory</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('attendance')}
              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer shrink-0 flex items-center gap-1 ${
                activeFilter === 'attendance'
                  ? 'bg-rose-600 text-white font-extrabold shadow-xs'
                  : isDark
                  ? 'bg-slate-900 text-rose-400 hover:bg-slate-800'
                  : 'bg-rose-50 text-rose-600 hover:bg-rose-100'
              }`}
            >
              <AlertTriangle className="w-3 h-3 text-rose-400" />
              <span>Attendance (&lt;75%)</span>
            </button>
          </div>

          {/* Expandable Notification Items List */}
          <div className="space-y-2 max-h-[58vh] overflow-y-auto custom-scrollbar pr-1">
            {displayedAlerts.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <div className="w-10 h-10 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="text-xs font-bold">All Caught Up!</div>
                <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  No active pending alerts in this category.
                </p>
              </div>
            ) : (
              displayedAlerts.map(alert => {
                const isRead = readIds.has(alert.id);
                return (
                  <div
                    key={alert.id}
                    onClick={() => handleItemAction(alert)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer relative group ${
                      isDark
                        ? isRead
                          ? 'bg-slate-900/40 border-slate-800/60 opacity-80 hover:opacity-100 hover:bg-slate-900/70'
                          : 'bg-slate-900/80 border-slate-700/80 hover:bg-slate-800/90 hover:border-slate-600'
                        : isRead
                        ? 'bg-slate-50 border-slate-200 opacity-80 hover:opacity-100 hover:bg-slate-100'
                        : 'bg-white border-slate-200 shadow-xs hover:border-blue-300 hover:bg-blue-50/30'
                    }`}
                  >
                    {/* Unread Indicator Dot */}
                    {!isRead && (
                      <span className="w-2 h-2 rounded-full bg-rose-500 absolute top-3 right-3 shadow-xs" />
                    )}

                    <div className="flex items-start gap-3">
                      {/* Icon Container */}
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border mt-0.5 ${
                          isDark
                            ? 'bg-slate-800 border-slate-700/80'
                            : 'bg-slate-100 border-slate-200'
                        }`}
                      >
                        {getCategoryIcon(alert.category)}
                      </div>

                      <div className="flex-1 min-w-0 pr-4">
                        <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                          <span
                            className={`text-[9px] font-black uppercase px-1.5 py-0.2 rounded border ${getCategoryBadgeClass(
                              alert.category
                            )}`}
                          >
                            {alert.category}
                          </span>
                          <span className={`text-[10px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {alert.timestamp}
                          </span>
                        </div>

                        <h5 className="text-xs font-bold leading-snug truncate">
                          {alert.title}
                        </h5>
                        <p className={`text-[11px] leading-relaxed mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {alert.description}
                        </p>

                        {/* Action Link Button */}
                        <div className="mt-2 flex items-center justify-between">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                              isDark ? 'text-sky-400 group-hover:text-sky-300' : 'text-blue-600 group-hover:text-blue-700'
                            }`}
                          >
                            <span>{alert.actionLabel}</span>
                            <ChevronRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                          </span>

                          <button
                            type="button"
                            onClick={(e) => handleDismiss(e, alert.id)}
                            className={`text-[10px] p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity ${
                              isDark ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-200 text-slate-500'
                            }`}
                            title="Dismiss alert"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Shortcuts Strip */}
          <div
            className={`mt-3 pt-2.5 border-t flex items-center justify-between text-[11px] ${
              isDark ? 'border-slate-800/80 text-slate-400' : 'border-slate-200 text-slate-600'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                if (onNavigate) onNavigate('meetings');
              }}
              className={`font-semibold cursor-pointer transition-colors ${
                isDark ? 'hover:text-sky-400' : 'hover:text-blue-600'
              }`}
            >
              View Official Circulars &amp; Notices
            </button>
            <span className="font-mono text-[10px]">Auto-Synced</span>
          </div>
        </div>
      )}
    </div>
  );
};
