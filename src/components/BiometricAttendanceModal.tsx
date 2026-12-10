import React, { useState, useEffect, useRef } from 'react';
import {
  Fingerprint,
  Usb,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Users,
  UserCheck,
  User,
  Shield,
  Activity,
  Volume2,
  VolumeX,
  Play,
  Square,
  Search,
  Filter,
  Download,
  FileSpreadsheet,
  Printer,
  X,
  ChevronDown,
  Sparkles,
  ArrowRight,
  RefreshCw,
  Cpu,
  Layers,
  Check,
  AlertCircle,
  Zap,
  Key
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  SchoolStoreData,
  Student,
  TeacherStaff,
  AttendanceRecord,
  RawBiometricPunch,
  ProcessedDailyAttendance,
  StaffAttendanceRecord
} from '../types';
import {
  biometricService,
  KNOWN_USB_SCANNERS,
  UsbDeviceProfile,
  BiometricScanResult
} from '../services/biometricScannerService';
import { biometricSound } from '../utils/audioChimes';
import { useTheme } from '../context/ThemeContext';

interface BiometricAttendanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  initialMode?: 'UNIFIED' | 'STUDENTS' | 'STAFF';
}

export const BiometricAttendanceModal: React.FC<BiometricAttendanceModalProps> = ({
  isOpen,
  onClose,
  store,
  onUpdateStore,
  initialMode = 'UNIFIED'
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<'kiosk' | 'enrollment' | 'logs'>('kiosk');
  const [gateMode, setGateMode] = useState<'UNIFIED' | 'STUDENTS' | 'STAFF'>(initialMode);
  const [activeScanner, setActiveScanner] = useState<UsbDeviceProfile>(() => biometricService.getActiveDevice());
  const [isScanningAnimation, setIsScanningAnimation] = useState(false);
  const [isContinuousMode, setIsContinuousMode] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [lastScanResult, setLastScanResult] = useState<BiometricScanResult | null>(null);
  const [manualSearchQuery, setManualSearchQuery] = useState('');
  const [deviceNotice, setDeviceNotice] = useState<string | null>(null);

  // Enrollment state
  const [enrollmentTarget, setEnrollmentTarget] = useState<{
    type: 'STUDENT' | 'STAFF';
    student?: Student;
    staff?: TeacherStaff;
  } | null>(null);
  const [enrollmentStep, setEnrollmentStep] = useState<1 | 2 | 3>(1);
  const [selectedFinger, setSelectedFinger] = useState('Right Index');
  const [enrollmentQuality, setEnrollmentQuality] = useState<number>(0);
  const [isEnrollingCapture, setIsEnrollingCapture] = useState(false);

  // Search filter for enrollment tab
  const [enrollFilterType, setEnrollFilterType] = useState<'ALL' | 'STUDENT' | 'STAFF'>('ALL');
  const [enrollFilterStatus, setEnrollFilterStatus] = useState<'ALL' | 'ENROLLED' | 'PENDING'>('ALL');
  const [enrollSearch, setEnrollSearch] = useState('');

  // Auto scan interval reference
  const continuousTimerRef = useRef<any>(null);

  const todayStr = new Date().toISOString().split('T')[0];

  // Load today's raw biometric punches
  const todayPunches = (store.rawBiometricPunches || []).filter(p =>
    p.timestamp.startsWith(todayStr)
  );

  // Auto-stop continuous simulation when modal closes
  useEffect(() => {
    if (!isOpen) {
      if (continuousTimerRef.current) clearInterval(continuousTimerRef.current);
      setIsContinuousMode(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Execute actual attendance recording in SchoolStoreData
  const recordAttendanceFromScan = (result: BiometricScanResult) => {
    if (!result.success) {
      if (soundEnabled) {
        if (result.isDuplicatePunch) {
          biometricSound.playDuplicateNotice();
        } else {
          biometricSound.playError();
        }
      }
      return;
    }

    if (soundEnabled) {
      biometricSound.playSuccess();
    }

    const punchTimeFormatted = new Date(result.timestamp).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });

    onUpdateStore(prev => {
      const next = { ...prev };
      const rawPunches = [...(prev.rawBiometricPunches || [])];

      if (result.userType === 'STUDENT' && result.student) {
        const student = result.student;

        // 1. Add Raw Biometric Punch
        const newPunch: RawBiometricPunch = {
          id: `punch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          deviceId: activeScanner.id,
          deviceLocation: 'Campus Security Main Gate',
          biometricUserId: student.admissionNo,
          studentId: student.id,
          userType: 'STUDENT',
          name: `${student.firstName} ${student.lastName}`,
          roleOrClass: `${student.classGrade} - ${student.section}`,
          timestamp: result.timestamp,
          punchType: 'IN',
          verificationMode: 'FINGERPRINT',
          qualityScore: result.qualityScore,
          matchScore: result.matchConfidence,
          syncTimestamp: new Date().toISOString()
        };
        rawPunches.unshift(newPunch);
        next.rawBiometricPunches = rawPunches;

        // 2. Update Student Attendance Records
        const attRecords = [...(prev.attendanceRecords || [])];
        const existingRecordIndex = attRecords.findIndex(
          r => r.date === todayStr && r.studentId === student.id
        );

        const newRecord: AttendanceRecord = {
          id: `att-${Date.now()}-${student.id}`,
          date: todayStr,
          studentId: student.id,
          studentName: `${student.firstName} ${student.lastName}`,
          rollNo: student.rollNo || '',
          classGrade: student.classGrade,
          section: student.section,
          status: 'Present',
          punchTime: punchTimeFormatted,
          verificationMode: 'BIOMETRIC_USB',
          biometricQuality: result.qualityScore,
          remarks: `USB Scanner (${activeScanner.brand} ${activeScanner.model}) - Match: ${result.matchConfidence}%`
        };

        if (existingRecordIndex >= 0) {
          attRecords[existingRecordIndex] = {
            ...attRecords[existingRecordIndex],
            status: 'Present',
            punchTime: punchTimeFormatted,
            verificationMode: 'BIOMETRIC_USB'
          };
        } else {
          attRecords.push(newRecord);
        }
        next.attendanceRecords = attRecords;
      } else if (result.userType === 'STAFF' && result.staff) {
        const staff = result.staff;
        const currentStaffAtt = [...(prev.staffAttendance || [])];
        const existingStaffAttIdx = currentStaffAtt.findIndex(
          sa => sa.date === todayStr && sa.staffId === staff.id
        );

        const isClockOut = existingStaffAttIdx >= 0 && !!currentStaffAtt[existingStaffAttIdx].checkIn;
        const punchType: 'IN' | 'OUT' = isClockOut ? 'OUT' : 'IN';

        // 1. Add Raw Punch
        const newPunch: RawBiometricPunch = {
          id: `punch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          deviceId: activeScanner.id,
          deviceLocation: 'Administrative Office Scanner',
          biometricUserId: staff.empId,
          staffId: staff.id,
          userType: 'STAFF',
          name: staff.name,
          roleOrClass: `${staff.designation} (${staff.department})`,
          timestamp: result.timestamp,
          punchType,
          verificationMode: 'FINGERPRINT',
          qualityScore: result.qualityScore,
          matchScore: result.matchConfidence,
          syncTimestamp: new Date().toISOString()
        };
        rawPunches.unshift(newPunch);
        next.rawBiometricPunches = rawPunches;

        // 2. Update staff attendance record
        if (existingStaffAttIdx >= 0) {
          currentStaffAtt[existingStaffAttIdx] = {
            ...currentStaffAtt[existingStaffAttIdx],
            status: 'Present',
            checkOut: punchType === 'OUT' ? punchTimeFormatted : currentStaffAtt[existingStaffAttIdx].checkOut,
            remarks: `Biometric Punch (${punchType}) at ${punchTimeFormatted}`
          };
        } else {
          const newStaffRecord: StaffAttendanceRecord = {
            id: `sa-${Date.now()}-${staff.id}`,
            date: todayStr,
            staffId: staff.id,
            empId: staff.empId,
            staffName: staff.name,
            department: staff.department,
            role: staff.role,
            status: 'Present',
            checkIn: punchTimeFormatted,
            remarks: `USB Fingerprint Check-in`
          };
          currentStaffAtt.push(newStaffRecord);
        }
        next.staffAttendance = currentStaffAtt;
      }

      return next;
    });
  };

  // Trigger a scan touch
  const handleTriggerTouch = (
    person: { type: 'STUDENT'; student: Student } | { type: 'STAFF'; staff: TeacherStaff }
  ) => {
    setIsScanningAnimation(true);
    setTimeout(() => {
      setIsScanningAnimation(false);
      const res = biometricService.processScan(person);
      setLastScanResult(res);
      recordAttendanceFromScan(res);
    }, 450);
  };

  // Trigger continuous simulation of gate traffic
  const toggleContinuousMode = () => {
    if (isContinuousMode) {
      if (continuousTimerRef.current) clearInterval(continuousTimerRef.current);
      setIsContinuousMode(false);
    } else {
      setIsContinuousMode(true);
      // Pick random person and simulate punch every 3.5 seconds
      continuousTimerRef.current = setInterval(() => {
        const pool: ({ type: 'STUDENT'; student: Student } | { type: 'STAFF'; staff: TeacherStaff })[] = [];

        if (gateMode === 'UNIFIED' || gateMode === 'STUDENTS') {
          store.students.filter(s => s.status === 'Active').forEach(s => pool.push({ type: 'STUDENT', student: s }));
        }
        if (gateMode === 'UNIFIED' || gateMode === 'STAFF') {
          store.staff.filter(st => st.status === 'Active').forEach(st => pool.push({ type: 'STAFF', staff: st }));
        }

        if (pool.length > 0) {
          const randomPerson = pool[Math.floor(Math.random() * pool.length)];
          handleTriggerTouch(randomPerson);
        }
      }, 3500);
    }
  };

  // Connect Physical USB Scanner
  const handleConnectUsb = async () => {
    setDeviceNotice('Requesting physical USB fingerprint hardware access...');
    const res = await biometricService.requestPhysicalUsbScanner();
    if (res.connected) {
      setActiveScanner(biometricService.getActiveDevice());
      setDeviceNotice(`Hardware Linked: ${res.deviceName}`);
    } else {
      setDeviceNotice(res.error || 'USB pairing skipped. Running in High-Fidelity USB Emulation mode.');
    }
    setTimeout(() => setDeviceNotice(null), 5000);
  };

  // Switch Active Scanner Profile
  const handleSelectScannerModel = (device: UsbDeviceProfile) => {
    biometricService.setActiveDevice(device);
    setActiveScanner(device);
  };

  // Handle Enrollment Save
  const handleSaveEnrollment = () => {
    if (!enrollmentTarget) return;

    const personName = enrollmentTarget.type === 'STUDENT'
      ? `${enrollmentTarget.student!.firstName} ${enrollmentTarget.student!.lastName}`
      : enrollmentTarget.staff!.name;

    const identifier = enrollmentTarget.type === 'STUDENT'
      ? enrollmentTarget.student!.admissionNo
      : enrollmentTarget.staff!.empId;

    const template = biometricService.generateEnrollmentTemplate(
      personName,
      identifier,
      selectedFinger
    );

    onUpdateStore(prev => {
      const next = { ...prev };
      if (enrollmentTarget.type === 'STUDENT' && enrollmentTarget.student) {
        next.students = prev.students.map(s =>
          s.id === enrollmentTarget.student!.id
            ? {
                ...s,
                biometricEnrolled: true,
                biometricTemplateId: template.templateId,
                biometricFingerIndex: selectedFinger,
                biometricEnrolledAt: new Date().toISOString()
              }
            : s
        );
      } else if (enrollmentTarget.type === 'STAFF' && enrollmentTarget.staff) {
        next.staff = prev.staff.map(st =>
          st.id === enrollmentTarget.staff!.id
            ? {
                ...st,
                biometricEnrolled: true,
                biometricTemplateId: template.templateId,
                biometricFingerIndex: selectedFinger,
                biometricEnrolledAt: new Date().toISOString()
              }
            : st
        );
      }
      return next;
    });

    if (soundEnabled) biometricSound.playSuccess();
    alert(`Fingerprint Successfully Enrolled for ${personName} (${selectedFinger})! Quality Score: ${template.quality}%.`);
    setEnrollmentTarget(null);
    setEnrollmentStep(1);
  };

  // Export Today's Biometric Log to Excel
  const handleExportTodayLogExcel = () => {
    if (todayPunches.length === 0) {
      alert('No biometric punches recorded today yet.');
      return;
    }

    const rows = todayPunches.map(p => ({
      'Log ID': p.id,
      'Timestamp': new Date(p.timestamp).toLocaleString(),
      'User Type': p.userType || 'STUDENT',
      'Name': p.name || 'Scholar',
      'Admission / Emp ID': p.biometricUserId,
      'Class / Department': p.roleOrClass || '',
      'Punch Type': p.punchType,
      'Verification Mode': p.verificationMode,
      'Quality Score (NFIQ)': p.qualityScore != null ? `${p.qualityScore}%` : '—',
      'Match Score': p.matchScore != null ? `${p.matchScore}%` : '—',
      'Scanner Device': p.deviceId
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Biometric Logs');
    XLSX.writeFile(wb, `TEQVERSE_Biometric_Punches_${todayStr}.xlsx`);
  };

  // Candidates for manual scanning dropdown
  const filteredCandidates = [
    ...(gateMode === 'UNIFIED' || gateMode === 'STUDENTS'
      ? store.students
          .filter(s => s.status === 'Active')
          .map(s => ({
            type: 'STUDENT' as const,
            id: s.id,
            name: `${s.firstName} ${s.lastName}`,
            subtext: `${s.admissionNo} • ${s.classGrade}-${s.section}`,
            student: s,
            photoUrl: s.photoUrl,
            enrolled: !!s.biometricEnrolled
          }))
      : []),
    ...(gateMode === 'UNIFIED' || gateMode === 'STAFF'
      ? store.staff
          .filter(st => st.status === 'Active')
          .map(st => ({
            type: 'STAFF' as const,
            id: st.id,
            name: st.name,
            subtext: `${st.empId} • ${st.designation}`,
            staff: st,
            photoUrl: st.photoUrl,
            enrolled: !!st.biometricEnrolled
          }))
      : [])
  ].filter(c =>
    !manualSearchQuery ||
    c.name.toLowerCase().includes(manualSearchQuery.toLowerCase()) ||
    c.subtext.toLowerCase().includes(manualSearchQuery.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
      <div
        className={`w-full max-w-5xl max-h-[92vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden transition-colors ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Top Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap bg-gradient-to-r from-teal-500/10 via-sky-500/5 to-emerald-500/10">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white shadow-lg shadow-teal-500/25">
              <Fingerprint className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black tracking-tight flex items-center gap-2">
                  <span>Biometric USB Fingerprint Attendance</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    Live Optical Sensor
                  </span>
                </h2>
              </div>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Hardware interfacing for external USB scanners (Mantra, SecuGen, Morpho, DigitalPersona) with auto student &amp; staff verification.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Audio Toggle */}
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`p-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                soundEnabled
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400'
              }`}
              title={soundEnabled ? 'Biometric audio chimes active' : 'Muted'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Pair Physical USB */}
            <button
              onClick={handleConnectUsb}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold shadow-xs cursor-pointer border border-slate-700 transition-all"
              title="Pair physical USB fingerprint hardware via WebUSB"
            >
              <Usb className="w-3.5 h-3.5 text-sky-400" />
              <span>Link Physical USB</span>
            </button>

            {/* Close Button */}
            <button
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Device Status & Sub-Navigation Bar */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap bg-slate-50 dark:bg-slate-950/60 text-xs">
          {/* Active Hardware Profile Selector */}
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
              Scanner:
            </span>
            <div className="relative">
              <select
                value={activeScanner.id}
                onChange={e => {
                  const match = KNOWN_USB_SCANNERS.find(s => s.id === e.target.value);
                  if (match) handleSelectScannerModel(match);
                }}
                className={`py-1 pl-2.5 pr-8 rounded-lg border font-bold text-xs bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 cursor-pointer text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-teal-500 outline-none`}
              >
                {KNOWN_USB_SCANNERS.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.brand} {s.model} ({s.resolutionDpi} DPI)
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-bold text-[11px]">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
              <span>READY (500 DPI Optical)</span>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl">
            <button
              onClick={() => setActiveTab('kiosk')}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'kiosk'
                  ? 'bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Scanner Kiosk</span>
            </button>
            <button
              onClick={() => setActiveTab('enrollment')}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'enrollment'
                  ? 'bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Key className="w-3.5 h-3.5" />
              <span>Enrollment Desk</span>
            </button>
            <button
              onClick={() => setActiveTab('logs')}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'logs'
                  ? 'bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Today&apos;s Punches ({todayPunches.length})</span>
            </button>
          </div>
        </div>

        {/* Notice Banner */}
        {deviceNotice && (
          <div className="px-5 py-2.5 bg-sky-500/10 border-b border-sky-500/20 text-sky-700 dark:text-sky-300 text-xs flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-500" />
            <span>{deviceNotice}</span>
          </div>
        )}

        {/* Main Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* TAB 1: SCANNER KIOSK */}
          {activeTab === 'kiosk' && (
            <div className="space-y-6">
              {/* Gate Mode Controls */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Target Gate Mode:
                  </span>
                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold">
                    <button
                      onClick={() => setGateMode('UNIFIED')}
                      className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                        gateMode === 'UNIFIED'
                          ? 'bg-teal-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Campus Main Gate (All)
                    </button>
                    <button
                      onClick={() => setGateMode('STUDENTS')}
                      className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                        gateMode === 'STUDENTS'
                          ? 'bg-teal-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Students Gate
                    </button>
                    <button
                      onClick={() => setGateMode('STAFF')}
                      className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                        gateMode === 'STAFF'
                          ? 'bg-teal-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Staff Office (Clock-In/Out)
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={toggleContinuousMode}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                      isContinuousMode
                        ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-600/20'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20'
                    }`}
                  >
                    {isContinuousMode ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isContinuousMode ? 'Stop Gate Simulator' : 'Auto-Simulate Gate Traffic'}</span>
                  </button>
                </div>
              </div>

              {/* Core Scanner Display: Optical Prism + Real-time Card */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* Left Prism Visualizer (5 cols) */}
                <div
                  className={`lg:col-span-5 rounded-3xl p-6 flex flex-col items-center justify-center text-center relative overflow-hidden border ${
                    isDark
                      ? 'bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 border-slate-800'
                      : 'bg-gradient-to-b from-slate-900 via-slate-800 to-slate-950 text-white border-slate-700 shadow-xl'
                  }`}
                >
                  {/* Glowing Scanner Background */}
                  <div className="absolute inset-0 bg-radial from-teal-500/10 via-transparent to-transparent pointer-events-none" />

                  {/* Optical Platen Housing */}
                  <div className="relative mb-5">
                    {/* Outer Sensor Ring */}
                    <div
                      className={`w-44 h-52 rounded-4xl p-2 border-2 transition-all duration-300 flex items-center justify-center ${
                        isScanningAnimation
                          ? 'border-amber-400 shadow-2xl shadow-amber-400/40 bg-amber-950/20'
                          : lastScanResult?.success
                          ? 'border-emerald-500 shadow-2xl shadow-emerald-500/30 bg-emerald-950/20'
                          : 'border-teal-500/50 shadow-xl shadow-teal-500/10 bg-slate-900/80'
                      }`}
                    >
                      {/* Glass Prism with Ridges */}
                      <div className="w-full h-full rounded-3xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center relative overflow-hidden">
                        {/* Laser Scan Beam */}
                        <div
                          className={`absolute left-0 right-0 h-1 bg-gradient-to-r from-teal-400 via-emerald-300 to-teal-400 shadow-lg shadow-teal-400/80 transition-all ${
                            isScanningAnimation
                              ? 'top-full animate-bounce duration-300'
                              : 'top-1/2 opacity-30 animate-pulse'
                          }`}
                        />

                        {/* Fingerprint Ridge Graphic */}
                        <Fingerprint
                          className={`w-28 h-28 transition-all duration-300 ${
                            isScanningAnimation
                              ? 'text-amber-400 scale-105 animate-pulse'
                              : lastScanResult?.success
                              ? 'text-emerald-400 scale-100'
                              : 'text-teal-500/80 hover:text-teal-400'
                          }`}
                        />

                        {/* Sensor State Label */}
                        <div className="absolute bottom-2 font-mono text-[9px] uppercase tracking-widest text-teal-400/80 font-bold">
                          {isScanningAnimation
                            ? 'ACQUIRING RIDGES...'
                            : `${activeScanner.resolutionDpi} DPI OPTICAL`}
                        </div>
                      </div>
                    </div>

                    {/* Sensor Indicator LED */}
                    <div className="flex items-center justify-center gap-2 mt-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          isScanningAnimation
                            ? 'bg-amber-400 animate-ping'
                            : lastScanResult?.success
                            ? 'bg-emerald-400'
                            : 'bg-teal-400 animate-pulse'
                        }`}
                      />
                      <span className="text-[11px] font-mono text-slate-300 font-bold uppercase tracking-wider">
                        {isScanningAnimation
                          ? 'PROCESSING RAW MINUTIAE'
                          : 'PLACE FINGER ON SENSOR'}
                      </span>
                    </div>
                  </div>

                  {/* Hardware Telemetry Specs */}
                  <div className="grid grid-cols-3 gap-2 w-full text-center text-slate-300 text-[11px] pt-3 border-t border-slate-800">
                    <div className="bg-slate-900/80 p-2 rounded-xl border border-slate-800/80">
                      <div className="text-[9px] text-slate-400 font-bold uppercase">Hardware</div>
                      <div className="font-bold text-teal-400 truncate">{activeScanner.brand}</div>
                    </div>
                    <div className="bg-slate-900/80 p-2 rounded-xl border border-slate-800/80">
                      <div className="text-[9px] text-slate-400 font-bold uppercase">NFIQ Quality</div>
                      <div className="font-bold text-emerald-400">
                        {lastScanResult?.qualityScore ? `${lastScanResult.qualityScore}%` : '96% (NIST)'}
                      </div>
                    </div>
                    <div className="bg-slate-900/80 p-2 rounded-xl border border-slate-800/80">
                      <div className="text-[9px] text-slate-400 font-bold uppercase">Match Far</div>
                      <div className="font-bold text-sky-400">&lt; 0.0001%</div>
                    </div>
                  </div>
                </div>

                {/* Right Result & Interactive Touch Console (7 cols) */}
                <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
                  {/* Latest Verification Outcome Card */}
                  <div
                    className={`p-5 rounded-3xl border transition-all ${
                      lastScanResult
                        ? lastScanResult.success
                          ? 'bg-emerald-500/10 border-emerald-500/30'
                          : lastScanResult.isDuplicatePunch
                          ? 'bg-amber-500/10 border-amber-500/30'
                          : 'bg-rose-500/10 border-rose-500/30'
                        : isDark
                        ? 'bg-slate-800/50 border-slate-800'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    {lastScanResult ? (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <span
                            className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
                              lastScanResult.success
                                ? 'bg-emerald-600 text-white'
                                : lastScanResult.isDuplicatePunch
                                ? 'bg-amber-600 text-white'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            {lastScanResult.success ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {lastScanResult.userType === 'STUDENT'
                                    ? 'ATTENDANCE LOGGED: PRESENT'
                                    : `STAFF CLOCKED ${lastScanResult.punchAction}`}
                                </span>
                              </>
                            ) : (
                              <>
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>{lastScanResult.duplicateMessage || 'VERIFICATION FAILED'}</span>
                              </>
                            )}
                          </span>

                          <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-teal-500" />
                            {new Date(lastScanResult.timestamp).toLocaleTimeString()}
                          </span>
                        </div>

                        {/* Person Profile Details */}
                        <div className="flex items-center gap-4">
                          <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-slate-500 shadow-sm border border-slate-300 dark:border-slate-600 flex-shrink-0">
                            {lastScanResult.student?.photoUrl || lastScanResult.staff?.photoUrl ? (
                              <img
                                src={lastScanResult.student?.photoUrl || lastScanResult.staff?.photoUrl}
                                alt="Subject"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User className="w-8 h-8 text-slate-400" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <h3 className="text-lg font-black truncate">
                                {lastScanResult.student
                                  ? `${lastScanResult.student.firstName} ${lastScanResult.student.lastName}`
                                  : lastScanResult.staff?.name}
                              </h3>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-500/20 text-teal-600 dark:text-teal-400 font-mono">
                                {lastScanResult.userType}
                              </span>
                            </div>

                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-medium">
                              {lastScanResult.student ? (
                                <>
                                  Class: <span className="font-bold text-slate-700 dark:text-slate-200">{lastScanResult.student.classGrade} - {lastScanResult.student.section}</span> • Roll: <span className="font-mono font-bold">{lastScanResult.student.rollNo}</span> • Adm: <span className="font-mono">{lastScanResult.student.admissionNo}</span>
                                </>
                              ) : (
                                <>
                                  Dept: <span className="font-bold text-slate-700 dark:text-slate-200">{lastScanResult.staff?.department}</span> • Role: <span className="font-medium">{lastScanResult.staff?.designation}</span> • Emp ID: <span className="font-mono font-bold">{lastScanResult.staff?.empId}</span>
                                </>
                              )}
                            </p>

                            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 mt-2 font-mono">
                              <span>Match: <b className="text-emerald-500">{lastScanResult.matchConfidence}%</b></span>
                              <span>Minutiae: <b className="text-sky-500">{lastScanResult.minutiaePoints} pts</b></span>
                              <span>Finger: <b className="text-slate-700 dark:text-slate-300">{lastScanResult.fingerIndex}</b></span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-8 space-y-2">
                        <Fingerprint className="w-10 h-10 mx-auto text-teal-500/50" />
                        <h4 className="font-bold text-sm">Scanner Ready for Touch</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                          Touch physical USB scanner glass, or click any candidate below to simulate a live scholar or staff arrival.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Manual Touch Simulation Candidates List */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Touch Test by Person ({filteredCandidates.length} Active):
                      </label>
                      <span className="text-[10px] text-teal-600 dark:text-teal-400 font-semibold">
                        Instant 1-Click Verification
                      </span>
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                      <input
                        type="text"
                        value={manualSearchQuery}
                        onChange={e => setManualSearchQuery(e.target.value)}
                        placeholder="Type scholar name, roll number, or teacher Emp ID..."
                        className="w-full pl-9 pr-4 py-2 rounded-xl text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-teal-500 outline-none"
                      />
                    </div>

                    <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                      {filteredCandidates.slice(0, 8).map(c => (
                        <div
                          key={c.id}
                          onClick={() => {
                            if (c.type === 'STUDENT' && c.student) {
                              handleTriggerTouch({ type: 'STUDENT', student: c.student });
                            } else if (c.type === 'STAFF' && c.staff) {
                              handleTriggerTouch({ type: 'STAFF', staff: c.staff });
                            }
                          }}
                          className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                            isDark
                              ? 'bg-slate-800/40 hover:bg-slate-800 border-slate-800 hover:border-teal-500/50'
                              : 'bg-white hover:bg-teal-50/50 border-slate-200 hover:border-teal-300 shadow-2xs'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
                              {c.photoUrl ? (
                                <img src={c.photoUrl} alt="" className="w-full h-full object-cover" />
                              ) : (
                                c.name.slice(0, 2).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate flex items-center gap-1.5">
                                <span>{c.name}</span>
                                {c.enrolled ? (
                                  <span className="text-[9px] font-black text-emerald-500 bg-emerald-500/10 px-1 rounded">
                                    ENROLLED
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-bold text-amber-500 bg-amber-500/10 px-1 rounded">
                                    AUTO-MAPPED
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {c.subtext}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-bold text-[11px] cursor-pointer shadow-xs"
                          >
                            <Fingerprint className="w-3 h-3" />
                            <span>Scan</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ENROLLMENT DESK */}
          {activeTab === 'enrollment' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-base font-bold flex items-center gap-2">
                    <Key className="w-4 h-4 text-teal-500" />
                    <span>Biometric Fingerprint Enrollment Subsystem</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Register optical biometric minutiae templates for students and faculty.
                  </p>
                </div>

                {/* Filters */}
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={enrollFilterType}
                    onChange={e => setEnrollFilterType(e.target.value as any)}
                    className="py-1.5 px-3 rounded-xl border text-xs font-semibold bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                  >
                    <option value="ALL">All Categories</option>
                    <option value="STUDENT">Students Only</option>
                    <option value="STAFF">Faculty &amp; Staff</option>
                  </select>

                  <select
                    value={enrollFilterStatus}
                    onChange={e => setEnrollFilterStatus(e.target.value as any)}
                    className="py-1.5 px-3 rounded-xl border text-xs font-semibold bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="ENROLLED">Enrolled Only</option>
                    <option value="PENDING">Pending Enrollment</option>
                  </select>

                  <input
                    type="text"
                    value={enrollSearch}
                    onChange={e => setEnrollSearch(e.target.value)}
                    placeholder="Search name or ID..."
                    className="py-1.5 px-3 rounded-xl border text-xs bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>

              {/* Enrollment Active Workflow Card (if someone selected) */}
              {enrollmentTarget && (
                <div className="p-5 rounded-3xl border border-teal-500/40 bg-teal-500/10 space-y-4 animate-in fade-in zoom-in-98 duration-150">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-teal-600 text-white flex items-center justify-center font-bold text-xs">
                        {enrollmentStep}
                      </span>
                      <h4 className="font-bold text-sm">
                        Enrolling Fingerprint for{' '}
                        <span className="text-teal-600 dark:text-teal-300">
                          {enrollmentTarget.type === 'STUDENT'
                            ? `${enrollmentTarget.student!.firstName} ${enrollmentTarget.student!.lastName}`
                            : enrollmentTarget.staff!.name}
                        </span>
                      </h4>
                    </div>
                    <button
                      onClick={() => setEnrollmentTarget(null)}
                      className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                    <div>
                      <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Select Finger Position:
                      </label>
                      <select
                        value={selectedFinger}
                        onChange={e => setSelectedFinger(e.target.value)}
                        className="w-full p-2 rounded-xl border text-xs font-bold bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                      >
                        <option value="Right Thumb">Right Thumb (Recommended)</option>
                        <option value="Right Index">Right Index Finger</option>
                        <option value="Right Middle">Right Middle Finger</option>
                        <option value="Left Thumb">Left Thumb</option>
                        <option value="Left Index">Left Index Finger</option>
                      </select>
                    </div>

                    <div className="flex flex-col items-center justify-center text-center">
                      <div
                        className={`w-16 h-16 rounded-2xl border-2 flex items-center justify-center transition-all ${
                          isEnrollingCapture
                            ? 'border-amber-400 bg-amber-400/20 text-amber-400 animate-pulse'
                            : enrollmentQuality > 0
                            ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400'
                            : 'border-teal-500/40 bg-teal-500/10 text-teal-400'
                        }`}
                      >
                        <Fingerprint className="w-9 h-9" />
                      </div>
                      <span className="text-[10px] font-mono font-bold mt-1">
                        {enrollmentQuality > 0 ? `NFIQ: ${enrollmentQuality}%` : 'Sensor Ready'}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <button
                        onClick={() => {
                          setIsEnrollingCapture(true);
                          setTimeout(() => {
                            setIsEnrollingCapture(false);
                            const q = Math.floor(Math.random() * 8) + 92;
                            setEnrollmentQuality(q);
                            if (soundEnabled) biometricSound.playSuccess();
                          }, 600);
                        }}
                        className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs shadow-md shadow-teal-600/20 cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>{enrollmentQuality > 0 ? 'Re-Capture Finger' : 'Capture Finger Impression'}</span>
                      </button>

                      {enrollmentQuality >= 75 && (
                        <button
                          onClick={handleSaveEnrollment}
                          className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Save &amp; Activate Biometric Key</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Members Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800/80 font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                      <th className="p-3">Type</th>
                      <th className="p-3">Name</th>
                      <th className="p-3">Identifier</th>
                      <th className="p-3">Class / Dept</th>
                      <th className="p-3">Enrollment Status</th>
                      <th className="p-3">Finger</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[
                      ...(enrollFilterType !== 'STAFF'
                        ? store.students.map(s => ({
                            type: 'STUDENT' as const,
                            id: s.id,
                            name: `${s.firstName} ${s.lastName}`,
                            identifier: s.admissionNo,
                            classOrDept: `${s.classGrade} - ${s.section}`,
                            enrolled: !!s.biometricEnrolled,
                            finger: s.biometricFingerIndex || 'Right Index',
                            student: s
                          }))
                        : []),
                      ...(enrollFilterType !== 'STUDENT'
                        ? store.staff.map(st => ({
                            type: 'STAFF' as const,
                            id: st.id,
                            name: st.name,
                            identifier: st.empId,
                            classOrDept: st.department,
                            enrolled: !!st.biometricEnrolled,
                            finger: st.biometricFingerIndex || 'Right Thumb',
                            staff: st
                          }))
                        : [])
                    ]
                      .filter(m => {
                        if (enrollFilterStatus === 'ENROLLED') return m.enrolled;
                        if (enrollFilterStatus === 'PENDING') return !m.enrolled;
                        return true;
                      })
                      .filter(m =>
                        !enrollSearch ||
                        m.name.toLowerCase().includes(enrollSearch.toLowerCase()) ||
                        m.identifier.toLowerCase().includes(enrollSearch.toLowerCase())
                      )
                      .slice(0, 15)
                      .map(m => (
                        <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="p-3">
                            <span className="font-bold text-[10px] px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                              {m.type}
                            </span>
                          </td>
                          <td className="p-3 font-bold">{m.name}</td>
                          <td className="p-3 font-mono text-slate-500">{m.identifier}</td>
                          <td className="p-3">{m.classOrDept}</td>
                          <td className="p-3">
                            {m.enrolled ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Enrolled</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold text-[11px]">
                                <AlertCircle className="w-3.5 h-3.5" />
                                <span>Pending Finger</span>
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-slate-500 font-mono text-[11px]">
                            {m.enrolled ? m.finger : '—'}
                          </td>
                          <td className="p-3 text-right">
                            <button
                              onClick={() => {
                                if (m.type === 'STUDENT') {
                                  setEnrollmentTarget({
                                    type: 'STUDENT',
                                    student: m.student
                                  });
                                } else {
                                  setEnrollmentTarget({
                                    type: 'STAFF',
                                    staff: m.staff
                                  });
                                }
                                setSelectedFinger(m.finger || 'Right Index');
                                setEnrollmentQuality(0);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-bold text-[11px] cursor-pointer shadow-xs"
                            >
                              {m.enrolled ? 'Re-Enroll' : 'Enroll Now'}
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: TODAY'S PUNCH REGISTRY */}
          {activeTab === 'logs' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-base font-bold flex items-center gap-2">
                    <Activity className="w-4 h-4 text-emerald-500" />
                    <span>Real-Time Biometric Punch Stream ({todayPunches.length} recorded today)</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Live hardware event log of verified USB fingerprint impressions for date {todayStr}.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportTodayLogExcel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Export to Excel</span>
                  </button>
                </div>
              </div>

              {todayPunches.length === 0 ? (
                <div className="text-center py-12 border border-dashed border-slate-300 dark:border-slate-800 rounded-2xl">
                  <Clock className="w-10 h-10 mx-auto text-slate-400 mb-2" />
                  <p className="text-xs font-bold text-slate-500">No biometric punches recorded today yet.</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Use the Scanner Kiosk tab to verify scholar or staff attendance.
                  </p>
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800/80 font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                        <th className="p-3">Time</th>
                        <th className="p-3">User Type</th>
                        <th className="p-3">Name</th>
                        <th className="p-3">Admission / Emp ID</th>
                        <th className="p-3">Class / Dept</th>
                        <th className="p-3">Action</th>
                        <th className="p-3">Match</th>
                        <th className="p-3">Quality</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {todayPunches.map(p => (
                        <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="p-3 font-mono font-bold text-teal-600 dark:text-teal-400">
                            {new Date(p.timestamp).toLocaleTimeString()}
                          </td>
                          <td className="p-3 font-bold text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                              {p.userType || 'STUDENT'}
                            </span>
                          </td>
                          <td className="p-3 font-bold">{p.name}</td>
                          <td className="p-3 font-mono text-slate-500">{p.biometricUserId}</td>
                          <td className="p-3">{p.roleOrClass}</td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                                p.punchType === 'IN' || p.punchType === 'AUTO'
                                  ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-400'
                              }`}
                            >
                              {p.punchType === 'IN' ? 'CHECK-IN' : p.punchType === 'OUT' ? 'CHECK-OUT' : 'PRESENT'}
                            </span>
                          </td>
                          <td className="p-3 font-mono text-emerald-500 font-bold">
                            {p.matchScore != null ? `${p.matchScore}%` : '—'}
                          </td>
                          <td className="p-3 font-mono text-slate-400">
                            {p.qualityScore != null ? `${p.qualityScore}% NFIQ` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
