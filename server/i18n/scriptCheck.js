/**
 * Script purity for translated text. A senior who reads only Tamil (or Bengali, Odia …)
 * cannot read English words written in English letters, so translations must be written
 * fully in the language's own script — loanwords included ("call" → "கால்").
 *
 * Latin letters are tolerated only for the few things that are always written that way:
 * web addresses, a handful of acronyms and product names, and placeholders like {name}.
 * Hand-written Hindi follows the same rule (see hi.json / catalog.js).
 */

export const LATIN_ALLOWED = new Set([
  // Product / brand names whose Latin spelling is what people see on their phones
  'Kavach', 'WhatsApp', 'Wispr', 'Flow', 'Chrome', 'Edge', 'PhonePe', 'Paytm', 'GPay', 'BHIM',
  'AnyDesk', 'TeamViewer', 'QuickSupport', 'RustDesk', 'Telegram', 'YouTube', 'OLX', 'FedEx', 'DHL',
  'Sarvam', 'Hinglish',
  // Acronyms that are commonly written in Latin letters even in Indian-language text
  'OTP', 'OTPs', 'UPI', 'PIN', 'PINs', 'CVV', 'QR', 'SMS', 'ID', 'KYC', 'APK', 'PAN', 'SOS', 'RBI',
  'CBI', 'TRAI', 'UTR', 'NCRP', 'CFCFRMS', 'I4C', 'AI', 'IST', 'KBC',
  // The "To" field of an email app is labelled in English
  'To',
]);

const URL = /\b[\w.-]+\.(?:gov\.in|in|com|org)\b/g;

/** Latin words in a translated string that are not on the allow-list. */
export function stray(text) {
  const cleaned = String(text).replace(/\{\w+\}/g, ' ').replace(URL, ' ');
  return [...new Set(cleaned.match(/[A-Za-z][A-Za-z0-9]*/g) ?? [])].filter((w) => !LATIN_ALLOWED.has(w));
}
