import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STARTER_MENTORS,
  PRESET_MENTOR_SUBJECTS,
  MENTOR_HUB_STORAGE_KEY,
  getInitialMentorHubState,
  loadMentorHubState,
  saveMentorHubState,
  validateMentorProfileInput,
  upsertMentorProfile,
  filterMentors,
  createMentorshipRequest,
  updateMentorshipRequestStatus,
  appendStudyThreadMessage,
  addCustomSubjectTag,
  getAllAvailableMentorSubjects,
  computeInitials,
  formatMentorGreetingName,
  formatTeachingPreferenceLabel,
  formatTeachingPlanBadge,
  validateTeachingPlanInput,
  acceptRequestWithTeachingPlan,
  confirmOrBookDemoInThread,
  MentorProfileFormInput,
} from './mentorHubLogic';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

const VALID_MENTOR_INPUT: MentorProfileFormInput = {
  fullName: 'Vikramaditya Joshi',
  headline: 'C & Data Structures Educator · Embedded Linux Mentor',
  degree: 'BCA',
  institution: 'JB Institute of Technology',
  graduationYear: '2020',
  profession: 'Senior Systems Engineer · Kernel Team',
  subjects: ['C Programming', 'Operating Systems', 'Embedded Linux'],
  experienceLevel: 'Senior Engineer / Lecturer (5–8 yrs)',
  experienceYears: '6 years',
  teachingBio:
    'I guide learners through pointers, memory allocators, POSIX threads, and debugging real C codebases step by step.',
  availability: 'Tue, Thu, Sat · 8:00 PM – 9:30 PM IST',
  defaultTeachingPreference: 'paid_with_demos',
};

test('initial mentor hub state ships with 6 realistic starter mentors including Physics, Chemistry & Mathematics', () => {
  const state = getInitialMentorHubState();
  assert.equal(state.mentors.length, 6);
  assert.equal(state.myMentorProfileId, null);
  assert.equal(state.requests.length, 0);
  assert.ok(PRESET_MENTOR_SUBJECTS.includes('Physics'));
  assert.ok(PRESET_MENTOR_SUBJECTS.includes('Chemistry'));
  assert.ok(PRESET_MENTOR_SUBJECTS.includes('Mathematics'));
  assert.ok(
    STARTER_MENTORS.every(
      m => m.degree && m.institution && m.subjects.length > 0 && m.defaultTeachingPreference
    )
  );
  const physicsMentors = filterMentors(state.mentors, { subject: 'Physics' });
  assert.equal(physicsMentors.length, 2);
  const chemMentors = filterMentors(state.mentors, { subject: 'Chemistry' });
  assert.equal(chemMentors.length, 1);
  assert.equal(chemMentors[0].fullName, 'Prof. Arjun Menon');
});

test('validateMentorProfileInput rejects incomplete fields and accepts valid mentor profile', () => {
  const invalid = validateMentorProfileInput({
    fullName: '',
    headline: '',
    degree: '',
    institution: '',
    graduationYear: '99',
    profession: '',
    subjects: [],
    experienceLevel: '',
    experienceYears: '',
    teachingBio: 'Too short',
    availability: '',
    defaultTeachingPreference: 'free',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.fullName);
  assert.ok(invalid.errors.graduationYear);
  assert.ok(invalid.errors.subjects);
  assert.ok(invalid.errors.teachingBio);

  const valid = validateMentorProfileInput(VALID_MENTOR_INPUT);
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('upsertMentorProfile creates a mentor account, seeds incoming student requests, and supports editing', () => {
  const initial = getInitialMentorHubState();
  const created = upsertMentorProfile(initial, VALID_MENTOR_INPUT);

  assert.equal(created.state.mentors.length, 7);
  assert.equal(created.state.myMentorProfileId, created.profile.id);
  assert.equal(created.profile.initials, 'VJ');
  assert.equal(created.profile.isUserCreated, true);
  assert.equal(created.profile.defaultTeachingPreference, 'paid_with_demos');
  assert.equal(created.state.requests.length, 2);
  assert.ok(created.state.requests.every(r => r.mentorId === created.profile.id));

  const edited = upsertMentorProfile(created.state, {
    ...VALID_MENTOR_INPUT,
    fullName: 'Dr. Vikramaditya Joshi',
    availability: 'Weekends 10:00 AM – 1:00 PM IST',
    defaultTeachingPreference: 'free',
  });
  assert.equal(edited.state.mentors.length, 7);
  assert.equal(edited.profile.id, created.profile.id);
  assert.equal(edited.profile.fullName, 'Dr. Vikramaditya Joshi');
  assert.equal(edited.profile.defaultTeachingPreference, 'free');
  assert.ok(edited.state.requests.every(r => r.mentorName === 'Dr. Vikramaditya Joshi'));
});

test('filterMentors filters cleanly by subject, name, and educational background', () => {
  const state = getInitialMentorHubState();

  const dbmsMentors = filterMentors(state.mentors, { subject: 'DBMS & SQL' });
  assert.equal(dbmsMentors.length, 2);

  const iitMentors = filterMentors(state.mentors, { query: 'IIT Delhi' });
  assert.equal(iitMentors.length, 1);
  assert.equal(iitMentors[0].fullName, 'Dr. Ananya Sharma');

  const combined = filterMentors(state.mentors, {
    subject: 'Python',
    query: 'BITS Pilani',
  });
  assert.equal(combined.length, 1);
  assert.equal(combined[0].fullName, 'Kabir Malhotra');
});

test('mentorship request lifecycle: create request, accept mentee, and exchange 1-on-1 messages', () => {
  const initial = getInitialMentorHubState();
  const targetMentor = initial.mentors[0];

  const { state: afterCreate, request } = createMentorshipRequest(initial, {
    mentorId: targetMentor.id,
    studentName: 'Alex Rivera',
    studentRole: 'Software Engineer',
    courseId: 'dsa-striver',
    courseTitle: "Striver's A2Z DSA Master Path",
    courseCategory: 'DSA',
    studyGoal: 'Coding Interview & DSA Prep',
    goalMessage: 'Need help dry-running recursion trees and hashing edge cases.',
  });

  assert.equal(afterCreate.requests.length, 1);
  assert.equal(request.status, 'pending');
  assert.equal(request.studyGoal, 'Coding Interview & DSA Prep');
  assert.equal(request.messages.length, 1);

  const afterAccept = updateMentorshipRequestStatus(afterCreate, request.id, 'accepted');
  const acceptedReq = afterAccept.requests.find(r => r.id === request.id)!;
  assert.equal(acceptedReq.status, 'accepted');
  assert.equal(acceptedReq.messages.length, 2);
  assert.equal(acceptedReq.messages[1].senderRole, 'mentor');

  const afterCheckpoint = appendStudyThreadMessage(afterAccept, request.id, {
    senderRole: 'student',
    senderName: 'Alex Rivera',
    kind: 'checkpoint',
    text: 'Shared Syllabus Checkpoint: Lec 3: Hashing & Frequency Counting Maps',
    checkpoint: {
      courseTitle: "Striver's A2Z DSA Master Path",
      lessonTitle: 'Lec 3: Hashing & Frequency Counting Maps',
      moduleTitle: 'Step 1: Learn the Basics & Math Essentials',
      completed: false,
    },
  });

  const afterSession = appendStudyThreadMessage(afterCheckpoint, request.id, {
    senderRole: 'mentor',
    senderName: targetMentor.fullName,
    kind: 'session',
    text: 'Scheduled Doubt-Clearing Session on 2026-12-01 at 20:00 — Collision handling & unordered_map',
    session: {
      date: '2026-12-01',
      time: '20:00',
      topic: 'Collision handling & unordered_map',
    },
  });

  const updatedReq = afterSession.requests.find(r => r.id === request.id)!;
  assert.equal(updatedReq.messages.length, 4);
  assert.equal(updatedReq.messages[2].kind, 'checkpoint');
  assert.equal(updatedReq.messages[2].checkpoint?.lessonTitle, 'Lec 3: Hashing & Frequency Counting Maps');
  assert.equal(updatedReq.messages[3].kind, 'session');
  assert.equal(updatedReq.messages[3].session?.topic, 'Collision handling & unordered_map');
});

test('addCustomSubjectTag trims and deduplicates custom subjects case-insensitively', () => {
  const list = addCustomSubjectTag(['Python', 'DBMS & SQL'], '  python  ');
  assert.deepEqual(list, ['Python', 'DBMS & SQL']);

  const added = addCustomSubjectTag(list, '  Compiler Design  ');
  assert.deepEqual(added, ['Python', 'DBMS & SQL', 'Compiler Design']);

  const allSubjects = getAllAvailableMentorSubjects([
    ...STARTER_MENTORS,
    {
      ...STARTER_MENTORS[0],
      id: 'custom-1',
      subjects: ['Compiler Design'],
    },
  ]);
  assert.ok(allSubjects.includes('Compiler Design'));
});

test('saveMentorHubState and loadMentorHubState persist created mentor profiles and threads', () => {
  const mem = createMemoryStorage();
  const initial = getInitialMentorHubState();
  const { state: withMentor, profile } = upsertMentorProfile(initial, VALID_MENTOR_INPUT);
  const withReply = appendStudyThreadMessage(withMentor, withMentor.requests[0].id, {
    senderRole: 'mentor',
    senderName: profile.fullName,
    text: 'Happy to review your weekly C pointer drills!',
  });

  saveMentorHubState(withReply, mem);
  assert.ok(mem.getItem(MENTOR_HUB_STORAGE_KEY));

  const reloaded = loadMentorHubState(mem);
  assert.equal(reloaded.myMentorProfileId, profile.id);
  assert.equal(reloaded.mentors.length, 7);
  assert.equal(
    reloaded.requests[0].messages[reloaded.requests[0].messages.length - 1].text,
    'Happy to review your weekly C pointer drills!'
  );
});

test('computeInitials and formatMentorGreetingName handle honorific prefixes cleanly', () => {
  assert.equal(computeInitials('Prof. Siddharth Rao'), 'SR');
  assert.equal(computeInitials('Dr. Kavita Kulkarni'), 'KK');
  assert.equal(computeInitials('Prof. Arjun Menon'), 'AM');
  assert.equal(formatMentorGreetingName('Prof. Siddharth Rao'), 'Prof. Siddharth');
  assert.equal(formatMentorGreetingName('Rohan Deshmukh'), 'Rohan');
  assert.equal(formatTeachingPreferenceLabel('paid_with_demos'), 'Paid · Free Demos Available');
});

test('validateTeachingPlanInput enforces positive INR fee for paid plans and accepts free plans', () => {
  const invalidPaid = validateTeachingPlanInput({
    mode: 'paid',
    subjectCovered: 'Physics',
    feeInr: 0,
    feeUnit: 'session',
    freeDemoClasses: 2,
  });
  assert.equal(invalidPaid.valid, false);
  assert.ok(invalidPaid.errors.feeInr);

  const validPaid = validateTeachingPlanInput({
    mode: 'paid',
    subjectCovered: 'Physics',
    feeInr: 499,
    feeUnit: 'session',
    freeDemoClasses: 2,
  });
  assert.equal(validPaid.valid, true);

  const validFree = validateTeachingPlanInput({
    mode: 'free',
    subjectCovered: 'Chemistry',
    freeDemoClasses: 0,
  });
  assert.equal(validFree.valid, true);
});

test('Free vs. Paid + Free Demo Classes workflow persists teaching plan and student demo booking', () => {
  const mem = createMemoryStorage();
  const initial = getInitialMentorHubState();
  const physicsMentor = initial.mentors.find(m => m.id === 'mentor-kavita-kulkarni')!;

  const { state: afterReq, request } = createMentorshipRequest(initial, {
    mentorId: physicsMentor.id,
    studentName: 'Alex Rivera',
    studentRole: 'Engineering Student',
    courseId: 'physics-course',
    courseTitle: 'Engineering Physics & Mechanics',
    courseCategory: 'Physics',
    requestedSubject: 'Physics',
    studyGoal: 'JEE / Board & STEM Concept Mastery',
    goalMessage: 'Need guidance on rotational dynamics and electromagnetism numericals.',
  });

  assert.equal(request.requestedSubject, 'Physics');
  assert.equal(request.status, 'pending');

  const afterAccept = acceptRequestWithTeachingPlan(afterReq, request.id, {
    mode: 'paid',
    subjectCovered: 'Physics',
    feeInr: 499,
    feeUnit: 'session',
    freeDemoClasses: 2,
    firstDemoSlot: 'Tomorrow, 7:30 PM IST',
    welcomeNote: 'We will begin with free-body diagrams in Demo #1.',
  });

  const acceptedReq = afterAccept.requests.find(r => r.id === request.id)!;
  assert.equal(acceptedReq.status, 'accepted');
  assert.ok(acceptedReq.teachingPlan);
  assert.equal(
    formatTeachingPlanBadge(acceptedReq.teachingPlan),
    'Paid Mentorship · ₹499 / session (Includes 2 Free Demo Classes)'
  );
  assert.equal(acceptedReq.teachingPlan.bookedDemoCount, 0);

  const afterBookDemo = confirmOrBookDemoInThread(afterAccept, request.id, 'Alex Rivera');
  const bookedReq = afterBookDemo.requests.find(r => r.id === request.id)!;
  assert.equal(bookedReq.teachingPlan?.bookedDemoCount, 1);
  assert.ok(bookedReq.teachingPlan?.studentConfirmedAt);
  assert.ok(
    bookedReq.messages[bookedReq.messages.length - 1].text.includes('Booked Free Demo Class #1')
  );

  saveMentorHubState(afterBookDemo, mem);
  const reloaded = loadMentorHubState(mem);
  const persistedReq = reloaded.requests.find(r => r.id === request.id)!;
  assert.equal(persistedReq.teachingPlan?.bookedDemoCount, 1);
  assert.equal(persistedReq.teachingPlan?.feeInr, 499);
  assert.equal(persistedReq.teachingPlan?.freeDemoClasses, 2);

  // Also test 100% Free Mentorship confirmation flow
  const chemMentor = reloaded.mentors.find(m => m.id === 'mentor-arjun-menon')!;
  const { state: afterChemReq, request: chemReq } = createMentorshipRequest(reloaded, {
    mentorId: chemMentor.id,
    studentName: 'Alex Rivera',
    studentRole: 'Engineering Student',
    courseId: 'chem-course',
    courseTitle: 'Organic & Physical Chemistry',
    courseCategory: 'Chemistry',
    requestedSubject: 'Chemistry',
    goalMessage: 'Looking for help with chemical thermodynamics.',
  });
  const afterFreeAccept = acceptRequestWithTeachingPlan(afterChemReq, chemReq.id, {
    mode: 'free',
    subjectCovered: 'Chemistry',
    freeDemoClasses: 0,
  });
  const freeReq = afterFreeAccept.requests.find(r => r.id === chemReq.id)!;
  assert.equal(formatTeachingPlanBadge(freeReq.teachingPlan!), '100% Free Mentorship');

  const afterFreeConfirm = confirmOrBookDemoInThread(afterFreeAccept, chemReq.id, 'Alex Rivera');
  const confirmedFree = afterFreeConfirm.requests.find(r => r.id === chemReq.id)!;
  assert.ok(confirmedFree.teachingPlan?.studentConfirmedAt);
  assert.ok(
    confirmedFree.messages[confirmedFree.messages.length - 1].text.includes('Confirmed 100% Free Mentorship')
  );
});
