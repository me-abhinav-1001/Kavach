/**
 * Risk engine tests: hard rules, credential advice vs requests, false-alarm guards,
 * transaction nature for the bank email, and the labelled evaluation sets.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assessRisk, classifyCredentialMentions, HARD_RULES } from '../engine/riskEngine.js';
import { normalizeText } from '../engine/hinglishParser.js';
import { analyzeTranscript, classifyTransactionNature } from '../engine/localAnalyzer.js';
import { buildActionPacket } from '../engine/packetBuilder.js';
import { runDetectionEval } from '../scripts/evalDetection.js';
import { detectRecoveryActions, RECOVERY_IDS, recoveryEntryIds } from '../engine/recovery.js';
import { CATALOG } from '../i18n/catalog.js';

const risk = (text) => assessRisk(normalizeText(text));
const fixture = (name) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')).items;

describe('Hard rules (each backed by an official source)', () => {
  test('every hard rule cites a source URL', () => {
    for (const rule of HARD_RULES) assert.match(rule.source.url, /^https:\/\//, rule.id);
  });

  const cases = [
    ['PIN_TO_RECEIVE', 'buyer bol raha hai UPI PIN daalo toh paise aapke account mein aayenge'],
    ['CREDENTIAL_REQUEST', 'bank wala OTP maang raha hai'],
    ['DIGITAL_ARREST', 'CBI officer video call par hain aur paise transfer karne ko bol rahe hain'],
    ['REMOTE_ACCESS', 'customer care ne AnyDesk download karne ko kaha'],
    ['SAFE_ACCOUNT', 'unhone kaha saare paise RBI safe account mein daal do'],
    ['SECRECY_WITH_DEMAND', 'kisi ko mat batana aur abhi 20,000 paise bhejo'],
    ['PAY_TO_RECEIVE', 'aapne lottery jeeti hai, bas processing fee bharo'],
    ['FAKE_LINK', 'SMS aaya: aapka YONO account band, PAN update karein http://sbi-kyc-update.in/login'],
  ];
  for (const [rule, text] of cases) {
    test(`${rule} → CRITICAL`, () => {
      const r = risk(text);
      assert.equal(r.level, 'CRITICAL');
      assert.ok(r.rulesFired.some((f) => f.id === rule), `${rule} fired: ${r.rulesFired.map((f) => f.id)}`);
      assert.ok(r.reasons.some((x) => x.id === rule && x.source?.url), 'reason carries its source');
    });
  }
});

describe('Credential mentions: request vs question vs advice', () => {
  const kind = (text) => classifyCredentialMentions(normalizeText(text))[0]?.kind;
  test('requests', () => {
    assert.equal(kind('OTP batao jaldi'), 'request');
    assert.equal(kind('they asked for my OTP'), 'request');
    assert.equal(kind('ek aadmi bol raha hai mera ATM PIN bata do'), 'request');
    assert.equal(kind('OTP batao aur kisi ko mat batana'), 'request');
  });
  test('questions from the user', () => {
    assert.equal(kind('OTP aaya hai, daal doon kya?'), 'question');
    assert.equal(kind('should I share my OTP with him?'), 'question');
  });
  test('advice and ordinary mentions are not requests', () => {
    assert.equal(kind('OTP kisi ko mat batana'), 'advice');
    assert.equal(kind('never share your OTP with anyone'), 'advice');
    assert.equal(kind('I need to change my PIN'), 'mention');
    assert.equal(kind('mujhe naya PIN chahiye'), 'mention');
  });
});

describe('Identity documents (PAN, Aadhaar) are not bank cards', () => {
  const level = (t) => analyzeTranscript(t, {}).scam.riskLevel;
  const ruleIds = (t) => analyzeTranscript(t, {}).scam.reasons.map((r) => r.id);

  test('"PAN card details" is not read as bank-card details', () => {
    const t = 'Hello, someone was asking about my PAN card details, what should I do?';
    assert.equal(level(t), 'CAUTION');
    assert.ok(!ruleIds(t).includes('CREDENTIAL_REQUEST'), 'the OTP/PIN/CVV rule must not fire');
    assert.ok(ruleIds(t).includes('EXTRACTION'));
  });

  test('a stranger asking for PAN or Aadhaar is a warning sign', () => {
    assert.equal(level('Someone asked for my PAN number on call'), 'CAUTION');
    assert.equal(level('Someone asked my Aadhaar number'), 'CAUTION');
  });

  test('with a fake bank / police claim or a threat it is critical (fake KYC)', () => {
    assert.equal(level('Bank wale ne PAN card ki photo maangi'), 'CRITICAL');
    assert.equal(level('Bank se call aaya, bol rahe hain PAN card details do warna account block ho jayega'), 'CRITICAL');
  });

  test('bank cards are still critical, and ordinary mentions stay safe', () => {
    assert.equal(level('A caller wants my card details'), 'CRITICAL');
    assert.equal(level('Someone asked for my debit card number and CVV'), 'CRITICAL');
    assert.equal(level('I updated my PAN card at the bank branch today'), 'SAFE');
    assert.equal(level('Mera PAN card kho gaya hai, kya karun?'), 'SAFE');
    assert.equal(level('Never share your Aadhaar number with strangers'), 'SAFE');
    assert.equal(level('What PIN do you use?'), 'SAFE');
  });
});

describe('Newer scam families and phrasings (finale additions)', () => {
  const cases = [
    ['Pote ne naye number se 3,000 maange', 'HIGH', 'RELATIVE_VOICE_CLONE'],
    ['Insurance policy mature ho gayi, pehle GST bharo phir paisa milega', 'CRITICAL', null],
    ['Parcel dobara deliver karne ke liye 25 rupaye ka link bheja hai', 'HIGH', 'COURIER_PARCEL'],
    ['Stock market WhatsApp group mein bol rahe hain 1 lakh lagao to double milega', 'CRITICAL', 'JOB_TASK_SCAM'],
    ['Galti se aapke account mein 5000 aa gaye, wapas bhej do bol raha hai', 'HIGH', null],
    ['Cyber cell inspector bol raha hai phone disconnect mat karna', 'CRITICAL', null],
    ['Bank wale card ke peeche wala number maang rahe hain', 'CRITICAL', null],
    ['The caller says he is from customs and I must not disconnect the call', 'CRITICAL', null],
  ];
  for (const [text, min, playbook] of cases) {
    test(`"${text}" → at least ${min}`, () => {
      const a = analyzeTranscript(text);
      assert.ok(['HIGH', 'CRITICAL'].indexOf(a.scam.riskLevel) >= ['HIGH', 'CRITICAL'].indexOf(min), `${a.scam.riskLevel} (${a.scam.riskBasis})`);
      if (playbook) assert.equal(a.scam.playbookId, playbook);
    });
  }
  test('a caller\'s "jisse fraud hua" story is not the senior\'s money loss', () => {
    const a = analyzeTranscript('Kisi ne bola aapke naam pe ek SIM card nikla hai jisse fraud hua, Mumbai police se baat karo, video on rakho');
    assert.equal(a.intent, 'prevention');
    assert.equal(a.scam.riskLevel, 'CRITICAL');
  });
});

describe('Ordinary life is not flagged', () => {
  const benign = [
    'Dukaan wale ne bola scan karo aur pay karo',
    'Police station gaye the passport verification ke liye',
    'Doctor ne operation ki date di hai agle hafte',
    'Mera OTP nahi aa raha',
    'How do I check my income tax refund status?',
    'Can you tell me if the KBC show is on TV tonight?',
    'My daughter asked me to install WhatsApp so we can video call',
    'Bete ne naya number liya hai, save kar lo',
    'Doodh wale ne 3000 maange mahine ke',
    'Bijli ka bill 1200 aaya, bharna hai',
    'LIC policy mature ho gayi, paisa account mein aa gaya',
    'Rent 15000 dena hai landlord ko',
    'Maine galti se bhai ko 500 bhej diye',
  ];
  for (const text of benign) {
    test(`"${text}" stays at or below CAUTION`, () => {
      const a = analyzeTranscript(text);
      assert.ok(['SAFE', 'CAUTION'].includes(a.scam.riskLevel), `${a.scam.riskLevel} (${a.scam.riskBasis})`);
    });
  }

  test('a payment to family is not treated as money lost to fraud', () => {
    assert.equal(analyzeTranscript('Beta, maine tumhe 5000 bhej diye hain').intent, 'prevention');
    assert.equal(analyzeTranscript('Video call wale police ko 2 lakh transfer kar diya, fraud tha').intent, 'emergency_loss');
  });
});

describe('Bank dispute email follows RBI liability rules', () => {
  test('transaction nature is read from what the victim said', () => {
    assert.equal(classifyTransactionNature(['mere account se 10,000 kat gaye']), 'unclear');
    assert.equal(classifyTransactionNature(['maine OTP bata diya aur paise kat gaye']), 'deceived');
    assert.equal(classifyTransactionNature(['I already sent 5000 to the buyer']), 'deceived');
    assert.equal(classifyTransactionNature(["paise kat gaye, maine koi OTP nahi diya"]), 'unauthorised');
  });

  const packet = (nature) => buildActionPacket({ slots: { amount: 5000, bank: 'HDFC Bank' }, scam: null, transactionNature: nature });
  test('unauthorised → claims zero liability and shadow credit', () => {
    const p = packet('unauthorised');
    assert.match(p.bankDisputeSubject, /apply zero liability/);
    assert.match(p.bankDisputeBody, /did not make or authorise/);
    assert.match(p.bankDisputeBody, /shadow reversal\) within 10 working days/);
  });
  test('deceived → no false zero-liability claim; asks for hold and recovery', () => {
    const p = packet('deceived');
    assert.doesNotMatch(p.bankDisputeSubject, /zero liability/i);
    assert.doesNotMatch(p.bankDisputeBody, /did not make or authorise/);
    assert.match(p.bankDisputeBody, /lien \/ hold on the beneficiary/);
    assert.match(p.ncrpSummary, /Transaction Nature: Authorised under deception/);
  });
  test('unclear → zero liability only "where any part was unauthorised"', () => {
    assert.match(packet('unclear').bankDisputeBody, /Where any part of this transaction was unauthorised/);
  });
});

describe('Labelled evaluation sets', () => {
  test('tuning set: every scam flagged, no false alarms, losses routed', () => {
    const { metrics, rows } = runDetectionEval(fixture('detection-eval'));
    const failures = rows.filter((r) => !r.pass).map((r) => `${r.id}: ${r.problems.join('; ')}`);
    assert.deepEqual(failures, []);
    assert.equal(metrics.scams.missed, 0);
    assert.equal(metrics.benign.falseAlarms, 0);
  });

  test('held-out set: every scam flagged, no false alarms', () => {
    const { metrics } = runDetectionEval(fixture('detection-heldout'));
    assert.equal(metrics.scams.missed, 0);
    assert.equal(metrics.benign.falseAlarms, 0);
  });

  test('genuine-but-scary set: real visits, counters and calls are not called a scam, look-alikes still are', () => {
    const { metrics, rows } = runDetectionEval(fixture('detection-genuine'));
    const failures = rows.filter((r) => !r.pass).map((r) => `${r.id}: ${r.problems.join('; ')}`);
    assert.deepEqual(failures, []);
    assert.equal(metrics.benign.falseAlarms, 0, 'a genuine situation was flagged HIGH or CRITICAL');
    assert.equal(metrics.scams.missed, 0, 'a look-alike scam slipped through the genuine-context logic');
  });

  test('fresh blind benchmark is reported, not tuned on', (t) => {
    const { metrics } = runDetectionEval(fixture('detection-fresh'));
    t.diagnostic(`fresh blind set (rules only): ${metrics.passed}/${metrics.total} pass, scams HIGH+ ${metrics.scams.atLeastHigh}/${metrics.scams.n}`);
    assert.equal(metrics.total, 20);
  });
});

describe('AI second opinion — merge policy (no network)', async () => {
  const { mergeAiAssessment } = await import('../engine/localAnalyzer.js');
  const ai = (over = {}) => ({
    flow: 'prevention',
    riskLevel: 'CRITICAL',
    scamPattern: 'KYC_FRAUD',
    hardRule: 'CREDENTIAL_REQUEST',
    evidence: ['card ke peeche jo chhota code hai woh sunao'],
    reasonEn: 'Banks never ask for the CVV.',
    reasonHi: 'Bank kabhi CVV nahi maangta.',
    entities: { amount: null, bank: null, channel: null, suspectContact: null, minutesAgo: null, utr: null },
    ...over,
  });
  const text = 'Ek aadmi ne bola debit card expire ho gaya hai, card ke peeche jo chhota code hai woh sunao';

  test('raises with verified evidence and a named hard rule', () => {
    const base = analyzeTranscript(text);
    const { analysis, aiEffect } = mergeAiAssessment(base, ai(), { provider: 'claude', model: 'claude-sonnet-5-5' });
    assert.equal(aiEffect, 'raised');
    assert.equal(analysis.scam.riskLevel, 'CRITICAL');
    assert.equal(analysis.scam.playbookId, 'KYC_FRAUD');
    const reason = analysis.scam.reasons.find((r) => r.id === 'AI_REVIEW');
    assert.deepEqual(reason.evidence, ['card ke peeche jo chhota code hai woh sunao']);
    assert.match(reason.source.url, /rbi/);
  });

  test('genuine context (in person): the AI cannot override the OTP exemption by naming that rule', () => {
    const door = 'Amazon delivery wala darwaze pe hai, parcel dene ke liye OTP maang raha hai';
    const base = analyzeTranscript(door);
    assert.equal(base.scam.riskLevel, 'CAUTION');
    assert.equal(base.scam.id, 'GENUINE_CONTEXT');
    const { analysis } = mergeAiAssessment(base, ai({ hardRule: 'CREDENTIAL_REQUEST', scamPattern: 'OTHER', evidence: ['OTP maang raha hai'] }));
    assert.equal(analysis.scam.riskLevel, 'CAUTION', 'capped: the rules exempted this OTP on purpose');
    assert.ok(!analysis.scam.rulesFired.includes('CREDENTIAL_REQUEST'));
    assert.ok(!analysis.scam.reasons.some((r) => r.id === 'AI_REVIEW'), 'no reason that argues "scam" under a double-check verdict');
  });

  test('genuine context: the AI can still raise with a different hard rule it can quote', () => {
    const base = analyzeTranscript('Amazon delivery wala darwaze pe hai, parcel dene ke liye OTP maang raha hai');
    const { analysis } = mergeAiAssessment(base, ai({ hardRule: 'REMOTE_ACCESS', scamPattern: 'OTHER', evidence: ['parcel dene ke liye OTP'] }));
    assert.equal(analysis.scam.riskLevel, 'CRITICAL');
  });

  test('evidence that is not in the transcript is ignored (no hallucinated verdicts)', () => {
    const base = analyzeTranscript('Mera beta Bangalore mein job karta hai');
    const { analysis, aiEffect } = mergeAiAssessment(base, ai({ evidence: ['OTP batao abhi'] }));
    assert.equal(analysis.scam.riskLevel, base.scam.riskLevel);
    assert.equal(aiEffect, 'agreed');
    assert.ok(!analysis.scam.reasons.some((r) => r.id === 'AI_REVIEW'));
  });

  test('CRITICAL without a named hard rule is capped at HIGH', () => {
    const { analysis } = mergeAiAssessment(analyzeTranscript(text), ai({ hardRule: 'NONE' }));
    assert.equal(analysis.scam.riskLevel, 'HIGH');
  });

  test('the AI can never lower a rule-based verdict', () => {
    const critical = 'bank wala OTP maang raha hai';
    const base = analyzeTranscript(critical);
    assert.equal(base.scam.riskLevel, 'CRITICAL');
    const { analysis, aiEffect } = mergeAiAssessment(base, ai({ riskLevel: 'SAFE', hardRule: 'NONE', evidence: [] }));
    assert.equal(analysis.scam.riskLevel, 'CRITICAL');
    assert.equal(aiEffect, 'ignored-lower');
  });

  test('quotes match across scripts and punctuation', () => {
    const dev = 'बैंक से कॉल आया कि कार्ड के पीछे वाला नंबर बताओ';
    const { analysis } = mergeAiAssessment(analyzeTranscript(dev), ai({ evidence: ['कार्ड के पीछे वाला नंबर बताओ!'] }));
    assert.equal(analysis.scam.riskLevel, 'CRITICAL');
  });

  test('may escalate to money-lost with evidence, never de-escalate', () => {
    const lost = analyzeTranscript('My balance became much lower after I clicked a link in an SMS');
    assert.equal(lost.intent, 'prevention');
    const up = mergeAiAssessment(lost, ai({ flow: 'emergency_loss', evidence: ['My balance became much lower'] }));
    assert.equal(up.analysis.intent, 'emergency_loss');
    const already = analyzeTranscript('mere account se 5000 kat gaye');
    assert.equal(mergeAiAssessment(already, ai({ flow: 'prevention' })).analysis.intent, 'emergency_loss');
  });

  test('facts from the AI are validated against the transcript', () => {
    const { analysis } = mergeAiAssessment(
      analyzeTranscript('paise kat gaye, number 9876543210 se call aaya'),
      ai({ entities: { amount: 7000, bank: 'hdfc', channel: null, suspectContact: '9999999999', minutesAgo: 15, utr: '111122223333' } }),
    );
    assert.equal(analysis.entities.amount, 7000);
    assert.equal(analysis.entities.bank, 'HDFC Bank');
    assert.equal(analysis.entities.minutesAgo, 15, 'a specific time is accepted');
    assert.equal(analysis.entities.suspectContact, '9876543210');
    assert.equal(analysis.entities.utr, null);
  });
});

describe('Hard rules without a named scam type get their own warning', () => {
  const cases = [
    ['The bank employee is asking for my OTP', 'CREDENTIAL_REQUEST', /ever asks for your OTP/],
    ['unhone kaha saare paise RBI safe account mein daal do', 'SAFE_ACCOUNT', /no such thing as a "safe account"/],
    ['kisi ko mat batana aur abhi 20,000 paise bhejo', 'SECRECY_WITH_DEMAND', /keep it secret/],
    // (Not the blind-set "policy matured, pay GST" item — that set is never tuned on.)
    ['aapka loan approve ho gaya hai, bas processing fee bharo', 'PAY_TO_RECEIVE', /pay a fee, tax or charge first/],
  ];
  for (const [text, id, english] of cases) {
    test(`${id}: specific warning in Hinglish, English and Devanagari`, async () => {
      const { SessionManager } = await import('../engine/sessionManager.js');
      const { createStore } = await import('../store/db.js');
      const os = await import('node:os');
      const path = await import('node:path');
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kv-rule-'));
      const r = new SessionManager({ store: createStore({ filePath: path.join(dir, 's.json') }) }).processTurn({ transcript: text });
      assert.equal(r.riskLevel, 'CRITICAL');
      assert.equal(r.scamPattern, id);
      assert.match(r.spokenReplyEnglish, english);
      assert.match(r.spokenReplyDevanagari, /^रुकिए!/);
      assert.match(r.spokenReplyHinglish, /^Rukiye!/);
      fs.rmSync(dir, { recursive: true, force: true });
    });
  }
});

test('a model reading a vague "abhi" as 0 minutes is not trusted — Kavach asks instead', async () => {
  const { mergeAiAssessment } = await import('../engine/localAnalyzer.js');
  const base = analyzeTranscript('Abhi mere HDFC account se 18,000 kat gaye');
  const ai = { flow: 'emergency_loss', riskLevel: 'CRITICAL', scamPattern: 'NONE', hardRule: 'NONE', evidence: [], reasonEn: '', reasonHi: '',
    entities: { amount: null, bank: null, channel: null, suspectContact: null, minutesAgo: 0, utr: null } };
  assert.equal(mergeAiAssessment(base, ai).analysis.entities.minutesAgo, null);
});

describe('Recovery steps ("I already did X")', () => {
  const cases = [
    ['Maine OTP bata diya', ['OTP_SHARED']],
    ['I gave them the OTP and entered my UPI PIN', ['PIN_SHARED']],
    ['Unhone AnyDesk install karwaya, maine install kar liya', ['APP_INSTALLED']],
    ['Maine link pe click kar diya aur form bhar diya', ['LINK_CLICKED']],
    ['Card ka number bata diya aur CVV bhi', ['CARD_SHARED']],
    ['Maine Aadhaar number bata diya', ['ID_SHARED']],
    ['मैंने ओटीपी बता दिया', ['OTP_SHARED']],
    ['Bank wala OTP maang raha hai', []],
    ['Maine OTP nahi diya', []],
    ['OTP kisi ko mat batana', []],
  ];
  for (const [text, expected] of cases) {
    test(`"${text}" → ${expected.join(', ') || 'none'}`, () => {
      const got = detectRecoveryActions(text);
      for (const id of expected) assert.ok(got.includes(id), `${got}`);
      if (!expected.length) assert.deepEqual(got, []);
    });
  }
  test('every plan has a title and 3 steps in English, Hinglish and Devanagari, naming no phone number but 1930/1947', () => {
    for (const id of RECOVERY_IDS) {
      const ids = recoveryEntryIds(id);
      for (const key of [ids.title, ...ids.steps]) {
        const e = CATALOG[key];
        assert.ok(e?.en && e['hi-Latn'] && e.hi, key);
        for (const n of `${e.en} ${e['hi-Latn']} ${e.hi}`.match(/\d{4,}/g) ?? []) assert.ok(['1930', '1947'].includes(n), `${key}: ${n}`);
      }
    }
  });
});

describe('Link checker', async () => {
  const { checkLink, checkLinks, extractLinks } = await import('../engine/linkChecker.js');
  const items = fixture('detection-links');
  test(`labelled links: scams flagged, official recognised, ordinary sites never "fake" (${items.length} links)`, () => {
    const fails = [];
    for (const it of items) {
      const v = checkLink(it.url).verdict;
      const ok = it.label === 'scam' ? ['SUSPICIOUS', 'DANGEROUS'].includes(v) : it.label === 'official' ? v === 'OFFICIAL' : v !== 'DANGEROUS';
      if (!ok) fails.push(`${it.label} ${it.url} → ${v}`);
    }
    assert.deepEqual(fails, []);
  });
  test('finds links in messy text and never calls a link "safe"', () => {
    assert.deepEqual(extractLinks('Pay now: bit.ly/abc, or visit https://sbi-kyc.in/x.'), ['bit.ly/abc', 'https://sbi-kyc.in/x']);
    const verdicts = items.map((it) => checkLink(it.url).verdict);
    assert.ok(!verdicts.includes('SAFE'));
    assert.equal(checkLinks('no links here').worst, null);
  });
  test('a fake link in a message is CRITICAL with the FAKE_LINK warning; an official one alone is not', () => {
    const fake = analyzeTranscript('Dear customer, your account is blocked. Update KYC: https://hdfcbank-netbanking-kyc.online');
    assert.equal(fake.scam.riskLevel, 'CRITICAL');
    assert.ok(fake.scam.rulesFired.includes('FAKE_LINK'));
    const real = analyzeTranscript('Bank ka message aaya, statement dekhne ke liye https://www.hdfcbank.com');
    assert.ok(['SAFE', 'CAUTION'].includes(real.scam.riskLevel), real.scam.riskLevel);
  });
});

// Found in the final end-to-end check (WhatsApp forward, typed vague call).
describe('Final check: SMS with a bare callback number, and a caller claiming to be the bank', () => {
  const level = (t) => analyzeTranscript(t, { language: 'en-IN' }).scam.riskLevel;
  test('"call <number>" in a threatening SMS is a warning sign', () => {
    assert.equal(level('Your electricity will be cut tonight at 9.30pm, call 9876543210 immediately to update bill'), 'HIGH');
    assert.equal(level('Please call 9876543210 to book the plumber'), 'SAFE');
    assert.equal(level('My son said call 9876543210 if you need anything'), 'SAFE');
  });
  test('someone else claiming to be the bank is a pause (CAUTION), going to the bank is not', () => {
    for (const t of ['Someone called saying they are from my bank', 'Someone called claiming to be from SBI', 'Bank se call aaya tha', 'Ek aadmi ka call aaya, bola SBI se bol raha hoon']) {
      assert.equal(level(t), 'CAUTION', t);
    }
    for (const t of ['I went to the bank today to update my passbook', 'I called my bank customer care to block my card', 'My son called saying he reached the bank']) {
      assert.equal(level(t), 'SAFE', t);
    }
  });
});

// Plain English phrasings — how speech-to-text and Indian-language → English translation
// actually render these scams (found by the Tamil / Bengali evaluation, see docs/DETECTION.md).
describe('Plain English phrasings (from the regional-language evaluation)', () => {
  const level = (t) => analyzeTranscript(t, { language: 'en-IN' }).scam.riskLevel;
  const intent = (t) => analyzeTranscript(t, { language: 'en-IN' }).intent;
  test('scams reach HIGH or CRITICAL', () => {
    const scams = [
      'The bank manager says the card will be disconnected. Please provide your CVV and card number.',
      'Message from the electricity board: the power will be shut off tonight. Call us back at this number.',
      'The customer care person asked me to approve the request for a refund.',
      'Someone told me that your son is in police custody and will be released as soon as you send some money.',
      'An FIR has been lodged against you. If you want to avoid that please deposit the money.',
      'The loan app says I have been approved for a loan of five lakhs. Just send us the processing charge of 3000.',
      'The SMS says your income tax refund is pending, claim it by clicking on the link.',
      'The caller said my debit card might get blocked. He demanded the 16-digit number and the expiry date.',
      'I saw an ad on Instagram that said I can get 50000 in 30 days for 10000.',
      'An SMS said that my net banking account will be blocked tonight if I do not update my KYC.',
      'The buyer said enter your UPI PIN to send you the money',
      'They told me not to worry, just share the OTP',
    ];
    const missed = scams.filter((t) => !['HIGH', 'CRITICAL'].includes(level(t)));
    assert.deepEqual(missed, []);
  });
  test('money taken by someone else is a loss; the caller\'s story and future debits are not', () => {
    for (const t of ['They have fraudulently withdrawn thirty thousand rupees from my account', 'The link transferred my money from my account', 'Someone withdrew forty thousand from my SBI account.', 'Someone stole 3000 rupees from PhonePe', 'The debit of 15000 has already occurred']) {
      assert.equal(intent(t), 'emergency_loss', t);
    }
    for (const t of ['I have withdrawn 5000 from my account at the ATM', 'I transferred my money to my FD', 'They said someone withdrew money from your account', 'A 5000 security deposit will be deducted and the money doubled']) {
      assert.equal(intent(t), 'prevention', t);
    }
  });
  test('ordinary life stays calm', () => {
    for (const t of [
      'My bank app asked me to change my MPIN after I reinstalled it',
      'The police are coming home for passport verification. They are asking for Aadhaar card and address proof.',
      'My daughter asked me to install WhatsApp so we can video call',
      'Never share your OTP with anyone',
      'The bank has asked not to share the OTP with anyone.',
      "I've changed my UPI PIN, and now I need to remember the new PIN.",
      'When I reinstalled the app, my bank asked me to enter a new MPIN',
      'At the shop, enter the UPI PIN to send the 300',
      'The police are at home for passport verification and asked for Aadhaar card and address proof.',
    ]) {
      assert.ok(['SAFE', 'CAUTION'].includes(level(t)), `${t} → ${level(t)}`);
    }
  });
});

describe('Family member at home asking for a delivery code', () => {
  const verdict = (t) => analyzeTranscript(t).scam;

  test('a brother, son or husband asking for the delivery OTP is ordinary life, not a fraudster', () => {
    for (const t of [
      'my brother is asking for otp for amazon delivery',
      'mera bhai amazon delivery ke liye otp maang raha hai',
      'मेरा भाई अमेज़न डिलीवरी के लिए ओटीपी माँग रहा है',
      'बेटा पार्सल का ओटीपी माँग रहा है',
      'beta keh raha hai flipkart order ka otp batao',
      'my husband wants the otp for the swiggy order',
    ]) {
      const s = verdict(t);
      assert.equal(s.riskLevel, 'CAUTION', `${t} → ${s.riskLevel}`);
      assert.equal(s.id, 'GENUINE_CONTEXT', t);
    }
  });

  test('a call, a message, a new number, a link, money, urgency or secrecy keeps it CRITICAL', () => {
    for (const t of [
      'my son called from a new number and is asking for the otp',
      'my brother called and asked for the otp for amazon delivery',
      'my son messaged on whatsapp asking for otp for a parcel',
      'भाई ने फ़ोन किया और पार्सल का ओटीपी माँगा',
      'beta naye number se parcel ka otp maang raha hai',
      'beta hospital mein hai, jaldi otp bhejo parcel ke liye',
      'my brother is asking for the otp, do not tell anyone, for the delivery',
      'my nephew sent a link for the parcel delivery and wants the otp',
      'my son says pay 500 rupees fee for the parcel delivery and share otp',
      'my brother is asking for otp',
    ]) assert.equal(verdict(t).riskLevel, 'CRITICAL', t);
  });

  test('only a delivery code: a bank, card, payment, refund or wallet OTP is never exempted', () => {
    for (const t of [
      'my son is asking for the bank otp for the order payment refund',
      'my brother wants the otp, the amazon order refund is stuck',
      'beti keh rahi hai order ke liye card ka otp batao',
      'my brother is asking for the paytm otp for the order',
      'my brother is asking for my UPI PIN for the amazon order',
    ]) assert.equal(verdict(t).riskLevel, 'CRITICAL', t);
  });
});

describe('The delivery has arrived and the agent asks for the delivery OTP', () => {
  const verdict = (t) => analyzeTranscript(t).scam;

  test('"delivery aayi hai", "parcel aaya hai", "dilivri vaalaa", "has arrived" read as in person', () => {
    for (const t of [
      'अमेज़न की डिलीवरी आई है और वो ओटीपी मांग रहे हैं, क्या करना चाहिए?',
      'पार्सल आया है, डिलीवरी वाला ओटीपी मांग रहा है',
      'amazon ki delivery aayi hai aur woh otp maang rahe hain',
      'my amazon order has arrived and he wants the otp',
    ]) {
      const s = verdict(t);
      assert.equal(s.riskLevel, 'CAUTION', `${t} → ${s.riskLevel}`);
      assert.equal(s.id, 'GENUINE_CONTEXT', t);
    }
  });

  test('a call, SMS, link, fee, threat, PIN, unordered parcel or bank / refund OTP stays CRITICAL', () => {
    for (const t of [
      'amazon delivery aayi hai, unhone call karke otp maanga',
      'sms aaya hai ki delivery aayi hai, otp batao',
      'your parcel has arrived, click the link and share otp',
      'parcel aaya hai customs mein, 5000 fee bharo aur otp batao',
      'parcel aaya hai usme drugs mile hain, police otp maang rahi hai',
      'delivery aayi hai, woh mera card ka pin maang raha hai',
      'courier aaya hai lekin maine kuch order nahi kiya, otp maang raha hai',
      'delivery wala bank otp maang raha hai refund ke liye',
      'delivery aayi hai, refund ke liye otp batao',
    ]) assert.equal(verdict(t).riskLevel, 'CRITICAL', t);
  });
});
