import type { Request, Response, NextFunction, RequestHandler } from 'express';

export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  timestamps: number[];
  lastSeen: number;
}

export interface RateLimitOptions {
  /** Logical route bucket name (isolated per limiter rule). */
  name: string;
  /** Maximum requests allowed per IP within windowMs. */
  maxRequests: number;
  /** Sliding window length in milliseconds. */
  windowMs: number;
  /** Optional per-email limit enforced independently when req.body.email is present. */
  emailMaxRequests?: number;
  /** Optional custom message returned in JSON body on 429. */
  message?: string;
}

/**
 * Extracts a bounded, normalized client IP key from Express request.
 * Works safely with `app.set('trust proxy', 1)` behind Cloud Run/reverse proxies.
 */
export function extractClientIp(req: Pick<Request, 'ip' | 'socket'>): string {
  const raw =
    (typeof req.ip === 'string' && req.ip.trim()) ||
    (typeof req.socket?.remoteAddress === 'string' && req.socket.remoteAddress.trim()) ||
    'unknown';
  return raw.slice(0, 64);
}

/**
 * Normalizes an email address solely for rate-limit bucketing (never trusts unvalidated lengths).
 */
export function normalizeRateLimitEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 160) return null;
  return cleaned;
}

/**
 * Lightweight in-memory sliding-window rate limiter with bounded memory usage
 * and automatic stale-bucket eviction. Zero external dependencies.
 */
export class InMemoryRateLimiter {
  private readonly buckets = new Map<string, BucketEntry>();
  private readonly maxEntries: number;
  private readonly maxWindowMs: number;
  private readonly cleanupTimer: ReturnType<typeof setInterval> | null;

  constructor(options?: { maxEntries?: number; maxWindowMs?: number; cleanupIntervalMs?: number }) {
    this.maxEntries =
      typeof options?.maxEntries === 'number' && options.maxEntries > 0
        ? options.maxEntries
        : 10_000;
    this.maxWindowMs =
      typeof options?.maxWindowMs === 'number' && options.maxWindowMs > 0
        ? options.maxWindowMs
        : 15 * 60 * 1000;

    const cleanupIntervalMs =
      typeof options?.cleanupIntervalMs === 'number' && options.cleanupIntervalMs > 0
        ? options.cleanupIntervalMs
        : 5 * 60 * 1000;

    const timer = setInterval(() => {
      this.prune(Date.now());
    }, cleanupIntervalMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    this.cleanupTimer = timer;
  }

  check(
    key: string,
    maxRequests: number,
    windowMs: number,
    now: number = Date.now()
  ): RateLimitCheckResult {
    const safeLimit = Math.max(1, Math.floor(maxRequests));
    const safeWindow = Math.max(1_000, Math.floor(windowMs));
    const cutoff = now - safeWindow;

    let entry = this.buckets.get(key);
    if (!entry) {
      if (this.buckets.size >= this.maxEntries) {
        this.prune(now);
        if (this.buckets.size >= this.maxEntries) {
          // Evict oldest seen bucket (Map preserves insertion order on refresh)
          const oldestKey = this.buckets.keys().next().value;
          if (oldestKey !== undefined) {
            this.buckets.delete(oldestKey);
          }
        }
      }
      entry = { timestamps: [], lastSeen: now };
    } else {
      // Move entry to end for LRU eviction
      this.buckets.delete(key);
      entry.timestamps = entry.timestamps.filter(ts => ts > cutoff);
      entry.lastSeen = now;
    }

    if (entry.timestamps.length >= safeLimit) {
      const oldestInWindow = entry.timestamps[0] ?? now;
      const resetAt = oldestInWindow + safeWindow;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
      this.buckets.set(key, entry);
      return {
        allowed: false,
        limit: safeLimit,
        remaining: 0,
        resetAt,
        retryAfterSeconds,
      };
    }

    entry.timestamps.push(now);
    this.buckets.set(key, entry);
    const oldestInWindow = entry.timestamps[0] ?? now;
    const resetAt = oldestInWindow + safeWindow;
    return {
      allowed: true,
      limit: safeLimit,
      remaining: Math.max(0, safeLimit - entry.timestamps.length),
      resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
    };
  }

  prune(now: number = Date.now()): void {
    const cutoff = now - this.maxWindowMs;
    for (const [key, entry] of this.buckets.entries()) {
      if (entry.lastSeen <= cutoff) {
        this.buckets.delete(key);
      } else {
        entry.timestamps = entry.timestamps.filter(ts => ts > cutoff);
        if (entry.timestamps.length === 0) {
          this.buckets.delete(key);
        }
      }
    }
  }

  get size(): number {
    return this.buckets.size;
  }

  dispose(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
    }
    this.buckets.clear();
  }
}

export function createRateLimitMiddleware(
  limiter: InMemoryRateLimiter,
  options: RateLimitOptions
): RequestHandler {
  const defaultMessage =
    options.message || 'Too many requests. Please wait a moment and try again.';

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const ip = extractClientIp(req);
    const ipResult = limiter.check(
      `${options.name}:ip:${ip}`,
      options.maxRequests,
      options.windowMs,
      now
    );

    if (!ipResult.allowed) {
      res.setHeader('Retry-After', String(ipResult.retryAfterSeconds));
      res.setHeader('X-RateLimit-Limit', String(ipResult.limit));
      res.setHeader('X-RateLimit-Remaining', '0');
      return res.status(429).json({
        success: false,
        error: defaultMessage,
        retryAfterSeconds: ipResult.retryAfterSeconds,
      });
    }

    let effectiveRemaining = ipResult.remaining;
    let effectiveLimit = ipResult.limit;

    if (typeof options.emailMaxRequests === 'number' && options.emailMaxRequests > 0) {
      const email = normalizeRateLimitEmail(req.body?.email);
      if (email) {
        const emailResult = limiter.check(
          `${options.name}:email:${email}`,
          options.emailMaxRequests,
          options.windowMs,
          now
        );
        if (!emailResult.allowed) {
          res.setHeader('Retry-After', String(emailResult.retryAfterSeconds));
          res.setHeader('X-RateLimit-Limit', String(emailResult.limit));
          res.setHeader('X-RateLimit-Remaining', '0');
          return res.status(429).json({
            success: false,
            error: defaultMessage,
            retryAfterSeconds: emailResult.retryAfterSeconds,
          });
        }
        if (emailResult.remaining < effectiveRemaining) {
          effectiveRemaining = emailResult.remaining;
          effectiveLimit = emailResult.limit;
        }
      }
    }

    res.setHeader('X-RateLimit-Limit', String(effectiveLimit));
    res.setHeader('X-RateLimit-Remaining', String(effectiveRemaining));
    next();
  };
}
