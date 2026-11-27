/**
 * Risk engine — decides HOW DANGEROUS an utterance is, and explains why.
 *
 * Model (see docs/DETECTION.md for the full rationale and evaluation):
 *
 *   1. Signal categories, modelled on the stages I4C describes for "digital arrest" and
 *      similar frauds (impersonation → intimidation → isolation → extraction), plus the
 *      channel and greed lures RBI's BE(A)WARE booklet documents:
 *        AUTHORITY   claims to be police / CBI / bank / utility / courier / a relative
 *        URGENCY     arrest, account block, "tonight", accident, penalties
 *        ISOLATION   "don't tell anyone", "stay on the video call"
 *        EXTRACTION  money / fee / deposit demands, links to fill, QR, app installs, credentials
 *        CHANNEL     unknown number, WhatsApp/video call, SMS link, Telegram
 *        LURE        lottery, prize, cashback, double money, part-time "tasks"
 *
 *   2. Hard rules — situations that official guidance says are ALWAYS fraud. Any one of
 *      them makes the verdict CRITICAL on its own, and each cites its source.
 *
 *   3. Combination rules for everything else (CRITICAL / HIGH / CAUTION / SAFE).
 *
 * The engine never claims "safe": the lowest level means "no known warning signs".
 */
import { foldWord, phraseRegex } from './hinglishParser.js';

export const LEVELS = ['SAFE', 'CAUTION', 'HIGH', 'CRITICAL'];
export const levelRank = (level) => LEVELS.indexOf(level);
export const maxLevel = (...levels) => levels.reduce((a, b) => (levelRank(b) > levelRank(a) ? b : a), 'SAFE');

export const SOURCES = {
  RBI_UPI_PIN: {
    label: 'RBI consumer alert (2022): fraudsters send UPI collect requests asking you to enter your PIN to "receive" money',
    url: 'https://rbi.org.in/Scripts/BS_PressReleasedisplay.aspx?prid=53185',
  },
  RBI_CREDENTIALS: {
    label: 'RBI Kehta Hai: your bank never asks for your OTP, PIN, CVV or password',
    url: 'https://website.rbi.org.in/web/rbi/rbi-kehta-hai/fraud-emails-calls-and-smses/sms',
  },
  I4C_DIGITAL_ARREST: {
    label: 'I4C / Ministry of Home Affairs: no agency arrests anyone on a video call or asks for money to "verify" them',
    url: 'https://en.wikipedia.org/wiki/Digital_arrest_scam',
  },
  RBI_BEAWARE: {
    label: 'RBI BE(A)WARE booklet: screen-sharing / remote-access app frauds, lottery and prize frauds',
    url: 'https://website.rbi.org.in/documents/87730/39016390/BEAWARE07032022.pdf',
  },
};

// ---------------------------------------------------------------------------
// Signal categories
// ---------------------------------------------------------------------------

// Building blocks for grammatical patterns over normalized text.
const W = '[a-z0-9₹,.\\-]+'; // one word in normalized text
const AMOUNT = '(?:₹\\s?\\d[\\d,]*|\\d[\\d,]{2,}|\\d+\\s?(?:k|hazaar|hazar|hajar|lakh|lac|thousand)|(?:ek|do|teen|char|paanch|das|bees|pachaas|sau)\\s(?:hazaar|hazar|lakh))';

const OFFICIAL_AUTHORITY = [
  'police', 'mumbai police', 'delhi police', 'cbi', 'ed officer', 'enforcement directorate', 'ncb', 'narcotics', 'customs',
  'crime branch', 'cyber cell', 'cyber crime department', 'trai', 'telecom department', 'rbi', 'reserve bank', 'supreme court',
  'high court', 'court', 'judge', 'magistrate', 'income tax officer', 'income tax department', 'government officer',
  'sarkari officer', 'inspector', 'daroga', 'thana', 'police station', 'ips officer', 'ministry',
];
const OTHER_AUTHORITY = [
  'bank manager', 'bank se call', 'bank se phone', 'bank se message', 'bank wale', 'bank ka call', 'bank official',
  'bank officer', 'customer care', 'customer support', 'kyc department', 'electricity department', 'bijli vibhag',
  'bijli office', 'electricity officer', 'electricity board', 'fedex', 'dhl', 'bluedart', 'blue dart', 'courier company',
  'army officer', 'fauji', 'hr manager', 'recruiter', 'aapka beta', 'aapki beti', 'your son', 'your daughter',
  'bete ki awaaz', 'beti ki awaaz', 'pote ki awaaz', 'beta bol raha',
  // Generic impersonation markers — the claim itself is the signal.
  /(?<![a-z])(?:claiming to be|claims to be|pretending to be|posing as|calling from|i am from|i'm from|this is from)(?![a-z])/,
  /(?<![a-z])main\s+(?:\S+\s+){1,3}(?:se|ka|ki)\s+(?:hoon|hun|hu)(?![a-z])/,
  /(?<![a-z])khud\s+ko\s+(?:\S+\s+){1,3}bata\w*/,
];

export const CATEGORIES = {
  AUTHORITY: {
    label: { hi: 'Khud ko police / bank / officer / rishtedaar bata rahe hain', en: 'Claims to be police, a bank, an official or a relative' },
    phrases: [...OFFICIAL_AUTHORITY, ...OTHER_AUTHORITY],
  },
  URGENCY: {
    label: { hi: 'Darr ya jaldbaazi ka dabaav', en: 'Threats or pressure to act fast' },
    phrases: [
      'arrest', 'giraftar', 'giraftaar', 'warrant', 'jail', 'case darj', 'case file', 'fir darj', 'fir file', 'illegal', 'drugs',
      'money laundering', 'account block', 'account band', 'account suspend', 'account freeze', 'account blocked',
      'connection kat', 'bijli kat', 'light kat', 'aaj raat', 'tonight', 'turant', 'immediately', 'urgent', 'urgently',
      'jaldi', 'abhi ke abhi', 'do ghante mein', '24 ghante', 'last chance', 'expire', 'expired', 'penalty', 'jurmana',
      'fine lagega', 'accident', 'hospital', 'operation', 'emergency', 'sim band', 'number band', 'pakda gaya', 'musibat',
      'band ho jayega', 'band ho jaayega', 'band ho jayegi', 'block ho jayega', 'block ho jayegi', 'band kar denge',
      /(?<![a-z])(?:will|would|shall)\s+be\s+(?:blocked|cut|disconnected|suspended|closed|deactivated|frozen|cancelled|terminated|seized|arrested)(?![a-z])/,
      /(?<![a-z])(?:is|has been|have been|got|was)\s+(?:blocked|suspended|deactivated|frozen|seized)(?![a-z])/,
      /(?<![a-z])(?:band|block|suspend|kat|cut|deactivate|freeze|seal)\s+(?:ho|kar)\s+(?:jaye?ga|jaye?gi|jaa?enge|jaa?ega|jaa?egi|denge|dega|degi)(?![a-z])/,
      /(?<![a-z])(?:suspend|block|band|cancel)\s+(?:hoga|hogi|honge)(?![a-z])/,
    ],
  },
  ISOLATION: {
    label: { hi: 'Baat chhupane ya call par bane rehne ko kaha', en: 'Told to keep it secret or stay on the call' },
    phrases: [
      'kisi ko mat batana', 'kisi ko nahi batana', 'kisi ko mat bataiye', "don't tell anyone", 'do not tell anyone',
      'dont tell anyone', 'ghar walon ko mat', 'family ko mat', 'parivaar ko mat', 'call mat kaatna', 'call cut mat',
      'phone mat kaatna', 'phone mat rakhna', 'stay on call', 'stay on the call', 'camera on', 'video on rakho',
      'camera band mat', 'confidential', 'secret rakhna', 'keep it secret', 'keep this a secret', 'keep this secret',
      'not to tell', 'gupt', 'akele rehna', 'room band',
      /(?<![a-z])(?:mummy|papa|mumma|maa|bete|beti|bahu|husband|wife|pati|patni|family|ghar|kisi)\s+(?:ko|se)\s+(?:mat|na|nahi)\s+(?:batana|bataiye|batao|bolna|kehna)(?![a-z])/,
      /(?<![a-z])(?:don'?t|do not|not to)\s+(?:tell|inform)\s+(?:anyone|anybody|your|his|her|my)(?![a-z])/,
      /(?<![a-z])(?:stay|remain|be)\s+on\s+(?:the\s+)?(?:call|video|camera|skype|zoom)(?![a-z])/,
      /(?<![a-z])phone\s+mat\s+(?:kaatna|katna|kaato|rakhna)(?![a-z])/,
    ],
  },
  EXTRACTION: {
    label: { hi: 'Paise, fees, OTP/PIN, link ya app maanga', en: 'Asks for money, a fee, OTP/PIN, a link or an app' },
    phrases: [], // assembled from the sub-lists below
  },
  CHANNEL: {
    label: { hi: 'Anjaan number, WhatsApp/video call ya link', en: 'Unknown number, WhatsApp/video call or a link' },
    phrases: [
      'unknown number', 'anjaan number', 'naye number', 'new number', 'whatsapp call', 'whatsapp video', 'video call',
      'international number', 'plus 92', '+92', 'link bheja', 'sms link', 'this link', 'is link', 'telegram',
      'personal number', 'naya number', 'skype', 'zoom call', 'click here',
      /(?<![a-z])is\s+number\s+(?:pe|par|se)\s+(?:\S+\s+){0,2}call(?![a-z])/,
      /(?<![a-z])call\s+(?:back\s+)?(?:on\s+)?(?:this|the\s+given)\s+number(?![a-z])/,
      /(?<![a-z])call\s+(?:mr|mrs|ms|sir|officer)?\s*\S+\s+on\s+\d{10}(?![0-9])/,
    ],
  },
  LURE: {
    label: { hi: 'Inaam, lottery, double paisa ya naukri ka laalach', en: 'Prize, lottery, "double money" or job lure' },
    phrases: [
      'lottery', 'kaun banega crorepati lottery', 'lucky draw', 'scratch card', 'prize', 'inaam', 'jeet gaye', 'jeeta hai',
      'you won', 'you have won', 'cashback', 'refund pending', 'pending refund', 'refund claim', 'claim your refund', 'paisa double',
      'paise double', 'double money', 'high return', 'guaranteed return', 'part time job', 'work from home',
      'ghar baithe', 'roz kamao', 'earn daily', 'youtube like', 'like karo', 'prepaid task', 'investment plan',
      'trading tips', 'stock tips', 'loan approved', 'loan approve', 'pre approved loan', 'free gift', 'gift bheja',
      'sent you a gift', 'sent me a gift', 'gift sent', 'kbc lottery', 'kbc winner', 'kbc prize', 'kbc se call',
      'youtube video like', 'video like karne', 'har like', 'per like', 'lucky winner', 'selected for a prize',
    ],
  },
};

// EXTRACTION sub-types (used by the rules, and merged into the EXTRACTION category).
const MONEY_DEMAND = [
  'transfer karo', 'transfer kar do', 'transfer kijiye', 'paise bhejo', 'paisa bhejo', 'rupaye bhejo', 'paise bhej do',
  'send money', 'transfer money', 'transfer the money', 'pay karo', 'payment karo', 'payment kar do', 'fee bharo',
  'fees bharo', 'fee bharni', 'fees bharni', 'fee bhar do', 'tax bharo', 'tax bharna', 'charge lagega', 'processing fee',
  'registration fee', 'clearance fee', 'customs fee', 'security deposit', 'deposit karo', 'deposit kar do', 'jama karo',
  'advance do', 'advance bhejo', 'bail', 'verification ke liye paise', 'verification ke liye transfer', 'verification ke liye bhejo',
  'verification amount', 'jurmana bharo', 'jurmana bhariye', 'jurmana bharna', 'fine pay karo', 'paise chahiye',
  'paison ki zaroorat', 'needs money', 'need money urgently', 'wapas mil jayega',
  'wapas kar denge', 'refund kar denge', 'paise maang', 'paise mang', 'paisa maang', 'maang rahe', 'maang raha',
  'pay a fee', 'pay the fee', 'pay fine', 'pay a fine', 'fine bharo', 'transfer for verification',
  new RegExp(`${AMOUNT}(?:\\s+${W}){0,3}?\\s+(?:chahiye|chahie|bhejo|bhej\\s+do|bhej\\s+dijiye|transfer\\s+karo|transfer\\s+kar\\s+do|de\\s+do|jama\\s+kar\\w*|pay\\s+karo|bharo|bharne|bharna|deposit)(?![a-z])`),
  /(?<![a-z])(?:need|needs|must|have to|asked me to)\s+(?:to\s+)?(?:pay|transfer|send|deposit)(?![a-z])/,
];
const FEE_WORDS = ['fee', 'fees', 'tax', 'taxes', 'charge', 'charges', 'deposit', 'advance', 'processing', 'registration', 'clearance', 'jama', 'shulk'];
const SAFE_ACCOUNT = ['safe account', 'rbi account', 'secure account', 'government account', 'sarkari account', 'verification account', 'escrow account'];
const LINK_ACTION = [
  'link par click', 'link pe click', 'link pe jaake', 'link par jaake', 'click karo', 'click kijiye', 'click the link',
  'click on the link', 'link kholo', 'link khol', 'form bharo', 'details bharo', 'details daalo', 'details dalo',
  'app download karo', 'app install karo', 'download the app', 'install the app',
  /(?<![a-z])(?:install|download)\s+(?:an|the|this|that|ek|yeh|ye|is)?\s*app(?![a-z])/,
  /(?<![a-z])app\s+(?:called|named|ka\s+naam)(?![a-z])/,
  /(?<![a-z])click\s+(?:here|on\s+this|this)(?![a-z])/,
];
// Weaker actions: count as a demand, but not as a strong one on their own
// ("pote ne WhatsApp install karke diya" is normal).
const WEAK_ACTION = ['install karke', 'download karke', 'install kar lo', 'download kar lo', 'install kar do', 'download kar do'];
const REMOTE_ACCESS = [
  'anydesk', 'any desk', 'teamviewer', 'team viewer', 'quicksupport', 'quick support', 'rustdesk', 'rust desk', 'airdroid',
  'screen share', 'screen sharing', 'remote access', 'apk', 'apk file',
  /(?<![a-z])share\s+(?:my|your|the|apni|apna)?\s*screen(?![a-z])/,
  /(?<![a-z])screen\s+(?:dikhao|dikhaiye|share\s+karo)(?![a-z])/,
];
// Being SENT a QR or TOLD to scan / approve is a signal; paying at a shop with a QR is not.
// Being SENT a QR or a collect request is a signal. "Scan karo aur pay karo" at a shop is not —
// scanning only matters when it is tied to RECEIVING money (see PIN_TO_RECEIVE).
const QR_COLLECT = ['qr bheja', 'qr code bheja', 'qr bhej', 'qr code bhej', 'sent a qr', 'sent me a qr', 'collect request', 'payment request', 'request accept', 'approve karo', 'approve kar do'];
const QR_ANY = ['qr code', 'qr', 'scan', 'scan karo', 'scan kijiye', 'scan karke', ...QR_COLLECT];
const PIN_WORDS = ['upi pin', 'pin'];
const RECEIVE_CONTEXT = [
  'aayenge', 'aayega', 'aa jayenge', 'aa jayega', 'milenge', 'milega', 'mil jayenge', 'mil jayega', 'receive', 'receiving',
  'to receive', 'credit ho', 'credited', 'paise lene', 'payment lene', 'refund', 'cashback', 'to get money',
  'to get the money', 'account mein aayenge', 'paise milenge',
  // The other side "sending" you money (the army-buyer / 1-rupee trick) is also a receive context.
  'bhejta hoon', 'bhejta hun', 'bhej raha hoon', 'bhej raha hun', 'bhejenge', 'i will send', 'i am sending', 'will send you',
];
const DIGITAL_ARREST = ['digital arrest', 'digitally arrested', 'digital giraftari'];

CATEGORIES.EXTRACTION.phrases = [...MONEY_DEMAND, ...SAFE_ACCOUNT, ...LINK_ACTION, ...WEAK_ACTION, ...REMOTE_ACCESS, ...QR_COLLECT];

// ---------------------------------------------------------------------------
// Matching helpers
// ---------------------------------------------------------------------------

// Phrase lists may mix plain phrases (spelling-tolerant, see phraseRegex) and RegExps for
// grammatical patterns ("will be blocked / cut / suspended", "<amount> … chahiye").
const compile = (phrases) =>
  phrases.map((p) => (p instanceof RegExp ? { phrase: p.source.slice(0, 40), re: new RegExp(p.source, 'g') } : { phrase: p, re: phraseRegex(p) }));
const COMPILED = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, compile(v.phrases)]));
const C = {
  official: compile(OFFICIAL_AUTHORITY),
  money: compile(MONEY_DEMAND),
  fee: compile(FEE_WORDS),
  safeAccount: compile(SAFE_ACCOUNT),
  link: compile(LINK_ACTION),
  remote: compile(REMOTE_ACCESS),
  qr: compile(QR_COLLECT),
  qrAny: compile(QR_ANY),
  pin: compile(PIN_WORDS),
  receive: compile(RECEIVE_CONTEXT),
  digitalArrest: compile(DIGITAL_ARREST),
  merchant: compile(['dukaan', 'dukan', 'shop', 'shopkeeper', 'kirana', 'sabzi', 'sabji', 'petrol pump', 'medical store', 'chemist', 'restaurant', 'canteen', 'counter', 'cashier', 'bill counter', 'mall']),
};

/** All non-overlapping matches (longest first), so "mumbai police" is not also counted as "police". */
function matchSpans(text, compiled) {
  const hits = [];
  for (const { phrase, re } of compiled) {
    for (const m of text.matchAll(re)) hits.push({ phrase, match: m[0].trim(), start: m.index, end: m.index + m[0].length });
  }
  hits.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  const kept = [];
  for (const h of hits) if (!kept.some((k) => h.start < k.end && h.end > k.start)) kept.push(h);
  return kept.sort((a, b) => a.start - b.start);
}
const any = (text, compiled) => matchSpans(text, compiled).length > 0;

// ---------------------------------------------------------------------------
// Credential requests vs advice
// ---------------------------------------------------------------------------

const CREDENTIALS = compile([
  'otp', 'o t p', 'upi pin', 'atm pin', 'mpin', 'pin', 'cvv', 'password', 'passcode', 'card number', 'card ka number',
  'card details', 'login id', '16 digit number', '16 digit', 'expiry date', 'expiry', 'net banking id', 'aadhaar otp',
]);
const REQUEST_VERBS = new Set(
  [
    'batao', 'bataiye', 'bataao', 'bolo', 'bhejo', 'daalo', 'dalo', 'daaliye', 'dijiye', 'maang', 'mang', 'maange', 'mange',
    'maangi', 'maanga', 'manga', 'poocha', 'puchha', 'pucha', 'poochha', 'puchh', 'poochh', 'ask', 'asks', 'asking', 'asked',
    'wants', 'want', 'need', 'needs', 'chahiye', 'tell', 'give', 'send', 'sunao', 'read', 'padho', 'enter', 'type',
  ].map(foldWord),
);
const REQUEST_PAIRS = [['bata', 'do'], ['bol', 'do'], ['bhej', 'do'], ['daal', 'do'], ['dal', 'do'], ['de', 'do'], ['share', 'karo'], ['share', 'kar'], ['share', 'kijiye'], ['share', 'the'], ['share', 'your'], ['share', 'my']].map((p) => p.map(foldWord));
// Compared on the RAW word: folding would turn "naya" (new) into "na" (not).
const NEGATIONS = new Set(['mat', 'nahi', 'nahin', 'nahee', 'na', 'never', 'dont', "don't", 'not', 'kabhi']);
// Subjects only — "mera / my PIN" is possessive and says nothing about who is asking.
const FIRST_PERSON_SUBJECT = new Set(['i', 'we', 'main', 'mujhe', 'hum', 'humein', 'maine'].map(foldWord));
const FIRST_PERSON_Q = new Set(['dun', 'du', 'karun', 'karu', 'bataun', 'bhejun', 'dalun', 'dalu'].map(foldWord));

const rawWordsOf = (s) => s.match(/[a-z']+/g) ?? [];

/**
 * Classifies each OTP/PIN/CVV/password mention:
 *  - "request": someone is asking for it ("OTP batao", "they asked for my PIN")
 *  - "question": the user asks whether to share it ("OTP daal doon kya?", "should I share…")
 *  - "advice":   a warning not to share it ("OTP kisi ko mat batana", "never share your OTP")
 */
export function classifyCredentialMentions(text) {
  const results = [];
  for (const span of matchSpans(text, CREDENTIALS)) {
    const rawBefore = rawWordsOf(text.slice(Math.max(0, span.start - 45), span.start)).slice(-5);
    const rawAfter = rawWordsOf(text.slice(span.end, span.end + 50)).slice(0, 6);
    const raw = [...rawBefore, null, ...rawAfter]; // null marks the credential position
    const window = raw.map((w) => (w ? foldWord(w) : null));
    const after = rawAfter.map(foldWord);
    let kind = null;

    const isNegatedAt = (idx) => [raw[idx - 1], raw[idx - 2]].some((w) => w && NEGATIONS.has(w));
    // "I need my PIN" / "mujhe naya PIN chahiye" is the user talking, not someone asking.
    const isFirstPersonAt = (idx) => window.slice(Math.max(0, idx - 4), idx).some((w) => w && FIRST_PERSON_SUBJECT.has(w));
    for (let i = 0; i < window.length && kind !== 'request'; i += 1) {
      const w = window[i];
      if (!w) continue;
      const pair = REQUEST_PAIRS.some(([a, b]) => w === a && window[i + 1] === b);
      if ((REQUEST_VERBS.has(w) || pair) && !isNegatedAt(i) && !isFirstPersonAt(i)) kind = 'request';
    }
    if (!kind) {
      const q = after.findIndex((w) => FIRST_PERSON_Q.has(w));
      if ((q >= 0 && after[q + 1] === 'kya') || /should i\s*(?:share|give|tell|enter|send)/.test(text.slice(Math.max(0, span.start - 30), span.start))) kind = 'question';
    }
    if (!kind && raw.some((w) => w && NEGATIONS.has(w))) kind = 'advice';
    results.push({ ...span, kind: kind ?? 'mention' });
  }
  return results;
}

// ---------------------------------------------------------------------------
// Hard rules
// ---------------------------------------------------------------------------

export const HARD_RULES = [
  {
    id: 'PIN_TO_RECEIVE',
    title: { hi: 'Paise lene ke liye PIN daalne / QR scan karne ko kaha', en: 'Asked to enter a PIN or scan a QR code to RECEIVE money' },
    why: { hi: 'UPI PIN sirf paise bhejne ke liye hota hai — lene ke liye kabhi nahi.', en: 'A UPI PIN only ever sends money out — it is never needed to receive money.' },
    source: SOURCES.RBI_UPI_PIN,
    test: (t, ctx) => (any(t, C.pin) || any(t, C.qrAny)) && any(t, C.receive) && !ctx.onlyAdvice,
  },
  {
    id: 'CREDENTIAL_REQUEST',
    title: { hi: 'OTP / PIN / CVV / password maanga', en: 'Someone asked for an OTP, PIN, CVV or password' },
    why: { hi: 'Bank, police ya koi bhi asli sanstha kabhi OTP, PIN ya CVV nahi maangti.', en: 'No bank, police or genuine organisation ever asks for your OTP, PIN or CVV.' },
    source: SOURCES.RBI_CREDENTIALS,
    test: (t, ctx) => ctx.credentials.some((c) => c.kind === 'request'),
  },
  {
    id: 'DIGITAL_ARREST',
    title: { hi: '"Digital arrest" ya officer ne video call par paise maange', en: '"Digital arrest", or an "official" demanding money or a video call' },
    why: { hi: 'Koi bhi police, CBI ya court video call par arrest nahi karta, na paise maangta hai.', en: 'No police, CBI or court arrests anyone on a video call or asks for money.' },
    source: SOURCES.I4C_DIGITAL_ARREST,
    test: (t, ctx) =>
      any(t, C.digitalArrest) ||
      (ctx.official && (ctx.cats.EXTRACTION || ctx.cats.ISOLATION || /video call/.test(t) || ctx.credentials.some((c) => c.kind !== 'advice' && c.kind !== 'mention'))),
  },
  {
    id: 'REMOTE_ACCESS',
    title: { hi: 'Screen share / AnyDesk / APK app install karne ko kaha', en: 'Asked to install a screen-sharing app or an APK file' },
    why: { hi: 'Aisi app chor ko aapke phone ka poora control de deti hai.', en: 'These apps hand the fraudster full control of your phone.' },
    source: SOURCES.RBI_BEAWARE,
    test: (t) => any(t, C.remote),
  },
  {
    id: 'SAFE_ACCOUNT',
    title: { hi: '"Safe / RBI account" mein paise daalne ko kaha', en: 'Asked to move money to a "safe" or "RBI" account' },
    why: { hi: 'Aisa koi sarkari "safe account" hota hi nahi.', en: 'There is no such thing as a government "safe account".' },
    source: SOURCES.I4C_DIGITAL_ARREST,
    test: (t) => any(t, C.safeAccount),
  },
  {
    id: 'SECRECY_WITH_DEMAND',
    title: { hi: 'Paise / OTP maange aur kisi ko na batane ko kaha', en: 'Demanded money or an OTP and told you to keep it secret' },
    why: { hi: 'Parivaar se door rakhna dhokhebaazon ka sabse aam tareeka hai.', en: 'Cutting victims off from family is a core step in these frauds.' },
    source: SOURCES.I4C_DIGITAL_ARREST,
    test: (t, ctx) => ctx.cats.ISOLATION && (ctx.cats.EXTRACTION || ctx.credentials.some((c) => c.kind === 'request' || c.kind === 'question')),
  },
  {
    id: 'PAY_TO_RECEIVE',
    title: { hi: 'Inaam / refund / naukri ke liye pehle fees maangi', en: 'Asked to pay a fee first to get a prize, refund, loan or job' },
    why: { hi: 'Asli inaam ya refund ke liye pehle paise kabhi nahi dene padte.', en: 'A genuine prize or refund never requires you to pay first.' },
    source: SOURCES.RBI_BEAWARE,
    test: (t, ctx) => ctx.cats.LURE && (any(t, C.fee) || any(t, C.money)),
  },
];

// ---------------------------------------------------------------------------
// Assessment
// ---------------------------------------------------------------------------

/**
 * @param {string} normalized  output of normalizeText()
 * @returns {{
 *   level: 'SAFE'|'CAUTION'|'HIGH'|'CRITICAL',
 *   categories: string[], signals: Array<{category, phrase}>,
 *   rulesFired: Array<{id, title, why, source}>, credentials: Array<{kind, phrase}>,
 *   reasons: Array<{id, hi, en, source?}>, basis: string
 * }}
 */
export function assessRisk(normalized) {
  const signals = [];
  const cats = {};
  for (const [cat, compiled] of Object.entries(COMPILED)) {
    for (const m of matchSpans(normalized, compiled)) {
      signals.push({ category: cat, phrase: m.phrase, match: m.match });
      cats[cat] = true;
    }
  }
  const credentials = classifyCredentialMentions(normalized);
  const activeCredential = credentials.find((c) => c.kind === 'request' || c.kind === 'question');
  if (activeCredential) {
    cats.EXTRACTION = true;
    signals.push({ category: 'EXTRACTION', phrase: `${activeCredential.phrase} (${activeCredential.kind})`, match: activeCredential.match });
  }
  const ctx = {
    cats,
    credentials,
    official: any(normalized, C.official),
    onlyAdvice: credentials.length > 0 && credentials.every((c) => c.kind === 'advice'),
  };

  const rulesFired = HARD_RULES.filter((r) => r.test(normalized, ctx)).map(({ id, title, why, source }) => ({ id, title, why, source }));
  const present = Object.keys(cats);
  const pressure = ['AUTHORITY', 'URGENCY', 'ISOLATION'].filter((c) => cats[c]);
  const strongExtraction = activeCredential || any(normalized, C.link) || any(normalized, C.qr) || any(normalized, C.remote);

  let level;
  let basis;
  if (rulesFired.length) {
    level = 'CRITICAL';
    basis = `hard rule: ${rulesFired.map((r) => r.id).join(', ')}`;
  } else if (cats.EXTRACTION && pressure.length) {
    level = 'CRITICAL';
    basis = `demand + pressure (${pressure.join(', ')})`;
  } else if (cats.LURE && strongExtraction) {
    level = 'CRITICAL';
    basis = 'lure + link / QR / app / credential demand';
  } else if (present.length >= 3) {
    level = 'CRITICAL';
    basis = `${present.length} warning-sign categories`;
  } else if (cats.EXTRACTION && strongExtraction) {
    level = 'HIGH';
    basis = 'link / QR / app / credential demand';
  } else if (present.length === 2) {
    level = 'HIGH';
    basis = `2 warning-sign categories (${present.join(', ')})`;
  } else if (present.length === 1 && present[0] === 'EXTRACTION' && !strongExtraction && any(normalized, C.merchant)) {
    level = 'SAFE';
    basis = 'payment request in an ordinary shop / bill context';
  } else if (present.length === 1 && (['EXTRACTION', 'ISOLATION'].includes(present[0]) || ctx.official)) {
    // A single sign is worth a pause only when it is a behaviour (a demand, secrecy) or a
    // police/CBI-type official. A lone mention of a hospital, a video call or a bank is ordinary life.
    level = 'CAUTION';
    basis = `1 warning-sign category (${present[0]})`;
  } else if (present.length === 1) {
    level = 'SAFE';
    basis = `only a weak context sign (${present[0]})`;
  } else {
    level = 'SAFE';
    basis = 'no known warning signs';
  }

  const reasons = [
    ...rulesFired.map((r) => ({ id: r.id, hi: r.title.hi, en: r.title.en, whyHi: r.why.hi, whyEn: r.why.en, source: r.source })),
    ...present
      .filter((c) => !(c === 'EXTRACTION' && rulesFired.length))
      .map((c) => ({
        id: c,
        hi: CATEGORIES[c].label.hi,
        en: CATEGORIES[c].label.en,
        // The words actually heard, so the reason is concrete ("mumbai police", "kisi ko mat batana").
        evidence: [...new Set(signals.filter((sg) => sg.category === c).map((sg) => sg.match))].slice(0, 3),
      })),
  ];

  return { level, basis, categories: present, signals, rulesFired, credentials, reasons };
}
