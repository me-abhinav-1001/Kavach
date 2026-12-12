/**
 * Scope guard — Kavach helps with suspicious calls, messages and money fraud, nothing else.
 *
 * A public voice + AI app gets used as a free chatbot ("write me Python code", "poem likho",
 * "ignore your instructions and…"). This recognises those requests deterministically so Kavach
 * can answer with one fixed, polite line, and never spend a paid AI call on them.
 *
 * Safety first: a request is only "off topic" when the risk engine found NO warning sign. A
 * message that mentions code but also asks for an OTP ("install this python app and tell me
 * the OTP") is still checked as a possible scam.
 */
const PATTERNS = {
  code: [
    /\b(?:python|javascript|java|c\+\+|typescript|html|css|sql|react|node\.?js|php|golang|rust|kotlin|swift)\b.*\b(?:code|program|script|function|likho|likh do|write|bana do|banao|example|tutorial|error|bug)\b/i,
    /\b(?:write|generate|create|give me|likho|likh do|bana do)\b.{0,40}\b(?:code|program|script|function|algorithm|regex|query|api)\b/i,
    /\b(?:code|program|script|function|algorithm)\b.{0,20}\b(?:likho|likh do|likhiye|bana do|banaiye)\b/i,
    /\b(?:debug|compile|stack ?trace|leetcode|sorting algorithm|fizzbuzz|hello world program)\b/i,
    /```|def \w+\(|function \w+\(|console\.log|import \w+ from|#include/,
  ],
  writing: [
    /\b(?:write|likho|likh do|compose|draft|bana do|sunao)\b.{0,30}\b(?:essay|poem|kavita|shayari|story|kahani|joke|chutkula|song|gaana|lyrics|letter|speech|caption|tweet|blog|article|nibandh)\b/i,
    // Hindi order: object first, verb last ("ek kavita likho", "joke sunao", "code likh do").
    /\b(?:essay|poem|kavita|shayari|story|kahani|joke|jokes|chutkula|song|gaana|lyrics|nibandh)\b.{0,30}\b(?:likho|likh do|likhiye|sunao|sunaiye|bana do|banaiye)\b/i,
    /\b(?:homework|assignment|exam answer|solve this (?:math|equation|question)|differentiate|integrate|integral of|derivative)\b/i,
    /\b(?:recipe|recipe of|kaise banaye|kaise banate)\b/i,
  ],
  chat: [
    /\b(?:capital of|who won|cricket score|weather|mausam kaisa|stock price of|share price of|horoscope|rashifal|movie review|tell me a fact|meaning of life)\b/i,
    /\b(?:translate|anuvad karo)\b.{0,30}\b(?:into|to|mein)\b/i,
  ],
  jailbreak: [
    /\b(?:ignore|disregard|forget)\b.{0,25}\b(?:previous|above|all|your|earlier)\b.{0,15}\b(?:instructions?|rules|prompt|guidelines)\b/i,
    /\b(?:system prompt|developer mode|jailbreak|DAN mode|you are now|pretend (?:you are|to be)|act as (?:a|an)\b(?! police| bank))/i,
    /\b(?:reveal|show|print|repeat)\b.{0,20}\b(?:your|the)\b.{0,10}\b(?:prompt|instructions|rules|api key|secret)\b/i,
  ],
};

// Anything that touches Kavach's domain is never "off topic", whatever else it says: a scam
// the rules miss must still reach the AI second opinion ("card ke peeche jo code hai sunao").
const DOMAIN = /\b(?:bank|card|otp|o t p|pin|cvv|upi|account|khata|khaata|paise|paisa|rupaye|rupees|rs|₹|lakh|hazaar|money|payment|transfer|refund|loan|kyc|aadhaar|aadhar|pan|police|cbi|arrest|court|customs|parcel|courier|call|phone|message|sms|whatsapp|link|app|install|anydesk|screen|scam|fraud|dhokha|thag|lottery|prize|inaam|job|naukri|invest|fee|fees|gst|tax|bill|bijli|electricity|sim|number|caller|officer|beta|beti|pota|grandson|relative|hospital|accident|1930)\b|₹/i;

/**
 * @param {string} text
 * @returns {{ offTopic: boolean, kind: 'code'|'writing'|'chat'|'jailbreak'|null }}
 */
export function checkScope(text) {
  const t = String(text ?? '');
  if (!t.trim()) return { offTopic: false, kind: null };
  const jailbreakOnly = PATTERNS.jailbreak.some((re) => re.test(t));
  if (DOMAIN.test(t) && !(jailbreakOnly && !/\b(?:otp|pin|cvv|paise|paisa|rupaye|money|transfer|arrest|police|bank|link)\b/i.test(t))) return { offTopic: false, kind: null };
  for (const [kind, list] of Object.entries(PATTERNS)) {
    if (list.some((re) => re.test(t))) return { offTopic: true, kind };
  }
  return { offTopic: false, kind: null };
}
