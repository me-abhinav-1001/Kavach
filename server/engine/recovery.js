/**
 * Recovery steps — "I already did X, now what?"
 *
 * A verdict tells the senior what NOT to do. Often they have already done one of those things
 * (shared an OTP, installed AnyDesk) before opening Kavach. Each action below has three calm,
 * concrete steps, written and reviewed by hand (catalog.js holds the text in every language).
 *
 * Guardrail: the steps name only contacts that cannot be faked by a scammer — the number on the
 * back of the senior's own card or the bank's own app, 1930, cybercrime.gov.in, UIDAI
 * (myaadhaar.uidai.gov.in / 1947) and Sanchar Saathi. No AI-generated text, numbers or links.
 *
 * Detection is deliberately narrow (past-tense "I did it" phrases): a false match only shows an
 * extra card of safe advice, never changes the verdict.
 */
import { normalizeText, phraseRegex } from './hinglishParser.js';

const compile = (list) => list.map((p) => (p instanceof RegExp ? p : phraseRegex(p, '')));

export const RECOVERY_ACTIONS = {
  OTP_SHARED: compile([
    'otp de diya', 'otp de di', 'otp bata diya', 'otp bata di', 'otp bataya', 'otp batha diya', 'otp share kar diya', 'otp share kiya',
    'otp daal diya', 'otp dal diya', 'otp bol diya', 'gave my otp', 'gave the otp', 'gave him the otp', 'gave them the otp',
    'shared my otp', 'shared the otp', 'told them the otp', 'told him the otp', 'ओटीपी बता दिया', 'ओटीपी दे दिया',
  ]),
  PIN_SHARED: compile([
    'pin daal diya', 'pin dal diya', 'pin daala', 'pin dala', 'pin bata diya', 'pin bata di', 'pin de diya', 'pin enter kar diya',
    'entered my pin', 'entered the pin', 'entered my upi pin', 'shared my pin', 'gave my pin', 'told them my pin', 'पिन डाल दिया', 'पिन बता दिया',
  ]),
  CARD_SHARED: compile([
    'card number bata diya', 'card ka number bata diya', 'card ka number de diya', 'cvv bata diya', 'cvv de diya', 'card details de di',
    'card details bata di', 'card ki details', 'peeche wala number bata diya', 'expiry bata di', 'gave my card number', 'gave my card details',
    'shared my card details', 'shared my card number', 'gave the cvv', 'told them the cvv',
  ]),
  APP_INSTALLED: compile([
    /(?<![a-z])(?:anydesk|any desk|teamviewer|team viewer|quicksupport|quick support|rustdesk|airdroid|apk|app|application)\s+(?:\S+\s+){0,2}(?:install|download|dal|daal)\s*(?:kar|kr)\s*(?:liya|li|liye|diya|di|diye|chuka|chuki)(?![a-z])/,
    // A remote-access app named anywhere before "maine install kar liya / installed it".
    /(?<![a-z])(?:anydesk|any desk|teamviewer|team viewer|quicksupport|quick support|rustdesk|airdroid|apk)(?:\s+\S+){0,6}?\s+(?:install|download)\s*(?:kar|kr)\s*(?:liya|li|diya|di|chuka|chuki)(?![a-z])/,
    /(?<![a-z])(?:anydesk|teamviewer|quicksupport|rustdesk|airdroid|apk)(?:\s+\S+){0,6}?\s+(?:i\s+)?(?:installed|downloaded)\s+it(?![a-z])/,
    /(?<![a-z])(?:installed|downloaded)\s+(?:the\s+|an?\s+|that\s+)?(?:anydesk|teamviewer|quicksupport|rustdesk|apk|app)(?![a-z])/,
    'screen share kar diya', 'screen share kiya', 'screen share kar di', 'shared my screen', 'shared the screen',
  ]),
  LINK_CLICKED: compile([
    'link pe click kar diya', 'link par click kar diya', 'link pe click kiya', 'link par click kiya', 'link khol diya', 'link khola',
    'link open kar diya', 'clicked the link', 'clicked on the link', 'opened the link', 'form bhar diya', 'details bhar di', 'details daal di',
    'filled the form', 'filled in my details', 'entered my details',
  ]),
  ID_SHARED: compile([
    'aadhaar bata diya', 'aadhaar number bata diya', 'aadhaar number de diya', 'aadhaar bhej diya', 'aadhaar card bhej diya',
    'aadhaar ki photo bhej di', 'pan bata diya', 'pan number bata diya', 'pan number de diya', 'pan card bhej diya',
    'shared my aadhaar', 'gave my aadhaar', 'sent my aadhaar', 'shared my pan', 'gave my pan', 'sent my pan',
  ]),
};
export const RECOVERY_IDS = Object.keys(RECOVERY_ACTIONS);
export const RECOVERY_STEPS = 3;

/** Actions the senior says they have already taken, in a stable order. */
export function detectRecoveryActions(text) {
  if (!text) return [];
  const normalized = normalizeText(text);
  return RECOVERY_IDS.filter((id) => RECOVERY_ACTIONS[id].some((re) => {
    re.lastIndex = 0;
    return re.test(normalized) || re.test(text.toLowerCase());
  }));
}

/** Catalog ids for one plan: title + steps. */
export const recoveryEntryIds = (id) => ({
  title: `recovery.${id}.title`,
  steps: Array.from({ length: RECOVERY_STEPS }, (_, i) => `recovery.${id}.${i + 1}`),
});
