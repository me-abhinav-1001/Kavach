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
  normalizeText,
  phraseRegex,
} from './hinglishParser.js';
import {
  CAUTION_PATTERN,
  GENUINE_PATTERN,
  GENERIC_LOSS_PATTERN,
  PLAYBOOK_IDS,
  SAFE_PATTERN,
  SUSPICIOUS_PATTERN,
  getPlaybook,
  patternForRules,
  scorePlaybooks,
} from './scamPlaybooks.js';
import { HARD_RULES, assessRisk, levelRank, maxLevel } from './riskEngine.js';

/** Minimum trigger score for naming a scam type. */
export const PLAYBOOK_MATCH_THRESHOLD = 4;
/** Trigger weight of an unmistakable signature phrase ("digital arrest", "KBC lottery", "AnyDesk"). */
export const SIGNATURE_WEIGHT = 5;

// Past-tense loss. STRONG phrases mean money left the account on their own ("kat gaye",
// "debited", "loot liya"). WEAK phrases ("bhej diya", "I paid") are also how people describe
// ordinary payments to family, so they count only when there is fraud context.
const STRONG_LOSS_PHRASES = [
  'kat gaye', 'kat gaya', 'kat gya', 'kat gye', 'kat liye', 'kat liya', 'kaat liye', 'kaat liya', 'kata tha', 'kate the', 'kat chuke',
  'chale gaye', 'chala gaya', 'chali gayi', 'nikal gaye', 'nikal gaya', 'nikal liye', 'nikal liya', 'otp de diya', 'otp bata diya',
  'pin daal diya', 'pin dal diya', 'debited', 'debit ho gaya', 'debit ho gaye', 'deducted', 'lost money', 'lost my money',
  'money is gone', 'money gone', 'loot liya', 'loot liye', 'lut gaya', 'lut gaye', 'lut liya', 'paisa gaya', 'paise gaye',
  'paise chale', 'fraud ho gaya', 'fraud hua', 'thag liya', 'thagi ho', 'scam ho gaya', 'khali ho gaya', 'khaali ho gaya',
  'is missing', 'missing from my account', 'gave my otp', 'gave the otp', 'shared my otp', 'shared the otp', 'gayab ho gaye',
  'gayab ho gaya', 'withdrawn from my account', 'stole my money', 'took my money', 'nikal liye', 'nikaal liye',
  'कट गए', 'कट गया', 'चले गए', 'लूट लिया',
  'got scammed', 'was scammed', 'been scammed', 'got cheated', 'was cheated', 'been cheated', 'was debited', 'got debited',
  'were deducted', 'taken from my account', 'gone from my account', 'account was hacked', 'account got hacked', 'lost all my money',
  'lost my savings',
];
// "I lost 25,000 rupees", "we have lost ₹40,000", "my mother lost 12k" — "lost" followed by an amount.
const LOST_AMOUNT_RE = /(?<![a-z])lost\s+(?:(?:rs\.?|inr|₹)\s*\d|\d[\d,.]*\s*(?:k\b|lakh|thousand|rupees|rs\b)|\d{1,3},\d|\d{4,})/;
// Someone else took it, or the debit already happened: "someone withdrew 40,000 from my SBI account",
// "they stole 3000 rupees from PhonePe", "a debit of 15,000 has already occurred". Not "I withdrew…".
const THEFT_RE = new RegExp(
  [
    String.raw`(?<![a-z])(?:someone|somebody|they|he|she|scammers?|fraudsters?|thie(?:f|ves)|hackers?)\s+(?:has\s+|have\s+|had\s+)?(?:\S+ly\s+)?(?:withdrew|withdrawn|stole|stolen|took|taken|debited|siphoned|transferred)\s+(?:\S+\s+){0,6}?(?:from(?!\s+(?:your|you|his|her|their)(?![a-z]))|without)(?![a-z])`,
    String.raw`(?<![a-z])(?<!(?:^|\s)(?:i|we)\s)(?:has|have|was|were|been)\s+(?:withdrawn|stolen|debited|siphoned)\s+(?:\S+\s+){0,4}?from\s+(?:my|our)(?![a-z])`,
    String.raw`(?<![a-z])(?:debit|deduction|withdrawal)\s+of\s+(?:rs\.?\s*|₹\s*)?\d[\d,.]*\s+(?:\S+\s+){0,2}?(?:has\s+already|already|from\s+my|in\s+my|occurred|happened|has\s+been\s+done|was\s+done|took\s+place)(?![a-z])`,
    // "the link transferred my money from my account", "they took all my money"
    String.raw`(?<![a-z])(?<!(?:^|\s)(?:i|we)\s)(?:transferred|withdrew|stole|took|taken|siphoned)\s+(?:all\s+)?(?:my|our)\s+(?:money|savings|paise|rupees)(?![a-z])`,
    String.raw`(?<![a-z])(?:withdrew|withdrawn|debited|took|taken)\s+(?:\S+\s+){0,5}?without\s+my\s+(?:consent|permission|knowledge)(?![a-z])`,
  ].join('|'),
);
const WEAK_LOSS_PHRASES = [
  'bhej diya', 'bhej diye', 'bhej di', 'transfer kar diya', 'transfer kar diye', 'transfer ho gaya', 'transfer ho gaye',
  'pay kar diya', 'payment kar diya', 'de diya', 'de diye', 'transferred', 'i sent', 'i paid', 'already sent', 'already paid',
  'maine bhej', 'maine pay', 'भेज दिया',
];
const FRAUD_CONTEXT = [
  'fraud', 'scam', 'dhokha', 'dhoka', 'thag', 'cheat', 'cheated', 'fake', 'nakli', 'galti se', 'wapas nahi', 'samajh aaya',
  'phas gaya', 'phas gayi', 'phans gaya', 'by mistake', 'fraudster', 'scammer',
];
// Active call / message / question: money has not left yet.
const PREVENTION_PHRASES = [
  'call aaya', 'call aa raha', 'call aayi', 'phone aaya', 'message aaya', 'msg aaya', 'sms aaya', 'whatsapp aaya', 'link aaya',
  'bol rahe', 'bol raha', 'bol rahi', 'keh rahe', 'keh raha', 'maang rahe', 'maang raha', 'kya karoon', 'kya karu', 'kya karun',
  'doon kya', 'du kya', 'karoon kya', 'karu kya', 'bhejoon kya', 'sach hai kya', 'asli hai kya', 'kya yeh sach', 'should i', 'is this real',
  'is it safe', 'is this safe', 'asking me', 'they want', 'want me to', 'they are saying', 'telling me', 'received a call', 'got a call',
  'got a message', 'received a message', 'कॉल आया', 'क्या करूं',
];
const REPORTED_FRAUD_RE = /(?<![a-z])(?:jisse|jis\s+se|jisme|jis\s+mein|jiske\s+zariye|usse|isse|uss\s+se|is\s+se)\s+(?:\S+\s+){0,2}fraud\s+(?:hua|ho\s+gaya)(?![a-z])/;
// Explicit statements that money has NOT gone.
const NEGATED_LOSS_RE = /(?<![a-z])(?:abhi tak nahi|nahi bheja|nahi bheje|nahi kata|nahi kate|nahi diya|not sent|haven'?t sent|have not sent|did not send|didn'?t send|not paid|haven'?t paid)(?![a-z])/;

const compileAll = (phrases) => phrases.map((p) => ({ phrase: p, re: phraseRegex(p, '') }));
const STRONG_LOSS_RES = compileAll(STRONG_LOSS_PHRASES);
const WEAK_LOSS_RES = compileAll(WEAK_LOSS_PHRASES);
const FRAUD_CONTEXT_RES = compileAll(FRAUD_CONTEXT);
const PREVENTION_RES = compileAll(PREVENTION_PHRASES);

const matchAll = (normalized, compiled) => compiled.filter((c) => c.re.test(normalized)).map((c) => c.phrase);

/**
 * Classifies the user's situation: has money already left, or is a scam in progress?
 * @param {string} normalized
 * @param {{ riskLevel?: string, playbookId?: string|null, categories?: string[] }} [scamContext] from detectScam()
 */
// Debits that have not happened yet ("a deposit will be deducted", "to be transferred") are not a loss.
const FUTURE_DEBIT_RE = /(?<![a-z])(?:will|would|shall|to|going\s+to|may|might)\s+(?:be|get)\s+(?:deducted|debited|transferred|withdrawn)(?![a-z])/g;

export function classifyIntent(text, scamContext = {}) {
  const normalized = text.replace(FUTURE_DEBIT_RE, ' ');
  // "aapke naam pe SIM nikla jisse fraud hua" is the caller's story, not the senior's loss.
  const strong = matchAll(normalized, STRONG_LOSS_RES).filter(
    (p) => !(/^fraud (?:hua|ho gaya)$/.test(p) && REPORTED_FRAUD_RE.test(normalized)),
  );
  if (LOST_AMOUNT_RE.test(normalized)) strong.push('lost <amount>');
  if (THEFT_RE.test(normalized)) strong.push('taken from the account');
  const weak = matchAll(normalized, WEAK_LOSS_RES);
  const fraudWords = matchAll(normalized, FRAUD_CONTEXT_RES);
  const prevention = matchAll(normalized, PREVENTION_RES);
  const negated = NEGATED_LOSS_RE.test(normalized);
  // Fraud context comes from actual warning signs or fraud words, not from the topic
  // ("I paid the electricity bill on the official app" is not a loss).
  const fraudContext =
    fraudWords.length > 0 ||
    ['CAUTION', 'HIGH', 'CRITICAL'].includes(scamContext.riskLevel) ||
    Boolean(scamContext.playbookId && scamContext.categories?.length); // e.g. "army officer buyer on OLX"
  const loss = [...strong, ...(fraudContext ? weak : [])];
  const intent = loss.length > 0 && !negated ? 'emergency_loss' : 'prevention';
  return { intent, evidence: { loss, weakLossIgnored: fraudContext ? [] : weak, fraudWords, prevention, negated } };
}

// What the victim says they DID decides the bank-email framing (see packetBuilder).
const DECEIVED_PHRASES = [
  'maine bhej', 'maine transfer', 'maine pay', 'maine scan', 'scan kiya', 'scan kar diya', 'bhej diya', 'bhej diye',
  'transfer kar diya', 'pay kar diya', 'de diya', 'otp de diya', 'otp bata diya', 'otp le liya', 'pin daal diya', 'pin dal diya',
  'pin daala', 'install kiya', 'install kar diya', 'link par click kiya', 'link pe click kiya', 'click kiya', 'i sent', 'i paid',
  'i transferred', 'i scanned', 'i clicked', 'i installed', 'i shared', 'gave my otp', 'gave the otp', 'shared my otp',
  'entered my pin', 'already sent', 'already paid',
];
const UNAUTHORISED_PHRASES = [
  'maine kuch nahi kiya', 'maine koi otp nahi', 'otp nahi diya', 'otp share nahi', 'bina bataye', 'apne aap kat',
  'i did not share', "i didn't share", 'i did not do anything', "i didn't do anything", 'without my knowledge', 'without otp',
];
const DECEIVED_RES = compileAll(DECEIVED_PHRASES);
const UNAUTHORISED_RES = compileAll(UNAUTHORISED_PHRASES);

/**
 * Was the money taken without the victim's action ("unauthorised"), or were they tricked
 * into paying / sharing an OTP ("deceived")? Unknown stays "unclear" — we never guess.
 */
export function classifyTransactionNature(texts) {
  const normalized = texts.map((t) => normalizeText(t)).join(' . ');
  if (matchAll(normalized, UNAUTHORISED_RES).length) return 'unauthorised';
  if (matchAll(normalized, DECEIVED_RES).length) return 'deceived';
  return 'unclear';
}

/**
 * Two questions, answered separately:
 *  - HOW DANGEROUS is this?  → riskEngine (signal categories + hard rules with sources)
 *  - WHICH SCAM is it?       → playbook triggers, used to name the scam and pick the advice
 * A playbook's signature phrase (weight 5, e.g. "digital arrest", "KBC lottery") is enough
 * on its own to lift the level to HIGH; CRITICAL only ever comes from the risk engine.
 */
export function detectScam(normalized) {
  const risk = assessRisk(normalized);
  const { ranked } = scorePlaybooks(normalized);
  const top = ranked[0];
  const playbook = top && top.score >= PLAYBOOK_MATCH_THRESHOLD ? getPlaybook(top.id) : null;
  // A signature phrase ("KYC update") at a bank branch the senior visited is a reason to double-check, not an alarm.
  const signatureFloor = playbook && top.maxWeight >= SIGNATURE_WEIGHT ? (risk.genuine ? 'CAUTION' : 'HIGH') : 'SAFE';
  const riskLevel = maxLevel(risk.level, signatureFloor);

  let pattern;
  if (riskLevel === 'SAFE') pattern = SAFE_PATTERN;
  else if (riskLevel === 'CAUTION') pattern = risk.genuine && !risk.rulesFired.length ? GENUINE_PATTERN : CAUTION_PATTERN;
  else pattern = playbook ?? patternForRules(risk.rulesFired.map((r) => r.id)) ?? SUSPICIOUS_PATTERN;

  const reasons = [...risk.reasons];
  if (signatureFloor === 'HIGH' && levelRank(risk.level) < levelRank('HIGH')) {
    reasons.unshift({ id: `SIGNATURE_${playbook.id}`, hi: `Yeh "${playbook.titleHi}" ka jaana-pehchaana tareeka hai`, en: `Matches the known "${playbook.title}" pattern` });
  }

  return {
    id: pattern.id,
    title: pattern.title,
    titleHi: pattern.titleHi,
    riskLevel,
    riskBasis: signatureFloor === 'HIGH' && risk.level !== riskLevel ? `signature phrase of ${playbook.id}` : risk.basis,
    playbookId: playbook?.id ?? null,
    playbookScore: top?.score ?? 0,
    score: top?.score ?? 0,
    categories: risk.categories,
    rulesFired: risk.rulesFired.map((r) => r.id),
    reasons,
    matchedSignals: [...new Set([...(top?.matched ?? []), ...risk.signals.map((sg) => sg.phrase)])],
    runnersUp: ranked.slice(playbook ? 1 : 0, 3).map((r) => ({ id: r.id, score: r.score })),
    genuine: risk.genuine ?? null,
    links: risk.links ?? null,
  };
}

/**
 * Full deterministic analysis of a single utterance.
 * @param {string} transcript
 * @param {{ language?: string }} [opts]
 */
export function analyzeTranscript(transcript, { language = 'hi-IN' } = {}) {
  const { normalized, entities, correctionsApplied } = extractEntities(transcript);
  const scam = detectScam(normalized);
  const { intent, evidence } = classifyIntent(normalized, scam);
  return {
    normalized,
    detectedLanguage: detectLanguage(transcript, language),
    intent,
    intentEvidence: evidence,
    scam,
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
    // A vague "abhi" read as "0 minutes ago" would start the Golden-Hour clock at a full 60 min
    // when the money may have left 40 minutes earlier, so "just now" from a model is not accepted:
    // Kavach asks instead. Specific times ("15 minutes", "2 hours") are.
    if (mins > 2 && mins <= 60 * 24 * 30) {
      merged.entities.minutesAgo = mins;
      merged.entities.timeElapsed = mins <= 2 ? 'just now' : mins < 60 ? `${mins} minutes ago` : `about ${Math.round(mins / 6) / 10} hours ago`;
    }
  }

  // Scam pattern: only accept with local evidence for the same playbook.
  const cloudPattern = typeof hints.scamPattern === 'string' ? hints.scamPattern.toUpperCase() : null;
  if (cloudPattern && PLAYBOOK_IDS.includes(cloudPattern) && merged.scam.playbookId !== cloudPattern) {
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
        playbookId: pb.id,
        playbookScore: evidence.score,
        // The cloud may raise caution to HIGH with local evidence; it can never create CRITICAL.
        riskLevel: maxLevel(merged.scam.riskLevel, 'HIGH'),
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

export { CAUTION_PATTERN, GENERIC_LOSS_PATTERN, GENUINE_PATTERN, SAFE_PATTERN, SUSPICIOUS_PATTERN };

// ---------------------------------------------------------------------------
// AI second opinion ("verified evidence only, never lower")
// ---------------------------------------------------------------------------

/** Lower-cased, romanised, punctuation-free form used to check that a quote really occurs. */
const flatten = (s) =>
  normalizeText(s)
    .replace(/[^\p{L}\p{N}@₹ ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Merges a structured AI assessment (see adapters/aiReviewer.js) into the rule-based analysis.
 *
 * Policy — the AI can make Kavach MORE careful, never less:
 *  1. Only evidence quotes that literally occur in the transcript count ("verified").
 *  2. With verified evidence the AI may raise the level; CRITICAL additionally needs one of
 *     Kavach's named hard rules (each backed by RBI / I4C guidance).
 *  3. It never lowers a level, and never moves a money-lost session back to prevention.
 *  4. It may name the scam type and fill missing facts; facts are validated as in mergeCloudHints.
 *
 * @param {object} analysis  output of analyzeTranscript()
 * @param {object|null} ai   AiAssessment
 * @param {{ provider?: string, model?: string }} [meta]
 * @param {{ extraTexts?: string[] }} [opts] other forms of the same utterance (e.g. the original
 *        Tamil words when the rules analysed an English translation) that quotes may come from
 */
export function mergeAiAssessment(analysis, ai, meta = {}, { extraTexts = [], aiOnly = false } = {}) {
  if (!ai || typeof ai !== 'object') return { analysis, usedAi: false, aiEffect: 'none' };
  if (aiOnly) return aiOnlyVerdict(analysis, ai, meta, extraTexts);
  const { analysis: withFacts } = mergeCloudHints(analysis, { entities: ai.entities ?? {} });
  const merged = { ...withFacts, scam: { ...withFacts.scam, reasons: [...(withFacts.scam.reasons ?? [])] } };

  const sources = [analysis.normalized, ...extraTexts].map(flatten);
  const verified = [...new Set((ai.evidence ?? []).map((q) => String(q)).filter((q) => {
    const f = flatten(q);
    return f.length >= 3 && sources.some((src) => src.includes(f));
  }))];

  const ruleLevel = merged.scam.riskLevel;
  let aiLevel = verified.length ? ai.riskLevel : 'SAFE';
  if (aiLevel === 'CRITICAL' && (!ai.hardRule || ai.hardRule === 'NONE')) aiLevel = 'HIGH';
  // Rules found a genuine context (in person / official channel): the AI may ask for a double-check
  // (CAUTION) but needs one of the official hard rules to call it a scam.
  const genuine = merged.scam.genuine && (!ai.hardRule || ai.hardRule === 'NONE' || merged.scam.genuine.exempt?.includes(ai.hardRule));
  const cappedByGenuine = genuine && levelRank(aiLevel) > levelRank('CAUTION');
  if (cappedByGenuine) aiLevel = 'CAUTION';
  const finalLevel = maxLevel(ruleLevel, aiLevel);
  let aiEffect = 'agreed';

  // Scam type: the AI may name it when the rules could not.
  if (!merged.scam.playbookId && verified.length && PLAYBOOK_IDS.includes(ai.scamPattern)) {
    merged.scam.playbookId = ai.scamPattern;
    merged.scam.playbookScore = merged.scam.playbookScore ?? 0;
  }

  if (finalLevel !== ruleLevel) {
    aiEffect = 'raised';
    const pattern =
      finalLevel === 'CAUTION'
        ? (merged.scam.genuine ? GENUINE_PATTERN : CAUTION_PATTERN)
        : merged.scam.playbookId
          ? getPlaybook(merged.scam.playbookId)
          : patternForRules([ai.hardRule, ...(merged.scam.rulesFired ?? [])]) ?? SUSPICIOUS_PATTERN;
    Object.assign(merged.scam, {
      id: pattern.id,
      title: pattern.title,
      titleHi: pattern.titleHi,
      riskLevel: finalLevel,
      riskBasis: `AI review (${meta.provider ?? 'ai'}) raised ${ruleLevel} → ${finalLevel} with quoted evidence`,
      raisedBy: 'ai',
    });
    if (ai.hardRule && ai.hardRule !== 'NONE' && !genuine && !merged.scam.rulesFired?.includes(ai.hardRule)) {
      merged.scam.rulesFired = [...(merged.scam.rulesFired ?? []), ai.hardRule];
    }
  } else if (levelRank(ai.riskLevel) < levelRank(ruleLevel)) {
    aiEffect = 'ignored-lower'; // the AI thought it was less serious; rules win
  }

  // A reason arguing "scam" would contradict the double-check verdict the AI was capped to.
  if (verified.length && levelRank(aiLevel) >= levelRank('CAUTION') && !cappedByGenuine) {
    const rule = HARD_RULES.find((r) => r.id === ai.hardRule);
    merged.scam.reasons.push({
      id: 'AI_REVIEW',
      hi: ai.reasonHi,
      en: ai.reasonEn,
      evidence: verified.slice(0, 3),
      ...(rule ? { source: rule.source } : {}),
      by: meta.model ?? meta.provider ?? 'ai',
    });
  }

  // Flow: may escalate to money-lost with evidence; never de-escalates.
  if (ai.flow === 'emergency_loss' && merged.intent === 'prevention' && verified.length && !merged.intentEvidence.negated) {
    merged.intent = 'emergency_loss';
  }

  return { analysis: merged, usedAi: true, aiEffect, verifiedEvidence: verified };
}

/**
 * "AI only" mode (an opt-in setting): the AI's assessment IS the verdict; the rule engine's level,
 * hard rules and genuine-context checks are not used. Kept from the normal path: quotes must occur
 * in the transcript (no quote → at most CAUTION, never a confident verdict on nothing), CRITICAL
 * still needs a named hard rule, and a money-lost case is never moved back to prevention. Facts
 * for the 1930 packet still come from Kavach's parser, validated as usual.
 */
function aiOnlyVerdict(analysis, ai, meta, extraTexts) {
  const { analysis: withFacts } = mergeCloudHints(analysis, { entities: ai.entities ?? {} });
  const sources = [analysis.normalized, ...extraTexts].map(flatten);
  const verified = [...new Set((ai.evidence ?? []).map((q) => String(q)).filter((q) => {
    const f = flatten(q);
    return f.length >= 3 && sources.some((src) => src.includes(f));
  }))];
  const ruleLevel = withFacts.scam.riskLevel;
  let level = ai.riskLevel;
  if (level !== 'SAFE' && !verified.length) level = 'CAUTION';
  if (level === 'CRITICAL' && (!ai.hardRule || ai.hardRule === 'NONE')) level = 'HIGH';
  const playbookId = PLAYBOOK_IDS.includes(ai.scamPattern) && levelRank(level) >= levelRank('HIGH') ? ai.scamPattern : null;
  const pattern =
    level === 'SAFE' ? SAFE_PATTERN
      : level === 'CAUTION' ? CAUTION_PATTERN
        : playbookId ? getPlaybook(playbookId)
          : patternForRules([ai.hardRule]) ?? SUSPICIOUS_PATTERN;
  const rule = HARD_RULES.find((r) => r.id === ai.hardRule);
  const reasons = level !== 'SAFE' && (ai.reasonEn || ai.reasonHi)
    ? [{ id: 'AI_REVIEW', hi: ai.reasonHi, en: ai.reasonEn, evidence: verified.slice(0, 3), ...(rule ? { source: rule.source } : {}), by: meta.model ?? meta.provider ?? 'ai' }]
    : [];
  const merged = {
    ...withFacts,
    scam: {
      ...withFacts.scam,
      id: pattern.id,
      title: pattern.title,
      titleHi: pattern.titleHi,
      riskLevel: level,
      riskBasis: `AI only (${meta.provider ?? 'ai'}): ${level}${rule && level === 'CRITICAL' ? ` — ${rule.id}` : ''}; Kavach's rules said ${ruleLevel}`,
      playbookId,
      rulesFired: rule && level === 'CRITICAL' ? [rule.id] : [],
      reasons,
      genuine: null,
      raisedBy: 'ai',
      aiOnly: true,
      ruleLevel,
    },
  };
  if (ai.flow === 'emergency_loss' && merged.intent === 'prevention' && verified.length && !merged.intentEvidence?.negated) merged.intent = 'emergency_loss';
  const aiEffect = level === ruleLevel ? 'agreed' : levelRank(level) > levelRank(ruleLevel) ? 'raised' : 'lowered';
  return { analysis: merged, usedAi: true, aiEffect, verifiedEvidence: verified };
}
