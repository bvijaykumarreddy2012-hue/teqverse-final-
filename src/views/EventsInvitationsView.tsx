import React, { useState, useRef } from 'react';
import {
  Calendar,
  Send,
  Printer,
  Sparkles,
  MapPin,
  Clock,
  UserCheck,
  CheckCircle2,
  Plus,
  Trash2,
  Edit2,
  Download,
  Image as ImageIcon,
  Loader2,
  X,
  Layers
} from 'lucide-react';
import { SchoolEvent, SchoolStoreData } from '../types';
import { exportElementToPdf, safeHtml2Canvas } from '../utils/pdfExport';
import { useTheme } from '../context/ThemeContext';

interface EventsInvitationsViewProps {
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

const INVITATION_TEMPLATES = [
  'Annual Day',
  'Sports Day',
  'Parent Meeting',
  'Teacher Meeting',
  'School Anniversary',
  'Independence Day',
  'Republic Day',
  'Children\'s Day',
  'Teachers\' Day',
  'Diwali Celebration',
  'Dasara Festival',
  'Sankranti Utsav',
  'Christmas Gala',
  'Ugadi Celebrations',
  'School Function',
  'Prize Distribution',
  'Graduation / Valedictory',
  'Custom Special Event'
];

export const EventsInvitationsView: React.FC<EventsInvitationsViewProps> = ({ store, onUpdateStore }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const cardRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<'designer' | 'eventsList'>('designer');

  // Invitation Card Customizer State
  const [selectedTemplate, setSelectedTemplate] = useState('Annual Day');
  const [eventTitle, setEventTitle] = useState('14th Grand Annual Day Celebration 2026');
  const [eventDate, setEventDate] = useState('Friday, 18th December 2026');
  const [eventTime, setEventTime] = useState('04:30 PM Onwards');
  const [eventVenue, setEventVenue] = useState('TEQVERSE Open Air Amphitheatre, Bengaluru');
  const [chiefGuest, setChiefGuest] = useState('Prof. C. N. Narayana Swamy (Vice Chancellor, VTU)');
  const [invitationMessage, setInvitationMessage] = useState(
    'The Management, Principal, Staff, and Students cordially invite you with your family to grace the auspicious occasion of our 14th Grand Annual Day & Cultural Extravaganza.'
  );

  // Export State
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingImage, setIsExportingImage] = useState(false);

  // New Event Modal State
  const [isAddEventModalOpen, setIsAddEventModalOpen] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventCategory, setNewEventCategory] = useState<SchoolEvent['category']>('Annual Day');
  const [newEventDate, setNewEventDate] = useState(new Date().toISOString().split('T')[0]);
  const [newEventTime, setNewEventTime] = useState('10:00 AM');
  const [newEventVenue, setNewEventVenue] = useState('Main School Auditorium');
  const [newEventDesc, setNewEventDesc] = useState('');
  const [newEventChiefGuest, setNewEventChiefGuest] = useState('');

  // Handle Export to PDF
  const handleExportPdf = async () => {
    if (!cardRef.current) return;
    setIsExportingPdf(true);
    try {
      const fileName = `Invitation_${eventTitle.replace(/[^a-zA-Z0-9]/g, '_')}`;
      await exportElementToPdf(cardRef.current, fileName, {
        format: 'a4',
        orientation: 'portrait',
        marginMm: 8,
        scale: 2.5
      });
    } catch (err) {
      console.error('Error exporting invitation PDF:', err);
      alert('Unable to generate PDF directly. You can use the Print button to save as PDF.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Handle Export to JPEG / PNG
  const handleExportImage = async (format: 'jpeg' | 'png' = 'jpeg') => {
    if (!cardRef.current) return;
    setIsExportingImage(true);
    try {
      const canvas = await safeHtml2Canvas(cardRef.current, {
        scale: 2.5,
        useCORS: true,
        backgroundColor: '#ffffff'
      });
      const imgData = canvas.toDataURL(format === 'jpeg' ? 'image/jpeg' : 'image/png', 0.95);
      const link = document.createElement('a');
      link.href = imgData;
      link.download = `Invitation_${eventTitle.replace(/[^a-zA-Z0-9]/g, '_')}.${format}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Error exporting invitation image:', err);
      alert('Unable to export image directly. You can use the Print or Download PDF option.');
    } finally {
      setIsExportingImage(false);
    }
  };

  // Create new event and save to store.events
  const handleCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle.trim()) return;

    const newEvent: SchoolEvent = {
      id: `evt-${Date.now()}`,
      title: newEventTitle.trim(),
      category: newEventCategory,
      date: newEventDate,
      time: newEventTime,
      venue: newEventVenue,
      description: newEventDesc || 'School Event & Cultural Program',
      chiefGuest: newEventChiefGuest || undefined,
      programSchedule: [{ time: newEventTime, activity: 'Inauguration & Welcome Address' }],
      targetAudience: 'Students, Parents & Faculty'
    };

    if (onUpdateStore) {
      onUpdateStore(prev => ({
        ...prev,
        events: [newEvent, ...prev.events]
      }));
    }

    // Also populate invitation designer with this event
    setEventTitle(newEvent.title);
    setEventDate(newEvent.date);
    setEventTime(newEvent.time);
    setEventVenue(newEvent.venue);
    setChiefGuest(newEvent.chiefGuest || '');
    setInvitationMessage(newEvent.description);

    setIsAddEventModalOpen(false);
    setActiveTab('designer');
  };

  // Delete event from store.events
  const handleDeleteEvent = (eventId: string) => {
    if (!onUpdateStore) return;
    if (window.confirm('Are you sure you want to remove this event from the school calendar?')) {
      onUpdateStore(prev => ({
        ...prev,
        events: prev.events.filter(e => e.id !== eventId)
      }));
    }
  };

  // Load event into designer
  const handleLoadEventToDesigner = (evt: SchoolEvent) => {
    setEventTitle(evt.title);
    setEventDate(evt.date);
    setEventTime(evt.time);
    setEventVenue(evt.venue);
    setChiefGuest(evt.chiefGuest || '');
    setInvitationMessage(evt.description);
    setActiveTab('designer');
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border p-5 rounded-2xl transition-colors print:hidden ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900 shadow-xs'
        }`}
      >
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Send className="w-5 h-5 text-sky-500" />
            Events Calendar & Official Invitation Card Studio
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Manage institutional events, customize 18-theme invitation cards, and export in vector PDF, JPEG, or laser print formats.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* View Mode Toggle */}
          <div className="flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <button
              onClick={() => setActiveTab('designer')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeTab === 'designer'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Invitation Designer
            </button>
            <button
              onClick={() => setActiveTab('eventsList')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'eventsList'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-sky-500" />
              <span>Events Registry ({store.events.length})</span>
            </button>
          </div>

          {/* Add Event Button */}
          <button
            onClick={() => {
              setNewEventTitle(`${selectedTemplate} 2026`);
              setIsAddEventModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            Add Event
          </button>
        </div>
      </div>

      {/* TAB 1: INVITATION DESIGNER */}
      {activeTab === 'designer' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Form: Customizer Controls */}
          <div
            className={`border p-5 rounded-2xl space-y-4 text-xs print:hidden ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2 text-sky-600 dark:text-sky-400">
                <Sparkles className="w-4 h-4" />
                Invitation Settings & Typography
              </h3>
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                Select Preset Theme (18 Handcrafted Templates)
              </label>
              <select
                value={selectedTemplate}
                onChange={e => {
                  setSelectedTemplate(e.target.value);
                  setEventTitle(`${e.target.value} Celebration 2026`);
                }}
                className={`w-full border rounded-lg px-3 py-2 font-medium outline-none cursor-pointer ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              >
                {INVITATION_TEMPLATES.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Event Header Title *</label>
              <input
                type="text"
                value={eventTitle}
                onChange={e => setEventTitle(e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 font-semibold outline-none ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Date</label>
                <input
                  type="text"
                  value={eventDate}
                  onChange={e => setEventDate(e.target.value)}
                  className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Time</label>
                <input
                  type="text"
                  value={eventTime}
                  onChange={e => setEventTime(e.target.value)}
                  className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Venue Location</label>
              <input
                type="text"
                value={eventVenue}
                onChange={e => setEventVenue(e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 outline-none ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Distinguished Chief Guest</label>
              <input
                type="text"
                value={chiefGuest}
                onChange={e => setChiefGuest(e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 outline-none ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Invitation Salutation Text</label>
              <textarea
                rows={3}
                value={invitationMessage}
                onChange={e => setInvitationMessage(e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 outline-none leading-relaxed ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>

            {/* Export Action Buttons */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                Export Options (PDF, JPEG, Print):
              </span>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={isExportingPdf}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {isExportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>Export PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleExportImage('jpeg')}
                  disabled={isExportingImage}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {isExportingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
                  <span>Export JPEG</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => window.print()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Official Card</span>
              </button>
            </div>
          </div>

          {/* Right Live Invitation Card Preview */}
          <div className="lg:col-span-2 flex items-center justify-center p-2 sm:p-4">
            <div
              ref={cardRef}
              id="official-invitation-card"
              className="bg-white text-slate-900 rounded-3xl p-8 sm:p-12 w-full max-w-xl border-4 border-amber-500 shadow-2xl relative overflow-hidden flex flex-col justify-between print:border-none print:shadow-none print:m-0 print:p-0"
            >
              {/* Ornamental Corners */}
              <div className="absolute top-2 left-2 text-amber-500 text-lg opacity-40">✦</div>
              <div className="absolute top-2 right-2 text-amber-500 text-lg opacity-40">✦</div>
              <div className="absolute bottom-2 left-2 text-amber-500 text-lg opacity-40">✦</div>
              <div className="absolute bottom-2 right-2 text-amber-500 text-lg opacity-40">✦</div>

              {/* Header */}
              <div className="text-center border-b border-amber-300 pb-5 mb-6">
                <div className="inline-block px-3 py-1 bg-amber-100 text-amber-900 font-extrabold text-[10px] rounded-full uppercase tracking-wider mb-2">
                  Cordially Invites You
                </div>
                <h2 className="text-2xl font-black font-['Outfit'] text-slate-950 tracking-tight uppercase">
                  {store.profile.name}
                </h2>
                <p className="text-xs text-slate-600 font-medium mt-1">
                  {store.profile.address}, {store.profile.city} • Affiliation: {store.profile.affiliationNo}
                </p>
              </div>

              {/* Body */}
              <div className="text-center space-y-5 my-auto">
                <p className="text-xs text-slate-700 italic leading-relaxed px-4">
                  "{invitationMessage}"
                </p>

                <div>
                  <span className="text-[10px] uppercase font-bold text-amber-700 tracking-wider block mb-1">
                    Occasion of
                  </span>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-950 font-['Outfit'] tracking-tight">
                    {eventTitle}
                  </h3>
                </div>

                {chiefGuest && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 max-w-md mx-auto">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block mb-0.5">
                      Chief Guest of Honour:
                    </span>
                    <span className="font-extrabold text-xs text-slate-900">{chiefGuest}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 text-xs bg-amber-50/60 p-4 rounded-xl border border-amber-200 text-left">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Date & Time</span>
                    <span className="font-bold text-slate-900">{eventDate}</span>
                    <div className="text-[11px] text-slate-700">{eventTime}</div>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Venue</span>
                    <span className="font-semibold text-slate-900">{eventVenue}</span>
                  </div>
                </div>
              </div>

              {/* Footer RSVP */}
              <div className="flex items-end justify-between border-t border-amber-300 pt-5 mt-6 text-xs text-slate-700">
                <div>
                  <span className="font-bold text-[10px] text-slate-500 uppercase block">R.S.V.P:</span>
                  <span className="font-semibold text-slate-800">{store.profile.phone}</span>
                  <div className="text-[10px] text-slate-500">{store.profile.email}</div>
                </div>

                <div className="text-center">
                  <span className="font-bold text-sm text-slate-950 block">
                    {store.profile.principalName}
                  </span>
                  <span className="text-[10px] text-slate-500 font-semibold">Principal & Staff Council</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EVENTS REGISTRY LIST */}
      {activeTab === 'eventsList' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {store.events.length === 0 ? (
              <div className="col-span-3 text-center py-12 text-slate-400 text-xs">
                No events recorded. Click "Add Event" to create one.
              </div>
            ) : (
              store.events.map(evt => (
                <div
                  key={evt.id}
                  className={`border rounded-2xl p-5 flex flex-col justify-between hover:border-sky-500/40 transition-all ${
                    isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                        {evt.category}
                      </span>
                      <button
                        onClick={() => handleDeleteEvent(evt.id)}
                        className="text-slate-400 hover:text-rose-500 cursor-pointer transition-colors p-1"
                        title="Delete event"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <h3 className="font-bold text-base text-slate-900 dark:text-white font-['Outfit'] mb-2">
                      {evt.title}
                    </h3>

                    <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        <span>{evt.date} • {evt.time}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="truncate">{evt.venue}</span>
                      </div>
                      {evt.chiefGuest && (
                        <div className="flex items-center gap-2">
                          <UserCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span className="truncate">{evt.chiefGuest}</span>
                        </div>
                      )}
                    </div>

                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {evt.description}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                    <button
                      onClick={() => handleLoadEventToDesigner(evt)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-700 dark:text-slate-200 text-xs font-semibold cursor-pointer border border-sky-200 dark:border-slate-700 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-sky-500" />
                      <span>Open in Card Studio</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ADD EVENT MODAL */}
      {isAddEventModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-sky-500" />
                <h3 className="text-base font-bold">Create School Event & Invitation</h3>
              </div>
              <button
                onClick={() => setIsAddEventModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateEvent} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Event Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 15th Annual Sports Day Meet 2026"
                  value={newEventTitle}
                  onChange={e => setNewEventTitle(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none font-medium ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Category *</label>
                  <select
                    value={newEventCategory}
                    onChange={e => setNewEventCategory(e.target.value as any)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none cursor-pointer ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="Annual Day">Annual Day</option>
                    <option value="Sports Day">Sports Day</option>
                    <option value="Festival">Festival Celebration</option>
                    <option value="Cultural">Cultural Gala</option>
                    <option value="National Day">National Day</option>
                    <option value="Academic">Academic Science Exhibition</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Chief Guest</label>
                  <input
                    type="text"
                    placeholder="e.g. Dr. K. Radhakrishnan"
                    value={newEventChiefGuest}
                    onChange={e => setNewEventChiefGuest(e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Event Date *</label>
                  <input
                    type="date"
                    required
                    value={newEventDate}
                    onChange={e => setNewEventDate(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none font-mono ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Event Time *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 09:30 AM Onwards"
                    value={newEventTime}
                    onChange={e => setNewEventTime(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Venue Location *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Main Campus Grounds"
                  value={newEventVenue}
                  onChange={e => setNewEventVenue(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">Description / Message</label>
                <textarea
                  rows={3}
                  placeholder="Official invitation description..."
                  value={newEventDesc}
                  onChange={e => setNewEventDesc(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddEventModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                >
                  Save & Design Card
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
