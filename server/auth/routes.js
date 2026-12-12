/**
 * Optional sign-in (phone + OTP) and the family link.
 *
 * Kavach works fully without an account: every device has its own private space. Signing in
 * adds what only an account can give:
 *   - the same space (contacts, cases) on any device;
 *   - a FAMILY LINK: the senior sends an invite; a son or daughter signs in and sees the senior's
 *     alerts and cases on a family dashboard, with live alerts the moment Kavach warns the senior.
 * Signing up keeps the guest data: the device's current space becomes the account's space.
 *
 * Tokens are random 256-bit values; only their SHA-256 is stored. Family members see case
 * summaries (level, scam type, time, amount, bank, outcome), never the conversations.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { isDeviceKey } from '../store/db.js';
import { maskPhone, normalisePhone } from './otp.js';

const INVITE_TTL_MS = 7 * 24 * 3600 * 1000;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
const tokenHash = (t) => createHash('sha256').update(String(t)).digest('hex');
const ALERT_WORTHY = (i) => i && (i.flow === 'emergency_loss' || ['HIGH', 'CRITICAL'].includes(i.riskLevel));

export const bearerToken = (req) => {
  const h = req.get('authorization') ?? '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  return typeof req.query?.token === 'string' ? req.query.token : null;
};

/** Live family alerts over Server-Sent Events: watcherId → open responses. */
export function createFamilyHub() {
  const clients = new Map();
  return {
    add(userId, res) {
      if (!clients.has(userId)) clients.set(userId, new Set());
      clients.get(userId).add(res);
      return () => clients.get(userId)?.delete(res);
    },
    send(userId, event, data) {
      for (const res of clients.get(userId) ?? []) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    count: () => [...clients.values()].reduce((n, s) => n + s.size, 0),
  };
}

const publicIncident = (i) => ({
  id: i.id,
  createdAt: i.createdAt,
  updatedAt: i.updatedAt ?? null,
  flow: i.flow,
  riskLevel: i.riskLevel,
  scamPattern: i.scamPattern,
  scamTitle: i.scamTitle,
  amount: i.amount ?? null,
  bank: i.bank ?? null,
  channel: i.channel ?? null,
  status: i.status,
  outcome: i.outcome,
});

export function mountAccountRoutes(app, { store, otp, hub, publicUrl }) {
  const acc = store.accounts;
  const userOf = (req) => {
    const t = bearerToken(req);
    const rec = t ? acc.getToken(tokenHash(t)) : null;
    return rec ? acc.getUser(rec.userId) : null;
  };
  const me = (u) => ({ id: u.id, name: u.name, phone: maskPhone(u.phone), watching: u.watching?.length ?? 0, family: u.family?.length ?? 0 });
  const requireUser = (req, res) => {
    const u = userOf(req);
    if (!u) res.status(401).json({ error: 'Please sign in first' });
    return u;
  };
  const nameOf = (u) => u.name || store.forDevice(u.spaceKey).getState?.().profile?.name || maskPhone(u.phone);

  // Live alerts: a case saved in a senior's space reaches every linked family member at once.
  store.onIncidentHandlers?.push((spaceKey, incident) => {
    if (!ALERT_WORTHY(incident)) return;
    for (const senior of acc.usersOfSpace(spaceKey)) {
      for (const watcherId of senior.family ?? []) hub.send(watcherId, 'alert', { senior: { id: senior.id, name: nameOf(senior) }, incident: publicIncident(incident) });
    }
  });

  app.get('/api/auth/mode', (_req, res) => res.json({ mode: otp.mode }));

  app.post('/api/auth/start', async (req, res) => {
    const phone = normalisePhone(req.body?.phone);
    if (!phone) return res.status(400).json({ error: 'Please enter a 10-digit Indian mobile number' });
    const r = await otp.start(phone);
    if (!r.ok) {
      const status = r.reason === 'wait' || r.reason === 'too_many' ? 429 : r.reason === 'disabled' ? 403 : 502;
      return res.status(status).json({ error: r.reason, retryAfterS: r.retryAfterS });
    }
    return res.json({ sent: true, channel: r.channel, phone: maskPhone(phone), ...(r.demoCode ? { demoCode: r.demoCode } : {}) });
  });

  app.post('/api/auth/verify', async (req, res) => {
    const phone = normalisePhone(req.body?.phone);
    if (!phone) return res.status(400).json({ error: 'Please enter a 10-digit Indian mobile number' });
    const r = await otp.check(phone, req.body?.code);
    if (!r.ok) return res.status(r.reason === 'too_many' ? 429 : 400).json({ error: r.reason });
    let user = acc.getUserByPhone(phone);
    if (!user) {
      // Signing up keeps the guest data: this device's space becomes the account's.
      const device = req.get('x-kavach-device');
      user = acc.createUser({ id: randomUUID(), phone, name: String(req.body?.name ?? '').trim().slice(0, 60), spaceKey: isDeviceKey(device) ? device : randomUUID() });
    } else if (req.body?.name && !user.name) {
      user = acc.updateUser(user.id, { name: String(req.body.name).trim().slice(0, 60) });
    }
    const token = randomBytes(32).toString('base64url');
    acc.saveToken(tokenHash(token), user.id);
    return res.json({ token, user: me(user) });
  });

  app.get('/api/auth/me', (req, res) => {
    const u = requireUser(req, res);
    if (u) res.json({ user: me(u) });
  });
  app.put('/api/auth/me', (req, res) => {
    const u = requireUser(req, res);
    if (!u) return;
    res.json({ user: me(acc.updateUser(u.id, { name: String(req.body?.name ?? '').trim().slice(0, 60) })) });
  });
  app.post('/api/auth/logout', (req, res) => {
    const t = bearerToken(req);
    if (t) acc.deleteToken(tokenHash(t));
    res.json({ ok: true });
  });

  // ---- Family link ---------------------------------------------------------
  app.post('/api/family/invite', (req, res) => {
    const u = requireUser(req, res);
    if (!u) return;
    const bytes = randomBytes(8);
    const code = Array.from(bytes, (b) => INVITE_ALPHABET[b % INVITE_ALPHABET.length]).join('');
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
    acc.saveInvite(code, { seniorId: u.id, createdAt: new Date().toISOString(), expiresAt });
    const base = publicUrl || `${req.protocol}://${req.get('host')}`;
    const url = `${base}/family?invite=${code}`;
    const text = `${nameOf(u)} has added you to Kavach, their scam shield. Open this link and sign in to see their alerts and help them if a scam call comes: ${url}`;
    res.json({ code, url, expiresAt, whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}` });
  });

  app.post('/api/family/accept', (req, res) => {
    const u = requireUser(req, res);
    if (!u) return;
    const code = String(req.body?.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const inv = acc.getInvite(code);
    if (!inv || Date.parse(inv.expiresAt) < Date.now()) return res.status(404).json({ error: 'This invite has expired or is not valid. Ask for a new one.' });
    if (inv.seniorId === u.id) return res.status(400).json({ error: 'This is your own invite — send it to a family member.' });
    acc.link(inv.seniorId, u.id);
    acc.deleteInvite(code);
    const senior = acc.getUser(inv.seniorId);
    res.json({ linked: true, senior: { id: senior.id, name: nameOf(senior) } });
  });

  app.delete('/api/family/link/:userId', (req, res) => {
    const u = requireUser(req, res);
    if (!u) return;
    acc.unlink(req.params.userId, u.id); // I stop watching them
    acc.unlink(u.id, req.params.userId); // or they stop watching me
    res.json({ ok: true });
  });

  /** Everything a family member sees: each linked senior with their latest cases. */
  app.get('/api/family/dashboard', (req, res) => {
    const u = requireUser(req, res);
    if (!u) return;
    const seniors = (u.watching ?? [])
      .map((id) => acc.getUser(id))
      .filter(Boolean)
      .map((s) => {
        const state = store.forDevice(s.spaceKey).getState();
        return {
          id: s.id,
          name: nameOf(s),
          phone: maskPhone(s.phone),
          lastSeen: store.lastSeen(s.spaceKey),
          incidents: (state.incidents ?? []).slice(0, 20).map(publicIncident),
        };
      });
    const family = (u.family ?? []).map((id) => acc.getUser(id)).filter(Boolean).map((f) => ({ id: f.id, name: nameOf(f), phone: maskPhone(f.phone) }));
    res.json({ me: me(u), seniors, family });
  });

  /** Live alerts (EventSource; the token comes as ?token= because EventSource cannot set headers). */
  app.get('/api/family/events', (req, res) => {
    const u = requireUser(req, res);
    if (!u) return;
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders?.();
    res.write(`event: ready\ndata: {}\n\n`);
    const off = hub.add(u.id, res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => {
      clearInterval(ping);
      off();
    });
  });

  return { userOf };
}
