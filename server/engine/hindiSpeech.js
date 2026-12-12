/**
 * Devanagari scripts for everything Kavach SPEAKS in Hindi.
 *
 * Hindi text-to-speech voices (Chrome's "Google हिन्दी", macOS "Lekha", Sarvam Bulbul hi-IN)
 * read Devanagari naturally but mangle romanised Hinglish ("Rukiye" is read like English).
 * The on-screen captions stay in Hinglish; these strings are what the voice says.
 */
import { formatINR } from './hinglishParser.js';

export const WARNINGS_DEV = {
  DIGITAL_ARREST:
    'रुकिए! यह सौ प्रतिशत नकली कॉल है। पुलिस, सीबीआई या कोई भी सरकारी अफ़सर कभी वीडियो कॉल पर गिरफ़्तार नहीं करता, और न ही पैसे माँगता है। डिजिटल अरेस्ट नाम की कोई चीज़ होती ही नहीं। अभी कॉल काट दीजिए और अपने परिवार को बताइए।',
  KYC_FRAUD:
    'रुकिए! यह नकली केवाईसी कॉल या मैसेज है। कोई भी बैंक फ़ोन पर या लिंक भेजकर केवाईसी अपडेट नहीं करवाता, और कभी ओटीपी नहीं माँगता। लिंक पर क्लिक मत कीजिए, और ओटीपी किसी को मत बताइए।',
  ELECTRICITY_SCAM:
    'रुकिए! यह बिजली बिल का नकली मैसेज है। बिजली विभाग कभी पर्सनल नंबर से मैसेज भेजकर रात को कनेक्शन काटने की धमकी नहीं देता। किसी नंबर पर कॉल मत कीजिए, और कोई ऐप इंस्टॉल मत कीजिए।',
  UPI_COLLECT_QR:
    'रुकिए! पैसे लेने के लिए कभी भी यूपीआई पिन नहीं डालना पड़ता। पिन डालने का मतलब है कि पैसे आपके खाते से जाएँगे। यह क्यूआर कोड वाला धोखा है। कोई पिन मत डालिए।',
  APK_SCREEN_SHARE:
    'रुकिए! यह ऐप आपके फ़ोन का पूरा कंट्रोल चोर को दे देता है। कोई भी असली बैंक या कंपनी एनीडेस्क, टीमव्यूअर या एपीके फ़ाइल इंस्टॉल नहीं करवाती। अभी कुछ भी इंस्टॉल मत कीजिए।',
  COURIER_PARCEL:
    'रुकिए! यह नकली कूरियर या पार्सल वाला धोखा है। कोई भी कूरियर कंपनी फ़ोन पर कस्टम्स फ़ीस या जुर्माना नहीं माँगती। कॉल काटिए, और कोई भी पैसा मत भेजिए।',
  RELATIVE_VOICE_CLONE:
    'रुकिए! आजकल चोर एआई से आपके बच्चों की बिल्कुल वैसी ही आवाज़ बना लेते हैं। पैसे भेजने से पहले, अपने बेटे या बेटी को उनके पुराने नंबर पर ख़ुद कॉल करके पक्का कीजिए।',
  JOB_TASK_SCAM:
    'रुकिए! यह ऑनलाइन टास्क या नौकरी वाला धोखा है। शुरू में थोड़े पैसे देकर भरोसा जीतते हैं, फिर टास्क के नाम पर बड़ी रकम ले लेते हैं। आगे एक भी रुपया मत लगाइए।',
  LOTTERY_CASHBACK:
    'रुकिए! आपने कोई लॉटरी नहीं जीती है। असली इनाम के लिए कभी भी पहले फ़ीस या टैक्स नहीं भरना पड़ता। यह धोखा है, कोई पैसा मत भेजिए।',
  TAX_REFUND_FRAUD:
    'रुकिए! इनकम टैक्स का रिफ़ंड सीधे आपके बैंक खाते में आता है, किसी लिंक पर क्लिक करके नहीं। यह नकली मैसेज है। लिंक मत खोलिए, और कोई जानकारी मत भरिए।',
  CREDENTIAL_REQUEST:
    'रुकिए! कोई भी बैंक, पुलिस या कंपनी कभी ओटीपी, पिन, सीवीवी या कार्ड का नंबर नहीं माँगती। जो माँग रहा है, वह धोखेबाज़ है। कुछ मत बताइए और अभी कॉल काट दीजिए।',
  SAFE_ACCOUNT:
    'रुकिए! "सेफ अकाउंट" या "आरबीआई अकाउंट" नाम की कोई चीज़ नहीं होती। कोई भी सरकारी विभाग आपके पैसे सुरक्षित रखने के लिए ट्रांसफर नहीं करवाता। एक भी रुपया मत भेजिए।',
  SECRECY_WITH_DEMAND:
    'रुकिए! जो आपसे पैसे या ओटीपी माँगते हुए कहता है कि किसी को मत बताना, वह धोखेबाज़ है। अभी कॉल काटिए और अपने परिवार को सब कुछ बताइए।',
  FAKE_LINK:
    'रुकिए! यह लिंक नकली है। बैंक या सरकारी दफ़्तर का नाम दिखाकर यह आपका ओटीपी, पिन या कार्ड नंबर चुराने के लिए बनाया गया है। लिंक मत खोलिए, कुछ मत भरिए, और कोई ऐप इंस्टॉल मत कीजिए।',
  PAY_TO_RECEIVE:
    'रुकिए! कोई भी असली इनाम, रिफ़ंड, लोन, नौकरी या पॉलिसी का पैसा पाने के लिए पहले फ़ीस, टैक्स या चार्ज नहीं देना पड़ता। यह धोखा है। कोई पैसा मत भेजिए।',
  SUSPICIOUS_REQUEST:
    'सावधान! इस बात में धोखे के कुछ निशान हैं। जब तक आप अपने परिवार से बात न कर लें, कोई ओटीपी, पिन या पैसा मत दीजिए।',
  CAUTION:
    'थोड़ा रुकिए। इस बात में एक शक वाली बात है। कोई भी पैसा, ओटीपी या पिन देने से पहले अपने परिवार से, या बैंक के असली नंबर पर ख़ुद कॉल करके पक्का कीजिए।',
  GENUINE_CONTEXT:
    'यह असली बात लग रही है, क्योंकि आप सामने से या किसी आधिकारिक तरीके से बात कर रहे हैं। फिर भी ध्यान रखिए: ओटीपी सिर्फ़ सामने खड़े इंसान को, सिर्फ़ अपने मँगाए काम के लिए दीजिए, फ़ोन पर कभी नहीं। पिन या सीवीवी कभी किसी को मत बताइए।',
  NONE: 'मुझे इस बात में कोई जाना-पहचाना धोखा नहीं दिखा। फिर भी याद रखिए, ओटीपी, पिन या पासवर्ड कभी किसी को मत बताइए, और शक हो तो परिवार से पूछिए।',
};

export const TITLES_DEV = {
  DIGITAL_ARREST: 'डिजिटल अरेस्ट धोखा',
  KYC_FRAUD: 'नकली बैंक केवाईसी धोखा',
  ELECTRICITY_SCAM: 'बिजली बिल धोखा',
  UPI_COLLECT_QR: 'यूपीआई क्यूआर कोड धोखा',
  APK_SCREEN_SHARE: 'स्क्रीन शेयर ऐप धोखा',
  COURIER_PARCEL: 'नकली कूरियर पार्सल धोखा',
  RELATIVE_VOICE_CLONE: 'रिश्तेदार की नकली आवाज़ वाला धोखा',
  JOB_TASK_SCAM: 'ऑनलाइन टास्क या नौकरी धोखा',
  LOTTERY_CASHBACK: 'नकली लॉटरी या इनाम धोखा',
  TAX_REFUND_FRAUD: 'नकली इनकम टैक्स रिफ़ंड धोखा',
  CREDENTIAL_REQUEST: 'ओटीपी या पिन चोरी की कोशिश',
  SAFE_ACCOUNT: 'सेफ अकाउंट वाला धोखा',
  SECRECY_WITH_DEMAND: 'चुपके से पैसे माँगने वाला धोखा',
  PAY_TO_RECEIVE: 'पहले फ़ीस भरो वाला धोखा',
  FAKE_LINK: 'नकली लिंक वाला धोखा',
  UNAUTHORIZED_DEBIT: 'ऑनलाइन धोखा',
  SUSPICIOUS_REQUEST: 'शक वाली माँग — धोखा हो सकता है',
  CAUTION: 'रुकिए और पक्का कीजिए',
  GENUINE_CONTEXT: 'असली लगता है — फिर भी पक्का कीजिए',
  NONE: 'कोई जाना-पहचाना ख़तरा नहीं दिखा',
};

export const amountWarningDev = (amount) => ` यह ${formatINR(amount)} बिल्कुल मत भेजिए।`;

const QUESTION_DEV = {
  amount: 'कितने रुपये कटे',
  bank: 'किस बैंक के खाते से पैसा गया',
  channel: 'पैसा कैसे गया — फ़ोनपे, गूगल पे, यूपीआई, कार्ड या नेट बैंकिंग से',
  timeElapsed: 'पैसा कितनी देर पहले कटा',
  suspectContact: 'स्कैमर का फ़ोन नंबर या यूपीआई आईडी क्या था',
};

/** "10 minutes ago" → "10 मिनट पहले" for the voice. */
export function timeAgoDev(minutesAgo) {
  if (minutesAgo === null || minutesAgo === undefined) return null;
  if (minutesAgo <= 2) return 'अभी-अभी';
  if (minutesAgo < 60) return `लगभग ${minutesAgo} मिनट पहले`;
  if (minutesAgo < 1440) return `लगभग ${Math.round(minutesAgo / 6) / 10} घंटे पहले`;
  return `लगभग ${Math.round(minutesAgo / 1440)} दिन पहले`;
}

/** Spoken label for a known slot value ("PhonePe / UPI" → "PhonePe"). */
const spokenSlot = (slot, slots) => {
  const v = slots[slot];
  if (slot === 'amount') return formatINR(v);
  if (slot === 'channel') return String(v).split(' / ')[0];
  if (slot === 'timeElapsed') return timeAgoDev(slots.minutesAgo) ?? v;
  return v;
};

export function followUpQuestionDev({ slots, askSlots, firstAsk }) {
  const known = ['amount', 'bank', 'channel', 'timeElapsed', 'suspectContact'].filter((s) => slots[s] !== null).map((s) => spokenSlot(s, slots));
  const [q1, q2] = askSlots.map((s) => QUESTION_DEV[s]);
  return [
    firstAsk ? 'घबराइए मत, हम अभी फ़्रीज़ रिक्वेस्ट बनाएँगे।' : 'बहुत अच्छा, बस थोड़ी सी जानकारी और।',
    known.length ? `मैंने नोट कर लिया है: ${known.join(', ')}।` : '',
    `${q1}${q2 ? `, और ${q2}` : ''}?`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function packetReadyDev({ remaining, familyName }) {
  return [
    'आपका 1930 फ़्रीज़ पैकेट तैयार है।',
    remaining > 0
      ? `गोल्डन आवर में लगभग ${remaining} मिनट बचे हैं। अभी तुरंत 1930 पर कॉल कीजिए, और स्क्रीन पर लिखी तीन लाइनें धीरे-धीरे पढ़िए।`
      : 'गोल्डन आवर निकल गया है, लेकिन फिर भी अभी तुरंत 1930 पर कॉल कीजिए। पैसा अब भी रोका जा सकता है।',
    `${familyName ?? 'परिवार'} के लिए व्हाट्सऐप मैसेज भी तैयार है।`,
  ].join(' ');
}

/** The 3-line 1930 operator script in Devanagari (for seniors who read Hindi, and for the voice). */
export function call1930LinesDev({ slots, scamId, minutesAgo, hasIncidentTime }) {
  const amount = slots.amount ? formatINR(slots.amount) : 'रकम (अभी पक्की नहीं)';
  const bank = slots.bank ?? 'बैंक';
  const channel = slots.channel ? String(slots.channel).split(' / ')[0] : 'ऑनलाइन पेमेंट';
  const when = hasIncidentTime ? timeAgoDev(minutesAgo) : 'अभी कुछ देर पहले';
  const contact = slots.suspectContact
    ? `स्कैमर का ${slots.suspectContact.includes('@') ? 'यूपीआई आईडी' : 'नंबर'} ${slots.suspectContact} है`
    : 'स्कैमर का नंबर अभी मेरे पास नहीं है';
  const utr = slots.utr ? `UTR ${slots.utr}` : 'UTR अभी नहीं पता';
  return [
    `मुझे ऑनलाइन फ़्रॉड की शिकायत दर्ज करानी है: मेरे ${bank} खाते से ${channel} के ज़रिए ${amount} ${when} कट गए।`,
    `${contact}, और यह ${TITLES_DEV[scamId] ?? TITLES_DEV.UNAUTHORIZED_DEBIT} था (${utr})।`,
    'कृपया CFCFRMS पर तुरंत शिकायत दर्ज करके यह पैसा फ़्रीज़ करवा दीजिए।',
  ];
}
