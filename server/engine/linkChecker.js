/**
 * Link checker — deterministic, instant, works with no API key.
 *
 * Most Indian SMS / WhatsApp scams carry a link. This reads every link in a message and says,
 * in plain words, why it is dangerous:
 *   - it downloads an app file (.apk)                                   → DANGEROUS
 *   - it uses a bank / government / company name on a domain that is NOT theirs
 *     ("sbi-kyc-update.in", "hdfcbank.com.verify-now.xyz")             → DANGEROUS
 *   - it is a one-letter-off copy of a real domain ("hdfcbnak.com", "amaz0n.in") → DANGEROUS
 *   - a raw IP address, a hidden "@" trick, or a disguised (punycode) name → DANGEROUS
 *   - a link shortener that hides the real address (bit.ly, tinyurl…)    → SUSPICIOUS
 *   - a cheap throw-away domain ending (.xyz, .top, .icu…)               → SUSPICIOUS
 *   - "kyc / verify / refund / blocked" words in the address of an unknown site → SUSPICIOUS
 *
 * It never says a link is "safe": the best verdict is "this address belongs to <bank>", with
 * the advice to open the bank's own app instead of any link. Official domains are a short,
 * hand-checked list (RBI has moved banks to *.bank.in; *.gov.in / *.nic.in are government-only).
 */

// Hand-checked official domains. A host is official if it IS one of these or a subdomain of one.
export const OFFICIAL_DOMAINS = {
  'State Bank of India': ['sbi.co.in', 'onlinesbi.sbi', 'sbi.bank.in', 'sbi'],
  'HDFC Bank': ['hdfcbank.com', 'hdfc.bank.in', 'hdfcbank.bank.in'],
  'ICICI Bank': ['icicibank.com', 'icici.bank.in', 'icicibank.bank.in'],
  'Axis Bank': ['axisbank.com', 'axis.bank.in', 'axisbank.bank.in'],
  'Kotak Mahindra Bank': ['kotak.com', 'kotak.bank.in', 'kotakbank.bank.in'],
  'Punjab National Bank': ['pnbindia.in', 'pnb.bank.in'],
  'Bank of Baroda': ['bankofbaroda.in', 'bankofbaroda.bank.in'],
  'Canara Bank': ['canarabank.com', 'canarabank.bank.in'],
  'Union Bank of India': ['unionbankofindia.co.in', 'unionbankofindia.bank.in'],
  'Yes Bank': ['yesbank.in', 'yesbank.bank.in'],
  'India Post / IPPB': ['indiapost.gov.in', 'ippbonline.com'],
  Paytm: ['paytm.com', 'paytm.in'],
  PhonePe: ['phonepe.com'],
  'Google Pay': ['pay.google.com', 'google.com'],
  NPCI: ['npci.org.in'],
  RBI: ['rbi.org.in'],
  UIDAI: ['uidai.gov.in'],
  'Income Tax Department': ['incometax.gov.in'],
  EPFO: ['epfindia.gov.in'],
  Amazon: ['amazon.in', 'amazon.com'],
  Flipkart: ['flipkart.com'],
  FedEx: ['fedex.com'],
  DHL: ['dhl.com', 'dhl.co.in'],
  'Blue Dart': ['bluedart.com'],
  IRCTC: ['irctc.co.in'],
  LIC: ['licindia.in'],
  WhatsApp: ['whatsapp.com', 'wa.me'],
};
const OFFICIAL_LIST = Object.entries(OFFICIAL_DOMAINS).flatMap(([owner, domains]) => domains.map((d) => ({ owner, domain: d })));

// Names scammers put in fake addresses → whose name it is.
const BRAND_WORDS = {
  sbi: 'State Bank of India', onlinesbi: 'State Bank of India', yono: 'State Bank of India', hdfc: 'HDFC Bank', icici: 'ICICI Bank',
  axis: 'Axis Bank', kotak: 'Kotak Mahindra Bank', pnb: 'Punjab National Bank', bob: 'Bank of Baroda', baroda: 'Bank of Baroda',
  canara: 'Canara Bank', unionbank: 'Union Bank of India', yesbank: 'Yes Bank', ippb: 'India Post / IPPB', indiapost: 'India Post / IPPB',
  paytm: 'Paytm', phonepe: 'PhonePe', gpay: 'Google Pay', googlepay: 'Google Pay', npci: 'NPCI', bhim: 'NPCI', upi: 'NPCI', rbi: 'RBI',
  reservebank: 'RBI', uidai: 'UIDAI', aadhaar: 'UIDAI', aadhar: 'UIDAI', incometax: 'Income Tax Department', itr: 'Income Tax Department',
  epfo: 'EPFO', epf: 'EPFO', amazon: 'Amazon', flipkart: 'Flipkart', fedex: 'FedEx', dhl: 'DHL', bluedart: 'Blue Dart', irctc: 'IRCTC',
  lic: 'LIC', kbc: 'KBC (no official prize site)', trai: 'TRAI', cbi: 'CBI', bescom: 'electricity board', msedcl: 'electricity board',
  bses: 'electricity board', tneb: 'electricity board', tatapower: 'electricity board', electricity: 'electricity board', bijli: 'electricity board',
};
const SHORTENERS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'cutt.ly', 'rb.gy', 'is.gd', 'shorturl.at', 'tiny.cc', 'ow.ly', 's.id', 'rebrand.ly',
  'shorte.st', 'bl.ink', 'v.gd', 'surl.li', 'tinu.be', 'cli.re', 'short.gy', 'shrtco.de', 'u.to', 'qr.ae', 'lnkd.in', 'buff.ly',
]);
// Domain endings that cost almost nothing and are heavily used for throw-away scam sites.
const RISKY_TLDS = new Set([
  'xyz', 'top', 'icu', 'click', 'link', 'live', 'online', 'site', 'shop', 'buzz', 'vip', 'work', 'rest', 'cfd', 'sbs', 'lol', 'monster',
  'quest', 'cyou', 'bond', 'support', 'help', 'info', 'today', 'win', 'loan', 'top', 'gq', 'tk', 'ml', 'cf', 'ga', 'cam', 'mom', 'fun',
]);
const BAIT_WORDS = ['kyc', 'verify', 'verification', 'update', 'refund', 'reward', 'rewards', 'prize', 'blocked', 'block', 'suspend', 'login', 'otp', 'pan', 'redeem', 'claim', 'cashback', 'bonus', 'bill', 'challan', 'parcel', 'delivery', 'customs', 'secure', 'support', 'helpdesk', 'unlock', 'reactivate'];

// Links in free text: with a scheme, starting with www., or a bare domain with a known ending.
const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"'”“)]+|(?:[a-z0-9-]+\.)+(?:com|in|co\.in|org|net|xyz|top|icu|click|link|live|online|site|shop|buzz|vip|info|me|ly|gl|gy|at|id|cc|io|app|sbi|support|help|today|win|loan|cfd|sbs|lol|quest|cyou|bond|cam|fun|bank\.in|gov\.in|nic\.in)(?:\/[^\s<>"'”“)]*)?)/gi;

const LEVEL_RANK = { UNKNOWN: 0, OFFICIAL: 0, SUSPICIOUS: 1, DANGEROUS: 2 };

/** All links found in a message (deduplicated, trailing punctuation removed). */
export function extractLinks(text) {
  const found = String(text ?? '').match(URL_RE) ?? [];
  return [...new Set(found.map((u) => u.replace(/[.,;:!?]+$/, '')))].slice(0, 10);
}

function parse(raw) {
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  try {
    const u = new URL(withScheme);
    return { url: u, host: u.hostname.toLowerCase().replace(/^www\./, ''), hasUserinfo: Boolean(u.username) || /\/\/[^/]*@/.test(withScheme) };
  } catch {
    return null;
  }
}

const isSubdomainOf = (host, domain) => host === domain || host.endsWith(`.${domain}`);
const officialOwner = (host) => OFFICIAL_LIST.find((o) => o.domain.includes('.') && isSubdomainOf(host, o.domain))?.owner ?? null;
const isGovernment = (host) => /\.(gov|nic)\.in$/.test(host);

/** Edit distance, for lookalikes ("hdfcbnak" vs "hdfcbank"). */
function distance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1)
    for (let j = 1; j <= b.length; j += 1)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
const deLeet = (s) => s.replace(/0/g, 'o').replace(/1/g, 'l').replace(/3/g, 'e').replace(/5/g, 's').replace(/rn/g, 'm').replace(/vv/g, 'w');

const REASONS = {
  APK: { en: 'It downloads an app file (.apk). Installing it can give a stranger control of your phone.', hi: 'Yeh ek app file (.apk) download karta hai. Ise install karne se anjaan aadmi ko aapke phone ka control mil sakta hai.' },
  BRAND: { en: 'It uses the name “{brand}”, but the address does not belong to {brand}.', hi: 'Ismein “{brand}” ka naam hai, par yeh address {brand} ka nahi hai.' },
  LOOKALIKE: { en: 'The address is a near-copy of {domain} ({brand}) with letters changed — a classic fake.', hi: 'Yeh address {domain} ({brand}) ki nakal hai, kuch akshar badle hue — yeh nakli site ka tareeka hai.' },
  IP: { en: 'It is a bare number address instead of a name — real banks and offices never do this.', hi: 'Ismein naam ki jagah sirf number hain — asli bank ya daftar aisa kabhi nahi karte.' },
  USERINFO: { en: 'It hides the real address behind an “@” trick.', hi: 'Ismein “@” ki chaal se asli address chhupaya gaya hai.' },
  PUNYCODE: { en: 'It uses disguised letters that only look like a real name.', hi: 'Ismein aise akshar hain jo sirf asli naam jaise dikhte hain.' },
  SHORTENER: { en: 'It is a short link that hides where it really goes.', hi: 'Yeh chhota link hai jo asli jagah chhupata hai.' },
  RISKY_TLD: { en: 'It ends in “.{tld}”, a cheap ending often used for throw-away scam sites.', hi: 'Iske aakhir mein “.{tld}” hai, jo aksar nakli sites ke liye istemaal hota hai.' },
  BAIT: { en: 'The address uses pressure words like “{word}” on an unknown site.', hi: 'Anjaan site ke address mein “{word}” jaise dabaav wale shabd hain.' },
  HTTP: { en: 'It is not a secure (https) address.', hi: 'Yeh surakshit (https) address nahi hai.' },
  OFFICIAL: { en: 'The address belongs to {brand}. Still, open the official app yourself rather than tapping links in messages.', hi: 'Yeh address {brand} ka hai. Phir bhi, message ke link ki jagah khud official app kholiye.' },
  GOVERNMENT: { en: 'It is a government (.gov.in / .nic.in) address. Still, never enter an OTP or PIN on a page you reached from a message.', hi: 'Yeh sarkari (.gov.in / .nic.in) address hai. Phir bhi, message se khule page par kabhi OTP ya PIN mat daaliye.' },
};
const reason = (id, vars = {}) => {
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  return { id, en: fill(REASONS[id].en), hi: fill(REASONS[id].hi) };
};

/** Checks one link. */
export function checkLink(raw) {
  const p = parse(raw);
  if (!p) return { url: raw, host: null, verdict: 'UNKNOWN', reasons: [] };
  const { url, host } = p;
  const reasons = [];
  let verdict = 'UNKNOWN';
  const raise = (v) => {
    if (LEVEL_RANK[v] > LEVEL_RANK[verdict]) verdict = v;
  };
  const path = `${url.pathname}${url.search}`.toLowerCase();
  const labels = host.split('.');
  const tld = labels.at(-1);
  const owner = officialOwner(host);
  const gov = isGovernment(host);

  if (/\.apk(?:$|[?#])/i.test(url.pathname) || /\.apk\b/.test(path)) {
    reasons.push(reason('APK'));
    raise('DANGEROUS');
  }
  if (p.hasUserinfo) {
    reasons.push(reason('USERINFO'));
    raise('DANGEROUS');
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    reasons.push(reason('IP'));
    raise('DANGEROUS');
  }
  if (labels.some((l) => l.startsWith('xn--'))) {
    reasons.push(reason('PUNYCODE'));
    raise('DANGEROUS');
  }
  if (SHORTENERS.has(host)) {
    reasons.push(reason('SHORTENER'));
    raise('SUSPICIOUS');
  }

  if (!owner && !gov && !SHORTENERS.has(host)) {
    // A brand's name used on someone else's domain.
    const words = host.replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean);
    const joined = words.join('');
    const brandWord = Object.keys(BRAND_WORDS).find((w) => (w.length <= 3 ? words.includes(w) : joined.includes(w) || deLeet(joined).includes(w)));
    const leetBrand = brandWord && !joined.includes(brandWord); // "amaz0n-offer" — a disguised name
    if (brandWord) {
      const twin = leetBrand && OFFICIAL_LIST.find((o) => o.owner === BRAND_WORDS[brandWord]);
      reasons.push(twin ? reason('LOOKALIKE', { domain: twin.domain, brand: twin.owner }) : reason('BRAND', { brand: BRAND_WORDS[brandWord] }));
      raise('DANGEROUS');
    } else {
      // A near-copy of an official name ("hdfcbnak.com", "amaz0n.in", "paytrn.com").
      const rawCore = labels.length >= 2 ? labels.at(-2) : labels[0];
      const core = deLeet(rawCore);
      const twin = OFFICIAL_LIST.find(({ domain }) => {
        const real = domain.split('.')[0];
        if (real.length < 5 || rawCore === real) return false;
        return core === real || distance(core, real) <= (real.length >= 8 ? 2 : 1);
      });
      if (twin) {
        reasons.push(reason('LOOKALIKE', { domain: twin.domain, brand: twin.owner }));
        raise('DANGEROUS');
      }
    }
    if (RISKY_TLDS.has(tld)) {
      reasons.push(reason('RISKY_TLD', { tld }));
      raise('SUSPICIOUS');
    }
    const bait = BAIT_WORDS.find((w) => new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(`${host} ${path}`));
    if (bait) {
      reasons.push(reason('BAIT', { word: bait }));
      raise('SUSPICIOUS');
    }
    if (url.protocol === 'http:' && /^https?:\/\//i.test(raw) && verdict !== 'UNKNOWN') reasons.push(reason('HTTP'));
  }

  if (verdict === 'UNKNOWN' && owner) {
    verdict = 'OFFICIAL';
    reasons.push(reason('OFFICIAL', { brand: owner }));
  } else if (verdict === 'UNKNOWN' && gov) {
    verdict = 'OFFICIAL';
    reasons.push(reason('GOVERNMENT'));
  }
  return { url: raw, host, verdict, owner, reasons };
}

/** Checks every link in a message. `worst` is the most serious verdict. */
export function checkLinks(text) {
  const links = extractLinks(text).map(checkLink);
  if (!links.length) return { links, worst: null };
  const has = (v) => links.some((l) => l.verdict === v);
  const worst = has('DANGEROUS') ? 'DANGEROUS' : has('SUSPICIOUS') ? 'SUSPICIOUS' : has('UNKNOWN') ? 'UNKNOWN' : 'OFFICIAL';
  return { links, worst };
}
