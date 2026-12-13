/**
 * Embedded JSON store — no external database, so the single container never waits on one.
 *
 * Data is kept in separate SPACES, one per device. A browser creates a random device key the
 * first time it opens Kavach and sends it with every request (X-Kavach-Device), so on a shared
 * live link each visitor has their own profile, up to three SOS contacts (one primary),
 * incident history and conversations, and never sees anyone else's. Requests without a key
 * use the "default" space (single-user installs, scripts, tests).
 *
 * A fresh space starts EMPTY; demo data can be loaded into it on request and cleared again.
 * Writes are atomic (temp file + rename), so a crash mid-write can never corrupt the store.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const MAX_CONTACTS = 3;
const MAX_INCIDENTS = 50;
const MAX_SESSIONS = 30;
const MAX_SPACES = 2000; // least recently used spaces are removed beyond this
const DAY_MS = 24 * 60 * 60 * 1000;
const STORE_VERSION = 3;
export const DEFAULT_SPACE = 'default';

/** A device key is a random ID made by the browser (crypto.randomUUID). */
export const isDeviceKey = (key) => typeof key === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(key);

export const emptyData = () => ({ demo: false, profile: { name: '', preferredLanguage: null }, contacts: [], incidents: [], sessions: {} });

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

/** Normalises one space (and upgrades the old single `familyContact` to the contacts list). */
function normaliseSpace(parsed) {
  const data = { ...emptyData(), ...parsed };
  if (!Array.isArray(data.contacts)) data.contacts = [];
  if (parsed.familyContact && data.contacts.length === 0) {
    data.contacts = [{ id: randomUUID(), ...parsed.familyContact, primary: true }];
  }
  delete data.familyContact;
  delete data.version;
  data.profile = { name: '', preferredLanguage: null, ...(data.profile ?? {}) };
  if (!Array.isArray(data.incidents)) data.incidents = [];
  if (!data.sessions || typeof data.sessions !== 'object') data.sessions = {};
  return data;
}

/** v1/v2 files held one user at the top level; they become the default space. */
/** Accounts (optional sign-in): users by id, a phone index, hashed sign-in tokens, family invites. */
export const emptyAccounts = () => ({ users: {}, phones: {}, tokens: {}, invites: {} });
const normaliseAccounts = (a) => ({ ...emptyAccounts(), ...(a && typeof a === 'object' ? a : {}) });

function migrate(parsed) {
  if (parsed.version === STORE_VERSION && parsed.spaces && typeof parsed.spaces === 'object') {
    return {
      version: STORE_VERSION,
      spaces: Object.fromEntries(Object.entries(parsed.spaces).map(([k, v]) => [k, normaliseSpace(v ?? {})])),
      accounts: normaliseAccounts(parsed.accounts),
    };
  }
  return { version: STORE_VERSION, spaces: { [DEFAULT_SPACE]: normaliseSpace(parsed) }, accounts: emptyAccounts() };
}

const ensureOnePrimary = (contacts) => {
  if (contacts.length && !contacts.some((c) => c.primary)) contacts[0].primary = true;
  return contacts;
};

/**
 * @param {{ filePath: string, demo?: boolean, onPersist?: (root: object) => void, onIncident?: (spaceKey: string, incident: object) => void }} opts
 *   onPersist: called after every write (e.g. mirror to Postgres); onIncident: a case was saved (live family alerts).
 */
export function createStore({ filePath, demo = false, onPersist, onIncident } = {}) {
  if (!filePath) throw new Error('createStore requires a filePath');
  let root;

  // If the disk is read-only or full, keep serving from memory (and say so once) — a scared
  // senior must never get an error page because a file could not be written.
  let warned = false;
  const persist = () => {
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(root));
      fs.renameSync(tmp, filePath);
    } catch (err) {
      if (!warned) console.warn(`[store] cannot write ${filePath} (${err.code ?? err.message}); keeping data in memory only`);
      warned = true;
    }
    try {
      onPersist?.(root);
    } catch {
      /* the mirror is best-effort; the file is the source of truth while running */
    }
  };

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') throw new Error('invalid store');
    root = migrate(parsed);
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
    root = { version: STORE_VERSION, spaces: demo ? { [DEFAULT_SPACE]: buildDemoData() } : {}, accounts: emptyAccounts() };
    persist();
  }

  const incidentHandlers = []; // live family alerts subscribe here
  const ownedSpaces = () => new Set(Object.values(root.accounts.users).map((u) => u.spaceKey));
  /** Reads never create a space; the first write does (and evicts the least recently used). */
  const read = (key) => root.spaces[key] ?? emptyData();
  const write = (key, mutate) => {
    if (!root.spaces[key]) {
      root.spaces[key] = emptyData();
      const keys = Object.keys(root.spaces);
      if (keys.length > MAX_SPACES) {
        keys
          .filter((k) => k !== key && k !== DEFAULT_SPACE && !ownedSpaces().has(k)) // signed-in users' spaces are never evicted
          .sort((a, b) => String(root.spaces[a].lastSeen ?? '').localeCompare(String(root.spaces[b].lastSeen ?? '')))
          .slice(0, keys.length - MAX_SPACES)
          .forEach((k) => delete root.spaces[k]);
      }
    }
    const space = root.spaces[key];
    space.lastSeen = new Date().toISOString();
    const result = mutate(space);
    persist();
    return result;
  };

  function spaceApi(key) {
    const publicState = () => {
      const data = read(key);
      return {
        profile: data.profile,
        contacts: data.contacts,
        familyContact: data.contacts.find((c) => c.primary) ?? null,
        incidents: data.incidents.slice(0, 20),
        demo: data.demo,
        setupComplete: data.contacts.length > 0,
      };
    };
    return {
      filePath,
      space: key,
      getState: publicState,
      getProfile: () => read(key).profile,
      getContacts: () => read(key).contacts,
      /** The primary SOS contact (or null). */
      getFamilyContact: () => read(key).contacts.find((c) => c.primary) ?? null,

      setProfile: (profile) =>
        write(key, (data) => {
          data.profile = { ...data.profile, ...profile };
          return data.profile;
        }),

      addContact(contact) {
        if (read(key).contacts.length >= MAX_CONTACTS) throw Object.assign(new Error(`You can save up to ${MAX_CONTACTS} SOS contacts`), { status: 400 });
        return write(key, (data) => {
          const entry = { id: randomUUID(), name: contact.name, relation: contact.relation, phone: contact.phone, primary: data.contacts.length === 0 || Boolean(contact.primary) };
          if (entry.primary) data.contacts.forEach((c) => (c.primary = false));
          data.contacts.push(entry);
          return entry;
        });
      },

      updateContact(id, patch) {
        if (!read(key).contacts.some((c) => c.id === id)) return null;
        return write(key, (data) => {
          const contact = data.contacts.find((c) => c.id === id);
          Object.assign(contact, { name: patch.name, relation: patch.relation, phone: patch.phone });
          if (patch.primary) data.contacts.forEach((c) => (c.primary = c.id === id));
          return contact;
        });
      },

      removeContact(id) {
        if (!read(key).contacts.some((c) => c.id === id)) return false;
        return write(key, (data) => {
          data.contacts = ensureOnePrimary(data.contacts.filter((c) => c.id !== id));
          return true;
        });
      },

      /** Backwards-compatible: replaces the primary contact. */
      setFamilyContact: (contact) =>
        write(key, (data) => {
          const primary = data.contacts.find((c) => c.primary);
          if (primary) Object.assign(primary, { name: contact.name, relation: contact.relation, phone: contact.phone });
          else data.contacts.unshift({ id: randomUUID(), ...contact, primary: true });
          return data.contacts.find((c) => c.primary);
        }),

      /** Loads the sample family and cases (keeps any real incidents the user already has). */
      loadDemoData() {
        write(key, (data) => {
          const sample = buildDemoData();
          const realIncidents = data.incidents.filter((i) => !i.demo);
          Object.assign(data, { ...sample, incidents: [...realIncidents, ...sample.incidents], sessions: data.sessions });
        });
        return publicState();
      },

      /** Removes everything in this space: profile, contacts, incidents and sessions. */
      reset() {
        if (root.spaces[key]) {
          delete root.spaces[key];
          persist();
        }
        return publicState();
      },

      listIncidents: (limit = 20) => read(key).incidents.slice(0, limit),

      upsertIncident: (incident) =>
        write(key, (data) => {
          const idx = data.incidents.findIndex((i) => i.id === incident.id);
          if (idx >= 0) data.incidents[idx] = { ...data.incidents[idx], ...incident, updatedAt: new Date().toISOString() };
          else data.incidents.unshift(incident);
          data.incidents = data.incidents.slice(0, MAX_INCIDENTS);
          try {
            const saved = data.incidents.find((i) => i.id === incident.id);
            onIncident?.(key, saved);
            for (const h of incidentHandlers) h(key, saved);
          } catch {
            /* live alerts are best-effort */
          }
          return incident;
        }),

      getSession: (id) => {
        const all = read(key).sessions;
        return typeof id === 'string' && Object.hasOwn(all, id) ? structuredClone(all[id]) : null;
      },

      /** The most recently updated conversation in this space (WhatsApp resumes it). */
      latestSession: () => {
        const all = Object.values(read(key).sessions);
        if (!all.length) return null;
        return structuredClone(all.reduce((a, b) => (String(a.updatedAt) >= String(b.updatedAt) ? a : b)));
      },

      saveSession: (session) =>
        write(key, (data) => {
          data.sessions[session.id] = session;
          const ids = Object.keys(data.sessions);
          if (ids.length > MAX_SESSIONS) {
            ids
              .sort((a, b) => String(data.sessions[a].updatedAt).localeCompare(String(data.sessions[b].updatedAt)))
              .slice(0, ids.length - MAX_SESSIONS)
              .forEach((sid) => delete data.sessions[sid]);
          }
          return session;
        }),
    };
  }

  const defaultSpace = spaceApi(DEFAULT_SPACE);
  const spaces = new Map([[DEFAULT_SPACE, defaultSpace]]);
  return {
    ...defaultSpace,
    /** The store for one device's private space ("default" when the key is missing or malformed). */
    forDevice(deviceKey) {
      const key = isDeviceKey(deviceKey) ? deviceKey : DEFAULT_SPACE;
      if (!spaces.has(key)) {
        spaces.set(key, spaceApi(key));
        if (spaces.size > MAX_SPACES) {
          const oldest = [...spaces.keys()].find((k) => k !== DEFAULT_SPACE);
          spaces.delete(oldest);
        }
      }
      return spaces.get(key);
    },
    spaceCount: () => Object.keys(root.spaces).length,
    /** When a space was last used (for the family dashboard). */
    lastSeen: (key) => root.spaces[key]?.lastSeen ?? null,
    onIncidentHandlers: incidentHandlers,
    accounts: accountsApi(),
  };

  // -------------------------------------------------------------------------
  // Accounts — all writes persist like everything else (file, and the optional Postgres mirror).
  // -------------------------------------------------------------------------
  function accountsApi() {
    const A = () => root.accounts;
    const save = (fn) => {
      const out = fn(A());
      persist();
      return out;
    };
    return {
      getUser: (id) => (id ? A().users[id] ?? null : null),
      getUserByPhone: (phone) => A().users[A().phones[phone]] ?? null,
      createUser: (user) =>
        save((a) => {
          a.users[user.id] = { watching: [], family: [], name: '', createdAt: new Date().toISOString(), ...user };
          a.phones[user.phone] = user.id;
          return a.users[user.id];
        }),
      updateUser: (id, patch) =>
        save((a) => {
          if (!a.users[id]) return null;
          a.users[id] = { ...a.users[id], ...patch };
          return a.users[id];
        }),
      saveToken: (hash, userId) => save((a) => (a.tokens[hash] = { userId, createdAt: new Date().toISOString() })),
      getToken: (hash) => A().tokens[hash] ?? null,
      deleteToken: (hash) => save((a) => delete a.tokens[hash]),
      saveInvite: (code, invite) => save((a) => (a.invites[code] = invite)),
      getInvite: (code) => A().invites[code] ?? null,
      deleteInvite: (code) => save((a) => delete a.invites[code]),
      /** Links a family member (watcher) to a senior. Idempotent. */
      link: (seniorId, watcherId) =>
        save((a) => {
          const senior = a.users[seniorId];
          const watcher = a.users[watcherId];
          if (!senior || !watcher || seniorId === watcherId) return false;
          senior.family = [...new Set([...(senior.family ?? []), watcherId])];
          watcher.watching = [...new Set([...(watcher.watching ?? []), seniorId])];
          return true;
        }),
      unlink: (seniorId, watcherId) =>
        save((a) => {
          if (a.users[seniorId]) a.users[seniorId].family = (a.users[seniorId].family ?? []).filter((x) => x !== watcherId);
          if (a.users[watcherId]) a.users[watcherId].watching = (a.users[watcherId].watching ?? []).filter((x) => x !== seniorId);
          return true;
        }),
      /** Users whose private space is `spaceKey` (the senior behind a device or account). */
      usersOfSpace: (spaceKey) => Object.values(A().users).filter((u) => u.spaceKey === spaceKey),
    };
  }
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
