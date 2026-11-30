import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  GraduationCap,
  Briefcase,
  Clock,
  MessageSquare,
  Send,
  Plus,
  X,
  UserCheck,
  Users,
  Edit3,
  ArrowLeftRight,
  CheckCircle2,
  XCircle,
  IndianRupee,
  SlidersHorizontal,
} from 'lucide-react';
import { Tracker } from '../types';
import {
  MentorHubState,
  MentorProfile,
  MentorProfileFormInput,
  MentorshipRequest,
  SyllabusCheckpointMeta,
  DoubtSessionMeta,
  TeachingPlanProposalInput,
  PRESET_MENTOR_SUBJECTS,
  MENTOR_EXPERIENCE_LEVELS,
  STUDENT_STUDY_GOALS,
  TEACHING_PREFERENCE_OPTIONS,
  loadMentorHubState,
  saveMentorHubState,
  validateMentorProfileInput,
  upsertMentorProfile,
  filterMentors,
  createMentorshipRequest,
  updateMentorshipRequestStatus,
  acceptRequestWithTeachingPlan,
  confirmOrBookDemoInThread,
  appendStudyThreadMessage,
  addCustomSubjectTag,
  getAllAvailableMentorSubjects,
  formatTeachingPreferenceLabel,
  formatTeachingPlanBadge,
} from '../utils/mentorHubLogic';
import { StudyThreadPanel } from './StudyThreadPanel';
import { MentorTeachingPlanCard } from './MentorTeachingPlanCard';

interface MentorHubViewProps {
  activeTracker: Tracker;
  allTrackers: Tracker[];
  learnerName: string;
  learnerRole: string;
}

const EMPTY_FORM: MentorProfileFormInput = {
  fullName: '',
  headline: '',
  degree: '',
  institution: '',
  graduationYear: '',
  profession: '',
  subjects: ['Data Structures & Algorithms'],
  experienceLevel: MENTOR_EXPERIENCE_LEVELS[2],
  experienceYears: '',
  teachingBio: '',
  availability: '',
  defaultTeachingPreference: 'decide_per_request',
};

export const MentorHubView: React.FC<MentorHubViewProps> = ({
  activeTracker,
  allTrackers,
  learnerName,
  learnerRole,
}) => {
  const [hubState, setHubState] = useState<MentorHubState>(() => loadMentorHubState());
  const [hubMode, setHubMode] = useState<'learner' | 'mentor-dashboard'>('learner');
  const [isAccountFormOpen, setIsAccountFormOpen] = useState<boolean>(false);

  // Directory search & subject filter
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<string>('All');

  // Mentor account creation/edit form state
  const [formInput, setFormInput] = useState<MentorProfileFormInput>(EMPTY_FORM);
  const [customSubjectInput, setCustomSubjectInput] = useState<string>('');
  const [formErrors, setFormErrors] = useState<
    Partial<Record<keyof MentorProfileFormInput, string>>
  >({});

  // Request Mentorship modal state
  const [connectingMentor, setConnectingMentor] = useState<MentorProfile | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<string>(activeTracker.id);
  const [selectedRequestSubject, setSelectedRequestSubject] = useState<string>('');
  const [selectedStudyGoal, setSelectedStudyGoal] = useState<string>(STUDENT_STUDY_GOALS[0]);
  const [requestGoalText, setRequestGoalText] = useState<string>('');
  const [requestError, setRequestError] = useState<string>('');

  // 1-on-1 Study Thread selection
  const [activeLearnerThreadId, setActiveLearnerThreadId] = useState<string | null>(null);
  const [activeDashboardThreadId, setActiveDashboardThreadId] = useState<string | null>(null);
  const [dashboardFilter, setDashboardFilter] = useState<'all' | 'pending' | 'accepted'>('all');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Sync active course default when activeTracker changes
  useEffect(() => {
    setSelectedCourseId(activeTracker.id);
  }, [activeTracker.id]);

  // Persist every hub state mutation to localStorage
  const commitHubState = (next: MentorHubState) => {
    setHubState(next);
    saveMentorHubState(next);
  };

  const myMentorProfile = useMemo(
    () =>
      hubState.myMentorProfileId
        ? hubState.mentors.find(m => m.id === hubState.myMentorProfileId) || null
        : null,
    [hubState.mentors, hubState.myMentorProfileId]
  );

  const availableSubjects = useMemo(
    () => getAllAvailableMentorSubjects(hubState.mentors),
    [hubState.mentors]
  );

  const filteredMentors = useMemo(
    () =>
      filterMentors(hubState.mentors, {
        query: searchQuery,
        subject: selectedSubject,
      }),
    [hubState.mentors, searchQuery, selectedSubject]
  );

  // Threads where current user is the learner (exclude sample requests auto-generated for user's own mentor inbox)
  const learnerThreads = useMemo(
    () =>
      hubState.requests.filter(
        req =>
          !req.id.startsWith('req-sample-') &&
          req.mentorId !== hubState.myMentorProfileId
      ),
    [hubState.requests, hubState.myMentorProfileId]
  );

  // Incoming requests visible in the Mentor Dashboard:
  // Includes requests addressed to user's own registered Mentor Account PLUS any student-initiated requests in this workspace
  // so mentors can immediately review and respond with Free / Paid + Free Demo terms.
  const mentorDashboardRequests = useMemo(() => {
    return hubState.requests.filter(req => {
      const isMine = myMentorProfile && req.mentorId === myMentorProfile.id;
      const isWorkspaceStudentRequest = !req.id.startsWith('req-sample-');
      return Boolean(isMine || isWorkspaceStudentRequest);
    });
  }, [hubState.requests, myMentorProfile]);

  const filteredDashboardRequests = useMemo(() => {
    if (dashboardFilter === 'all') return mentorDashboardRequests;
    return mentorDashboardRequests.filter(req => req.status === dashboardFilter);
  }, [mentorDashboardRequests, dashboardFilter]);

  const pendingDashboardCount = useMemo(
    () => mentorDashboardRequests.filter(r => r.status === 'pending').length,
    [mentorDashboardRequests]
  );

  const acceptedDashboardCount = useMemo(
    () => mentorDashboardRequests.filter(r => r.status === 'accepted').length,
    [mentorDashboardRequests]
  );

  const activeLearnerThread: MentorshipRequest | null = useMemo(() => {
    if (learnerThreads.length === 0) return null;
    if (activeLearnerThreadId) {
      return learnerThreads.find(t => t.id === activeLearnerThreadId) || learnerThreads[0];
    }
    return learnerThreads[0];
  }, [learnerThreads, activeLearnerThreadId]);

  const activeDashboardThread: MentorshipRequest | null = useMemo(() => {
    if (filteredDashboardRequests.length === 0) return null;
    if (activeDashboardThreadId) {
      return (
        filteredDashboardRequests.find(t => t.id === activeDashboardThreadId) ||
        filteredDashboardRequests[0]
      );
    }
    return filteredDashboardRequests[0];
  }, [filteredDashboardRequests, activeDashboardThreadId]);

  const showTransientNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice(prev => (prev === msg ? null : prev));
    }, 3500);
  };

  // Open Create or Edit Mentor Account form
  const handleOpenMentorForm = () => {
    if (myMentorProfile) {
      setFormInput({
        fullName: myMentorProfile.fullName,
        headline: myMentorProfile.headline,
        degree: myMentorProfile.degree,
        institution: myMentorProfile.institution,
        graduationYear: myMentorProfile.graduationYear,
        profession: myMentorProfile.profession,
        subjects: [...myMentorProfile.subjects],
        experienceLevel: myMentorProfile.experienceLevel || MENTOR_EXPERIENCE_LEVELS[2],
        experienceYears: myMentorProfile.experienceYears,
        teachingBio: myMentorProfile.teachingBio,
        availability: myMentorProfile.availability,
        defaultTeachingPreference:
          myMentorProfile.defaultTeachingPreference || 'decide_per_request',
      });
    } else {
      setFormInput({ ...EMPTY_FORM, subjects: [] });
    }
    setFormErrors({});
    setCustomSubjectInput('');
    setIsAccountFormOpen(true);
  };

  const handleToggleSubjectInForm = (subject: string) => {
    setFormInput(prev => {
      const exists = prev.subjects.some(s => s.toLowerCase() === subject.toLowerCase());
      const nextSubjects = exists
        ? prev.subjects.filter(s => s.toLowerCase() !== subject.toLowerCase())
        : [...prev.subjects, subject];
      return { ...prev, subjects: nextSubjects };
    });
    if (formErrors.subjects) {
      setFormErrors(prev => ({ ...prev, subjects: undefined }));
    }
  };

  const handleAddCustomSubject = () => {
    const next = addCustomSubjectTag(formInput.subjects, customSubjectInput);
    if (next.length !== formInput.subjects.length) {
      setFormInput(prev => ({ ...prev, subjects: next }));
      setCustomSubjectInput('');
      if (formErrors.subjects) {
        setFormErrors(prev => ({ ...prev, subjects: undefined }));
      }
    }
  };

  const handleSubmitMentorForm = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateMentorProfileInput(formInput);
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }

    const isEditing = Boolean(myMentorProfile);
    const { state: nextState, profile } = upsertMentorProfile(hubState, formInput);
    commitHubState(nextState);
    setIsAccountFormOpen(false);
    setFormErrors({});
    showTransientNotice(
      isEditing
        ? `Updated mentor account for ${profile.fullName}.`
        : `Mentor account published for ${profile.fullName}. Learners can now connect with you.`
    );
  };

  // Open Connect / Request Mentorship modal for a mentor
  const handleOpenConnectModal = (mentor: MentorProfile) => {
    const existingThread = learnerThreads.find(t => t.mentorId === mentor.id);
    if (existingThread) {
      setActiveLearnerThreadId(existingThread.id);
      const threadEl = document.getElementById('learner-study-thread-section');
      threadEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const preferredSubject =
      selectedSubject !== 'All' &&
      mentor.subjects.some(s => s.toLowerCase() === selectedSubject.toLowerCase())
        ? selectedSubject
        : mentor.subjects[0] || activeTracker.category;

    setConnectingMentor(mentor);
    setSelectedCourseId(activeTracker.id);
    setSelectedRequestSubject(preferredSubject);
    setSelectedStudyGoal(STUDENT_STUDY_GOALS[0]);
    setRequestGoalText('');
    setRequestError('');
  };

  const handleSubmitMentorshipRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectingMentor) return;
    if (!requestGoalText.trim()) {
      setRequestError('Please share your study goal or question for this mentor.');
      return;
    }

    const chosenCourse =
      allTrackers.find(t => t.id === selectedCourseId) || activeTracker;
    const chosenSubject =
      selectedRequestSubject.trim() ||
      connectingMentor.subjects[0] ||
      chosenCourse.category;

    const { state: nextState, request } = createMentorshipRequest(hubState, {
      mentorId: connectingMentor.id,
      studentName: learnerName || 'Mettleway. Learner',
      studentRole: learnerRole || 'Self-Paced Learner',
      courseId: chosenCourse.id,
      courseTitle: chosenCourse.title,
      courseCategory: chosenCourse.category,
      requestedSubject: chosenSubject,
      studyGoal: selectedStudyGoal,
      goalMessage: requestGoalText,
    });

    commitHubState(nextState);
    setConnectingMentor(null);
    setRequestGoalText('');
    setRequestError('');
    setActiveLearnerThreadId(request.id);
    setActiveDashboardThreadId(request.id);
    showTransientNotice(
      `Mentorship request sent to ${connectingMentor.fullName} for ${chosenSubject}.`
    );
  };

  const handlePostThreadItem = (
    request: MentorshipRequest,
    senderRole: 'student' | 'mentor',
    payload: {
      text: string;
      kind?: 'text' | 'checkpoint' | 'session';
      checkpoint?: SyllabusCheckpointMeta;
      session?: DoubtSessionMeta;
    }
  ) => {
    const senderName =
      senderRole === 'mentor'
        ? request.mentorName || myMentorProfile?.fullName || 'Mentor'
        : learnerName || request.studentName;

    const nextState = appendStudyThreadMessage(hubState, request.id, {
      senderRole,
      senderName,
      text: payload.text,
      kind: payload.kind,
      checkpoint: payload.checkpoint,
      session: payload.session,
    });
    commitHubState(nextState);
  };

  const handleUpdateRequestStatus = (
    requestId: string,
    status: 'accepted' | 'declined'
  ) => {
    const nextState = updateMentorshipRequestStatus(hubState, requestId, status);
    commitHubState(nextState);
    setActiveDashboardThreadId(requestId);
    showTransientNotice(
      status === 'accepted'
        ? 'Mentee accepted. You can now reply directly in the 1-on-1 study thread.'
        : 'Request marked as declined.'
    );
  };

  const handleAcceptWithTeachingPlan = (
    requestId: string,
    input: TeachingPlanProposalInput
  ) => {
    const nextState = acceptRequestWithTeachingPlan(hubState, requestId, input);
    commitHubState(nextState);
    setActiveDashboardThreadId(requestId);
    const updated = nextState.requests.find(r => r.id === requestId);
    const badge = updated?.teachingPlan
      ? formatTeachingPlanBadge(updated.teachingPlan)
      : 'Mentorship Plan';
    showTransientNotice(`Teaching plan sent: ${badge}.`);
  };

  const handleConfirmOrBookDemo = (requestId: string) => {
    const nextState = confirmOrBookDemoInThread(
      hubState,
      requestId,
      learnerName || 'Mettleway. Learner'
    );
    commitHubState(nextState);
    const updated = nextState.requests.find(r => r.id === requestId);
    if (
      updated?.teachingPlan?.mode === 'paid' &&
      updated.teachingPlan.freeDemoClasses > 0
    ) {
      showTransientNotice(
        `Free Demo Class #${updated.teachingPlan.bookedDemoCount} booked with ${updated.mentorName}!`
      );
    } else {
      showTransientNotice(
        `Mentorship plan confirmed with ${updated?.mentorName || 'your mentor'}.`
      );
    }
  };

  return (
    <div
      data-testid="mentor-hub-view"
      className="space-y-6 text-zinc-100"
    >
      {/* Obsidian Dark Hub Header Strip */}
      <section className="rounded-2xl bg-zinc-950 border border-zinc-800 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-semibold text-amber-400">
            Human Mentorship &amp; Peer Guidance
          </p>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
            Mettleway<span className="text-amber-500">.</span> Mentor Hub
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
            Connect 1-on-1 with experienced engineers and educators matched to your active course, or publish your own Mentor Account to guide self-learners.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="mentor-hub-mode-toggle"
            onClick={() => {
              setIsAccountFormOpen(false);
              setHubMode(prev =>
                prev === 'learner' ? 'mentor-dashboard' : 'learner'
              );
            }}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              hubMode === 'mentor-dashboard'
                ? 'bg-zinc-900 border-amber-500 text-amber-400'
                : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-amber-500/60 hover:text-amber-300'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {hubMode === 'mentor-dashboard'
                ? 'Switch to Learner Directory'
                : 'Switch to Mentor Dashboard'}
            </span>
            {hubMode === 'learner' && pendingDashboardCount > 0 && (
              <span className="font-mono tabular-nums text-amber-400">
                ({pendingDashboardCount})
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="open-mentor-account-form-btn"
            onClick={handleOpenMentorForm}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-zinc-950 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {myMentorProfile ? (
              <>
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Mentor Account</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Become a Mentor</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Transient Confirmation Notice */}
      {statusNotice && (
        <div
          role="status"
          data-testid="mentor-hub-status-notice"
          className="rounded-xl bg-zinc-950 border border-amber-500/50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-200"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{statusNotice}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setStatusNotice(null)}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Create / Edit Mentor Account Form (Obsidian Dark & Forge Amber) */}
      {isAccountFormOpen && (
        <section
          data-testid="mentor-account-form-section"
          className="rounded-2xl bg-zinc-950 border border-amber-500/40 p-6 space-y-6"
        >
          <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-4">
            <div>
              <h3 className="text-lg font-extrabold text-white">
                {myMentorProfile ? 'Edit Your Mentor Account' : 'Create a Mentor Account'}
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Share your educational background, subjects taught, and availability so Mettleway. learners can request 1-on-1 study guidance.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close mentor account form"
              onClick={() => setIsAccountFormOpen(false)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmitMentorForm} className="space-y-5" noValidate>
            {/* Row 1: Full Name & Professional Headline */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-full-name"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Full Name
                </label>
                <input
                  id="mentor-full-name"
                  data-testid="mentor-input-fullname"
                  type="text"
                  value={formInput.fullName}
                  onChange={e => {
                    setFormInput(prev => ({ ...prev, fullName: e.target.value }));
                    if (formErrors.fullName) setFormErrors(prev => ({ ...prev, fullName: undefined }));
                  }}
                  placeholder="e.g., Dr. Siddharth Verma"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                {formErrors.fullName && (
                  <p className="text-[11px] text-rose-400">{formErrors.fullName}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-headline"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Professional Headline
                </label>
                <input
                  id="mentor-headline"
                  data-testid="mentor-input-headline"
                  type="text"
                  value={formInput.headline}
                  onChange={e => {
                    setFormInput(prev => ({ ...prev, headline: e.target.value }));
                    if (formErrors.headline) setFormErrors(prev => ({ ...prev, headline: undefined }));
                  }}
                  placeholder="e.g., Systems & C/C++ Architecture Mentor"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                {formErrors.headline && (
                  <p className="text-[11px] text-rose-400">{formErrors.headline}</p>
                )}
              </div>
            </div>

            {/* Row 2: Educational Background (Degree, Institution, Graduation Year) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-degree"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Degree / Qualification
                </label>
                <input
                  id="mentor-degree"
                  data-testid="mentor-input-degree"
                  type="text"
                  value={formInput.degree}
                  onChange={e => {
                    setFormInput(prev => ({ ...prev, degree: e.target.value }));
                    if (formErrors.degree) setFormErrors(prev => ({ ...prev, degree: undefined }));
                  }}
                  placeholder="e.g., BCA / B.Tech Computer Science"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                {formErrors.degree && (
                  <p className="text-[11px] text-rose-400">{formErrors.degree}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-institution"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Institution / University
                </label>
                <input
                  id="mentor-institution"
                  data-testid="mentor-input-institution"
                  type="text"
                  value={formInput.institution}
                  onChange={e => {
                    setFormInput(prev => ({ ...prev, institution: e.target.value }));
                    if (formErrors.institution)
                      setFormErrors(prev => ({ ...prev, institution: undefined }));
                  }}
                  placeholder="e.g., JB Institute of Technology / IIT Delhi"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                {formErrors.institution && (
                  <p className="text-[11px] text-rose-400">{formErrors.institution}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-grad-year"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Graduation Year
                </label>
                <input
                  id="mentor-grad-year"
                  data-testid="mentor-input-gradyear"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={formInput.graduationYear}
                  onChange={e => {
                    setFormInput(prev => ({ ...prev, graduationYear: e.target.value }));
                    if (formErrors.graduationYear)
                      setFormErrors(prev => ({ ...prev, graduationYear: undefined }));
                  }}
                  placeholder="e.g., 2020"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs font-mono tabular-nums text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                {formErrors.graduationYear && (
                  <p className="text-[11px] text-rose-400">{formErrors.graduationYear}</p>
                )}
              </div>
            </div>

            {/* Row 3: Profession / Current Role, Experience Level, Years & Preferred Office Hours */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-profession"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Profession / Current Role
                </label>
                <input
                  id="mentor-profession"
                  data-testid="mentor-input-profession"
                  type="text"
                  value={formInput.profession}
                  onChange={e => {
                    setFormInput(prev => ({ ...prev, profession: e.target.value }));
                    if (formErrors.profession)
                      setFormErrors(prev => ({ ...prev, profession: undefined }));
                  }}
                  placeholder="e.g., Software Engineer / Lecturer"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                {formErrors.profession && (
                  <p className="text-[11px] text-rose-400">{formErrors.profession}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-experience-level"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Experience Level
                </label>
                <select
                  id="mentor-experience-level"
                  data-testid="mentor-input-experience-level"
                  value={formInput.experienceLevel}
                  onChange={e => {
                    setFormInput(prev => ({ ...prev, experienceLevel: e.target.value }));
                    if (formErrors.experienceLevel)
                      setFormErrors(prev => ({ ...prev, experienceLevel: undefined }));
                  }}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3 py-2.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
                >
                  {MENTOR_EXPERIENCE_LEVELS.map(level => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
                {formErrors.experienceLevel && (
                  <p className="text-[11px] text-rose-400">{formErrors.experienceLevel}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-experience"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Experience Summary
                </label>
                <input
                  id="mentor-experience"
                  data-testid="mentor-input-experience"
                  type="text"
                  value={formInput.experienceYears}
                  onChange={e => {
                    setFormInput(prev => ({ ...prev, experienceYears: e.target.value }));
                    if (formErrors.experienceYears)
                      setFormErrors(prev => ({ ...prev, experienceYears: undefined }));
                  }}
                  placeholder="e.g., 6 years industry & teaching"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                {formErrors.experienceYears && (
                  <p className="text-[11px] text-rose-400">{formErrors.experienceYears}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-availability"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Preferred Office Hours
                </label>
                <input
                  id="mentor-availability"
                  data-testid="mentor-input-availability"
                  type="text"
                  value={formInput.availability}
                  onChange={e => {
                    setFormInput(prev => ({ ...prev, availability: e.target.value }));
                    if (formErrors.availability)
                      setFormErrors(prev => ({ ...prev, availability: undefined }));
                  }}
                  placeholder="e.g., Weekdays 8:00 PM – 9:30 PM IST"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                {formErrors.availability && (
                  <p className="text-[11px] text-rose-400">{formErrors.availability}</p>
                )}
              </div>
            </div>

            {/* Row 4: Subjects Taught (Multi-select + Custom Subject Tags) */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200">
                  Subjects Taught (select all that apply or add custom subjects)
                </span>
                <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                  {formInput.subjects.length} selected
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {PRESET_MENTOR_SUBJECTS.map(subject => {
                  const isSelected = formInput.subjects.some(
                    s => s.toLowerCase() === subject.toLowerCase()
                  );
                  return (
                    <button
                      key={subject}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleToggleSubjectInForm(subject)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? 'bg-amber-500 text-zinc-950 border-amber-400'
                          : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-amber-500/50 hover:text-white'
                      }`}
                    >
                      {subject}
                    </button>
                  );
                })}

                {/* Custom subjects added beyond preset list */}
                {formInput.subjects
                  .filter(
                    s =>
                      !PRESET_MENTOR_SUBJECTS.some(
                        p => p.toLowerCase() === s.toLowerCase()
                      )
                  )
                  .map(custom => (
                    <button
                      key={custom}
                      type="button"
                      aria-label={`Remove custom subject ${custom}`}
                      onClick={() => handleToggleSubjectInForm(custom)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 text-zinc-950 border border-amber-400 cursor-pointer whitespace-nowrap"
                    >
                      <span>{custom}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-1 max-w-md">
                <input
                  id="mentor-custom-subject"
                  data-testid="mentor-input-custom-subject"
                  type="text"
                  value={customSubjectInput}
                  onChange={e => setCustomSubjectInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomSubject();
                    }
                  }}
                  placeholder="Add custom subject (e.g., Compiler Design, Rust)..."
                  aria-label="Custom subject tag"
                  className="flex-1 rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                <button
                  type="button"
                  data-testid="mentor-add-custom-subject-btn"
                  onClick={handleAddCustomSubject}
                  className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-amber-500/60 text-amber-400 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  + Add Tag
                </button>
              </div>
              {formErrors.subjects && (
                <p className="text-[11px] text-rose-400">{formErrors.subjects}</p>
              )}
            </div>

            {/* Row 4b: Default Teaching Preference (Free vs Paid with Free Demos vs Decide Per Request) */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-zinc-200">
                Default Teaching Preference (you can still customize Free vs. Paid + Free Demos per student request)
              </span>
              <div
                role="group"
                aria-label="Default teaching preference"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
              >
                {TEACHING_PREFERENCE_OPTIONS.map(opt => {
                  const isActive = formInput.defaultTeachingPreference === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`mentor-pref-${opt.value}`}
                      aria-pressed={isActive}
                      onClick={() =>
                        setFormInput(prev => ({
                          ...prev,
                          defaultTeachingPreference: opt.value,
                        }))
                      }
                      className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                          : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-amber-500/50 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 5: Teaching Bio */}
            <div className="space-y-1.5">
              <label
                htmlFor="mentor-teaching-bio"
                className="block text-xs font-semibold text-zinc-200"
              >
                Teaching Bio &amp; Mentorship Approach
              </label>
              <textarea
                id="mentor-teaching-bio"
                data-testid="mentor-input-bio"
                rows={3}
                value={formInput.teachingBio}
                onChange={e => {
                  setFormInput(prev => ({ ...prev, teachingBio: e.target.value }));
                  if (formErrors.teachingBio)
                    setFormErrors(prev => ({ ...prev, teachingBio: undefined }));
                }}
                placeholder="Describe how you help learners stay consistent, debug roadblocks, and master practical fundamentals..."
                className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500 resize-none"
              />
              {formErrors.teachingBio && (
                <p className="text-[11px] text-rose-400">{formErrors.teachingBio}</p>
              )}
            </div>

            {/* Form Actions */}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setIsAccountFormOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="mentor-form-submit-btn"
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer"
              >
                {myMentorProfile ? 'Save Mentor Changes' : 'Publish Mentor Account'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* MODE 1: LEARNER DIRECTORY + 1-ON-1 STUDY THREADS */}
      {hubMode === 'learner' && (
        <div className="space-y-6">
          {/* Find a Mentor Directory: Search & Subject Filter Bar */}
          <section className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-white">
                Find a Mentor
              </h3>
              <span className="text-xs text-zinc-400 font-mono tabular-nums">
                Showing {filteredMentors.length} of {hubState.mentors.length} mentors
              </span>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-xl">
                <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  data-testid="mentor-directory-search"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search mentors by name, university (e.g., IIT, NIT, JBIT), role, or subject..."
                  aria-label="Search mentors by name, background, or subject"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 pl-10 pr-4 py-2.5 text-xs text-white placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            {/* Interactive Subject Filter Controls */}
            <div
              role="group"
              aria-label="Filter mentors by subject"
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                data-testid="mentor-filter-subject-all"
                onClick={() => setSelectedSubject('All')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  selectedSubject === 'All'
                    ? 'bg-amber-500 text-zinc-950 border-amber-400'
                    : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600 hover:text-white'
                }`}
              >
                All Subjects
              </button>
              {availableSubjects.map(subject => (
                <button
                  key={subject}
                  type="button"
                  data-testid={`mentor-filter-subject-${subject.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  onClick={() => setSelectedSubject(subject)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    selectedSubject === subject
                      ? 'bg-amber-500 text-zinc-950 border-amber-400'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600 hover:text-white'
                  }`}
                >
                  {subject}
                </button>
              ))}
            </div>
          </section>

          {/* Mentor Cards Grid */}
          {filteredMentors.length === 0 ? (
            <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-10 text-center space-y-3">
              <p className="text-sm font-bold text-white">
                No mentors match your current filter.
              </p>
              <p className="text-xs text-zinc-400">
                Try clearing your search query or switching back to All Subjects.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedSubject('All');
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div
              data-testid="mentor-directory-grid"
              className="grid grid-cols-1 lg:grid-cols-2 gap-5"
            >
              {filteredMentors.map(mentor => {
                const isOwnAccount = mentor.id === hubState.myMentorProfileId;
                const existingThread = learnerThreads.find(
                  t => t.mentorId === mentor.id
                );

                return (
                  <article
                    key={mentor.id}
                    data-testid={`mentor-card-${mentor.id}`}
                    className="rounded-2xl bg-zinc-950 border border-zinc-800 hover:border-zinc-700 p-6 flex flex-col justify-between gap-5 transition-colors"
                  >
                    <div className="space-y-4">
                      {/* Top Identity Row */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-amber-500/40 text-amber-400 font-extrabold text-sm flex items-center justify-center shrink-0">
                            {mentor.initials}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-bold text-white leading-snug">
                                {mentor.fullName}
                              </h3>
                              {isOwnAccount && (
                                <span className="text-[11px] font-semibold text-amber-400">
                                  · Your Mentor Profile
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-amber-300/90 font-medium mt-0.5">
                              {mentor.headline}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Unboxed Structured Metadata (Education, Profession, Experience, Availability) */}
                      <div className="space-y-1.5 text-xs text-zinc-300 border-y border-zinc-800/80 py-3">
                        <p className="flex items-center gap-2">
                          <GraduationCap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>
                            {mentor.degree} · {mentor.institution} ·{' '}
                            <span className="font-mono tabular-nums text-zinc-400">
                              Class of {mentor.graduationYear}
                            </span>
                          </span>
                        </p>
                        <p className="flex items-center gap-2">
                          <Briefcase className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span>
                            {mentor.profession} ·{' '}
                            <span className="text-zinc-400">{mentor.experienceYears}</span>
                          </span>
                        </p>
                        <p className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span className="text-zinc-400">
                            Available: <span className="text-zinc-200">{mentor.availability}</span>
                          </span>
                        </p>
                        <p className="flex items-center gap-2">
                          <IndianRupee className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="text-zinc-400">
                            Terms:{' '}
                            <span
                              className={
                                mentor.defaultTeachingPreference === 'free'
                                  ? 'text-emerald-400 font-semibold'
                                  : 'text-amber-300 font-semibold'
                              }
                            >
                              {formatTeachingPreferenceLabel(mentor.defaultTeachingPreference)}
                            </span>
                          </span>
                        </p>
                      </div>

                      {/* Teaching Bio */}
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        {mentor.teachingBio}
                      </p>

                      {/* Subjects Taught (clean inline unboxed typographic list) */}
                      <div className="text-xs text-zinc-400">
                        <span className="font-semibold text-zinc-200 mr-1.5">Subjects:</span>
                        <span>{mentor.subjects.join(' · ')}</span>
                      </div>
                    </div>

                    {/* Footer Action */}
                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-800/70">
                      {isOwnAccount ? (
                        <>
                          <span className="text-[11px] text-zinc-400">
                            Listed live in directory
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleOpenMentorForm}
                              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer"
                            >
                              Edit Profile
                            </button>
                            <button
                              type="button"
                              onClick={() => setHubMode('mentor-dashboard')}
                              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold cursor-pointer"
                            >
                              Open Dashboard
                            </button>
                          </div>
                        </>
                      ) : existingThread ? (
                        <>
                          <span className="text-[11px] text-zinc-400">
                            Status:{' '}
                            <strong
                              className={
                                existingThread.status === 'accepted'
                                  ? 'text-emerald-400'
                                  : existingThread.status === 'declined'
                                    ? 'text-rose-400'
                                    : 'text-amber-400'
                              }
                            >
                              {existingThread.status === 'accepted'
                                ? 'Accepted Mentee'
                                : existingThread.status === 'declined'
                                  ? 'Declined'
                                  : 'Request Pending'}
                            </strong>
                          </span>
                          <button
                            type="button"
                            data-testid={`open-thread-${mentor.id}`}
                            onClick={() => handleOpenConnectModal(mentor)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-500/60 text-amber-400 text-xs font-bold transition-colors cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Open Study Thread</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="text-[11px] text-zinc-500 truncate">
                            Course: {activeTracker.title}
                          </span>
                          <button
                            type="button"
                            data-testid={`connect-mentor-${mentor.id}`}
                            onClick={() => handleOpenConnectModal(mentor)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Connect / Request Mentorship</span>
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* 1-on-1 Mentor-Student Study Threads (Learner Side) */}
          <section
            id="learner-study-thread-section"
            data-testid="learner-study-threads-section"
            className="rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">
                  Your 1-on-1 Mentor-Student Study Threads
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-zinc-400">
                {learnerThreads.length} active{' '}
                {learnerThreads.length === 1 ? 'thread' : 'threads'}
              </span>
            </div>

            {learnerThreads.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-xs font-semibold text-zinc-200">
                  No mentorship threads started yet.
                </p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  Click <strong className="text-amber-400">Connect / Request Mentorship</strong> on any mentor above to link your active course ({activeTracker.title}) and open a 1-on-1 study thread.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800">
                {/* Thread List */}
                <div className="lg:col-span-4 divide-y divide-zinc-800/80 max-h-[560px] overflow-y-auto">
                  {learnerThreads.map(thread => {
                    const isSelected = activeLearnerThread?.id === thread.id;
                    return (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() => setActiveLearnerThreadId(thread.id)}
                        className={`w-full text-left p-4 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-amber-500/10'
                            : 'hover:bg-zinc-900/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-bold truncate ${
                              isSelected ? 'text-amber-400' : 'text-white'
                            }`}
                          >
                            {thread.mentorName}
                          </span>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              thread.status === 'accepted'
                                ? 'text-emerald-400'
                                : thread.status === 'declined'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                            }`}
                          >
                            {thread.status === 'accepted'
                              ? 'Accepted'
                              : thread.status === 'declined'
                                ? 'Declined'
                                : 'Pending'}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 truncate mt-1">
                          {thread.requestedSubject} · {thread.courseTitle}
                        </p>
                        {thread.teachingPlan ? (
                          <p
                            className={`text-[11px] font-semibold truncate mt-0.5 font-mono tabular-nums ${
                              thread.teachingPlan.mode === 'free'
                                ? 'text-emerald-400'
                                : 'text-amber-300'
                            }`}
                          >
                            {formatTeachingPlanBadge(thread.teachingPlan)}
                          </p>
                        ) : (
                          <p className="text-[11px] text-amber-400/85 truncate mt-0.5">
                            {thread.studyGoal}
                          </p>
                        )}
                        <p className="text-[11px] text-zinc-500 truncate mt-1">
                          {thread.messages[thread.messages.length - 1]?.text}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Active 1-on-1 Study Thread (Messages + Pinned Mentorship Plan + Syllabus Checkpoints + Doubt Sessions) */}
                {activeLearnerThread && (
                  <div className="lg:col-span-8">
                    <StudyThreadPanel
                      key={activeLearnerThread.id}
                      thread={activeLearnerThread}
                      viewerRole="student"
                      allTrackers={allTrackers}
                      activeTracker={activeTracker}
                      messagesTestId="learner-thread-messages"
                      inputTestId="learner-thread-input"
                      sendBtnTestId="learner-thread-send-btn"
                      onConfirmOrBookDemo={() =>
                        handleConfirmOrBookDemo(activeLearnerThread.id)
                      }
                      onSendMessage={payload =>
                        handlePostThreadItem(activeLearnerThread, 'student', payload)
                      }
                    />
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* MODE 2: MENTOR DASHBOARD (Incoming Student Requests, Free vs. Paid + Free Demo Terms & Direct Replies) */}
      {hubMode === 'mentor-dashboard' && (
        <section data-testid="mentor-dashboard-section" className="space-y-6">
          {!myMentorProfile && mentorDashboardRequests.length === 0 ? (
            <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-amber-500/40 text-amber-400 flex items-center justify-center mx-auto">
                <Users className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h3 className="text-lg font-extrabold text-white">
                  Set Up Your Mentor Account to Access the Mentor Dashboard
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Publish your educational background, subjects taught (including Physics, Chemistry, Mathematics &amp; CS), and teaching terms. Incoming student mentorship requests and Free vs. Paid + Free Demo Class proposals appear right here.
                </p>
              </div>
              <button
                type="button"
                data-testid="dashboard-create-mentor-btn"
                onClick={handleOpenMentorForm}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Mentor Account</span>
              </button>
            </div>
          ) : (
            <>
              {/* Registered Mentor Summary OR Compact Create-Profile Strip + 3-Metric Strip */}
              <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-6 space-y-5">
                {myMentorProfile ? (
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-amber-500/50 text-amber-400 font-extrabold text-sm flex items-center justify-center shrink-0">
                        {myMentorProfile.initials}
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-white">
                          {myMentorProfile.fullName}
                        </h3>
                        <p className="text-xs text-amber-400 font-medium">
                          {myMentorProfile.headline}
                        </p>
                        <p className="text-xs text-zinc-400 mt-1">
                          {myMentorProfile.degree} · {myMentorProfile.institution} ({myMentorProfile.graduationYear}) · {formatTeachingPreferenceLabel(myMentorProfile.defaultTeachingPreference)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenMentorForm}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer self-start md:self-auto"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                      <span>Edit Mentor Profile</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h3 className="text-base font-bold text-white">
                        Mentor Dashboard · Incoming Student Mentorship Queue
                      </h3>
                      <p className="text-xs text-zinc-400">
                        Review incoming requests, configure Free vs. Paid teaching plans with Free Demo Classes, or publish your own Mentor Account in the directory.
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="dashboard-create-mentor-btn"
                      onClick={handleOpenMentorForm}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold cursor-pointer shrink-0 self-start sm:self-auto"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Mentor Account</span>
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-zinc-800 pt-4">
                  <div className="space-y-1">
                    <span className="text-xs text-zinc-400">Pending Requests</span>
                    <p
                      data-testid="mentor-dashboard-pending-count"
                      className="text-2xl font-extrabold font-mono tabular-nums text-amber-400"
                    >
                      {pendingDashboardCount}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-zinc-400">Accepted Mentees</span>
                    <p
                      data-testid="mentor-dashboard-accepted-count"
                      className="text-2xl font-extrabold font-mono tabular-nums text-emerald-400"
                    >
                      {acceptedDashboardCount}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-zinc-400">Total Study Threads</span>
                    <p className="text-2xl font-extrabold font-mono tabular-nums text-white">
                      {mentorDashboardRequests.length}
                    </p>
                  </div>
                </div>
              </div>

              {/* Split Workspace: Incoming Student Requests + Teaching Terms Proposal & 1-on-1 Direct Reply Thread */}
              <div className="rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden">
                <div className="px-6 py-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Incoming Student Requests &amp; Teaching Plan Proposals
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Choose Free Mentorship or Paid Mentorship with INR fees &amp; Free Demo Classes before accepting a learner.
                    </p>
                  </div>

                  <div
                    role="group"
                    aria-label="Filter incoming mentorship requests"
                    className="flex items-center gap-1 bg-zinc-900 p-1 rounded-xl border border-zinc-800"
                  >
                    {(['all', 'pending', 'accepted'] as const).map(tab => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setDashboardFilter(tab)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                          dashboardFilter === tab
                            ? 'bg-amber-500 text-zinc-950 font-bold'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredDashboardRequests.length === 0 ? (
                  <div className="p-8 text-center text-xs text-zinc-400">
                    No student requests match this status filter yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800">
                    {/* Left: Student Requests List */}
                    <div className="lg:col-span-5 divide-y divide-zinc-800/80 max-h-[680px] overflow-y-auto">
                      {filteredDashboardRequests.map(req => {
                        const isSelected = activeDashboardThread?.id === req.id;
                        return (
                          <div
                            key={req.id}
                            data-testid={`dashboard-request-item-${req.id}`}
                            className={`p-4 space-y-3 transition-colors ${
                              isSelected ? 'bg-amber-500/8' : 'hover:bg-zinc-900/70'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setActiveDashboardThreadId(req.id)}
                              className="w-full text-left space-y-1 cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-xs font-bold ${
                                    isSelected ? 'text-amber-400' : 'text-white'
                                  }`}
                                >
                                  {req.studentName}
                                </span>
                                <span
                                  className={`text-[11px] font-semibold ${
                                    req.status === 'accepted'
                                      ? 'text-emerald-400'
                                      : req.status === 'declined'
                                        ? 'text-rose-400'
                                        : 'text-amber-400'
                                  }`}
                                >
                                  {req.status === 'accepted'
                                    ? 'Accepted'
                                    : req.status === 'declined'
                                      ? 'Declined'
                                      : 'Pending Review'}
                                </span>
                              </div>
                              <p className="text-[11px] text-zinc-400">
                                <strong className="text-zinc-200">{req.requestedSubject}</strong> · {req.courseTitle}
                              </p>
                              <p className="text-[11px] text-zinc-500">
                                Mentor: {req.mentorName} · {req.studentRole}
                              </p>
                              {req.teachingPlan ? (
                                <p
                                  className={`text-[11px] font-bold font-mono tabular-nums pt-0.5 ${
                                    req.teachingPlan.mode === 'free'
                                      ? 'text-emerald-400'
                                      : 'text-amber-300'
                                  }`}
                                >
                                  {formatTeachingPlanBadge(req.teachingPlan)}
                                </p>
                              ) : (
                                <p className="text-[11px] text-amber-400/90">
                                  Goal: {req.studyGoal}
                                </p>
                              )}
                              <p className="text-xs text-zinc-300 line-clamp-2 pt-0.5">
                                {req.goalMessage}
                              </p>
                            </button>

                            {req.status === 'pending' && (
                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  data-testid={`review-plan-${req.id}`}
                                  onClick={() => setActiveDashboardThreadId(req.id)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold cursor-pointer"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                  <span>Set Terms &amp; Accept</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateRequestStatus(req.id, 'declined')
                                  }
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Decline</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Right: Teaching Terms Proposal Card (when pending) + Live Mentor-Student 1-on-1 Reply Thread */}
                    {activeDashboardThread && (
                      <div className="lg:col-span-7 flex flex-col">
                        {activeDashboardThread.status === 'pending' && (
                          <MentorTeachingPlanCard
                            request={activeDashboardThread}
                            mentorDefaultPreference={
                              hubState.mentors.find(
                                m => m.id === activeDashboardThread.mentorId
                              )?.defaultTeachingPreference
                            }
                            onAcceptWithPlan={planInput =>
                              handleAcceptWithTeachingPlan(
                                activeDashboardThread.id,
                                planInput
                              )
                            }
                            onDecline={() =>
                              handleUpdateRequestStatus(
                                activeDashboardThread.id,
                                'declined'
                              )
                            }
                          />
                        )}

                        <StudyThreadPanel
                          key={activeDashboardThread.id}
                          thread={activeDashboardThread}
                          viewerRole="mentor"
                          allTrackers={allTrackers}
                          activeTracker={activeTracker}
                          messagesTestId="dashboard-thread-messages"
                          inputTestId="dashboard-thread-reply-input"
                          sendBtnTestId="dashboard-thread-reply-btn"
                          onSendMessage={payload =>
                            handlePostThreadItem(
                              activeDashboardThread,
                              'mentor',
                              payload
                            )
                          }
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* Connect / Request Mentorship Modal (Obsidian Dark & Forge Amber) */}
      {connectingMentor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-mentor-modal-title"
          data-testid="connect-mentor-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget) setConnectingMentor(null);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl overflow-hidden text-zinc-100">
            <div className="px-6 py-4 border-b border-zinc-800 flex items-start justify-between gap-3">
              <div>
                <h3
                  id="connect-mentor-modal-title"
                  className="text-base font-extrabold text-white"
                >
                  Request Mentorship with {connectingMentor.fullName}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {connectingMentor.profession} · {connectingMentor.availability}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close mentorship request dialog"
                onClick={() => setConnectingMentor(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitMentorshipRequest}
              className="p-6 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="mentorship-subject-select"
                    className="block text-xs font-semibold text-zinc-200"
                  >
                    Subject Requested
                  </label>
                  <select
                    id="mentorship-subject-select"
                    data-testid="mentorship-subject-select"
                    value={selectedRequestSubject}
                    onChange={e => setSelectedRequestSubject(e.target.value)}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
                  >
                    {Array.from(
                      new Set([
                        ...connectingMentor.subjects,
                        activeTracker.category,
                      ].filter(Boolean))
                    ).map(subj => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="mentorship-course-select"
                    className="block text-xs font-semibold text-zinc-200"
                  >
                    Link Your Mettleway. Course
                  </label>
                  <select
                    id="mentorship-course-select"
                    data-testid="mentorship-course-select"
                    value={selectedCourseId}
                    onChange={e => setSelectedCourseId(e.target.value)}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
                  >
                    {allTrackers.map(course => (
                      <option key={course.id} value={course.id}>
                        {course.title} ({course.category})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mentorship-study-goal-select"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Primary Study Goal
                </label>
                <select
                  id="mentorship-study-goal-select"
                  data-testid="mentorship-study-goal-select"
                  value={selectedStudyGoal}
                  onChange={e => setSelectedStudyGoal(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
                >
                  {STUDENT_STUDY_GOALS.map(goal => (
                    <option key={goal} value={goal}>
                      {goal}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mentorship-goal-textarea"
                  className="block text-xs font-semibold text-zinc-200"
                >
                  Short Message to {connectingMentor.fullName}
                </label>
                <textarea
                  id="mentorship-goal-textarea"
                  data-testid="mentorship-goal-textarea"
                  rows={4}
                  value={requestGoalText}
                  onChange={e => {
                    setRequestGoalText(e.target.value);
                    if (requestError) setRequestError('');
                  }}
                  placeholder={`Introduce your study schedule, current topic roadblocks, or code review goals for ${activeTracker.title}...`}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500 resize-none"
                />
                {requestError && (
                  <p className="text-[11px] text-rose-400">{requestError}</p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setConnectingMentor(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="submit-mentorship-request-btn"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Request &amp; Open Thread</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
