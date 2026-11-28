/**
 * Golden-Hour Freeze Packet builder.
 *
 * Produces the four artifacts a panicking senior (or their child) needs in the
 * first 60 minutes after money is stolen:
 *   1. a 3-line script to read aloud to the 1930 helpline operator,
 *   2. an NCRP (cybercrime.gov.in) case summary,
 *   3. an RBI zero-liability bank dispute email,
 *   4. a pre-filled WhatsApp SOS for the family emergency contact.
 */
import { formatINR } from './hinglishParser.js';
import { call1930LinesDev } from './hindiSpeech.js';

export const GOLDEN_HOUR_MINUTES = 60;
export const RBI_CIRCULAR = 'DBR.No.Leg.BC.78/09.07.005/2017-18';

/** How the money left — decides how the bank email is framed (see the comment on the email). */
export const TRANSACTION_NATURE = {
  unauthorised: 'Unauthorised — not made or approved by the account holder',
  deceived: 'Authorised under deception — victim was tricked into paying or sharing OTP / PIN',
  unclear: 'Fraudulent — exact mechanism not yet confirmed',
};

const IST_FORMAT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});
export const formatIST = (date) => `${IST_FORMAT.format(new Date(date))} IST`;

/** Normalises a stored phone into wa.me format (country code, digits only). */
export function toWhatsAppNumber(phone) {
  let digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10 && /^[6-9]/.test(digits)) digits = `91${digits}`;
  return digits.length >= 11 ? digits : '';
}

export function buildWhatsAppUrl(phone, text) {
  const number = toWhatsAppNumber(phone);
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

const ncrpSubCategory = (channel) => {
  if (!channel) return 'Other / Not yet known';
  if (/upi|phonepe|google pay|paytm|bhim/i.test(channel)) return 'UPI Related Frauds';
  if (/debit|atm|credit/i.test(channel)) return 'Debit / Credit Card Fraud';
  if (/net banking/i.test(channel)) return 'Internet Banking Related Fraud';
  return 'Other';
};

const or = (value, fallback) => (value === null || value === undefined || value === '' ? fallback : value);

/**
 * @param {object} p
 * @param {object} p.slots       amount, bank, channel, suspectContact, utr, timeElapsed, minutesAgo
 * @param {object} p.scam        { id, title, titleHi, ncrpCategory? }
 * @param {object} [p.familyContact] { name, relation, phone }
 * @param {object} [p.profile]   { name }
 * @param {string[]} [p.transcripts] what the senior said, in order
 * @param {string} [p.incidentAt] ISO time the money left (derived from minutesAgo)
 * @param {string} [p.sessionId]
 * @param {Date}   [p.now]
 */
export function buildActionPacket({ slots, scam, familyContact, contacts = [], profile, transcripts = [], incidentAt, sessionId, transactionNature = 'unclear', now = new Date() }) {
  const minutesAgo = incidentAt ? Math.max(0, Math.round((now.getTime() - new Date(incidentAt).getTime()) / 60000)) : null;
  const effectiveIncidentAt = incidentAt ?? now.toISOString();
  const goldenHourRemainingMinutes = Math.max(0, GOLDEN_HOUR_MINUTES - (minutesAgo ?? 0));
  const goldenHourEndsAt = new Date(new Date(effectiveIncidentAt).getTime() + GOLDEN_HOUR_MINUTES * 60000).toISOString();

  const amountEn = slots.amount ? formatINR(slots.amount) : 'an amount I am still confirming';
  const amountHi = slots.amount ? formatINR(slots.amount) : 'rakam (abhi pakki nahi)';
  const bankEn = or(slots.bank, 'my bank');
  const channelEn = or(slots.channel, 'online payment');
  const timeEn = minutesAgo !== null && incidentAt ? (minutesAgo <= 2 ? 'just now' : minutesAgo < 60 ? `about ${minutesAgo} minutes ago` : `about ${Math.round(minutesAgo / 6) / 10} hours ago`) : 'very recently';
  const timeHi = minutesAgo !== null && incidentAt ? (minutesAgo <= 2 ? 'abhi-abhi' : minutesAgo < 60 ? `lagbhag ${minutesAgo} minute pehle` : `lagbhag ${Math.round(minutesAgo / 6) / 10} ghante pehle`) : 'abhi kuch der pehle';
  const contactEn = slots.suspectContact ? `The scammer's ${slots.suspectContact.includes('@') ? 'UPI ID' : 'phone number'} is ${slots.suspectContact}` : "I do not have the scammer's number yet";
  const contactHi = slots.suspectContact ? `Scammer ka ${slots.suspectContact.includes('@') ? 'UPI ID' : 'number'} ${slots.suspectContact} hai` : 'Scammer ka number abhi mere paas nahi hai';
  const utrEn = slots.utr ? `UTR ${slots.utr}` : 'UTR not available yet';
  const utrHi = slots.utr ? `UTR ${slots.utr}` : 'UTR abhi nahi pata';
  const scamTitle = scam?.title ?? 'Online Financial Fraud';
  const scamTitleHi = scam?.titleHi ?? 'Online Dhokha';

  // 1. Script for the 1930 operator — three short sentences.
  const call1930Lines = [
    `I want to report an online financial fraud: ${amountEn} was debited from my ${bankEn} account through ${channelEn} ${timeEn}.`,
    `${contactEn}, and this was ${/^[aeiou]/i.test(scamTitle) ? 'an' : 'a'} ${scamTitle} (${utrEn}).`,
    'Please register my complaint on CFCFRMS immediately and ask the bank to freeze and hold this money in the receiving accounts.',
  ];
  const call1930LinesHindi = [
    `Mujhe online fraud ki shikayat darj karani hai: mere ${or(slots.bank, 'bank')} khaate se ${or(slots.channel, 'online payment')} ke zariye ${amountHi} ${timeHi} kat gaye.`,
    `${contactHi}, yeh ${scamTitleHi} tha (${utrHi}).`,
    'Kripya CFCFRMS par turant complaint darj karke yeh paisa freeze karwa dijiye.',
  ];

  // 2. NCRP case summary.
  const narrative = transcripts.filter(Boolean).map((t) => `"${t.trim()}"`).join(' ');
  const ncrpFields = [
    ['Incident Category', 'Online Financial Fraud'],
    ['Sub-Category', ncrpSubCategory(slots.channel)],
    ['Fraud Type', scam?.ncrpCategory ?? scamTitle],
    ['Financial Loss (INR)', slots.amount ? formatINR(slots.amount) : 'To be confirmed'],
    ['Victim Bank', or(slots.bank, 'To be confirmed')],
    ['Payment Mode', or(slots.channel, 'To be confirmed')],
    ['Time of Fraud', incidentAt ? `${formatIST(incidentAt)} (reported ${timeEn})` : `Shortly before ${formatIST(now)}`],
    ['Suspect Contact / UPI ID', or(slots.suspectContact, 'Not known')],
    ['UTR / Transaction Ref', or(slots.utr, 'Not available — take from bank SMS / statement')],
    ['Transaction Nature', TRANSACTION_NATURE[transactionNature] ?? TRANSACTION_NATURE.unclear],
    ['Action Requested', 'Immediate CFCFRMS lien / freeze on beneficiary (mule) accounts'],
    ['Victim Statement', narrative || 'N/A'],
  ];
  const ncrpSummary = [
    'NCRP (cybercrime.gov.in) — Financial Fraud Complaint Summary',
    ...ncrpFields.map(([k, v]) => `${k}: ${v}`),
    `Prepared by Kavach${sessionId ? ` · ref ${sessionId.slice(0, 8)}` : ''} on ${formatIST(now)}`,
  ].join('\n');

  // 3. Bank dispute email. Its legal framing depends on what happened, because RBI's
  //    zero-liability protection (circular DBR.No.Leg.BC.78) covers UNAUTHORISED transactions —
  //    third-party breaches reported within 3 working days. When the victim was deceived into
  //    paying or sharing an OTP/PIN, the circular treats that as customer negligence, so the
  //    email asks for a fraud complaint, a hold on the beneficiary's funds and recovery instead
  //    of claiming automatic reversal.
  const victimName = profile?.name || '[Your Full Name]';
  const amountText = slots.amount ? formatINR(slots.amount) : '[amount]';
  const nature = TRANSACTION_NATURE[transactionNature] ? transactionNature : 'unclear';
  const subjects = {
    unauthorised: `URGENT: Unauthorised transaction of ${amountText} — block, reverse and apply zero liability (RBI ${RBI_CIRCULAR})`,
    deceived: `URGENT: Cyber fraud of ${amountText} — block account access, hold beneficiary funds and start recovery`,
    unclear: `URGENT: Fraudulent transaction of ${amountText} — block, hold beneficiary funds and review liability (RBI ${RBI_CIRCULAR})`,
  };
  const openings = {
    unauthorised: `I, ${victimName}, holder of account number [last 4 digits: XXXX], am reporting an electronic transaction that I did not make or authorise.`,
    deceived: `I, ${victimName}, holder of account number [last 4 digits: XXXX], am reporting a cyber fraud. I was deceived by fraudsters (${scamTitle}) into making this payment or sharing my details.`,
    unclear: `I, ${victimName}, holder of account number [last 4 digits: XXXX], am reporting a fraudulent transaction carried out by cyber fraudsters (${scamTitle}).`,
  };
  const requests = {
    unauthorised: [
      `I am notifying the bank within 3 working days. Under the RBI circular ${RBI_CIRCULAR} (Customer Protection – Limiting Liability of Customers in Unauthorised Electronic Banking Transactions), I request you to:`,
      `1. Immediately block my UPI / card / net-banking access to prevent further debits.`,
      `2. Raise a dispute and coordinate a lien / hold on the beneficiary account.`,
      `3. Credit the disputed amount (shadow reversal) within 10 working days, as the circular requires.`,
      `4. Share the complaint reference number and the transaction trail with me in writing.`,
    ],
    deceived: [
      `I have reported this on the National Cyber Crime Helpline 1930 / cybercrime.gov.in. I request you to:`,
      `1. Immediately block my UPI / card / net-banking access and change my credentials to prevent further debits.`,
      `2. Register a fraud complaint and act on the 1930 / CFCFRMS request to put a lien / hold on the beneficiary (mule) account.`,
      `3. Begin recovery of the amount under your fraud policy, and review my liability under RBI circular ${RBI_CIRCULAR} to the extent it applies.`,
      `4. Share the complaint reference number and the transaction trail with me in writing.`,
    ],
    unclear: [
      `I have reported this on the National Cyber Crime Helpline 1930 / cybercrime.gov.in. I request you to:`,
      `1. Immediately block my UPI / card / net-banking access to prevent further debits.`,
      `2. Register a fraud complaint and coordinate a lien / hold on the beneficiary account through CFCFRMS.`,
      `3. Where any part of this transaction was unauthorised, apply zero / limited liability under RBI circular ${RBI_CIRCULAR}, including shadow credit within 10 working days.`,
      `4. Share the complaint reference number and the transaction trail with me in writing.`,
    ],
  };
  const bankDisputeSubject = subjects[nature];
  const bankDisputeBody = [
    `To,`,
    `The Branch Manager / Grievance Redressal Officer,`,
    `${or(slots.bank, '[Bank Name]')}`,
    ``,
    `Subject: ${bankDisputeSubject}`,
    ``,
    `Dear Sir/Madam,`,
    ``,
    openings[nature],
    ``,
    `Transaction details:`,
    `• Amount: ${amountText}`,
    `• Mode: ${or(slots.channel, '[UPI / card / net banking]')}`,
    `• Date & time: ${incidentAt ? formatIST(incidentAt) : '[date & time]'}`,
    `• Beneficiary / fraudster contact: ${or(slots.suspectContact, '[not known]')}`,
    `• UTR / reference no.: ${or(slots.utr, '[from SMS / statement]')}`,
    ``,
    ...requests[nature],
    ``,
    `Yours faithfully,`,
    `${victimName}`,
    `Registered mobile: [your mobile number]`,
  ].join('\n');
  const bankDisputeMailto = `mailto:?subject=${encodeURIComponent(bankDisputeSubject)}&body=${encodeURIComponent(bankDisputeBody)}`;

  // 4. Family SOS on WhatsApp.
  const seniorName = profile?.name || 'Aapke parivaar ke sadasya';
  const familyWhatsAppText = [
    `🚨 KAVACH SOS — Cyber Fraud (Golden Hour chal raha hai)`,
    `${seniorName} ke account se paisa kat gaya hai. Kripya turant madad karein.`,
    ``,
    `• Amount: ${slots.amount ? formatINR(slots.amount) : 'pakka nahi'}`,
    `• Bank: ${or(slots.bank, 'pakka nahi')}`,
    `• Mode: ${or(slots.channel, 'pakka nahi')}`,
    `• Time: ${incidentAt ? `${formatIST(incidentAt)} (${timeEn})` : 'abhi kuch der pehle'}`,
    `• Scammer number/UPI: ${or(slots.suspectContact, 'pata nahi')}`,
    `• UTR: ${or(slots.utr, 'abhi nahi')}`,
    `• Fraud type: ${scamTitle}`,
    `• Golden Hour ends: ${formatIST(goldenHourEndsAt)}`,
    ``,
    `✅ Abhi karein:`,
    `1) 1930 par call karein (ya cybercrime.gov.in par complaint)`,
    `2) Bank customer care ko call karke UPI/card block karwayein`,
    `3) Bank ko RBI zero-liability dispute email bhejein`,
    `4) SMS / call log delete na karein — yeh saboot hai`,
  ].join('\n');
  const familyWhatsAppUrl = buildWhatsAppUrl(familyContact?.phone, familyWhatsAppText);
  const familyAlerts = contactAlerts(contacts.length ? contacts : familyContact ? [familyContact] : [], familyWhatsAppText);

  return {
    goldenHourRemainingMinutes,
    goldenHourBasis: incidentAt ? 'reported_time' : 'assumed_now',
    incidentAt: effectiveIncidentAt,
    goldenHourEndsAt,
    call1930Script: call1930Lines.join(' '),
    call1930Lines,
    call1930ScriptHindi: call1930LinesHindi.join(' '),
    call1930LinesHindi,
    call1930LinesDevanagari: call1930LinesDev({ slots, scamId: scam?.id, minutesAgo, hasIncidentTime: Boolean(incidentAt) }),
    ncrpSummary,
    ncrpFields: Object.fromEntries(ncrpFields),
    bankDisputeSubject,
    transactionNature: TRANSACTION_NATURE[transactionNature] ? transactionNature : 'unclear',
    bankDisputeBody,
    bankDisputeMailto,
    familyWhatsAppText,
    familyWhatsAppUrl,
    // Facts for the family message, so it can be re-rendered in the senior's language (i18n/familyMessage.js).
    familyMessage: {
      kind: 'sos',
      seniorName: profile?.name || null,
      amount: slots.amount ?? null,
      bank: slots.bank ?? null,
      channel: slots.channel ?? null,
      incidentAt: incidentAt ?? null,
      minutesAgo,
      suspect: slots.suspectContact ?? null,
      utr: slots.utr ?? null,
      scamId: scam?.id ?? null,
      scamTitle,
      goldenHourEndsAt,
    },
    familyContactName: familyContact ? `${familyContact.name}${familyContact.relation ? ` (${familyContact.relation})` : ''}` : null,
    familyAlerts,
  };
}

/** WhatsApp alert for Flow A — a scam is in progress but no money has left yet. */
/** One WhatsApp link per SOS contact (primary first). With none saved, WhatsApp's own contact picker opens. */
export function contactAlerts(contacts, text) {
  const list = [...contacts].sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)));
  if (!list.length) return [{ name: null, relation: null, primary: true, url: buildWhatsAppUrl('', text) }];
  return list.map((c) => ({ name: c.name, relation: c.relation, primary: Boolean(c.primary), url: buildWhatsAppUrl(c.phone, text) }));
}

export function buildPreventionFamilyAlert({ scam, amount, profile, familyContact, contacts = [], now = new Date() }) {
  const seniorName = profile?.name || 'Aapke parivaar ke sadasya';
  const text = [
    `⚠️ KAVACH ALERT — Scam call/message`,
    `${seniorName} ko abhi (${formatIST(now)}) ek "${scam.title}" wala call ya message aaya hai.`,
    amount ? `Scammer ${formatINR(amount)} maang raha tha. Kavach ne paise bhejne se roka hai.` : 'Kavach ne unhe koi paisa ya OTP dene se roka hai.',
    `Kripya unhe turant call karke shaant karein aur saath rahein.`,
    `Agar paisa chala gaya ho toh turant 1930 par call karein.`,
  ].join('\n');
  const message = { kind: 'alert', seniorName: profile?.name || null, at: now.toISOString(), scamId: scam.id ?? null, scamTitle: scam.title, amount: amount ?? null };
  return { text, url: buildWhatsAppUrl(familyContact?.phone, text), alerts: contactAlerts(contacts.length ? contacts : familyContact ? [familyContact] : [], text), message };
}
