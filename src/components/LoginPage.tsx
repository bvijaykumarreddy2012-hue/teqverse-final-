import React, { useState, useEffect } from 'react';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  Shield,
  ShieldAlert,
  HelpCircle,
  Building,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  X,
  Loader2,
  ArrowRight,
  Sun,
  Moon,
  ShieldCheck,
  UserCheck,
  CalendarCheck,
  Bus,
  CreditCard,
  Award,
  CloudUpload,
  Users,
  TrendingUp,
  Smartphone,
  Download,
  QrCode,
  ChevronDown,
  ChevronUp,
  Info,
  Sparkles
} from 'lucide-react';
import { UserRole } from '../types';
import { TeqverseLogo } from './TeqverseLogo';
import { SchoolAnimatedBackground } from './SchoolAnimatedBackground';
import { useTheme } from '../context/ThemeContext';
import { loadSchoolStore, saveSchoolStore } from '../services/schoolStore';
import { apiClient } from '../services/apiClient';
import { identityService } from '../services/identityService';
import { SchoolBuildingIllustration } from './common/SchoolBuildingIllustration';
import { ApkDownloadModal } from './ApkDownloadModal';
import { fetchReleaseManifest, ReleaseManifest } from '../services/appUpdateService';
import { APP_VERSION } from '../version';

interface LoginPageProps {
  onLogin: (role: UserRole, username: string, institutionId: string) => void;
  sessionExpiredMessage?: string | null;
  onClearExpiredMessage?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  sessionExpiredMessage,
  onClearExpiredMessage
}) => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const [store] = useState(() => loadSchoolStore());
  const [manifest, setManifest] = useState<ReleaseManifest | null>(null);
  const [isApkModalOpen, setIsApkModalOpen] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  useEffect(() => {
    fetchReleaseManifest().then(data => {
      if (data) setManifest(data);
    });
  }, []);
  const [schoolId, setSchoolId] = useState('TV-SCH-2026');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [capsLockActive, setCapsLockActive] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [isRoleCredentialsModalOpen, setIsRoleCredentialsModalOpen] = useState(false);

  // One-Time Account Activation Modal State
  const [isActivateModalOpen, setIsActivateModalOpen] = useState(false);
  const [activationTokenInput, setActivationTokenInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [activationError, setActivationError] = useState<string | null>(null);
  const [isActivating, setIsActivating] = useState(false);

  // First-Time Login Password Reset State
  const [isFirstTimeModalOpen, setIsFirstTimeModalOpen] = useState(false);
  const [firstTimeUser, setFirstTimeUser] = useState<any>(null);
  const [resetMobile, setResetMobile] = useState('');
  const [resetDob, setResetDob] = useState('1992-08-15');
  const [resetBestFriend, setResetBestFriend] = useState('');
  const [resetPet, setResetPet] = useState('');
  const [newPrivatePassword, setNewPrivatePassword] = useState('');
  const [confirmPrivatePassword, setConfirmPrivatePassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);

  const handlePasswordKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    setCapsLockActive(e.getModifierState('CapsLock'));
  };

  const registeredUsers = store.appUsers || [];

  // Match registered user account by username, email, or mobile number
  const findMatchingUser = (input: string) => {
    const lower = input.toLowerCase().trim();
    const cleanDigits = input.replace(/\D/g, '');

    return registeredUsers.find(u => {
      const matchUsername = u.username.toLowerCase() === lower;
      const matchEmail = u.email.toLowerCase() === lower;
      const uPhoneDigits = (u.mobileNumber || u.phone || '').replace(/\D/g, '');
      const matchPhone = cleanDigits.length >= 7 && uPhoneDigits.endsWith(cleanDigits.slice(-10));
      return matchUsername || matchEmail || matchPhone;
    });
  };

  const matchedUser = username.trim() ? findMatchingUser(username) : null;
  const detectedRole = matchedUser ? (matchedUser.role as UserRole) : null;

  // Mounted state ref to prevent setState on unmounted component during transition
  const isMountedRef = React.useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Global key listener for Caps Lock state detection
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.getModifierState && isMountedRef.current) {
        setCapsLockActive(e.getModifierState('CapsLock'));
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('keyup', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('keyup', handleKey);
    };
  }, []);

  const handleCompleteFirstTimeReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);

    if (!firstTimeUser) return;

    if (!resetMobile.trim()) {
      setResetError('Please enter your mobile number for identity verification.');
      return;
    }

    if (!newPrivatePassword || newPrivatePassword.length < 8) {
      setResetError('New password must be at least 8 characters long.');
      return;
    }

    if (newPrivatePassword !== confirmPrivatePassword) {
      setResetError('New passwords do not match. Please re-enter.');
      return;
    }

    // Attempt server activation if activation token is available
    if (firstTimeUser.activationToken) {
      try {
        const actRes = await identityService.activateAccount({
          token: firstTimeUser.activationToken,
          newPassword: newPrivatePassword,
          phone: resetMobile.trim()
        });
        if (actRes.error && actRes.status !== 0) {
          setResetError(actRes.error);
          return;
        }
      } catch (err: any) {
        console.warn('Server activation call error, proceeding with local store sync:', err);
      }
    }

    // Save updated password & security phrases in store
    const updatedUsers = (store.appUsers || []).map(u => {
      if (u.id === firstTimeUser.id) {
        return {
          ...u,
          password: newPrivatePassword,
          tempPassword: undefined,
          isFirstLogin: false,
          status: 'Active' as const,
          securityPhrases: {
            dob: resetDob,
            bestFriend: resetBestFriend,
            childhoodPet: resetPet
          },
          lastPasswordReset: new Date().toISOString()
        };
      }
      return u;
    });

    store.appUsers = updatedUsers;
    saveSchoolStore(store);

    setIsFirstTimeModalOpen(false);
    setSuccessMessage('Account activation and password setup successful! Logging you in...');
    setTimeout(() => {
      const firstTimeRole = typeof firstTimeUser.role === 'string' ? firstTimeUser.role.trim() : '';
      if (!firstTimeRole) {
        setErrorMessage('This account does not have an assigned role. Ask your school administrator to assign a role before signing in.');
        return;
      }
      onLogin(firstTimeRole as UserRole, firstTimeUser.username, schoolId);
    }, 400);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    // Validation
    if (!schoolId.trim()) {
      setErrorMessage('Please enter your School ID / Institution ID.');
      return;
    }
    if (!username.trim()) {
      setErrorMessage('Please enter your registered Username, Email, or Mobile Number.');
      return;
    }
    if (!password) {
      setErrorMessage('Please provide your account password.');
      return;
    }

    setIsLoading(true);

    const sanitizeLoginError = (msg?: string | null): string => {
      if (!msg) return 'Invalid username or password.';
      if (/signal is aborted|aborted without reason|AbortError/i.test(msg)) {
        return 'Request timed out. Please check your connection and try again.';
      }
      if (/failed to fetch|networkerror|load failed/i.test(msg)) {
        return 'Cannot connect to the server. Please check your internet connection.';
      }
      return msg;
    };

    try {
      // 1. Authoritative Backend Authentication Call (with 1 automatic retry on cold-start timeout)
      let apiRes: any = null;
      const loginPayload = {
        identifier: username.trim(),
        username: username.trim(),
        password,
        institutionCode: schoolId.trim()
      };

      try {
        apiRes = await apiClient.post('/api/auth/login', loginPayload);
        if (apiRes && (apiRes.code === 'TIMEOUT_ERROR' || apiRes.code === 'REQUEST_ABORTED')) {
          apiRes = await apiClient.post('/api/auth/login', loginPayload);
        }
      } catch (err: any) {
        console.warn('Backend login API call error, trying local authentication:', err);
      }

      if (apiRes && apiRes.data && apiRes.data.token) {
        apiClient.setToken(apiRes.data.token);
        try {
          localStorage.setItem(
            'teqverse_active_auth_creds',
            JSON.stringify({
              username: username.trim(),
              password,
              institutionCode: schoolId.trim()
            })
          );
        } catch {}
        const serverUser = apiRes.data.user;
        const serverRole = typeof serverUser?.role === 'string' ? serverUser.role.trim() : '';
        if (!serverRole) {
          apiClient.setToken(null);
          setIsLoading(false);
          setErrorMessage('The server authenticated this account but did not return an assigned role. Ask your school administrator to correct the account role before signing in.');
          return;
        }
        const assignedRole: UserRole = serverRole as UserRole;
        setSuccessMessage(`Authenticated successfully as ${assignedRole}`);

        setTimeout(() => {
          if (isMountedRef.current) {
            setIsLoading(false);
          }
          onLogin(assignedRole, serverUser?.username || username.trim(), serverUser?.institutionId || schoolId.trim());
        }, 300);
        return;
      }

      // 2. Specific Account Status & Security Policies from Server
      if (apiRes?.code === 'AMBIGUOUS_IDENTITY' || apiRes?.status === 409) {
        setIsLoading(false);
        setErrorMessage(
          sanitizeLoginError(apiRes.error) ||
            'Multiple accounts share this mobile number or email. Please sign in using your unique Username instead.'
        );
        return;
      }

      if (apiRes?.code === 'ACCOUNT_PENDING_ACTIVATION') {
        setIsLoading(false);
        const targetUser = findMatchingUser(username) || {
          id: apiRes.data?.userId || `usr-${Date.now()}`,
          username: apiRes.data?.username || username.trim(),
          fullName: username.trim(),
          role: 'Teacher',
          status: 'Pending Activation'
        };
        setFirstTimeUser(targetUser as any);
        setIsFirstTimeModalOpen(true);
        setErrorMessage('Account is pending initial activation. Please complete password setup.');
        return;
      }

      if (apiRes?.code === 'ACCOUNT_SUSPENDED') {
        setIsLoading(false);
        setErrorMessage('This account has been suspended by School Administration. Access denied.');
        return;
      }

      if (apiRes?.code === 'ACCOUNT_DEACTIVATED') {
        setIsLoading(false);
        setErrorMessage('This account has been deactivated. Contact School Administration.');
        return;
      }

      if (apiRes?.code === 'ACCOUNT_LOCKED') {
        setIsLoading(false);
        setErrorMessage('Account is temporarily locked due to excessive failed attempts. Contact Super Admin.');
        return;
      }

      // Handle explicit server rejection or server/database unavailability (do not mask as cloud login)
      if (apiRes && (apiRes.status === 401 || apiRes.status === 400)) {
        setIsLoading(false);
        setErrorMessage(sanitizeLoginError(apiRes.error) || 'Invalid username, email, mobile number, or password.');
        return;
      }

      if (apiRes && apiRes.status >= 500) {
        setIsLoading(false);
        setErrorMessage(
          apiRes.error && typeof apiRes.error === 'string' && !apiRes.error.includes('FUNCTION_INVOCATION_FAILED')
            ? sanitizeLoginError(apiRes.error)
            : 'Server temporarily unavailable. Please try again in a moment.'
        );
        return;
      }

      // 3. Resilient Offline Fallback (ONLY when network is genuinely offline or standalone desktop client)
      const isNetworkOffline =
        !apiRes ||
        apiRes.status === 0 ||
        apiRes.code === 'NETWORK_ERROR' ||
        apiRes.code === 'TIMEOUT_ERROR' ||
        apiRes.code === 'REQUEST_ABORTED' ||
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        (typeof window !== 'undefined' && window.location.protocol === 'file:');

      if (isNetworkOffline) {
        const targetUser = findMatchingUser(username);
        const validPassword = targetUser?.password || targetUser?.tempPassword;

        if (targetUser && validPassword && password === validPassword) {
          if (targetUser.isFirstLogin || (targetUser.tempPassword && password === targetUser.tempPassword)) {
            setIsLoading(false);
            setFirstTimeUser(targetUser);
            setResetMobile(targetUser.mobileNumber || targetUser.phone || '');
            setIsFirstTimeModalOpen(true);
            return;
          }

          try {
            localStorage.setItem(
              'teqverse_active_auth_creds',
              JSON.stringify({
                username: username.trim(),
                password,
                institutionCode: schoolId.trim()
              })
            );
          } catch {}
          apiClient.setToken(null);
          const localRole = typeof targetUser.role === 'string' ? targetUser.role.trim() : '';
          if (!localRole) {
            setErrorMessage('This local account does not have an assigned role. Ask your school administrator to assign a role before signing in.');
            return;
          }
          const assignedRole: UserRole = localRole as UserRole;
          setSuccessMessage('Authenticated in Offline Mode (tap Sync when online to synchronize with cloud).');
          setTimeout(() => {
            if (isMountedRef.current) {
              setIsLoading(false);
            }
            onLogin(assignedRole, targetUser.username, schoolId.trim());
          }, 300);
          return;
        }
      }

      setIsLoading(false);
      setErrorMessage(
        sanitizeLoginError(apiRes?.error) ||
          'Invalid credentials. Please verify your School ID, Username, and Password.'
      );
    } catch {
      // Direct local fallback on network exception
      const targetUser = findMatchingUser(username);
      const validPassword = targetUser?.password || targetUser?.tempPassword;

      if (targetUser && validPassword && password === validPassword) {
        try {
          localStorage.setItem(
            'teqverse_active_auth_creds',
            JSON.stringify({
              username: username.trim(),
              password,
              institutionCode: schoolId.trim()
            })
          );
        } catch {}
        apiClient.setToken(null);
        const assignedRole: UserRole = targetUser.role as UserRole;
        setSuccessMessage('Authenticated in Offline Mode (tap Sync when online to synchronize with cloud).');
        setTimeout(() => {
          if (isMountedRef.current) {
            setIsLoading(false);
          }
          onLogin(assignedRole, targetUser.username, schoolId.trim());
        }, 300);
        return;
      }

      setIsLoading(false);
      setErrorMessage('Cannot connect to the server. Please check your internet connection and try again.');
    }
  };

  return (
    <div className={`min-h-screen lg:h-screen lg:overflow-hidden w-full relative flex flex-col justify-between overflow-x-hidden font-sans selection:bg-sky-500 selection:text-white transition-colors duration-200 ${
      isDark ? 'login-animated-bg-dark text-slate-100' : 'login-animated-bg-light text-slate-900'
    }`}>
      {/* 1. School-Related Animated Background with Floating Academic Elements & Transit Route */}
      <SchoolAnimatedBackground />

      {/* 2. Top Header Bar (With Official Logo, No Setup Button as Requested) */}
      <header className={`relative z-20 w-full px-6 lg:px-12 py-3.5 border-b backdrop-blur-md flex items-center justify-between transition-colors ${
        isDark ? 'border-slate-800/70 bg-[#031329]/80 text-slate-100' : 'border-slate-200 bg-white/95 text-slate-900 shadow-xs'
      }`}>
        {/* Left: Official TEQVERSE Branding */}
        <div className="flex items-center gap-3">
          <TeqverseLogo variant={isDark ? 'white' : 'normal'} size="sm" showTagline={false} />
          <span className={`hidden sm:inline ${isDark ? 'text-slate-600' : 'text-slate-300'}`}>|</span>
          <span className={`hidden sm:inline text-xs font-semibold tracking-wide font-['Outfit'] ${
            isDark ? 'text-sky-400' : 'text-sky-700'
          }`}>
            School Management ERP
          </span>
        </div>

        {/* Right: Android APK Download (Hidden inside native mobile APK app), Security Badge, Theme Toggle & Help Desk */}
        <div className="flex items-center gap-2.5 sm:gap-3 text-xs">
          {!(typeof window !== 'undefined' && (
            Boolean((window as any).Capacitor?.isNativePlatform()) ||
            window.location.protocol === 'file:' ||
            (/android/i.test(navigator.userAgent) && /wv/i.test(navigator.userAgent))
          )) && (
            <button
              type="button"
              onClick={() => setIsApkModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-extrabold text-xs bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white shadow-md shadow-sky-500/20 transition-all cursor-pointer"
              title="Download TEQVERSE Android App (APK)"
            >
              <Smartphone className="w-3.5 h-3.5 animate-pulse text-sky-200" />
              <span>Android App (APK)</span>
              {manifest?.versionName && (
                <span className="hidden sm:inline text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-white/20 text-white border border-white/30 font-mono">
                  v{manifest.versionName}
                </span>
              )}
            </button>
          )}

          <div className="hidden md:flex items-center gap-1.5">
            <Shield className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
            <span className={`font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>256-Bit SSL</span>
          </div>

          {/* Light / Dark Mode Toggle button */}
          <button
            type="button"
            onClick={toggleTheme}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs cursor-pointer transition-colors shadow-2xs ${
              isDark
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
            }`}
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
            aria-label={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-sky-600" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsRoleCredentialsModalOpen(true)}
            className={`transition-colors cursor-pointer flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-lg border text-xs ${
              isDark
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300 hover:bg-sky-500/25'
                : 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 text-sky-400" />
            <span>Role Credentials</span>
          </button>

          <button
            onClick={() => setIsForgotModalOpen(true)}
            className={`transition-colors cursor-pointer flex items-center gap-1 font-medium ${
              isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Support</span>
          </button>
        </div>
      </header>

      {/* 3. Main Dual-Column Content - Fits cleanly on desktop screens without scrolling */}
      <main className="relative z-10 flex-1 flex flex-col lg:flex-row items-center justify-center lg:justify-between px-4 sm:px-8 lg:px-12 py-3 lg:py-4 gap-6 lg:gap-10 max-w-[1500px] mx-auto w-full overflow-y-auto lg:overflow-hidden">
        {/* LEFT COLUMN: Official Branding, School Management ERP, Academic Highlights */}
        <div className="flex-1 max-w-xl lg:max-w-2xl space-y-3 lg:space-y-4">
          {/* Official TEQVERSE Branding Logo with Tagline */}
          <div className="space-y-1">
            <TeqverseLogo variant={isDark ? 'white' : 'normal'} size="lg" showTagline={true} className="drop-shadow-md" />
          </div>

          {/* Product Headline & Educational Mission */}
          <div className="space-y-1">
            <div className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-2 ${
              isDark ? 'text-amber-400' : 'text-amber-600'
            }`}>
              <span>School Management ERP</span>
              <span aria-hidden="true">·</span>
              <span className={isDark ? 'text-sky-400' : 'text-sky-700'}>Digital Campus</span>
            </div>
            <h1 className={`text-2xl sm:text-3xl lg:text-3.5xl font-black tracking-tight leading-tight font-['Outfit'] ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}>
              Next-Generation Digital School Management Platform
            </h1>
            <p className={`text-xs sm:text-sm font-medium leading-relaxed max-w-xl ${
              isDark ? 'text-slate-300' : 'text-slate-600'
            }`}>
              A friendly, integrated workspace for administrators, faculty, parents, and scholars.
            </p>
          </div>

          {/* 4 Core Educational Highlights (2x2 Grid) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
            <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-2.5 transition-colors ${
              isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}>
              <div className={`w-7.5 h-7.5 rounded-lg flex items-center justify-center shrink-0 ${
                isDark ? 'bg-sky-500/10 text-sky-400' : 'bg-sky-100 text-sky-700'
              }`}>
                <CalendarCheck className="w-4 h-4" />
              </div>
              <div>
                <div className={`text-xs font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                  Smart Attendance & Alerts
                </div>
                <div className={`text-[11px] leading-tight mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Biometric sync, daily roll-calls, and instant automated parent SMS notices.
                </div>
              </div>
            </div>

            <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-2.5 transition-colors ${
              isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}>
              <div className={`w-7.5 h-7.5 rounded-lg flex items-center justify-center shrink-0 ${
                isDark ? 'bg-purple-500/10 text-purple-400' : 'bg-purple-100 text-purple-700'
              }`}>
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <div className={`text-xs font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                  Fee Treasury & Invoicing
                </div>
                <div className={`text-[11px] leading-tight mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Term collections, partial installments, dues ledgers, and printable receipts.
                </div>
              </div>
            </div>

            <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-2.5 transition-colors ${
              isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}>
              <div className={`w-7.5 h-7.5 rounded-lg flex items-center justify-center shrink-0 ${
                isDark ? 'bg-emerald-500/10 text-emerald-400' : 'bg-emerald-100 text-emerald-700'
              }`}>
                <Award className="w-4 h-4" />
              </div>
              <div>
                <div className={`text-xs font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                  Exams & Hall Tickets
                </div>
                <div className={`text-[11px] leading-tight mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Marks entry, admit cards, student report cards, and barcode ID badges.
                </div>
              </div>
            </div>

            <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-2.5 transition-colors ${
              isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}>
              <div className={`w-7.5 h-7.5 rounded-lg flex items-center justify-center shrink-0 ${
                isDark ? 'bg-amber-500/10 text-amber-400' : 'bg-amber-100 text-amber-700'
              }`}>
                <Bus className="w-4 h-4" />
              </div>
              <div>
                <div className={`text-xs font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                  Transport Fleet & Safety
                </div>
                <div className={`text-[11px] leading-tight mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  School bus telemetry, routes, student pick-up stops, and driver logs.
                </div>
              </div>
            </div>
          </div>

          {/* School Metrics Bar */}
          <div className={`flex flex-wrap items-center gap-5 pt-0.5 text-xs ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
            <div className="flex items-center gap-1.5">
              <span className={`text-base font-black font-['Outfit'] tabular-nums ${isDark ? 'text-white' : 'text-slate-900'}`}>1,850+</span>
              <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Enrolled Scholars</span>
            </div>
            <span aria-hidden="true" className={isDark ? 'text-slate-700' : 'text-slate-300'}>·</span>
            <div className="flex items-center gap-1.5">
              <span className={`text-base font-black font-['Outfit'] tabular-nums ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>99.2%</span>
              <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Daily Attendance</span>
            </div>
            <span aria-hidden="true" className={isDark ? 'text-slate-700' : 'text-slate-300'}>·</span>
            <div className="flex items-center gap-1.5">
              <span className={`text-base font-black font-['Outfit'] tabular-nums ${isDark ? 'text-sky-400' : 'text-sky-600'}`}>38</span>
              <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Bus Routes</span>
            </div>
          </div>

          {/* Institutional Trust & Accreditation Strip */}
          <div className={`p-2.5 rounded-xl border backdrop-blur-md text-[11px] flex items-center justify-between gap-3 ${
            isDark ? 'bg-slate-900/40 border-slate-800 text-slate-300' : 'bg-white/80 border-slate-200 text-slate-700 shadow-2xs'
          }`}>
            <div className="flex items-center gap-2 font-medium">
              <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-sky-400' : 'text-sky-600'}`} />
              <span>Accredited K-12 Institutional Standards</span>
            </div>
            <div className={`font-semibold text-[11px] ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
              Cloud &amp; Offline Sync Ready
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Clean, Compact, Friendly Login Card */}
        <div className="w-full lg:w-[410px] shrink-0">
          <div className={`rounded-2xl border p-5 sm:p-6 backdrop-blur-xl relative overflow-hidden transition-all shadow-xl ${
            isDark
              ? 'bg-[#06142a]/95 border-slate-700/80 shadow-slate-950/80'
              : 'bg-white/95 border-slate-200/90 shadow-slate-200/60'
          }`}>
            {/* Header: Official Logo */}
            <div className="text-left mb-4">
              <div className="flex items-center justify-between">
                <TeqverseLogo variant={isDark ? 'white' : 'normal'} size="sm" showTagline={false} />
              </div>
            </div>

            {/* Inactivity Auto-Lock Security Notice */}
            {sessionExpiredMessage && (
              <div className={`mb-3 p-3 rounded-xl border text-xs font-medium flex items-start gap-2.5 animate-in fade-in duration-200 ${
                isDark
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}>
                <Shield className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="flex-1 leading-snug">{sessionExpiredMessage}</div>
                {onClearExpiredMessage && (
                  <button
                    type="button"
                    onClick={onClearExpiredMessage}
                    className={`cursor-pointer ${isDark ? 'text-amber-400 hover:text-amber-200' : 'text-amber-600 hover:text-amber-800'}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Error State Banner */}
            {errorMessage && (
              <div className={`mb-3 p-3 rounded-xl border text-xs font-medium flex items-start gap-2.5 animate-in fade-in duration-200 ${
                isDark
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}>
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <div className="flex-1">{errorMessage}</div>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  className={`cursor-pointer ${isDark ? 'text-rose-400 hover:text-white' : 'text-rose-600 hover:text-rose-900'}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Success State Banner */}
            {successMessage && (
              <div className={`mb-3 p-3 rounded-xl border text-xs font-medium flex items-center gap-2.5 animate-in fade-in duration-200 ${
                isDark
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}>
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} className="space-y-3">
              {/* Field 1: School ID / Institution ID */}
              <div>
                <label className={`block text-[11px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  School ID / Institution ID
                </label>
                <div className="relative">
                  <Building className={`w-3.5 h-3.5 absolute left-3 top-2.5 ${isDark ? 'text-slate-400' : 'text-slate-400'}`} />
                  <input
                    type="text"
                    required
                    value={schoolId}
                    onChange={e => setSchoolId(e.target.value)}
                    placeholder="e.g. TV-SCH-2026"
                    className={`w-full border rounded-xl pl-9 pr-3 py-2 text-xs outline-none transition-colors font-mono ${
                      isDark
                        ? 'bg-[#020b18] border-slate-700/80 text-white placeholder-slate-500 focus:border-sky-400'
                        : 'bg-slate-50 hover:bg-white focus:bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-600'
                    }`}
                  />
                </div>
              </div>

              {/* Field 2: Username / Email / Mobile Number */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Username, Email, or Mobile Number
                  </label>
                  {detectedRole && (
                    <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Role: <strong className={isDark ? 'text-sky-400' : 'text-sky-700'}>{detectedRole}</strong>
                    </span>
                  )}
                </div>
                <div className="relative">
                  <User className={`w-3.5 h-3.5 absolute left-3 top-2.5 ${isDark ? 'text-slate-400' : 'text-slate-400'}`} />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    placeholder="Username, email, or mobile (+91 9876543210)"
                    className={`w-full border rounded-xl pl-9 pr-3 py-2 text-xs outline-none transition-colors ${
                      isDark
                        ? 'bg-[#020b18] border-slate-700/80 text-white placeholder-slate-500 focus:border-sky-400'
                        : 'bg-slate-50 hover:bg-white focus:bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-600'
                    }`}
                  />
                </div>
              </div>

              {/* Field 3: Password with Show Password & Caps Lock Warning */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Password</label>
                  {capsLockActive && (
                    <span className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded flex items-center gap-1 animate-pulse border ${
                      isDark
                        ? 'text-amber-300 bg-amber-500/15 border-amber-500/30'
                        : 'text-amber-800 bg-amber-50 border-amber-300'
                    }`}>
                      <AlertCircle className="w-3 h-3 text-amber-500" />
                      Caps Lock ON
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Lock className={`w-3.5 h-3.5 absolute left-3 top-2.5 ${isDark ? 'text-slate-400' : 'text-slate-400'}`} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    onKeyDown={handlePasswordKey}
                    onKeyUp={handlePasswordKey}
                    placeholder="Enter password"
                    className={`w-full border rounded-xl pl-9 pr-9 py-2 text-xs outline-none transition-colors font-mono ${
                      isDark
                        ? 'bg-[#020b18] border-slate-700/80 text-white placeholder-slate-500 focus:border-sky-400'
                        : 'bg-slate-50 hover:bg-white focus:bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-600'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className={`absolute right-3 top-2.5 cursor-pointer transition-colors ${
                      isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'
                    }`}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Remember device & Forgot password */}
              <div className="flex items-center justify-between text-[11px] pt-0.5">
                <label className={`flex items-center gap-2 cursor-pointer select-none ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={e => setRememberDevice(e.target.checked)}
                    className="rounded border-slate-400 text-sky-600 focus:ring-0 cursor-pointer"
                  />
                  <span>Remember device (30 days)</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsForgotModalOpen(true)}
                  className={`font-semibold cursor-pointer transition-colors ${
                    isDark ? 'text-sky-400 hover:text-sky-300' : 'text-sky-700 hover:text-sky-900'
                  }`}
                >
                  Forgot password?
                </button>
              </div>

              {/* Login Button with Loading State */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 disabled:opacity-60 text-white font-extrabold text-xs shadow-md shadow-sky-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>Signing into School ERP...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In to School ERP</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Quick Fill Role Credentials Shortcut */}
            <div className="mt-2.5 text-center">
              <button
                type="button"
                onClick={() => setIsRoleCredentialsModalOpen(true)}
                className={`w-full py-1.5 px-3 rounded-xl border text-[11px] font-bold cursor-pointer flex items-center justify-center gap-1.5 transition-colors ${
                  isDark
                    ? 'bg-slate-900/80 hover:bg-slate-800 border-slate-700/80 text-sky-400'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-sky-700'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Quick Role Credentials (10 Roles)</span>
              </button>
            </div>

            {/* School Administration Support Notice */}
            <div className={`mt-3 pt-2.5 border-t text-center text-[11px] ${
              isDark ? 'border-slate-800/80 text-slate-400' : 'border-slate-200/90 text-slate-500'
            }`}>
              <span>Need help signing in? </span>
              <button
                type="button"
                onClick={() => setIsForgotModalOpen(true)}
                className={`font-semibold cursor-pointer underline hover:opacity-80 transition-opacity ${
                  isDark ? 'text-sky-400' : 'text-sky-600'
                }`}
              >
                Contact School Administration
              </button>
            </div>
        </div>
      </div>

        {/* APK Download & Ecosystem Modal */}
        <ApkDownloadModal
          isOpen={isApkModalOpen}
          onClose={() => setIsApkModalOpen(false)}
          isDark={isDark}
        />
      </main>

      {/* Forgot Password Recovery Modal */}
      {isForgotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-150">
          <div className={`border rounded-2xl w-full max-w-md p-6 shadow-2xl relative ${
            isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b mb-4 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex items-center gap-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                  isDark ? 'bg-sky-500/10 text-sky-400' : 'bg-sky-100 text-sky-700'
                }`}>
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>Password Recovery</h3>
                  <div className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Teqverse School Management Support</div>
                </div>
              </div>
              <button
                onClick={() => setIsForgotModalOpen(false)}
                className={`p-1 cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'}`}
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className={`text-xs leading-relaxed mb-4 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Student and staff security credentials in <strong>Teqverse School Management</strong> are administered by your school's <strong>Super Admin</strong> or <strong>IT Directorate</strong>.
            </p>

            <div className={`p-3.5 rounded-xl border text-xs space-y-2 mb-4 ${
              isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}>
              <div className="flex items-center justify-between">
                <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>School IT Helpdesk:</span>
                <span className={`font-mono font-bold ${isDark ? 'text-sky-400' : 'text-sky-700'}`}>+91 80 2845 0000</span>
              </div>
              <div className="flex items-center justify-between">
                <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Support Desk:</span>
                <span className={`font-mono ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>support@teqverse.in</span>
              </div>
              <div className="flex items-center justify-between">
                <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Administrative Hours:</span>
                <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>08:00 AM – 04:30 PM IST</span>
              </div>
            </div>

            <div className={`text-[11px] mb-5 p-2.5 rounded-lg border ${
              isDark ? 'bg-sky-500/10 border-sky-500/20 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-800'
            }`}>
              Security Note: First-time administrative logins prompt for private password setup upon initial authentication.
            </div>
          </div>
        </div>
      )}

      {/* Mandatory First-Time Login Password Reset Modal */}
      {isFirstTimeModalOpen && firstTimeUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
          <div className={`border rounded-2xl w-full max-w-lg p-6 shadow-2xl relative my-auto ${
            isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b mb-4 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-500 border border-amber-500/30 flex items-center justify-center font-bold">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`text-base font-bold font-['Outfit'] ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    First-Time Login Security Setup
                  </h3>
                  <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Welcome <strong className="text-sky-500">{firstTimeUser.fullName}</strong> ({firstTimeUser.role}). Set up your private password.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsFirstTimeModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetError && (
              <div className="p-3 mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{resetError}</span>
              </div>
            )}

            <form onSubmit={handleCompleteFirstTimeReset} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  1. Confirm Your Registered Mobile Number *
                </label>
                <input
                  type="text"
                  required
                  value={resetMobile}
                  onChange={e => setResetMobile(e.target.value)}
                  placeholder="+91 98765 43210"
                  className={`w-full p-2.5 rounded-xl border outline-none font-mono font-bold ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  Must match the mobile number used by Super Admin to create your account.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                    2. Date of Birth (DOB) *
                  </label>
                  <input
                    type="date"
                    required
                    value={resetDob}
                    onChange={e => setResetDob(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border outline-none font-mono ${
                      isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                    3. Best Friend&apos;s Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={resetBestFriend}
                    onChange={e => setResetBestFriend(e.target.value)}
                    placeholder="e.g. Rohan / Ananya"
                    className={`w-full p-2.5 rounded-xl border outline-none ${
                      isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  4. Childhood Pet / Secret Security Phrase
                </label>
                <input
                  type="text"
                  value={resetPet}
                  onChange={e => setResetPet(e.target.value)}
                  placeholder="e.g. Tommy / GreenGlen"
                  className={`w-full p-2.5 rounded-xl border outline-none ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                    New Private Password *
                  </label>
                  <input
                    type="password"
                    required
                    value={newPrivatePassword}
                    onChange={e => setNewPrivatePassword(e.target.value)}
                    placeholder="Enter new password"
                    className={`w-full p-2.5 rounded-xl border outline-none ${
                      isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                    Confirm New Password *
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPrivatePassword}
                    onChange={e => setConfirmPrivatePassword(e.target.value)}
                    placeholder="Confirm new password"
                    className={`w-full p-2.5 rounded-xl border outline-none ${
                      isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsFirstTimeModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold cursor-pointer shadow-md shadow-emerald-600/20 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Reset Password & Sign In
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 10 Institutional Role Credentials Reference Modal */}
      {isRoleCredentialsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className={`border rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl relative overflow-hidden ${
            isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className={`flex items-center justify-between p-4 border-b ${isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Standard Institutional Role Credentials</h3>
                  <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Pre-seeded test credentials for all 10 canonical school roles (School ID: <span className="font-mono text-sky-400 font-bold">TV-SCH-2026</span>)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRoleCredentialsModalOpen(false)}
                className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'}`}
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 text-xs flex-1">
              <div className={`p-2.5 rounded-xl border flex items-center justify-between text-[11px] ${
                isDark ? 'bg-sky-950/30 border-sky-800/60 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-800'
              }`}>
                <span>Click <strong>Apply &amp; Fill</strong> on any role to immediately populate the login form.</span>
                <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-sky-500/20 font-bold">Active in DB</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { role: 'Super Admin', username: 'admin', password: 'Admin@1234', desc: 'Managing Director & Head of Institution', badge: 'bg-rose-500/15 text-rose-400 border-rose-500/30' },
                  { role: 'Principal', username: 'principal', password: 'Principal@1234', desc: 'Principal & Academic Director', badge: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30' },
                  { role: 'Teacher', username: 'teacher', password: 'Teacher@1234', desc: 'Senior Mathematics Faculty & Coordinator', badge: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
                  { role: 'Accountant', username: 'accountant', password: 'Accounts@1234', desc: 'Chief Bursar & Finance Manager', badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
                  { role: 'Librarian', username: 'librarian', password: 'Library@1234', desc: 'Head Librarian & Digital Archives', badge: 'bg-purple-500/15 text-purple-400 border-purple-500/30' },
                  { role: 'Transport Manager', username: 'transport', password: 'Transport@1234', desc: 'Transport Fleet & Route Supervisor', badge: 'bg-orange-500/15 text-orange-400 border-orange-500/30' },
                  { role: 'Reception / Admissions', username: 'reception', password: 'Reception@1234', desc: 'Front Office & Admissions Coordinator', badge: 'bg-teal-500/15 text-teal-400 border-teal-500/30' },
                  { role: 'HR / Payroll', username: 'hr', password: 'Payroll@1234', desc: 'HR Officer & Payroll Administrator', badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
                  { role: 'Parent', username: 'parent', password: 'Parent@1234', desc: 'Parent / Guardian (Aadhya Reddy)', badge: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' },
                  { role: 'Student', username: 'student', password: 'Student@1234', desc: 'Class 8-A Scholar (ADM2026001)', badge: 'bg-violet-500/15 text-violet-400 border-violet-500/30' },
                ].map(r => (
                  <div
                    key={r.username}
                    className={`p-3 rounded-xl border flex flex-col justify-between gap-2 transition-all ${
                      isDark ? 'bg-slate-950/70 border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase ${r.badge}`}>
                          {r.role}
                        </span>
                        <span className="font-mono text-[10.5px] font-bold text-sky-400">
                          {r.username}
                        </span>
                      </div>
                      <p className={`text-[10.5px] leading-tight mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {r.desc}
                      </p>
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>Password:</span>
                        <span className="font-semibold text-emerald-400">{r.password}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSchoolId('TV-SCH-2026');
                        setUsername(r.username);
                        setPassword(r.password);
                        setErrorMessage(null);
                        setIsRoleCredentialsModalOpen(false);
                      }}
                      className="w-full py-1.5 px-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] cursor-pointer flex items-center justify-center gap-1 transition-colors"
                    >
                      <span>Apply &amp; Fill</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className={`p-3 border-t text-center text-[11px] flex items-center justify-between ${isDark ? 'border-slate-800 bg-slate-950/40 text-slate-400' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>
              <span>School ID: <strong>TV-SCH-2026</strong> (or TEQVERSE-01)</span>
              <button
                type="button"
                onClick={() => setIsRoleCredentialsModalOpen(false)}
                className="px-3 py-1 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 text-[11px] cursor-pointer font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean Educational Footer */}
      <footer className={`relative z-10 w-full py-2.5 px-6 text-center text-xs border-t backdrop-blur-sm transition-colors ${
        isDark ? 'border-slate-800/60 bg-[#020b18]/80 text-slate-400' : 'border-slate-200 bg-white/90 text-slate-600 shadow-xs'
      }`}>
        <div className="max-w-[1600px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div>
            © 2026 TEQVERSE Technologies. All rights reserved. • Teqverse School Management (v{APP_VERSION.versionName})
          </div>
          <div className={`flex items-center gap-3 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            <a
              href="https://teqverse.in"
              target="_blank"
              rel="noreferrer"
              className={`hover:underline ${isDark ? 'text-sky-400' : 'text-sky-600'}`}
            >
              teqverse.in
            </a>
            <span>·</span>
            <span>Technology Beyond Boundaries</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
