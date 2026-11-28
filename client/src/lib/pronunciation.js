/**
 * Pronunciation rules for Kavach's voice — applied to every sentence just before it is spoken,
 * in every language (the text on screen is never changed). Used by the Sarvam adapter and, as an
 * identical copy in client/src/lib/pronunciation.js, by the browser's own voice (a test keeps them equal).
 *
 * Bulbul is a neural voice: it guesses how a word sounds from its spelling and the words
 * around it. Kavach's own sentences are written in each language's script, so they read well.
 * The risk is the English-letter words that get inserted into them — payment apps, banks,
 * remote-access apps, web addresses. Brand names that are not dictionary words come out wrong
 * ("PhonePe" → "phone-pee"), and "PhonePe / UPI" gets its slash read aloud.
 *
 * Each rule below respells such a word the way people say it ("Phone Pay" was chosen by
 * listening to the alternatives). The test in api.test.js fails if a new English-letter word
 * can reach the voice without a rule here or a place on the plain-word list.
 */

/** [pattern, how to say it]. Latin respellings work in every language: Bulbul reads them in the voice's accent. */
export const LEXICON = [
  [/\bPhonePe\b/g, 'Phone Pay'],
  [/\bGPay\b/g, 'G Pay'],
  [/\bPaytm\b/g, 'Pay T M'],
  [/\bBHIM\b/g, 'Bheem'],
  [/\bAnyDesk\b/g, 'Any Desk'],
  [/\bTeamViewer\b/g, 'Team Viewer'],
  [/\bQuickSupport\b/g, 'Quick Support'],
  [/\bRustDesk\b/g, 'Rust Desk'],
  [/\bYouTube\b/g, 'You Tube'],
  [/\bFedEx\b/g, 'Fed Ex'],
  [/\bincometax\.gov\.in\b/g, 'income tax dot gov dot in'],
  [/\bcybercrime\.gov\.in\b/g, 'cyber crime dot gov dot in'],
  // "PhonePe / UPI", "OTP / PIN": a slash between words is a pause, not the word "slash".
  [/\s+\/\s+/g, ', '],
];

/**
 * English-letter words Bulbul reads correctly as they are: plain English words, and
 * capital-letter acronyms (read letter by letter: "HDFC" → "H D F C").
 */
export const PLAIN_WORDS = new Set([
  'Bank', 'Banks', 'State', 'of', 'India', 'Axis', 'Punjab', 'National', 'Kotak', 'Mahindra', 'Canara', 'Baroda', 'Union', 'Yes',
  'Payments', 'Post', 'Net', 'Banking', 'Debit', 'Credit', 'Card', 'Google', 'Pay', 'Phone', 'Any', 'Desk', 'Team', 'Viewer',
  'Quick', 'Support', 'Rust', 'You', 'Tube', 'Fed', 'Ex', 'WhatsApp', 'Telegram', 'Bheem', 'income', 'tax', 'cyber', 'crime',
  'dot', 'gov', 'in', 'G', 'T', 'M',
]);
const isAcronym = (w) => /^[A-Z0-9]{2,6}$/.test(w);

/** The text Bulbul should read for `text`. */
export function speakable(text) {
  let out = String(text);
  for (const [pattern, say] of LEXICON) out = out.replace(pattern, say);
  return out;
}

/** English-letter words in `text` that have no known reading (used by the test, and handy when adding sentences). */
export function unknownWords(text) {
  const words = speakable(text).match(/[A-Za-z][A-Za-z0-9]*/g) ?? [];
  return [...new Set(words.filter((w) => !PLAIN_WORDS.has(w) && !isAcronym(w)))];
}
