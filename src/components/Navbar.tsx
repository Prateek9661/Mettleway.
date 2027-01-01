import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  EyeOff,
  Shield,
  Menu,
  NotebookPen,
  Map,
  Users,
  Clock,
  User,
  Info,
  Check,
  Volume2,
  VolumeX,
  UserPlus,
  GraduationCap,
  LogIn,
  LogOut,
  Cloud,
  RefreshCw,
} from 'lucide-react';
import {
  NavTab,
  formatTime24To12Hour,
  DEFAULT_AVATAR_OPTIONS,
} from '../utils/studyWorkspaceLogic';
import { AuthUserSummary } from './AuthAccountModal';

interface NavbarProps {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  streakDays: number;
  isMuted: boolean;
  toggleMute: () => void;
  onOpenCreateModal: () => void;
  onOpenAboutModal: () => void;
  scheduledTime: string;
  isDeepWork: boolean;
  onToggleDeepWork: () => void;
  learnerName?: string;
  learnerAvatarUrl?: string;
  isProfileCreated?: boolean;
  onOpenCreateProfile?: () => void;
  isMentorHubActive?: boolean;
  onOpenMentorHub?: () => void;
  authUser?: AuthUserSummary | null;
  isSyncingCloud?: boolean;
  onOpenAuthModal?: () => void;
  onSignOut?: () => void;
}

const SECONDARY_TABS: NavTab[] = ['notes', 'curriculum', 'squads', 'schedule'];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  isMuted,
  toggleMute,
  onOpenCreateModal,
  onOpenAboutModal,
  scheduledTime,
  isDeepWork,
  onToggleDeepWork,
  learnerName = 'Learner',
  learnerAvatarUrl,
  isProfileCreated = true,
  onOpenCreateProfile,
  isMentorHubActive = false,
  onOpenMentorHub,
  authUser = null,
  isSyncingCloud = false,
  onOpenAuthModal,
  onSignOut,
}) => {
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const triggerButtonRef = useRef<HTMLButtonElement | null>(null);

  const formattedClassTime = formatTime24To12Hour(scheduledTime || '16:00');
  const avatarSrc = learnerAvatarUrl || DEFAULT_AVATAR_OPTIONS[0].url;
  const isSecondaryRouteActive = SECONDARY_TABS.includes(activeTab) || isMentorHubActive;

  // Close dropdown automatically on outside click or Escape key
  useEffect(() => {
    if (!isMoreMenuOpen) return;

    const handleOutsideClick = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setIsMoreMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsMoreMenuOpen(false);
        triggerButtonRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMoreMenuOpen]);

  const handleSelectRoute = (tab: NavTab) => {
    setActiveTab(tab);
    setIsMoreMenuOpen(false);
  };

  const handleSelectAbout = () => {
    setIsMoreMenuOpen(false);
    onOpenAboutModal();
  };

  return (
    <header
      className={`sticky top-0 z-40 backdrop-blur-md border-b transition-colors duration-300 ${
        isDeepWork
          ? 'bg-zinc-950/98 border-zinc-800 text-white'
          : 'bg-zinc-950/95 border-zinc-800 text-zinc-100'
      }`}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 sm:gap-4 h-16">
          {/* Left + Center-Left: Brand Mark & Max 4 Primary Tabs */}
          <div className="flex items-center gap-3 sm:gap-8 min-w-0">
            <button
              type="button"
              data-testid="brand-wordmark"
              aria-haspopup="dialog"
              title="About Mettleway."
              onClick={onOpenAboutModal}
              className="text-lg sm:text-xl font-extrabold tracking-tight transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-md px-1 -ml-1 text-white hover:text-amber-400"
            >
              Mettleway<span className="text-amber-500">.</span>
            </button>

            {isDeepWork ? (
              <div className="hidden md:flex items-center gap-5 text-xs font-medium text-zinc-300">
                <span className="flex items-center gap-2 text-amber-400 font-semibold whitespace-nowrap shrink-0">
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Deep Work Active · Non-essential views hidden</span>
                </span>
                <span aria-hidden="true" className="text-zinc-700">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('today')}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'today'
                      ? 'border-amber-500 text-amber-400 font-semibold'
                      : 'border-transparent text-zinc-400 hover:text-white'
                  }`}
                >
                  Active Session
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('mentor')}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'mentor'
                      ? 'border-amber-500 text-amber-400 font-semibold'
                      : 'border-transparent text-zinc-400 hover:text-white'
                  }`}
                >
                  Mentor
                </button>
              </div>
            ) : (
              <nav
                aria-label="Primary navigation"
                className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-300"
              >
                <button
                  type="button"
                  data-testid="nav-tab-today"
                  onClick={() => setActiveTab('today')}
                  className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 cursor-pointer ${
                    activeTab === 'today'
                      ? 'border-amber-500 text-amber-400 font-semibold'
                      : 'border-transparent hover:text-white hover:border-zinc-600'
                  }`}
                >
                  Tasks
                </button>
                <button
                  type="button"
                  data-testid="nav-tab-dashboard"
                  onClick={() => setActiveTab('dashboard')}
                  className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 cursor-pointer ${
                    activeTab === 'dashboard'
                      ? 'border-amber-500 text-amber-400 font-semibold'
                      : 'border-transparent hover:text-white hover:border-zinc-600'
                  }`}
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  data-testid="nav-tab-library"
                  onClick={() => setActiveTab('library')}
                  className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 cursor-pointer ${
                    activeTab === 'library'
                      ? 'border-amber-500 text-amber-400 font-semibold'
                      : 'border-transparent hover:text-white hover:border-zinc-600'
                  }`}
                >
                  Library
                </button>
                <button
                  type="button"
                  data-testid="nav-tab-mentor"
                  onClick={() => setActiveTab('mentor')}
                  className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 cursor-pointer ${
                    activeTab === 'mentor'
                      ? 'border-amber-500 text-amber-400 font-semibold'
                      : 'border-transparent hover:text-white hover:border-zinc-600'
                  }`}
                >
                  Mentor
                </button>
              </nav>
            )}
          </div>

          {/* Right: + Add Course, Deep Work Toggle, Sign In / Account, Circular Profile Avatar & Hamburger Menu */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {isDeepWork ? (
              <button
                type="button"
                data-testid="nav-toggle-deep-work"
                onClick={onToggleDeepWork}
                className="px-4 py-2 text-xs font-extrabold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Exit Deep Work
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="navbar-add-course-btn"
                  onClick={onOpenCreateModal}
                  className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs font-extrabold text-zinc-950 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Add Course</span>
                  <span className="sm:hidden">Add</span>
                </button>

                <button
                  type="button"
                  data-testid="nav-toggle-deep-work"
                  onClick={onToggleDeepWork}
                  title="Enable Deep Work distraction-free focus mode"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-200 bg-zinc-900 hover:bg-zinc-800 hover:text-amber-400 border border-zinc-800 hover:border-amber-500/40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5 text-amber-400" />
                  <span>Deep Work</span>
                </button>

                {onOpenAuthModal && (
                  <button
                    type="button"
                    data-testid="navbar-auth-btn"
                    onClick={onOpenAuthModal}
                    title={
                      authUser
                        ? `Signed in as ${authUser.email} — Manage Account & Cloud Sync`
                        : 'Sign in or create an account to sync courses across devices'
                    }
                    className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      authUser
                        ? 'bg-zinc-900 border-amber-500/50 text-amber-300 hover:bg-zinc-800'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-100 hover:border-amber-500/60 hover:text-amber-300'
                    }`}
                  >
                    {authUser ? (
                      <>
                        {isSyncingCloud ? (
                          <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                        ) : (
                          <Cloud className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        <span className="max-w-[64px] sm:max-w-[90px] truncate">
                          {authUser.name.split(' ')[0]}
                        </span>
                      </>
                    ) : (
                      <>
                        <LogIn className="w-3.5 h-3.5 text-amber-400" />
                        <span>Sign In</span>
                      </>
                    )}
                  </button>
                )}

                {/* Circular Profile Avatar Shortcut */}
                <button
                  type="button"
                  data-testid="nav-tab-profile"
                  onClick={() => setActiveTab('profile')}
                  aria-label={`My Profile (${learnerName})`}
                  title={`My Profile (${learnerName})`}
                  className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border-2 transition-all shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                    activeTab === 'profile'
                      ? 'border-amber-500 ring-2 ring-amber-500/30'
                      : 'border-zinc-700 hover:border-amber-400/80'
                  }`}
                >
                  <img
                    src={avatarSrc}
                    alt={learnerName}
                    className="w-full h-full object-cover"
                  />
                </button>

                {/* Three-Line Hamburger ("☰") Navigation Menu */}
                <div ref={menuContainerRef} className="relative">
                  <button
                    ref={triggerButtonRef}
                    type="button"
                    data-testid="navbar-more-menu-btn"
                    aria-haspopup="menu"
                    aria-expanded={isMoreMenuOpen}
                    aria-label="Open navigation menu"
                    title="Menu & additional views"
                    onClick={() => setIsMoreMenuOpen(prev => !prev)}
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                      isMoreMenuOpen || isSecondaryRouteActive
                        ? 'bg-zinc-900 border-amber-500/60 text-amber-400'
                        : 'bg-zinc-900/70 border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <Menu className="w-4 h-4" />
                  </button>

                  {isMoreMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Secondary navigation"
                      data-testid="navbar-more-menu-dropdown"
                      className="absolute right-0 mt-2 w-72 rounded-xl bg-zinc-950 border border-zinc-800 shadow-2xl py-1.5 z-50 text-zinc-200"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="menu-item-notes"
                        onClick={() => handleSelectRoute('notes')}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          activeTab === 'notes'
                            ? 'bg-amber-500/12 text-amber-400'
                            : 'text-zinc-200 hover:bg-zinc-900 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <NotebookPen
                            className={`w-4 h-4 shrink-0 ${
                              activeTab === 'notes' ? 'text-amber-400' : 'text-zinc-400'
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-tight">
                              My Notes
                            </span>
                            <span className="block text-[11px] text-zinc-400 truncate mt-0.5">
                              All Course Notes Library
                            </span>
                          </span>
                        </span>
                        {activeTab === 'notes' && (
                          <Check className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="menu-item-curriculum"
                        onClick={() => handleSelectRoute('curriculum')}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          activeTab === 'curriculum'
                            ? 'bg-amber-500/12 text-amber-400'
                            : 'text-zinc-200 hover:bg-zinc-900 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Map
                            className={`w-4 h-4 shrink-0 ${
                              activeTab === 'curriculum' ? 'text-amber-400' : 'text-zinc-400'
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-tight">
                              Study Roadmap
                            </span>
                            <span className="block text-[11px] text-zinc-400 truncate mt-0.5">
                              Full Curriculum Syllabus
                            </span>
                          </span>
                        </span>
                        {activeTab === 'curriculum' && (
                          <Check className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="menu-item-squads"
                        onClick={() => handleSelectRoute('squads')}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          activeTab === 'squads'
                            ? 'bg-amber-500/12 text-amber-400'
                            : 'text-zinc-200 hover:bg-zinc-900 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Users
                            className={`w-4 h-4 shrink-0 ${
                              activeTab === 'squads' ? 'text-amber-400' : 'text-zinc-400'
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-tight">
                              Study Squads
                            </span>
                            <span className="block text-[11px] text-zinc-400 truncate mt-0.5">
                              Peer Accountability
                            </span>
                          </span>
                        </span>
                        {activeTab === 'squads' && (
                          <Check className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="menu-item-schedule"
                        onClick={() => handleSelectRoute('schedule')}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          activeTab === 'schedule'
                            ? 'bg-amber-500/12 text-amber-400'
                            : 'text-zinc-200 hover:bg-zinc-900 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Clock
                            className={`w-4 h-4 shrink-0 ${
                              activeTab === 'schedule' ? 'text-amber-400' : 'text-zinc-400'
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-tight">
                              Schedule &amp; Alarms
                            </span>
                            <span className="block text-[11px] text-zinc-400 truncate mt-0.5">
                              Daily class ·{' '}
                              <span className="font-mono tabular-nums text-amber-400">
                                {formattedClassTime}
                              </span>
                            </span>
                          </span>
                        </span>
                        {activeTab === 'schedule' && (
                          <Check className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="menu-item-profile"
                        onClick={() => handleSelectRoute('profile')}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          activeTab === 'profile'
                            ? 'bg-amber-500/12 text-amber-400'
                            : 'text-zinc-200 hover:bg-zinc-900 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <User
                            className={`w-4 h-4 shrink-0 ${
                              activeTab === 'profile' ? 'text-amber-400' : 'text-zinc-400'
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-tight">
                              My Profile &amp; Goals
                            </span>
                            <span className="block text-[11px] text-zinc-400 truncate mt-0.5">
                              {learnerName}
                            </span>
                          </span>
                        </span>
                        {activeTab === 'profile' && (
                          <Check className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="menu-item-mentor-hub"
                        onClick={() => {
                          setIsMoreMenuOpen(false);
                          if (onOpenMentorHub) {
                            onOpenMentorHub();
                          } else {
                            setActiveTab('mentor');
                          }
                        }}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isMentorHubActive
                            ? 'bg-amber-500/12 text-amber-400'
                            : 'text-zinc-200 hover:bg-zinc-900 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <GraduationCap
                            className={`w-4 h-4 shrink-0 ${
                              isMentorHubActive ? 'text-amber-400' : 'text-amber-400/90'
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-tight">
                              Become a Mentor / Mentor Hub
                            </span>
                            <span className="block text-[11px] text-zinc-400 truncate mt-0.5">
                              Connect 1-on-1 &amp; Mentor Dashboard
                            </span>
                          </span>
                        </span>
                        {isMentorHubActive && (
                          <Check className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </button>

                      {onOpenAuthModal && (
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="menu-item-auth"
                          onClick={() => {
                            setIsMoreMenuOpen(false);
                            onOpenAuthModal();
                          }}
                          className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            {authUser ? (
                              <Cloud className="w-4 h-4 text-amber-400 shrink-0" />
                            ) : (
                              <LogIn className="w-4 h-4 text-amber-400 shrink-0" />
                            )}
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold leading-tight">
                                {authUser ? 'Account & Cloud Sync' : 'Sign In / Create Account'}
                              </span>
                              <span className="block text-[11px] text-zinc-400 truncate mt-0.5">
                                {authUser ? authUser.email : 'Sync courses on phone & laptop'}
                              </span>
                            </span>
                          </span>
                        </button>
                      )}

                      {authUser && onSignOut && (
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="menu-item-signout"
                          onClick={() => {
                            setIsMoreMenuOpen(false);
                            onSignOut();
                          }}
                          className="w-full px-3.5 py-2 text-left flex items-center gap-3 text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                        >
                          <LogOut className="w-4 h-4 text-zinc-400 shrink-0" />
                          <span className="text-xs font-semibold">Sign Out</span>
                        </button>
                      )}

                      {!isProfileCreated && onOpenCreateProfile && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsMoreMenuOpen(false);
                            onOpenCreateProfile();
                          }}
                          className="w-full px-3.5 py-2 text-left flex items-center gap-3 text-amber-400 hover:bg-zinc-900 transition-colors cursor-pointer"
                        >
                          <UserPlus className="w-4 h-4 shrink-0" />
                          <span className="text-xs font-semibold">Create Profile</span>
                        </button>
                      )}

                      <div className="my-1.5 border-t border-zinc-800/80" />

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="menu-item-about"
                        onClick={handleSelectAbout}
                        className="w-full px-3.5 py-2.5 text-left flex items-center gap-3 text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                      >
                        <Info className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-xs font-semibold">
                          About Mettleway<span className="text-amber-500">.</span>
                        </span>
                      </button>

                      {/* Mobile-only Deep Work shortcut + Sound Chime toggle */}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsMoreMenuOpen(false);
                          onToggleDeepWork();
                        }}
                        className="sm:hidden w-full px-3.5 py-2 text-left flex items-center gap-3 text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                      >
                        <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-xs font-semibold">Deep Work Mode</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="menu-item-sound-toggle"
                        onClick={() => {
                          toggleMute();
                          setIsMoreMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-3 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-3">
                          {isMuted ? (
                            <VolumeX className="w-4 h-4 shrink-0" />
                          ) : (
                            <Volume2 className="w-4 h-4 shrink-0" />
                          )}
                          <span className="text-xs font-medium">Study Chime</span>
                        </span>
                        <span className="text-[11px] font-mono text-zinc-300">
                          {isMuted ? 'Muted' : 'On'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Mobile Navigation Row (4 Primary Tabs; Secondary Sections accessible via top-right ⋮ menu) */}
        {isDeepWork ? (
          <div className="md:hidden flex items-center justify-between py-2 border-t border-zinc-800 text-xs font-medium text-zinc-300">
            <span className="text-amber-400 font-semibold flex items-center gap-1.5">
              <EyeOff className="w-3.5 h-3.5" />
              <span>Deep Work Mode</span>
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('today')}
                className={`px-2 py-1 cursor-pointer ${
                  activeTab === 'today' ? 'text-amber-400 font-bold underline' : 'text-zinc-400'
                }`}
              >
                Session
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('mentor')}
                className={`px-2 py-1 cursor-pointer ${
                  activeTab === 'mentor' ? 'text-amber-400 font-bold underline' : 'text-zinc-400'
                }`}
              >
                Mentor
              </button>
            </div>
          </div>
        ) : (
          <nav
            aria-label="Mobile primary navigation"
            className="md:hidden grid grid-cols-4 gap-1 py-2 border-t border-zinc-800 text-xs font-medium text-zinc-300"
          >
            <button
              type="button"
              onClick={() => setActiveTab('today')}
              className={`py-1.5 text-center rounded-md transition-colors cursor-pointer ${
                activeTab === 'today'
                  ? 'text-amber-400 font-bold bg-amber-500/10'
                  : 'hover:text-white'
              }`}
            >
              Tasks
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`py-1.5 text-center rounded-md transition-colors cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'text-amber-400 font-bold bg-amber-500/10'
                  : 'hover:text-white'
              }`}
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className={`py-1.5 text-center rounded-md transition-colors cursor-pointer ${
                activeTab === 'library'
                  ? 'text-amber-400 font-bold bg-amber-500/10'
                  : 'hover:text-white'
              }`}
            >
              Library
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('mentor')}
              className={`py-1.5 text-center rounded-md transition-colors cursor-pointer ${
                activeTab === 'mentor'
                  ? 'text-amber-400 font-bold bg-amber-500/10'
                  : 'hover:text-white'
              }`}
            >
              Mentor
            </button>
          </nav>
        )}
      </div>
    </header>
  );
};
