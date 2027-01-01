import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  MongoAccountStore,
  hashPassword,
  verifyPassword,
  normalizeEmail,
  validatePassword,
  extractBearerToken,
  sanitizeMongoPayload,
  sanitizeUserId,
  normalizeMongoUri,
  diagnoseMongoAuthUriHint,
  classifyMongoConnectionError,
  sanitizeSafeAvatarUrl,
  isEphemeralGuestSessionId,
  authorizeLegacyRegistration,
  buildValidatedOnboardingProfile,
  boundProfileFields,
  boundWorkspaceFields,
} from './mongoAccountStore';

describe('MongoAccountStore security helpers', () => {
  it('hashes passwords with versioned scrypt cost params, supports legacy hashes, and rejects invalid params', () => {
    const hashA = hashPassword('Mettleway2026!');
    const hashB = hashPassword('Mettleway2026!');
    assert.notEqual(hashA, hashB, 'Same password should produce distinct salted hashes');
    assert.ok(hashA.startsWith('scrypt$16384$8$1$'), `Expected versioned scrypt prefix, got: ${hashA}`);
    assert.equal(hashA.split('$').length, 6);
    assert.ok(!hashA.includes('Mettleway2026!'), 'Plaintext password must never appear in hash');
    assert.equal(verifyPassword('Mettleway2026!', hashA), true);
    assert.equal(verifyPassword('WrongPassword!', hashA), false);
    assert.equal(verifyPassword('Mettleway2026!', 'invalid-format'), false);

    // Legacy 3-part hash compatibility: scrypt$<salt>$<hash>
    const legacySalt = crypto.randomBytes(16).toString('hex');
    const legacyDerived = crypto.scryptSync('LegacyPass123!', legacySalt, 64).toString('hex');
    const legacyHash = `scrypt$${legacySalt}$${legacyDerived}`;
    assert.equal(verifyPassword('LegacyPass123!', legacyHash), true);
    assert.equal(verifyPassword('WrongLegacy!', legacyHash), false);

    // Reject non-power-of-two or out-of-range cost parameters
    const parts = hashA.split('$');
    assert.equal(verifyPassword('Mettleway2026!', `scrypt$999$8$1$${parts[4]}$${parts[5]}`), false);
    assert.equal(verifyPassword('Mettleway2026!', `scrypt$131072$8$1$${parts[4]}$${parts[5]}`), false);
    assert.equal(verifyPassword('Mettleway2026!', `scrypt$16384$99$1$${parts[4]}$${parts[5]}`), false);
    assert.equal(verifyPassword('Mettleway2026!', `scrypt$16384$8$9$${parts[4]}$${parts[5]}`), false);
  });

  it('rejects non-string emails and NoSQL operator objects during normalization', () => {
    assert.equal(normalizeEmail('  Priya@Example.COM  '), 'priya@example.com');
    assert.equal(normalizeEmail({ $gt: '' }), null);
    assert.equal(normalizeEmail('not-an-email'), null);
    assert.equal(validatePassword('short').valid, false);
    assert.equal(validatePassword('validPassword123').valid, true);
  });

  it('strips MongoDB operator keys ($ and .) and prototype pollution keys recursively', () => {
    const dirty = {
      title: 'Safe Course',
      $where: 'malicious()',
      'nested.dotted': 'bad',
      nested: {
        ok: 42,
        $ne: null,
        items: [{ name: 'Lesson 1', $gt: 0 }],
      },
    };
    const cleaned = sanitizeMongoPayload(dirty) as any;
    assert.equal(cleaned.title, 'Safe Course');
    assert.equal(cleaned.$where, undefined);
    assert.equal(cleaned['nested.dotted'], undefined);
    assert.equal(cleaned.nested.ok, 42);
    assert.equal(cleaned.nested.$ne, undefined);
    assert.equal(cleaned.nested.items[0].name, 'Lesson 1');
    assert.equal(cleaned.nested.items[0].$gt, undefined);

    // Objects deeper than depth 12 are dropped instead of bypassing key sanitization
    let deep: any = { $where: 'evil()' };
    for (let i = 0; i < 15; i++) {
      deep = { child: deep };
    }
    const sanitizedDeep = sanitizeMongoPayload(deep);
    let cursor: any = sanitizedDeep;
    let maxDepthReached = 0;
    while (cursor && typeof cursor === 'object' && 'child' in cursor) {
      cursor = cursor.child;
      maxDepthReached++;
    }
    assert.ok(maxDepthReached <= 12, 'Nested objects beyond depth 12 must be dropped');
    assert.equal(cursor?.$where, undefined, 'Operator key past depth 12 must never survive');
  });

  it('allows only high-entropy ephemeral guest/student IDs without Bearer auth', () => {
    assert.equal(isEphemeralGuestSessionId('default-learner'), false);
    assert.equal(isEphemeralGuestSessionId('usr_0123456789abcdef'), false);
    assert.equal(isEphemeralGuestSessionId('admin'), false);
    assert.equal(isEphemeralGuestSessionId('student_short'), false);
    assert.equal(isEphemeralGuestSessionId(''), false);
    assert.equal(isEphemeralGuestSessionId({ $ne: '' }), false);
    assert.equal(isEphemeralGuestSessionId('student_0123456789abcdef'), true);
    assert.equal(isEphemeralGuestSessionId('guest_0123456789abcdef0123456789abcdef'), true);
  });

  it('extracts valid Bearer tokens and rejects malformed Authorization headers', () => {
    const token = 'a'.repeat(64);
    assert.equal(extractBearerToken(`Bearer ${token}`), token);
    assert.equal(extractBearerToken('Basic abc123'), null);
    assert.equal(extractBearerToken('Bearer short'), null);
    assert.equal(extractBearerToken(undefined), null);
    assert.equal(sanitizeUserId('usr_valid-123'), 'usr_valid-123');
  });

  it('normalizes quoted MONGODB_URI values and classifies Atlas SSL alert 80 errors cleanly', () => {
    assert.equal(
      normalizeMongoUri('  "mongodb+srv://user:pass@cluster0.example.mongodb.net/mettleway"  '),
      'mongodb+srv://user:pass@cluster0.example.mongodb.net/mettleway'
    );
    assert.equal(
      normalizeMongoUri("'mongodb+srv://user:pass@cluster0.example.mongodb.net/'"),
      'mongodb+srv://user:pass@cluster0.example.mongodb.net/'
    );
    assert.equal(
      normalizeMongoUri('  MONGODB_URI="mongodb+srv://user:pass@cluster0.example.mongodb.net/mettleway"  '),
      'mongodb+srv://user:pass@cluster0.example.mongodb.net/mettleway'
    );
    assert.equal(normalizeMongoUri(undefined), '');

    const sslErr = classifyMongoConnectionError(
      new Error(
        'C04C78065D7F0000:error:0A000438:SSL routines:ssl3_read_bytes:tlsv1 alert internal error:../deps/openssl/openssl/ssl/record/rec_layer_s3.c:918:SSL alert number 80'
      )
    );
    assert.equal(sslErr.reason, 'atlas_ip_or_tls');
    assert.match(sslErr.message, /0\.0\.0\.0\/0/);

    const authErr = classifyMongoConnectionError(new Error('MongoServerError: bad auth : AuthenticationFailed'));
    assert.equal(authErr.reason, 'auth');
    assert.match(authErr.message, /Database Access/);

    const bracketUri = 'mongodb+srv://superUser:<Secret123>@cluster0.example.mongodb.net/mettleway';
    const bracketErr = classifyMongoConnectionError(new Error('bad auth : authentication failed'), bracketUri);
    assert.equal(bracketErr.reason, 'auth');
    assert.match(bracketErr.message, /angle brackets/i);
    assert.equal(bracketErr.message.includes('Secret123'), false, 'Diagnostic must never leak password');
    assert.equal(bracketErr.message.includes('superUser'), false, 'Diagnostic must never leak username');

    const specialCharUri = 'mongodb+srv://u:p@ss#1@cluster0.example.mongodb.net/mettleway';
    assert.match(diagnoseMongoAuthUriHint(specialCharUri) || '', /URL-encode/i);

    const missingAuthSourceUri = 'mongodb://u:pass@host1:27017/mettleway?retryWrites=true';
    assert.match(diagnoseMongoAuthUriHint(missingAuthSourceUri) || '', /authSource=admin/i);

    const validUri = 'mongodb+srv://u:p%40ss@cluster0.example.mongodb.net/mettleway?retryWrites=true&w=majority';
    assert.equal(diagnoseMongoAuthUriHint(validUri), null);

    const netErr = classifyMongoConnectionError(new Error('Server selection timed out'));
    assert.equal(netErr.reason, 'network');
  });
});

describe('MongoAccountStore cross-device auth, sync & isolation', () => {
  it('supports signup, duplicate email rejection, login, session verification, and logout revocation', async () => {
    const store = new MongoAccountStore({ mongoUri: '', fallbackFilePath: null });

    const signup = await store.signupUser({
      name: 'Priya Sharma',
      email: 'priya@mettleway.test',
      password: 'StrongPassword#2026',
      role: 'Software Engineer',
    });
    assert.equal(signup.ok, true);
    if (!signup.ok) return;

    assert.ok(signup.user.userId.startsWith('usr_'));
    assert.equal(signup.user.email, 'priya@mettleway.test');
    assert.equal('passwordHash' in signup.user, false, 'Public user must never expose passwordHash');
    assert.ok(signup.token.length >= 64);

    // Duplicate email rejected with neutral message (does not confirm account existence)
    const dup = await store.signupUser({
      name: 'Priya Copy',
      email: 'PRIYA@mettleway.test',
      password: 'AnotherPassword#2026',
    });
    assert.equal(dup.ok, false);
    if (!dup.ok) {
      assert.equal(dup.status, 409);
      assert.equal(/already exists/i.test(dup.error), false);
    }

    // Wrong password and non-existent email both return identical 401 message
    const badLogin = await store.loginUser({
      email: 'priya@mettleway.test',
      password: 'WrongPassword#999',
    });
    assert.equal(badLogin.ok, false);
    if (!badLogin.ok) {
      assert.equal(badLogin.status, 401);
      assert.equal(badLogin.error, 'Invalid email or password.');
    }

    // Verify dummy scryptSync runs for non-existent users to equalize timing
    const unknownStart = process.hrtime.bigint();
    const unknownLogin = await store.loginUser({
      email: 'nonexistent@mettleway.test',
      password: 'WrongPassword#999',
    });
    const unknownElapsedMs = Number(process.hrtime.bigint() - unknownStart) / 1e6;
    assert.equal(unknownLogin.ok, false);
    if (!unknownLogin.ok) {
      assert.equal(unknownLogin.status, 401);
      assert.equal(unknownLogin.error, 'Invalid email or password.');
    }
    assert.ok(unknownElapsedMs >= 5, `Expected scrypt timing work for unknown user, got ${unknownElapsedMs.toFixed(2)}ms`);

    // Valid login issues new session token for the exact same userId
    const phoneLogin = await store.loginUser({
      email: 'priya@mettleway.test',
      password: 'StrongPassword#2026',
      deviceLabel: 'iPhone Safari',
    });
    assert.equal(phoneLogin.ok, true);
    if (!phoneLogin.ok) return;
    assert.equal(phoneLogin.user.userId, signup.user.userId);

    const verified = await store.verifySessionToken(phoneLogin.token);
    assert.equal(verified?.userId, signup.user.userId);
    assert.equal(await store.isRegisteredUserId(signup.user.userId), true);

    // Revoking phone session invalidates phone token without revoking laptop token
    await store.revokeSessionToken(phoneLogin.token);
    assert.equal(await store.verifySessionToken(phoneLogin.token), null);
    assert.equal((await store.verifySessionToken(signup.token))?.userId, signup.user.userId);
  });

  it('syncs saved courses, active course, lesson progress, tasks, notes & study stats across server reloads', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mettleway-store-test-'));
    const storeFile = path.join(tmpDir, 'store.json');

    try {
      // Device 1: Sign up and save full workspace
      const storeDevice1 = new MongoAccountStore({ mongoUri: '', fallbackFilePath: storeFile });
      const signup = await storeDevice1.signupUser({
        name: 'Arjun Patel',
        email: 'arjun@mettleway.test',
        password: 'CourseSyncPassword!1',
        role: 'University Student',
      });
      assert.equal(signup.ok, true);
      if (!signup.ok) return;

      await storeDevice1.saveWorkspace(signup.user.userId, {
        trackers: [
          {
            id: 'course-python-pro',
            title: 'Python Full Course 2026',
            category: 'Programming',
            modules: [
              {
                id: 'mod-1',
                title: 'Fundamentals',
                lessons: [{ id: 'les-1', title: 'Intro to Python', completed: true }],
              },
            ],
          },
        ],
        activeTrackerId: 'course-python-pro',
        streakDays: 9,
        dailyLogs: [{ date: '2026-12-06', minutesStudied: 65, lessonsCompletedCount: 2 }],
        customTasksByTracker: {
          'course-python-pro': [
            {
              id: 'task-1',
              title: 'Build CLI parser in Python',
              category: 'practice',
              estimatedMinutes: 30,
              completed: true,
            },
          ],
        },
        builtInChecksByTracker: {
          'course-python-pro': { 'practice-les-1': true },
        },
        mettlewaySchedule: { scheduledTime24: '19:30', durationMinutes: 60 },
        learnerProfile: { name: 'Arjun Patel', role: 'University Student' },
      });

      const noteRes = await storeDevice1.upsertNote(signup.user.userId, {
        id: 'note-py-1',
        courseId: 'course-python-pro',
        lessonId: 'les-1',
        heading: 'List Comprehensions',
        content: 'Use [x*x for x in range(10)] for clean mapping.',
        timestampSeconds: 125,
        formattedTimestamp: '02:05',
      });
      assert.equal(noteRes.status, 'ok');

      // Device 2: Simulate fresh server instance reading persisted store + login on another device
      const storeDevice2 = new MongoAccountStore({ mongoUri: '', fallbackFilePath: storeFile });
      const login = await storeDevice2.loginUser({
        email: 'arjun@mettleway.test',
        password: 'CourseSyncPassword!1',
      });
      assert.equal(login.ok, true);
      if (!login.ok) return;

      const syncedWorkspace = await storeDevice2.getWorkspace(login.user.userId);
      assert.ok(syncedWorkspace, 'Synced workspace should load on Device 2');
      assert.equal(syncedWorkspace.trackers.length, 1);
      assert.equal(syncedWorkspace.trackers[0].title, 'Python Full Course 2026');
      assert.equal(syncedWorkspace.activeTrackerId, 'course-python-pro');
      assert.equal(syncedWorkspace.streakDays, 9);
      assert.equal(
        syncedWorkspace.customTasksByTracker?.['course-python-pro']?.[0]?.title,
        'Build CLI parser in Python'
      );
      assert.equal(
        syncedWorkspace.builtInChecksByTracker?.['course-python-pro']?.['practice-les-1'],
        true
      );

      const syncedNotes = await storeDevice2.listNotes(login.user.userId);
      assert.equal(syncedNotes.length, 1);
      assert.equal(syncedNotes[0].heading, 'List Comprehensions');

      // User B cannot overwrite or delete User A's note (RLS isolation)
      const userB = await storeDevice2.signupUser({
        name: 'Other User',
        email: 'other@mettleway.test',
        password: 'OtherUserPassword!1',
      });
      assert.equal(userB.ok, true);
      if (!userB.ok) return;

      // User B using the exact same noteId gets their OWN isolated note without affecting User A
      const userBNote = await storeDevice2.upsertNote(userB.user.userId, {
        id: 'note-py-1',
        courseId: 'course-python-pro',
        lessonId: 'les-1',
        content: 'User B independent note',
      });
      assert.equal(userBNote.status, 'ok');

      const userANotesAfter = await storeDevice2.listNotes(login.user.userId);
      assert.equal(userANotesAfter.length, 1);
      assert.equal(userANotesAfter[0].content, 'Use [x*x for x in range(10)] for clean mapping.');

      // Deleting a noteId owned only by User A returns consistent not_found to User B and never deletes User A's note
      const missingDelete = await storeDevice2.deleteNote(userB.user.userId, 'nonexistent-note-xyz');
      assert.equal(missingDelete.status, 'not_found');

      const userC = await storeDevice2.signupUser({
        name: 'Third User',
        email: 'third@mettleway.test',
        password: 'ThirdUserPassword!1',
      });
      assert.equal(userC.ok, true);
      if (!userC.ok) return;

      const crossDelete = await storeDevice2.deleteNote(userC.user.userId, 'note-py-1');
      assert.equal(crossDelete.status, 'not_found');
      assert.equal(crossDelete.deleted, false);

      const userANotesStillIntact = await storeDevice2.listNotes(login.user.userId);
      assert.equal(userANotesStillIntact.length, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('POST /api/auth/register security hardening', () => {
  it('blocks unauthenticated userId overwrites, invalid tokens, and pins authenticated updates to session userId', async () => {
    const store = new MongoAccountStore({ mongoUri: '', fallbackFilePath: null });
    const victim = await store.signupUser({
      name: 'Victim User',
      email: 'victim@mettleway.test',
      password: 'VictimPassword!2026',
      role: 'Software Engineer',
    });
    assert.equal(victim.ok, true);
    if (!victim.ok) return;

    await store.saveProfile(victim.user.userId, {
      userId: victim.user.userId,
      name: 'Victim User',
      email: 'victim@mettleway.test',
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    const other = await store.signupUser({
      name: 'Other User',
      email: 'other2@mettleway.test',
      password: 'OtherPassword!2026',
    });
    assert.equal(other.ok, true);
    if (!other.ok) return;

    // 1. Unauthenticated caller supplying victim's userId -> 401
    const unauthOverwrite = await authorizeLegacyRegistration({
      authorizationHeader: undefined,
      requestedUserId: victim.user.userId,
      verifySessionToken: t => store.verifySessionToken(t),
      getExistingProfile: uid => store.getProfile(uid),
    });
    assert.equal(unauthOverwrite.ok, false);
    if (!unauthOverwrite.ok) assert.equal(unauthOverwrite.status, 401);

    // 2. Unauthenticated caller supplying default-learner or operator object -> 401
    const unauthDefault = await authorizeLegacyRegistration({
      authorizationHeader: undefined,
      requestedUserId: 'default-learner',
      verifySessionToken: t => store.verifySessionToken(t),
    });
    assert.equal(unauthDefault.ok, false);
    if (!unauthDefault.ok) assert.equal(unauthDefault.status, 401);

    const unauthObj = await authorizeLegacyRegistration({
      authorizationHeader: undefined,
      requestedUserId: { $ne: '' },
      verifySessionToken: t => store.verifySessionToken(t),
    });
    assert.equal(unauthObj.ok, false);
    if (!unauthObj.ok) assert.equal(unauthObj.status, 401);

    // 3. Invalid / malformed Authorization header -> 401 (never falls back to anonymous)
    const badHeader = await authorizeLegacyRegistration({
      authorizationHeader: 'Basic dXNlcjpwYXNz',
      requestedUserId: undefined,
      verifySessionToken: t => store.verifySessionToken(t),
    });
    assert.equal(badHeader.ok, false);
    if (!badHeader.ok) assert.equal(badHeader.status, 401);

    const invalidToken = await authorizeLegacyRegistration({
      authorizationHeader: `Bearer ${'f'.repeat(64)}`,
      requestedUserId: victim.user.userId,
      verifySessionToken: t => store.verifySessionToken(t),
    });
    assert.equal(invalidToken.ok, false);
    if (!invalidToken.ok) assert.equal(invalidToken.status, 401);

    // 4. Authenticated user trying to pass victim's userId -> pinned to own session userId
    const crossAccountAttempt = await authorizeLegacyRegistration({
      authorizationHeader: `Bearer ${other.token}`,
      requestedUserId: victim.user.userId,
      verifySessionToken: t => store.verifySessionToken(t),
      getExistingProfile: uid => store.getProfile(uid),
    });
    assert.equal(crossAccountAttempt.ok, true);
    if (crossAccountAttempt.ok) {
      assert.equal(crossAccountAttempt.userId, other.user.userId);
      assert.notEqual(crossAccountAttempt.userId, victim.user.userId);
      assert.equal(crossAccountAttempt.isAuthenticated, true);
    }

    // 5. Authenticated victim preserves original createdAt
    const victimUpdate = await authorizeLegacyRegistration({
      authorizationHeader: `Bearer ${victim.token}`,
      requestedUserId: undefined,
      verifySessionToken: t => store.verifySessionToken(t),
      getExistingProfile: uid => store.getProfile(uid),
    });
    assert.equal(victimUpdate.ok, true);
    if (victimUpdate.ok) {
      assert.equal(victimUpdate.userId, victim.user.userId);
      assert.equal(victimUpdate.existingCreatedAt, '2026-01-01T00:00:00.000Z');
    }

    // 6. Genuine anonymous onboarding (no userId) receives fresh random server-generated student_ ID
    const anonA = await authorizeLegacyRegistration({
      authorizationHeader: undefined,
      requestedUserId: undefined,
      verifySessionToken: t => store.verifySessionToken(t),
    });
    const anonB = await authorizeLegacyRegistration({
      authorizationHeader: undefined,
      requestedUserId: '',
      verifySessionToken: t => store.verifySessionToken(t),
    });
    assert.equal(anonA.ok, true);
    assert.equal(anonB.ok, true);
    if (anonA.ok && anonB.ok) {
      assert.match(anonA.userId, /^student_[a-f0-9]{16}$/);
      assert.match(anonB.userId, /^student_[a-f0-9]{16}$/);
      assert.notEqual(anonA.userId, anonB.userId);
    }
  });

  it('validates onboarding profile fields and sanitizes unsafe avatar URL schemes', () => {
    assert.equal(sanitizeSafeAvatarUrl('javascript:alert(1)'), '/src/assets/images/avatar_student_alex_1793187697984.jpg');
    assert.equal(sanitizeSafeAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), '/src/assets/images/avatar_student_alex_1793187697984.jpg');
    assert.equal(sanitizeSafeAvatarUrl('//evil.example/a.png'), '/src/assets/images/avatar_student_alex_1793187697984.jpg');
    assert.equal(sanitizeSafeAvatarUrl('http://insecure.example/a.png'), '/src/assets/images/avatar_student_alex_1793187697984.jpg');
    assert.equal(sanitizeSafeAvatarUrl('https://cdn.example.com/avatar.png'), 'https://cdn.example.com/avatar.png');
    assert.equal(sanitizeSafeAvatarUrl('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
    assert.equal(sanitizeSafeAvatarUrl('/assets/pic.png'), '/assets/pic.png');

    const badEmail = buildValidatedOnboardingProfile({
      userId: 'student_abc',
      body: { name: 'Valid Name', email: { $gt: '' } },
    });
    assert.equal(badEmail.ok, false);
    if (!badEmail.ok) assert.equal(badEmail.status, 400);

    const validated = buildValidatedOnboardingProfile({
      userId: 'student_abc',
      existingCreatedAt: '2026-01-01T00:00:00.000Z',
      body: {
        name: 'Asha Verma',
        email: '  ASHA@Example.COM ',
        avatarUrl: 'javascript:alert(1)',
        dailyMinutesTarget: 9999,
        weeklyHoursGoal: -5,
        preferredTime: '99:99',
        studyDays: [1, 3, 9, -1, 3],
        pacingMode: 'invalid-mode',
      },
    });
    assert.equal(validated.ok, true);
    if (validated.ok) {
      assert.equal(validated.profile.email, 'asha@example.com');
      assert.equal(validated.profile.avatarUrl, '/src/assets/images/avatar_student_alex_1793187697984.jpg');
      assert.equal(validated.profile.dailyMinutesTarget, 480);
      assert.equal(validated.profile.weeklyHoursGoal, 1);
      assert.equal(validated.profile.preferredTime, '20:00');
      assert.deepEqual(validated.profile.studyDays, [1, 3]);
      assert.equal(validated.profile.pacingMode, 'steady-daily');
      assert.equal(validated.profile.createdAt, '2026-01-01T00:00:00.000Z');
    }
  });

  it('bounds workspace and profile fields to prevent oversized payload DoS', () => {
    const oversizedProfile = boundProfileFields({
      name: 'A'.repeat(2000),
      avatarUrl: 'data:image/svg+xml;utf8,<svg onload=alert(1)/>',
      dailyMinutesTarget: 99999,
      weeklyHoursGoal: 0,
      learningInterests: Array.from({ length: 120 }, (_, i) => `skill-${i}-${'x'.repeat(300)}`),
      studyDays: [0, 1, 2, 99, -2, 1],
    });
    assert.equal(oversizedProfile.name.length, 500);
    assert.equal(oversizedProfile.avatarUrl, '/src/assets/images/avatar_student_alex_1793187697984.jpg');
    assert.equal(oversizedProfile.dailyMinutesTarget, 480);
    assert.equal(oversizedProfile.weeklyHoursGoal, 1);
    assert.equal(oversizedProfile.learningInterests.length, 50);
    assert.equal(oversizedProfile.learningInterests[0].length, 200);
    assert.deepEqual(oversizedProfile.studyDays, [0, 1, 2]);

    const hugeTasks: any = {};
    for (let i = 0; i < 120; i++) {
      hugeTasks[`t-${i}`] = Array.from({ length: 250 }, (_, j) => ({ title: `task-${j}-${'z'.repeat(800)}` }));
    }
    const hugeChecks: any = {};
    for (let i = 0; i < 120; i++) {
      const m: Record<string, boolean> = {};
      for (let j = 0; j < 600; j++) m[`c-${j}`] = true;
      hugeChecks[`t-${i}`] = m;
    }

    const boundedWs = boundWorkspaceFields('usr_123', {
      trackers: Array.from({ length: 140 }, (_, i) => ({
        id: `tr-${i}`,
        title: 'T'.repeat(500),
        modules: [],
      })),
      activeTrackerId: 'x'.repeat(500),
      streakDays: 999999,
      dailyLogs: Array.from({ length: 1500 }, (_, i) => ({ date: `2026-01-${i}` })),
      customTasksByTracker: hugeTasks,
      builtInChecksByTracker: hugeChecks,
      learnerProfile: { avatarUrl: 'http://insecure.example.com/a.png', name: 'N'.repeat(900) },
    });

    assert.equal(boundedWs.trackers.length, 100);
    assert.equal(boundedWs.trackers[0].title.length, 240);
    assert.equal(boundedWs.activeTrackerId.length, 128);
    assert.equal(boundedWs.streakDays, 36500);
    assert.equal(boundedWs.dailyLogs.length, 1000);
    assert.equal(Object.keys(boundedWs.customTasksByTracker || {}).length, 100);
    assert.equal((boundedWs.customTasksByTracker?.['t-0'] || []).length, 200);
    assert.equal(boundedWs.customTasksByTracker?.['t-0'][0].title.length, 500);
    assert.equal(Object.keys(boundedWs.builtInChecksByTracker || {}).length, 100);
    assert.equal(Object.keys(boundedWs.builtInChecksByTracker?.['t-0'] || {}).length, 500);
    assert.equal(boundedWs.learnerProfile?.name.length, 500);
    assert.equal(boundedWs.learnerProfile?.avatarUrl, '/src/assets/images/avatar_student_alex_1793187697984.jpg');
  });

  it('writes local fallback store with mode 0o600 and leaves no temp files behind', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mettleway-perm-test-'));
    const storeFile = path.join(tmpDir, 'mettleway-store.json');
    try {
      const store = new MongoAccountStore({ mongoUri: '', fallbackFilePath: storeFile });
      await store.saveProfile('student_permcheck123', { name: 'Perm Test' });
      const stat = fs.statSync(storeFile);
      if (process.platform !== 'win32') {
        assert.equal(stat.mode & 0o777, 0o600);
      }
      const leftoverTmp = fs.readdirSync(tmpDir).filter(f => f.endsWith('.tmp'));
      assert.deepEqual(leftoverTmp, []);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('revokes all active sessions when deleteAccountData is called', async () => {
    const store = new MongoAccountStore({ mongoUri: '', fallbackFilePath: null });
    const signup = await store.signupUser({
      name: 'Delete Me',
      email: 'deleteme@mettleway.test',
      password: 'StrongPassword#2026',
    });
    assert.equal(signup.ok, true);
    if (!signup.ok) return;

    const secondLogin = await store.loginUser({
      email: 'deleteme@mettleway.test',
      password: 'StrongPassword#2026',
    });
    assert.equal(secondLogin.ok, true);
    if (!secondLogin.ok) return;

    assert.equal((await store.verifySessionToken(signup.token))?.userId, signup.user.userId);
    assert.equal((await store.verifySessionToken(secondLogin.token))?.userId, signup.user.userId);

    await store.deleteAccountData(signup.user.userId);
    assert.equal(await store.verifySessionToken(signup.token), null);
    assert.equal(await store.verifySessionToken(secondLogin.token), null);
  });
});
