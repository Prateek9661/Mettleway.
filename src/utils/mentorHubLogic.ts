export type MentorTeachingPreference =
  | 'free'
  | 'paid_with_demos'
  | 'decide_per_request';

export type TeachingMode = 'free' | 'paid';

export type FeeBillingUnit = 'session' | 'month';

export interface MentorshipTeachingPlan {
  mode: TeachingMode;
  subjectCovered: string;
  feeInr?: number;
  feeUnit?: FeeBillingUnit;
  freeDemoClasses: number;
  welcomeNote?: string;
  firstDemoSlot?: string;
  proposedAt: number;
  studentConfirmedAt?: number;
  bookedDemoCount: number;
}

export interface TeachingPlanProposalInput {
  mode: TeachingMode;
  subjectCovered: string;
  feeInr?: number;
  feeUnit?: FeeBillingUnit;
  freeDemoClasses: number;
  welcomeNote?: string;
  firstDemoSlot?: string;
}

export interface TeachingPlanValidationResult {
  valid: boolean;
  errors: {
    subjectCovered?: string;
    feeInr?: string;
    freeDemoClasses?: string;
  };
}

export interface MentorProfile {
  id: string;
  fullName: string;
  headline: string;
  degree: string;
  institution: string;
  graduationYear: string;
  profession: string;
  subjects: string[];
  experienceLevel: string;
  experienceYears: string;
  teachingBio: string;
  availability: string;
  defaultTeachingPreference: MentorTeachingPreference;
  initials: string;
  isUserCreated?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type MentorshipRequestStatus = 'pending' | 'accepted' | 'declined';

export type ThreadMessageKind = 'text' | 'checkpoint' | 'session' | 'plan';

export interface SyllabusCheckpointMeta {
  courseTitle: string;
  lessonTitle: string;
  moduleTitle?: string;
  completed?: boolean;
}

export interface DoubtSessionMeta {
  date: string;
  time: string;
  topic: string;
}

export interface StudyThreadMessage {
  id: string;
  senderRole: 'student' | 'mentor';
  senderName: string;
  kind?: ThreadMessageKind;
  text: string;
  checkpoint?: SyllabusCheckpointMeta;
  session?: DoubtSessionMeta;
  timestamp: number;
}

export interface MentorshipRequest {
  id: string;
  mentorId: string;
  mentorName: string;
  studentName: string;
  studentRole: string;
  courseId: string;
  courseTitle: string;
  courseCategory: string;
  requestedSubject: string;
  studyGoal: string;
  goalMessage: string;
  status: MentorshipRequestStatus;
  teachingPlan?: MentorshipTeachingPlan;
  createdAt: number;
  updatedAt: number;
  messages: StudyThreadMessage[];
}

export interface MentorHubState {
  mentors: MentorProfile[];
  myMentorProfileId: string | null;
  requests: MentorshipRequest[];
}

export interface MentorProfileFormInput {
  fullName: string;
  headline: string;
  degree: string;
  institution: string;
  graduationYear: string;
  profession: string;
  subjects: string[];
  experienceLevel: string;
  experienceYears: string;
  teachingBio: string;
  availability: string;
  defaultTeachingPreference: MentorTeachingPreference;
}

export interface MentorValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof MentorProfileFormInput, string>>;
}

export const MENTOR_HUB_STORAGE_KEY = 'mettleway_mentor_hub_v1';

export const FREE_DEMO_COUNT_OPTIONS = [0, 1, 2, 3, 5] as const;

export const TEACHING_PREFERENCE_OPTIONS: Array<{
  value: MentorTeachingPreference;
  label: string;
  shortLabel: string;
}> = [
  {
    value: 'free',
    label: 'Free Mentorship',
    shortLabel: 'Free Mentorship',
  },
  {
    value: 'paid_with_demos',
    label: 'Paid with Free Demos',
    shortLabel: 'Paid · Free Demos Available',
  },
  {
    value: 'decide_per_request',
    label: 'Decide Per Request',
    shortLabel: 'Free / Paid Per Request',
  },
];

export function formatTeachingPreferenceLabel(
  pref?: MentorTeachingPreference
): string {
  const match = TEACHING_PREFERENCE_OPTIONS.find(o => o.value === pref);
  return match ? match.shortLabel : 'Free / Paid Per Request';
}

export function formatTeachingPlanBadge(plan: MentorshipTeachingPlan): string {
  if (plan.mode === 'free') {
    return '100% Free Mentorship';
  }
  const formattedFee =
    typeof plan.feeInr === 'number'
      ? `₹${plan.feeInr.toLocaleString('en-IN')}`
      : '₹0';
  const unit = plan.feeUnit === 'month' ? 'month' : 'session';
  const demoText =
    plan.freeDemoClasses > 0
      ? `Includes ${plan.freeDemoClasses} Free Demo ${
          plan.freeDemoClasses === 1 ? 'Class' : 'Classes'
        }`
      : 'No Free Demo Classes';
  return `Paid Mentorship · ${formattedFee} / ${unit} (${demoText})`;
}

export const MENTOR_EXPERIENCE_LEVELS: string[] = [
  'Peer / Early-Career Mentor (1–3 yrs)',
  'Mid-Level Engineer / Educator (3–5 yrs)',
  'Senior Engineer / Lecturer (5–8 yrs)',
  'Staff / Principal / Professor (8+ yrs)',
];

export const STUDENT_STUDY_GOALS: string[] = [
  'Master Core Fundamentals',
  'Coding Interview & DSA Prep',
  'University Exam & Semester Prep',
  'JEE / Board & STEM Concept Mastery',
  'Build a Production Capstone Project',
  'Daily Accountability & Code Review',
];

export const PRESET_MENTOR_SUBJECTS: string[] = [
  'Physics',
  'Chemistry',
  'Mathematics',
  'C Programming',
  'Python',
  'DBMS & SQL',
  'Web Development',
  'Data Structures & Algorithms',
  'System Design',
  'Operating Systems',
  'Computer Networks',
  'Java & OOP',
  'Machine Learning',
];

const HONORIFIC_PREFIXES = new Set(['dr.', 'dr', 'prof.', 'prof', 'mr.', 'mr', 'ms.', 'ms', 'mrs.', 'mrs']);

export function computeInitials(fullName: string): string {
  const rawParts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const parts =
    rawParts.length > 1 && HONORIFIC_PREFIXES.has(rawParts[0].toLowerCase())
      ? rawParts.slice(1)
      : rawParts;
  if (parts.length === 0) return 'MT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatMentorGreetingName(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Mentor';
  if (parts.length >= 2 && HONORIFIC_PREFIXES.has(parts[0].toLowerCase())) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0];
}

export const STARTER_MENTORS: MentorProfile[] = [
  {
    id: 'mentor-ananya-sharma',
    fullName: 'Dr. Ananya Sharma',
    headline: 'C & Data Structures Educator · Competitive Problem Solving Mentor',
    degree: 'Ph.D. in Computer Science',
    institution: 'IIT Delhi',
    graduationYear: '2019',
    profession: 'Staff Software Engineer · Core Infrastructure',
    subjects: ['Data Structures & Algorithms', 'C Programming', 'Operating Systems'],
    experienceLevel: 'Senior Engineer / Lecturer (5–8 yrs)',
    experienceYears: '7+ years',
    teachingBio:
      'I help self-learners build deep intuition for pointers, recursion, graph algorithms, and memory layout—moving past rote memorization into clean, dry-runnable problem solving.',
    availability: 'Mon, Wed, Fri · 7:30 PM – 9:30 PM IST',
    defaultTeachingPreference: 'decide_per_request',
    initials: 'AS',
    isUserCreated: false,
    createdAt: 1730000000000,
    updatedAt: 1730000000000,
  },
  {
    id: 'mentor-kavita-kulkarni',
    fullName: 'Dr. Kavita Kulkarni',
    headline: 'Physics & Mathematics Educator · Mechanics, Electromagnetism & Calculus',
    degree: 'M.Sc. in Physics',
    institution: 'University of Pune',
    graduationYear: '2016',
    profession: 'Senior Physics & Mathematics Lecturer',
    subjects: ['Physics', 'Mathematics'],
    experienceLevel: 'Staff / Principal / Professor (8+ yrs)',
    experienceYears: '9 years',
    teachingBio:
      'Specializes in conceptual Physics and Engineering Mathematics—guiding learners through free-body diagrams, electrodynamics, differential equations, and structured daily numerical drills.',
    availability: 'Mon–Fri · 6:30 PM – 8:30 PM IST & Sun Mornings',
    defaultTeachingPreference: 'paid_with_demos',
    initials: 'KK',
    isUserCreated: false,
    createdAt: 1730000005000,
    updatedAt: 1730000005000,
  },
  {
    id: 'mentor-arjun-menon',
    fullName: 'Prof. Arjun Menon',
    headline: 'Chemistry & Applied Mathematics Mentor · Organic, Physical & Linear Algebra',
    degree: 'B.Tech in Chemical Engineering',
    institution: 'IIT Madras',
    graduationYear: '2019',
    profession: 'Academic STEM Mentor & Chemical Process Specialist',
    subjects: ['Chemistry', 'Mathematics', 'Physics'],
    experienceLevel: 'Senior Engineer / Lecturer (5–8 yrs)',
    experienceYears: '6 years',
    teachingBio:
      'Helps students demystify reaction mechanisms, chemical thermodynamics, electrochemistry, and applied calculus with first-principles intuition and focused weekly doubt sessions.',
    availability: 'Tue, Thu, Sat · 7:00 PM – 9:30 PM IST',
    defaultTeachingPreference: 'free',
    initials: 'AM',
    isUserCreated: false,
    createdAt: 1730000008000,
    updatedAt: 1730000008000,
  },
  {
    id: 'mentor-rohan-deshmukh',
    fullName: 'Rohan Deshmukh',
    headline: 'Senior Full-Stack Developer · React, Node.js & System Design Coach',
    degree: 'B.Tech in Computer Engineering',
    institution: 'NIT Surathkal',
    graduationYear: '2018',
    profession: 'Principal Frontend Architect · FinTech Systems',
    subjects: ['Web Development', 'System Design', 'DBMS & SQL'],
    experienceLevel: 'Staff / Principal / Professor (8+ yrs)',
    experienceYears: '8 years',
    teachingBio:
      'Focused on bridging tutorial projects and production engineering: TypeScript architecture, REST/database schema modeling, caching strategies, and code review habits.',
    availability: 'Tue, Thu · 8:00 PM – 10:00 PM IST & Sat Mornings',
    defaultTeachingPreference: 'paid_with_demos',
    initials: 'RD',
    isUserCreated: false,
    createdAt: 1730000010000,
    updatedAt: 1730000010000,
  },
  {
    id: 'mentor-meera-iyer',
    fullName: 'Meera Iyer',
    headline: 'Database Internals, SQL Optimization & Backend Engineering Mentor',
    degree: 'M.S. in Data Systems',
    institution: 'IIIT Hyderabad',
    graduationYear: '2020',
    profession: 'Senior Database Engineer · Cloud Storage',
    subjects: ['DBMS & SQL', 'Python', 'System Design'],
    experienceLevel: 'Senior Engineer / Lecturer (5–8 yrs)',
    experienceYears: '6 years',
    teachingBio:
      'Passionate about helping college students and working engineers master normalization, B-Tree indexing, ACID transactions, query plans, and clean Python backend APIs.',
    availability: 'Wed, Sat, Sun · 6:00 PM – 8:30 PM IST',
    defaultTeachingPreference: 'free',
    initials: 'MI',
    isUserCreated: false,
    createdAt: 1730000020000,
    updatedAt: 1730000020000,
  },
  {
    id: 'mentor-kabir-malhotra',
    fullName: 'Kabir Malhotra',
    headline: 'Applied Python, Machine Learning Foundations & Interview Prep',
    degree: 'B.E. in Information Technology',
    institution: 'BITS Pilani',
    graduationYear: '2021',
    profession: 'Applied ML Engineer · AI Platform Team',
    subjects: ['Python', 'Machine Learning', 'Data Structures & Algorithms'],
    experienceLevel: 'Mid-Level Engineer / Educator (3–5 yrs)',
    experienceYears: '5 years',
    teachingBio:
      'Guides learners through structured daily Python drills, NumPy/Pandas workflows, core ML math, and end-to-end capstone debugging without getting stuck in passive tutorials.',
    availability: 'Daily · 9:00 PM – 10:30 PM IST',
    defaultTeachingPreference: 'decide_per_request',
    initials: 'KM',
    isUserCreated: false,
    createdAt: 1730000030000,
    updatedAt: 1730000030000,
  },
];

export function buildSampleIncomingRequestsForMentor(mentor: MentorProfile): MentorshipRequest[] {
  const primarySubject = mentor.subjects[0] || 'Data Structures & Algorithms';
  const secondarySubject = mentor.subjects[1] || mentor.subjects[0] || 'Web Development';
  const greetingName = formatMentorGreetingName(mentor.fullName);
  const now = Date.now();

  return [
    {
      id: `req-sample-1-${mentor.id}`,
      mentorId: mentor.id,
      mentorName: mentor.fullName,
      studentName: 'Aarav Verma',
      studentRole: 'B.Tech CSE · 3rd Year',
      courseId: 'sample-course-1',
      courseTitle: `${primarySubject} Mastery Roadmap`,
      courseCategory: primarySubject,
      requestedSubject: primarySubject,
      studyGoal: 'Coding Interview & DSA Prep',
      goalMessage: `Hi ${greetingName}, I am following a daily Mettleway. study schedule for ${primarySubject} and would appreciate a weekly 15-minute review of my practice problems and doubts.`,
      status: 'pending',
      createdAt: now - 1000 * 60 * 45,
      updatedAt: now - 1000 * 60 * 45,
      messages: [
        {
          id: `msg-sample-1-${mentor.id}`,
          senderRole: 'student',
          senderName: 'Aarav Verma',
          kind: 'text',
          text: `Hi ${greetingName}, I am following a daily Mettleway. study schedule for ${primarySubject} and would appreciate a weekly 15-minute review of my practice problems and doubts.`,
          timestamp: now - 1000 * 60 * 45,
        },
      ],
    },
    {
      id: `req-sample-2-${mentor.id}`,
      mentorId: mentor.id,
      mentorName: mentor.fullName,
      studentName: 'Priya Nair',
      studentRole: 'Working Professional · Junior Developer',
      courseId: 'sample-course-2',
      courseTitle: `${secondarySubject} Practical Track`,
      courseCategory: secondarySubject,
      requestedSubject: secondarySubject,
      studyGoal: 'Build a Production Capstone Project',
      goalMessage: `Hello! I study 45 minutes every evening after work on ${secondarySubject}. Could you guide me on structuring hands-on mini projects so I retain concepts better?`,
      status: 'pending',
      createdAt: now - 1000 * 60 * 140,
      updatedAt: now - 1000 * 60 * 140,
      messages: [
        {
          id: `msg-sample-2-${mentor.id}`,
          senderRole: 'student',
          senderName: 'Priya Nair',
          kind: 'text',
          text: `Hello! I study 45 minutes every evening after work on ${secondarySubject}. Could you guide me on structuring hands-on mini projects so I retain concepts better?`,
          timestamp: now - 1000 * 60 * 140,
        },
      ],
    },
  ];
}

export function getInitialMentorHubState(): MentorHubState {
  return {
    mentors: STARTER_MENTORS.map(m => ({ ...m, subjects: [...m.subjects] })),
    myMentorProfileId: null,
    requests: [],
  };
}

export function loadMentorHubState(
  storage?: Pick<Storage, 'getItem'> | null
): MentorHubState {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;

  if (!store) return getInitialMentorHubState();

  try {
    const raw = store.getItem(MENTOR_HUB_STORAGE_KEY);
    if (!raw) return getInitialMentorHubState();
    const parsed = JSON.parse(raw) as Partial<MentorHubState>;

    const starterPrefMap = new Map(
      STARTER_MENTORS.map(s => [s.id, s.defaultTeachingPreference])
    );

    const savedMentors = Array.isArray(parsed.mentors)
      ? parsed.mentors.map(m => ({
          ...m,
          experienceLevel:
            m.experienceLevel || MENTOR_EXPERIENCE_LEVELS[1],
          defaultTeachingPreference:
            m.defaultTeachingPreference ||
            starterPrefMap.get(m.id) ||
            'decide_per_request',
        }))
      : [];
    const existingIds = new Set(savedMentors.map(m => m.id));
    const mergedMentors = [
      ...savedMentors,
      ...STARTER_MENTORS.filter(starter => !existingIds.has(starter.id)),
    ];

    const savedRequests = Array.isArray(parsed.requests)
      ? parsed.requests.map(r => ({
          ...r,
          studyGoal: r.studyGoal || STUDENT_STUDY_GOALS[0],
          requestedSubject: r.requestedSubject || r.courseCategory || 'General',
        }))
      : [];

    return {
      mentors: mergedMentors.length > 0 ? mergedMentors : getInitialMentorHubState().mentors,
      myMentorProfileId:
        typeof parsed.myMentorProfileId === 'string' ? parsed.myMentorProfileId : null,
      requests: savedRequests,
    };
  } catch {
    return getInitialMentorHubState();
  }
}

export function saveMentorHubState(
  state: MentorHubState,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!store) return;
  try {
    store.setItem(MENTOR_HUB_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function addCustomSubjectTag(existingSubjects: string[], rawTag: string): string[] {
  const cleaned = rawTag.trim().replace(/\s+/g, ' ');
  if (!cleaned) return existingSubjects;
  const exists = existingSubjects.some(
    s => s.toLowerCase() === cleaned.toLowerCase()
  );
  if (exists) return existingSubjects;
  return [...existingSubjects, cleaned];
}

export function validateMentorProfileInput(
  input: MentorProfileFormInput
): MentorValidationResult {
  const errors: Partial<Record<keyof MentorProfileFormInput, string>> = {};

  if (!input.fullName.trim()) {
    errors.fullName = 'Please enter your full name.';
  }
  if (!input.headline.trim()) {
    errors.headline = 'Please add a short professional headline.';
  }
  if (!input.degree.trim()) {
    errors.degree = 'Please enter your degree or qualification.';
  }
  if (!input.institution.trim()) {
    errors.institution = 'Please enter your institution or university.';
  }
  const yearTrimmed = input.graduationYear.trim();
  if (!yearTrimmed || !/^(19|20)\d{2}$/.test(yearTrimmed)) {
    errors.graduationYear = 'Enter a valid 4-digit graduation year (e.g. 2022).';
  }
  if (!input.profession.trim()) {
    errors.profession = 'Please enter your profession or current role.';
  }
  if (!Array.isArray(input.subjects) || input.subjects.length === 0) {
    errors.subjects = 'Select or add at least one subject you teach.';
  }
  if (!input.experienceLevel || !input.experienceLevel.trim()) {
    errors.experienceLevel = 'Select your experience level.';
  }
  if (!input.experienceYears.trim()) {
    errors.experienceYears = 'Please enter your teaching or industry experience.';
  }
  if (!input.teachingBio.trim() || input.teachingBio.trim().length < 20) {
    errors.teachingBio = 'Write a brief teaching bio (at least 20 characters).';
  }
  if (!input.availability.trim()) {
    errors.availability = 'Specify your preferred office hours or availability window.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function upsertMentorProfile(
  state: MentorHubState,
  input: MentorProfileFormInput
): { state: MentorHubState; profile: MentorProfile } {
  const now = Date.now();
  const normalizedSubjects = Array.from(
    new Set(input.subjects.map(s => s.trim()).filter(Boolean))
  );

  const existingId = state.myMentorProfileId;
  const existingProfile = existingId
    ? state.mentors.find(m => m.id === existingId)
    : undefined;

  if (existingProfile) {
    const updatedProfile: MentorProfile = {
      ...existingProfile,
      fullName: input.fullName.trim(),
      headline: input.headline.trim(),
      degree: input.degree.trim(),
      institution: input.institution.trim(),
      graduationYear: input.graduationYear.trim(),
      profession: input.profession.trim(),
      subjects: normalizedSubjects,
      experienceLevel: input.experienceLevel.trim() || MENTOR_EXPERIENCE_LEVELS[1],
      experienceYears: input.experienceYears.trim(),
      teachingBio: input.teachingBio.trim(),
      availability: input.availability.trim(),
      defaultTeachingPreference:
        input.defaultTeachingPreference || 'decide_per_request',
      initials: computeInitials(input.fullName),
      isUserCreated: true,
      updatedAt: now,
    };

    const nextMentors = state.mentors.map(m =>
      m.id === updatedProfile.id ? updatedProfile : m
    );
    const nextRequests = state.requests.map(req =>
      req.mentorId === updatedProfile.id
        ? { ...req, mentorName: updatedProfile.fullName }
        : req
    );

    return {
      state: {
        ...state,
        mentors: nextMentors,
        requests: nextRequests,
      },
      profile: updatedProfile,
    };
  }

  const newId = `mentor-user-${now}`;
  const createdProfile: MentorProfile = {
    id: newId,
    fullName: input.fullName.trim(),
    headline: input.headline.trim(),
    degree: input.degree.trim(),
    institution: input.institution.trim(),
    graduationYear: input.graduationYear.trim(),
    profession: input.profession.trim(),
    subjects: normalizedSubjects,
    experienceLevel: input.experienceLevel.trim() || MENTOR_EXPERIENCE_LEVELS[1],
    experienceYears: input.experienceYears.trim(),
    teachingBio: input.teachingBio.trim(),
    availability: input.availability.trim(),
    defaultTeachingPreference:
      input.defaultTeachingPreference || 'decide_per_request',
    initials: computeInitials(input.fullName),
    isUserCreated: true,
    createdAt: now,
    updatedAt: now,
  };

  const sampleIncoming = buildSampleIncomingRequestsForMentor(createdProfile);

  return {
    state: {
      mentors: [createdProfile, ...state.mentors],
      myMentorProfileId: createdProfile.id,
      requests: [...sampleIncoming, ...state.requests],
    },
    profile: createdProfile,
  };
}

export function filterMentors(
  mentors: MentorProfile[],
  options: { query?: string; subject?: string }
): MentorProfile[] {
  const query = (options.query || '').trim().toLowerCase();
  const subject = (options.subject || 'All').trim().toLowerCase();

  return mentors.filter(mentor => {
    const matchesSubject =
      !subject ||
      subject === 'all' ||
      mentor.subjects.some(s => s.toLowerCase() === subject);

    if (!matchesSubject) return false;
    if (!query) return true;

    const haystack = [
      mentor.fullName,
      mentor.headline,
      mentor.degree,
      mentor.institution,
      mentor.graduationYear,
      mentor.profession,
      mentor.teachingBio,
      mentor.availability,
      ...mentor.subjects,
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(query);
  });
}

export function createMentorshipRequest(
  state: MentorHubState,
  params: {
    mentorId: string;
    studentName: string;
    studentRole: string;
    courseId: string;
    courseTitle: string;
    courseCategory: string;
    requestedSubject?: string;
    studyGoal?: string;
    goalMessage: string;
  }
): { state: MentorHubState; request: MentorshipRequest } {
  const mentor = state.mentors.find(m => m.id === params.mentorId);
  if (!mentor) {
    throw new Error(`Mentor not found: ${params.mentorId}`);
  }

  const trimmedGoal = params.goalMessage.trim();
  if (!trimmedGoal) {
    throw new Error('Please write a brief mentorship goal or question.');
  }

  const normalizedStudyGoal = (params.studyGoal || STUDENT_STUDY_GOALS[0]).trim();
  const normalizedSubject = (
    params.requestedSubject ||
    mentor.subjects[0] ||
    params.courseCategory ||
    'General'
  ).trim();
  const now = Date.now();
  const newRequest: MentorshipRequest = {
    id: `req-${now}-${Math.random().toString(36).slice(2, 7)}`,
    mentorId: mentor.id,
    mentorName: mentor.fullName,
    studentName: params.studentName.trim() || 'Mettleway. Learner',
    studentRole: params.studentRole.trim() || 'Self-Paced Learner',
    courseId: params.courseId,
    courseTitle: params.courseTitle,
    courseCategory: params.courseCategory,
    requestedSubject: normalizedSubject,
    studyGoal: normalizedStudyGoal,
    goalMessage: trimmedGoal,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
    messages: [
      {
        id: `msg-${now}-init`,
        senderRole: 'student',
        senderName: params.studentName.trim() || 'Mettleway. Learner',
        kind: 'text',
        text: trimmedGoal,
        timestamp: now,
      },
    ],
  };

  return {
    state: {
      ...state,
      requests: [newRequest, ...state.requests],
    },
    request: newRequest,
  };
}

export function validateTeachingPlanInput(
  input: TeachingPlanProposalInput
): TeachingPlanValidationResult {
  const errors: TeachingPlanValidationResult['errors'] = {};

  if (!input.subjectCovered || !input.subjectCovered.trim()) {
    errors.subjectCovered = 'Specify the subject covered under this mentorship plan.';
  }

  if (input.mode === 'paid') {
    if (
      typeof input.feeInr !== 'number' ||
      !Number.isFinite(input.feeInr) ||
      input.feeInr <= 0
    ) {
      errors.feeInr = 'Enter a valid fee amount greater than ₹0.';
    }
    if (
      !Number.isInteger(input.freeDemoClasses) ||
      input.freeDemoClasses < 0 ||
      input.freeDemoClasses > 10
    ) {
      errors.freeDemoClasses = 'Select a valid number of free demo classes.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function acceptRequestWithTeachingPlan(
  state: MentorHubState,
  requestId: string,
  input: TeachingPlanProposalInput
): MentorHubState {
  const validation = validateTeachingPlanInput(input);
  if (!validation.valid) {
    throw new Error(
      validation.errors.feeInr ||
        validation.errors.subjectCovered ||
        validation.errors.freeDemoClasses ||
        'Invalid teaching plan.'
    );
  }

  const now = Date.now();
  return {
    ...state,
    requests: state.requests.map(req => {
      if (req.id !== requestId) return req;

      const plan: MentorshipTeachingPlan = {
        mode: input.mode,
        subjectCovered:
          input.subjectCovered.trim() || req.requestedSubject || req.courseCategory,
        feeInr: input.mode === 'paid' ? Math.round(input.feeInr || 0) : undefined,
        feeUnit: input.mode === 'paid' ? input.feeUnit || 'session' : undefined,
        freeDemoClasses: input.mode === 'paid' ? input.freeDemoClasses : 0,
        welcomeNote: input.welcomeNote?.trim() || undefined,
        firstDemoSlot: input.firstDemoSlot?.trim() || undefined,
        proposedAt: now,
        bookedDemoCount: 0,
      };

      const badge = formatTeachingPlanBadge(plan);
      const summaryParts = [
        `Mentorship accepted for ${plan.subjectCovered} — ${badge}.`,
      ];
      if (plan.firstDemoSlot) {
        summaryParts.push(`First Demo / Kickoff Slot: ${plan.firstDemoSlot}.`);
      }
      if (plan.welcomeNote) {
        summaryParts.push(plan.welcomeNote);
      }

      const planMessage: StudyThreadMessage = {
        id: `msg-${now}-plan`,
        senderRole: 'mentor',
        senderName: req.mentorName,
        kind: 'plan',
        text: summaryParts.join(' '),
        timestamp: now,
      };

      return {
        ...req,
        status: 'accepted',
        teachingPlan: plan,
        updatedAt: now,
        messages: [...req.messages, planMessage],
      };
    }),
  };
}

export function confirmOrBookDemoInThread(
  state: MentorHubState,
  requestId: string,
  studentName?: string
): MentorHubState {
  const now = Date.now();
  return {
    ...state,
    requests: state.requests.map(req => {
      if (req.id !== requestId || !req.teachingPlan) return req;
      const plan = req.teachingPlan;
      const isPaidWithDemos =
        plan.mode === 'paid' && plan.freeDemoClasses > 0;
      const nextBookedCount = isPaidWithDemos
        ? Math.min(plan.freeDemoClasses, (plan.bookedDemoCount || 0) + 1)
        : plan.bookedDemoCount || 0;

      const updatedPlan: MentorshipTeachingPlan = {
        ...plan,
        studentConfirmedAt: plan.studentConfirmedAt || now,
        bookedDemoCount: nextBookedCount,
      };

      const actor = (studentName || req.studentName || 'Mettleway. Learner').trim();
      const confirmationText = isPaidWithDemos
        ? `Booked Free Demo Class #${nextBookedCount} of ${plan.freeDemoClasses} for ${plan.subjectCovered}${
            plan.firstDemoSlot && nextBookedCount === 1
              ? ` (${plan.firstDemoSlot})`
              : ''
          }. Ready to begin!`
        : `Confirmed ${
            plan.mode === 'free' ? '100% Free Mentorship' : 'Mentorship Plan'
          } for ${plan.subjectCovered}. Excited to get started!`;

      const confirmMsg: StudyThreadMessage = {
        id: `msg-${now}-confirm-${nextBookedCount}`,
        senderRole: 'student',
        senderName: actor,
        kind: 'plan',
        text: confirmationText,
        timestamp: now,
      };

      return {
        ...req,
        teachingPlan: updatedPlan,
        updatedAt: now,
        messages: [...req.messages, confirmMsg],
      };
    }),
  };
}

export function updateMentorshipRequestStatus(
  state: MentorHubState,
  requestId: string,
  status: MentorshipRequestStatus
): MentorHubState {
  const now = Date.now();
  return {
    ...state,
    requests: state.requests.map(req => {
      if (req.id !== requestId) return req;
      const shouldAppendWelcome =
        status === 'accepted' &&
        req.status !== 'accepted' &&
        !req.messages.some(m => m.senderRole === 'mentor');

      const nextMessages = shouldAppendWelcome
        ? [
            ...req.messages,
            {
              id: `msg-${now}-accept`,
              senderRole: 'mentor' as const,
              senderName: req.mentorName,
              kind: 'text' as const,
              text: `Mentorship accepted for "${req.courseTitle}". Share your syllabus checkpoints or schedule a doubt-clearing session here anytime!`,
              timestamp: now,
            },
          ]
        : req.messages;

      return {
        ...req,
        status,
        updatedAt: now,
        messages: nextMessages,
      };
    }),
  };
}

export function appendStudyThreadMessage(
  state: MentorHubState,
  requestId: string,
  params: {
    senderRole: 'student' | 'mentor';
    senderName: string;
    text: string;
    kind?: ThreadMessageKind;
    checkpoint?: SyllabusCheckpointMeta;
    session?: DoubtSessionMeta;
  }
): MentorHubState {
  const trimmed = params.text.trim();
  if (!trimmed) return state;

  const now = Date.now();
  const msg: StudyThreadMessage = {
    id: `msg-${now}-${Math.random().toString(36).slice(2, 6)}`,
    senderRole: params.senderRole,
    senderName: params.senderName.trim() || (params.senderRole === 'mentor' ? 'Mentor' : 'Learner'),
    kind: params.kind || 'text',
    text: trimmed,
    checkpoint: params.checkpoint,
    session: params.session,
    timestamp: now,
  };

  return {
    ...state,
    requests: state.requests.map(req =>
      req.id === requestId
        ? {
            ...req,
            updatedAt: now,
            messages: [...req.messages, msg],
          }
        : req
    ),
  };
}

export function getAllAvailableMentorSubjects(mentors: MentorProfile[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const subject of PRESET_MENTOR_SUBJECTS) {
    const key = subject.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(subject);
    }
  }

  for (const mentor of mentors) {
    for (const subject of mentor.subjects) {
      const key = subject.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        ordered.push(subject);
      }
    }
  }

  return ordered;
}

export function formatThreadTimestamp(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
