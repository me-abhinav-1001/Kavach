/**
 * Abuse protection for a public deployment.
 *
 * 1. Per-visitor rate limits (by client IP): a fixed window per route group. Generous for a
 *    real person, tight for a script. Over the limit → HTTP 429 with a calm message.
 * 2. One shared DAILY BUDGET for paid cloud calls (Claude review, Sarvam translation, speech).
 *    When it runs out, Kavach does not fail: it quietly falls back to its own rules and the
 *    browser's voice — exactly the zero-key mode — until the next day (UTC).
 *
 * All in memory: a restart resets the counters, which is fine for a single small container.
 */

export const TOO_MANY = 'Too many requests — please wait a minute and try again. In an emergency, call 1930 directly.';

/**
 * Fixed-window counter per key.
 * @param {{ windowMs: number, max: number }} opts
 */
export function createWindowLimiter({ windowMs, max }) {
  const hits = new Map();
  return {
    /** Returns true if this key may make another request now. */
    take(key, now = Date.now()) {
      let entry = hits.get(key);
      if (!entry || now >= entry.resetAt) {
        entry = { count: 0, resetAt: now + windowMs };
        hits.set(key, entry);
        if (hits.size > 20000) for (const [k, v] of hits) if (now >= v.resetAt) hits.delete(k); // prune
      }
      entry.count += 1;
      return entry.count <= max;
    },
  };
}

/** Express middleware: limits each client IP within one route group. */
export function rateLimit({ windowMs = 60_000, max }) {
  const limiter = createWindowLimiter({ windowMs, max });
  return (req, res, next) => {
    if (limiter.take(req.ip ?? 'unknown')) return next();
    res.set('Retry-After', String(Math.ceil(windowMs / 1000)));
    return res.status(429).json({ error: TOO_MANY });
  };
}

/**
 * Shared daily budget for paid cloud calls.
 * @param {{ limit: number, now?: () => Date }} opts  limit 0 = unlimited
 */
export function createDailyBudget({ limit, now = () => new Date() }) {
  let day = '';
  let used = 0;
  const roll = () => {
    const today = now().toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      used = 0;
    }
  };
  return {
    /** Spends one unit; false when today's budget is used up. */
    take() {
      if (!limit) return true;
      roll();
      if (used >= limit) return false;
      used += 1;
      return true;
    },
    status() {
      roll();
      return { limit, used, exhausted: Boolean(limit) && used >= limit };
    },
  };
}

/** Wraps a reviewer / translator so each call spends the budget, or reports it as unavailable. */
export function budgeted(service, method, budget) {
  if (!service) return service;
  const original = service[method].bind(service);
  return Object.assign(Object.create(Object.getPrototypeOf(service)), service, {
    [method]: async (...args) => (budget.take() ? original(...args) : { ok: false, reason: 'daily cloud budget reached' }),
  });
}

/** Per-IP cap on simultaneous live-speech connections. */
export function createConcurrencyGate({ maxPerKey }) {
  const open = new Map();
  return {
    enter(key) {
      const n = open.get(key) ?? 0;
      if (n >= maxPerKey) return false;
      open.set(key, n + 1);
      return true;
    },
    leave(key) {
      const n = (open.get(key) ?? 1) - 1;
      if (n <= 0) open.delete(key);
      else open.set(key, n);
    },
  };
}
