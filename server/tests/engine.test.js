/**
 * Kavach engine test suite — run with `npm test` (node:test, no extra dependencies).
 */
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { extractEntities, parseIndianNumber, detectLanguage, isUnknownAnswer, normalizeText } from '../engine/hinglishParser.js';
import { analyzeTranscript, classifyIntent, mergeCloudHints } from '../engine/localAnalyzer.js';
import { PLAYBOOKS } from '../engine/scamPlaybooks.js';
import { SessionManager } from '../engine/sessionManager.js';
import { buildActionPacket, toWhatsAppNumber, RBI_CIRCULAR } from '../engine/packetBuilder.js';
import { createStore, validateFamilyContact } from '../store/db.js';

const PRESETS = {
  digitalArrest:
    'Beta, abhi Mumbai Police se WhatsApp video call aaya hai, bol rahe hain mera Aadhaar illegal parcel mein mila hai aur arrest rokne ke liye 50,000 transfer karo, kya karoon?',
  upiQr: 'OLX par purana sofa bech raha tha, buyer ne QR code bheja aur bola UPI PIN dalo toh 8,000 rupaye mere account mein aayenge, daal doon kya?',
  electricityLoss:
    'Abhi bijli bill update karne ke chakkar mein mere HDFC account se 18,500 rupaye kat gaye, nahi nahi 18,000 rupaye the, PhonePe se gaya!',
  followUp: '10 minute pehle kata tha, aur jis number se call aaya woh 9876543210 tha.',
};

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kavach-test-'));
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

let counter = 0;
const FIXED_NOW = new Date('2026-11-27T15:30:00.000Z'); // 9:00 PM IST
function freshManager(now = () => FIXED_NOW) {
  counter += 1;
  const store = createStore({ filePath: path.join(tmpDir, `store-${counter}.json`) });
  store.loadDemoData(); // the demo family (Rohan as primary SOS contact) used by these flow tests
  return { store, manager: new SessionManager({ store, now }) };
}

// ---------------------------------------------------------------------------
describe('Hinglish number parsing', () => {
  const cases = {
    'dedh sau': 150,
    'dhai sau': 250,
    'pachaas hazaar': 50000,
    'atharah hazaar': 18000,
    'paanch hazaar': 5000,
    '18k': 18000,
    '50k': 50000,
    '18,500': 18500,
    '1,50,000': 150000,
    '1.5 lakh': 150000,
    'dedh lakh': 150000,
    '2 lakh 50 hazaar': 250000,
    'do sau': 200,
    'पचास हज़ार': 50000,
  };
  for (const [input, expected] of Object.entries(cases)) {
    test(`"${input}" → ${expected}`, () => assert.equal(parseIndianNumber(input), expected));
  }

  test('time phrases, phone numbers and OTPs are never read as amounts', () => {
    const { entities } = extractEntities('10 minute pehle 9876543210 se call aaya, OTP 482913 bataya');
    assert.equal(entities.amount, null);
    assert.equal(entities.suspectContact, '9876543210');
  });

  test('a spaced phone number is a contact, not ₹98,765', () => {
    const { entities } = extractEntities('98765 43210 se call aaya tha');
    assert.equal(entities.suspectContact, '9876543210');
    assert.equal(entities.amount, null);
  });

  test('idioms like "hazaar baar" are not money', () => {
    assert.equal(extractEntities('maine hazaar baar mana kiya').entities.amount, null);
  });
});

// ---------------------------------------------------------------------------
describe('Self-correction resolver', () => {
  test('amount: "18,500 kat gaye, nahi nahi 18,000 the" → ₹18,000 with a correction badge', () => {
    const { entities, correctionsApplied } = extractEntities(PRESETS.electricityLoss);
    assert.equal(entities.amount, 18000);
    assert.deepEqual(correctionsApplied, ['Amount corrected: ₹18,500 → ₹18,000']);
  });

  test('bank: "SBI nahi HDFC se" → HDFC Bank', () => {
    const { entities, correctionsApplied } = extractEntities('SBI nahi HDFC se paisa gaya');
    assert.equal(entities.bank, 'HDFC Bank');
    assert.match(correctionsApplied[0], /Bank corrected: State Bank of India \(SBI\) → HDFC Bank/);
  });

  test('trailing negation: "HDFC se gaya, SBI nahi" → HDFC Bank', () => {
    assert.equal(extractEntities('HDFC se gaya, SBI nahi').entities.bank, 'HDFC Bank');
  });

  test('English correction markers work too ("actually", "I mean")', () => {
    assert.equal(extractEntities('they took 20,000, actually 25,000 rupees').entities.amount, 25000);
    assert.equal(extractEntities('it went through Google Pay, I mean PhonePe').entities.channel, 'PhonePe / UPI');
  });

  test('no correction is reported when the same value is repeated', () => {
    assert.deepEqual(extractEntities('18,000 kat gaye, haan 18,000 hi').correctionsApplied, []);
  });
});

// ---------------------------------------------------------------------------
describe('Entity extraction', () => {
  test('banks, channels, UPI IDs spoken as "at the rate", UTR and time', () => {
    const { entities } = extractEntities(
      'ICICI se Google Pay ke through dhai hazaar gaye, UPI ID refund.help at the rate ybl hai, UTR 4123 4567 8901, aadha ghanta pehle',
    );
    assert.equal(entities.bank, 'ICICI Bank');
    assert.equal(entities.channel, 'Google Pay / UPI');
    assert.equal(entities.amount, 2500);
    assert.equal(entities.suspectContact, 'refund.help@ybl');
    assert.equal(entities.utr, '412345678901');
    assert.equal(entities.minutesAgo, 30);
  });

  test('"phone pe call aaya" means "on the phone", not the PhonePe app', () => {
    assert.equal(extractEntities('mere phone pe call aaya').entities.channel, null);
    assert.equal(extractEntities('phone pe se 5000 gaye').entities.channel, 'PhonePe / UPI');
  });

  test('"Paytm Payments Bank" is a bank, not the Paytm app', () => {
    const { entities } = extractEntities('paytm payments bank se net banking ke through gaya');
    assert.equal(entities.bank, 'Paytm Payments Bank');
    assert.equal(entities.channel, 'Net Banking');
  });

  test('relative time phrases normalise to minutesAgo', () => {
    assert.equal(extractEntities('2 ghante pehle').entities.minutesAgo, 120);
    assert.equal(extractEntities('half an hour ago').entities.minutesAgo, 30);
    assert.equal(extractEntities('kal raat ko').entities.timeElapsed, 'last night');
    assert.equal(extractEntities('das minute pehle').entities.minutesAgo, 10);
    assert.equal(extractEntities('abhi abhi kata').entities.timeElapsed, 'just now');
  });

  test('Devanagari digits and Hindi script are understood', () => {
    const { entities } = extractEntities('मेरे एसबीआई खाते से १५००० रुपये कट गए');
    assert.equal(entities.amount, 15000);
    assert.equal(entities.bank, 'State Bank of India (SBI)');
    assert.equal(detectLanguage('मेरे खाते से पैसे कट गए'), 'hi-IN');
  });

  test('language detection and "don\'t know" answers', () => {
    assert.equal(detectLanguage('Someone called me from the bank and asked for my OTP'), 'en-IN');
    assert.equal(detectLanguage(PRESETS.followUp), 'hi-IN');
    assert.ok(isUnknownAnswer('number toh yaad nahi hai'));
    assert.ok(isUnknownAnswer("I don't know"));
    assert.ok(isUnknownAnswer('मुझे नहीं पता'), 'Devanagari (romanised to "nahi pataa")');
    assert.ok(!isUnknownAnswer('9876543210 tha'));
    assert.equal(normalizeText('Rs. 500'), '₹500');
  });
});

// ---------------------------------------------------------------------------
describe('Scam playbooks & intent classification', () => {
  test('library has 10 complete bilingual playbooks with 3 Do-NOT rules each', () => {
    assert.equal(PLAYBOOKS.length, 10);
    for (const pb of PLAYBOOKS) {
      assert.ok(pb.warning.hi && pb.warning.en, `${pb.id} warning`);
      assert.equal(pb.doNotRules.hi.length, 3, `${pb.id} hi rules`);
      assert.equal(pb.doNotRules.en.length, 3, `${pb.id} en rules`);
    }
  });

  const playbookCases = [
    ['DIGITAL_ARREST', PRESETS.digitalArrest],
    ['UPI_COLLECT_QR', PRESETS.upiQr],
    ['ELECTRICITY_SCAM', PRESETS.electricityLoss],
    ['KYC_FRAUD', 'SBI se message aaya hai ki KYC expire ho gaya, aaj raat account block ho jayega, link par click karke PAN update karo'],
    ['APK_SCREEN_SHARE', 'Bank wale bol rahe hain AnyDesk app install karo, wo screen share karke help karenge'],
    ['COURIER_PARCEL', 'FedEx se call aaya, mere naam ke parcel mein drugs mile hain, customs clearance fee bharni padegi'],
    ['RELATIVE_VOICE_CLONE', 'Anjaan number se call aaya, bilkul bete ki awaaz thi, bola accident ho gaya hai turant paise dost ke UPI par bhejo, kisi ko mat batana'],
    ['JOB_TASK_SCAM', 'Telegram par part time job mila hai, YouTube like karo aur prepaid task ke liye 5000 deposit karo, paisa double hoga'],
    ['LOTTERY_CASHBACK', 'Mujhe message aaya ki maine KBC lottery jeeti hai, 25 lakh ka inaam milega, bas processing fee bharni hai'],
    ['TAX_REFUND_FRAUD', 'SMS aaya hai income tax refund pending hai, link par click karke claim karo'],
  ];
  for (const [expected, transcript] of playbookCases) {
    test(`detects ${expected}`, () => {
      const result = analyzeTranscript(transcript);
      assert.equal(result.scam.playbookId, expected, 'scam type is named');
      if (result.intent === 'prevention') {
        assert.equal(result.scam.id, expected);
        assert.ok(['HIGH', 'CRITICAL'].includes(result.scam.riskLevel), `${expected} → ${result.scam.riskLevel}`);
      }
    });
  }

  test('someone asking for your OTP is CRITICAL even without a known scam type (RBI rule)', () => {
    const result = analyzeTranscript('They are asking me to share the OTP urgently, what should I do?', { language: 'en-IN' });
    assert.equal(result.scam.riskLevel, 'CRITICAL');
    assert.ok(result.scam.rulesFired.includes('CREDENTIAL_REQUEST'));
    assert.equal(result.intent, 'prevention');
  });

  test('a harmless message stays SAFE', () => {
    assert.equal(analyzeTranscript('Mera beta ne kal 500 rupaye bheje the, sab theek hai').scam.riskLevel, 'SAFE');
  });

  test('past-tense loss → emergency_loss, active call → prevention, explicit "nahi bheja" → prevention', () => {
    assert.equal(classifyIntent(normalizeText(PRESETS.electricityLoss)).intent, 'emergency_loss');
    assert.equal(classifyIntent(normalizeText(PRESETS.digitalArrest)).intent, 'prevention');
    assert.equal(classifyIntent(normalizeText('maine 5000 debited dekha, mera paisa chala gaya')).intent, 'emergency_loss');
    assert.equal(classifyIntent(normalizeText('abhi tak nahi bheja, call chal raha hai')).intent, 'prevention');
  });
});

// ---------------------------------------------------------------------------
describe('Flow A — Prevention verdicts', () => {
  test('Digital Arrest call → CRITICAL verdict, Hinglish warning, 3 Do-NOT rules, family alert', () => {
    const { manager, store } = freshManager();
    const r = manager.processTurn({ transcript: PRESETS.digitalArrest, language: 'hi-IN' });
    assert.equal(r.flow, 'prevention');
    assert.equal(r.riskLevel, 'CRITICAL');
    assert.equal(r.scamPattern, 'DIGITAL_ARREST');
    assert.equal(r.needsFollowUp, false);
    assert.match(r.spokenReply, /^Rukiye! Yeh 100% nakli call hai/);
    assert.match(r.spokenReply, /₹50,000 bilkul mat bhejiye/);
    assert.match(r.spokenReplyEnglish, /^Stop! This is a 100% fake call/);
    assert.equal(r.doNotRules.length, 3);
    assert.equal(r.doNotRulesEnglish[1], "Do NOT transfer money for 'police verification'");
    assert.ok(r.familyAlert.url.startsWith('https://wa.me/919812345678?text='));
    assert.equal(r.actionPacket, null);
    assert.equal(store.listIncidents()[0].scamPattern, 'DIGITAL_ARREST');
    assert.equal(store.listIncidents()[0].status, 'blocked');
  });

  test('UPI collect / QR "receive money" trap → CRITICAL UPI_COLLECT_QR', () => {
    const { manager } = freshManager();
    const r = manager.processTurn({ transcript: PRESETS.upiQr });
    assert.equal(r.flow, 'prevention');
    assert.equal(r.riskLevel, 'CRITICAL');
    assert.equal(r.scamPattern, 'UPI_COLLECT_QR');
    assert.match(r.spokenReply, /UPI PIN nahi daalna padta/);
    assert.equal(r.extractedSlots.amount, 8000);
  });

  test('English speakers get English replies', () => {
    const { manager } = freshManager();
    const r = manager.processTurn({
      transcript: 'A man on WhatsApp video call says he is from CBI and I am under digital arrest, he wants money for verification',
      language: 'en-IN',
    });
    assert.equal(r.detectedLanguage, 'en-IN');
    assert.equal(r.scamPattern, 'DIGITAL_ARREST');
    assert.match(r.spokenReply, /^Stop!/);
    assert.match(r.doNotRules[0], /^Do NOT/);
  });
});

// ---------------------------------------------------------------------------
describe('Flow B — Golden-Hour multi-turn intake', () => {
  test('Turn 1: electricity scam with self-correction asks ONE calm question for the 2 missing facts', () => {
    const { manager } = freshManager();
    const r = manager.processTurn({ transcript: PRESETS.electricityLoss, language: 'hi-IN' });
    assert.equal(r.flow, 'emergency_loss');
    assert.equal(r.riskLevel, 'CRITICAL');
    assert.equal(r.scamPattern, 'ELECTRICITY_SCAM');
    assert.deepEqual(r.correctionsApplied, ['Amount corrected: ₹18,500 → ₹18,000']);
    assert.equal(r.extractedSlots.amount, 18000);
    assert.equal(r.extractedSlots.bank, 'HDFC Bank');
    assert.equal(r.extractedSlots.channel, 'PhonePe / UPI');
    assert.deepEqual(r.missingSlots, ['timeElapsed', 'suspectContact']);
    assert.deepEqual(r.askedSlots, ['timeElapsed', 'suspectContact']);
    assert.equal(r.needsFollowUp, true);
    assert.match(r.spokenReply, /^Ghabraiye mat, hum abhi freeze request banayenge\./);
    assert.match(r.spokenReply, /Paisa kitni der pehle kata, aur scammer ka phone number ya UPI ID kya tha\?$/);
    assert.equal(r.actionPacket, null);
  });

  test('Turn 2: time + suspect number completes the 1930 Freeze Packet and wa.me SOS', () => {
    const { manager, store } = freshManager();
    const t1 = manager.processTurn({ transcript: PRESETS.electricityLoss });
    const r = manager.processTurn({ sessionId: t1.sessionId, transcript: PRESETS.followUp });

    assert.equal(r.sessionId, t1.sessionId);
    assert.equal(r.needsFollowUp, false);
    assert.deepEqual(r.missingSlots, []);
    assert.deepEqual(r.extractedSlots, {
      amount: 18000,
      bank: 'HDFC Bank',
      channel: 'PhonePe / UPI',
      timeElapsed: '10 minutes ago',
      minutesAgo: 10,
      suspectContact: '9876543210',
      utr: null,
    });
    assert.equal(r.scamPattern, 'ELECTRICITY_SCAM', 'scam type survives a follow-up with no scam keywords');
    assert.deepEqual(r.correctionsApplied, ['Amount corrected: ₹18,500 → ₹18,000'], 'correction badge persists');

    const p = r.actionPacket;
    assert.equal(p.goldenHourRemainingMinutes, 50);
    assert.equal(p.call1930Lines.length, 3);
    for (const fact of ['₹18,000', 'HDFC Bank', 'PhonePe / UPI', '10 minutes ago']) assert.ok(p.call1930Lines[0].includes(fact), fact);
    assert.ok(p.call1930Lines[1].includes('9876543210'));
    assert.ok(p.call1930ScriptHindi.includes('₹18,000'));
    assert.match(p.ncrpSummary, /Financial Loss \(INR\): ₹18,000/);
    assert.match(p.ncrpSummary, /Sub-Category: UPI Related Frauds/);
    assert.match(p.ncrpSummary, /Suspect Contact \/ UPI ID: 9876543210/);
    assert.match(p.ncrpSummary, /Action Requested: Immediate CFCFRMS lien \/ freeze/);
    assert.ok(p.bankDisputeSubject.includes(RBI_CIRCULAR));
    assert.ok(p.bankDisputeBody.includes('HDFC Bank'));
    assert.ok(p.bankDisputeMailto.startsWith('mailto:?subject='));
    assert.ok(p.familyWhatsAppUrl.startsWith('https://wa.me/919812345678?text='));
    const decoded = decodeURIComponent(p.familyWhatsAppUrl.split('?text=')[1]);
    assert.equal(decoded, p.familyWhatsAppText);
    for (const fact of ['₹18,000', 'HDFC Bank', '9876543210', '1930']) assert.ok(decoded.includes(fact), fact);
    assert.match(r.spokenReply, /1930 Freeze Packet taiyaar hai/);

    const incident = store.listIncidents()[0];
    assert.equal(incident.status, 'packet_generated');
    assert.equal(incident.amount, 18000);
  });

  test('session state survives a server restart (persisted in the JSON store)', () => {
    const { manager, store } = freshManager();
    const t1 = manager.processTurn({ transcript: PRESETS.electricityLoss });
    const revived = new SessionManager({ store: createStore({ filePath: store.filePath }), now: () => FIXED_NOW });
    const r = revived.processTurn({ sessionId: t1.sessionId, transcript: PRESETS.followUp });
    assert.equal(r.needsFollowUp, false);
    assert.equal(r.extractedSlots.amount, 18000);
  });

  test('Golden-Hour countdown keeps ticking between turns', () => {
    let now = FIXED_NOW;
    const { manager } = freshManager(() => now);
    const t1 = manager.processTurn({ transcript: '20 minute pehle SBI se 5000 kat gaye' });
    now = new Date(FIXED_NOW.getTime() + 5 * 60000);
    const r = manager.processTurn({ sessionId: t1.sessionId, transcript: '', skipFollowUp: true });
    assert.equal(r.extractedSlots.minutesAgo, 25);
    assert.equal(r.actionPacket.goldenHourRemainingMinutes, 35);
  });

  test('confirmed slots are not overwritten without an explicit correction', () => {
    const { manager } = freshManager();
    const t1 = manager.processTurn({ transcript: PRESETS.electricityLoss });
    const r = manager.processTurn({ sessionId: t1.sessionId, transcript: 'SBI wale ne 10 minute pehle call kiya tha, 9876543210 se' });
    assert.equal(r.extractedSlots.bank, 'HDFC Bank');
  });

  test('cross-turn correction updates the slot and adds a badge', () => {
    const { manager } = freshManager();
    const t1 = manager.processTurn({ transcript: PRESETS.electricityLoss });
    const r = manager.processTurn({ sessionId: t1.sessionId, transcript: 'sorry, HDFC nahi, ICICI se gaya tha. 10 minute pehle, 9876543210' });
    assert.equal(r.extractedSlots.bank, 'ICICI Bank');
    assert.ok(r.correctionsApplied.some((c) => c.startsWith('Bank corrected')));
  });

  test('asks at most 2 follow-up turns, then builds the packet with what is known', () => {
    const { manager } = freshManager();
    const t1 = manager.processTurn({ transcript: 'mere paise kat gaye' });
    assert.equal(t1.needsFollowUp, true);
    assert.deepEqual(t1.askedSlots, ['amount', 'bank']);
    const t2 = manager.processTurn({ sessionId: t1.sessionId, transcript: 'pata nahi' });
    assert.equal(t2.needsFollowUp, true);
    assert.equal(t2.followUpTurn, 2);
    const t3 = manager.processTurn({ sessionId: t1.sessionId, transcript: 'yaad nahi' });
    assert.equal(t3.needsFollowUp, false);
    assert.ok(t3.actionPacket.call1930Script.length > 0);
    assert.equal(t3.scamPattern, 'UNAUTHORIZED_DEBIT');
  });

  test('"Generate Packet Now" (skipFollowUp) builds the packet immediately', () => {
    const { manager } = freshManager();
    const t1 = manager.processTurn({ transcript: PRESETS.electricityLoss });
    const r = manager.processTurn({ sessionId: t1.sessionId, transcript: '', skipFollowUp: true });
    assert.equal(r.needsFollowUp, false);
    assert.equal(r.actionPacket.goldenHourBasis, 'assumed_now');
    assert.match(r.actionPacket.ncrpSummary, /Suspect Contact \/ UPI ID: Not known/);
  });
});

// ---------------------------------------------------------------------------
describe('Escalation Flow A → Flow B', () => {
  test('"I Already Sent Money" keeps the scam type and amount, then asks for the rest', () => {
    const { manager } = freshManager();
    const a = manager.processTurn({ transcript: PRESETS.digitalArrest });
    assert.equal(a.flow, 'prevention');

    const b = manager.processTurn({ sessionId: a.sessionId, transcript: 'Paise pehle hi kat gaye', forceFlow: 'emergency_loss' });
    assert.equal(b.sessionId, a.sessionId);
    assert.equal(b.flow, 'emergency_loss');
    assert.equal(b.riskLevel, 'CRITICAL');
    assert.equal(b.scamPattern, 'DIGITAL_ARREST');
    assert.equal(b.extractedSlots.amount, 50000);
    assert.equal(b.needsFollowUp, true);
    assert.deepEqual(b.askedSlots, ['bank', 'channel']);

    const c = manager.processTurn({ sessionId: a.sessionId, transcript: 'SBI se Google Pay par gaye' });
    assert.deepEqual(c.askedSlots, ['timeElapsed', 'suspectContact']);
    const d = manager.processTurn({ sessionId: a.sessionId, transcript: 'aadha ghanta pehle, number 9123456780' });
    assert.equal(d.needsFollowUp, false);
    assert.equal(d.actionPacket.goldenHourRemainingMinutes, 30);
    assert.ok(d.actionPacket.call1930Lines[0].includes('₹50,000'));
    assert.ok(d.actionPacket.call1930Lines[1].includes('Digital Arrest Fraud'));
  });

  test('the scammer\'s demand amount is replaced by the real loss when it differs', () => {
    const { manager } = freshManager();
    const a = manager.processTurn({ transcript: PRESETS.digitalArrest });
    const b = manager.processTurn({ sessionId: a.sessionId, transcript: '30,000 kat gaye SBI se', forceFlow: 'emergency_loss' });
    assert.equal(b.extractedSlots.amount, 30000);
  });
});

// ---------------------------------------------------------------------------
describe('Packet builder, store & cloud-hint safety', () => {
  test('WhatsApp numbers are normalised to wa.me format', () => {
    assert.equal(toWhatsAppNumber('98123 45678'), '919812345678');
    assert.equal(toWhatsAppNumber('+91-98123-45678'), '919812345678');
    assert.equal(toWhatsAppNumber('09812345678'), '919812345678');
    assert.equal(toWhatsAppNumber(''), '');
  });

  test('packet degrades gracefully when facts are missing', () => {
    const p = buildActionPacket({ slots: {}, scam: null, now: FIXED_NOW });
    assert.equal(p.goldenHourRemainingMinutes, 60);
    assert.ok(p.familyWhatsAppUrl.startsWith('https://wa.me/?text='));
    assert.match(p.ncrpSummary, /Financial Loss \(INR\): To be confirmed/);
  });

  test('a fresh install starts empty; demo data is opt-in and clearable', () => {
    const store = createStore({ filePath: path.join(tmpDir, `fresh-${Date.now()}.json`) });
    assert.deepEqual(store.getState().contacts, []);
    assert.equal(store.getState().setupComplete, false);
    assert.equal(store.getState().incidents.length, 0);
    const demo = store.loadDemoData();
    assert.equal(demo.familyContact.name, 'Rohan');
    assert.equal(demo.contacts.length, 2);
    assert.equal(demo.incidents.length, 2);
    assert.equal(store.reset().contacts.length, 0);
  });

  test('SOS contacts: up to 3, exactly one primary, primary hand-over on delete', () => {
    const store = createStore({ filePath: path.join(tmpDir, `contacts-${Date.now()}.json`) });
    const a = store.addContact({ name: 'A', relation: 'Son', phone: '919800000001' });
    const b = store.addContact({ name: 'B', relation: 'Daughter', phone: '919800000002', primary: true });
    store.addContact({ name: 'C', relation: 'Neighbour', phone: '919800000003' });
    assert.throws(() => store.addContact({ name: 'D', relation: 'x', phone: '919800000004' }), /up to 3/);
    assert.equal(store.getFamilyContact().id, b.id, 'new primary replaces the old one');
    assert.equal(store.getContacts().filter((c) => c.primary).length, 1);
    store.removeContact(b.id);
    assert.equal(store.getFamilyContact().id, a.id, 'primary moves to the first remaining contact');
  });

  test('old single-contact stores migrate to the contacts list', () => {
    const file = path.join(tmpDir, `old-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify({ version: 1, profile: { name: 'X' }, familyContact: { name: 'Rohan', relation: 'Son', phone: '919812345678' }, incidents: [], sessions: {} }));
    const store = createStore({ filePath: file });
    assert.equal(store.getContacts().length, 1);
    assert.equal(store.getFamilyContact().primary, true);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).familyContact, undefined);
  });

  test('every SOS contact gets its own WhatsApp link; none saved → WhatsApp contact picker', async () => {
    const { contactAlerts } = await import('../engine/packetBuilder.js');
    const alerts = contactAlerts([{ name: 'B', phone: '919800000002' }, { name: 'A', phone: '919800000001', primary: true }], 'help');
    assert.deepEqual(alerts.map((x) => x.name), ['A', 'B'], 'primary first');
    assert.ok(alerts[0].url.startsWith('https://wa.me/919800000001?text=help'));
    assert.equal(contactAlerts([], 'help')[0].url, 'https://wa.me/?text=help');
  });

  test('family contact validation', () => {
    assert.deepEqual(validateFamilyContact({ name: 'Priya', relation: 'Daughter', phone: '98765 00000' }).value, {
      name: 'Priya',
      relation: 'Daughter',
      phone: '919876500000',
      primary: false,
    });
    assert.ok(validateFamilyContact({ name: '', phone: '9876500000' }).error);
    assert.ok(validateFamilyContact({ name: 'X', phone: '123' }).error);
  });

  test('cloud hints may fill verified gaps but can never invent facts or verdicts', () => {
    const base = analyzeTranscript('mere paise kat gaye, number 9876543210 se call aaya');
    const { analysis } = mergeCloudHints(base, {
      flow: 'emergency_loss',
      scamPattern: 'LOTTERY_CASHBACK', // no local evidence → rejected
      entities: { amount: 7000, bank: 'hdfc', suspectContact: '9999999999', utr: '111122223333', minutesAgo: 15 },
    });
    assert.equal(analysis.entities.amount, 7000);
    assert.equal(analysis.entities.bank, 'HDFC Bank');
    assert.equal(analysis.entities.suspectContact, '9876543210', 'local value wins; unseen number ignored');
    assert.equal(analysis.entities.utr, null, 'UTR not present in transcript → rejected');
    assert.equal(analysis.entities.minutesAgo, 15);
    assert.notEqual(analysis.scam.id, 'LOTTERY_CASHBACK');
  });
});

// ---------------------------------------------------------------------------
// Chrome's hi-IN recognizer returns Devanagari, not Hinglish. These are the 4 demo
// sentences exactly as Chrome writes them when spoken aloud.
const DEVANAGARI = {
  digitalArrest:
    'बेटा अभी मुंबई पुलिस से व्हाट्सएप वीडियो कॉल आया है बोल रहे हैं मेरा आधार इल्लीगल पार्सल में मिला है और अरेस्ट रोकने के लिए 50000 ट्रांसफर करो क्या करूं',
  upiQr: 'ओएलएक्स पर पुराना सोफा बेच रहा था बायर ने क्यूआर कोड भेजा और बोला यूपीआई पिन डालो तो 8000 रुपए मेरे अकाउंट में आएंगे डाल दूं क्या',
  electricityLoss: 'अभी बिजली बिल अपडेट करने के चक्कर में मेरे एचडीएफसी अकाउंट से 18500 रुपए कट गए नहीं नहीं 18000 रुपए थे फोनपे से गया',
  followUp: '10 मिनट पहले कटा था और जिस नंबर से कॉल आया वो 9876543210 था',
};

describe('Hindi in Devanagari script (spoken input via Chrome hi-IN)', async () => {
  const { transliterateWord, romanizeDevanagari } = await import('../engine/devanagari.js');

  test('rule-based transliteration applies Hindi schwa deletion', () => {
    const cases = { 'रोकने': 'rokne', 'मिनट': 'minat', 'बिजली': 'bijli', 'चक्कर': 'chakkar', 'कटा': 'kataa', 'समझ': 'samajh', 'पचास': 'pachaas', 'मुंबई': 'mumbai' };
    for (const [dev, latin] of Object.entries(cases)) assert.equal(transliterateWord(dev), latin, dev);
  });

  test('loanwords and acronyms use their English spelling; Latin and digits pass through', () => {
    assert.equal(romanizeDevanagari('मेरे एचडीएफसी अकाउंट से 18500 ट्रांसफर'), 'mere hdfc account se 18500 transfer');
    assert.equal(romanizeDevanagari('already English 123'), 'already English 123');
  });

  test('Digital Arrest spoken in Hindi → CRITICAL (was SAFE before Devanagari support)', () => {
    const r = analyzeTranscript(DEVANAGARI.digitalArrest);
    assert.equal(r.scam.id, 'DIGITAL_ARREST');
    assert.equal(r.scam.riskLevel, 'CRITICAL');
    assert.equal(r.intent, 'prevention');
    assert.equal(r.entities.amount, 50000);
    assert.equal(r.detectedLanguage, 'hi-IN');
  });

  test('UPI QR trap spoken in Hindi → CRITICAL', () => {
    const r = analyzeTranscript(DEVANAGARI.upiQr);
    assert.equal(r.scam.id, 'UPI_COLLECT_QR');
    assert.equal(r.scam.riskLevel, 'CRITICAL');
  });

  test('number words in Devanagari: "पचास हज़ार", "डेढ़ लाख", "आधा घंटा"', () => {
    const { entities } = extractEntities('मेरे खाते से पचास हज़ार रुपये चले गए, आधा घंटा पहले');
    assert.equal(entities.amount, 50000);
    assert.equal(entities.minutesAgo, 30);
    assert.equal(extractEntities('डेढ़ लाख कट गए').entities.amount, 150000);
  });

  test('full Flow B spoken in Hindi: self-correction, follow-up, packet', () => {
    const { manager } = freshManager();
    const t1 = manager.processTurn({ transcript: DEVANAGARI.electricityLoss, language: 'hi-IN' });
    assert.equal(t1.flow, 'emergency_loss');
    assert.equal(t1.scamPattern, 'ELECTRICITY_SCAM');
    assert.deepEqual(t1.correctionsApplied, ['Amount corrected: ₹18,500 → ₹18,000']);
    assert.deepEqual(
      [t1.extractedSlots.amount, t1.extractedSlots.bank, t1.extractedSlots.channel],
      [18000, 'HDFC Bank', 'PhonePe / UPI'],
    );
    assert.deepEqual(t1.askedSlots, ['timeElapsed', 'suspectContact']);
    const t2 = manager.processTurn({ sessionId: t1.sessionId, transcript: DEVANAGARI.followUp });
    assert.equal(t2.needsFollowUp, false);
    assert.equal(t2.extractedSlots.minutesAgo, 10);
    assert.equal(t2.extractedSlots.suspectContact, '9876543210');
    assert.equal(t2.actionPacket.goldenHourRemainingMinutes, 50);
  });

  test('Hinglish spelling variants are tolerated (gae/gaye, naheen/nahi, phonpe/phonepe)', () => {
    const { entities, correctionsApplied } = extractEntities('5000 kaat gae, naheen naheen 4000 the, fonepe se');
    assert.equal(entities.amount, 4000);
    assert.equal(correctionsApplied.length, 1);
    assert.equal(entities.channel, 'PhonePe / UPI');
    assert.equal(classifyIntent(normalizeText('paisa kaat gae')).intent, 'emergency_loss');
  });
});

describe('Hindi voice output is Devanagari', () => {
  const DEV = /[ऀ-ॿ]/;

  test('Flow A, follow-up and packet replies carry Devanagari speech for Hindi', () => {
    const { manager } = freshManager();
    const a = manager.processTurn({ transcript: PRESETS.digitalArrest });
    assert.match(a.spokenReplyDevanagari, /^रुकिए! यह सौ प्रतिशत नकली कॉल है।/);
    assert.match(a.spokenReplyDevanagari, /₹50,000 बिल्कुल मत भेजिए।$/);
    assert.match(a.spokenReply, /^Rukiye!/, 'caption stays Hinglish');

    const b = manager.processTurn({ transcript: PRESETS.electricityLoss });
    assert.ok(DEV.test(b.spokenReplyDevanagari));
    assert.match(b.spokenReplyDevanagari, /पैसा कितनी देर पहले कटा, और स्कैमर का फ़ोन नंबर या यूपीआई आईडी क्या था\?$/);

    const c = manager.processTurn({ sessionId: b.sessionId, transcript: PRESETS.followUp });
    assert.match(c.spokenReplyDevanagari, /^आपका 1930 फ़्रीज़ पैकेट तैयार है।/);
    assert.equal(c.actionPacket.call1930LinesDevanagari.length, 3);
    assert.ok(c.actionPacket.call1930LinesDevanagari[0].includes('₹18,000'));
    assert.ok(c.actionPacket.call1930LinesDevanagari[1].includes('बिजली बिल धोखा'));
  });

  test('every reply carries English, Hinglish and Devanagari versions plus catalog parts', () => {
    const { manager } = freshManager();
    const r = manager.processTurn({ transcript: 'Someone from CBI on a video call says I am under digital arrest and must transfer money', language: 'en-IN' });
    assert.match(r.spokenReply, /^Stop!/, 'reply follows the spoken language');
    assert.match(r.spokenReplyHinglish, /^Rukiye!/);
    assert.match(r.spokenReplyDevanagari, /^रुकिए!/);
    assert.deepEqual(r.replyParts[0], { id: 'warning.DIGITAL_ARREST' });
    assert.equal(r.doNotIds.length, 3);
  });
});

describe('Spelling-tolerant phrase matching', async () => {
  const { phraseRegex } = await import('../engine/hinglishParser.js');
  test('double letters, ph/f and w/v variants all match', () => {
    const cases = [['army officer', 'army officer'], ['army officer', 'army oficer'], ['bijli office', 'bijli offfice'.replace('fff', 'ff')], ['bijli office', 'bijli ofice'], ['phonepe', 'fonepe'], ['awaaz', 'avaz'], ['kat gaye', 'kaat gae'], ['nahi', 'nahee']];
    for (const [phrase, input] of cases) assert.ok(phraseRegex(phrase, '').test(input), `${phrase} ⇢ ${input}`);
  });
});
