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
  Filter,
  Video
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { useTheme } from '../context/ThemeContext';
import { NavItemKey } from './Sidebar';
import { apiClient } from '../services/apiClient';

export interface AlertItem {
  id: string;
  category: 'fees' | 'events' | 'inventory' | 'notices' | 'attendance' | 'meetings';
  title: string;
  description: string;
  timestamp: string;
  urgency: 'high' | 'medium' | 'low';
  actionLabel: string;
  targetTab: NavItemKey;
  amount?: number;
  itemCount?: number;
  isRead?: boolean;
  dataPayload?: any;
  actionUrl?: string;
  isServerNotification?: boolean;
  pushStatus?: string;
}

interface NotificationBellPopoverProps {
  store?: SchoolStoreData;
  onNavigate?: (tab: NavItemKey) => void;
  className?: string;
}

export const NotificationBellPopover: React.FC<NotificationBellPopoverProps> = ({
  onNavigate,
  className = ''
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [isOpen, setIsOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefs, setPrefs] = useState({
    pushEnabled: true,
    attendanceAlerts: true,
    feeAlerts: true,
    examAlerts: true,
    eventAnnouncements: true,
    meetingInvites: true
  });
  const [activeFilter, setActiveFilter] = useState<'all' | 'fees' | 'events' | 'inventory' | 'attendance' | 'meetings'>('all');
  const [serverNotifications, setServerNotifications] = useState<AlertItem[]>([]);
  const [serverUnreadCount, setServerUnreadCount] = useState(0);
  const [browserNotificationPermission, setBrowserNotificationPermission] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const popoverRef = useRef<HTMLDivElement>(null);
  const notificationRequestInFlightRef = useRef(false);
  const lastNotificationFetchAtRef = useRef(0);
  const knownServerNotificationIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    let isMounted = true;
    const refreshNotifications = async (force = false) => {
      if (
        notificationRequestInFlightRef.current ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
      ) return;

      const now = Date.now();
      if (!force && now - lastNotificationFetchAtRef.current < 4000) return;

      if (!apiClient.getToken()) return;

      lastNotificationFetchAtRef.current = now;
      notificationRequestInFlightRef.current = true;
      try {
        const response = await apiClient.get<{ notifications: any[]; unreadCount?: number }>(
          '/api/v1/notifications?limit=50'
        );
        const rawList = response.data?.notifications || (response as any).notifications;
        if (!response.data || !Array.isArray(rawList) || !isMounted) return;

        const mapped: AlertItem[] = rawList.map((notification: any) => {
          let dataPayload = notification.data_payload || notification.dataPayload || {};
          if (typeof dataPayload === 'string') {
            try { dataPayload = JSON.parse(dataPayload); } catch { dataPayload = {}; }
          }
          const category = String(notification.category || 'GENERAL').toUpperCase();
          const timestampValue = notification.created_at || notification.createdAt;
          const targetTab: NavItemKey =
            category === 'MEETING_INVITE' ? 'meetings' :
            category === 'PARENT_ACCOUNT' ? 'parent-portal' :
            category === 'SALARY' || category === 'PAYROLL' ? 'payroll' :
            category === 'FEES' ? 'fees' :
            category === 'EXAMS' || category === 'EXAM' || category === 'RESULTS' ? 'exams' :
            category === 'ATTENDANCE_DEFICIT' || category === 'ATTENDANCE' ? 'attendance' :
            category === 'REQUEST' || category === 'LEAVE' ? 'requests' :
            category === 'EVENT' || category === 'EVENTS' ? 'events' : 'dashboard';

          return {
            id: String(notification.id),
            category:
              category === 'FEES' ? 'fees' :
              category === 'SALARY' ? 'notices' :
              category === 'ATTENDANCE_DEFICIT' || category === 'ATTENDANCE' ? 'attendance' :
              category === 'EVENT' || category === 'EVENTS' ? 'events' :
              category === 'MEETING_INVITE' ? 'meetings' :
              category === 'INVENTORY' ? 'inventory' : 'notices',
            title: notification.title || 'TEQVERSE Notification',
            description: notification.body || '',
            timestamp: timestampValue ? new Date(timestampValue).toLocaleString('en-IN') : 'Recent',
            urgency: ['HIGH', 'URGENT'].includes(String(notification.priority || '').toUpperCase()) ? 'high' : 'medium',
            actionLabel:
              category === 'MEETING_INVITE' ? 'Join Meeting' :
              category === 'SALARY' ? 'View Payslip' :
              category === 'REQUEST' ? 'Open Request' :
              category === 'ATTENDANCE_DEFICIT' ? 'View Attendance' : 'View Details',
            targetTab,
            isRead: Boolean(notification.is_read ?? notification.isRead),
            dataPayload,
            actionUrl: notification.action_url || notification.actionUrl || '',
            isServerNotification: true,
            pushStatus: String(notification.push_status || notification.pushStatus || 'PENDING').toUpperCase()
          };
        });

        const previousIds = knownServerNotificationIdsRef.current;
        const nextIds = new Set(mapped.map(item => item.id));
        if (previousIds && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          const isNative = Boolean((window as any).Capacitor?.isNativePlatform?.());
          if (!isNative && document.hidden) {
            mapped
              .filter(item => !previousIds.has(item.id) && !item.isRead)
              .slice(0, 3)
              .forEach(item => {
                try {
                  const desktopNotice = new Notification(item.title, {
                    body: item.description,
                    tag: item.id,
                    icon: '/pwa-192x192.png'
                  });
                  desktopNotice.onclick = () => {
                    window.focus();
                    void handleItemAction(item);
                  };
                } catch {}
              });
          }
        }
        knownServerNotificationIdsRef.current = nextIds;
        setServerNotifications(mapped);
        setServerUnreadCount(Number(response.data?.unreadCount ?? mapped.filter(item => !item.isRead).length));
      } catch {
        // Preserve the last successful snapshot when the device is temporarily offline.
      } finally {
        notificationRequestInFlightRef.current = false;
      }
    };

    void refreshNotifications(true);
    const pollTimer = window.setInterval(() => {
      if (navigator.onLine && document.visibilityState !== 'hidden') {
        void refreshNotifications(false);
      }
    }, 20000);
    const handleOnline = () => void refreshNotifications(false);
    const handleFocus = () => {
      if (document.visibilityState !== 'hidden') void refreshNotifications(false);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refreshNotifications(false);
    };
    const handleNativePush = () => void refreshNotifications(true);
    const handleSyncDelta = () => void refreshNotifications(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('teqverse_notification_received', handleNativePush);
    window.addEventListener('teqverse_cloud_delta_received', handleSyncDelta);

    return () => {
      isMounted = false;
      window.clearInterval(pollTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('teqverse_notification_received', handleNativePush);
      window.removeEventListener('teqverse_cloud_delta_received', handleSyncDelta);
    };
  }, []);

  useEffect(() => {
    if (!isOpen || !apiClient.getToken()) return;
    apiClient.get<{ success?: boolean; preferences?: typeof prefs }>('/api/v1/notifications/preferences')
      .then(res => {
        if (res.status === 200 && res.data?.preferences) {
          setPrefs(prev => ({ ...prev, ...res.data!.preferences }));
        }
      })
      .catch(() => {});
  }, [isOpen]);

  const handleTogglePreference = async (key: keyof typeof prefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    setPrefsSaving(true);
    try {
      await apiClient.put('/api/v1/notifications/preferences', { preferences: next });
    } catch {
      // Keep local preference state if offline
    } finally {
      setPrefsSaving(false);
    }
  };

  // This bell displays only persisted, authenticated backend notifications.
  // No sample fee, event, inventory or meeting alerts are generated on the client.
  const allAlerts = serverNotifications;
  const activeAlerts = serverNotifications;
  const unreadCount = serverUnreadCount;

  const displayedAlerts = useMemo(() => {
    if (activeFilter === 'all') return activeAlerts;
    return activeAlerts.filter(alert => alert.category === activeFilter);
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

  const handleMarkAllRead = async () => {
    if (serverNotifications.length === 0) return;
    
    const response = await apiClient.put('/api/v1/notifications/mark-all-read', {});
    if (response.status && response.status < 300) {
      setServerNotifications(current => current.map(item => ({ ...item, isRead: true })));
      setServerUnreadCount(0);
    }
  };
  const handleItemAction = async (alert: AlertItem) => {
    if (alert.isServerNotification && !alert.isRead) {
      
      const response = await apiClient.put(`/api/v1/notifications/${encodeURIComponent(alert.id)}/read`, {});
      if (response.status && response.status < 300) {
        setServerNotifications(current => current.map(item =>
          item.id === alert.id ? { ...item, isRead: true } : item
        ));
        setServerUnreadCount(current => Math.max(0, current - 1));
      }
    }
    setIsOpen(false);

    if (alert.category === 'meetings') {
      const data = alert.dataPayload || {};
      const meetingId = String(data.meetingId || '');
      const inviteToken = String(data.inviteToken || '');
      const inviteUrl = String(data.inviteUrl || alert.actionUrl || '');
      if (meetingId && inviteToken && inviteUrl) {
        try {
          const target = new URL(inviteUrl, window.location.origin);
          if (target.origin === window.location.origin) {
            window.history.replaceState({}, '', `${target.pathname}${target.search}${target.hash}`);
          }
        } catch {}
      }
      if (onNavigate) onNavigate('meetings');
      if (meetingId && inviteToken) {
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent('teqverse_open_meeting_invite', {
            detail: { meetingId, inviteToken, inviteUrl }
          }));
        }, 180);
      }
      return;
    }

    if (onNavigate) {
      onNavigate(alert.targetTab);
    }
  };
  const handleEnableBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    const permission = await Notification.requestPermission();
    setBrowserNotificationPermission(permission);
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
      case 'meetings':
        return <Video className="w-4 h-4 text-emerald-500" />;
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
      case 'meetings':
        return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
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
                  Real account notifications · synced from the backend every 5 seconds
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
              {typeof Notification !== 'undefined' && browserNotificationPermission === 'default' && !Boolean((window as any).Capacitor?.isNativePlatform?.()) && (
                <button
                  type="button"
                  onClick={() => void handleEnableBrowserNotifications()}
                  className="text-[10px] font-bold px-2 py-1 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-slate-800"
                  title="Enable desktop and browser notifications"
                >
                  Enable alerts
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPrefs(prev => !prev)}
                className={`text-[10px] font-bold px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                  showPrefs
                    ? 'bg-sky-500/20 text-sky-400'
                    : isDark
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
                title="Notification preferences"
              >
                Prefs
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {showPrefs && (
            <div className={`mb-3 p-3 rounded-xl border text-[11px] space-y-2 ${
              isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}>
              <div className="flex items-center justify-between font-bold">
                <span>Notification Preferences</span>
                {prefsSaving && <span className="text-[10px] text-sky-400">Saving…</span>}
              </div>
              {([
                { key: 'pushEnabled', label: 'Mobile & Push Alerts' },
                { key: 'attendanceAlerts', label: 'Attendance Alerts' },
                { key: 'feeAlerts', label: 'Fee Receipts & Dues' },
                { key: 'examAlerts', label: 'Exam & Result Updates' },
                { key: 'eventAnnouncements', label: 'Circulars & Events' },
                { key: 'meetingInvites', label: 'Meeting Invites' }
              ] as const).map(item => (
                <label key={item.key} className="flex items-center justify-between cursor-pointer">
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={prefs[item.key]}
                    onChange={() => void handleTogglePreference(item.key)}
                    className="rounded border-slate-600 text-sky-500 focus:ring-sky-500"
                  />
                </label>
              ))}
            </div>
          )}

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
            <button
              type="button"
              onClick={() => setActiveFilter('meetings')}
              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer shrink-0 flex items-center gap-1 ${
                activeFilter === 'meetings'
                  ? 'bg-emerald-600 text-white font-extrabold shadow-xs'
                  : isDark
                  ? 'bg-slate-900 text-emerald-400 hover:bg-slate-800'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              <Video className="w-3 h-3" />
              <span>Meetings</span>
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
                  No backend notifications are available in this category yet. New account notifications sync automatically while online.
                </p>
              </div>
            ) : (
              displayedAlerts.map(alert => {
                const isRead = Boolean(alert.isRead);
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
                        {alert.pushStatus && (
                          <p className={`mt-1 text-[9px] font-bold uppercase tracking-wide ${
                            alert.pushStatus === 'SENT'
                              ? 'text-emerald-500'
                              : alert.pushStatus === 'NO_DEVICE'
                                ? 'text-amber-500'
                                : alert.pushStatus === 'PENDING'
                                  ? 'text-slate-500'
                                  : 'text-rose-400'
                          }`}>
                            Android push: {alert.pushStatus.replace(/_/g, ' ')}
                          </p>
                        )}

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
            <span className="font-mono text-[10px]">Online · 5s refresh</span>
          </div>
        </div>
      )}
    </div>
  );
};
