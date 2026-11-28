/**
 * Hinglish parser — turns messy, panicked Indian speech into structured 1930 facts.
 *
 * Handles:
 *  - Indian number formats: "18,500", "₹1,50,000", "18k", "1.5 lakh", "pachaas hazaar",
 *    "dedh sau", "dhai lakh", "2 lakh 50 hazaar", Devanagari digits and words.
 *  - Mid-sentence self-corrections: "18,500 kat gaye, nahi nahi 18,000 the" → 18000,
 *    "SBI nahi HDFC se" → HDFC Bank. Every correction is reported in `correctionsApplied`.
 *  - Entities: amount, bank, channel, suspectContact (mobile / UPI ID), timeElapsed, UTR.
 */

import { romanizeDevanagari } from './devanagari.js';

// ---------------------------------------------------------------------------
// Normalisation
// ---------------------------------------------------------------------------

const DEVANAGARI_DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };

/**
 * Lower-cases, converts Devanagari digits and words to Hinglish (Chrome's hi-IN recognizer
 * returns Devanagari), rewrites spoken "@" and tidies spacing.
 */
export function normalizeText(text) {
  return romanizeDevanagari(
    String(text ?? '')
      .normalize('NFC')
      .replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d]),
  )
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+at\s+the\s+rate\s+(?:of\s+)?/g, '@') // speech engines spell "@" out
    .replace(/\s*@\s*/g, '@')
    .replace(/\brs\.?\s*(?=\d)/g, '₹')
    .replace(/\s+/g, ' ')
    .trim();
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isAscii = (s) => /^[\x00-\x7F]*$/.test(s);

/**
 * Folds Hinglish spelling variants onto one key: aa→a, ee→i, oo→u, ph→f, w→v, doubled
 * consonants and a "y" glide between vowels dropped. "gaye"/"gae", "paanch"/"panch",
 * "hazaar"/"hazar" and "rupaye"/"rupae" all fold to the same word.
 */
export function foldWord(word) {
  return String(word)
    .toLowerCase()
    .replace(/ph/g, 'f')
    .replace(/w/g, 'v')
    .replace(/([aeiou])y(?=[aeiou])/g, '$1')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/aa+/g, 'a')
    .replace(/([b-df-hj-np-tv-z])\1+/g, '$1');
}

/** Regex body that accepts every common Hinglish spelling of an ASCII phrase. */
function fuzzyBody(phrase) {
  let out = '';
  let prevVowel = false;
  for (const ch of foldWord(phrase.trim())) {
    if (/[\s-]/.test(ch)) {
      out += '[\\s-]*';
      prevVowel = false;
      continue;
    }
    const vowel = /[aeiou]/.test(ch);
    if (vowel && prevVowel) out += 'y?';
    if (ch === 'a') out += 'a{1,2}';
    else if (ch === 'i') out += '(?:i{1,2}|ee)';
    else if (ch === 'u') out += '(?:u{1,2}|oo)';
    else if (ch === 'f') out += '(?:f|ph){1,2}';
    else if (ch === 'v') out += '[vw]{1,2}';
    else if (/[b-df-hj-np-tv-z]/.test(ch)) out += `${ch}{1,2}`;
    else out += escapeRegex(ch);
    prevVowel = vowel;
  }
  return out;
}

/**
 * Builds a regex for a phrase. ASCII phrases get word-ish boundaries and tolerate spelling
 * variants (see foldWord) and flexible spacing/hyphens; Devanagari phrases are matched as
 * substrings (JS \b does not understand Indic scripts).
 */
export function phraseRegex(phrase, flags = 'g') {
  if (!isAscii(phrase)) return new RegExp(escapeRegex(phrase.toLowerCase()), flags);
  return new RegExp(`(?<![a-z0-9])${fuzzyBody(phrase)}(?![a-z0-9])`, flags);
}

/** Returns every match of a set of phrases with positions, longest-first and non-overlapping. */
function findPhrases(text, entries) {
  const hits = [];
  for (const entry of entries) {
    for (const alias of entry.aliases) {
      const re = alias instanceof RegExp ? new RegExp(alias.source, 'g') : phraseRegex(alias);
      for (const m of text.matchAll(re)) hits.push({ value: entry.value, start: m.index, end: m.index + m[0].length, raw: m[0] });
    }
  }
  hits.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const kept = [];
  for (const h of hits) if (!kept.some((k) => h.start < k.end && h.end > k.start)) kept.push(h);
  return kept;
}

// ---------------------------------------------------------------------------
// Correction markers
// ---------------------------------------------------------------------------

export const CORRECTION_MARKERS = [
  'nahi nahi', 'nahin nahin', 'nai nai', 'no no', 'nahi', 'nahin', 'matlab', 'mera matlab', 'sorry',
  'actually', 'galti se', 'galat bola', 'corrected', 'correction', 'i mean', 'rather', 'balki', 'not',
  'wait', 'ruko', 'maaf', 'नहीं', 'मतलब', 'गलती',
];
const CORRECTION_RES = CORRECTION_MARKERS.map((m) => phraseRegex(m, ''));

export function hasCorrectionMarker(text) {
  return CORRECTION_RES.some((re) => re.test(text));
}

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

const UNIT_WORDS = {
  ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4, four: 4, paanch: 5, panch: 5, five: 5,
  chhe: 6, chhah: 6, chah: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, dus: 10, ten: 10,
  gyarah: 11, gyara: 11, eleven: 11, barah: 12, baarah: 12, bara: 12, twelve: 12, terah: 13, thirteen: 13,
  chaudah: 14, fourteen: 14, pandrah: 15, fifteen: 15, solah: 16, sixteen: 16, satrah: 17, seventeen: 17,
  atharah: 18, athara: 18, attharah: 18, atharaa: 18, eighteen: 18, unnis: 19, unees: 19, nineteen: 19,
  bees: 20, twenty: 20, pachchis: 25, pachis: 25, pachees: 25, tees: 30, thirty: 30, chalis: 40, chaalis: 40,
  forty: 40, pachaas: 50, pachas: 50, pachass: 50, fifty: 50, saath: 60, sixty: 60, sattar: 70, seventy: 70,
  assi: 80, eighty: 80, nabbe: 90, ninety: 90,
  // Devanagari
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  'बीस': 20, 'पच्चीस': 25, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
  'अठारह': 18, 'पंद्रह': 15, 'बारह': 12,
};
const FRACTION_WORDS = { dedh: 1.5, dedhh: 1.5, 'डेढ़': 1.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5, dhaee: 2.5, 'ढाई': 2.5, aadha: 0.5, adha: 0.5, half: 0.5 };
const MULTIPLIERS = {
  sau: 100, hundred: 100, 'सौ': 100,
  hazaar: 1000, hazar: 1000, hajar: 1000, thousand: 1000, 'हज़ार': 1000, 'हजार': 1000,
  lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000, 'लाख': 100000,
  crore: 10000000, crores: 10000000, karod: 10000000, 'करोड़': 10000000,
};
const CURRENCY_WORDS = new Set(['₹', 'rupaye', 'rupaiye', 'rupay', 'rupee', 'rupees', 'rupiya', 'rupiye', 'rupaya', 'rs', 'inr', 'रुपये', 'रुपए', 'रूपये']);
const foldKeys = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [isAscii(k) ? foldWord(k) : k, v]));
const UNIT_F = foldKeys(UNIT_WORDS);
const FRACTION_F = foldKeys(FRACTION_WORDS);
const MULT_F = foldKeys(MULTIPLIERS);
const CURRENCY_F = new Set([...CURRENCY_WORDS].map((w) => (isAscii(w) ? foldWord(w) : w)));
const lookup = (map, raw) => map[isAscii(raw) ? foldWord(raw) : raw];
const isCurrency = (raw) => Boolean(raw) && CURRENCY_F.has(isAscii(raw) ? foldWord(raw) : raw);
const isTimeUnit = (raw) => Boolean(raw) && (TIME_UNIT_RE.test(raw) || TIME_UNIT_RE.test(foldWord(raw)));
const TIME_UNIT_RE = /^(min|mins|minute|minutes|minat|mint|minit|ghanta|ghante|ghanto|hour|hours|hr|hrs|ghante|din|day|days|baje|second|seconds|sec|saal|year|years|mahina|mahine|month|months|week|weeks|hafte|मिनट|घंटे|घंटा|दिन|बजे)$/;
const NON_AMOUNT_PREFIX_RE = /^(otp|pin|cvv|number|no|mobile|phone|utr|ref|reference|id|account|a\/c|ac)$/;

const TOKEN_RE = /₹|\d[\d,]*(?:\.\d+)?k?(?![\d])|[\p{L}\p{M}]+/gu;

function tokenize(text) {
  const tokens = [];
  for (const m of text.matchAll(TOKEN_RE)) {
    let raw = m[0];
    if (/^\d/.test(raw)) raw = raw.replace(/,+$/, '');
    tokens.push({ raw, start: m.index, end: m.index + raw.length });
  }
  return tokens;
}

function numericTokenValue(raw) {
  const k = raw.endsWith('k');
  const digits = (k ? raw.slice(0, -1) : raw).replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(digits)) return null;
  const value = Number.parseFloat(digits);
  return { value: k ? value * 1000 : value, digitCount: digits.replace('.', '').length, k };
}

const classify = (tok) => {
  const raw = tok.raw;
  if (/^\d/.test(raw)) return 'digit';
  if (lookup(MULT_F, raw) !== undefined) return 'mult';
  if (lookup(FRACTION_F, raw) !== undefined) return 'frac';
  if (lookup(UNIT_F, raw) !== undefined) return 'unit';
  return null;
};

/** Evaluates a run of number tokens ("2 lakh 50 hazaar", "dedh sau", "pachaas hazaar paanch sau"). */
function evaluateRun(run) {
  let total = 0;
  let current = 0;
  let hasMultiplier = false;
  for (const tok of run) {
    const kind = classify(tok);
    if (kind === 'digit') current += numericTokenValue(tok.raw).value;
    else if (kind === 'unit') current += lookup(UNIT_F, tok.raw);
    else if (kind === 'frac') current += lookup(FRACTION_F, tok.raw);
    else if (kind === 'mult') {
      hasMultiplier = true;
      const mult = lookup(MULT_F, tok.raw);
      if (mult >= 1000) {
        total += (current || 1) * mult;
        current = 0;
      } else {
        current = (current || 1) * mult;
      }
    }
  }
  return { value: Math.round(total + current), hasMultiplier };
}

/**
 * Parses a free-form Indian number phrase ("dedh sau", "18k", "1,50,000", "pachaas hazaar").
 * Returns null if the text is not a number.
 */
export function parseIndianNumber(text) {
  const tokens = tokenize(normalizeText(text)).filter((t) => classify(t));
  if (!tokens.length) return null;
  const { value } = evaluateRun(tokens);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Finds every money mention in the text, in spoken order. */
export function findAmountCandidates(normalized) {
  const tokens = tokenize(normalized);
  const candidates = [];
  let i = 0;
  while (i < tokens.length) {
    if (!classify(tokens[i])) {
      i += 1;
      continue;
    }
    // Collect a maximal run of number-ish tokens.
    let j = i;
    const run = [];
    while (j < tokens.length && classify(tokens[j])) {
      const kind = classify(tokens[j]);
      if (kind === 'digit') {
        const info = numericTokenValue(tokens[j].raw);
        if (!info || info.digitCount >= 9) break; // phone numbers / UTRs are never amounts
        // Two bare digit tokens in a row are two different numbers, not one compound.
        if (run.length && classify(run[run.length - 1]) === 'digit' && !run.some((t) => classify(t) === 'mult')) break;
      }
      run.push(tokens[j]);
      j += 1;
    }
    if (!run.length) {
      i = j + 1;
      continue;
    }
    const prev = tokens[i - 1]?.raw;
    const next = tokens[j]?.raw;
    const { value, hasMultiplier } = evaluateRun(run);
    const digitInfo = run.length === 1 && classify(run[0]) === 'digit' ? numericTokenValue(run[0].raw) : null;
    const hasCurrency = isCurrency(prev) || isCurrency(next);
    const isTime = isTimeUnit(next);
    const blockedPrefix = prev && NON_AMOUNT_PREFIX_RE.test(prev);
    // A lone multiplier ("hazaar baar bola") is an idiom, not money, unless a currency word sits next to it.
    const onlyMultipliers = run.every((t) => classify(t) === 'mult');
    const isAmount =
      value > 0 &&
      !isTime &&
      !blockedPrefix &&
      (hasCurrency || (hasMultiplier && !onlyMultipliers) || digitInfo?.k || (digitInfo && value >= 100));
    if (isAmount && value <= 1e9) {
      candidates.push({ value, start: run[0].start, end: run[run.length - 1].end, raw: normalized.slice(run[0].start, run[run.length - 1].end) });
    }
    i = j;
  }
  return candidates;
}

// ---------------------------------------------------------------------------
// Banks & payment channels
// ---------------------------------------------------------------------------

export const BANKS = [
  { value: 'State Bank of India (SBI)', aliases: ['sbi', 'state bank', 'state bank of india', 'yono', 'एसबीआई', 'स्टेट बैंक'] },
  { value: 'HDFC Bank', aliases: ['hdfc', 'एचडीएफसी'] },
  { value: 'ICICI Bank', aliases: ['icici', 'आईसीआईसीआई'] },
  { value: 'Axis Bank', aliases: ['axis bank', 'axis', 'एक्सिस'] },
  { value: 'Punjab National Bank (PNB)', aliases: ['pnb', 'punjab national', 'पंजाब नेशनल'] },
  { value: 'Kotak Mahindra Bank', aliases: ['kotak', 'कोटक'] },
  { value: 'Canara Bank', aliases: ['canara', 'केनरा'] },
  { value: 'Bank of Baroda', aliases: ['bank of baroda', 'baroda bank', 'बैंक ऑफ बड़ौदा'] },
  { value: 'Union Bank of India', aliases: ['union bank', 'यूनियन बैंक'] },
  { value: 'Yes Bank', aliases: ['yes bank', 'यस बैंक'] },
  { value: 'Paytm Payments Bank', aliases: ['paytm payments bank', 'paytm payment bank', 'paytm bank'] },
  { value: 'India Post Payments Bank (IPPB)', aliases: ['ippb', 'post office', 'india post', 'dak ghar', 'डाकघर', 'पोस्ट ऑफिस'] },
];

export const CHANNELS = [
  // "phone pe" in Hinglish also means "on the phone", so exclude "phone pe call/message/…".
  { value: 'PhonePe / UPI', aliases: ['phonepe', 'fonepe', 'phone pay', /(?<![a-z0-9])phone[\s-]*pe(?![a-z0-9])(?!\s+(?:call|message|msg|sms|video|link|aaya|aya|aayi|bola|bol|whatsapp|otp|ek|baat|koi))/], specific: true },
  { value: 'Google Pay / UPI', aliases: ['google pay', 'gpay', 'g pay', 'gpe', 'tez'], specific: true },
  { value: 'Paytm / UPI', aliases: ['paytm'], specific: true },
  { value: 'BHIM / UPI', aliases: ['bhim'], specific: true },
  { value: 'UPI', aliases: ['upi', 'यूपीआई'] },
  { value: 'Net Banking', aliases: ['net banking', 'netbanking', 'internet banking', 'neft', 'imps', 'rtgs', 'online transfer'], specific: true },
  { value: 'Debit Card', aliases: ['debit card', 'atm card'], specific: true },
  { value: 'Credit Card', aliases: ['credit card'], specific: true },
  { value: 'ATM', aliases: ['atm'], specific: true },
];

// ---------------------------------------------------------------------------
// Contacts, UTR, time
// ---------------------------------------------------------------------------

const PHONE_RE = /(?<![\d])(?:\+?91[\s-]?|0)?([6-9](?:[\s-]?\d){9})(?![\d])/g;
const UPI_RE = /(?<![\w.-])([a-z0-9][a-z0-9._-]{1,63})@([a-z][a-z0-9]{1,30})(?![a-z0-9]*\.[a-z])/g;
const UTR_KEYWORD_RE = /(?:utr|u\s?t\s?r|ref(?:erence)?(?:\s*(?:no|number))?|transaction\s*(?:id|number|no))\s*(?:no\.?|number|hai|tha|is|:)?\s*([\d\s-]{12,24})/g;
const UTR_BARE_RE = /(?<![\d])(\d{12})(?![\d])/g;

export function findContactCandidates(normalized, excludeSpans = []) {
  const out = [];
  for (const m of normalized.matchAll(PHONE_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    if (excludeSpans.some((s) => start < s.end && end > s.start)) continue;
    out.push({ value: m[1].replace(/\D/g, ''), start, end, kind: 'phone' });
  }
  for (const m of normalized.matchAll(UPI_RE)) {
    out.push({ value: `${m[1]}@${m[2]}`, start: m.index, end: m.index + m[0].length, kind: 'upi' });
  }
  return out.sort((a, b) => a.start - b.start);
}

export function findUtr(normalized) {
  for (const m of normalized.matchAll(UTR_KEYWORD_RE)) {
    const digits = m[1].replace(/\D/g, '');
    if (digits.length >= 12 && digits.length <= 22) {
      const start = m.index + m[0].indexOf(m[1]);
      return { value: digits.slice(0, 12), start, end: start + m[1].trimEnd().length };
    }
  }
  for (const m of normalized.matchAll(UTR_BARE_RE)) {
    // A bare 12-digit number that is not a +91 mobile number.
    if (!/^91[6-9]/.test(m[1])) return { value: m[1], start: m.index, end: m.index + 12 };
  }
  return null;
}

const TIME_UNITS = [
  { re: /^(?:min|mins|minute|minutes|minat|mint|minit|मिनट)$/, minutes: 1, label: 'minute' },
  { re: /^(?:ghanta|ghante|ghanto|hour|hours|hr|hrs|घंटा|घंटे)$/, minutes: 60, label: 'hour' },
  { re: /^(?:din|day|days|दिन)$/, minutes: 1440, label: 'day' },
];

const describeMinutes = (mins) => {
  if (mins <= 2) return 'just now';
  if (mins < 60) return `${mins} minutes ago`;
  if (mins < 1440) {
    const h = Math.round((mins / 60) * 10) / 10;
    return `about ${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  }
  const d = Math.round(mins / 1440);
  return `about ${d} ${d === 1 ? 'day' : 'days'} ago`;
};

const RELATIVE_TIME_PHRASES = [
  { aliases: ['abhi abhi', 'abhi-abhi', 'just now', 'right now', 'abhi turant', 'turant pehle', 'अभी अभी'], minutes: 1, label: 'just now' },
  { aliases: ['aadha ghanta', 'adha ghanta', 'aadhe ghante', 'half an hour', 'half hour', 'आधा घंटा'], minutes: 30, label: '30 minutes ago' },
  { aliases: ['paun ghanta', 'pauna ghanta', 'quarter hour', 'quarter of an hour'], minutes: 45, label: '45 minutes ago' },
  { aliases: ['dedh ghanta', 'dedh ghante', 'an hour and a half', 'डेढ़ घंटा'], minutes: 90, label: 'about 1.5 hours ago' },
  { aliases: ['ek ghanta', 'ek ghante', 'an hour ago', 'one hour ago', 'एक घंटा'], minutes: 60, label: 'about 1 hour ago' },
  { aliases: ['aaj subah', 'this morning', 'subah', 'आज सुबह'], minutes: 240, label: 'this morning' },
  { aliases: ['dopahar', 'this afternoon'], minutes: 180, label: 'this afternoon' },
  { aliases: ['kal raat', 'last night', 'कल रात'], minutes: 720, label: 'last night' },
  { aliases: ['kal', 'yesterday', 'कल'], minutes: 1440, label: 'yesterday' },
  { aliases: ['parso', 'day before yesterday', 'परसों'], minutes: 2880, label: '2 days ago' },
];

/** Finds "10 minute pehle", "2 ghante pehle", "half an hour ago", "kal raat", … */
export function findTimeCandidates(normalized) {
  const out = [];
  const tokens = tokenize(normalized);
  for (let i = 0; i < tokens.length; i += 1) {
    const unit = TIME_UNITS.find((u) => u.re.test(tokens[i].raw) || u.re.test(foldWord(tokens[i].raw)));
    if (!unit) continue;
    // Walk back over the number tokens that precede the unit: a single digit token
    // ("10 minute") or up to two number words ("das minute", "do ghante").
    const run = [];
    const prevTok = tokens[i - 1];
    if (prevTok && classify(prevTok) === 'digit') run.push(prevTok);
    else {
      for (let k = i - 1; k >= 0 && k >= i - 2; k -= 1) {
        const kind = classify(tokens[k]);
        if (kind !== 'unit' && kind !== 'frac') break;
        run.unshift(tokens[k]);
      }
    }
    if (!run.length) continue;
    const { value } = evaluateRun(run);
    if (!value && value !== 0) continue;
    const fraction = run.length === 1 ? lookup(FRACTION_F, run[0].raw) : undefined;
    const minutes = Math.max(0, Math.round((fraction ?? value) * unit.minutes));
    if (minutes <= 0 || minutes > 60 * 24 * 30) continue;
    out.push({ minutesAgo: minutes, label: describeMinutes(minutes), start: run[0].start, end: tokens[i].end });
  }
  for (const phrase of RELATIVE_TIME_PHRASES) {
    for (const alias of phrase.aliases) {
      for (const m of normalized.matchAll(phraseRegex(alias))) {
        const start = m.index;
        const end = start + m[0].length;
        if (out.some((o) => start < o.end && end > o.start)) continue;
        // "kal" is too ambiguous unless it is the only time reference.
        out.push({ minutesAgo: phrase.minutes, label: phrase.label, start, end, weak: alias === 'kal' || alias === 'subah' });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------------------
// Self-correction resolver
// ---------------------------------------------------------------------------

/**
 * Given ordered candidates for one slot, decides the final value.
 * - "A <marker> B" → B supersedes A ("18,500 nahi nahi 18,000", "SBI nahi HDFC").
 * - "B, A nahi"   → A is explicitly negated, B stays ("HDFC se gaya, SBI nahi").
 * Returns { candidate, corrections: [{ from, to }] }.
 */
export function resolveWithCorrections(candidates, normalized, { pickDefault } = {}) {
  if (!candidates.length) return { candidate: null, corrections: [] };
  const distinct = new Set(candidates.map((c) => String(c.value)));
  if (distinct.size === 1) return { candidate: candidates[candidates.length - 1], corrections: [] };

  const corrections = [];
  let alive = [...candidates];

  // Pass 1: "A … marker … B" — marker between consecutive differing candidates.
  for (let i = 0; i < candidates.length - 1; i += 1) {
    const a = candidates[i];
    const b = candidates[i + 1];
    if (String(a.value) === String(b.value)) continue;
    const between = normalized.slice(a.end, b.start);
    if (between.length <= 60 && hasCorrectionMarker(between)) {
      alive = alive.filter((c) => c !== a);
      corrections.push({ from: a, to: b });
    }
  }

  // Pass 2: "B, A nahi" — a candidate directly followed by a negation.
  if (alive.length > 1) {
    for (const c of [...alive]) {
      const after = normalized.slice(c.end, c.end + 14);
      if (/^\s*(?:se\s+|ka\s+|ki\s+|ke\s+)?(?:nahi|nahin|nai|not|नहीं)(?![a-z])/.test(after) && alive.length > 1) {
        const winner = alive.filter((x) => x !== c && String(x.value) !== String(c.value)).pop();
        if (winner) {
          alive = alive.filter((x) => x !== c);
          corrections.push({ from: c, to: winner });
        }
      }
    }
  }

  const finalCandidate = pickDefault ? pickDefault(alive) : alive[alive.length - 1];
  // Make sure every correction points at the value that actually won.
  const normalizedCorrections = corrections
    .filter((c) => String(c.from.value) !== String(finalCandidate.value))
    .map((c) => ({ from: c.from, to: finalCandidate }));
  const seen = new Set();
  return {
    candidate: finalCandidate,
    corrections: normalizedCorrections.filter((c) => {
      const key = `${c.from.value}->${c.to.value}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export const formatINR = (amount) =>
  amount === null || amount === undefined ? '' : `₹${Number(amount).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

const LOSS_VERB_NEAR_RE = /^[^.?!]{0,40}?(?:kat|kaat|chala|chale|gaya|gaye|gye|nikal|debit|deduct|bhej|transfer|lost|loot|lut|गए|गया|कट)/;

/** Self-corrections are reported as "<Label> corrected: <from> → <to>" (the API contract). */
export const CORRECTION_LABELS = { amount: 'Amount', bank: 'Bank', channel: 'Payment mode', timeElapsed: 'Time', suspectContact: 'Scammer number', utr: 'UTR' };
export const describeCorrection = (slot, from, to) => `${CORRECTION_LABELS[slot]} corrected: ${from} → ${to}`;
const CORRECTION_RE = new RegExp(`^(${Object.values(CORRECTION_LABELS).join('|')}) corrected: (.*) → (.*)$`);
/** The structured form of a correction string, so the interface can show it in any language. */
export function parseCorrection(text) {
  const m = CORRECTION_RE.exec(String(text));
  if (!m) return null;
  const slot = Object.keys(CORRECTION_LABELS).find((k) => CORRECTION_LABELS[k] === m[1]);
  return { slot, from: m[2], to: m[3] };
}

/**
 * Extracts all 1930 slots from a transcript.
 * @returns {{ entities: object, correctionsApplied: string[], spans: object }}
 */
export function extractEntities(transcript) {
  const normalized = normalizeText(transcript);
  const correctionsApplied = [];

  // UTR first so its digits are never mistaken for a phone number or amount.
  const utr = findUtr(normalized);
  const utrSpans = utr ? [utr] : [];

  // Contacts next, so a spaced phone number ("98765 43210") is never read as an amount.
  const contactCandidates = findContactCandidates(normalized, utrSpans);
  const reserved = [...utrSpans, ...contactCandidates];

  // Amount — prefer the amount sitting next to a loss verb when several appear without a correction.
  const amountCandidates = findAmountCandidates(normalized).filter((c) => !reserved.some((s) => c.start < s.end && c.end > s.start));
  const amountRes = resolveWithCorrections(amountCandidates, normalized, {
    pickDefault: (alive) => alive.filter((c) => LOSS_VERB_NEAR_RE.test(normalized.slice(c.end))).pop() ?? alive[alive.length - 1],
  });
  for (const c of amountRes.corrections) correctionsApplied.push(describeCorrection('amount', formatINR(c.from.value), formatINR(c.to.value)));

  // Bank
  const bankCandidates = findPhrases(normalized, BANKS);
  const bankRes = resolveWithCorrections(bankCandidates, normalized);
  for (const c of bankRes.corrections) correctionsApplied.push(describeCorrection('bank', c.from.value, c.to.value));

  // Channel — ignore channel words that are really part of a bank name ("Paytm Payments Bank").
  const channelCandidates = findPhrases(normalized, CHANNELS).filter((c) => !bankCandidates.some((b) => c.start < b.end && c.end > b.start));
  // Generic "UPI" next to a specific app is a refinement, not a correction.
  const specificChannels = channelCandidates.filter((c) => CHANNELS.find((ch) => ch.value === c.value)?.specific);
  const channelPool = specificChannels.length ? specificChannels : channelCandidates;
  const channelRes = resolveWithCorrections(channelPool, normalized);
  for (const c of channelRes.corrections) correctionsApplied.push(describeCorrection('channel', c.from.value, c.to.value));

  // Suspect contact
  const contactRes = resolveWithCorrections(contactCandidates, normalized);
  for (const c of contactRes.corrections) correctionsApplied.push(describeCorrection('suspectContact', c.from.value, c.to.value));

  // Time elapsed — ignore weak phrases ("kal", "subah") when a precise one exists.
  const timeCandidatesAll = findTimeCandidates(normalized);
  const strongTimes = timeCandidatesAll.filter((t) => !t.weak);
  const timeRes = resolveWithCorrections(strongTimes.length ? strongTimes : timeCandidatesAll, normalized);
  for (const c of timeRes.corrections) correctionsApplied.push(describeCorrection('timeElapsed', c.from.label, c.to.label));

  return {
    normalized,
    entities: {
      amount: amountRes.candidate?.value ?? null,
      bank: bankRes.candidate?.value ?? null,
      channel: channelRes.candidate?.value ?? null,
      suspectContact: contactRes.candidate?.value ?? null,
      timeElapsed: timeRes.candidate?.label ?? null,
      minutesAgo: timeRes.candidate?.minutesAgo ?? null,
      utr: utr?.value ?? null,
    },
    correctionsApplied,
  };
}

/** Detects "don't know / skip" answers to a follow-up question. */
export function isUnknownAnswer(transcript) {
  return /(?<![a-z])(?:pata+ nahi|pata+ nahin|nahi pata+|nahin pata+|maloom nahi|malum nahi|yaad nahi|yaad nahin|nahi yaad|don'?t know|do not know|not sure|no idea|skip|chhodo|chodo|पता नहीं|याद नहीं)(?![a-z])/.test(
    normalizeText(transcript),
  );
}

/** Cheap language detector: Devanagari or Hinglish function words → hi-IN, else en-IN. */
export function detectLanguage(transcript, fallback = 'hi-IN') {
  const text = String(transcript ?? '');
  if (/[ऀ-ॿ]/.test(text)) return 'hi-IN';
  const words = normalizeText(text).match(/[a-z]+/g) ?? [];
  if (!words.length) return fallback;
  const HINGLISH = new Set(['hai', 'hain', 'tha', 'the', 'kya', 'nahi', 'nahin', 'mera', 'meri', 'mere', 'se', 'ke', 'ki', 'ko', 'aur', 'gaye', 'gaya', 'karo', 'karoon', 'aaya', 'rupaye', 'pehle', 'abhi', 'bol', 'rahe', 'raha', 'doon', 'kat', 'beta', 'ji', 'mein', 'woh', 'yeh', 'jis', 'kar', 'diya', 'bhej', 'paise', 'paisa', 'wala', 'toh', 'bhi', 'kuch', 'sab', 'liye', 'ghante', 'kal']);
  const ENGLISH = new Set(['the', 'is', 'was', 'my', 'i', 'from', 'and', 'have', 'has', 'been', 'call', 'money', 'they', 'are', 'what', 'should', 'do', 'it', 'me', 'ago', 'sent', 'debited', 'account', 'this', 'that', 'asked', 'said', 'to', 'you', 'a', 'an', 'of', 'in', 'on']);
  let hi = 0;
  let en = 0;
  for (const w of words) {
    if (HINGLISH.has(w)) hi += 1;
    if (ENGLISH.has(w)) en += 1;
  }
  if (hi === 0 && en === 0) return fallback;
  return hi >= en * 0.6 ? 'hi-IN' : 'en-IN';
}
