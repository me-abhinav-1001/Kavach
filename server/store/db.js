/**
 * Embedded JSON store — no external database, so the single container never waits on one.
 *
 * Holds the senior's profile, the family emergency contact, the incident history and
 * the multi-turn session state. Writes are atomic (temp file + rename) so a crash
 * mid-write can never corrupt the store.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const MAX_INCIDENTS = 200;
const MAX_SESSIONS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Realistic first-boot data so judges see a lived-in app immediately. */
export function buildSeedData(now = new Date()) {
  const at = (daysAgo, hour, minute) => {
    const d = new Date(now.getTime() - daysAgo * DAY_MS);
    d.setUTCHours(hour - 5, minute - 30, 0, 0); // IST → UTC
    return d.toISOString();
  };
  return {
    version: 1,
    profile: { name: 'Sunita Sharma', preferredLanguage: 'hi-IN' },
    familyContact: { name: 'Rohan', relation: 'Son', phone: '919812345678' },
    incidents: [
      {
        id: randomUUID(),
        createdAt: at(12, 19, 42),
        flow: 'prevention',
        riskLevel: 'CRITICAL',
        scamPattern: 'DIGITAL_ARREST',
        scamTitle: 'Digital Arrest Fraud',
        amount: 75000,
        status: 'blocked',
        outcome: 'Fake "CBI officer" video call identified. No money sent; Rohan alerted on WhatsApp.',
      },
      {
        id: randomUUID(),
        createdAt: at(37, 11, 8),
        flow: 'emergency_loss',
        riskLevel: 'CRITICAL',
        scamPattern: 'KYC_FRAUD',
        scamTitle: 'Fake Bank KYC Expiry Fraud',
        amount: 12000,
        bank: 'State Bank of India (SBI)',
        channel: 'Google Pay / UPI',
        suspectContact: '7XXXXXX219',
        status: 'resolved',
        outcome: '1930 called within 22 minutes. ₹12,000 frozen in mule account and refunded after 9 days.',
      },
    ],
    sessions: {},
  };
}

export function createStore({ filePath, seed = true } = {}) {
  if (!filePath) throw new Error('createStore requires a filePath');
  let data;

  const persist = () => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, filePath);
  };

  const load = () => {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!parsed || typeof parsed !== 'object') throw new Error('invalid store');
      data = { ...buildSeedData(), incidents: [], sessions: {}, ...parsed };
    } catch (err) {
      if (err.code !== 'ENOENT') {
        // Keep the unreadable file for inspection instead of silently overwriting it.
        try {
          fs.renameSync(filePath, `${filePath}.corrupt-${Date.now()}`);
        } catch {
          /* ignore */
        }
        console.warn(`[store] could not read ${filePath} (${err.message}); starting fresh`);
      }
      data = seed ? buildSeedData() : { version: 1, profile: {}, familyContact: null, incidents: [], sessions: {} };
      persist();
    }
  };

  load();

  return {
    filePath,

    getState() {
      return { profile: data.profile, familyContact: data.familyContact, incidents: data.incidents.slice(0, 20) };
    },

    getProfile: () => data.profile,
    getFamilyContact: () => data.familyContact,

    setFamilyContact(contact) {
      data.familyContact = { name: contact.name, relation: contact.relation, phone: contact.phone };
      persist();
      return data.familyContact;
    },

    listIncidents: (limit = 20) => data.incidents.slice(0, limit),

    /** Inserts or updates an incident (newest first). */
    upsertIncident(incident) {
      const idx = data.incidents.findIndex((i) => i.id === incident.id);
      if (idx >= 0) data.incidents[idx] = { ...data.incidents[idx], ...incident, updatedAt: new Date().toISOString() };
      else data.incidents.unshift(incident);
      data.incidents = data.incidents.slice(0, MAX_INCIDENTS);
      persist();
      return incident;
    },

    getSession: (id) => (id && data.sessions[id] ? structuredClone(data.sessions[id]) : null),

    saveSession(session) {
      data.sessions[session.id] = session;
      const ids = Object.keys(data.sessions);
      if (ids.length > MAX_SESSIONS) {
        ids
          .sort((a, b) => String(data.sessions[a].updatedAt).localeCompare(String(data.sessions[b].updatedAt)))
          .slice(0, ids.length - MAX_SESSIONS)
          .forEach((id) => delete data.sessions[id]);
      }
      persist();
      return session;
    },
  };
}

/** Validates and normalises a family contact payload. Returns { value } or { error }. */
export function validateFamilyContact(body) {
  const name = String(body?.name ?? '').trim().slice(0, 60);
  const relation = String(body?.relation ?? '').trim().slice(0, 40);
  let phone = String(body?.phone ?? '').replace(/\D/g, '');
  if (phone.length === 11 && phone.startsWith('0')) phone = phone.slice(1);
  if (phone.length === 10) phone = `91${phone}`;
  if (!name) return { error: 'Name is required' };
  if (!/^91[6-9]\d{9}$/.test(phone) && !/^\d{11,15}$/.test(phone)) {
    return { error: 'Enter a valid mobile number (10-digit Indian number or with country code)' };
  }
  return { value: { name, relation: relation || 'Family', phone } };
}
