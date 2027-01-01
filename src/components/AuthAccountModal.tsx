import React, { useState, useEffect } from 'react';
import {
  X,
  LogIn,
  UserPlus,
  LogOut,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Smartphone,
  Mail,
  Lock,
  User,
  Briefcase,
} from 'lucide-react';
import { Tracker, DailyLogEntry, LearnerProfile, StudyTask } from '../types';
import { MettlewayScheduleData } from '../utils/studyWorkspaceLogic';

export interface AuthUserSummary {
  userId: string;
  email: string;
  name: string;
  role: string;
  avatarUrl: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SyncedWorkspacePayload {
  userId: string;
  trackers: Tracker[];
  activeTrackerId: string;
  streakDays: number;
  dailyLogs: DailyLogEntry[];
  customTasksByTracker?: Record<string, StudyTask[]>;
  builtInChecksByTracker?: Record<string, Record<string, boolean>>;
  mettlewaySchedule?: MettlewayScheduleData;
  learnerProfile?: LearnerProfile;
  updatedAt?: string;
}

export interface AuthSuccessPayload {
  mode: 'login' | 'signup';
  token: string;
  user: AuthUserSummary;
  workspace: SyncedWorkspacePayload | null;
  profile?: Partial<LearnerProfile> | null;
}

interface AuthAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  authUser: AuthUserSummary | null;
  savedCoursesCount: number;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  syncError: string | null;
  onAuthSuccess: (payload: AuthSuccessPayload) => void;
  onSyncNow: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

const ROLE_OPTIONS = [
  'University Student',
  'Software Engineer',
  'Data / AI Engineer',
  'Career Switcher',
  'Self-Taught Developer',
  'Competitive Programmer',
];

export const AuthAccountModal: React.FC<AuthAccountModalProps> = ({
  isOpen,
  onClose,
  authUser,
  savedCoursesCount,
  isSyncing,
  lastSyncedAt,
  syncError,
  onAuthSuccess,
  onSyncNow,
  onSignOut,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Software Engineer');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMsg('Please enter your email address and password.');
      return;
    }

    if (mode === 'signup') {
      if (name.trim().length < 2) {
        setErrorMsg('Please enter your full name (at least 2 characters).');
        return;
      }
      if (password.length < 8) {
        setErrorMsg('Password must be at least 8 characters long.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const bodyPayload =
        mode === 'signup'
          ? {
              name: name.trim(),
              email: trimmedEmail,
              password,
              role,
            }
          : {
              email: trimmedEmail,
              password,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.token || !data?.user) {
        setErrorMsg(data?.error || 'Unable to authenticate. Please check your details.');
        return;
      }

      setPassword('');
      onAuthSuccess({
        mode,
        token: data.token,
        user: data.user,
        workspace: data.workspace || null,
        profile: data.profile || null,
      });
      onClose();
    } catch {
      setErrorMsg('Network error while contacting the account server. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formattedSyncTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div
      data-testid="auth-account-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-heading"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-xs"
      onClick={e => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="bg-zinc-950 text-zinc-100 rounded-2xl border border-zinc-800 shadow-2xl max-w-md w-full overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div>
            <h2
              id="auth-modal-heading"
              className="text-base sm:text-lg font-extrabold text-white tracking-tight"
            >
              {authUser ? 'Account & Cloud Sync' : 'Sign In to Mettleway'}
              <span className="text-amber-400">.</span>
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {authUser
                ? 'Your courses, progress, notes, and tasks sync automatically across phone and laptop.'
                : 'Save your courses and study progress to your account to access them on any device.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close account modal"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5">
          {authUser ? (
            <div className="space-y-4">
              {/* Signed-In User Card */}
              <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src={authUser.avatarUrl}
                    alt={authUser.name}
                    className="w-11 h-11 rounded-full object-cover border-2 border-amber-500/60 shrink-0"
                  />
                  <div className="min-w-0">
                    <p
                      data-testid="auth-signed-in-name"
                      className="text-sm font-bold text-white truncate"
                    >
                      {authUser.name}
                    </p>
                    <p
                      data-testid="auth-signed-in-email"
                      className="text-xs text-zinc-400 truncate"
                    >
                      {authUser.email}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800 text-xs">
                  <div className="rounded-lg bg-zinc-950/80 border border-zinc-800/80 p-2.5">
                    <span className="block text-[11px] text-zinc-400">Account ID</span>
                    <span
                      data-testid="auth-user-id"
                      className="block font-mono text-amber-400 font-semibold truncate mt-0.5"
                    >
                      {authUser.userId}
                    </span>
                  </div>
                  <div className="rounded-lg bg-zinc-950/80 border border-zinc-800/80 p-2.5">
                    <span className="block text-[11px] text-zinc-400">Synced Courses</span>
                    <span
                      data-testid="auth-saved-courses-count"
                      className="block font-mono text-white font-bold mt-0.5"
                    >
                      {savedCoursesCount} {savedCoursesCount === 1 ? 'Course' : 'Courses'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs pt-1">
                  <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isSyncing
                        ? 'Syncing changes...'
                        : formattedSyncTime
                        ? `Synced at ${formattedSyncTime}`
                        : 'Cloud sync active'}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                    <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                    <span>Multi-device ready</span>
                  </span>
                </div>
              </div>

              {syncError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{syncError}</span>
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  data-testid="auth-sync-now-btn"
                  disabled={isSyncing}
                  onClick={onSyncNow}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
                </button>
                <button
                  type="button"
                  data-testid="auth-signout-btn"
                  onClick={async () => {
                    await onSignOut();
                    onClose();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 bg-zinc-900 p-1 rounded-xl border border-zinc-800">
                <button
                  type="button"
                  data-testid="auth-tab-login"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                    mode === 'login'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Log In</span>
                </button>
                <button
                  type="button"
                  data-testid="auth-tab-signup"
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Create Account</span>
                </button>
              </div>

              {errorMsg && (
                <div
                  data-testid="auth-error-banner"
                  role="alert"
                  className="rounded-xl bg-red-500/10 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-300 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'signup' && (
                  <div>
                    <label
                      htmlFor="auth-name-input"
                      className="block text-xs font-semibold text-zinc-300 mb-1.5"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5 pointer-events-none" />
                      <input
                        id="auth-name-input"
                        data-testid="auth-name-input"
                        type="text"
                        required
                        autoComplete="name"
                        value={name}
                        onChange={e => setName(e.target.value)}
                        placeholder="e.g. Priya Sharma"
                        className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-zinc-900 border border-zinc-700 focus:border-amber-500 rounded-xl text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email-input"
                    className="block text-xs font-semibold text-zinc-300 mb-1.5"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      id="auth-email-input"
                      data-testid="auth-email-input"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-zinc-900 border border-zinc-700 focus:border-amber-500 rounded-xl text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-password-input"
                    className="block text-xs font-semibold text-zinc-300 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      id="auth-password-input"
                      data-testid="auth-password-input"
                      type="password"
                      required
                      minLength={mode === 'signup' ? 8 : 1}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                      className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-zinc-900 border border-zinc-700 focus:border-amber-500 rounded-xl text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                </div>

                {mode === 'signup' && (
                  <div>
                    <label
                      htmlFor="auth-role-select"
                      className="block text-xs font-semibold text-zinc-300 mb-1.5"
                    >
                      Learning Track / Role
                    </label>
                    <div className="relative">
                      <Briefcase className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5 pointer-events-none" />
                      <select
                        id="auth-role-select"
                        data-testid="auth-role-select"
                        value={role}
                        onChange={e => setRole(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-zinc-900 border border-zinc-700 focus:border-amber-500 rounded-xl text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 cursor-pointer"
                      >
                        {ROLE_OPTIONS.map(opt => (
                          <option key={opt} value={opt} className="bg-zinc-900 text-zinc-100">
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="auth-submit-btn"
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-zinc-950 font-extrabold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 mt-1"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : mode === 'signup' ? (
                    <UserPlus className="w-4 h-4" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  <span>
                    {isSubmitting
                      ? mode === 'signup'
                        ? 'Creating Account...'
                        : 'Signing In...'
                      : mode === 'signup'
                      ? 'Create Account & Sync Courses'
                      : 'Log In & Load My Courses'}
                  </span>
                </button>
              </form>

              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800/80 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-zinc-400">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Log in on your phone or laptop anytime to load your saved courses, progress, notes, and study streak.
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
