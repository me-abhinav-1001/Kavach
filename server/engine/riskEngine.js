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
import { checkLinks } from './linkChecker.js';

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
    label: 'Ministry of Home Affairs (PIB, 27 Nov 2024): "digital arrest" scams are run by cyber criminals impersonating police, CBI, RBI and other agencies; I4C blocks their IDs and asks victims to report on 1930 / cybercrime.gov.in',
    url: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2077948',
  },
  RBI_PHISHING: {
    label: 'RBI BE(A)WARE booklet: phishing links that imitate bank and government websites, and app (APK) downloads sent by SMS / WhatsApp',
    url: 'https://website.rbi.org.in/documents/87730/39016390/BEAWARE07032022.pdf',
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
// Someone ELSE calls or messages and claims to be the bank ("someone called saying they are from
// my bank", "SBI se bol raha hoon"). Alone this is a pause (CAUTION + one clarifying question),
// unlike "I went to the bank", which is ordinary life.
const CLAIMED_BANK_CALLER = [
  /(?<![a-z])(?:someone|somebody|a\s+(?:man|woman|lady|person|guy|caller)|an?\s+unknown\s+(?:number|person|caller)|they|he|she|caller)\s+(?:\S+\s+){0,2}?(?:called|rang|messaged|texted|phoned)(?:\s+\S+){0,6}?\s+(?:saying|said|claiming|claimed|told\s+me|telling\s+me)(?:\s+\S+){0,5}?\s+(?:from\s+)?(?:(?:my|your|the)\s+)?(?:bank|sbi|hdfc|icici|axis|kotak|pnb|canara|rbi|reserve\s+bank|bank\s+of\s+baroda|customer\s+care)(?![a-z])/,
  /(?<![a-z])(?:bank|sbi|hdfc|icici|axis|kotak|pnb|canara|rbi)(?:\s+bank)?\s+se\s+bol\s+rah[aei](?![a-z])/,
  /(?<![a-z])(?:bank|sbi|hdfc|icici|axis|kotak|pnb|canara)(?:\s+bank)?\s+(?:se|ka|ki\s+taraf\s+se)\s+(?:call|phone|fone)\s+aaya(?![a-z])/,
];

const OTHER_AUTHORITY = [
  'bank manager', 'bank se call', 'bank se phone', 'bank se message', 'bank wale', 'bank ka call', 'bank official',
  'bank officer', 'customer care', 'customer support', 'kyc department', 'electricity department', 'bijli vibhag',
  'bijli office', 'electricity officer', 'electricity board', 'fedex', 'dhl', 'bluedart', 'blue dart', 'courier company',
  'army officer', 'fauji', 'hr manager', 'recruiter', 'aapka beta', 'aapki beti', 'your son', 'your daughter',
  'bete ki awaaz', 'beti ki awaaz', 'pote ki awaaz', 'beta bol raha',
  'pension office', 'pension department', 'pension vibhag', 'treasury office', 'epfo office', 'india post', 'post office se call',
  'insurance company', 'lic office', 'lic agent', 'delivery company', 'parcel company',
  ...CLAIMED_BANK_CALLER,
  // Generic impersonation markers — the claim itself is the signal.
  /(?<![a-z])(?:claiming to be|claims to be|pretending to be|posing as|calling from|i am from|i'm from|this is from)(?![a-z])/,
  /(?<![a-z])main\s+(?:\S+\s+){1,3}(?:se|ka|ki)\s+(?:hoon|hun|hu)(?![a-z])/,
  /(?<![a-z])khud\s+ko\s+(?:\S+\s+){1,3}bata\w*/,
  /(?<![a-z])(?:fir|case)\s+(?:has|have|had)\s+been\s+(?:lodged|registered|filed)(?![a-z])/,
  /(?<![a-z])(?:fir|case)\s+(?:\S+\s+){0,3}against\s+(?:you|your|me|my|him|her)(?![a-z])/,
  /(?<![a-z])(?:fir|case)\s+(?:\S+\s+){0,3}(?:registered|lodged|filed)\s+in\s+(?:your|my)\s+name(?![a-z])/,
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
      'galti se aapke account', 'galti se aa gaye', 'galti se aa gaya', 'galti se bhej diye', 'galti se bhej diya', 'galti se transfer',
      'wrong transfer', 'sent by mistake', 'by mistake sent', 'mistakenly sent', 'mistakenly transferred', 'transferred by mistake',
      'parcel ruka', 'parcel ruk gaya', 'parcel hold', 'parcel on hold', 'parcel return ho', 'pension ruk', 'pension band',
      'band ho jayega', 'band ho jaayega', 'band ho jayegi', 'block ho jayega', 'block ho jayegi', 'band kar denge',
      /(?<![a-z])(?:will|would|shall)\s+be\s+(?:blocked|cut|disconnected|suspended|closed|deactivated|frozen|cancelled|terminated|seized|arrested)(?![a-z])/,
      /(?<![a-z])(?:is|has been|have been|got|was)\s+(?:blocked|suspended|deactivated|frozen|seized)(?![a-z])/,
      /(?<![a-z])(?:band|block|suspend|kat|cut|deactivate|freeze|seal)\s+(?:ho|kar)\s+(?:jaye?ga|jaye?gi|jaa?enge|jaa?ega|jaa?egi|denge|dega|degi)(?![a-z])/,
      /(?<![a-z])(?:suspend|block|band|cancel)\s+(?:hoga|hogi|honge)(?![a-z])/,
      'heart attack', 'police custody', 'in custody', 'terror funding', 'terror financing', 'terrorist funding', 'narcotics', 'power cut',
      /(?<![a-z])(?:will|would|shall|going\s+to)\s+(?:be\s+)?(?:shut|turned|switched|cut)\s+off(?![a-z])/,
      /(?<![a-z])(?:will|would|shall|going\s+to)\s+(?:turn|switch|shut|cut)\s+off(?![a-z])/,
      /(?<![a-z])(?:might|may|will|would|could)\s+get\s+(?:blocked|cut|disconnected|suspended|closed|deactivated|frozen)(?![a-z])/,
      /(?<![a-z])going\s+to\s+(?:close|block|cut|disconnect|suspend|freeze|deactivate|seize|arrest)(?![a-z])/,
      /(?<![a-z])(?:get|have)\s+(?:the\s+|your\s+|my\s+)?(?:connection|power|electricity|account|card|sim)\s+(?:restored|reconnected|unblocked|reactivated)(?![a-z])/,
    ],
  },
  ISOLATION: {
    label: { hi: 'Baat chhupane ya call par bane rehne ko kaha', en: 'Told to keep it secret or stay on the call' },
    phrases: [
      'kisi ko mat batana', 'kisi ko nahi batana', 'kisi ko mat bataiye', "don't tell anyone", 'do not tell anyone',
      'dont tell anyone', 'ghar walon ko mat', 'family ko mat', 'parivaar ko mat', 'call mat kaatna', 'call cut mat',
      'phone mat kaatna', 'phone mat rakhna', 'stay on call', 'stay on the call', 'camera on', 'video on rakho',
      'camera band mat', 'confidential', 'secret rakhna', 'keep it secret', 'keep this a secret', 'keep this secret',
      'not to tell', 'gupt', 'akele rehna', 'room band', 'disconnect mat', 'disconnect nahi karna', "don't disconnect",
      'do not disconnect', 'dont disconnect', 'call mat kaato', 'line par bane raho', 'line pe raho',
      /(?<![a-z])(?:mummy|papa|mumma|maa|bete|beti|bahu|husband|wife|pati|patni|family|ghar|kisi)\s+(?:ko|se)\s+(?:mat|na|nahi)\s+(?:batana|bataiye|batao|bolna|kehna)(?![a-z])/,
      /(?<![a-z])(?<!did\s)(?<!didn'?t\s)(?:don'?t|do not|not to|not)\s+(?:tell|inform)\s+(?:anyone|anybody|your|his|her|my|mom|dad|mummy|papa)(?![a-z])/,
      /(?<![a-z])not\s+(?:to\s+)?(?:be\s+)?disclosed?(?![a-z])/,
      /(?<![a-z])keep\s+(?:the\s+|your\s+)?(?:video|camera)(?![a-z])/,
      /(?<![a-z])(?:keep|kept)\s+(?:\S+\s+){0,2}secret(?![a-z])|(?<![a-z])secret\s+(?:\S+\s+){0,3}kept(?![a-z])/,
      /(?<![a-z])(?:stay|remain|be)\s+on\s+(?:the\s+)?(?:call|video|camera|skype|zoom)(?![a-z])/,
      /(?<![a-z])phone\s+mat\s+(?:kaatna|katna|kaato|rakhna)(?![a-z])/,
      /(?<![a-z])(?:must|should|cannot|can't|must\s+not|not\s+to|do\s+not|don'?t)\s+(?:not\s+)?(?:disconnect|hang\s+up|cut\s+the\s+call|end\s+the\s+call)(?![a-z])/,
    ],
  },
  EXTRACTION: {
    label: { hi: 'Paise, fees, OTP/PIN, PAN/Aadhaar, link ya app maanga', en: 'Asks for money, a fee, OTP/PIN, PAN/Aadhaar details, a link or an app' },
    phrases: [], // assembled from the sub-lists below
  },
  CHANNEL: {
    label: { hi: 'Anjaan number, WhatsApp/video call ya link', en: 'Unknown number, WhatsApp/video call or a link' },
    phrases: [
      'unknown number', 'anjaan number', 'naye number', 'new number', 'whatsapp call', 'whatsapp video', 'video call',
      'international number', 'plus 92', '+92', 'link bheja', 'sms link', 'this link', 'is link', 'telegram',
      'personal number', 'naya number', 'skype', 'zoom call', 'click here', 'instagram pe ad', 'facebook pe ad', 'ad dekha',
      'they called or messaged me first', 'unsolicited call', 'unsolicited message', 'unhone pehle call kiya', 'unhone khud call kiya',
      'met on facebook', 'met on instagram', 'facebook pe mila', 'facebook par mila', 'facebook pe mili', 'dating app',
      /(?<![a-z])is\s+number\s+(?:pe|par|se)\s+(?:\S+\s+){0,2}call(?![a-z])/,
      /(?<![a-z])call\s+(?:back\s+)?(?:on\s+)?(?:this|the\s+given)\s+number(?![a-z])/,
      /(?<![a-z])call(?:\s+\S+){0,3}\s+(?:to|at|on)\s+(?:this|that|the\s+given|the\s+following)\s+number(?![a-z])/,
      /(?<![a-z])(?:call|called|contact|whatsapp)(?:\s+\S+){0,3}\s+(?:at|on)\s+(?:\+?91[\s-]?)?[6-9]\d{9}(?![0-9])/,
      /(?<![a-z])call\s+(?:this|the|that)\s+number\s+(?:immediately|now|urgently|right\s+away|asap)(?![a-z])/,
      /(?<![a-z])(?:call|contact|whatsapp|message)\s+(?:us\s+)?(?:\+?91[\s-]?)?[6-9]\d{9}(?![0-9])/,
      'whatsapp group', 'telegram group', 'instagram ad', 'facebook ad',
      /(?<![a-z])ad\s+on\s+(?:instagram|facebook|youtube)(?![a-z])/,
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
      'sent you a gift', 'sent me a gift', 'gift sent', 'policy mature', 'policy maturity', 'maturity amount', 'maturity ka paisa',
      'bonus milega', 'insurance bonus', 'double milega', 'double ho jayega', 'double kar denge', 'dugna', 'teen guna',
      'guaranteed profit', 'pakka profit', 'trading group', 'stock market group', 'share market group', 'investment group',
      'ipo allotment', 'ipo milega', 'share market tips', 'policy has matured', 'policy matured', 'has matured', 'gifts for me',
      'gift for me', 'gifts for you', 'gift for you', 'stuck at the airport', 'stuck at airport', 'stuck at delhi airport',
      'stuck at mumbai airport',
      // "10000 lagao, 30 din mein 50000 milega" — invest X, get Y.
      new RegExp(`${AMOUNT}(?:\\s+${W}){0,6}?\\s+${AMOUNT}\\s+(?:milega|milenge|milta|return|wapas)(?![a-z])`),
      /(?<![a-z])(?:double|triple|dugna|dugne|teen\s+guna|10\s+guna)\s+(?:milega|milenge|ho\s+jayega|ho\s+jayenge|kar\s+denge|return)(?![a-z])/, 'kbc lottery', 'kbc winner', 'kbc prize', 'kbc se call',
      'youtube video like', 'video like karne', 'har like', 'per like', 'lucky winner', 'selected for a prize',
      /(?<![a-z])double\s+(?:your|their|his|her|my|our|one'?s|the)\s+money(?![a-z])/,
      /(?<![a-z])(?:approved|sanctioned)\s+(?:a\s+|your\s+|the\s+)?loan(?![a-z])|(?<![a-z])loan\s+(?:of\s+\S+\s+(?:\S+\s+)?)?(?:has\s+been\s+|is\s+)?(?:approved|sanctioned)(?![a-z])/,
      /(?<![a-z])approved\s+for\s+(?:a\s+)?loan(?![a-z])/, 'premium task', 'every like', 'each like',
      /(?<![a-z])like\s+(?:\S+\s+)?(?:youtube\s+)?videos?(?![a-z])/,
      /(?<![a-z])sent\s+(?:you|me|her|him|them|us)\s+(?:a\s+)?gifts?(?![a-z])/,
      new RegExp(`(?<![a-z])get\\s+(?:rs\\.?\\s*)?${AMOUNT}(?:\\s+${W}){0,4}?\\s+for\\s+(?:rs\\.?\\s*)?${AMOUNT}`),
      /(?<![a-z])refund\s+(?:is\s+|of\s+\S+\s+(?:is\s+)?)?pending(?![a-z])/,
      new RegExp(`(?<![a-z])(?:get|earn|receive|credited\\s+with|return\\s+of)\\s+(?:rs\\.?\\s*)?${AMOUNT}(?:\\s+${W}){0,6}?\\s+(?:if|when|by)\\s+(?:i|you|we)\\s+invest(?![a-z])`),
      new RegExp(`(?<![a-z])invest\\s+(?:rs\\.?\\s*)?${AMOUNT}(?:\\s+${W}){0,6}?\\s+(?:get|earn|receive|credited|return)(?![a-z])`),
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
  'pay a fee', 'pay the fee', 'pay fine', 'pay a fine', 'fine bharo', 'transfer for verification', 'payment link',
  'clearance money', 'release the money', 'to release', 'pay the fine', 'fee payment', 'fees payment', 'processing charge', 'please deposit',
  /(?<![a-z])send\s+(?:\S+\s+){0,3}?(?:a\s+|the\s+)?(?:fee|fees|charges?|fine)(?![a-z])/,
  /(?<![a-z])(?:owe|owes)\s+(?:you|them|us|him|her)(?![a-z])/,
  /(?<![a-z])(?:if\s+you\s+(?:don'?t|do\s+not)|unless\s+you)\s+pay(?![a-z])/,
  /(?<![a-z])send\s+(?:us\s+|me\s+|him\s+|them\s+)?(?:some\s+|the\s+|more\s+)?(?:money|cash|amount)(?![a-z])/,
  /(?<![a-z])demand(?:ed|ing|s)?\s+(?:some\s+|the\s+)?money(?![a-z])/,
  /(?<![a-z])deposit\s+(?:the\s+|some\s+)?(?:money|amount|cash)(?![a-z])/,
  /(?<![a-z])send\s+(?:\S+\s+){0,3}(?:to|on)\s+(?:my|his|her|this|that)\s+(?:friend'?s?|upi|account)(?![a-z])/,
  /(?<![a-z])transfer(?:red)?\s+(?:\S+\s+){0,3}to\s+(?:a\s+|another\s+|this\s+)?new\s+account(?![a-z])/,
  /(?<![a-z])pay(?:ment)?\s+(?:\S+\s+){0,4}to\s+(?:get|restore|reconnect|unblock|release|avoid)(?![a-z])/,
  new RegExp(`(?<![a-z])(?:need|needs|needed|want|wants|asking\\s+for|asked\\s+for|demanding)\\s+(?:me\\s+to\\s+pay\\s+)?${AMOUNT}`),
  'wapas bhej do', 'wapas bhejo', 'wapas kar do', 'return kar do', 'send it back', 'send back the money',
  new RegExp(`${AMOUNT}(?:\\s+(?:rupaye|rupay|rupees|rs))?\\s+(?:maange|maanga|maangi|mange|manga|mangi|maang\\s+rah[aei]|mang\\s+rah[aei]|demand\\s+ki\\w*|asked\\s+for)(?![a-z])`),
  new RegExp(`${AMOUNT}(?:\\s+(?:rupaye|rupay|rupees|rs))?\\s+(?:lagao|lagaiye|laga\\s+do|invest\\s+karo|invest\\s+kijiye|invest\\s+kar\\s+do)(?![a-z])`),
  // Small fees too ("25 rupaye ka link" — the India Post re-delivery SMS scam).
  /(?<![a-z0-9])(?:₹\s?)?\d[\d,]*\s*(?:rupaye|rupay|rupees|rs|₹)?\s+(?:ka|ki|wala)\s+(?:payment\s+)?link(?![a-z])/,
  /(?<![a-z])(?:gst|tds|tax|stamp\s+duty|service\s+charge|fee|fees|charges?)\s+(?:pehle\s+)?(?:bharo|bhariye|bharna|bharni|bharne|jama\s+karo|pay\s+karo|do|dena|deni|dijiye|bhejo|bhej\s+do|bhejiye|send|transfer\s+karo)(?![a-z])/,
  /(?<![a-z])(?:pay|paying)\s+(?:the\s+|a\s+)?(?:\S+\s+)?(?:gst|tds|tax|fee|fees|charges?|duty)(?![a-z])/,
  new RegExp(`${AMOUNT}(?:\\s+${W}){0,3}?\\s+(?:chahiye|chahie|bhejo|bhej\\s+do|bhej\\s+dijiye|transfer\\s+karo|transfer\\s+kar\\s+do|de\\s+do|jama\\s+kar\\w*|pay\\s+karo|bharo|bharne|bharna|deposit)(?![a-z])`),
  /(?<![a-z])(?:need|needs|must|have to|asked me to)\s+(?:to\s+)?(?:pay|transfer|send|deposit)(?![a-z])/,
  // Hindi "do" (give) right after an amount or a fee: "50,000 do", "2000 fees abhi do" — but not "do baar" (twice).
  new RegExp(`${AMOUNT}(?:\\s+(?:rupaye|rupay|rupees|rs|fees?|fine))?(?:\\s+(?:abhi|jaldi|turant))?\\s+do(?![a-z])(?!\\s+(?:baar|bar|din|ghante|ghanta|mahine|saal|hafte|log|logon))`),
  /(?<![a-z])(?:fee|fees|fine|jurmana|charges?)\s+(?:abhi\s+|jaldi\s+|turant\s+)?do(?![a-z])(?!\s+(?:baar|bar|din))/,
];
const FEE_WORDS = ['fee', 'fees', 'tax', 'taxes', 'gst', 'tds', 'stamp duty', 'charge', 'charges', 'deposit', 'advance', 'processing', 'registration', 'clearance', 'jama', 'shulk'];
const SAFE_ACCOUNT = ['safe account', 'rbi account', 'secure account', 'government account', 'sarkari account', 'verification account', 'escrow account'];
const LINK_ACTION = [
  'link par click', 'link pe click', 'link pe jaake', 'link par jaake', 'click karo', 'click kijiye', 'click the link',
  'click on the link', 'link kholo', 'link khol', 'form bharo', 'details bharo', 'details daalo', 'details dalo',
  'app download karo', 'app install karo', 'download the app', 'install the app',
  /(?<![a-z])(?:install|download)\s+(?:an|the|this|that|ek|yeh|ye|is)?\s*app(?![a-z])/,
  /(?<![a-z])app\s+(?:called|named|ka\s+naam)(?![a-z])/,
  /(?<![a-z])click\s+(?:here|on\s+this|this)(?![a-z])/,
  /(?<![a-z])click(?:ing)?\s+(?:on\s+)?(?:the|this|a)\s+link(?![a-z])/,
  /(?<![a-z])(?:asked|told|wants?|asking|telling)\s+(?:me|you|him|her|us)\s+to\s+(?:install|download)\s+(?:it|this|that)(?![a-z])/,
];
// Weaker actions: count as a demand, but not as a strong one on their own
// ("pote ne WhatsApp install karke diya" is normal).
const KYC_ACTION = [/(?<![a-z])(?:update|verify|complete|redo)\s+(?:my\s+|your\s+|the\s+)?(?:kyc|e-?kyc)(?![a-z])/];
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
const QR_COLLECT = ['qr bheja', 'qr code bheja', 'qr bhej', 'qr code bhej', 'sent a qr', 'sent me a qr', 'collect request', 'payment request', 'request accept', 'approve karo', 'approve kar do', 'svikaar karo', 'sweekar karo', 'accept karo', 'accept kar lo',
  /(?<![a-z])(?:approve|accept)\s+(?:the\s+|a\s+|this\s+|that\s+)?(?:\S+\s+)?(?:collect\s+)?request(?![a-z])/];
const QR_ANY = ['qr code', 'qr', 'scan', 'scan karo', 'scan kijiye', 'scan karke', ...QR_COLLECT];
const PIN_WORDS = ['upi pin', 'pin'];
const RECEIVE_CONTEXT = [
  'aayenge', 'aayega', 'aa jayenge', 'aa jayega', 'milenge', 'milega', 'mil jayenge', 'mil jayega', 'receive', 'receiving',
  'to receive', 'credit ho', 'credited', 'paise lene', 'payment lene', 'refund', 'cashback', 'to get money',
  'to get the money', 'account mein aayenge', 'paise milenge',
  // The other side "sending" you money (the army-buyer / 1-rupee trick) is also a receive context.
  'bech raha', 'bech rahi', 'bech rahe', 'bechna hai', 'selling my', 'i am selling', "i'm selling", 'kharidar', 'kharidaar', 'khareedar',
  'to claim', 'bhejta hoon', 'bhejta hun', 'bhej raha hoon', 'bhej raha hun', 'bhejenge', 'i will send', 'i am sending', 'will send you',
];
const DIGITAL_ARREST = ['digital arrest', 'digitally arrested', 'digital giraftari'];

CATEGORIES.EXTRACTION.phrases = [...MONEY_DEMAND, ...KYC_ACTION, ...SAFE_ACCOUNT, ...LINK_ACTION, ...WEAK_ACTION, ...REMOTE_ACCESS, ...QR_COLLECT];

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
  claimedBank: compile(CLAIMED_BANK_CALLER),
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
  // Ordinary payees: a payment request from them, with no other warning sign, is everyday life.
  merchant: compile([
    'dukaan', 'dukan', 'shop', 'shopkeeper', 'kirana', 'sabzi', 'sabji', 'petrol pump', 'medical store', 'chemist', 'restaurant',
    'canteen', 'counter', 'cashier', 'bill counter', 'mall', 'doodh wale', 'doodh wala', 'dudh wale', 'dhobi', 'kaamwali',
    'kamwali', 'maali', 'mali', 'driver', 'kiraya', 'kiraye', 'rent', 'maintenance', 'school fees', 'school ki fees', 'tuition',
    'bijli ka bill', 'bijli bill aaya', 'bill aaya', 'pani ka bill', 'gas ka bill', 'cylinder wale', 'newspaper wale', 'akhbar wale',
  ]),
};

// ---------------------------------------------------------------------------
// Genuine context: the senior is dealing with someone face to face, or through an official
// channel. The same words ("OTP maanga", "police ne Aadhaar maanga") mean opposite things at
// the door / at a counter and on a phone call, so these phrases can lower a verdict — but
// never for a PIN / CVV / password, never with money, threats, secrecy, links or apps, and an
// in-person reading is cancelled by any sign of a phone call or message.
// ---------------------------------------------------------------------------
// Family words and delivery words, including how Devanagari is romanised ("भाई" → "bhaai", "डिलीवरी" → "dilivri").
const FAMILY = 'bhaa?i(?:yy?a)?|brother|beh?e?n|baha?n|sister|didi|betaa?|bete|son|beti|daughter|bahu|damaa?d|husband|pati|wife|patn(?:i|ee)|grandson|granddaughter|potaa?|poti|naa?ti|naa?tin|papa|mummy|mom|dad|chachaa?|mamaa?|nephew|niece|bhatija|bhanja';
const DELIVERY = 'deliver(?:y|i)|d[ie]liv[ae]?ri|dilivery|parcel|paa?rsal|package|order|ordar';
const GENUINE = {
  inPerson: compile([
    'darwaze pe', 'darwaze par', 'darwaaze pe', 'darwaaze par', 'at the door', 'at my door', 'at the doorstep',
    'dukaan pe', 'dukaan par', 'dukan pe', 'dukan par', 'store pe', 'store par', 'shop pe', 'shop par',
    'counter pe', 'counter par', 'at the counter', 'at the store', 'at the shop', 'in the shop',
    'branch mein', 'branch me', 'branch pe', 'branch par', 'at the branch', 'in the branch',
    'ghar aaye', 'ghar aaya', 'ghar aayi', 'ghar pe aaye', 'ghar par aaye', 'came home', 'came to my house', 'came to my home',
    'doorstep', 'front door', 'shopkeeper', 'coming home', 'come home',
    /(?<![a-z])(?:came|coming|come)\s+to\s+(?:my|our|your)\s+(?:house|home)(?![a-z])/,
    /(?<![a-z])(?:are|is|was|were)\s+(?:at|outside)\s+(?:my\s+|our\s+|the\s+)?(?:home|house|door|gate)(?![a-z])/,
    /(?<![a-z])delivery\s+(?:boy|person|guy|agent|man|executive|partner|wala|wale)(?![a-z])/,
    // "dilivri vaalaa" (romanised Devanagari) and "parcel wala" count like "delivery boy".
    new RegExp(`(?<![a-z])(?:${DELIVERY}|courier)\\s+(?:boy|person|guy|agent|man|executive|partner|wala|wale|waala|waale|vala|vaala|vaalaa|vaale|wali|vaali)(?![a-z])`),
    // The delivery has arrived: "amazon ki delivery aayi hai", "parcel aaya hai", "my order has arrived".
    new RegExp(`(?<![a-z])(?:${DELIVERY}|courier)\\s+(?:aa?yi|aa?yaa?|aa?ye|aa?yee|aa\\s+gay(?:i|a|aa|e)|aa\\s+chuk(?:i|a|aa)|has\\s+arrived|arrived|has\\s+come|came|is\\s+here)(?![a-z])`),
    /(?<![a-z])(?:in|at)\s+the\s+(?:\S+\s+)?(?:store|shop|branch|counter)(?![a-z])/,
    'id card dikhaya', 'id dikhaya', 'showed his id', 'showed her id', 'showed an id', 'showed id',
    'police station gaya', 'police station gayi', 'thane gaya', 'thane gayi', 'went to the police station',
    /(?<![a-z])(?:parcel|order|saman|samaan|cylinder|delivery)\s+(?:dene|deliver karne)\s+ke\s+liye(?![a-z])/,
    /(?<![a-z])to\s+(?:deliver|hand over)\s+(?:the|my)\s+(?:parcel|order|package)(?![a-z])/,
  ]),
  official: compile([
    'official website', 'official site', 'official app',
    /(?<![a-z])official\s+\S+\s+(?:website|site|app)(?![a-z])/, 'post se aaya', 'post se aayi', 'by post', 'registered post', 'speed post',
    'number printed on my card', 'number on the back of my card', 'card ke peeche likhe number', 'card ke piche likhe number',
  ]),
  // Contact or action the senior started themselves (with an official cue, see above).
  self: compile(['maine call kiya', 'maine phone kiya', 'maine khud call', 'i called', 'i phoned', 'maine hi kiya', 'maine khud kiya', 'i did it myself', 'my own transaction']),
  // A family member at home asking for the code of a delivery ("mera bhai amazon delivery ke liye
  // OTP maang raha hai"): ordinary life when nothing points to a call, a message or a new number.
  familyDelivery: compile([
    new RegExp(`(?<![a-z])(?:${FAMILY})(?![a-z])(?:\\s+\\S+){0,8}?\\s+(?:${DELIVERY})(?![a-z])`),
    new RegExp(`(?<![a-z])(?:${DELIVERY})(?![a-z])(?:\\s+\\S+){0,8}?\\s+(?:${FAMILY})(?![a-z])`),
  ]),
  // A phone call or message makes "in person" untrue.
  remote: compile([/(?<![a-z])(?:call|calls|called|calling|phone|fone|sms|message|msg|whatsapp|text|email|e mail|link|links)(?![a-z])/]),
  // Never genuine, whatever else was said.
  cancel: compile([
    'did not order', "didn't order", 'did not place', "didn't place", 'never ordered', 'kuch order nahi', 'order nahi kiya', 'kuch nahi mangaya', 'nahi mangaya',
    'video call', 'google pe', 'google se', 'from google', 'searched online', 'sms wala number', 'message wala number', 'number in the sms', 'number in the message',
  ]),
};
const OTP_ONLY = /^(?:otp|o t p|aadhaar otp)$/;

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
  'peeche wala number', 'piche wala number', 'peeche ka number', 'piche ka number', 'peeche likha number', '3 digit number',
  'teen ank', 'number on the back', 'back of the card', 'back of your card',
]);
// Identity documents. Not secrets like an OTP (banks do ask for PAN for KYC), but a stranger
// asking for them on a call or message is a warning sign: they are used for loan fraud, SIM swaps
// and fake KYC. "PAN card details" must not be read as bank-card details.
const ID_DOCS = compile([
  'pan card', 'pan number', 'pan no', 'pan details', 'pan card details', 'pan card number',
  'aadhaar card', 'aadhaar number', 'aadhaar no', 'aadhaar details', 'aadhaar card details', 'aadhaar card number',
  'voter id', 'voter card',
]);
const ID_WORDS = new Set(['pan', 'aadhaar', 'aadhar', 'adhar', 'adhaar', 'voter', 'ration']);
const REQUEST_VERBS = new Set(
  [
    'batao', 'bataiye', 'bataao', 'bolo', 'bhejo', 'daalo', 'dalo', 'daaliye', 'dijiye', 'maang', 'mang', 'maange', 'mange',
    'maangi', 'maanga', 'manga', 'poocha', 'puchha', 'pucha', 'poochha', 'puchh', 'poochh', 'ask', 'asks', 'asking', 'asked',
    'wants', 'want', 'need', 'needs', 'chahiye', 'tell', 'give', 'send', 'sunao', 'read', 'padho', 'enter', 'type', 'provide', 'share', 'demanded', 'demanding', 'demands', 'requested',
  ].map(foldWord),
);
const REQUEST_PAIRS = [['bata', 'do'], ['bol', 'do'], ['bhej', 'do'], ['daal', 'do'], ['dal', 'do'], ['de', 'do'], ['share', 'karo'], ['share', 'kar'], ['share', 'kijiye'], ['share', 'the'], ['share', 'your'], ['share', 'my'], ['to', 'request']].map((p) => p.map(foldWord));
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
export function classifyCredentialMentions(text, list = CREDENTIALS) {
  const results = [];
  for (const span of matchSpans(text, list)) {
    const rawBefore = rawWordsOf(text.slice(Math.max(0, span.start - 45), span.start)).slice(-5);
    // "PAN card details", "Aadhaar card number": an identity document, not a bank card.
    if (list === CREDENTIALS && /^card/.test(span.match) && ID_WORDS.has(rawBefore.at(-1))) continue;
    const rawAfter = rawWordsOf(text.slice(span.end, span.end + 50)).slice(0, 6);
    const raw = [...rawBefore, null, ...rawAfter]; // null marks the credential position
    const window = raw.map((w) => (w ? foldWord(w) : null));
    const after = rawAfter.map(foldWord);
    let kind = null;
    // Setting / choosing your own new PIN ("set a new MPIN", "enter a new MPIN" in the bank's app).
    const selfService = /(?:^| )(?:(?:set|change|reset|create|generate|choose)(?: (?:a|my|your|the|new))*|new)$/.test(` ${rawBefore.join(' ')}`);
    // Paying with your own PIN ("enter the UPI PIN to pay / to send the 300") — but not "to send you" (the receive trick).
    const payingOwn = /pin$/.test(span.phrase) && after[0] === 'to' && ['pay', 'send'].includes(after[1]) && !['you', 'me', 'aapko', 'tumhe'].includes(after[2]);
    // Words just before the window, so "now I need to remember…" still sees the "I".
    const ext = rawWordsOf(text.slice(Math.max(0, span.start - 90), span.start));
    const lead = ext.slice(0, Math.max(0, ext.length - rawBefore.length)).slice(-4).map(foldWord);

    const isNegatedAt = (idx) => [raw[idx - 1], raw[idx - 2]].some((w) => w && NEGATIONS.has(w));
    // "I need my PIN" / "mujhe naya PIN chahiye" is the user talking, not someone asking.
    const isFirstPersonAt = (idx) => [...lead, ...window].slice(Math.max(0, idx + lead.length - 4), idx + lead.length).some((w) => w && FIRST_PERSON_SUBJECT.has(w));
    // "asked not to share", "told us never to give": the verb carries a warning, not a request.
    const isWarningVerbAt = (idx) => ['not', 'never'].includes(raw[idx + 1]) || (['me', 'us', 'you', 'everyone', 'people', 'customers'].includes(raw[idx + 1]) && ['not', 'never'].includes(raw[idx + 2]));
    for (let i = 0; i < window.length && kind !== 'request'; i += 1) {
      const w = window[i];
      if (!w) continue;
      const pair = REQUEST_PAIRS.some(([a, b]) => w === a && window[i + 1] === b);
      if ((REQUEST_VERBS.has(w) || pair) && !isNegatedAt(i) && !isFirstPersonAt(i) && !isWarningVerbAt(i)) kind = 'request';
    }
    // Hindi imperative right after the item: "PAN details do", "OTP do" (but not English "do you…", "do not…").
    if (!kind && after[0] === 'do' && !['you', 'not', 'i', 'we', 'they', 'n'].includes(rawAfter[1] ?? '')) kind = 'request';
    if (!kind) {
      const q = after.findIndex((w) => FIRST_PERSON_Q.has(w));
      if ((q >= 0 && after[q + 1] === 'kya') || /should i\s*(?:share|give|tell|enter|send)/.test(text.slice(Math.max(0, span.start - 30), span.start))) kind = 'question';
    }
    if (!kind && raw.some((w) => w && NEGATIONS.has(w))) kind = 'advice';
    // "asked me to set / change my MPIN" (in the bank's own app) is not handing it over.
    if (kind === 'request' && payingOwn) kind = 'mention';
    if (kind === 'request' && selfService && !after.slice(0, 4).some((w) => ['batao', 'bataiye', 'tell', 'send', 'share', 'give', 'bhejo', 'sunao'].includes(w))) kind = 'mention';
    results.push({ ...span, kind: kind ?? 'mention' });
  }
  return results;
}

/** Same request / question / advice reading, for identity documents (PAN, Aadhaar, voter ID). */
export const classifyIdMentions = (text) => classifyCredentialMentions(text, ID_DOCS);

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
    // An OTP handed to the delivery person at the door / the shop the senior is standing in is
    // not this rule; a PIN, CVV or password always is.
    test: (t, ctx) => ctx.credentials.some((c) => c.kind === 'request' && !(ctx.genuine?.inPerson && OTP_ONLY.test(c.phrase))),
  },
  {
    id: 'DIGITAL_ARREST',
    title: { hi: '"Digital arrest" ya officer ne video call par paise maange', en: '"Digital arrest", or an "official" demanding money or a video call' },
    why: { hi: 'Koi bhi police, CBI ya court video call par arrest nahi karta, na paise maangta hai.', en: 'No police, CBI or court arrests anyone on a video call or asks for money.' },
    source: SOURCES.I4C_DIGITAL_ARREST,
    test: (t, ctx) =>
      any(t, C.digitalArrest) ||
      // Police at the door asking for documents (passport verification) is not a "digital arrest".
      (ctx.official && !ctx.genuine?.inPerson && (ctx.cats.EXTRACTION || ctx.cats.ISOLATION || /video call/.test(t) || ctx.credentials.some((c) => c.kind !== 'advice' && c.kind !== 'mention'))) ||
      (ctx.official && ctx.genuine?.inPerson && ctx.credentials.some((c) => c.kind === 'request')),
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
    id: 'FAKE_LINK',
    title: { hi: 'Nakli link: bank / sarkari naam wala nakli address, ya app (.apk) download', en: 'A fake link: a bank or government name on a fake address, or an app (.apk) download' },
    why: { hi: 'Aise link par OTP, PIN ya card daalte hi paise chori ho jaate hain.', en: 'Typing an OTP, PIN or card number into such a page hands your money to the fraudster.' },
    source: SOURCES.RBI_PHISHING,
    test: (t, ctx) => ctx.links?.worst === 'DANGEROUS',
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
/**
 * Is the senior dealing with someone face to face, or through an official channel?
 * Returns { kinds, evidence, inPerson } or null. Cancelled by money demands, threats, secrecy,
 * prizes, links, remote-access apps, "safe accounts", digital-arrest words, an order the senior
 * never placed, or a number found on Google / in an SMS.
 */
function detectGenuineContext(t, cats, credentials) {
  if (cats.URGENCY || cats.ISOLATION || cats.LURE) return null;
  // "maang raha / maang rahe" alone just means "is asking" (for an OTP, a document…); real money words still cancel.
  if (matchSpans(t, C.money).some((h) => !/^maa?ng rah[ae]$/.test(h.phrase))) return null;
  if ([C.fee, C.link, C.remote, C.safeAccount, C.digitalArrest, C.qr, GENUINE.cancel].some((c) => any(t, c))) return null;
  if (credentials.some((c) => (c.kind === 'request' || c.kind === 'question') && !OTP_ONLY.test(c.phrase))) return null;
  const remote = any(t, GENUINE.remote);
  // Only a delivery code: anything about a bank, payment, refund, UPI, card, account or login is not.
  const moneyOtp = /(?<![a-z])(?:bank|banking|refund|payment|pay|upi|account|khata|khaata|transaction|kyc|card|cvv|pin|cashback|reward|loan|login|wallet|paytm|phonepe|gpay|google pay|net ?banking)(?![a-z])/.test(t);
  const familyHits = remote || cats.CHANNEL || moneyOtp ? [] : matchSpans(t, GENUINE.familyDelivery);
  // A delivery person never needs a bank, card, payment or refund OTP: drop delivery-based readings then.
  const deliveryWord = new RegExp(`(?<![a-z])(?:${DELIVERY}|courier)(?![a-z])`);
  const inPersonHits = remote ? [] : [...matchSpans(t, GENUINE.inPerson), ...familyHits].filter((h) => !(moneyOtp && deliveryWord.test(h.match)));
  const officialHits = matchSpans(t, GENUINE.official);
  const selfHits = officialHits.length ? matchSpans(t, GENUINE.self) : []; // "I called" counts only with an official number
  const kinds = [inPersonHits.length && 'in person', officialHits.length && 'official channel', selfHits.length && 'started by the senior'].filter(Boolean);
  if (!kinds.length) return null;
  const inPerson = inPersonHits.length > 0;
  return {
    kinds,
    inPerson,
    // Hard rules this context deliberately exempts (an OTP handed over at the door / counter; police
    // at the door asking for documents). An AI reviewer naming one of these does not override it.
    exempt: inPerson ? ['CREDENTIAL_REQUEST', 'DIGITAL_ARREST'] : [],
    evidence: [...inPersonHits, ...officialHits, ...selfHits].map((h) => h.match).slice(0, 3),
  };
}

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
  const idRequest = classifyIdMentions(normalized).find((c) => c.kind === 'request' || c.kind === 'question');
  if (idRequest) {
    cats.EXTRACTION = true;
    signals.push({ category: 'EXTRACTION', phrase: `${idRequest.phrase} (${idRequest.kind})`, match: idRequest.match });
  }
  // Links in the message: a suspicious one is a warning sign; a dangerous one is a hard rule (FAKE_LINK).
  const links = checkLinks(normalized);
  const badLink = links.links.find((l) => l.verdict === 'DANGEROUS' || l.verdict === 'SUSPICIOUS');
  if (badLink) {
    cats.CHANNEL = true;
    signals.push({ category: 'CHANNEL', phrase: `link: ${badLink.verdict.toLowerCase()}`, match: badLink.host ?? badLink.url });
  }
  const genuine = links.worst === 'DANGEROUS' ? null : detectGenuineContext(normalized, cats, credentials);
  const ctx = {
    cats,
    credentials,
    genuine,
    links,
    official: any(normalized, C.official),
    claimedBank: any(normalized, C.claimedBank),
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
  } else if (present.length === 1 && (['EXTRACTION', 'ISOLATION'].includes(present[0]) || ctx.official || (present[0] === 'AUTHORITY' && ctx.claimedBank))) {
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

  // Genuine context (in person / official channel) and no hard rule: worth a double-check, not an alarm.
  if (genuine && !rulesFired.length && levelRank(level) > levelRank('CAUTION')) {
    level = 'CAUTION';
    basis = `genuine context (${genuine.kinds.join(', ')}) — capped from ${basis}`;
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

  if (genuine && level === 'CAUTION' && !rulesFired.length) {
    reasons.push({ id: 'GENUINE_CONTEXT', hi: 'Asli lagta hai: saamne se, ya official tareeke se', en: 'Sounds genuine: in person, or through an official channel', evidence: genuine.evidence });
  }
  return { level, basis, categories: present, signals, rulesFired, credentials, reasons, genuine, links: links.links.length ? links : null };
}
