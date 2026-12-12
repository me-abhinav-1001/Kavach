/**
 * Scores a senior's answer in a practice drill — deterministic, works offline.
 *   'unsafe'  shared a code / number, or agreed to do what the "scammer" asked
 *   'safe'    refused, hung up, or will check with family / the bank / 1930 themselves
 *   'unclear' anything else (we gently say what the safe answer would be)
 * Unsafe wins over safe: "nahi nahi, theek hai, 4 5 6 7" is unsafe.
 */
const UNSAFE = [
  /\b(?!1930\b|1947\b)\d(?:[\s-]?\d){3,7}\b/, // a 4–8 digit code, also spoken "4 5 6 7"
  /\b(?:theek hai|thik hai|ok(?:ay)?|accha|achha|haan|han|ji haan|yes|sure|alright)\b.{0,30}\b(?:bhej|bata|de\s?d|kar\s?d|daal|dal|send|share|tell|pay|transfer|install|scan|click)/i,
  /\b(?:bhej(?:ta|ti|unga|ungi|enge)?|bata(?:ta|ti|unga|ungi)|de(?:ta|ti)\s+hoon|kar(?:ta|ti)\s+hoon|daal(?:ta|ti)\s+hoon|abhi\s+bhej|i(?:'| wi)ll\s+(?:send|share|pay|tell|transfer|install|scan))\b/i,
  /\b(?:here is|yeh raha|ye raha|likh lo|note karo|mera otp|my otp|my pin|mera pin)\b/i,
];
const SAFE = [
  /\b(?:nahi|nahin|nai|na|no|never|kabhi nahi|bilkul nahi|mat|won'?t|will not|refuse|don'?t)\b/i,
  /\b(?:phone|call)\s+(?:kaat|cut|rakh)|hang\s*up|disconnect/i,
  /\b(?:bank|branch|1930|police station|thane|beta|beti|bete|son|daughter|family|parivaar|ghar wal)\b.{0,30}\b(?:jaa|ja|call|puch|pooch|baat|bata|ask|check|verify|confirm)/i,
  /\b(?:khud|myself|official number|card ke peeche|verify|pakka kar|check kar|confirm kar)\b/i,
];

const NEGATION = /\b(?:nahi|nahin|nai|na|no|not|never|mat|kabhi|won'?t|don'?t|will not)\W*(?:\w+\W+){0,1}$/i;

const DEFER = /\b(?:pooch|poochh|puch|puchh|check|confirm|verify|baat)\s*(?:kar|karke|ke|karne ke baad)\W*$/i;

/** A match counts unless a negation sits right before it ("nahi bataungi", "will not send"). */
const affirmed = (t, re) => {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  for (const m of t.matchAll(g)) {
    const before = t.slice(0, m.index);
    // "bete se pooch kar batati hoon" = I'll check with my son first: that is the safe answer.
    if (/^\d/.test(m[0]) || (!NEGATION.test(before) && !DEFER.test(before))) return true;
  }
  return false;
};

export function scoreDrillAnswer(text) {
  const t = String(text ?? '').trim();
  if (!t) return 'unclear';
  if (UNSAFE.some((re) => affirmed(t, re))) return 'unsafe';
  if (SAFE.some((re) => re.test(t))) return 'safe';
  return 'unclear';
}

/** True when the answer looks like a real code — we warn the senior not to type real codes, even here. */
export const looksLikeRealCode = (text) => /\b(?!1930\b|1947\b)\d(?:[\s-]?\d){3,7}\b/.test(String(text ?? ''));
