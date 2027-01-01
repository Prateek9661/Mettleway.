import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from './components/Navbar';
import { TodaySession } from './components/TodaySession';
import { CurriculumRoadmap } from './components/CurriculumRoadmap';
import { AIMentorView, MentorSubTab } from './components/AIMentorView';
import { StudySquadsView } from './components/StudySquadsView';
import { ScheduleAlertsView } from './components/ScheduleAlertsView';
import { CreateTrackerModal } from './components/CreateTrackerModal';
import { LearnerProfileModal } from './components/LearnerProfileModal';
import { StudentDashboardView } from './components/StudentDashboardView';
import { CourseLibraryView } from './components/CourseLibraryView';
import { StudentOnboardingModal } from './components/StudentOnboardingModal';
import { MyProfileView } from './components/MyProfileView';
import { MyNotesLibraryView } from './components/MyNotesLibraryView';
import { LockDailyScheduleModal } from './components/LockDailyScheduleModal';
import { AboutMettlewayModal } from './components/AboutMettlewayModal';
import {
  AuthAccountModal,
  AuthUserSummary,
  AuthSuccessPayload,
} from './components/AuthAccountModal';
import { Tracker, StudySquad, LearnerProfile, DailyLogEntry, NoteTag, StudyTask } from './types';
import { PRESET_TRACKERS, INITIAL_SQUADS, INITIAL_DAILY_LOGS } from './utils/mockPresets';
import { soundAlert } from './utils/audioAlert';
import {
  NavTab,
  resolveDeepWorkToggle,
  calculateCourseProgress,
  completeLessonInTracker,
  sanitizeAndSyncTracker,
  getCurrentUncompletedLesson,
  getCourseThemeTokens,
  createDefaultLearnerProfile,
  applyProfilePacingToTracker,
  markEntireCourseCompleted,
  resetCourseToPending,
  recordLastWatchedLesson,
  addVideoNoteToTracker,
  updateVideoNoteInTracker,
  deleteVideoNoteFromTracker,
  toggleBookmarkVideoNoteInTracker,
  updateNoteAcrossTrackers,
  deleteNoteAcrossTrackers,
  toggleTrackerFavorite,
  toggleTrackerBookmark,
  deleteTrackerFromList,
  getUserScopedStorageKey,
  parseTimestampToSeconds,
  formatSecondsToTimestamp,
  isLearnerProfileCreated,
  DEFAULT_AVATAR_OPTIONS,
  DEFAULT_METTLEWAY_CLASS_TIME_24,
  DEFAULT_METTLEWAY_CLASS_DURATION_MINS,
  formatTime24To12Hour,
  MettlewayScheduleData,
  loadMettlewaySchedule,
  saveMettlewaySchedule,
  formatMettlewayDailyClassBadge,
  isWithinScheduledClassWindow,
  buildDynamicTrackerFromInput,
} from './utils/studyWorkspaceLogic';
import {
  Bell,
  Play,
  X,
  BookOpen,
  CheckCircle2,
  Youtube,
  Search,
  Loader2,
} from 'lucide-react';
import {
  YouTubePlaylistSearchItem,
  YouTubeSearchOrder,
  MinPlaylistLengthFilter,
  DEFAULT_YOUTUBE_SEARCH_MAX_RESULTS,
  detectSearchOrUrlMode,
  mergeUniquePlaylistPages,
} from './utils/youtubePlaylistDiscovery';
import {
  YouTubeCourseSearchResults,
  QUICK_COURSE_SEARCH_TOPICS,
  fetchYouTubeCourseSearch,
  enrollSearchedPlaylistToTracker,
} from './components/YouTubeCourseSearchResults';

export default function App() {
  // Navigation tab state
  const [activeTab, setActiveTab] = useState<NavTab>('today');

  // Universal Learner Profile & Goal Pacing state
  const [learnerProfile, setLearnerProfile] = useState<LearnerProfile>(() => {
    try {
      const saved = localStorage.getItem('devtrack_learner_profile');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.role && parsed.pacingMode) {
          return parsed;
        }
      }
    } catch {}
    return createDefaultLearnerProfile('Software Engineer');
  });

  // Cross-device account authentication state (session token held strictly in memory)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const isHydratingFromCloudRef = useRef<boolean>(false);
  const skipLocalPersistOnSignOutRef = useRef<boolean>(false);
  const [sessionEpoch, setSessionEpoch] = useState<number>(0);

  // Synced per-course custom tasks & built-in checklist checks
  const [customTasksByTracker, setCustomTasksByTracker] = useState<Record<string, StudyTask[]>>({});
  const [builtInChecksByTracker, setBuiltInChecksByTracker] = useState<
    Record<string, Record<string, boolean>>
  >({});

  const currentUserId = authUser?.userId || learnerProfile.userId || 'default-learner';

  // Trackers state with localStorage persistence & automatic stale-curriculum repair
  const [trackers, setTrackers] = useState<Tracker[]>(() => {
    try {
      const saved =
        localStorage.getItem(getUserScopedStorageKey(currentUserId, 'devtrack_trackers')) ||
        localStorage.getItem('devtrack_trackers');
      if (saved) {
        const parsed: Tracker[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const sanitizedList = parsed.map(t => sanitizeAndSyncTracker(t));
          const existingIds = new Set(sanitizedList.map(t => t.id));
          const missingPresets = PRESET_TRACKERS.filter(p => !existingIds.has(p.id));
          return [...sanitizedList, ...missingPresets];
        }
      }
    } catch (e) {
      console.warn('Failed to parse saved trackers:', e);
    }
    return PRESET_TRACKERS;
  });

  const [activeTrackerId, setActiveTrackerId] = useState<string>(() => {
    try {
      const saved =
        localStorage.getItem(
          getUserScopedStorageKey(currentUserId, 'devtrack_active_tracker_id')
        ) || localStorage.getItem('devtrack_active_tracker_id');
      if (saved) return saved;
    } catch {}
    return PRESET_TRACKERS[0]?.id || '';
  });

  // Daily study activity logs state
  const [dailyLogs, setDailyLogs] = useState<DailyLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem(
        getUserScopedStorageKey(currentUserId, 'devtrack_daily_logs')
      );
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_DAILY_LOGS;
  });

  // Squads state with localStorage persistence
  const [squads, setSquads] = useState<StudySquad[]>(() => {
    try {
      const saved = localStorage.getItem('devtrack_squads');
      if (saved) return JSON.parse(saved);
    } catch {}
    return INITIAL_SQUADS;
  });

  const [currentSquadId, setCurrentSquadId] = useState<string>(() => {
    return INITIAL_SQUADS[0]?.id || '';
  });

  // Streak state
  const [streakDays, setStreakDays] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('devtrack_streak');
      if (saved) return parseInt(saved, 10);
    } catch {}
    return 4;
  });

  // Sound mute state
  const [isMuted, setIsMuted] = useState<boolean>(() => soundAlert.isMuted);

  // Create Modal, Lock Schedule Modal, About Modal & Onboarding Modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isLockScheduleModalOpen, setIsLockScheduleModalOpen] = useState<boolean>(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState<boolean>(false);
  const [mentorSubTab, setMentorSubTab] = useState<MentorSubTab>('ai');
  const [quickPlaylistUrl, setQuickPlaylistUrl] = useState<string>('');
  const [headerInputMode, setHeaderInputMode] = useState<'search' | 'url'>('search');
  const [isHeaderSearchModalOpen, setIsHeaderSearchModalOpen] = useState<boolean>(false);
  const [headerSearchQuery, setHeaderSearchQuery] = useState<string>('');
  const [headerLastSearchedQuery, setHeaderLastSearchedQuery] = useState<string>('');
  const [headerSearchResults, setHeaderSearchResults] = useState<YouTubePlaylistSearchItem[]>([]);
  const [headerSearchSource, setHeaderSearchSource] = useState<'youtube_api' | 'curated_fallback'>(
    'curated_fallback'
  );
  const [headerSearchNotice, setHeaderSearchNotice] = useState<string | undefined>(undefined);
  const [headerSearchNextPageToken, setHeaderSearchNextPageToken] = useState<string | null>(null);
  const [headerSearchTotalResults, setHeaderSearchTotalResults] = useState<number>(0);
  const [headerSearchOrder, setHeaderSearchOrder] = useState<YouTubeSearchOrder>('relevance');
  const [headerSearchMinLectures, setHeaderSearchMinLectures] =
    useState<MinPlaylistLengthFilter>(0);
  const [isHeaderSearching, setIsHeaderSearching] = useState<boolean>(false);
  const [isHeaderLoadingMore, setIsHeaderLoadingMore] = useState<boolean>(false);
  const [headerEnrollingPlaylistId, setHeaderEnrollingPlaylistId] = useState<string | null>(null);
  const headerSearchRequestIdRef = useRef<number>(0);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [isOnboardingModalOpen, setIsOnboardingModalOpen] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('onboarding') === '1') return true;
    } catch {}
    return false;
  });
  const [onboardingInitialMode, setOnboardingInitialMode] = useState<'register' | 'onboarding'>(
    'onboarding'
  );

  // Close header course search modal on Escape key
  useEffect(() => {
    if (!isHeaderSearchModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !headerEnrollingPlaylistId) {
        setIsHeaderSearchModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHeaderSearchModalOpen, headerEnrollingPlaylistId]);

  // Mettleway. Daily Class Schedule & Attendance Streak state (persisted under `mettleway_schedule`)
  const [mettlewaySchedule, setMettlewaySchedule] = useState<MettlewayScheduleData>(() =>
    loadMettlewaySchedule(4, "Striver's A2Z DSA Master Path")
  );

  // Deep Work distraction-free mode state
  const [isDeepWork, setIsDeepWork] = useState<boolean>(false);

  // Active Scheduled Session In-App Alert banner & Smooth Alarm Confirmation Toast
  const [scheduledAlertBanner, setScheduledAlertBanner] = useState<string | null>(null);
  const [alarmConfirmationToast, setAlarmConfirmationToast] = useState<string | null>(null);
  const [lastAlertFiredDate, setLastAlertFiredDate] = useState<string>('');

  const showSmoothAlarmToast = (msg: string) => {
    setAlarmConfirmationToast(msg);
    setTimeout(() => {
      setAlarmConfirmationToast(prev => (prev === msg ? null : prev));
    }, 4500);
  };

  // Toggle Deep Work mode: hides non-essential views and focuses on active session
  const handleToggleDeepWork = () => {
    setIsDeepWork(prev => {
      const { isDeepWork: nextDeep, nextTab } = resolveDeepWorkToggle(prev, activeTab);
      if (nextTab !== activeTab) {
        setActiveTab(nextTab);
      }
      return nextDeep;
    });
  };

  // Persist trackers (both default key and user-scoped key)
  useEffect(() => {
    if (skipLocalPersistOnSignOutRef.current) return;
    try {
      const payload = JSON.stringify(trackers);
      localStorage.setItem('devtrack_trackers', payload);
      localStorage.setItem(getUserScopedStorageKey(currentUserId, 'devtrack_trackers'), payload);
    } catch (e) {
      console.warn('LocalStorage save error:', e);
    }
  }, [trackers, currentUserId]);

  // Selected lesson ID within the active course (allows clicking any Lesson X in roadmap or playlist queue)
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);

  // Persist active tracker ID and reset selectedLessonId when switching courses
  useEffect(() => {
    if (skipLocalPersistOnSignOutRef.current) return;
    try {
      localStorage.setItem('devtrack_active_tracker_id', activeTrackerId);
      localStorage.setItem(
        getUserScopedStorageKey(currentUserId, 'devtrack_active_tracker_id'),
        activeTrackerId
      );
    } catch {}
  }, [activeTrackerId, currentUserId]);

  // Persist dailyLogs
  useEffect(() => {
    if (skipLocalPersistOnSignOutRef.current) return;
    try {
      localStorage.setItem(
        getUserScopedStorageKey(currentUserId, 'devtrack_daily_logs'),
        JSON.stringify(dailyLogs)
      );
    } catch {}
  }, [dailyLogs, currentUserId]);

  // Persist squads
  useEffect(() => {
    if (skipLocalPersistOnSignOutRef.current) return;
    try {
      localStorage.setItem('devtrack_squads', JSON.stringify(squads));
    } catch {}
  }, [squads]);

  // Persist streak and keep mettleway_schedule streak synchronized
  useEffect(() => {
    if (skipLocalPersistOnSignOutRef.current) return;
    try {
      localStorage.setItem('devtrack_streak', streakDays.toString());
      const updated = saveMettlewaySchedule({ streakDays });
      setMettlewaySchedule(updated);
    } catch {}
  }, [streakDays]);

  // Persist learner profile
  useEffect(() => {
    if (skipLocalPersistOnSignOutRef.current) return;
    try {
      localStorage.setItem('devtrack_learner_profile', JSON.stringify(learnerProfile));
    } catch {}
  }, [learnerProfile]);

  // Build JSON headers with in-memory Bearer token when authenticated
  const buildAuthHeaders = (overrideToken?: string | null): Record<string, string> => {
    const token = overrideToken !== undefined ? overrideToken : authTokenRef.current;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  };

  // Push full workspace snapshot to backend MongoDB API
  const pushWorkspaceToCloud = async (overrides?: {
    token?: string | null;
    userId?: string;
    trackers?: Tracker[];
    activeTrackerId?: string;
    streakDays?: number;
    dailyLogs?: DailyLogEntry[];
    customTasksByTracker?: Record<string, StudyTask[]>;
    builtInChecksByTracker?: Record<string, Record<string, boolean>>;
    mettlewaySchedule?: MettlewayScheduleData;
    learnerProfile?: LearnerProfile;
  }) => {
    const effectiveToken = overrides?.token !== undefined ? overrides.token : authTokenRef.current;
    const effectiveUserId = overrides?.userId || currentUserId;
    if (!effectiveToken) {
      // Guest preview stays local in browser storage until the user signs in
      return;
    }
    setIsSyncingCloud(true);
    try {
      const res = await fetch('/api/account/sync', {
        method: 'POST',
        headers: buildAuthHeaders(effectiveToken),
        body: JSON.stringify({
          userId: effectiveUserId,
          trackers: overrides?.trackers ?? trackers,
          activeTrackerId: overrides?.activeTrackerId ?? activeTrackerId,
          streakDays: overrides?.streakDays ?? streakDays,
          dailyLogs: overrides?.dailyLogs ?? dailyLogs,
          customTasksByTracker: overrides?.customTasksByTracker ?? customTasksByTracker,
          builtInChecksByTracker: overrides?.builtInChecksByTracker ?? builtInChecksByTracker,
          mettlewaySchedule: overrides?.mettlewaySchedule ?? mettlewaySchedule,
          learnerProfile: overrides?.learnerProfile ?? learnerProfile,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setLastCloudSyncAt(data.updatedAt || new Date().toISOString());
        setCloudSyncError(null);
      } else if (effectiveToken) {
        setCloudSyncError(data?.error || 'Could not sync changes to your account.');
      }
    } catch {
      if (effectiveToken) {
        setCloudSyncError('Offline or unreachable — changes are cached locally.');
      }
    } finally {
      if (effectiveToken) {
        setIsSyncingCloud(false);
      }
    }
  };

  // Handle successful Sign Up or Log In -> hydrate cross-device workspace from backend DB
  const handleAuthSuccess = (payload: AuthSuccessPayload) => {
    authTokenRef.current = payload.token;
    setAuthToken(payload.token);
    setAuthUser(payload.user);
    setCloudSyncError(null);

    const cloudWorkspace = payload.workspace;
    const baseProfile =
      cloudWorkspace?.learnerProfile ||
      (payload.profile ? { ...learnerProfile, ...payload.profile } : learnerProfile);

    const mergedProfile: LearnerProfile = {
      ...baseProfile,
      userId: payload.user.userId,
      email: payload.user.email,
      name: payload.user.name,
      role: payload.user.role || baseProfile.role || 'Software Engineer',
      avatarUrl: payload.user.avatarUrl || baseProfile.avatarUrl,
      onboardingCompleted: true,
    };

    if (payload.mode === 'login' && cloudWorkspace && Array.isArray(cloudWorkspace.trackers)) {
      isHydratingFromCloudRef.current = true;

      const hydratedTrackers =
        cloudWorkspace.trackers.length > 0
          ? cloudWorkspace.trackers.map(t => sanitizeAndSyncTracker(t))
          : PRESET_TRACKERS;
      const hydratedActiveId =
        cloudWorkspace.activeTrackerId &&
        hydratedTrackers.some(t => t.id === cloudWorkspace.activeTrackerId)
          ? cloudWorkspace.activeTrackerId
          : hydratedTrackers[0]?.id || '';
      const hydratedStreak = Number.isFinite(Number(cloudWorkspace.streakDays))
        ? Number(cloudWorkspace.streakDays)
        : streakDays;
      const hydratedDailyLogs = Array.isArray(cloudWorkspace.dailyLogs)
        ? cloudWorkspace.dailyLogs
        : dailyLogs;
      const hydratedCustomTasks =
        cloudWorkspace.customTasksByTracker &&
        typeof cloudWorkspace.customTasksByTracker === 'object'
          ? cloudWorkspace.customTasksByTracker
          : {};
      const hydratedBuiltInChecks =
        cloudWorkspace.builtInChecksByTracker &&
        typeof cloudWorkspace.builtInChecksByTracker === 'object'
          ? cloudWorkspace.builtInChecksByTracker
          : {};

      // Refresh local cache entries for offline fallback
      try {
        for (const [tid, tasks] of Object.entries(hydratedCustomTasks)) {
          localStorage.setItem(`devtrack_custom_tasks_${tid}`, JSON.stringify(tasks));
        }
        for (const [tid, checks] of Object.entries(hydratedBuiltInChecks)) {
          localStorage.setItem(`devtrack_builtin_checks_${tid}`, JSON.stringify(checks));
        }
      } catch {}

      setLearnerProfile(mergedProfile);
      setTrackers(hydratedTrackers);
      setActiveTrackerId(hydratedActiveId);
      setSelectedLessonId(null);
      setStreakDays(hydratedStreak);
      setDailyLogs(hydratedDailyLogs);
      setCustomTasksByTracker(hydratedCustomTasks);
      setBuiltInChecksByTracker(hydratedBuiltInChecks);

      if (cloudWorkspace.mettlewaySchedule) {
        const updatedSched = saveMettlewaySchedule({
          ...cloudWorkspace.mettlewaySchedule,
          streakDays: hydratedStreak,
        });
        setMettlewaySchedule(updatedSched);
      }

      setSessionEpoch(prev => prev + 1);

      setLastCloudSyncAt(cloudWorkspace.updatedAt || new Date().toISOString());
      showSmoothAlarmToast(
        `Signed in as ${payload.user.name} — loaded ${hydratedTrackers.length} synced ${
          hydratedTrackers.length === 1 ? 'course' : 'courses'
        }.`
      );

      setTimeout(() => {
        isHydratingFromCloudRef.current = false;
      }, 750);
    } else {
      // Newly created account or first login without cloud snapshot -> push current workspace immediately
      setLearnerProfile(mergedProfile);
      void pushWorkspaceToCloud({
        token: payload.token,
        userId: payload.user.userId,
        learnerProfile: mergedProfile,
      });
      showSmoothAlarmToast(
        payload.mode === 'signup'
          ? `Account created for ${payload.user.name} — your courses now sync across devices.`
          : `Signed in as ${payload.user.name} — your workspace is synced to your account.`
      );
    }
  };

  // Manual "Sync Now" handler in Account modal
  const handleManualSyncNow = async () => {
    await pushWorkspaceToCloud();
  };

  // Sign out cleanly: revoke server session token & clear local active workspace without deleting cloud data
  const handleSignOut = async () => {
    const token = authTokenRef.current;
    if (token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: buildAuthHeaders(token),
      }).catch(() => {});
    }

    isHydratingFromCloudRef.current = true;
    skipLocalPersistOnSignOutRef.current = true;
    authTokenRef.current = null;
    setAuthToken(null);
    setAuthUser(null);
    setLastCloudSyncAt(null);
    setCloudSyncError(null);

    try {
      const exactKeys = [
        'devtrack_learner_profile',
        'devtrack_trackers',
        'devtrack_active_tracker_id',
        'devtrack_streak',
        'devtrack_daily_logs',
        'devtrack_squads',
        'mettleway_schedule',
        'devtrack_ai_tutor_cache_v4',
        'devtrack_ai_recap_cache_v3',
        getUserScopedStorageKey(currentUserId, 'devtrack_trackers'),
        getUserScopedStorageKey(currentUserId, 'devtrack_active_tracker_id'),
        getUserScopedStorageKey(currentUserId, 'devtrack_daily_logs'),
      ];
      for (const k of exactKeys) {
        localStorage.removeItem(k);
      }

      const dynamicPrefixes = [
        'devtrack_custom_tasks_',
        'devtrack_builtin_checks_',
        'mettleway_schedule',
        'devtrack_user_',
      ];
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (
          key &&
          (dynamicPrefixes.some(prefix => key.startsWith(prefix)) || key.includes('__user_'))
        ) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        localStorage.removeItem(key);
      }
    } catch {}

    const guestProfile = createDefaultLearnerProfile('Software Engineer');
    const cleanSchedule: MettlewayScheduleData = {
      scheduledTime24: DEFAULT_METTLEWAY_CLASS_TIME_24,
      formattedTime12: formatTime24To12Hour(DEFAULT_METTLEWAY_CLASS_TIME_24),
      durationMinutes: DEFAULT_METTLEWAY_CLASS_DURATION_MINS,
      courseName: "Striver's A2Z DSA Master Path",
      streakDays: 4,
      xpEarned: 200,
      attendanceVerifiedToday: false,
      updatedAt: new Date().toISOString(),
    };
    setLearnerProfile(guestProfile);
    setTrackers(PRESET_TRACKERS);
    setActiveTrackerId(PRESET_TRACKERS[0]?.id || '');
    setSelectedLessonId(null);
    setStreakDays(4);
    setDailyLogs(INITIAL_DAILY_LOGS);
    setSquads(INITIAL_SQUADS);
    setCurrentSquadId(INITIAL_SQUADS[0]?.id || '');
    setCustomTasksByTracker({});
    setBuiltInChecksByTracker({});
    setMettlewaySchedule(cleanSchedule);
    setSessionEpoch(prev => prev + 1);
    showSmoothAlarmToast('Signed out. Log back in anytime on any device to restore your courses.');

    setTimeout(() => {
      isHydratingFromCloudRef.current = false;
      skipLocalPersistOnSignOutRef.current = false;
    }, 750);
  };

  // Task & checklist sync callbacks from TodaySession
  const handleCustomTasksChange = (trackerId: string, tasks: StudyTask[]) => {
    setCustomTasksByTracker(prev => ({ ...prev, [trackerId]: tasks }));
  };

  const handleBuiltInChecksChange = (trackerId: string, checks: Record<string, boolean>) => {
    setBuiltInChecksByTracker(prev => ({ ...prev, [trackerId]: checks }));
  };

  // Background synchronization with backend MongoDB account store (/api/account/sync)
  useEffect(() => {
    if (isHydratingFromCloudRef.current) return;
    const timer = setTimeout(() => {
      if (isHydratingFromCloudRef.current) return;
      void pushWorkspaceToCloud();
    }, 500);
    return () => clearTimeout(timer);
  }, [
    authToken,
    currentUserId,
    trackers,
    activeTrackerId,
    streakDays,
    dailyLogs,
    customTasksByTracker,
    builtInChecksByTracker,
    mettlewaySchedule,
    learnerProfile,
  ]);

  const activeTracker = React.useMemo(() => {
    const found = trackers.find(t => t.id === activeTrackerId) || trackers[0] || null;
    return found ? sanitizeAndSyncTracker(found) : null;
  }, [trackers, activeTrackerId]);

  const themeTokens = React.useMemo(
    () => getCourseThemeTokens(activeTracker?.category),
    [activeTracker?.category]
  );

  // Synchronize dependent state whenever active course, course URL, or learner profile changes
  useEffect(() => {
    if (!activeTracker) return;
    const nextUncompleted = getCurrentUncompletedLesson(activeTracker);
    setSquads(prevSquads =>
      prevSquads.map(sq => ({
        ...sq,
        members: sq.members.map(m =>
          m.isCurrentUser
            ? {
                ...m,
                name: `${learnerProfile.name || 'You'} (${learnerProfile.role})`,
                currentLesson: nextUncompleted?.title || `${activeTracker.title} (Completed)`,
              }
            : m
        ),
      }))
    );
  }, [activeTracker?.id, activeTracker?.sourceUrl, activeTracker?.title, learnerProfile.name, learnerProfile.role]);

  // Save learner profile and optionally sync schedule/pacing to active course
  const handleSaveProfile = (updatedProfile: LearnerProfile, syncToActiveCourse: boolean) => {
    setLearnerProfile(updatedProfile);
    if (syncToActiveCourse && activeTrackerId) {
      setTrackers(prev =>
        prev.map(t => (t.id === activeTrackerId ? applyProfilePacingToTracker(t, updatedProfile) : t))
      );
    }
  };

  // Complete student onboarding wizard -> save profile & redirect to personalized dashboard
  const handleCompleteOnboarding = (completedProfile: LearnerProfile) => {
    setLearnerProfile(completedProfile);
    if (activeTrackerId) {
      setTrackers(prev =>
        prev.map(t =>
          t.id === activeTrackerId ? applyProfilePacingToTracker(t, completedProfile) : t
        )
      );
    }
    if (authTokenRef.current) {
      fetch('/api/profile', {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: JSON.stringify({
          userId: currentUserId,
          profile: { ...completedProfile, userId: currentUserId },
        }),
      }).catch(() => {});
    }

    setIsOnboardingModalOpen(false);
    setActiveTab('dashboard');
  };

  const handleOpenOnboardingWizard = (mode: 'register' | 'onboarding' = 'onboarding') => {
    setOnboardingInitialMode(mode);
    setIsOnboardingModalOpen(true);
  };

  // Mark an entire course as 100% completed from Profile Course Analytics
  const handleMarkCourseCompleted = (trackerId: string) => {
    soundAlert.playCompletionChime();
    setTrackers(prev =>
      prev.map(t => (t.id === trackerId ? markEntireCourseCompleted(t) : t))
    );
  };

  // Reset a course back to Pending / Saved (0% progress)
  const handleResetCourseToPending = (trackerId: string) => {
    setTrackers(prev =>
      prev.map(t => (t.id === trackerId ? resetCourseToPending(t) : t))
    );
  };

  // Compute overall active course progress
  const courseStats = React.useMemo(
    () => calculateCourseProgress(activeTracker),
    [activeTracker]
  );

  // Toggle Mute
  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundAlert.isMuted = next;
  };

  // Background interval: Check if current time matches scheduled time
  useEffect(() => {
    const checkScheduledAlarm = () => {
      if (!activeTracker) return;

      const now = new Date();
      const currentDay = now.getDay();
      if (!activeTracker.studyDays.includes(currentDay)) return;

      const currentHour = now.getHours();
      const currentMin = now.getMinutes();

      const [targetHStr, targetMStr] = activeTracker.scheduledTime.split(':');
      const targetHour = parseInt(targetHStr || '20', 10);
      const targetMin = parseInt(targetMStr || '0', 10);

      const todayStr = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-${targetHour}:${targetMin}`;

      if (currentHour === targetHour && currentMin === targetMin && lastAlertFiredDate !== todayStr) {
        setLastAlertFiredDate(todayStr);
        soundAlert.playSessionAlertChime();
        soundAlert.fireNotification(`Time for Study: ${activeTracker.title}!`, {
          body: `Your daily ${activeTracker.dailyMinutesTarget}-minute study session is scheduled now. Let's make progress!`,
        });
        setScheduledAlertBanner(`Time to study! Your scheduled session for "${activeTracker.title}" has arrived (${activeTracker.scheduledTime}).`);
      }
    };

    const interval = setInterval(checkScheduledAlarm, 15000);
    return () => clearInterval(interval);
  }, [activeTracker, lastAlertFiredDate]);

  // Select and record last watched lesson for Continue Learning + verify attendance if within 30m of scheduled class time
  const handleSelectAndRecordLesson = (lessonId: string, targetTrackerId?: string) => {
    const effectiveId = targetTrackerId || activeTrackerId;
    setSelectedLessonId(lessonId);
    setTrackers(prev =>
      prev.map(t => (t.id === effectiveId ? recordLastWatchedLesson(t, lessonId) : t))
    );
    if (isWithinScheduledClassWindow(mettlewaySchedule.scheduledTime24, new Date(), 30)) {
      const verified = saveMettlewaySchedule({
        attendanceVerifiedToday: true,
        streakDays,
      });
      setMettlewaySchedule(verified);
    }
  };

  // Log daily study activity minutes
  const handleLogDailyStudyActivity = (minutes: number, lessonsIncrement: number = 0) => {
    const todayDate = new Date().toISOString().slice(0, 10);
    setDailyLogs(prev => {
      const existing = prev.find(d => d.date === todayDate);
      if (existing) {
        return prev.map(d =>
          d.date === todayDate
            ? {
                ...d,
                minutesStudied: d.minutesStudied + minutes,
                lessonsCompletedCount: d.lessonsCompletedCount + lessonsIncrement,
              }
            : d
        );
      }
      return [
        ...prev,
        {
          date: todayDate,
          minutesStudied: minutes,
          lessonsCompletedCount: lessonsIncrement,
        },
      ];
    });
  };

  // Complete a lesson
  const handleCompleteLesson = (lessonId: string, notes?: string, minutesStudied: number = 45) => {
    setTrackers(prevTrackers =>
      prevTrackers.map(t => {
        if (t.id !== activeTrackerId) return t;
        const completed = completeLessonInTracker(t, lessonId, notes);
        const nextUncompleted = getCurrentUncompletedLesson(completed);
        return recordLastWatchedLesson(completed, nextUncompleted?.id || lessonId);
      })
    );

    // Increment streak & log daily activity
    setStreakDays(prev => prev + 1);
    handleLogDailyStudyActivity(minutesStudied, 1);

    // Update squad member stats for current user
    setSquads(prevSquads =>
      prevSquads.map(sq => ({
        ...sq,
        members: sq.members.map(m => {
          if (m.isCurrentUser) {
            return {
              ...m,
              streakDays: m.streakDays + 1,
              weeklyMinutes: m.weeklyMinutes + minutesStudied,
              completedToday: true,
            };
          }
          return m;
        }),
      }))
    );
  };

  // Toggle lesson completed/uncompleted
  const handleToggleLesson = (lessonId: string) => {
    setTrackers(prevTrackers =>
      prevTrackers.map(t => {
        if (t.id !== activeTrackerId) return t;
        return {
          ...t,
          lastWatchedLessonId: lessonId,
          lastAccessedAt: new Date().toISOString(),
          modules: t.modules.map(mod => ({
            ...mod,
            lessons: mod.lessons.map(les => {
              if (les.id === lessonId) {
                const nextCompleted = !les.completed;
                if (nextCompleted) soundAlert.playCompletionChime();
                return {
                  ...les,
                  completed: nextCompleted,
                  completedAt: nextCompleted ? new Date().toISOString() : undefined,
                };
              }
              return les;
            }),
          })),
        };
      })
    );
  };

  // Update notes for a lesson (curriculum roadmap compatibility)
  const handleUpdateNotes = (lessonId: string, notes: string) => {
    setTrackers(prevTrackers =>
      prevTrackers.map(t => {
        if (t.id !== activeTrackerId) return t;
        return {
          ...t,
          modules: t.modules.map(mod => ({
            ...mod,
            lessons: mod.lessons.map(les => (les.id === lessonId ? { ...les, notes } : les)),
          })),
        };
      })
    );
  };

  // Structured Personal Video Notes handlers (Single Source of Truth across Lecture Player, My Notes, Dashboard & /api/notes)
  const syncNoteRecordToServer = (params: {
    id: string;
    courseId: string;
    lessonId: string;
    heading?: string;
    content: string;
    codeSnippet?: string;
    codeLanguage?: string;
    timestampInput: string;
    isBookmarked: boolean;
    conceptTag: string;
    tags?: NoteTag[];
  }) => {
    if (!authTokenRef.current) return;
    const secs = parseTimestampToSeconds(params.timestampInput);
    fetch('/api/notes', {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        userId: currentUserId,
        note: {
          id: params.id,
          userId: currentUserId,
          courseId: params.courseId,
          lessonId: params.lessonId,
          heading: params.heading || '',
          content: params.content,
          codeSnippet: params.codeSnippet || '',
          codeLanguage: params.codeLanguage || 'typescript',
          timestampSeconds: secs,
          formattedTimestamp: formatSecondsToTimestamp(secs),
          isBookmarked: params.isBookmarked,
          conceptTag: params.conceptTag,
          tags: params.tags || [],
        },
      }),
    }).catch(() => {});
  };

  const handleAddVideoNote = (params: {
    noteId?: string;
    userId?: string;
    lessonId: string;
    heading?: string;
    content: string;
    codeSnippet?: string;
    codeLanguage?: string;
    timestampInput: string;
    isBookmarked: boolean;
    conceptTag: string;
    tags?: NoteTag[];
  }) => {
    const effectiveNoteId = params.noteId || `note-${params.lessonId}-${Date.now()}`;
    setTrackers(prev =>
      prev.map(t =>
        t.id === activeTrackerId
          ? addVideoNoteToTracker(t, {
              ...params,
              noteId: effectiveNoteId,
              userId: currentUserId,
            })
          : t
      )
    );
    syncNoteRecordToServer({
      id: effectiveNoteId,
      courseId: activeTrackerId,
      lessonId: params.lessonId,
      heading: params.heading,
      content: params.content,
      codeSnippet: params.codeSnippet,
      codeLanguage: params.codeLanguage,
      timestampInput: params.timestampInput,
      isBookmarked: params.isBookmarked,
      conceptTag: params.conceptTag,
      tags: params.tags,
    });
  };

  const handleUpdateVideoNote = (params: {
    lessonId: string;
    noteId: string;
    heading?: string;
    content: string;
    codeSnippet?: string;
    codeLanguage?: string;
    timestampInput: string;
    isBookmarked: boolean;
    conceptTag: string;
    tags?: NoteTag[];
  }) => {
    setTrackers(prev =>
      prev.map(t => (t.id === activeTrackerId ? updateVideoNoteInTracker(t, params) : t))
    );
    syncNoteRecordToServer({
      id: params.noteId,
      courseId: activeTrackerId,
      lessonId: params.lessonId,
      heading: params.heading,
      content: params.content,
      codeSnippet: params.codeSnippet,
      codeLanguage: params.codeLanguage,
      timestampInput: params.timestampInput,
      isBookmarked: params.isBookmarked,
      conceptTag: params.conceptTag,
      tags: params.tags,
    });
  };

  const handleDeleteVideoNote = (lessonId: string, noteId: string) => {
    setTrackers(prev =>
      prev.map(t =>
        t.id === activeTrackerId ? deleteVideoNoteFromTracker(t, lessonId, noteId) : t
      )
    );
    if (authTokenRef.current) {
      fetch(`/api/notes/${encodeURIComponent(noteId)}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(),
        body: JSON.stringify({ userId: currentUserId }),
      }).catch(() => {});
    }
  };

  const handleToggleBookmarkVideoNote = (lessonId: string, noteId: string) => {
    setTrackers(prev =>
      prev.map(t =>
        t.id === activeTrackerId ? toggleBookmarkVideoNoteInTracker(t, lessonId, noteId) : t
      )
    );
  };

  // Multi-course centralized note handlers (used in My Notes Library)
  const handleUpdateNoteAcrossCourses = (params: {
    trackerId: string;
    lessonId: string;
    noteId: string;
    heading?: string;
    content: string;
    codeSnippet?: string;
    codeLanguage?: string;
    timestampInput: string;
    isBookmarked: boolean;
    conceptTag: string;
    tags?: NoteTag[];
  }) => {
    setTrackers(prev => updateNoteAcrossTrackers(prev, params));
    syncNoteRecordToServer({
      id: params.noteId,
      courseId: params.trackerId,
      lessonId: params.lessonId,
      heading: params.heading,
      content: params.content,
      codeSnippet: params.codeSnippet,
      codeLanguage: params.codeLanguage,
      timestampInput: params.timestampInput,
      isBookmarked: params.isBookmarked,
      conceptTag: params.conceptTag,
      tags: params.tags,
    });
  };

  const handleDeleteNoteAcrossCourses = (
    trackerId: string,
    lessonId: string,
    noteId: string
  ) => {
    setTrackers(prev => deleteNoteAcrossTrackers(prev, trackerId, lessonId, noteId));
    if (authTokenRef.current) {
      fetch(`/api/notes/${encodeURIComponent(noteId)}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(),
        body: JSON.stringify({ userId: currentUserId }),
      }).catch(() => {});
    }
  };

  const handleToggleBookmarkAcrossCourses = (
    trackerId: string,
    lessonId: string,
    noteId: string
  ) => {
    setTrackers(prev =>
      prev.map(t =>
        t.id === trackerId ? toggleBookmarkVideoNoteInTracker(t, lessonId, noteId) : t
      )
    );
  };

  // Advanced Course Library handlers
  const handleToggleFavoriteCourse = (trackerId: string) => {
    setTrackers(prev => prev.map(t => (t.id === trackerId ? toggleTrackerFavorite(t) : t)));
  };

  const handleToggleBookmarkCourse = (trackerId: string) => {
    setTrackers(prev => prev.map(t => (t.id === trackerId ? toggleTrackerBookmark(t) : t)));
  };

  const handleRecategorizeCourse = (trackerId: string, newCategory: string) => {
    setTrackers(prev =>
      prev.map(t => (t.id === trackerId ? { ...t, category: newCategory } : t))
    );
  };

  const handleDeleteCourse = (trackerId: string) => {
    const remaining = deleteTrackerFromList(trackers, trackerId);
    const nextList = remaining.length > 0 ? remaining : PRESET_TRACKERS;
    const nextActiveId = activeTrackerId === trackerId ? nextList[0]?.id || '' : activeTrackerId;
    setTrackers(nextList);
    if (activeTrackerId === trackerId) {
      setActiveTrackerId(nextActiveId);
    }
    if (authTokenRef.current) {
      void pushWorkspaceToCloud({ trackers: nextList, activeTrackerId: nextActiveId });
    }
  };

  const handleDeleteAllLearningData = () => {
    try {
      localStorage.removeItem('devtrack_trackers');
      localStorage.removeItem('devtrack_active_tracker_id');
      localStorage.removeItem('devtrack_streak');
      localStorage.removeItem('devtrack_daily_logs');
      localStorage.removeItem(getUserScopedStorageKey(currentUserId, 'devtrack_trackers'));
      localStorage.removeItem(getUserScopedStorageKey(currentUserId, 'devtrack_active_tracker_id'));
      localStorage.removeItem(getUserScopedStorageKey(currentUserId, 'devtrack_daily_logs'));
    } catch {}

    if (authTokenRef.current) {
      fetch('/api/account/data', {
        method: 'DELETE',
        headers: buildAuthHeaders(),
        body: JSON.stringify({ userId: currentUserId }),
      }).catch(() => {});
    }

    const cleanPresets = PRESET_TRACKERS.map(t => resetCourseToPending(t));
    setTrackers(cleanPresets);
    setActiveTrackerId(cleanPresets[0]?.id || '');
    setSelectedLessonId(null);
    setStreakDays(0);
    setDailyLogs([]);
    setCustomTasksByTracker({});
    setBuiltInChecksByTracker({});
  };

  // Save new tracker and immediately set as active course
  const handleSaveTracker = (
    newTracker: Tracker,
    options?: { openScheduleModal?: boolean }
  ) => {
    const sanitized = sanitizeAndSyncTracker({
      ...newTracker,
      lastAccessedAt: new Date().toISOString(),
      lastWatchedLessonId: newTracker.modules[0]?.lessons[0]?.id,
    });
    const nextTrackers = [sanitized, ...trackers.filter(t => t.id !== sanitized.id)];
    setTrackers(nextTrackers);
    setActiveTrackerId(sanitized.id);
    setSelectedLessonId(sanitized.modules[0]?.lessons[0]?.id || null);
    const updatedSched = saveMettlewaySchedule({
      scheduledTime24: sanitized.scheduledTime || mettlewaySchedule.scheduledTime24 || '16:00',
      durationMinutes: sanitized.dailyMinutesTarget || mettlewaySchedule.durationMinutes || 60,
      courseName: sanitized.title,
      streakDays,
    });
    setMettlewaySchedule(updatedSched);
    if (authTokenRef.current) {
      void pushWorkspaceToCloud({
        trackers: nextTrackers,
        activeTrackerId: sanitized.id,
        mettlewaySchedule: updatedSched,
      });
    }
    setActiveTab('today');
    if (options?.openScheduleModal !== false) {
      setIsLockScheduleModalOpen(true);
    } else {
      setIsLockScheduleModalOpen(false);
      showSmoothAlarmToast(
        `⚡ Daily Class Alarm locked for ${updatedSched.formattedTime12} (${updatedSched.durationMinutes} mins) — welcome to ${sanitized.title}!`
      );
    }
  };

  // Handle quick YouTube playlist paste to create roadmap and immediately open Lock Your Daily Class Schedule modal
  const handleQuickPastePlaylist = (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    const dynamicTracker = buildDynamicTrackerFromInput({
      inputUrl: trimmed,
      dailyMinutes: mettlewaySchedule.durationMinutes || 60,
      scheduledTime: mettlewaySchedule.scheduledTime24 || '16:00',
      studyDays: [1, 2, 3, 4, 5, 6],
      trackerId: `tracker-${Date.now()}`,
    });
    handleSaveTracker(dynamicTracker, { openScheduleModal: true });
    setQuickPlaylistUrl('');
  };

  // Run direct YouTube course topic search from the main dashboard header bar
  const handleRunHeaderCourseSearch = async (
    rawQuery: string,
    overrideOrder?: YouTubeSearchOrder
  ) => {
    const trimmed = rawQuery.trim();
    if (trimmed && detectSearchOrUrlMode(trimmed) === 'url') {
      setIsHeaderSearchModalOpen(false);
      handleQuickPastePlaylist(trimmed);
      return;
    }
    const activeOrder = overrideOrder ?? headerSearchOrder;
    const reqId = ++headerSearchRequestIdRef.current;

    setHeaderSearchQuery(trimmed);
    setIsHeaderSearchModalOpen(true);
    setIsHeaderSearching(true);
    setIsHeaderLoadingMore(false);
    setHeaderSearchNextPageToken(null);

    const resp = await fetchYouTubeCourseSearch(trimmed, {
      maxResults: DEFAULT_YOUTUBE_SEARCH_MAX_RESULTS,
      order: activeOrder,
    });
    if (headerSearchRequestIdRef.current !== reqId) return;

    setHeaderSearchResults(resp.results);
    setHeaderSearchSource(resp.source);
    setHeaderSearchNotice(resp.notice);
    setHeaderSearchNextPageToken(resp.nextPageToken ?? null);
    setHeaderSearchTotalResults(resp.totalResults);
    setHeaderLastSearchedQuery(trimmed);
    setIsHeaderSearching(false);
  };

  // Append next page of playlists when clicking "Load More Courses"
  const handleLoadMoreHeaderCourses = async () => {
    if (!headerSearchNextPageToken || isHeaderLoadingMore || isHeaderSearching) return;
    const reqId = headerSearchRequestIdRef.current;
    setIsHeaderLoadingMore(true);

    try {
      const resp = await fetchYouTubeCourseSearch(headerLastSearchedQuery, {
        maxResults: DEFAULT_YOUTUBE_SEARCH_MAX_RESULTS,
        pageToken: headerSearchNextPageToken,
        order: headerSearchOrder,
      });
      if (headerSearchRequestIdRef.current !== reqId) return;

      setHeaderSearchResults(prev => mergeUniquePlaylistPages(prev, resp.results));
      setHeaderSearchNextPageToken(resp.nextPageToken ?? null);
      if (resp.totalResults > 0) {
        setHeaderSearchTotalResults(prev => Math.max(prev, resp.totalResults));
      }
      setHeaderSearchSource(resp.source);
      setHeaderSearchNotice(resp.notice);
    } finally {
      if (headerSearchRequestIdRef.current === reqId) {
        setIsHeaderLoadingMore(false);
      }
    }
  };

  const handleHeaderSortOrderChange = (nextOrder: YouTubeSearchOrder) => {
    setHeaderSearchOrder(nextOrder);
    handleRunHeaderCourseSearch(headerLastSearchedQuery, nextOrder);
  };

  // Enroll a searched playlist into a new Mettleway. course roadmap & immediately open LockDailyScheduleModal
  const handleEnrollHeaderSearchedPlaylist = async (playlist: YouTubePlaylistSearchItem) => {
    setHeaderEnrollingPlaylistId(playlist.playlistId);
    try {
      const tracker = await enrollSearchedPlaylistToTracker(playlist, {
        dailyMinutes: mettlewaySchedule.durationMinutes || 60,
        scheduledTime: mettlewaySchedule.scheduledTime24 || '16:00',
        studyDays: [1, 2, 3, 4, 5, 6],
      });
      setIsHeaderSearchModalOpen(false);
      setQuickPlaylistUrl('');
      handleSaveTracker(tracker, { openScheduleModal: true });
    } finally {
      setHeaderEnrollingPlaylistId(null);
    }
  };

  // Handle Dual-Mode submission from the main header bar
  const handleHeaderDualModeSubmit = (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      if (headerInputMode === 'search') {
        handleRunHeaderCourseSearch('');
      }
      return;
    }
    if (detectSearchOrUrlMode(trimmed) === 'url') {
      handleQuickPastePlaylist(trimmed);
    } else {
      setHeaderInputMode('search');
      handleRunHeaderCourseSearch(trimmed);
    }
  };

  // Update schedule configuration & smoothly return to main platform page when saved
  const handleUpdateSchedule = (
    newTime: string,
    newDuration: number,
    newDays: number[],
    options?: { returnToPlatform?: boolean; toastMessage?: string }
  ) => {
    setTrackers(prev =>
      prev.map(t =>
        t.id === activeTrackerId
          ? {
              ...t,
              scheduledTime: newTime,
              dailyMinutesTarget: newDuration,
              studyDays: newDays,
            }
          : t
      )
    );
    const updatedSched = saveMettlewaySchedule({
      scheduledTime24: newTime,
      durationMinutes: newDuration,
      courseName: activeTracker?.title || mettlewaySchedule.courseName,
      streakDays,
    });
    setMettlewaySchedule(updatedSched);
    if (options?.returnToPlatform !== false) {
      setIsLockScheduleModalOpen(false);
      setActiveTab('today');
      showSmoothAlarmToast(
        options?.toastMessage ||
          `⚡ Daily Class Alarm locked for ${updatedSched.formattedTime12} (${updatedSched.durationMinutes} mins) — back to your learning workspace!`
      );
    }
  };

  // Send cheer in squad
  const handleSendCheer = (memberId: string) => {
    setSquads(prev =>
      prev.map(sq => {
        if (sq.id !== currentSquadId) return sq;
        return {
          ...sq,
          members: sq.members.map(m => (m.id === memberId ? { ...m, cheerCount: m.cheerCount + 1 } : m)),
        };
      })
    );
  };

  // Nudge teammate
  const handleNudge = (_memberId: string) => {
    // Recorded in feed
  };

  // Join squad
  const handleJoinSquad = (code: string) => {
    const existing = squads.find(s => s.inviteCode.toUpperCase() === code.toUpperCase());
    if (existing) {
      setCurrentSquadId(existing.id);
    } else {
      const newSquad: StudySquad = {
        id: `squad-${Date.now()}`,
        name: `Cohort ${code}`,
        trackName: activeTracker?.title || 'Engineering & Career Upskilling',
        description: `Custom study cohort joined with code ${code}`,
        inviteCode: code,
        squadGoal: 'Master core concepts and keep daily streak alive',
        totalGoalCompletedPercent: 15,
        members: [
          {
            id: 'member-user',
            name: `${learnerProfile.name || 'You'} (${learnerProfile.role})`,
            avatarUrl: '/src/assets/images/avatar_student_alex_1793187697984.jpg',
            streakDays: streakDays,
            weeklyMinutes: 180,
            currentLesson: 'Active Module',
            completedToday: false,
            cheerCount: 0,
            isCurrentUser: true,
          },
        ],
      };
      setSquads(prev => [newSquad, ...prev]);
      setCurrentSquadId(newSquad.id);
    }
  };

  // Create squad
  const handleCreateSquad = (name: string, track: string, goal: string) => {
    const newSquad: StudySquad = {
      id: `squad-${Date.now()}`,
      name,
      trackName: track || activeTracker?.title || 'Continuous Upskilling',
      description: `Active study squad created by you for peer accountability.`,
      inviteCode: `DEV-${Math.floor(1000 + Math.random() * 9000)}`,
      squadGoal: goal || 'Finish all scheduled lessons on time',
      totalGoalCompletedPercent: 0,
      members: [
        {
          id: 'member-user',
          name: `${learnerProfile.name || 'You'} (${learnerProfile.role})`,
          avatarUrl: '/src/assets/images/avatar_student_alex_1793187697984.jpg',
          streakDays: streakDays,
          weeklyMinutes: 120,
          currentLesson: 'Active Session',
          completedToday: false,
          cheerCount: 0,
          isCurrentUser: true,
        },
      ],
    };
    setSquads(prev => [newSquad, ...prev]);
    setCurrentSquadId(newSquad.id);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900 font-sans">
      {/* Smooth Floating Confirmation Toast when Alarm is Locked & Returned to Platform */}
      {alarmConfirmationToast && (
        <div
          data-testid="alarm-confirmation-toast"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-6 sm:right-6 sm:max-w-md z-50 bg-zinc-950 text-amber-300 px-4 py-3 rounded-xl shadow-2xl border border-amber-500/50 text-xs sm:text-sm font-bold flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{alarmConfirmationToast}</span>
          <button
            type="button"
            onClick={() => setAlarmConfirmationToast(null)}
            aria-label="Dismiss notification"
            className="p-1 text-zinc-400 hover:text-white rounded cursor-pointer ml-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Scheduled Alert Floating Banner if fired */}
      {scheduledAlertBanner && (
        <div className="bg-indigo-600 text-white px-4 py-3 flex items-center justify-between text-xs sm:text-sm font-medium z-50">
          <div className="flex items-center gap-2 max-w-4xl mx-auto">
            <Bell className="w-4 h-4" />
            <span>{scheduledAlertBanner}</span>
            <button
              onClick={() => {
                setActiveTab('today');
                setScheduledAlertBanner(null);
              }}
              className="ml-3 px-3 py-1 bg-white text-indigo-700 rounded-md font-semibold hover:bg-indigo-50 cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Play className="w-3 h-3 fill-indigo-700" />
              <span>Start Now</span>
            </button>
          </div>
          <button
            onClick={() => setScheduledAlertBanner(null)}
            className="p-1 hover:bg-indigo-700 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Bar Navigation */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        streakDays={streakDays}
        isMuted={isMuted}
        toggleMute={handleToggleMute}
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
        onOpenAboutModal={() => setIsAboutModalOpen(true)}
        scheduledTime={mettlewaySchedule.scheduledTime24 || activeTracker?.scheduledTime || '16:00'}
        isDeepWork={isDeepWork}
        onToggleDeepWork={handleToggleDeepWork}
        learnerName={learnerProfile.name}
        learnerAvatarUrl={learnerProfile.avatarUrl || DEFAULT_AVATAR_OPTIONS[0].url}
        isProfileCreated={isLearnerProfileCreated(learnerProfile)}
        onOpenCreateProfile={() => handleOpenOnboardingWizard('register')}
        isMentorHubActive={activeTab === 'mentor' && mentorSubTab === 'hub'}
        onOpenMentorHub={() => {
          setMentorSubTab('hub');
          setActiveTab('mentor');
        }}
        authUser={authUser}
        isSyncingCloud={isSyncingCloud}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Mettleway. Obsidian Dark Workspace Status Strip (Course Selector, Search/Import Bar & Daily Class Streak) */}
      {!isDeepWork && (
        <div
          data-testid="workspace-status-strip"
          className="bg-zinc-950 border-b border-zinc-800 text-zinc-200"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2 text-xs">
            {/* Left: Active Study Course Selector + Dual-Mode Search & Import Bar */}
            <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 min-w-0">
              <label
                htmlFor="active-course-select"
                className="font-bold text-amber-400 flex items-center gap-1.5 shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                <span>Course:</span>
              </label>
              <select
                id="active-course-select"
                value={activeTracker?.id || ''}
                onChange={e => {
                  const nextId = e.target.value;
                  setActiveTrackerId(nextId);
                  setSelectedLessonId(null);
                  const found = trackers.find(t => t.id === nextId);
                  if (found) {
                    const updated = saveMettlewaySchedule({ courseName: found.title });
                    setMettlewaySchedule(updated);
                  }
                }}
                className="bg-zinc-900 border border-zinc-700 text-zinc-100 font-semibold rounded-lg px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none cursor-pointer max-w-[180px] truncate shrink-0"
              >
                {trackers.map(t => (
                  <option key={t.id} value={t.id} className="bg-zinc-900 text-zinc-100">
                    {t.title} ({t.category})
                  </option>
                ))}
              </select>

              {/* Dual-Mode Search & Import Bar: Search Courses OR Paste Playlist URL */}
              <div
                data-testid="header-dual-mode-bar"
                className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 bg-zinc-900 border border-zinc-700/90 rounded-xl p-1 min-w-0"
              >
                <div className="flex items-center bg-zinc-950 rounded-lg p-0.5 border border-zinc-800 shrink-0">
                  <button
                    type="button"
                    data-testid="header-mode-search-btn"
                    onClick={() => setHeaderInputMode('search')}
                    className={`px-2 py-1 rounded-md text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                      headerInputMode === 'search'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    🔍 Search Courses
                  </button>
                  <button
                    type="button"
                    data-testid="header-mode-url-btn"
                    onClick={() => setHeaderInputMode('url')}
                    className={`px-2 py-1 rounded-md text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                      headerInputMode === 'url'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    🔗 Paste Playlist URL
                  </button>
                </div>

                <div className="relative flex items-center min-w-0">
                  {headerInputMode === 'search' ? (
                    <Search className="w-3.5 h-3.5 text-amber-400 absolute left-2.5 pointer-events-none" />
                  ) : (
                    <Youtube className="w-3.5 h-3.5 text-amber-400 absolute left-2.5 pointer-events-none" />
                  )}
                  <input
                    type="text"
                    data-testid="quick-paste-playlist-input"
                    value={quickPlaylistUrl}
                    onChange={e => {
                      const val = e.target.value;
                      setQuickPlaylistUrl(val);
                      if (headerInputMode === 'url' && /youtu\.?be/i.test(val.trim())) {
                        handleQuickPastePlaylist(val);
                      }
                    }}
                    onPaste={e => {
                      const pasted = e.clipboardData?.getData('text') || '';
                      if (pasted.trim() && detectSearchOrUrlMode(pasted) === 'url') {
                        e.preventDefault();
                        handleQuickPastePlaylist(pasted);
                      }
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleHeaderDualModeSubmit(quickPlaylistUrl);
                      }
                    }}
                    placeholder={
                      headerInputMode === 'search'
                        ? 'Search Python, React JS, DSA...'
                        : 'Paste YouTube playlist URL...'
                    }
                    aria-label={
                      headerInputMode === 'search'
                        ? 'Search YouTube courses by topic'
                        : 'Paste YouTube playlist URL to create roadmap'
                    }
                    className="bg-zinc-950 border border-zinc-800 focus:border-amber-500 text-zinc-100 placeholder-zinc-400 rounded-lg pl-8 pr-2.5 py-1 text-xs w-44 sm:w-48 xl:w-52 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>

                <button
                  type="button"
                  data-testid="header-course-search-submit"
                  onClick={() => handleHeaderDualModeSubmit(quickPlaylistUrl)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold text-[11px] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {headerInputMode === 'search' ? 'Search' : 'Import'}
                </button>
              </div>
            </div>

            {/* Right: Daily Class & Attendance Streak Status Badge */}
            <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 ml-auto shrink-0">
              <button
                type="button"
                data-testid="mettleway-daily-class-badge"
                onClick={() => setIsLockScheduleModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-amber-500/50 text-amber-400 font-extrabold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                title="Click to lock your daily class schedule & sync to Google Calendar"
              >
                <span>{formatMettlewayDailyClassBadge(mettlewaySchedule.scheduledTime24)}</span>
                <span className="font-mono text-amber-300">({streakDays}d)</span>
              </button>

              {/* Highlight "Attendance Verified (+50 XP)" badge if within 30 mins of scheduled class time */}
              {(isWithinScheduledClassWindow(mettlewaySchedule.scheduledTime24, new Date(), 30) ||
                mettlewaySchedule.attendanceVerifiedToday) && (
                <span
                  data-testid="attendance-verified-badge"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 text-zinc-950 font-extrabold text-xs whitespace-nowrap shrink-0 shadow-sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-zinc-950" />
                  <span>Attendance Verified (+50 XP)</span>
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main View Router */}
      <main className="flex-1 pb-16">
        {activeTab === 'today' && (
          <TodaySession
            key={`${sessionEpoch}-${activeTracker?.id || 'no-tracker'}`}
            activeTracker={activeTracker}
            streakDays={streakDays}
            onCompleteLesson={handleCompleteLesson}
            onToggleLesson={handleToggleLesson}
            onSwitchToMentor={() => setActiveTab('mentor')}
            onSwitchToCurriculum={() => setActiveTab('curriculum')}
            onOpenCreateModal={() => setIsCreateModalOpen(true)}
            isDeepWork={isDeepWork}
            onToggleDeepWork={handleToggleDeepWork}
            learnerProfile={learnerProfile}
            onOpenProfileModal={() => setActiveTab('profile')}
            allTrackers={trackers}
            selectedLessonId={selectedLessonId}
            onSelectLesson={lessonId => handleSelectAndRecordLesson(lessonId)}
            onOpenNotesLibrary={() => setActiveTab('notes')}
            mettlewaySchedule={mettlewaySchedule}
            onOpenLockScheduleModal={() => setIsLockScheduleModalOpen(true)}
            onAddVideoNote={handleAddVideoNote}
            onUpdateVideoNote={handleUpdateVideoNote}
            onDeleteVideoNote={handleDeleteVideoNote}
            onToggleBookmarkVideoNote={handleToggleBookmarkVideoNote}
            syncedCustomTasks={activeTracker ? customTasksByTracker[activeTracker.id] : undefined}
            syncedBuiltInChecks={
              activeTracker ? builtInChecksByTracker[activeTracker.id] : undefined
            }
            onCustomTasksChange={handleCustomTasksChange}
            onBuiltInChecksChange={handleBuiltInChecksChange}
          />
        )}

        {activeTab === 'dashboard' && (
          <StudentDashboardView
            trackers={trackers}
            activeTrackerId={activeTracker?.id || ''}
            streakDays={streakDays}
            dailyLogs={dailyLogs}
            learnerProfile={learnerProfile}
            mettlewaySchedule={mettlewaySchedule}
            onOpenLockScheduleModal={() => setIsLockScheduleModalOpen(true)}
            onResumeCourseLesson={(trackerId, lessonId) => {
              setActiveTrackerId(trackerId);
              handleSelectAndRecordLesson(lessonId, trackerId);
              setActiveTab('today');
            }}
            onOpenCourseLibrary={() => setActiveTab('library')}
            onOpenCreateModal={() => setIsCreateModalOpen(true)}
            onOpenSyllabus={trackerId => {
              setActiveTrackerId(trackerId);
              setActiveTab('curriculum');
            }}
            onOpenMentor={trackerId => {
              setActiveTrackerId(trackerId);
              setActiveTab('mentor');
            }}
            onLogDailyStudyActivity={mins => handleLogDailyStudyActivity(mins, 0)}
            onOpenNotesLibrary={() => setActiveTab('notes')}
            onOpenMyProfile={() => setActiveTab('profile')}
            onOpenOnboardingWizard={mode => handleOpenOnboardingWizard(mode)}
          />
        )}

        {activeTab === 'notes' && (
          <MyNotesLibraryView
            trackers={trackers}
            userId={currentUserId}
            learnerName={learnerProfile.name}
            learnerRole={learnerProfile.currentDegree || learnerProfile.role}
            onOpenCourseAndLecture={(trackerId, lessonId) => {
              setActiveTrackerId(trackerId);
              if (lessonId) {
                handleSelectAndRecordLesson(lessonId, trackerId);
              }
              setActiveTab('today');
            }}
            onUpdateNoteAcrossCourses={handleUpdateNoteAcrossCourses}
            onDeleteNoteAcrossCourses={handleDeleteNoteAcrossCourses}
            onToggleBookmarkAcrossCourses={handleToggleBookmarkAcrossCourses}
          />
        )}

        {activeTab === 'profile' && (
          <MyProfileView
            profile={learnerProfile}
            trackers={trackers}
            activeTrackerId={activeTracker?.id || ''}
            authToken={authToken}
            onSaveProfile={handleSaveProfile}
            onOpenOnboardingWizard={mode => handleOpenOnboardingWizard(mode)}
            onResumeOrSelectCourse={(trackerId, lessonId) => {
              setActiveTrackerId(trackerId);
              if (lessonId) {
                handleSelectAndRecordLesson(lessonId, trackerId);
              }
              setActiveTab('today');
            }}
            onOpenCreateCourseModal={() => setIsCreateModalOpen(true)}
            onMarkCourseCompleted={handleMarkCourseCompleted}
            onResetCourseToPending={handleResetCourseToPending}
          />
        )}

        {activeTab === 'library' && (
          <CourseLibraryView
            trackers={trackers}
            activeTrackerId={activeTracker?.id || ''}
            onSelectAndResumeCourse={(trackerId, lessonId) => {
              setActiveTrackerId(trackerId);
              if (lessonId) {
                handleSelectAndRecordLesson(lessonId, trackerId);
              }
              setActiveTab('today');
            }}
            onOpenSyllabus={trackerId => {
              setActiveTrackerId(trackerId);
              setActiveTab('curriculum');
            }}
            onToggleFavorite={handleToggleFavoriteCourse}
            onToggleBookmark={handleToggleBookmarkCourse}
            onRecategorizeCourse={handleRecategorizeCourse}
            onDeleteCourse={handleDeleteCourse}
            onDeleteAllLearningData={handleDeleteAllLearningData}
            onOpenCreateModal={() => setIsCreateModalOpen(true)}
          />
        )}

        {activeTab === 'curriculum' && activeTracker && (
          <CurriculumRoadmap
            key={activeTracker.id}
            tracker={activeTracker}
            onToggleLesson={handleToggleLesson}
            onUpdateNotes={handleUpdateNotes}
            onOpenCreateModal={() => setIsCreateModalOpen(true)}
            onSelectLessonInSession={lessonId => {
              handleSelectAndRecordLesson(lessonId);
              setActiveTab('today');
            }}
          />
        )}

        {activeTab === 'mentor' && activeTracker && (
          <AIMentorView
            key={activeTracker.id}
            tracker={activeTracker}
            streakDays={streakDays}
            allTrackers={trackers}
            learnerName={learnerProfile.name}
            learnerRole={learnerProfile.currentDegree || learnerProfile.role}
            activeSubTab={mentorSubTab}
            onSubTabChange={setMentorSubTab}
          />
        )}

        {activeTab === 'squads' && (
          <StudySquadsView
            squads={squads}
            currentSquadId={currentSquadId}
            onSelectSquad={setCurrentSquadId}
            onSendCheer={handleSendCheer}
            onNudge={handleNudge}
            onJoinSquad={handleJoinSquad}
            onCreateSquad={handleCreateSquad}
          />
        )}

        {activeTab === 'schedule' && activeTracker && (
          <ScheduleAlertsView
            key={activeTracker.id}
            tracker={activeTracker}
            onUpdateSchedule={handleUpdateSchedule}
            onReturnToPlatform={() => setActiveTab('today')}
          />
        )}
      </main>

      {/* In-App YouTube Course Discovery Modal (Obsidian Dark + Forge Amber) */}
      {isHeaderSearchModalOpen && (
        <div
          data-testid="header-course-search-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget && !headerEnrollingPlaylistId) {
              setIsHeaderSearchModalOpen(false);
            }
          }}
        >
          <div className="bg-zinc-950 text-zinc-100 rounded-2xl border border-zinc-800 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                  Search &amp; Discover YouTube Courses on Mettleway
                  <span className="text-amber-400">.</span>
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Pick any YouTube course playlist to import its lectures and immediately lock your daily Google Calendar class alarm.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close course search"
                disabled={Boolean(headerEnrollingPlaylistId)}
                onClick={() => setIsHeaderSearchModalOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Input & Quick Topic Row */}
            <div className="px-5 py-4 border-b border-zinc-800/80 bg-zinc-900/40 space-y-3">
              <form
                onSubmit={e => {
                  e.preventDefault();
                  handleRunHeaderCourseSearch(headerSearchQuery);
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    type="text"
                    data-testid="header-modal-search-input"
                    value={headerSearchQuery}
                    onChange={e => setHeaderSearchQuery(e.target.value)}
                    placeholder="Search topics (Python Full Course, React JS, DSA) or paste a YouTube playlist URL..."
                    className="w-full text-xs sm:text-sm pl-10 pr-3 py-2.5 bg-zinc-900 border border-zinc-700 focus:border-amber-500 rounded-xl text-zinc-100 placeholder-zinc-400 focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="header-modal-search-submit"
                  disabled={isHeaderSearching}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
                >
                  {isHeaderSearching ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>Search Courses</span>
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-zinc-400 mr-1">
                  Popular topics:
                </span>
                {QUICK_COURSE_SEARCH_TOPICS.map(topic => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => handleRunHeaderCourseSearch(topic)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      headerSearchQuery.toLowerCase() === topic.toLowerCase()
                        ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-amber-500/50 hover:text-amber-300'
                    }`}
                  >
                    {topic}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Obsidian Dark Results Grid */}
            <div className="p-5 overflow-y-auto flex-1">
              <YouTubeCourseSearchResults
                results={headerSearchResults}
                isLoading={isHeaderSearching}
                isLoadingMore={isHeaderLoadingMore}
                enrollingPlaylistId={headerEnrollingPlaylistId}
                query={headerLastSearchedQuery}
                source={headerSearchSource}
                notice={headerSearchNotice}
                totalResults={headerSearchTotalResults}
                nextPageToken={headerSearchNextPageToken}
                onLoadMore={handleLoadMoreHeaderCourses}
                sortOrder={headerSearchOrder}
                onSortOrderChange={handleHeaderSortOrderChange}
                minLectures={headerSearchMinLectures}
                onMinLecturesChange={setHeaderSearchMinLectures}
                onEnrollPlaylist={handleEnrollHeaderSearchedPlaylist}
                columns={3}
              />
            </div>
          </div>
        </div>
      )}

      {/* Create / Import Tracker Modal */}
      <CreateTrackerModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSaveTracker={handleSaveTracker}
      />

      {/* Mettleway. Accountability Modal: Lock Your Daily Class Schedule */}
      <LockDailyScheduleModal
        isOpen={isLockScheduleModalOpen}
        onClose={() => setIsLockScheduleModalOpen(false)}
        courseName={activeTracker?.title || mettlewaySchedule.courseName}
        streakDays={streakDays}
        scheduleData={mettlewaySchedule}
        onSaveSchedule={(updated, toastMessage) => {
          setMettlewaySchedule(updated);
          if (activeTracker) {
            setTrackers(prev =>
              prev.map(t =>
                t.id === activeTracker.id
                  ? {
                      ...t,
                      scheduledTime: updated.scheduledTime24,
                      dailyMinutesTarget: updated.durationMinutes,
                    }
                  : t
              )
            );
          }
          if (toastMessage) {
            setActiveTab('today');
            showSmoothAlarmToast(toastMessage);
          }
        }}
      />

      {/* About Mettleway. Modal (Opened by clicking top-left "Mettleway." brand mark) */}
      <AboutMettlewayModal
        isOpen={isAboutModalOpen}
        onClose={() => setIsAboutModalOpen(false)}
      />

      {/* Multi-Step Student Onboarding & Registration Modal */}
      <StudentOnboardingModal
        isOpen={isOnboardingModalOpen}
        onClose={() => setIsOnboardingModalOpen(false)}
        currentProfile={learnerProfile}
        authToken={authToken}
        initialMode={onboardingInitialMode}
        onCompleteOnboarding={handleCompleteOnboarding}
      />

      {/* Cross-Device Account Authentication & MongoDB Cloud Sync Modal */}
      <AuthAccountModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        authUser={authUser}
        savedCoursesCount={trackers.length}
        isSyncing={isSyncingCloud}
        lastSyncedAt={lastCloudSyncAt}
        syncError={cloudSyncError}
        onAuthSuccess={handleAuthSuccess}
        onSyncNow={handleManualSyncNow}
        onSignOut={handleSignOut}
      />

      {/* Universal Learner Profile, Course Tracking & Flexible Goal Pacing Modal */}
      <LearnerProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        profile={learnerProfile}
        onSaveProfile={handleSaveProfile}
        trackers={trackers}
        activeTrackerId={activeTrackerId}
        onSelectTracker={id => {
          setActiveTrackerId(id);
          setActiveTab('today');
        }}
        onMarkCourseCompleted={handleMarkCourseCompleted}
        onResetCourseToPending={handleResetCourseToPending}
        onOpenCreateCourse={() => setIsCreateModalOpen(true)}
      />
    </div>
  );
}

