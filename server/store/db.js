/**
 * Embedded JSON store — no external database, so the single container never waits on one.
 *
 * Holds the senior's profile, up to three SOS contacts (one primary), the incident history
 * and multi-turn session state. A fresh install starts EMPTY; realistic demo data can be
 * loaded on request (for judges / demos) and cleared again. Writes are atomic
 * (temp file + rename), so a crash mid-write can never corrupt the store.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const MAX_CONTACTS = 3;
const MAX_INCIDENTS = 200;
const MAX_SESSIONS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const STORE_VERSION = 2;

export const emptyData = () => ({ version: STORE_VERSION, demo: false, profile: { name: '', preferredLanguage: null }, contacts: [], incidents: [], sessions: {} });

/** Sample family, contacts and two past cases so a demo shows a lived-in app. */
export function buildDemoData(now = new Date()) {
  const at = (daysAgo, hour, minute) => {
    const d = new Date(now.getTime() - daysAgo * DAY_MS);
    d.setUTCHours(hour - 5, minute - 30, 0, 0); // IST → UTC
    return d.toISOString();
  };
  return {
    ...emptyData(),
    demo: true,
    profile: { name: 'Sunita Sharma', preferredLanguage: null },
    contacts: [
      { id: randomUUID(), name: 'Rohan', relation: 'Son', phone: '919812345678', primary: true },
      { id: randomUUID(), name: 'Priya', relation: 'Daughter', phone: '919876500000', primary: false },
    ],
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
        demo: true,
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
        demo: true,
      },
    ],
  };
}

/** Upgrades older store files (single `familyContact`) to the contacts list. */
function migrate(parsed) {
  const data = { ...emptyData(), ...parsed };
  if (!Array.isArray(data.contacts)) data.contacts = [];
  if (parsed.familyContact && data.contacts.length === 0) {
    data.contacts = [{ id: randomUUID(), ...parsed.familyContact, primary: true }];
  }
  delete data.familyContact;
  data.profile = { name: '', preferredLanguage: null, ...(data.profile ?? {}) };
  data.version = STORE_VERSION;
  return data;
}

const ensureOnePrimary = (contacts) => {
  if (contacts.length && !contacts.some((c) => c.primary)) contacts[0].primary = true;
  return contacts;
};

export function createStore({ filePath, demo = false } = {}) {
  if (!filePath) throw new Error('createStore requires a filePath');
  let data;

  const persist = () => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, filePath);
  };

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') throw new Error('invalid store');
    data = migrate(parsed);
    persist();
  } catch (err) {
    if (err.code !== 'ENOENT') {
      try {
        fs.renameSync(filePath, `${filePath}.corrupt-${Date.now()}`);
      } catch {
        /* ignore */
      }
      console.warn(`[store] could not read ${filePath} (${err.message}); starting fresh`);
    }
    data = demo ? buildDemoData() : emptyData();
    persist();
  }

  const publicState = () => ({
    profile: data.profile,
    contacts: data.contacts,
    familyContact: data.contacts.find((c) => c.primary) ?? null,
    incidents: data.incidents.slice(0, 20),
    demo: data.demo,
    setupComplete: data.contacts.length > 0,
  });

  return {
    filePath,
    getState: publicState,
    getProfile: () => data.profile,
    getContacts: () => data.contacts,
    /** The primary SOS contact (or null). */
    getFamilyContact: () => data.contacts.find((c) => c.primary) ?? null,

    setProfile(profile) {
      data.profile = { ...data.profile, ...profile };
      persist();
      return data.profile;
    },

    addContact(contact) {
      if (data.contacts.length >= MAX_CONTACTS) throw Object.assign(new Error(`You can save up to ${MAX_CONTACTS} SOS contacts`), { status: 400 });
      const entry = { id: randomUUID(), name: contact.name, relation: contact.relation, phone: contact.phone, primary: data.contacts.length === 0 || Boolean(contact.primary) };
      if (entry.primary) data.contacts.forEach((c) => (c.primary = false));
      data.contacts.push(entry);
      persist();
      return entry;
    },

    updateContact(id, patch) {
      const contact = data.contacts.find((c) => c.id === id);
      if (!contact) return null;
      Object.assign(contact, { name: patch.name, relation: patch.relation, phone: patch.phone });
      if (patch.primary) data.contacts.forEach((c) => (c.primary = c.id === id));
      persist();
      return contact;
    },

    removeContact(id) {
      const before = data.contacts.length;
      data.contacts = ensureOnePrimary(data.contacts.filter((c) => c.id !== id));
      persist();
      return data.contacts.length < before;
    },

    /** Backwards-compatible: replaces the primary contact. */
    setFamilyContact(contact) {
      const primary = data.contacts.find((c) => c.primary);
      if (primary) Object.assign(primary, { name: contact.name, relation: contact.relation, phone: contact.phone });
      else data.contacts.unshift({ id: randomUUID(), ...contact, primary: true });
      persist();
      return data.contacts.find((c) => c.primary);
    },

    /** Loads the sample family and cases (keeps any real incidents the user already has). */
    loadDemoData() {
      const demo = buildDemoData();
      const realIncidents = data.incidents.filter((i) => !i.demo);
      data = { ...demo, incidents: [...realIncidents, ...demo.incidents], sessions: data.sessions };
      persist();
      return publicState();
    },

    /** Removes everything: profile, contacts, incidents and sessions. */
    reset() {
      data = emptyData();
      persist();
      return publicState();
    },

    listIncidents: (limit = 20) => data.incidents.slice(0, limit),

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
          .forEach((sid) => delete data.sessions[sid]);
      }
      persist();
      return session;
    },
  };
}

/** Validates and normalises an SOS contact. Returns { value } or { error }. */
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
  return { value: { name, relation: relation || 'Family', phone, primary: Boolean(body?.primary) } };
}

export function validateProfile(body) {
  const name = String(body?.name ?? '').trim().slice(0, 60);
  return { value: { name } };
}
