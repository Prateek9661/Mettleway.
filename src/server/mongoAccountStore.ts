import crypto from 'crypto';
import dns from 'dns';
import fs from 'fs';
import path from 'path';
import { MongoClient, ServerApiVersion } from 'mongodb';
import type { Db, Collection } from 'mongodb';

try {
  dns.setDefaultResultOrder?.('ipv4first');
} catch {
  // Ignore on runtimes that do not support setDefaultResultOrder
}

export interface StoredUserAccount {
  userId: string;
  email: string;
  name: string;
  passwordHash: string;
  role: string;
  avatarUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUserAccount {
  userId: string;
  email: string;
  name: string;
  role: string;
  avatarUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSession {
  tokenHash: string;
  userId: string;
  email: string;
  deviceLabel: string;
  createdAt: string;
  expiresAt: string;
}

export interface UserWorkspaceSnapshot {
  userId: string;
  trackers: any[];
  activeTrackerId: string;
  streakDays: number;
  dailyLogs: any[];
  customTasksByTracker?: Record<string, any[]>;
  builtInChecksByTracker?: Record<string, Record<string, boolean>>;
  mettlewaySchedule?: any;
  learnerProfile?: any;
  updatedAt: string;
}

export interface StoredPersonalNote {
  id: string;
  userId: string;
  courseId: string;
  trackerId: string;
  lessonId: string;
  heading?: string;
  content: string;
  codeSnippet?: string;
  codeLanguage?: string;
  timestampSeconds: number;
  formattedTimestamp: string;
  tags: string[];
  conceptTag?: string;
  isBookmarked: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StorageEngineType = 'mongodb' | 'local_server_fallback';

const DEFAULT_AVATAR_URL = '/src/assets/images/avatar_student_alex_1793187697984.jpg';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const NEUTRAL_SIGNUP_CONFLICT_MESSAGE =
  'Unable to create an account with the provided details. Please try signing in or use a different email.';
export const GENERIC_LOGIN_ERROR_MESSAGE = 'Invalid email or password.';
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const DUMMY_PASSWORD_SALT = crypto.randomBytes(16).toString('hex');
const DUMMY_PASSWORD_HASH = `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${DUMMY_PASSWORD_SALT}$${crypto
  .scryptSync('mettleway-dummy-timing-equalizer', DUMMY_PASSWORD_SALT, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  })
  .toString('hex')}`;

export function sanitizeUserId(raw: unknown): string {
  if (typeof raw !== 'string') return 'default-learner';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_@.-]/g, '_').slice(0, 80);
  return cleaned || 'default-learner';
}

export function sanitizeSafeAvatarUrl(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_AVATAR_URL;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_AVATAR_URL;

  // Allow relative app asset paths (reject protocol-relative '//...')
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && trimmed.length <= 500) {
    return trimmed;
  }

  // Allow safe raster base64 data URIs only (explicitly disallow SVG)
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 200_000 ? trimmed : DEFAULT_AVATAR_URL;
  }

  // Allow https:// URLs only
  if (trimmed.length <= 500) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      return DEFAULT_AVATAR_URL;
    }
  }

  return DEFAULT_AVATAR_URL;
}

export function generateGuestStudentId(): string {
  return `student_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

/**
 * Allows unauthenticated preview persistence ONLY for high-entropy random ephemeral
 * client-generated session IDs (never 'default-learner', 'usr_*', or arbitrary strings).
 */
export function isEphemeralGuestSessionId(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  return /^(?:guest|student)_[a-f0-9]{16,64}$/.test(raw.trim());
}

export type LegacyRegistrationAuthResult =
  | { ok: true; userId: string; isAuthenticated: boolean; existingCreatedAt?: string }
  | { ok: false; status: number; error: string };

/**
 * Strictly authorizes POST /api/auth/register requests:
 * - If Authorization header is present, it MUST carry a valid Bearer session token;
 *   invalid/expired tokens are rejected with 401 and caller-supplied body.userId is ignored.
 * - If unauthenticated, caller-supplied body.userId is strictly forbidden (401) to prevent
 *   overwriting existing accounts/profiles or probing IDs; a fresh server UUID is issued instead.
 */
export async function authorizeLegacyRegistration(params: {
  authorizationHeader: unknown;
  requestedUserId: unknown;
  verifySessionToken: (token: string) => Promise<PublicUserAccount | null>;
  getExistingProfile?: (userId: string) => Promise<any | null>;
}): Promise<LegacyRegistrationAuthResult> {
  const { authorizationHeader, requestedUserId, verifySessionToken, getExistingProfile } = params;

  if (typeof authorizationHeader === 'string' && authorizationHeader.trim()) {
    const token = extractBearerToken(authorizationHeader);
    if (!token) {
      return { ok: false, status: 401, error: 'Invalid authorization header format.' };
    }
    const verifiedUser = await verifySessionToken(token);
    if (!verifiedUser) {
      return {
        ok: false,
        status: 401,
        error: 'Your session has expired or is invalid. Please log in again.',
      };
    }
    const existing = getExistingProfile ? await getExistingProfile(verifiedUser.userId) : null;
    return {
      ok: true,
      userId: verifiedUser.userId,
      isAuthenticated: true,
      existingCreatedAt: typeof existing?.createdAt === 'string' ? existing.createdAt : undefined,
    };
  }

  // Unauthenticated callers may NEVER supply or target an existing userId.
  if (requestedUserId !== undefined && requestedUserId !== null) {
    const hasValue =
      typeof requestedUserId !== 'string' || requestedUserId.trim().length > 0;
    if (hasValue) {
      return {
        ok: false,
        status: 401,
        error: 'Authentication required to update an existing account profile.',
      };
    }
  }

  return {
    ok: true,
    userId: generateGuestStudentId(),
    isAuthenticated: false,
  };
}

function clampString(raw: unknown, maxLen: number, fallback: string = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.trim().slice(0, maxLen);
}

function sanitizeStringArray(raw: unknown, maxItems: number, maxLen: number, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return fallback;
  return Array.from(
    new Set(
      raw
        .filter((item): item is string => typeof item === 'string')
        .map(item => item.trim().slice(0, maxLen))
        .filter(Boolean)
    )
  ).slice(0, maxItems);
}

export function buildValidatedOnboardingProfile(params: {
  userId: string;
  body: Record<string, any>;
  existingCreatedAt?: string;
}): { ok: true; profile: Record<string, any> } | { ok: false; status: number; error: string } {
  const { userId, body, existingCreatedAt } = params;
  const safeBody = sanitizeMongoPayload(body && typeof body === 'object' ? body : {});

  const name = clampString(safeBody.name, 80);
  if (name.length < 2) {
    return { ok: false, status: 400, error: 'Full name must be at least 2 characters.' };
  }

  const email = normalizeEmail(safeBody.email);
  if (!email) {
    return { ok: false, status: 400, error: 'A valid email address is required.' };
  }

  const rawDaily = Number(safeBody.dailyMinutesTarget);
  const dailyMinutesTarget = Number.isFinite(rawDaily)
    ? Math.min(480, Math.max(15, Math.round(rawDaily)))
    : 60;

  const rawWeekly = Number(safeBody.weeklyHoursGoal);
  const weeklyHoursGoal = Number.isFinite(rawWeekly)
    ? Math.min(100, Math.max(1, Math.round(rawWeekly)))
    : 6;

  const rawDays = Array.isArray(safeBody.studyDays) ? safeBody.studyDays : [1, 2, 3, 4, 5, 6];
  const studyDays = Array.from(
    new Set(
      rawDays
        .map((d: unknown) => Number(d))
        .filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6)
    )
  );

  const allowedPacing = new Set([
    'steady-daily',
    'weekend-sprint',
    'balanced',
    'intensive',
    'relaxed',
    'flexible-weekly',
  ]);
  const pacingMode =
    typeof safeBody.pacingMode === 'string' && allowedPacing.has(safeBody.pacingMode)
      ? safeBody.pacingMode
      : 'steady-daily';

  const preferredTimeRaw = clampString(safeBody.preferredTime, 5, '20:00');
  const preferredTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(preferredTimeRaw)
    ? preferredTimeRaw
    : '20:00';

  const cleanSkillLevels: Record<string, string> = {};
  if (safeBody.skillLevels && typeof safeBody.skillLevels === 'object' && !Array.isArray(safeBody.skillLevels)) {
    for (const [key, val] of Object.entries(safeBody.skillLevels).slice(0, 25)) {
      if (typeof val === 'string') {
        cleanSkillLevels[key.slice(0, 60)] = val.trim().slice(0, 40);
      }
    }
  }

  return {
    ok: true,
    profile: {
      userId,
      email,
      name,
      avatarUrl: sanitizeSafeAvatarUrl(safeBody.avatarUrl),
      role: clampString(safeBody.role, 60, 'University Student') || 'University Student',
      country: clampString(safeBody.country, 60),
      preferredLanguage: clampString(safeBody.preferredLanguage, 40, 'English') || 'English',
      educationLevel: clampString(safeBody.educationLevel, 80),
      currentDegree: clampString(safeBody.currentDegree, 100),
      collegeOrUniversity: clampString(safeBody.collegeOrUniversity, 120),
      academicYearOrSemester: clampString(safeBody.academicYearOrSemester, 60),
      careerAspiration: clampString(safeBody.careerAspiration, 120),
      careerObjective: clampString(safeBody.careerObjective, 300),
      learningInterests: sanitizeStringArray(safeBody.learningInterests, 20, 60, []),
      skillLevels: cleanSkillLevels,
      preferredLearningFormats: sanitizeStringArray(
        safeBody.preferredLearningFormats,
        10,
        60,
        ['Video Lectures', 'Timestamped Notes']
      ),
      personalLearningGoals: sanitizeStringArray(safeBody.personalLearningGoals, 15, 160, []),
      pacingMode,
      dailyMinutesTarget,
      preferredTime,
      studyDays: studyDays.length > 0 ? studyDays : [1, 2, 3, 4, 5, 6],
      weeklyHoursGoal,
      onboardingCompleted: Boolean(safeBody.onboardingCompleted),
      createdAt: existingCreatedAt || new Date().toISOString(),
    },
  };
}

export function normalizeMongoUri(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (/^MONGODB_URI\s*=/i.test(trimmed)) {
    trimmed = trimmed.replace(/^MONGODB_URI\s*=/i, '').trim();
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Inspects a MongoDB connection URI for common structural causes of auth errors
 * WITHOUT ever returning or logging the URI, username, password, or host.
 */
export function diagnoseMongoAuthUriHint(uri: string): string | null {
  if (!uri) return null;

  const afterScheme = uri.replace(/^mongodb(?:\+srv)?:\/\//i, '');
  if (afterScheme === uri) {
    return 'MONGODB_URI should start with mongodb+srv:// or mongodb://.';
  }

  const slashIdx = afterScheme.indexOf('/');
  const qIdx = afterScheme.indexOf('?');
  let authorityEnd = afterScheme.length;
  if (slashIdx >= 0) authorityEnd = Math.min(authorityEnd, slashIdx);
  if (qIdx >= 0) authorityEnd = Math.min(authorityEnd, qIdx);

  if (afterScheme.slice(authorityEnd).includes('@')) {
    return 'URL-encode special characters in the password (for example, @ as %40, / as %2F, ? as %3F, # as %23).';
  }

  const authority = afterScheme.slice(0, authorityEnd);
  const atIdx = authority.lastIndexOf('@');
  if (atIdx < 0) {
    return 'MONGODB_URI is missing database credentials (username:password@).';
  }

  const userInfo = authority.slice(0, atIdx);
  const colonIdx = userInfo.indexOf(':');
  if (colonIdx < 0) {
    return 'MONGODB_URI is missing a password after the username.';
  }

  const password = userInfo.slice(colonIdx + 1);
  if (/^<.*>$/.test(password) || /<[^>]+>/.test(password)) {
    return 'Remove the angle brackets (< >) around the password in MONGODB_URI.';
  }

  if (/[@:/?#[\]!$&'()*+,;=\s]/.test(password)) {
    return 'URL-encode special characters in the password (for example, @ as %40, : as %3A, # as %23).';
  }

  if (/^mongodb:\/\//i.test(uri) && slashIdx >= 0) {
    const queryStr = qIdx >= 0 ? afterScheme.slice(qIdx + 1) : '';
    const pathSegment = afterScheme.slice(slashIdx + 1, qIdx >= 0 ? qIdx : afterScheme.length);
    if (pathSegment && !/(?:^|&)authSource=/i.test(queryStr)) {
      return 'Try appending ?authSource=admin (or &authSource=admin) for Atlas/root database users.';
    }
  }

  return null;
}

export function classifyMongoConnectionError(
  err: unknown,
  mongoUri?: string
): {
  reason: 'atlas_ip_or_tls' | 'auth' | 'network';
  message: string;
} {
  const rawMsg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : String(err || '');

  if (/SSL alert number 80|tlsv1 alert internal error|ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR/i.test(rawMsg)) {
    return {
      reason: 'atlas_ip_or_tls',
      message:
        'MongoDB Atlas rejected the TLS handshake (SSL alert 80). Verify that 0.0.0.0/0 is allowed in MongoDB Atlas Network Access for cloud hosting.',
    };
  }
  if (/auth failed|bad auth|AuthenticationFailed|codeName.*AuthenticationFailed/i.test(rawMsg)) {
    const hint = mongoUri ? diagnoseMongoAuthUriHint(mongoUri) : null;
    const baseMsg =
      'MongoDB authentication failed. Verify your Atlas Database Access username and password in MONGODB_URI (not your Atlas account login).';
    return {
      reason: 'auth',
      message: hint ? `${baseMsg} ${hint}` : baseMsg,
    };
  }
  return {
    reason: 'network',
    message: 'MongoDB cluster is currently unreachable.',
  };
}

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 160 || !EMAIL_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function validatePassword(raw: unknown): { valid: boolean; error?: string } {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Password is required.' };
  }
  if (raw.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (raw.length > 128) {
    return { valid: false, error: 'Password must be 128 characters or fewer.' };
  }
  return { valid: true };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto
    .scryptSync(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P })
    .toString('hex');
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derivedKey}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts[0] !== 'scrypt') return false;

  let n = SCRYPT_N;
  let r = SCRYPT_R;
  let p = SCRYPT_P;
  let salt = '';
  let expectedHex = '';

  if (parts.length === 6) {
    // Versioned format: scrypt$<N>$<r>$<p>$<salt>$<hash>
    const parsedN = Number(parts[1]);
    const parsedR = Number(parts[2]);
    const parsedP = Number(parts[3]);
    const isPowerOfTwo = (val: number) => val > 0 && (val & (val - 1)) === 0;
    if (
      !Number.isInteger(parsedN) ||
      !isPowerOfTwo(parsedN) ||
      parsedN < 1024 ||
      parsedN > 65536 ||
      !Number.isInteger(parsedR) ||
      parsedR < 1 ||
      parsedR > 16 ||
      !Number.isInteger(parsedP) ||
      parsedP < 1 ||
      parsedP > 4
    ) {
      return false;
    }
    n = parsedN;
    r = parsedR;
    p = parsedP;
    salt = parts[4];
    expectedHex = parts[5];
  } else if (parts.length === 3) {
    // Backward-compatible legacy format: scrypt$<salt>$<hash>
    salt = parts[1];
    expectedHex = parts[2];
  } else {
    return false;
  }

  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, { N: n, r, p });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateSessionToken(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  return { token, tokenHash };
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

export function extractBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.trim().match(/^Bearer\s+([A-Za-z0-9._-]{20,256})$/i);
  return match ? match[1] : null;
}

/**
 * Recursively strips MongoDB operator keys (keys starting with '$' or containing '.')
 * to prevent NoSQL operator injection in nested payloads.
 * Objects/arrays deeper than maxDepth (12) are dropped instead of returned unsanitized.
 */
export function sanitizeMongoPayload<T>(value: T, depth: number = 0): T {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (depth > 12) {
    return (Array.isArray(value) ? [] : {}) as unknown as T;
  }
  if (Array.isArray(value)) {
    const cleanArr: any[] = [];
    for (const item of value) {
      if (item !== null && typeof item === 'object' && depth + 1 > 12) continue;
      cleanArr.push(sanitizeMongoPayload(item, depth + 1));
    }
    return cleanArr as unknown as T;
  }
  const cleanObj: Record<string, any> = {};
  for (const [key, val] of Object.entries(value as Record<string, any>)) {
    if (key.startsWith('$') || key.includes('.')) continue;
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (val !== null && typeof val === 'object' && depth + 1 > 12) continue;
    cleanObj[key] = sanitizeMongoPayload(val, depth + 1);
  }
  return cleanObj as T;
}

const WORKSPACE_MAX_TRACKERS = 100;
const WORKSPACE_MAX_MODULES_PER_TRACKER = 50;
const WORKSPACE_MAX_LESSONS_PER_MODULE = 250;
const WORKSPACE_MAX_NOTES_PER_LESSON = 100;
const WORKSPACE_MAX_DAILY_LOGS = 1000;
const WORKSPACE_MAX_TASK_TRACKER_KEYS = 100;
const WORKSPACE_MAX_TASKS_PER_TRACKER = 200;
const WORKSPACE_MAX_CHECK_KEYS_PER_TRACKER = 500;
const PROFILE_MAX_KEYS = 40;
const PROFILE_MAX_ARRAY_ITEMS = 50;
const PROFILE_MAX_STRING_LENGTH = 500;

function boundValueStrings(value: unknown, maxStrLen: number, maxArrItems: number, depth: number = 0): any {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.slice(0, maxStrLen);
  if (typeof value !== 'object') return value;
  if (depth > 8) return Array.isArray(value) ? [] : {};
  if (Array.isArray(value)) {
    return value.slice(0, maxArrItems).map(item => boundValueStrings(item, maxStrLen, maxArrItems, depth + 1));
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value as Record<string, any>).slice(0, 60)) {
    out[k.slice(0, 80)] = boundValueStrings(v, maxStrLen, maxArrItems, depth + 1);
  }
  return out;
}

export function boundProfileFields(raw: any): Record<string, any> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const sanitized = sanitizeMongoPayload(raw) as Record<string, any>;
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(sanitized).slice(0, PROFILE_MAX_KEYS)) {
    if (key === 'avatarUrl') {
      out[key] = sanitizeSafeAvatarUrl(val);
    } else if (key === 'dailyMinutesTarget') {
      const n = Number(val);
      out[key] = Number.isFinite(n) ? Math.min(480, Math.max(15, Math.round(n))) : 60;
    } else if (key === 'weeklyHoursGoal') {
      const n = Number(val);
      out[key] = Number.isFinite(n) ? Math.min(100, Math.max(1, Math.round(n))) : 6;
    } else if (key === 'studyDays' && Array.isArray(val)) {
      out[key] = Array.from(
        new Set(
          val
            .slice(0, 14)
            .map(d => Number(d))
            .filter(d => Number.isInteger(d) && d >= 0 && d <= 6)
        )
      ).slice(0, 7);
    } else if (key === 'skillLevels' && val && typeof val === 'object' && !Array.isArray(val)) {
      const cleanSkills: Record<string, string> = {};
      for (const [sk, lvl] of Object.entries(val).slice(0, PROFILE_MAX_ARRAY_ITEMS)) {
        if (typeof lvl === 'string') {
          cleanSkills[sk.slice(0, 60)] = lvl.trim().slice(0, 40);
        }
      }
      out[key] = cleanSkills;
    } else if (typeof val === 'string') {
      out[key] = val.slice(0, PROFILE_MAX_STRING_LENGTH);
    } else if (Array.isArray(val)) {
      out[key] = val
        .slice(0, PROFILE_MAX_ARRAY_ITEMS)
        .map(item => (typeof item === 'string' ? item.slice(0, 200) : boundValueStrings(item, 200, 20, 1)));
    } else if (val && typeof val === 'object') {
      out[key] = boundValueStrings(val, PROFILE_MAX_STRING_LENGTH, PROFILE_MAX_ARRAY_ITEMS, 1);
    } else {
      out[key] = val;
    }
  }
  return out;
}

export function boundWorkspaceFields(
  userId: string,
  payload: Omit<UserWorkspaceSnapshot, 'userId' | 'updatedAt'>
): UserWorkspaceSnapshot {
  const sanitized = sanitizeMongoPayload(payload || {}) as Record<string, any>;

  const rawTrackers = Array.isArray(sanitized.trackers) ? sanitized.trackers : [];
  const trackers = rawTrackers.slice(0, WORKSPACE_MAX_TRACKERS).map((tracker: any) => {
    if (!tracker || typeof tracker !== 'object') return tracker;
    const boundedModules = Array.isArray(tracker.modules)
      ? tracker.modules.slice(0, WORKSPACE_MAX_MODULES_PER_TRACKER).map((mod: any) => {
          if (!mod || typeof mod !== 'object') return mod;
          const boundedLessons = Array.isArray(mod.lessons)
            ? mod.lessons.slice(0, WORKSPACE_MAX_LESSONS_PER_MODULE).map((les: any) => {
                if (!les || typeof les !== 'object') return les;
                const boundedNotes = Array.isArray(les.videoNotes)
                  ? les.videoNotes.slice(0, WORKSPACE_MAX_NOTES_PER_LESSON).map((n: any) =>
                      boundValueStrings(n, 4000, 25, 1)
                    )
                  : les.videoNotes;
                return {
                  ...les,
                  title: typeof les.title === 'string' ? les.title.slice(0, 240) : les.title,
                  notes: typeof les.notes === 'string' ? les.notes.slice(0, 20_000) : les.notes,
                  videoUrl: typeof les.videoUrl === 'string' ? les.videoUrl.slice(0, 500) : les.videoUrl,
                  videoNotes: boundedNotes,
                };
              })
            : [];
          return {
            ...mod,
            title: typeof mod.title === 'string' ? mod.title.slice(0, 240) : mod.title,
            description:
              typeof mod.description === 'string' ? mod.description.slice(0, 1000) : mod.description,
            lessons: boundedLessons,
          };
        })
      : [];
    return {
      ...tracker,
      id: typeof tracker.id === 'string' ? tracker.id.slice(0, 128) : tracker.id,
      title: typeof tracker.title === 'string' ? tracker.title.slice(0, 240) : tracker.title,
      description:
        typeof tracker.description === 'string' ? tracker.description.slice(0, 2000) : tracker.description,
      sourceUrl:
        typeof tracker.sourceUrl === 'string' ? tracker.sourceUrl.slice(0, 500) : tracker.sourceUrl,
      modules: boundedModules,
    };
  });

  const rawDailyLogs = Array.isArray(sanitized.dailyLogs) ? sanitized.dailyLogs : [];
  const dailyLogs = rawDailyLogs
    .slice(0, WORKSPACE_MAX_DAILY_LOGS)
    .map((entry: any) => boundValueStrings(entry, 120, 20, 1));

  const customTasksByTracker: Record<string, any[]> = {};
  if (sanitized.customTasksByTracker && typeof sanitized.customTasksByTracker === 'object' && !Array.isArray(sanitized.customTasksByTracker)) {
    for (const [tid, tasks] of Object.entries(sanitized.customTasksByTracker).slice(0, WORKSPACE_MAX_TASK_TRACKER_KEYS)) {
      if (Array.isArray(tasks)) {
        customTasksByTracker[tid.slice(0, 128)] = tasks
          .slice(0, WORKSPACE_MAX_TASKS_PER_TRACKER)
          .map(task => boundValueStrings(task, 500, 20, 1));
      }
    }
  }

  const builtInChecksByTracker: Record<string, Record<string, boolean>> = {};
  if (sanitized.builtInChecksByTracker && typeof sanitized.builtInChecksByTracker === 'object' && !Array.isArray(sanitized.builtInChecksByTracker)) {
    for (const [tid, checks] of Object.entries(sanitized.builtInChecksByTracker).slice(0, WORKSPACE_MAX_TASK_TRACKER_KEYS)) {
      if (checks && typeof checks === 'object' && !Array.isArray(checks)) {
        const cleanChecks: Record<string, boolean> = {};
        for (const [checkKey, val] of Object.entries(checks).slice(0, WORKSPACE_MAX_CHECK_KEYS_PER_TRACKER)) {
          cleanChecks[checkKey.slice(0, 128)] = Boolean(val);
        }
        builtInChecksByTracker[tid.slice(0, 128)] = cleanChecks;
      }
    }
  }

  const mettlewaySchedule =
    sanitized.mettlewaySchedule && typeof sanitized.mettlewaySchedule === 'object' && !Array.isArray(sanitized.mettlewaySchedule)
      ? boundValueStrings(sanitized.mettlewaySchedule, 240, 20, 1)
      : undefined;

  const boundedProfile =
    sanitized.learnerProfile && typeof sanitized.learnerProfile === 'object'
      ? { ...boundProfileFields(sanitized.learnerProfile), userId }
      : undefined;

  const rawStreak = Number(sanitized.streakDays);
  const streakDays = Number.isFinite(rawStreak) ? Math.min(36_500, Math.max(0, Math.round(rawStreak))) : 1;

  return {
    userId,
    trackers,
    activeTrackerId:
      typeof sanitized.activeTrackerId === 'string' ? sanitized.activeTrackerId.slice(0, 128) : '',
    streakDays,
    dailyLogs,
    customTasksByTracker,
    builtInChecksByTracker,
    mettlewaySchedule,
    learnerProfile: boundedProfile,
    updatedAt: new Date().toISOString(),
  };
}

export function toPublicUser(user: StoredUserAccount): PublicUserAccount {
  return {
    userId: user.userId,
    email: user.email,
    name: user.name,
    role: user.role,
    avatarUrl: user.avatarUrl || DEFAULT_AVATAR_URL,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

interface PersistedFallbackState {
  users: StoredUserAccount[];
  sessions: StoredSession[];
  workspaces: UserWorkspaceSnapshot[];
  profiles: Record<string, any>;
  notes: StoredPersonalNote[];
}

export class MongoAccountStore {
  private readonly mongoUri: string;
  private readonly dbName: string;
  private readonly fallbackFilePath: string | null;
  private readonly retryCooldownMs: number;

  private client: MongoClient | null = null;
  private db: Db | null = null;
  private connectPromise: Promise<Db | null> | null = null;
  private lastMongoFailureMs = 0;
  private fallbackLoaded = false;
  private loggedFallbackReason: string | null = null;

  // In-memory + file-backed fallback state when MONGODB_URI is not configured or unreachable
  private usersByEmail = new Map<string, StoredUserAccount>();
  private usersById = new Map<string, StoredUserAccount>();
  private sessionsByHash = new Map<string, StoredSession>();
  private workspacesByUserId = new Map<string, UserWorkspaceSnapshot>();
  private profilesByUserId = new Map<string, any>();
  private notesByUserId = new Map<string, Map<string, StoredPersonalNote>>();

  constructor(options?: {
    mongoUri?: string;
    dbName?: string;
    fallbackFilePath?: string | null;
    retryCooldownMs?: number;
  }) {
    this.mongoUri = normalizeMongoUri(options?.mongoUri ?? process.env.MONGODB_URI ?? '');
    this.dbName = String(options?.dbName ?? process.env.MONGODB_DB_NAME ?? 'mettleway').trim() || 'mettleway';
    this.retryCooldownMs =
      typeof options?.retryCooldownMs === 'number' && options.retryCooldownMs >= 0
        ? options.retryCooldownMs
        : 30_000;

    if (options?.fallbackFilePath === null) {
      this.fallbackFilePath = null;
    } else if (typeof options?.fallbackFilePath === 'string') {
      this.fallbackFilePath = options.fallbackFilePath;
    } else {
      const baseDataDir = path.resolve(process.cwd(), '.data');
      const targetPath = path.resolve(baseDataDir, 'mettleway-store.json');
      this.fallbackFilePath = targetPath.startsWith(baseDataDir + path.sep) ? targetPath : null;
    }

    if (!this.mongoUri) {
      this.ensureFallbackLoaded();
    }
  }

  private ensureFallbackLoaded(): void {
    if (this.fallbackLoaded) return;
    this.fallbackLoaded = true;
    this.loadFallbackFromDisk();
  }

  private loadFallbackFromDisk(): void {
    if (!this.fallbackFilePath) return;
    try {
      if (!fs.existsSync(this.fallbackFilePath)) return;
      const raw = fs.readFileSync(this.fallbackFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedFallbackState>;

      if (Array.isArray(parsed.users)) {
        for (const u of parsed.users) {
          if (u?.userId && u?.email) {
            this.usersByEmail.set(u.email, u);
            this.usersById.set(u.userId, u);
          }
        }
      }
      if (Array.isArray(parsed.sessions)) {
        const now = Date.now();
        for (const s of parsed.sessions) {
          if (s?.tokenHash && s?.userId && new Date(s.expiresAt).getTime() > now) {
            this.sessionsByHash.set(s.tokenHash, s);
          }
        }
      }
      if (Array.isArray(parsed.workspaces)) {
        for (const w of parsed.workspaces) {
          if (w?.userId) {
            this.workspacesByUserId.set(w.userId, w);
          }
        }
      }
      if (parsed.profiles && typeof parsed.profiles === 'object') {
        for (const [uid, prof] of Object.entries(parsed.profiles)) {
          this.profilesByUserId.set(uid, prof);
        }
      }
      if (Array.isArray(parsed.notes)) {
        for (const note of parsed.notes) {
          if (note?.userId && note?.id) {
            let map = this.notesByUserId.get(note.userId);
            if (!map) {
              map = new Map();
              this.notesByUserId.set(note.userId, map);
            }
            map.set(note.id, note);
          }
        }
      }
    } catch {
      // Ignore corrupt fallback file and start clean
    }
  }

  private persistFallbackToDisk(): void {
    if (!this.fallbackFilePath) return;
    let tmpPath: string | null = null;
    try {
      const dir = path.dirname(this.fallbackFilePath);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const allNotes: StoredPersonalNote[] = [];
      for (const map of this.notesByUserId.values()) {
        for (const note of map.values()) {
          allNotes.push(note);
        }
      }
      const state: PersistedFallbackState = {
        users: Array.from(this.usersById.values()),
        sessions: Array.from(this.sessionsByHash.values()),
        workspaces: Array.from(this.workspacesByUserId.values()),
        profiles: Object.fromEntries(this.profilesByUserId.entries()),
        notes: allNotes,
      };
      tmpPath = `${this.fallbackFilePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
      try {
        fs.chmodSync(tmpPath, 0o600);
      } catch {
        // Ignore chmod errors on filesystems that do not support POSIX permissions
      }
      fs.renameSync(tmpPath, this.fallbackFilePath);
      tmpPath = null;
    } catch {
      if (tmpPath) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // Ignore temp cleanup failure
        }
      }
      // Non-fatal in read-only environments
    }
  }

  async getDb(): Promise<Db | null> {
    if (!this.mongoUri) return null;
    if (this.db) return this.db;
    if (this.lastMongoFailureMs > 0 && Date.now() - this.lastMongoFailureMs < this.retryCooldownMs) {
      return null;
    }
    if (!this.connectPromise) {
      this.connectPromise = (async () => {
        let client: MongoClient | null = null;
        try {
          client = new MongoClient(this.mongoUri, {
            serverSelectionTimeoutMS: 6000,
            connectTimeoutMS: 6000,
            family: 4,
            autoSelectFamily: false,
            serverApi: {
              version: ServerApiVersion.v1,
              strict: false,
              deprecationErrors: false,
            },
          });
          await client.connect();
          const db = client.db(this.dbName);

          // Ensure required indexes for fast user-keyed lookups & unique emails
          await Promise.all([
            db.collection('users').createIndex({ email: 1 }, { unique: true }),
            db.collection('users').createIndex({ userId: 1 }, { unique: true }),
            db.collection('sessions').createIndex({ tokenHash: 1 }, { unique: true }),
            db.collection('sessions').createIndex({ expiresAtDate: 1 }, { expireAfterSeconds: 0 }),
            db.collection('user_workspaces').createIndex({ userId: 1 }, { unique: true }),
            db.collection('user_profiles').createIndex({ userId: 1 }, { unique: true }),
            db.collection('user_notes').createIndex({ userId: 1, id: 1 }, { unique: true }),
          ]);

          this.client = client;
          this.db = db;
          this.lastMongoFailureMs = 0;
          this.loggedFallbackReason = null;
          return db;
        } catch (err: unknown) {
          if (client) {
            await client.close().catch(() => {});
          }
          const diagnosis = classifyMongoConnectionError(err, this.mongoUri);
          if (this.loggedFallbackReason !== diagnosis.reason) {
            this.loggedFallbackReason = diagnosis.reason;
            console.info(`[Mettleway Storage] Using local server persistence fallback. ${diagnosis.message}`);
          }
          this.lastMongoFailureMs = Date.now();
          this.connectPromise = null;
          this.ensureFallbackLoaded();
          return null;
        }
      })();
    }
    return this.connectPromise;
  }

  async getStorageEngine(): Promise<StorageEngineType> {
    const db = await this.getDb();
    return db ? 'mongodb' : 'local_server_fallback';
  }

  private getCollections(db: Db): {
    users: Collection<StoredUserAccount>;
    sessions: Collection<StoredSession & { expiresAtDate?: Date }>;
    workspaces: Collection<UserWorkspaceSnapshot>;
    profiles: Collection<{ userId: string; profile: any; updatedAt: string }>;
    notes: Collection<StoredPersonalNote>;
  } {
    return {
      users: db.collection<StoredUserAccount>('users'),
      sessions: db.collection<StoredSession & { expiresAtDate?: Date }>('sessions'),
      workspaces: db.collection<UserWorkspaceSnapshot>('user_workspaces'),
      profiles: db.collection<{ userId: string; profile: any; updatedAt: string }>('user_profiles'),
      notes: db.collection<StoredPersonalNote>('user_notes'),
    };
  }

  async close(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
      this.db = null;
      this.connectPromise = null;
    }
  }

  // --------------------------------------------------------------------------
  // Authentication: Sign Up, Log In, Verify Session, Logout
  // --------------------------------------------------------------------------

  async signupUser(params: {
    name: string;
    email: string;
    password: string;
    role?: string;
    avatarUrl?: string;
    deviceLabel?: string;
  }): Promise<
    | { ok: true; user: PublicUserAccount; token: string; storageEngine: StorageEngineType }
    | { ok: false; status: number; error: string }
  > {
    const cleanName = typeof params.name === 'string' ? params.name.trim().slice(0, 80) : '';
    if (!cleanName || cleanName.length < 2) {
      return { ok: false, status: 400, error: 'Please enter your full name (at least 2 characters).' };
    }

    const cleanEmail = normalizeEmail(params.email);
    if (!cleanEmail) {
      return { ok: false, status: 400, error: 'Please enter a valid email address.' };
    }

    const pwCheck = validatePassword(params.password);
    if (!pwCheck.valid) {
      return { ok: false, status: 400, error: pwCheck.error || 'Invalid password.' };
    }

    const cleanRole =
      typeof params.role === 'string' && params.role.trim()
        ? params.role.trim().slice(0, 60)
        : 'University Student';
    const cleanAvatar =
      typeof params.avatarUrl === 'string' && params.avatarUrl.trim()
        ? params.avatarUrl.trim().slice(0, 500)
        : DEFAULT_AVATAR_URL;
    const deviceLabel = String(params.deviceLabel || 'Web Browser').slice(0, 120);

    const nowIso = new Date().toISOString();
    const userId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const passwordHash = hashPassword(params.password);

    const newUser: StoredUserAccount = {
      userId,
      email: cleanEmail,
      name: cleanName,
      passwordHash,
      role: cleanRole,
      avatarUrl: cleanAvatar,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const { token, tokenHash } = generateSessionToken();
    const expiresAtDate = new Date(Date.now() + SESSION_TTL_MS);
    const session: StoredSession = {
      tokenHash,
      userId,
      email: cleanEmail,
      deviceLabel,
      createdAt: nowIso,
      expiresAt: expiresAtDate.toISOString(),
    };

    const db = await this.getDb();
    if (db) {
      const { users, sessions } = this.getCollections(db);
      const existing = await users.findOne({ email: cleanEmail });
      if (existing) {
        return {
          ok: false,
          status: 409,
          error: NEUTRAL_SIGNUP_CONFLICT_MESSAGE,
        };
      }
      try {
        await users.insertOne(newUser);
      } catch (err: any) {
        if (err?.code === 11000) {
          return {
            ok: false,
            status: 409,
            error: NEUTRAL_SIGNUP_CONFLICT_MESSAGE,
          };
        }
        throw err;
      }
      await sessions.insertOne({ ...session, expiresAtDate });
      return { ok: true, user: toPublicUser(newUser), token, storageEngine: 'mongodb' };
    }

    if (this.usersByEmail.has(cleanEmail)) {
      return {
        ok: false,
        status: 409,
        error: NEUTRAL_SIGNUP_CONFLICT_MESSAGE,
      };
    }

    this.usersByEmail.set(cleanEmail, newUser);
    this.usersById.set(userId, newUser);
    this.sessionsByHash.set(tokenHash, session);
    this.persistFallbackToDisk();

    return { ok: true, user: toPublicUser(newUser), token, storageEngine: 'local_server_fallback' };
  }

  async loginUser(params: {
    email: string;
    password: string;
    deviceLabel?: string;
  }): Promise<
    | { ok: true; user: PublicUserAccount; token: string; storageEngine: StorageEngineType }
    | { ok: false; status: number; error: string }
  > {
    const cleanEmail = normalizeEmail(params.email);
    if (!cleanEmail || typeof params.password !== 'string' || !params.password) {
      return { ok: false, status: 400, error: 'Please enter both your email and password.' };
    }

    const deviceLabel = String(params.deviceLabel || 'Web Browser').slice(0, 120);
    const db = await this.getDb();

    if (db) {
      const { users, sessions } = this.getCollections(db);
      const found = await users.findOne({ email: cleanEmail });
      // Always execute scryptSync + timingSafeEqual even when the account does not exist
      // to equalize response timing and prevent email enumeration.
      const passwordMatches = verifyPassword(
        params.password,
        found ? found.passwordHash : DUMMY_PASSWORD_HASH
      );
      if (!found || !passwordMatches) {
        return { ok: false, status: 401, error: GENERIC_LOGIN_ERROR_MESSAGE };
      }

      const { token, tokenHash } = generateSessionToken();
      const nowIso = new Date().toISOString();
      const expiresAtDate = new Date(Date.now() + SESSION_TTL_MS);
      await sessions.insertOne({
        tokenHash,
        userId: found.userId,
        email: found.email,
        deviceLabel,
        createdAt: nowIso,
        expiresAt: expiresAtDate.toISOString(),
        expiresAtDate,
      });

      return { ok: true, user: toPublicUser(found), token, storageEngine: 'mongodb' };
    }

    const found = this.usersByEmail.get(cleanEmail);
    // Always execute scryptSync + timingSafeEqual even when the account does not exist
    // to equalize response timing and prevent email enumeration.
    const passwordMatches = verifyPassword(
      params.password,
      found ? found.passwordHash : DUMMY_PASSWORD_HASH
    );
    if (!found || !passwordMatches) {
      return { ok: false, status: 401, error: GENERIC_LOGIN_ERROR_MESSAGE };
    }

    const { token, tokenHash } = generateSessionToken();
    const nowIso = new Date().toISOString();
    const expiresAtDate = new Date(Date.now() + SESSION_TTL_MS);
    this.sessionsByHash.set(tokenHash, {
      tokenHash,
      userId: found.userId,
      email: found.email,
      deviceLabel,
      createdAt: nowIso,
      expiresAt: expiresAtDate.toISOString(),
    });
    this.persistFallbackToDisk();

    return { ok: true, user: toPublicUser(found), token, storageEngine: 'local_server_fallback' };
  }

  async verifySessionToken(token: string): Promise<PublicUserAccount | null> {
    if (typeof token !== 'string' || token.length < 20) return null;
    const tokenHash = hashSessionToken(token);
    const now = Date.now();
    const db = await this.getDb();

    if (db) {
      const { users, sessions } = this.getCollections(db);
      const session = await sessions.findOne({ tokenHash });
      if (!session || new Date(session.expiresAt).getTime() <= now) {
        if (session) {
          await sessions.deleteOne({ tokenHash });
        }
        return null;
      }
      const user = await users.findOne({ userId: session.userId });
      return user ? toPublicUser(user) : null;
    }

    const session = this.sessionsByHash.get(tokenHash);
    if (!session || new Date(session.expiresAt).getTime() <= now) {
      if (session) {
        this.sessionsByHash.delete(tokenHash);
        this.persistFallbackToDisk();
      }
      return null;
    }
    const user = this.usersById.get(session.userId);
    return user ? toPublicUser(user) : null;
  }

  async revokeSessionToken(token: string): Promise<void> {
    if (typeof token !== 'string' || !token) return;
    const tokenHash = hashSessionToken(token);
    const db = await this.getDb();

    if (db) {
      const { sessions } = this.getCollections(db);
      await sessions.deleteOne({ tokenHash });
      return;
    }

    if (this.sessionsByHash.delete(tokenHash)) {
      this.persistFallbackToDisk();
    }
  }

  async isRegisteredUserId(userId: string): Promise<boolean> {
    const cleanId = sanitizeUserId(userId);
    const db = await this.getDb();
    if (db) {
      const { users } = this.getCollections(db);
      const found = await users.findOne({ userId: cleanId }, { projection: { _id: 1 } });
      return Boolean(found);
    }
    return this.usersById.has(cleanId);
  }

  // --------------------------------------------------------------------------
  // Cross-Device Workspace Sync (Saved Courses, Progress, Notes, Tasks, Stats)
  // --------------------------------------------------------------------------

  async getWorkspace(userId: string): Promise<UserWorkspaceSnapshot | null> {
    const cleanId = sanitizeUserId(userId);
    const db = await this.getDb();
    if (db) {
      const { workspaces } = this.getCollections(db);
      const doc = await workspaces.findOne({ userId: cleanId }, { projection: { _id: 0 } });
      return doc || null;
    }
    return this.workspacesByUserId.get(cleanId) || null;
  }

  async saveWorkspace(
    userId: string,
    payload: Omit<UserWorkspaceSnapshot, 'userId' | 'updatedAt'>
  ): Promise<UserWorkspaceSnapshot> {
    const cleanId = sanitizeUserId(userId);
    const snapshot = boundWorkspaceFields(cleanId, payload);

    const db = await this.getDb();
    if (db) {
      const { workspaces, profiles, users } = this.getCollections(db);
      await workspaces.updateOne(
        { userId: cleanId },
        { $set: snapshot },
        { upsert: true }
      );
      if (snapshot.learnerProfile) {
        await profiles.updateOne(
          { userId: cleanId },
          { $set: { userId: cleanId, profile: snapshot.learnerProfile, updatedAt: snapshot.updatedAt } },
          { upsert: true }
        );
        if (typeof snapshot.learnerProfile.name === 'string' && snapshot.learnerProfile.name.trim()) {
          await users.updateOne(
            { userId: cleanId },
            {
              $set: {
                name: snapshot.learnerProfile.name.trim().slice(0, 80),
                role: String(snapshot.learnerProfile.role || 'Learner').slice(0, 60),
                avatarUrl: String(snapshot.learnerProfile.avatarUrl || DEFAULT_AVATAR_URL).slice(0, 500),
                updatedAt: snapshot.updatedAt,
              },
            }
          );
        }
      }
      return snapshot;
    }

    this.workspacesByUserId.set(cleanId, snapshot);
    if (snapshot.learnerProfile) {
      this.profilesByUserId.set(cleanId, snapshot.learnerProfile);
      const user = this.usersById.get(cleanId);
      if (user && typeof snapshot.learnerProfile.name === 'string' && snapshot.learnerProfile.name.trim()) {
        user.name = snapshot.learnerProfile.name.trim().slice(0, 80);
        user.role = String(snapshot.learnerProfile.role || user.role).slice(0, 60);
        if (snapshot.learnerProfile.avatarUrl) {
          user.avatarUrl = String(snapshot.learnerProfile.avatarUrl).slice(0, 500);
        }
        user.updatedAt = snapshot.updatedAt;
      }
    }
    this.persistFallbackToDisk();
    return snapshot;
  }

  async deleteAccountData(userId: string): Promise<boolean> {
    const cleanId = sanitizeUserId(userId);
    const db = await this.getDb();
    if (db) {
      const { workspaces, profiles, notes, sessions } = this.getCollections(db);
      const [wsRes] = await Promise.all([
        workspaces.deleteOne({ userId: cleanId }),
        profiles.deleteOne({ userId: cleanId }),
        notes.deleteMany({ userId: cleanId }),
        sessions.deleteMany({ userId: cleanId }),
      ]);
      return wsRes.deletedCount > 0;
    }

    const existed = this.workspacesByUserId.has(cleanId);
    this.workspacesByUserId.delete(cleanId);
    this.profilesByUserId.delete(cleanId);
    this.notesByUserId.delete(cleanId);
    for (const [tokenHash, session] of this.sessionsByHash.entries()) {
      if (session.userId === cleanId) {
        this.sessionsByHash.delete(tokenHash);
      }
    }
    this.persistFallbackToDisk();
    return existed;
  }

  // --------------------------------------------------------------------------
  // Profile Persistence
  // --------------------------------------------------------------------------

  async getProfile(userId: string): Promise<any | null> {
    const cleanId = sanitizeUserId(userId);
    const db = await this.getDb();
    if (db) {
      const { profiles, workspaces } = this.getCollections(db);
      const profDoc = await profiles.findOne({ userId: cleanId }, { projection: { _id: 0 } });
      if (profDoc?.profile) return profDoc.profile;
      const wsDoc = await workspaces.findOne({ userId: cleanId }, { projection: { learnerProfile: 1 } });
      return wsDoc?.learnerProfile || null;
    }
    return this.profilesByUserId.get(cleanId) || this.workspacesByUserId.get(cleanId)?.learnerProfile || null;
  }

  async saveProfile(userId: string, incoming: any): Promise<any> {
    const cleanId = sanitizeUserId(userId);
    const bounded = boundProfileFields(incoming || {});
    const existing = (await this.getProfile(cleanId)) || {};
    const updatedAt = new Date().toISOString();
    const updatedProfile = {
      ...existing,
      ...bounded,
      userId: cleanId,
      updatedAt,
    };

    const db = await this.getDb();
    if (db) {
      const { profiles, workspaces } = this.getCollections(db);
      await profiles.updateOne(
        { userId: cleanId },
        { $set: { userId: cleanId, profile: updatedProfile, updatedAt } },
        { upsert: true }
      );
      await workspaces.updateOne(
        { userId: cleanId },
        { $set: { learnerProfile: updatedProfile, updatedAt } }
      );
      return updatedProfile;
    }

    this.profilesByUserId.set(cleanId, updatedProfile);
    const ws = this.workspacesByUserId.get(cleanId);
    if (ws) {
      ws.learnerProfile = updatedProfile;
      ws.updatedAt = updatedAt;
    }
    this.persistFallbackToDisk();
    return updatedProfile;
  }

  // --------------------------------------------------------------------------
  // Personal Notes Persistence (User-Isolated / RLS by userId)
  // --------------------------------------------------------------------------

  async listNotes(
    userId: string,
    filters?: { courseId?: string; lessonId?: string }
  ): Promise<StoredPersonalNote[]> {
    const cleanId = sanitizeUserId(userId);
    const courseId = filters?.courseId ? String(filters.courseId).trim() : '';
    const lessonId = filters?.lessonId ? String(filters.lessonId).trim() : '';
    const db = await this.getDb();

    let notes: StoredPersonalNote[];
    if (db) {
      const { notes: notesCol } = this.getCollections(db);
      const query: Record<string, any> = { userId: cleanId };
      if (courseId && courseId !== 'all') {
        query.$or = [{ courseId }, { trackerId: courseId }];
      }
      if (lessonId && lessonId !== 'all') {
        query.lessonId = lessonId;
      }
      notes = await notesCol.find(query, { projection: { _id: 0 } }).sort({ updatedAt: -1 }).toArray();
      return notes;
    }

    const userMap = this.notesByUserId.get(cleanId);
    notes = userMap ? Array.from(userMap.values()).filter(n => n.userId === cleanId) : [];
    if (courseId && courseId !== 'all') {
      notes = notes.filter(n => n.courseId === courseId || n.trackerId === courseId);
    }
    if (lessonId && lessonId !== 'all') {
      notes = notes.filter(n => n.lessonId === lessonId);
    }
    notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return notes;
  }

  async upsertNote(
    userId: string,
    notePayload: any
  ): Promise<
    | { status: 'ok'; note: StoredPersonalNote }
    | { status: 'bad_request'; error: string }
  > {
    const cleanId = sanitizeUserId(userId);
    const sanitized = sanitizeMongoPayload(notePayload || {});
    const courseId = String(sanitized.courseId || sanitized.trackerId || '').trim();
    const lessonId = String(sanitized.lessonId || '').trim();
    const content = String(sanitized.content || '').trim();
    const heading = sanitized.heading !== undefined ? String(sanitized.heading).trim() : undefined;
    const codeSnippet =
      sanitized.codeSnippet !== undefined ? String(sanitized.codeSnippet).trim() : undefined;

    if (!courseId || !lessonId || (!content && !heading && !codeSnippet)) {
      return { status: 'bad_request', error: 'courseId, lessonId, and note content are required.' };
    }

    // Strictly scoped per (userId, noteId): never query or leak other users' note ownership.
    const noteId =
      String(sanitized.id || sanitized.noteId || '').trim().slice(0, 128) ||
      `vnote-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const db = await this.getDb();
    if (db) {
      const { notes: notesCol } = this.getCollections(db);
      const existing = await notesCol.findOne({ id: noteId, userId: cleanId });
      const nowIso = new Date().toISOString();
      const savedNote: StoredPersonalNote = {
        id: noteId,
        userId: cleanId,
        courseId,
        trackerId: courseId,
        lessonId,
        heading: heading !== undefined ? heading : existing?.heading,
        content: content || existing?.content || heading || 'Code note',
        codeSnippet: codeSnippet !== undefined ? codeSnippet : existing?.codeSnippet,
        codeLanguage:
          sanitized.codeLanguage || existing?.codeLanguage || (codeSnippet ? 'cpp' : undefined),
        timestampSeconds: Math.max(0, Number(sanitized.timestampSeconds) || 0),
        formattedTimestamp: String(sanitized.formattedTimestamp || '').trim() || '00:00',
        tags: Array.isArray(sanitized.tags)
          ? Array.from(new Set(sanitized.tags.map((t: any) => String(t).trim()).filter(Boolean)))
          : existing?.tags || [],
        conceptTag:
          sanitized.conceptTag !== undefined
            ? String(sanitized.conceptTag).trim()
            : existing?.conceptTag,
        isBookmarked:
          sanitized.isBookmarked !== undefined
            ? Boolean(sanitized.isBookmarked)
            : Boolean(existing?.isBookmarked),
        createdAt: existing?.createdAt || sanitized.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await notesCol.updateOne(
        { id: noteId, userId: cleanId },
        { $set: savedNote },
        { upsert: true }
      );
      return { status: 'ok', note: savedNote };
    }

    let userMap = this.notesByUserId.get(cleanId);
    if (!userMap) {
      userMap = new Map<string, StoredPersonalNote>();
      this.notesByUserId.set(cleanId, userMap);
    }

    const existing = userMap.get(noteId);
    const nowIso = new Date().toISOString();
    const savedNote: StoredPersonalNote = {
      id: noteId,
      userId: cleanId,
      courseId,
      trackerId: courseId,
      lessonId,
      heading: heading !== undefined ? heading : existing?.heading,
      content: content || existing?.content || heading || 'Code note',
      codeSnippet: codeSnippet !== undefined ? codeSnippet : existing?.codeSnippet,
      codeLanguage:
        sanitized.codeLanguage || existing?.codeLanguage || (codeSnippet ? 'cpp' : undefined),
      timestampSeconds: Math.max(0, Number(sanitized.timestampSeconds) || 0),
      formattedTimestamp: String(sanitized.formattedTimestamp || '').trim() || '00:00',
      tags: Array.isArray(sanitized.tags)
        ? Array.from(new Set(sanitized.tags.map((t: any) => String(t).trim()).filter(Boolean)))
        : existing?.tags || [],
      conceptTag:
        sanitized.conceptTag !== undefined
          ? String(sanitized.conceptTag).trim()
          : existing?.conceptTag,
      isBookmarked:
        sanitized.isBookmarked !== undefined
          ? Boolean(sanitized.isBookmarked)
          : Boolean(existing?.isBookmarked),
      createdAt: existing?.createdAt || sanitized.createdAt || nowIso,
      updatedAt: nowIso,
    };

    userMap.set(noteId, savedNote);
    this.persistFallbackToDisk();
    return { status: 'ok', note: savedNote };
  }

  async deleteNote(
    userId: string,
    noteId: string
  ): Promise<{ status: 'ok'; deleted: true } | { status: 'not_found'; deleted: false }> {
    const cleanId = sanitizeUserId(userId);
    const cleanNoteId = String(noteId || '').trim();
    const db = await this.getDb();

    if (db) {
      const { notes: notesCol } = this.getCollections(db);
      const res = await notesCol.deleteOne({ id: cleanNoteId, userId: cleanId });
      if (res.deletedCount === 0) {
        return { status: 'not_found', deleted: false };
      }
      return { status: 'ok', deleted: true };
    }

    const userMap = this.notesByUserId.get(cleanId);
    if (!userMap || !userMap.has(cleanNoteId)) {
      return { status: 'not_found', deleted: false };
    }
    userMap.delete(cleanNoteId);
    this.persistFallbackToDisk();
    return { status: 'ok', deleted: true };
  }
}
