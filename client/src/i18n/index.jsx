/**
 * Interface language for Kavach: 11 Indian languages, with Hindi in Devanagari or Hinglish.
 *
 * Dictionaries live next to this file (en.json is the source; hi.json and hi-Latn.json are
 * hand-written; the 9 regional files are machine-translated by `npm run i18n:translate` and
 * marked for review). Missing strings fall back to English, so a partly translated language
 * still works.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './en.json';

const FILES = import.meta.glob('./*.json', { eager: true, import: 'default' });
const DICTS = Object.fromEntries(Object.entries(FILES).map(([file, dict]) => [file.replace(/^\.\/|\.json$/g, ''), dict]));

/** Languages Kavach can show, hear and speak. `speech` is the BCP-47 code used for voice. */
export const LANGUAGES = [
  { code: 'hi', native: 'हिंदी', english: 'Hindi', speech: 'hi-IN' },
  { code: 'en', native: 'English', english: 'English', speech: 'en-IN' },
  { code: 'bn', native: 'বাংলা', english: 'Bengali', speech: 'bn-IN' },
  { code: 'mr', native: 'मराठी', english: 'Marathi', speech: 'mr-IN' },
  { code: 'te', native: 'తెలుగు', english: 'Telugu', speech: 'te-IN' },
  { code: 'ta', native: 'தமிழ்', english: 'Tamil', speech: 'ta-IN' },
  { code: 'gu', native: 'ગુજરાતી', english: 'Gujarati', speech: 'gu-IN' },
  { code: 'kn', native: 'ಕನ್ನಡ', english: 'Kannada', speech: 'kn-IN' },
  { code: 'ml', native: 'മലയാളം', english: 'Malayalam', speech: 'ml-IN' },
  { code: 'pa', native: 'ਪੰਜਾਬੀ', english: 'Punjabi', speech: 'pa-IN' },
  { code: 'od', native: 'ଓଡ଼ିଆ', english: 'Odia', speech: 'od-IN' },
];
export const languageByCode = (code) => LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
/** 'ta-IN' / 'or-IN' → 'ta' / 'od' */
export const codeFromSpeech = (speech) => {
  const base = String(speech ?? '').toLowerCase().split('-')[0];
  const code = base === 'or' ? 'od' : base;
  return LANGUAGES.some((l) => l.code === code) ? code : null;
};
export const isMachineTranslated = (code) => Boolean(DICTS[code]?._meta?.machineTranslated);
/** A string from a specific language's dictionary (e.g. the spoken-language filler). */
export const tFor = (code, key) => (DICTS[code] ?? en)[key] ?? en[key] ?? key;

/** Which speech language a typed sentence is in, from its script (Latin → Hindi/English rules). */
const SCRIPT_RANGES = [
  ['bn', /[\u0980-\u09FF]/], ['pa', /[\u0A00-\u0A7F]/], ['gu', /[\u0A80-\u0AFF]/], ['od', /[\u0B00-\u0B7F]/],
  ['ta', /[\u0B80-\u0BFF]/], ['te', /[\u0C00-\u0C7F]/], ['kn', /[\u0C80-\u0CFF]/], ['ml', /[\u0D00-\u0D7F]/],
];
export function speechLanguageForText(text, uiBase) {
  for (const [code, re] of SCRIPT_RANGES) if (re.test(text)) return languageByCode(code).speech;
  if (/[\u0900-\u097F]/.test(text)) return uiBase === 'mr' ? 'mr-IN' : 'hi-IN';
  return 'hi-IN'; // Hinglish or English: the rule engine tells them apart itself
}

const read = (key, fallback) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
};

const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [base, setBase] = useState(() => {
    const stored = read('kavach.ui', 'hi');
    return LANGUAGES.some((l) => l.code === stored) ? stored : 'hi';
  });
  const [hindiScript, setHindiScript] = useState(() => (read('kavach.hindiScript', 'deva') === 'latn' ? 'latn' : 'deva'));

  useEffect(() => write('kavach.ui', base), [base]);
  useEffect(() => write('kavach.hindiScript', hindiScript), [hindiScript]);

  /** The dictionary / display code: 'hi' | 'hi-Latn' | 'en' | 'ta' … */
  const display = base === 'hi' && hindiScript === 'latn' ? 'hi-Latn' : base;
  const language = languageByCode(base);
  /** Locale for dates: Hinglish and English use en-IN; Odia's locale code is "or". */
  const locale = display === 'hi-Latn' || base === 'en' ? 'en-IN' : `${base === 'od' ? 'or' : base}-IN`;

  useEffect(() => {
    document.documentElement.lang = display === 'hi-Latn' ? 'hi-Latn' : base;
  }, [base, display]);

  const t = useCallback(
    (key, vars = {}) => {
      const dict = DICTS[display] ?? en;
      const text = dict[key] ?? en[key] ?? key;
      return text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
    },
    [display],
  );

  const value = useMemo(
    () => ({ t, base, display, locale, language, speech: language.speech, hindiScript, setLanguage: setBase, setHindiScript }),
    [t, base, display, locale, language, hindiScript],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
