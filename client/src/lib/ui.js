/** Picks the Hindi/Hinglish or English string for the current UI language. */
export const pick = (lang, hi, en) => (String(lang).startsWith('en') ? en : hi);
export const isEnglish = (lang) => String(lang).startsWith('en');

export const formatINR = (amount) =>
  amount === null || amount === undefined ? '' : `₹${Number(amount).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

const FORMATTERS = new Map();
/** "28 Nov, 4:21 pm" in the given locale (month names in that language, digits kept as 0-9). */
export const formatISTShort = (iso, locale = 'en-IN') => {
  if (!iso) return '';
  if (!FORMATTERS.has(locale)) {
    FORMATTERS.set(locale, new Intl.DateTimeFormat(`${locale}-u-nu-latn`, {
      timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
    }));
  }
  return FORMATTERS.get(locale).format(new Date(iso));
};

/** "10 minutes ago" in the interface language, from a minute count. */
export const formatAgo = (minutes, t) => {
  const m = Math.max(0, Math.round(Number(minutes)));
  if (m < 2) return t('time.justNow');
  if (m < 60) return t('time.minutesAgo', { n: m });
  if (m < 1440) return t('time.hoursAgo', { n: Math.round(m / 60) });
  return t('time.daysAgo', { n: Math.round(m / 1440) });
};

export const cx = (...parts) => parts.filter(Boolean).join(' ');

/** Copies text, falling back to a hidden textarea on non-secure origins (e.g. http://<LAN-IP>:3000). */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy path */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

/** The 11 languages Kavach hears and speaks, named in their own script. */
export const LANGUAGE_NAMES = {
  'hi-IN': 'हिंदी', 'en-IN': 'English', 'bn-IN': 'বাংলা', 'ta-IN': 'தமிழ்', 'te-IN': 'తెలుగు', 'kn-IN': 'ಕನ್ನಡ',
  'ml-IN': 'മലയാളം', 'mr-IN': 'मराठी', 'gu-IN': 'ગુજરાતી', 'pa-IN': 'ਪੰਜਾਬੀ', 'od-IN': 'ଓଡ଼ିଆ',
};
export const isRegionalLanguage = (code) => Boolean(code) && !['hi-IN', 'en-IN'].includes(code) && Boolean(LANGUAGE_NAMES[code]);
