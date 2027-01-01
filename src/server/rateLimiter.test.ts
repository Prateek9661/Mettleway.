import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  InMemoryRateLimiter,
  createRateLimitMiddleware,
  extractClientIp,
  normalizeRateLimitEmail,
} from './rateLimiter';

function createMockReq(opts: { ip?: string; email?: string }): any {
  return {
    ip: opts.ip ?? '127.0.0.1',
    socket: { remoteAddress: opts.ip ?? '127.0.0.1' },
    body: opts.email !== undefined ? { email: opts.email } : {},
  };
}

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: any = null;
  const res: any = {
    setHeader(key: string, val: string) {
      headers[key] = val;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: any) {
      body = payload;
      return res;
    },
  };
  return {
    res,
    getHeaders: () => headers,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

describe('InMemoryRateLimiter & Express middleware', () => {
  it('enforces sliding-window request limits and resets after window expires', () => {
    const limiter = new InMemoryRateLimiter();
    try {
      const t0 = 1_000_000;
      const r1 = limiter.check('route:ip:1.2.3.4', 2, 10_000, t0);
      const r2 = limiter.check('route:ip:1.2.3.4', 2, 10_000, t0 + 100);
      const r3 = limiter.check('route:ip:1.2.3.4', 2, 10_000, t0 + 200);

      assert.equal(r1.allowed, true);
      assert.equal(r1.remaining, 1);
      assert.equal(r2.allowed, true);
      assert.equal(r2.remaining, 0);
      assert.equal(r3.allowed, false);
      assert.equal(r3.remaining, 0);
      assert.ok(r3.retryAfterSeconds >= 1);

      // After the window rolls past t0, another request is allowed
      const r4 = limiter.check('route:ip:1.2.3.4', 2, 10_000, t0 + 10_001);
      assert.equal(r4.allowed, true);
    } finally {
      limiter.dispose();
    }
  });

  it('bounds memory via maxEntries eviction and prunes stale buckets', () => {
    const limiter = new InMemoryRateLimiter({ maxEntries: 3, maxWindowMs: 5_000 });
    try {
      const now = 1_000_000;
      limiter.check('k1', 5, 5_000, now);
      limiter.check('k2', 5, 5_000, now + 10);
      limiter.check('k3', 5, 5_000, now + 20);
      limiter.check('k4', 5, 5_000, now + 30);
      assert.equal(limiter.size, 3);

      limiter.prune(now + 10_000);
      assert.equal(limiter.size, 0);
    } finally {
      limiter.dispose();
    }
  });

  it('enforces per-IP and per-email limits independently and returns 429 with Retry-After', () => {
    const limiter = new InMemoryRateLimiter();
    try {
      const mw = createRateLimitMiddleware(limiter, {
        name: 'auth_login',
        maxRequests: 4,
        emailMaxRequests: 2,
        windowMs: 60_000,
        message: 'Too many login attempts.',
      });

      const run = (ip: string, email?: string) => {
        let calledNext = false;
        const mock = createMockRes();
        mw(createMockReq({ ip, email }), mock.res, () => {
          calledNext = true;
        });
        return { calledNext, status: mock.getStatus(), body: mock.getBody(), headers: mock.getHeaders() };
      };

      // Rotating IPs hitting the same email should trip the per-email limit on #3
      assert.equal(run('10.0.0.1', 'User@Example.com').calledNext, true);
      assert.equal(run('10.0.0.2', ' user@example.com ').calledNext, true);
      const blockedEmail = run('10.0.0.3', 'user@example.com');
      assert.equal(blockedEmail.calledNext, false);
      assert.equal(blockedEmail.status, 429);
      assert.equal(blockedEmail.body.success, false);
      assert.equal(blockedEmail.body.error, 'Too many login attempts.');
      assert.ok(Number(blockedEmail.headers['Retry-After']) >= 1);

      // A single IP hitting distinct emails should still trip the per-IP limit
      assert.equal(run('10.0.0.9', 'a@example.com').calledNext, true);
      assert.equal(run('10.0.0.9', 'b@example.com').calledNext, true);
      assert.equal(run('10.0.0.9', 'c@example.com').calledNext, true);
      assert.equal(run('10.0.0.9', 'd@example.com').calledNext, true);
      const blockedIp = run('10.0.0.9', 'e@example.com');
      assert.equal(blockedIp.calledNext, false);
      assert.equal(blockedIp.status, 429);
    } finally {
      limiter.dispose();
    }
  });

  it('normalizes client IP and email keys safely', () => {
    assert.equal(extractClientIp(createMockReq({ ip: ' 203.0.113.5 ' })), '203.0.113.5');
    assert.equal(normalizeRateLimitEmail(' Alice@Example.COM '), 'alice@example.com');
    assert.equal(normalizeRateLimitEmail(''), null);
    assert.equal(normalizeRateLimitEmail(12345), null);
    assert.equal(normalizeRateLimitEmail('a'.repeat(161) + '@example.com'), null);
  });
});
