/**
 * Devanagari → Hinglish romanizer.
 *
 * Chrome's hi-IN speech recognizer returns Devanagari ("मेरे एचडीएफसी अकाउंट से 18500 रुपए कट गए"),
 * while people type romanised Hinglish ("mere HDFC account se 18500 rupaye kat gaye"). Kavach
 * converts the former into the latter so one engine understands both.
 *
 * Two layers:
 *  1. A domain dictionary: English loanwords and acronyms as Chrome spells them in Devanagari
 *     (अकाउंट → account, एचडीएफसी → hdfc) plus common Hindi words with irregular spellings.
 *  2. A rule-based transliterator with Hindi schwa deletion (रोकने → rokne, मिनट → minat) for
 *     everything else. Matching downstream is spelling-tolerant (see phraseRegex), so small
 *     vowel differences (gae / gaye) do not matter.
 */

const DICTIONARY = {
  // Acronyms
  'एसबीआई': 'sbi', 'एचडीएफसी': 'hdfc', 'आईसीआईसीआई': 'icici', 'पीएनबी': 'pnb', 'यूपीआई': 'upi', 'ओटीपी': 'otp',
  'क्यूआर': 'qr', 'एपीके': 'apk', 'सीबीआई': 'cbi', 'ईडी': 'ed', 'एनसीबी': 'ncb', 'ट्राई': 'trai', 'केवाईसी': 'kyc',
  'एफआईआर': 'fir', 'आईटीआर': 'itr', 'केबीसी': 'kbc', 'ओएलएक्स': 'olx', 'एटीएम': 'atm', 'यूटीआर': 'utr', 'आईडी': 'id',
  'डीएचएल': 'dhl', 'आईपीपीबी': 'ippb', 'एनईएफटी': 'neft', 'आईएमपीएस': 'imps', 'सीवीवी': 'cvv', 'पीआईएन': 'pin',
  'आरबीआई': 'rbi', 'एनसीआर': 'ncr', 'बीओबी': 'bob',
  // Banks, apps, brands
  'फोनपे': 'phonepe', 'फ़ोनपे': 'phonepe', 'फोनपी': 'phonepe', 'गूगल': 'google', 'जीपे': 'gpay', 'पेटीएम': 'paytm', 'भीम': 'bhim',
  'एक्सिस': 'axis', 'कोटक': 'kotak', 'केनरा': 'canara', 'बड़ौदा': 'baroda', 'बडौदा': 'baroda', 'यूनियन': 'union', 'यस': 'yes',
  'व्हाट्सएप': 'whatsapp', 'व्हाट्सऐप': 'whatsapp', 'वॉट्सऐप': 'whatsapp', 'वॉट्सएप': 'whatsapp', 'टेलीग्राम': 'telegram',
  'यूट्यूब': 'youtube', 'एनीडेस्क': 'anydesk', 'टीमव्यूअर': 'teamviewer', 'फेडएक्स': 'fedex', 'ब्लूडार्ट': 'bluedart',
  'ब्लू': 'blue', 'डार्ट': 'dart', 'मुंबई': 'mumbai', 'दिल्ली': 'delhi',
  // English loanwords
  'अकाउंट': 'account', 'एकाउंट': 'account', 'खाते': 'khate', 'खाता': 'khata', 'ट्रांसफर': 'transfer', 'वीडियो': 'video',
  'कॉल': 'call', 'काल': 'call', 'मैसेज': 'message', 'मेसेज': 'message', 'एसएमएस': 'sms', 'लिंक': 'link', 'क्लिक': 'click',
  'अपडेट': 'update', 'बिल': 'bill', 'बैंक': 'bank', 'कार्ड': 'card', 'डेबिट': 'debit', 'क्रेडिट': 'credit', 'नंबर': 'number',
  'पिन': 'pin', 'कोड': 'code', 'स्कैन': 'scan', 'बायर': 'buyer', 'ऐप': 'app', 'एप': 'app', 'इंस्टॉल': 'install', 'इंस्टाल': 'install',
  'डाउनलोड': 'download', 'स्क्रीन': 'screen', 'शेयर': 'share', 'पार्सल': 'parcel', 'कूरियर': 'courier', 'कोरियर': 'courier',
  'कस्टम्स': 'customs', 'कस्टम': 'customs', 'ड्रग्स': 'drugs', 'पासपोर्ट': 'passport', 'पुलिस': 'police', 'अरेस्ट': 'arrest',
  'वारंट': 'warrant', 'इल्लीगल': 'illegal', 'इलीगल': 'illegal', 'ऑफिसर': 'officer', 'अफसर': 'officer', 'क्राइम': 'crime',
  'ब्रांच': 'branch', 'साइबर': 'cyber', 'सेल': 'cell', 'वेरिफिकेशन': 'verification', 'वेरीफिकेशन': 'verification',
  'टास्क': 'task', 'जॉब': 'job', 'पार्ट': 'part', 'टाइम': 'time', 'लाइक': 'like', 'इन्वेस्टमेंट': 'investment', 'डबल': 'double',
  'कमीशन': 'commission', 'लॉटरी': 'lottery', 'प्राइज': 'prize', 'प्राइज़': 'prize', 'कैशबैक': 'cashback', 'स्क्रैच': 'scratch',
  'लकी': 'lucky', 'ड्रॉ': 'draw', 'फीस': 'fees', 'फी': 'fee', 'प्रोसेसिंग': 'processing', 'रजिस्ट्रेशन': 'registration',
  'टैक्स': 'tax', 'रिफंड': 'refund', 'इनकम': 'income', 'क्लेम': 'claim', 'रिमोट': 'remote', 'फाइल': 'file', 'फ़ाइल': 'file',
  'अर्जेंट': 'urgent', 'हॉस्पिटल': 'hospital', 'अस्पताल': 'hospital', 'एक्सीडेंट': 'accident', 'ऑपरेशन': 'operation',
  'फ्रॉड': 'fraud', 'स्कैम': 'scam', 'सोफा': 'sofa', 'आर्मी': 'army', 'फौजी': 'fauji', 'फोन': 'phone', 'फ़ोन': 'phone', 'पे': 'pe',
  'नेट': 'net', 'बैंकिंग': 'banking', 'पोस्ट': 'post', 'ऑफिस': 'office', 'मीटर': 'meter', 'कनेक्शन': 'connection', 'लाइट': 'light',
  'ब्लॉक': 'block', 'एक्सपायर': 'expire', 'रिवॉर्ड': 'reward', 'पॉइंट्स': 'points', 'लिमिट': 'limit', 'कस्टमर': 'customer',
  'केयर': 'care', 'मैनेजर': 'manager', 'सिम': 'sim', 'केस': 'case', 'जेल': 'jail', 'कैमरा': 'camera', 'ऑन': 'on', 'सेफ': 'safe',
  'सुप्रीम': 'supreme', 'कोर्ट': 'court', 'नारकोटिक्स': 'narcotics', 'मनी': 'money', 'लॉन्ड्रिंग': 'laundering',
  'डिजिटल': 'digital', 'कलेक्ट': 'collect', 'रिक्वेस्ट': 'request', 'रिसीव': 'receive', 'एडवांस': 'advance', 'प्रीपेड': 'prepaid',
  'ट्रेडिंग': 'trading', 'ग्रुप': 'group', 'स्टॉक': 'stock', 'टिप्स': 'tips', 'रिटर्न': 'return', 'प्रॉफिट': 'profit',
  'डिपॉजिट': 'deposit', 'ऑफर': 'offer', 'फ्री': 'free', 'गिफ्ट': 'gift', 'सॉरी': 'sorry', 'एक्चुअली': 'actually', 'मीन': 'mean',
  'वेट': 'wait', 'ऑनलाइन': 'online', 'रेफरेंस': 'reference', 'ट्रांजैक्शन': 'transaction', 'ट्रांजेक्शन': 'transaction',
  'मिनट': 'minute', 'मिनिट': 'minute', 'सेकंड': 'second', 'आवर': 'hour', 'ऑफिशियल': 'official', 'डिपार्टमेंट': 'department',
  'इलेक्ट्रिसिटी': 'electricity', 'पावर': 'power', 'कट': 'kat', 'वॉइस': 'voice', 'वॉयस': 'voice', 'सेम': 'same', 'क्लोन': 'clone',
  'मार्केटप्लेस': 'marketplace', 'क्विकर': 'quikr', 'पैन': 'pan', 'आधार': 'aadhaar', 'कार': 'car', 'होम': 'home', 'वर्क': 'work',
  'फ्रॉम': 'from', 'डेली': 'daily', 'अर्न': 'earn', 'हाई': 'high', 'फाइन': 'fine', 'पेमेंट': 'payment',
  'पेंडिंग': 'pending', 'डिटेल्स': 'details', 'डिटेल': 'details', 'स्टेटस': 'status', 'रिडीम': 'redeem', 'प्रीमियम': 'premium',
  'ब्रांच': 'branch', 'डॉक्यूमेंट्स': 'documents', 'जुर्माना': 'jurmana', 'पासवर्ड': 'password', 'सीवीवी': 'cvv',
  'आई': 'aayi',
  // Hindi words whose common Hinglish spelling differs from a literal transliteration
  'पहले': 'pehle', 'यह': 'yeh', 'ये': 'ye', 'वह': 'woh', 'वो': 'woh', 'है': 'hai', 'हैं': 'hain', 'में': 'mein', 'मैं': 'main',
  'नहीं': 'nahi', 'नही': 'nahi', 'क्या': 'kya', 'कि': 'ki', 'की': 'ki', 'और': 'aur', 'रहे': 'rahe', 'रहा': 'raha', 'रही': 'rahi',
  'गया': 'gaya', 'गई': 'gayi', 'गए': 'gaye', 'गये': 'gaye', 'आए': 'aaye', 'आये': 'aaye', 'आएंगे': 'aayenge', 'आयेंगे': 'aayenge',
  'आएगा': 'aayega', 'आयेगा': 'aayega', 'दूं': 'doon', 'दूँ': 'doon', 'दू': 'du', 'करूं': 'karoon', 'करूँ': 'karoon', 'करू': 'karu', 'करें': 'karein', 'भेजूं': 'bhejoon', 'भेजूँ': 'bhejoon', 'कहा': 'kaha', 'कह': 'keh', 'रुपए': 'rupaye',
  'रुपये': 'rupaye', 'रूपये': 'rupaye', 'रूपए': 'rupaye', 'रुपया': 'rupaya', 'हज़ार': 'hazaar', 'हजार': 'hazaar', 'करोड़': 'crore',
  'डेढ़': 'dedh', 'ढाई': 'dhai', 'आधा': 'aadha', 'आधे': 'aadhe', 'घंटा': 'ghanta', 'घंटे': 'ghante', 'आवाज़': 'awaaz', 'आवाज': 'awaaz',
  'पैसे': 'paise', 'पैसा': 'paisa', 'बेटे': 'bete', 'गिरफ्तार': 'giraftar', 'गिरफ़्तार': 'giraftar', 'रोज़': 'roz', 'ज़रूरी': 'zaroori',
  'ग़लती': 'galti', 'गलती': 'galti', 'माफ़': 'maaf', 'माफ': 'maaf', 'परसों': 'parso', 'सुबह': 'subah', 'दोपहर': 'dopahar',
  'अठारह': 'atharah', 'उन्नीस': 'unnis', 'पच्चीस': 'pachchis', 'छह': 'chhe', 'छः': 'chhe', 'पांच': 'paanch', 'पाँच': 'paanch',
  'ठगी': 'thagi', 'ठग': 'thag', 'लूट': 'loot', 'लुट': 'lut', 'बताइए': 'bataiye', 'बताओ': 'batao', 'मत': 'mat', 'जियो': 'jio',
};

const CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f', 'य़': 'y',
};
const NUKTA_FORMS = { 'क': 'q', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f', 'य': 'y' };
const INDEPENDENT_VOWELS = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'oo', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri', 'ऑ': 'o', 'ऍ': 'e', 'ॲ': 'e',
};
const MATRAS = {
  'ा': 'aa', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri', 'ॉ': 'o', 'ॅ': 'e',
};
const VIRAMA = '्';
const NUKTA = '़';
const NASALS = new Set(['ं', 'ँ']);
const VISARGA = 'ः';
const LABIAL_START = /^(p|ph|b|bh|m|f)/;

/** Rule-based transliteration of one Devanagari word, with Hindi schwa deletion. */
export function transliterateWord(word) {
  const units = [];
  const chars = [...word.normalize('NFC')];
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (CONSONANTS[ch] !== undefined) {
      let latin = CONSONANTS[ch];
      if (chars[i + 1] === NUKTA && NUKTA_FORMS[ch]) {
        latin = NUKTA_FORMS[ch];
        i += 1;
      }
      units.push({ c: latin, v: 'a', inherent: true, nasal: false });
    } else if (MATRAS[ch] !== undefined && units.length) {
      Object.assign(units[units.length - 1], { v: MATRAS[ch], inherent: false });
    } else if (ch === VIRAMA && units.length) {
      Object.assign(units[units.length - 1], { v: '', inherent: false });
    } else if (INDEPENDENT_VOWELS[ch] !== undefined) {
      units.push({ c: '', v: INDEPENDENT_VOWELS[ch], inherent: false, nasal: false });
    } else if (NASALS.has(ch) && units.length) {
      units[units.length - 1].nasal = true;
    } else if (ch === VISARGA && units.length) {
      units[units.length - 1].v += 'h';
    }
  }
  if (!units.length) return '';

  // Schwa deletion, right to left: drop the final inherent "a", then any medial inherent
  // "a" sitting between two syllables that keep their vowels (रोकने → rok·ne, मिनट → mi·nat).
  const last = units[units.length - 1];
  if (units.length > 1 && last.inherent && !last.nasal) last.v = '';
  for (let i = units.length - 2; i >= 1; i -= 1) {
    const u = units[i];
    if (!u.inherent || u.nasal) continue;
    const next = units[i + 1];
    const prev = units[i - 1];
    if (next.c && next.v && prev.v) u.v = '';
  }

  return units
    .map((u, i) => {
      let s = u.c + u.v;
      if (u.nasal) s += LABIAL_START.test(units[i + 1]?.c ?? '') ? 'm' : 'n';
      return s;
    })
    .join('');
}

const DEVANAGARI_WORD_RE = /[ऀ-ॣ॰-ॿ]+/g;

/** Replaces every Devanagari word in `text` with its Hinglish spelling; Latin text and digits pass through. */
export function romanizeDevanagari(text) {
  if (!/[ऀ-ॿ]/.test(text)) return text;
  return text
    .replace(/[।॥]/g, '.')
    .replace(DEVANAGARI_WORD_RE, (word) => DICTIONARY[word] ?? transliterateWord(word));
}
