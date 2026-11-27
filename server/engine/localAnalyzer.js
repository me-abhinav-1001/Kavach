/**
 * Deterministic analyzer: decides Prevention vs Emergency, scores scam playbooks,
 * and extracts 1930 slots. Also validates optional cloud (Sarvam) hints so that a
 * language model can only ADD verifiable facts — never invent a scam verdict.
 */
import {
  BANKS,
  CHANNELS,
  detectLanguage,
  extractEntities,
  hasCorrectionMarker,
  phraseRegex,
} from './hinglishParser.js';
import {
  GENERIC_LOSS_PATTERN,
  PLAYBOOK_IDS,
  SAFE_PATTERN,
  SUSPICIOUS_PATTERN,
  getPlaybook,
  scorePlaybooks,
} from './scamPlaybooks.js';

export const PLAYBOOK_MATCH_THRESHOLD = 4;
export const CRITICAL_THRESHOLD = 7;
export const GENERIC_SUSPICION_THRESHOLD = 3;

// Past-tense loss: money has already left the account.
const LOSS_PHRASES = [
  'kat gaye', 'kat gaya', 'kat gya', 'kat gye', 'kat liye', 'kat liya', 'kaat liye', 'kaat liya', 'kata tha', 'kate the', 'kat chuke',
  'chale gaye', 'chala gaya', 'chali gayi', 'nikal gaye', 'nikal gaya', 'nikal liye', 'nikal liya', 'bhej diya', 'bhej diye', 'bhej di',
  'transfer kar diya', 'transfer kar diye', 'transfer ho gaya', 'transfer ho gaye', 'pay kar diya', 'payment kar diya', 'de diya', 'de diye',
  'otp de diya', 'otp bata diya', 'pin daal diya', 'pin dal diya', 'debited', 'debit ho gaya', 'debit ho gaye', 'deducted', 'transferred',
  'lost money', 'lost my money', 'money is gone', 'money gone', 'i sent', 'i paid', 'already sent', 'already paid', 'maine bhej', 'maine pay',
  'loot liya', 'loot liye', 'lut gaya', 'lut gaye', 'lut liya', 'paisa gaya', 'paise gaye', 'paise chale', 'fraud ho gaya', 'fraud hua',
  'thag liya', 'thagi ho', 'scam ho gaya', 'khali ho gaya', 'khaali ho gaya', 'कट गए', 'कट गया', 'चले गए', 'भेज दिया', 'लूट लिया',
];
// Active call / message / question: money has not left yet.
const PREVENTION_PHRASES = [
  'call aaya', 'call aa raha', 'call aayi', 'phone aaya', 'message aaya', 'msg aaya', 'sms aaya', 'whatsapp aaya', 'link aaya',
  'bol rahe', 'bol raha', 'bol rahi', 'keh rahe', 'keh raha', 'maang rahe', 'maang raha', 'kya karoon', 'kya karu', 'kya karun',
  'doon kya', 'du kya', 'karoon kya', 'karu kya', 'bhejoon kya', 'sach hai kya', 'asli hai kya', 'kya yeh sach', 'should i', 'is this real',
  'is it safe', 'is this safe', 'asking me', 'they want', 'want me to', 'they are saying', 'telling me', 'received a call', 'got a call',
  'got a message', 'received a message', 'कॉल आया', 'क्या करूं',
];
// Explicit statements that money has NOT gone.
const NEGATED_LOSS_RE = /(?<![a-z])(?:abhi tak nahi|nahi bheja|nahi bheje|nahi kata|nahi kate|nahi diya|not sent|haven'?t sent|have not sent|did not send|didn'?t send|not paid|haven'?t paid)(?![a-z])/;

const compileAll = (phrases) => phrases.map((p) => ({ phrase: p, re: phraseRegex(p, '') }));
const LOSS_RES = compileAll(LOSS_PHRASES);
const PREVENTION_RES = compileAll(PREVENTION_PHRASES);

const matchAll = (normalized, compiled) => compiled.filter((c) => c.re.test(normalized)).map((c) => c.phrase);

/** Classifies the user's situation: has money already left, or is a scam in progress? */
export function classifyIntent(normalized) {
  const loss = matchAll(normalized, LOSS_RES);
  const prevention = matchAll(normalized, PREVENTION_RES);
  const negated = NEGATED_LOSS_RE.test(normalized);
  const intent = loss.length > 0 && !negated ? 'emergency_loss' : 'prevention';
  return { intent, evidence: { loss, prevention, negated } };
}

/** Picks the best-matching scam playbook and its risk level. */
export function detectScam(normalized) {
  const { ranked, generic } = scorePlaybooks(normalized);
  const top = ranked[0];
  if (top && top.score >= PLAYBOOK_MATCH_THRESHOLD) {
    const playbook = getPlaybook(top.id);
    return {
      id: top.id,
      title: playbook.title,
      titleHi: playbook.titleHi,
      riskLevel: top.score + generic.score >= CRITICAL_THRESHOLD ? 'CRITICAL' : 'HIGH',
      score: top.score,
      matchedSignals: [...new Set([...top.matched, ...generic.matched])],
      runnersUp: ranked.slice(1, 3).map((r) => ({ id: r.id, score: r.score })),
    };
  }
  const combined = generic.score + (top?.score ?? 0);
  if (generic.score >= GENERIC_SUSPICION_THRESHOLD || combined >= PLAYBOOK_MATCH_THRESHOLD + 1) {
    return {
      id: SUSPICIOUS_PATTERN.id,
      title: SUSPICIOUS_PATTERN.title,
      titleHi: SUSPICIOUS_PATTERN.titleHi,
      riskLevel: 'HIGH',
      score: combined,
      matchedSignals: [...new Set([...(top?.matched ?? []), ...generic.matched])],
      runnersUp: ranked.slice(0, 2).map((r) => ({ id: r.id, score: r.score })),
    };
  }
  return {
    id: SAFE_PATTERN.id,
    title: SAFE_PATTERN.title,
    titleHi: SAFE_PATTERN.titleHi,
    riskLevel: 'SAFE',
    score: combined,
    matchedSignals: [],
    runnersUp: ranked.slice(0, 2).map((r) => ({ id: r.id, score: r.score })),
  };
}

/**
 * Full deterministic analysis of a single utterance.
 * @param {string} transcript
 * @param {{ language?: string }} [opts]
 */
export function analyzeTranscript(transcript, { language = 'hi-IN' } = {}) {
  const { normalized, entities, correctionsApplied } = extractEntities(transcript);
  const { intent, evidence } = classifyIntent(normalized);
  return {
    normalized,
    detectedLanguage: detectLanguage(transcript, language),
    intent,
    intentEvidence: evidence,
    scam: detectScam(normalized),
    entities,
    correctionsApplied,
    hasCorrectionMarker: hasCorrectionMarker(normalized),
  };
}

// ---------------------------------------------------------------------------
// Cloud hint validation ("never hallucinate" guard)
// ---------------------------------------------------------------------------

const canonicalFrom = (list, raw) => {
  if (!raw || typeof raw !== 'string') return null;
  const lower = raw.toLowerCase();
  const exact = list.find((item) => item.value.toLowerCase() === lower);
  if (exact) return exact.value;
  const byAlias = list.find((item) => item.aliases.some((a) => typeof a === 'string' && lower.includes(a)));
  return byAlias?.value ?? null;
};

/**
 * Merges structured hints returned by a cloud LLM into the deterministic analysis.
 * Rules:
 *  - Entities fill only gaps the local parser left, and only if they validate
 *    (phone/UPI/UTR must literally appear in the transcript, banks/channels must be known).
 *  - A cloud scam pattern is accepted only when the local engine already sees
 *    supporting evidence for that same playbook. CRITICAL can only come from local scoring.
 *  - The cloud may escalate prevention → emergency (the safe direction), never the reverse.
 */
export function mergeCloudHints(analysis, hints) {
  if (!hints || typeof hints !== 'object') return { analysis, usedCloud: false };
  const merged = { ...analysis, entities: { ...analysis.entities }, correctionsApplied: [...analysis.correctionsApplied] };
  const digitsInTranscript = analysis.normalized.replace(/\D/g, '');
  const e = hints.entities ?? hints;

  if (merged.entities.amount === null && Number.isFinite(Number(e.amount))) {
    const amount = Math.round(Number(e.amount));
    if (amount > 0 && amount <= 1e9) merged.entities.amount = amount;
  }
  if (!merged.entities.bank) merged.entities.bank = canonicalFrom(BANKS, e.bank);
  if (!merged.entities.channel) merged.entities.channel = canonicalFrom(CHANNELS, e.channel);
  if (!merged.entities.suspectContact && typeof e.suspectContact === 'string') {
    const raw = e.suspectContact.trim().toLowerCase();
    const phone = raw.replace(/\D/g, '').slice(-10);
    if (/^[6-9]\d{9}$/.test(phone) && digitsInTranscript.includes(phone)) merged.entities.suspectContact = phone;
    else if (/^[a-z0-9._-]{2,}@[a-z][a-z0-9]{1,30}$/.test(raw) && analysis.normalized.includes(raw)) merged.entities.suspectContact = raw;
  }
  if (!merged.entities.utr && typeof e.utr === 'string') {
    const utr = e.utr.replace(/\D/g, '');
    if (/^\d{12}$/.test(utr) && digitsInTranscript.includes(utr)) merged.entities.utr = utr;
  }
  if (merged.entities.minutesAgo === null && Number.isFinite(Number(e.minutesAgo))) {
    const mins = Math.round(Number(e.minutesAgo));
    if (mins >= 0 && mins <= 60 * 24 * 30) {
      merged.entities.minutesAgo = mins;
      merged.entities.timeElapsed = mins <= 2 ? 'just now' : mins < 60 ? `${mins} minutes ago` : `about ${Math.round(mins / 6) / 10} hours ago`;
    }
  }

  // Scam pattern: only accept with local evidence for the same playbook.
  const cloudPattern = typeof hints.scamPattern === 'string' ? hints.scamPattern.toUpperCase() : null;
  if (cloudPattern && PLAYBOOK_IDS.includes(cloudPattern) && merged.scam.id !== cloudPattern) {
    const { ranked } = scorePlaybooks(analysis.normalized);
    const evidence = ranked.find((r) => r.id === cloudPattern);
    const localIsWeak = merged.scam.riskLevel !== 'CRITICAL';
    if (evidence && evidence.score >= 2 && localIsWeak) {
      const pb = getPlaybook(cloudPattern);
      merged.scam = {
        ...merged.scam,
        id: pb.id,
        title: pb.title,
        titleHi: pb.titleHi,
        riskLevel: 'HIGH',
        matchedSignals: [...new Set([...evidence.matched, ...merged.scam.matchedSignals])],
        source: 'cloud_validated',
      };
    }
  }
  if (hints.flow === 'emergency_loss' && merged.intent === 'prevention' && !merged.intentEvidence.negated) {
    merged.intent = 'emergency_loss';
  }
  return { analysis: merged, usedCloud: true };
}

export { GENERIC_LOSS_PATTERN, SAFE_PATTERN, SUSPICIOUS_PATTERN };
