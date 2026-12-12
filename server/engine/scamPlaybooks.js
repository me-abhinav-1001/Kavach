/**
 * Indian scam signature library.
 *
 * Each playbook carries weighted Hinglish / Hindi / English trigger phrases, the
 * calm spoken warning Kavach reads aloud, and three concrete "Do NOT" rules.
 * Weights: 5 = unmistakable signature, 3 = strong signal, 2 = supporting, 1 = weak context.
 */
import { phraseRegex } from './hinglishParser.js';

const t = (weight, ...phrases) => phrases.map((phrase) => ({ phrase, weight }));

export const PLAYBOOKS = [
  {
    id: 'DIGITAL_ARREST',
    title: 'Digital Arrest Fraud',
    titleHi: 'Digital Arrest Dhokha',
    ncrpCategory: 'Online Financial Fraud — Impersonation of Police / Government Officials (Digital Arrest)',
    triggers: [
      ...t(5, 'digital arrest', 'डिजिटल अरेस्ट'),
      ...t(3, 'arrest warrant', 'cbi', 'mumbai police', 'delhi police', 'crime branch', 'cyber cell', 'narcotics', 'ncb', 'enforcement directorate', 'ed officer', 'money laundering', 'giraftar', 'giraftaar', 'गिरफ्तार', 'safe account', 'rbi account', 'supreme court'),
      ...t(2, 'police', 'पुलिस', 'arrest', 'video call', 'illegal', 'trai', 'sim band', 'case darj', 'fir', 'jail', 'warrant', 'camera on', 'kisi ko mat batana', 'verification ke liye'),
      ...t(1, 'aadhaar', 'aadhar', 'आधार', 'parcel', 'customs', 'verification', 'officer', 'uniform'),
    ],
    warning: {
      hi: 'Rukiye! Yeh 100% nakli call hai. Police, CBI ya koi bhi sarkari officer kabhi video call par arrest nahi karta aur na hi paise maangta hai. "Digital arrest" naam ki koi cheez hoti hi nahi. Abhi call kaat dijiye aur apne parivaar ko bataiye.',
      en: 'Stop! This is a 100% fake call. Police, CBI or any government officer never arrests anyone on a video call or asks for money. There is no such thing as a "digital arrest". Hang up now and tell your family.',
    },
    doNotRules: {
      hi: ['Video call par mat rukiye, Aadhaar ya OTP mat bataiye', '"Police verification" ke naam par ek bhi rupaya transfer mat kijiye', 'Turant call kaatiye aur parivaar ko phone kijiye'],
      en: ["Do NOT stay on video call or share Aadhaar/OTP", "Do NOT transfer money for 'police verification'", 'Hang up immediately and call your family'],
    },
  },
  {
    id: 'KYC_FRAUD',
    title: 'Fake Bank KYC Expiry Fraud',
    titleHi: 'Nakli Bank KYC Dhokha',
    ncrpCategory: 'Online Financial Fraud — KYC / Account Update Phishing (Vishing)',
    triggers: [
      ...t(5, 'kyc expire', 'kyc expired', 'kyc update', 'update kyc', 'update your kyc', 'kyc band', 'kyc pending', 'केवाईसी'),
      ...t(3, 'kyc', 'account block', 'account blocked', 'account band', 'account suspend', 'account freeze', 'pan update', 'pan card update', 'pan link', 'yono block', 'netbanking band', 'reward points'),
      ...t(2, 'aaj raat', 'tonight', 'bank manager', 'bank se call', 'customer care', 'otp', 'ओटीपी', 'link bheja', 'link par click', 'credit card limit'),
      ...t(1, 'link', 'click', 'update', 'verify'),
    ],
    warning: {
      hi: 'Rukiye! Yeh nakli KYC call ya message hai. Koi bhi bank phone par ya link bhej kar KYC update nahi karwata, aur kabhi OTP nahi maangta. Link par click mat kijiye, OTP kisi ko mat bataiye.',
      en: 'Stop! This is a fake KYC call or message. No bank updates KYC over the phone or through a link, and no bank ever asks for your OTP. Do not click the link and do not share any OTP.',
    },
    doNotRules: {
      hi: ['Message mein aaye link par click mat kijiye', 'OTP, PIN ya password kisi ko mat bataiye — bank wale ko bhi nahi', 'Shaq ho toh card ke peeche likhe number par khud bank ko call kijiye'],
      en: ['Do NOT click any link sent by SMS or WhatsApp', 'Do NOT share OTP, PIN or password — not even with "bank staff"', 'Call your bank yourself on the number printed on your card'],
    },
  },
  {
    id: 'ELECTRICITY_SCAM',
    title: 'Electricity Bill Disconnection Scam',
    titleHi: 'Bijli Bill Dhokha',
    ncrpCategory: 'Online Financial Fraud — Fake Utility Bill / Electricity Disconnection',
    triggers: [
      ...t(3, 'bijli', 'बिजली', 'electricity', 'bill update', 'light kat', 'bijli kat', 'connection kat', 'power cut', 'bijli vibhag', 'electricity officer', 'electricity department', 'bijli office', 'pichla bill', 'last month bill'),
      ...t(2, 'disconnect', 'meter', 'aaj raat', 'tonight', 'bill pending', 'bill nahi bhara', 'apk'),
      ...t(1, 'bill', 'update', 'link', 'officer'),
    ],
    warning: {
      hi: 'Rukiye! Yeh bijli bill ka nakli message hai. Bijli vibhag kabhi personal number se message bhej kar raat ko connection kaatne ki dhamki nahi deta. Kisi number par call mat kijiye aur koi app install mat kijiye.',
      en: 'Stop! This is a fake electricity bill message. The electricity board never threatens to cut your power tonight from a personal number. Do not call back and do not install any app.',
    },
    doNotRules: {
      hi: ['Message mein diye number par call mat kijiye', 'Koi app ya APK file install mat kijiye', 'Bill sirf official app ya bijli office mein hi bhariye'],
      en: ['Do NOT call the number given in the message', 'Do NOT install any app or APK file they send', 'Pay bills only on the official board app or office'],
    },
  },
  {
    id: 'UPI_COLLECT_QR',
    title: 'UPI Collect / QR Code "Receive Money" Trap',
    titleHi: 'UPI QR Code Dhokha',
    ncrpCategory: 'Online Financial Fraud — UPI Related Frauds (QR Code / Collect Request)',
    triggers: [
      ...t(5, 'pin dalo', 'pin daalo', 'pin daal', 'pin dal', 'enter pin', 'enter upi pin', 'collect request', 'request money', 'पिन डालो'),
      ...t(3, 'qr code', 'upi pin', 'olx', 'quikr', 'marketplace', 'paise aayenge', 'rupaye aayenge', 'paisa aayega', 'account mein aayenge', 'receive karne', 'to receive', 'army officer', 'fauji'),
      ...t(2, 'qr', 'scan karo', 'scan', 'buyer', 'army', 'payment receive'),
      ...t(1, 'advance', 'refund', 'pin'),
    ],
    warning: {
      hi: 'Rukiye! Paise lene ke liye kabhi bhi UPI PIN nahi daalna padta. PIN daalne ka matlab hai paise aapke account se jaayenge. Yeh QR code ya collect request wala dhokha hai. Koi PIN mat daaliye.',
      en: 'Stop! You never need to enter your UPI PIN to RECEIVE money. Entering the PIN means money LEAVES your account. This is a QR code / collect request scam. Do not enter any PIN.',
    },
    doNotRules: {
      hi: ['Paise lene ke liye UPI PIN kabhi mat daaliye', 'Anjaan buyer ka bheja QR code scan mat kijiye', '"Collect request" aaye toh turant Decline dabaiye'],
      en: ['Do NOT enter your UPI PIN to receive money — ever', "Do NOT scan a QR code sent by an unknown buyer", "Decline any 'collect request' you did not expect"],
    },
  },
  {
    id: 'APK_SCREEN_SHARE',
    title: 'Remote Access / Screen-Share App Fraud',
    titleHi: 'Screen Share App Dhokha',
    ncrpCategory: 'Online Financial Fraud — Remote Access App / Malicious APK',
    triggers: [
      ...t(5, 'anydesk', 'any desk', 'teamviewer', 'team viewer', 'quicksupport', 'quick support', 'rustdesk', 'screen share', 'screen sharing', 'apk file', 'एनीडेस्क'),
      ...t(4, 'apk'),
      ...t(2, 'app install', 'app download', 'install karo', 'download karo', 'remote'),
      ...t(1, 'file bheja', 'app'),
    ],
    warning: {
      hi: 'Rukiye! Yeh app aapke phone ka poora control chor ko de deta hai. Koi bhi asli bank ya company AnyDesk, TeamViewer ya APK file install nahi karwati. Abhi kuch bhi install mat kijiye.',
      en: 'Stop! This app hands full control of your phone to the scammer. No real bank or company ever asks you to install AnyDesk, TeamViewer or an APK file. Do not install anything.',
    },
    doNotRules: {
      hi: ['AnyDesk, TeamViewer ya koi APK file install mat kijiye', 'Kisi ko apni screen share mat kijiye', 'Agar install ho gaya hai toh phone ka internet band karke app hata dijiye'],
      en: ['Do NOT install AnyDesk, TeamViewer or any APK file', 'Do NOT share your screen with anyone', 'If already installed, turn off internet and uninstall it now'],
    },
  },
  {
    id: 'COURIER_PARCEL',
    title: 'Fake Courier / Parcel Customs Scam',
    titleHi: 'Nakli Courier Parcel Dhokha',
    ncrpCategory: 'Online Financial Fraud — Fake Courier / Customs Clearance',
    triggers: [
      ...t(5, 'clearance fee', 'customs fee', 'parcel ruka', 'parcel ruk gaya', 'parcel on hold', 'parcel hold', 'redelivery', 'dobara deliver'),
      ...t(3, 'india post', 'address update', 'address incomplete'),
      ...t(3, 'customs duty'),
      ...t(3, 'fedex', 'dhl', 'bluedart', 'blue dart', 'courier', 'कूरियर', 'drugs', 'ड्रग्स'),
      ...t(2, 'parcel', 'पार्सल', 'customs', 'passport', 'package'),
      ...t(1, 'delivery', 'address'),
    ],
    warning: {
      hi: 'Rukiye! Yeh nakli courier ya parcel wala dhokha hai. Koi courier company phone par customs fee ya jurmana nahi maangti. Call kaatiye aur koi bhi paisa mat bhejiye.',
      en: 'Stop! This is a fake courier or parcel scam. No courier company asks for customs fees or fines over a phone call. Hang up and do not send any money.',
    },
    doNotRules: {
      hi: ['"Customs fee" ya jurmana ke naam par paise mat bhejiye', 'Aadhaar ya PAN number phone par mat bataiye', 'Courier ki jaankari sirf official website par khud check kijiye'],
      en: ["Do NOT pay any 'customs fee' or fine over the phone", 'Do NOT share Aadhaar or PAN details on the call', 'Check parcel status yourself on the official website'],
    },
  },
  {
    id: 'RELATIVE_VOICE_CLONE',
    title: 'Relative-in-Trouble / AI Voice-Clone Scam',
    titleHi: 'Rishtedaar Musibat / Nakli Awaaz Dhokha',
    ncrpCategory: 'Online Financial Fraud — Impersonation of Relative (AI Voice Clone)',
    triggers: [
      ...t(4, 'bete ki awaaz', 'beti ki awaaz', 'same awaaz', 'voice same', 'awaaz bilkul', 'voice clone'),
      ...t(3, 'accident', 'hospital', 'aapka beta', 'aapki beti', 'your son', 'your daughter', 'police station mein', 'naya number', 'new number', 'dost ke upi', 'friend ke account', 'dost ke account', 'operation', 'naye number', 'naye number se'),
      ...t(2, 'pote', 'pota', 'poti', 'naati', 'nati', 'bhatija', 'bhatiji', 'bhanja', 'bhanji', 'grandson', 'granddaughter'),
      ...t(2, 'awaaz', 'voice', 'urgent paise', 'turant paise', 'jaldi paise', 'kisi ko mat batana', "don't tell", 'pakda gaya', 'musibat'),
      ...t(1, 'unknown number', 'anjaan number', 'urgent'),
    ],
    warning: {
      hi: 'Rukiye! Aajkal chor AI se aapke bacchon ki bilkul same awaaz bana lete hain. Paise bhejne se pehle apne bete ya beti ko unke purane number par khud call karke pakka kijiye.',
      en: "Stop! Scammers now use AI to copy your child's exact voice. Before sending any money, call your son or daughter yourself on their usual number and confirm.",
    },
    doNotRules: {
      hi: ['Anjaan number ya "dost" ke UPI par paise mat bhejiye', 'Phone kaatkar khud bacche ke purane number par call kijiye', '"Kisi ko mat batana" kahe toh samajh jaiye yeh dhokha hai'],
      en: ["Do NOT send money to an unknown number or a 'friend's' UPI", "Hang up and call your child on their usual number", "If they say 'don't tell anyone', it is a scam"],
    },
  },
  {
    id: 'JOB_TASK_SCAM',
    title: 'Online Job / Task & Investment Scam',
    titleHi: 'Online Task / Naukri Dhokha',
    ncrpCategory: 'Online Financial Fraud — Online Job / Task-Based / Investment Fraud',
    triggers: [
      ...t(5, 'prepaid task', 'task complete', 'youtube like', 'video like', 'like karo', 'paisa double', 'paise double', 'double money'),
      ...t(3, 'telegram', 'task', 'part time job', 'part-time job', 'work from home', 'ghar baithe', 'roz kamao', 'earn daily', 'trading group', 'stock tips', 'high return', 'double milega', 'stock market group', 'share market group', 'investment group', 'ipo allotment', 'guaranteed profit'),
      ...t(2, 'investment', 'commission', 'double', 'profit', 'deposit'),
      ...t(1, 'job', 'naukri', 'kamai'),
    ],
    warning: {
      hi: 'Rukiye! Yeh online task ya naukri wala dhokha hai. Shuru mein thode paise dekar bharosa jeetate hain, phir "task" ke naam par badi rakam le lete hain. Aage ek bhi rupaya mat lagaiye.',
      en: 'Stop! This is an online task or job scam. They pay a little at first to win your trust, then take large deposits for "tasks". Do not put in another rupee.',
    },
    doNotRules: {
      hi: ['"Task" ya "investment" ke liye paise jama mat kijiye', 'Telegram ya WhatsApp group ke link par bharosa mat kijiye', 'Paisa double karne ka vaada hamesha dhokha hota hai'],
      en: ["Do NOT deposit money for a 'task' or 'investment'", 'Do NOT trust Telegram or WhatsApp earning groups', 'Any promise to double your money is a scam'],
    },
  },
  {
    id: 'LOTTERY_CASHBACK',
    title: 'Fake Lottery / Prize / Cashback Scam',
    titleHi: 'Nakli Lottery / Inaam Dhokha',
    ncrpCategory: 'Online Financial Fraud — Lottery / Prize / Cashback Fraud',
    triggers: [
      ...t(5, 'kbc lottery', 'kbc winner', 'kbc prize', 'kaun banega crorepati lottery', 'lucky draw', 'scratch card', 'lottery', 'लॉटरी'),
      ...t(3, 'kbc', 'kaun banega crorepati'),
      ...t(3, 'prize', 'inaam', 'इनाम', 'processing fee', 'registration fee', 'cashback', 'jeet gaye', 'jeeta hai', 'you have won', 'you won'),
      ...t(2, 'jeete', 'won', 'gift', 'tax bharo', 'tax pay', 'gst bharo', 'policy mature', 'maturity amount', 'bonus milega'),
      ...t(1, 'offer', 'free'),
    ],
    warning: {
      hi: 'Rukiye! Aapne koi lottery nahi jeeti hai. Asli inaam ke liye kabhi bhi pehle fees ya tax nahi bharna padta. Yeh dhokha hai, koi paisa mat bhejiye.',
      en: 'Stop! You have not won any lottery. A real prize never asks you to pay a fee or tax first. This is a scam — do not send any money.',
    },
    doNotRules: {
      hi: ['Inaam lene ke liye fees ya tax mat bhariye', 'Scratch card ya lucky draw ke link par click mat kijiye', 'Apni bank details kisi "prize department" ko mat dijiye'],
      en: ['Do NOT pay any fee or tax to claim a prize', 'Do NOT click scratch-card or lucky-draw links', "Do NOT give bank details to any 'prize department'"],
    },
  },
  {
    id: 'TAX_REFUND_FRAUD',
    title: 'Fake Income Tax Refund Fraud',
    titleHi: 'Nakli Income Tax Refund Dhokha',
    ncrpCategory: 'Online Financial Fraud — Fake Income Tax Refund Phishing',
    triggers: [
      ...t(5, 'pending refund', 'refund pending', 'refund is pending', 'refund claim', 'claim your refund'),
      ...t(3, 'tax refund', 'income tax refund', 'income tax', 'aaykar', 'आयकर', 'itr', 'income tax department'),
      ...t(2, 'refund', 'claim karo'),
      ...t(1, 'claim', 'link'),
    ],
    warning: {
      hi: 'Rukiye! Income Tax refund seedha aapke bank khaate mein aata hai, kisi link par click karke nahi. Yeh nakli message hai. Link mat kholiye aur koi detail mat bhariye.',
      en: 'Stop! An income tax refund is credited directly to your bank account — never through a link. This is a fake message. Do not open the link or fill in any details.',
    },
    doNotRules: {
      hi: ['Refund ke link par click mat kijiye', 'Bank ya card ki details kisi form mein mat bhariye', 'Refund status sirf incometax.gov.in par khud dekhiye'],
      en: ['Do NOT click any refund link', 'Do NOT enter bank or card details in any form', 'Check refund status only on incometax.gov.in yourself'],
    },
  },
];

/**
 * Warnings for hard rules that have no single scam "type" — used when a hard rule fires but no
 * named playbook matched, so the senior hears a warning that fits exactly what happened.
 */
export const RULE_PATTERNS = {
  CREDENTIAL_REQUEST: {
    id: 'CREDENTIAL_REQUEST',
    title: 'OTP / PIN / Card-Detail Theft Attempt',
    titleHi: 'OTP / PIN Chori ki Koshish',
    ncrpCategory: 'Online Financial Fraud — Vishing for OTP / PIN / Card Details',
    warning: {
      hi: 'Rukiye! Koi bhi bank, police ya company kabhi OTP, PIN, CVV ya card ka number nahi maangti. Jo maang raha hai woh dhokhebaaz hai. Kuch mat bataiye aur abhi call kaat dijiye.',
      en: 'Stop! No bank, police or company ever asks for your OTP, PIN, CVV or card number. Whoever is asking is a fraudster. Do not tell them anything, and hang up now.',
    },
    doNotRules: {
      hi: ['OTP, PIN, CVV ya card number kisi ko mat bataiye', '"Verification" ke naam par phone par kuch mat padhiye', 'Shaq ho toh card ke peeche likhe number par khud bank ko call kijiye'],
      en: ['Do NOT share your OTP, PIN, CVV or card number', "Do NOT read anything out for 'verification'", 'Call your bank yourself on the number printed on your card'],
    },
  },
  SAFE_ACCOUNT: {
    id: 'SAFE_ACCOUNT',
    title: '"Safe Account" Transfer Fraud',
    titleHi: '"Safe Account" Dhokha',
    ncrpCategory: 'Online Financial Fraud — Impersonation, "Safe Account" Transfer',
    warning: {
      hi: 'Rukiye! "Safe account" ya "RBI account" naam ki koi cheez nahi hoti. Koi bhi sarkari vibhag aapke paise surakshit rakhne ke liye transfer nahi karwata. Ek bhi rupaya mat bhejiye.',
      en: 'Stop! There is no such thing as a "safe account" or an "RBI account". No government office ever asks you to move money to keep it safe. Do not send a single rupee.',
    },
    doNotRules: {
      hi: ['Kisi "safe" ya "RBI" account mein paise mat bhejiye', 'Call par bane mat rahiye, abhi kaatiye', 'Parivaar ya bank ke asli number par turant baat kijiye'],
      en: ["Do NOT move money to any 'safe' or 'RBI' account", 'Do NOT stay on the call — hang up now', "Talk to your family or your bank's official number"],
    },
  },
  SECRECY_WITH_DEMAND: {
    id: 'SECRECY_WITH_DEMAND',
    title: 'Secrecy + Money Demand (Isolation Tactic)',
    titleHi: 'Chupke Se Paise Maangna',
    ncrpCategory: 'Online Financial Fraud — Coercion with Isolation',
    warning: {
      hi: 'Rukiye! Jo aapse paise ya OTP maangte hue kehta hai ki kisi ko mat batana, woh dhokhebaaz hai. Abhi call kaatiye aur apne parivaar ko sab kuch bataiye.',
      en: 'Stop! Anyone who asks for money or an OTP and tells you to keep it secret is a fraudster. Hang up now and tell your family everything.',
    },
    doNotRules: {
      hi: ['Baat chhupaiye mat — parivaar ko turant bataiye', 'Paise ya OTP mat dijiye', 'Call par bane mat rahiye'],
      en: ['Do NOT keep it secret — tell your family now', 'Do NOT send money or share an OTP', 'Do NOT stay on the call'],
    },
  },
  FAKE_LINK: {
    id: 'FAKE_LINK',
    title: 'Fake Link (Phishing) Scam',
    titleHi: 'Nakli Link Dhokha',
    ncrpCategory: 'Online Financial Fraud — Phishing Link / Malicious App (APK)',
    warning: {
      hi: 'Rukiye! Yeh link nakli hai. Bank ya sarkari daftar ka naam dikhakar yeh aapka OTP, PIN ya card number churane ke liye banaya gaya hai. Link mat kholiye, kuch mat bhariye, aur koi app install mat kijiye.',
      en: 'Stop! This link is fake. It uses a bank or government name to steal your OTP, PIN or card number. Do not open it, do not fill anything in, and do not install any app.',
    },
    doNotRules: {
      hi: ['Message mein aaye link ko mat kholiye', 'Kisi page par OTP, PIN ya card number mat bhariye', 'Bank ka kaam sirf uske official app ya branch se kijiye'],
      en: ['Do NOT open links that come in messages', 'Do NOT enter an OTP, PIN or card number on any page', "Use only your bank's official app or branch"],
    },
  },
  PAY_TO_RECEIVE: {
    id: 'PAY_TO_RECEIVE',
    title: 'Advance-Fee Fraud (Pay to Receive)',
    titleHi: 'Pehle Fees Bharo Wala Dhokha',
    ncrpCategory: 'Online Financial Fraud — Advance Fee / Pay-to-Receive',
    warning: {
      hi: 'Rukiye! Koi bhi asli inaam, refund, loan, naukri ya policy ka paisa paane ke liye pehle fees, tax ya charge nahi dena padta. Yeh dhokha hai. Koi paisa mat bhejiye.',
      en: 'Stop! No genuine prize, refund, loan, job or policy payout ever asks you to pay a fee, tax or charge first. This is a scam. Do not send any money.',
    },
    doNotRules: {
      hi: ['"Fees", "tax" ya "charge" ke naam par paise mat bhejiye', 'Apni bank details kisi form mein mat bhariye', 'Company ke asli number par khud call karke pakka kijiye'],
      en: ["Do NOT pay any 'fee', 'tax' or 'charge' to receive money", 'Do NOT enter bank details in any form', "Call the company's official number yourself"],
    },
  },
};
/** Hard rules that correspond to an existing scam playbook. */
export const RULE_TO_PLAYBOOK = { PIN_TO_RECEIVE: 'UPI_COLLECT_QR', REMOTE_ACCESS: 'APK_SCREEN_SHARE', DIGITAL_ARREST: 'DIGITAL_ARREST' };

/** The most specific advice for a set of fired hard rules (null if none apply). */
export function patternForRules(ruleIds = []) {
  // Most specific first: "RBI safe account" should get the safe-account warning, not the
  // general digital-arrest one, even though both rules fire.
  const PRIORITY = ['PIN_TO_RECEIVE', 'REMOTE_ACCESS', 'FAKE_LINK', 'SAFE_ACCOUNT', 'CREDENTIAL_REQUEST', 'PAY_TO_RECEIVE', 'DIGITAL_ARREST', 'SECRECY_WITH_DEMAND'];
  const ordered = [...new Set(ruleIds.filter(Boolean))].sort((a, b) => PRIORITY.indexOf(a) - PRIORITY.indexOf(b));
  for (const id of ordered) {
    if (RULE_TO_PLAYBOOK[id]) return getPlaybook(RULE_TO_PLAYBOOK[id]);
    if (RULE_PATTERNS[id]) return RULE_PATTERNS[id];
  }
  return null;
}

/** Fallback used when money is lost but no known playbook matched. */
export const GENERIC_LOSS_PATTERN = {
  id: 'UNAUTHORIZED_DEBIT',
  title: 'Unauthorized Transaction / Online Fraud',
  titleHi: 'Anadhikrit Len-den / Online Dhokha',
  ncrpCategory: 'Online Financial Fraud — Unauthorized Debit',
};

export const SUSPICIOUS_PATTERN = {
  id: 'SUSPICIOUS_REQUEST',
  title: 'Suspicious Request — Possible Scam',
  titleHi: 'Shaqi Maang — Ho Sakta Hai Dhokha',
  warning: {
    hi: 'Saavdhaan! Is baat mein dhokhe ke kuch nishaan hain. Jab tak aap apne parivaar se baat na kar lein, koi OTP, PIN ya paisa mat dijiye.',
    en: 'Careful! This has some warning signs of a scam. Until you have spoken to your family, do not share any OTP, PIN or money.',
  },
  doNotRules: {
    hi: ['OTP, PIN ya password kisi ko mat bataiye', 'Jaldbaazi mein koi paisa transfer mat kijiye', 'Pehle parivaar ke kisi sadasya se baat kijiye'],
    en: ['Do NOT share OTP, PIN or password with anyone', 'Do NOT transfer money in a hurry', 'Talk to a family member first'],
  },
};

/** One weak warning sign: not alarming, but worth a pause and a check with family. */
export const CAUTION_PATTERN = {
  id: 'CAUTION',
  title: 'Pause and Verify',
  titleHi: 'Rukiye aur Pakka Kijiye',
  warning: {
    hi: 'Thoda rukiye. Is baat mein ek shaq wali baat hai. Koi bhi paisa, OTP ya PIN dene se pehle apne parivaar se, ya bank ke asli number par khud call karke pakka kijiye.',
    en: 'Take a moment. One thing here looks a little unusual. Before you share any money, OTP or PIN, check with your family or call your bank yourself on its official number.',
  },
  doNotRules: {
    hi: ['Jaldbaazi mein koi paisa mat bhejiye', 'OTP, PIN ya password kisi ko mat bataiye', 'Shaq ho toh khud asli number par call karke pakka kijiye'],
    en: ['Do NOT send money in a hurry', 'Do NOT share your OTP, PIN or password', 'If unsure, call back yourself on the official number'],
  },
};

/** Used when the senior is dealing with someone in person or through an official channel. */
export const GENUINE_PATTERN = {
  id: 'GENUINE_CONTEXT',
  title: 'Sounds Genuine — Still Double-Check',
  titleHi: 'Asli Lagta Hai — Phir Bhi Pakka Kijiye',
  warning: {
    hi: 'Yeh asli baat lag rahi hai, kyunki aap saamne se ya kisi official tareeke se baat kar rahe hain. Phir bhi dhyaan rakhiye: OTP sirf saamne khade insaan ko, sirf apne mangaye kaam ke liye dijiye, phone par kabhi nahi. PIN ya CVV kabhi kisi ko mat bataiye.',
    en: 'This sounds genuine, because you are dealing with them in person or through an official channel. Still, take care: give an OTP only to the person in front of you, only for something you asked for yourself, and never over the phone. Never share your PIN or CVV with anyone.',
  },
  doNotRules: {
    hi: ['Phone par OTP mat dijiye, chahe baat asli lage', 'PIN, CVV ya password kabhi kisi ko mat bataiye', 'Shaq ho toh ID card dekhiye, ya official number par khud call kijiye'],
    en: ['Do NOT share an OTP over the phone, even if this seems genuine', 'Do NOT share your PIN, CVV or password with anyone', 'If unsure, ask to see an ID card, or call the official number yourself'],
  },
};

export const SAFE_PATTERN = {
  id: 'NONE',
  title: 'No Known Warning Signs',
  titleHi: 'Koi Jaana-Pehchaana Khatra Nahi Dikha',
  warning: {
    hi: 'Mujhe is baat mein koi jaana-pehchaana dhokha nahi dikha. Phir bhi yaad rakhiye — OTP, PIN ya password kabhi kisi ko mat bataiye, aur shaq ho toh parivaar se poochiye.',
    en: "I did not find any known scam pattern here. Still, remember — never share your OTP, PIN or password, and ask your family if anything feels wrong.",
  },
  doNotRules: {
    hi: ['OTP, PIN ya password kabhi share mat kijiye', 'Anjaan link par click mat kijiye', 'Shaq ho toh 1930 par call kijiye'],
    en: ['Never share OTP, PIN or password', 'Do not click unknown links', 'If in doubt, call 1930'],
  },
};

// Precompile trigger regexes once.
const compile = (triggers) => triggers.map((tr) => ({ ...tr, re: phraseRegex(tr.phrase, '') }));
const COMPILED = PLAYBOOKS.map((pb) => ({ playbook: pb, triggers: compile(pb.triggers) }));

export const PLAYBOOK_IDS = PLAYBOOKS.map((p) => p.id);
export const getPlaybook = (id) =>
  PLAYBOOKS.find((p) => p.id === id) ??
  RULE_PATTERNS[id] ??
  [GENERIC_LOSS_PATTERN, SUSPICIOUS_PATTERN, CAUTION_PATTERN, GENUINE_PATTERN, SAFE_PATTERN].find((p) => p.id === id) ??
  null;

function scoreTriggers(normalized, triggers) {
  let score = 0;
  let maxWeight = 0;
  const matched = [];
  for (const tr of triggers) {
    if (tr.re.test(normalized)) {
      score += tr.weight;
      maxWeight = Math.max(maxWeight, tr.weight);
      matched.push(tr.phrase);
    }
  }
  return { score, maxWeight, matched };
}

/**
 * Scores the normalized transcript against every playbook.
 * Playbooks only NAME the scam; how dangerous it is comes from riskEngine.js.
 * @returns {{ ranked: Array<{id, score, maxWeight, matched}> }}
 */
export function scorePlaybooks(normalized) {
  const ranked = COMPILED.map(({ playbook, triggers }) => ({ id: playbook.id, ...scoreTriggers(normalized, triggers) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || b.maxWeight - a.maxWeight);
  return { ranked };
}
