/**
 * Multi-turn slot-filling state machine.
 *
 * Prevention (Flow A): one turn → verdict card.
 * Emergency (Flow B): gather the five facts the 1930 operator needs, asking at most
 * one calm question (covering ≤ 2 related facts) per turn, then build the
 * Golden-Hour Freeze Packet. Already-confirmed facts are never overwritten unless
 * the user explicitly corrects them.
 */
import { randomUUID } from 'node:crypto';
import { analyzeTranscript, classifyTransactionNature, mergeAiAssessment, mergeCloudHints } from './localAnalyzer.js';
import { describeCorrection, formatINR, isUnknownAnswer, parseCorrection } from './hinglishParser.js';
import { GENERIC_LOSS_PATTERN, SAFE_PATTERN, SUSPICIOUS_PATTERN, getPlaybook } from './scamPlaybooks.js';
import { levelRank } from './riskEngine.js';
import { EMERGENCY_DO_NOT as EMERGENCY_DO_NOT_CATALOG, QUESTION_FRAGMENTS as QF, RELATED_SLOTS } from '../i18n/catalog.js';
import { timeAgoDev } from './hindiSpeech.js';

// Local shapes used by the original string builders (catalog is the single source of the text).
const QUESTION_FRAGMENTS = Object.fromEntries(Object.entries(QF).map(([k, v]) => [k, { en: v.en, hi: v['hi-Latn'] }]));
const EMERGENCY_DO_NOT = { en: EMERGENCY_DO_NOT_CATALOG.en, hi: EMERGENCY_DO_NOT_CATALOG['hi-Latn'] };

const mergeReasons = (a = [], b = []) => [...a, ...b.filter((r) => !a.some((x) => x.id === r.id))];
import { buildActionPacket, buildPreventionFamilyAlert } from './packetBuilder.js';
import { WARNINGS_DEV, amountWarningDev, followUpQuestionDev, packetReadyDev } from './hindiSpeech.js';

export const REQUIRED_SLOTS = ['amount', 'bank', 'channel', 'timeElapsed', 'suspectContact'];
export const MAX_FOLLOW_UP_TURNS = 2;
const MAX_TRANSCRIPT_CHARS = 2000;


const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const langKey = (lang) => (String(lang).toLowerCase().startsWith('en') ? 'en' : 'hi');

const formatSlotValue = (slot, value) => (slot === 'amount' ? formatINR(value) : value);

export class SessionManager {
  /**
   * @param {{ store: ReturnType<import('../store/db.js').createStore>, now?: () => Date }} deps
   */
  constructor({ store, now = () => new Date() }) {
    this.store = store;
    this.now = now;
    this.sessions = new Map();
  }

  getSession(id) {
    // Only real session ids (uuid-like); anything else ("__proto__", numbers, huge strings) is a new case.
    if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id)) return null;
    if (this.sessions.has(id)) return this.sessions.get(id);
    const persisted = this.store.getSession(id);
    if (persisted) this.sessions.set(id, persisted);
    return persisted;
  }

  createSession(language) {
    const nowIso = this.now().toISOString();
    return {
      id: randomUUID(),
      createdAt: nowIso,
      updatedAt: nowIso,
      language,
      flow: null,
      scam: null,
      slots: { amount: null, bank: null, channel: null, timeElapsed: null, minutesAgo: null, suspectContact: null, utr: null },
      slotSource: {},
      incidentAt: null,
      unknownSlots: [],
      lastAskedSlots: [],
      followUpTurns: 0,
      corrections: [],
      transcripts: [],
      completed: false,
      incidentId: null,
    };
  }

  save(session) {
    session.updatedAt = this.now().toISOString();
    this.sessions.set(session.id, session);
    this.store.saveSession(session);
  }

  /**
   * Processes one user turn and returns the API response body (minus transport fields).
   */
  processTurn({ sessionId, transcript = '', language = 'hi-IN', forceFlow = null, skipFollowUp = false, cloudHints = null, aiAssessment = null, aiOnly = false }) {
    const text = String(transcript ?? '').slice(0, MAX_TRANSCRIPT_CHARS).trim();
    const existing = this.getSession(sessionId);
    const session = existing ? structuredClone(existing) : this.createSession(language);
    if (!existing && typeof sessionId === 'string' && /^[\w-]{8,64}$/.test(sessionId)) session.id = sessionId;
    const now = this.now();

    // 1. Analyse this utterance (local first, then validated cloud hints).
    let analysis = analyzeTranscript(text, { language });
    let usedCloud = false;
    let aiEffect = null;
    if (cloudHints) ({ analysis, usedCloud } = mergeCloudHints(analysis, cloudHints));
    if (aiAssessment?.data) {
      ({ analysis, aiEffect } = mergeAiAssessment(analysis, aiAssessment.data, aiAssessment.meta ?? {}, { extraTexts: aiAssessment.extraTexts, aiOnly }));
      usedCloud = true;
    }
    // A conversation is read as a whole: "police ka call aaya" then "50,000 maang rahe hain" is a
    // demand + authority across two messages. While a case is still a warning (not a loss), the
    // risk is also judged on the last few messages together; like everything else it can only
    // raise the level. Entities and corrections still come from this message alone.
    // (Not in AI-only mode: there the AI's reading of the turn is the verdict.)
    if (existing && text && existing.flow !== 'emergency_loss' && existing.transcripts?.length && !analysis.scam.aiOnly) {
      const whole = analyzeTranscript([...existing.transcripts.slice(-4), text].join('. '), { language });
      if (levelRank(whole.scam.riskLevel) > levelRank(analysis.scam.riskLevel)) {
        analysis = { ...analysis, scam: whole.scam };
      }
    }
    const lang = text ? analysis.detectedLanguage : session.language || language;
    session.language = lang;
    if (text) session.transcripts.push(text);

    // 2. Decide the flow. Once an emergency, always an emergency.
    const previousFlow = session.flow;
    if (forceFlow === 'emergency_loss' || forceFlow === 'prevention') session.flow = forceFlow;
    else if (session.flow !== 'emergency_loss') session.flow = analysis.intent;
    const flowChanged = previousFlow === 'prevention' && session.flow === 'emergency_loss';
    if (flowChanged) {
      session.followUpTurns = 0;
      // The earlier "blocked" log entry is no longer true — money has gone.
      if (session.incidentId) {
        this.store.upsertIncident({ id: session.incidentId, flow: 'emergency_loss', status: 'in_progress', outcome: 'Money reported lost — collecting 1930 details.' });
      }
    }

    // 3. Keep the strongest scam pattern seen across the conversation.
    //    A follow-up answer like "10 minute pehle" carries no scam signal and must not erase it.
    //    Risk level and scam type are tracked separately: the session keeps its highest risk
    //    level, and the best-supported scam type (playbook), from any turn.
    const scam = analysis.scam;
    const prev = session.scam;
    if (!prev) session.scam = { ...scam };
    else if (text) {
      const next = { ...prev };
      if (levelRank(scam.riskLevel) > levelRank(prev.riskLevel)) {
        Object.assign(next, { id: scam.id, title: scam.title, titleHi: scam.titleHi, riskLevel: scam.riskLevel, riskBasis: scam.riskBasis });
      }
      if (scam.links) next.links = scam.links;
      if (scam.playbookId && (!prev.playbookId || scam.playbookScore > prev.playbookScore)) {
        Object.assign(next, { playbookId: scam.playbookId, playbookScore: scam.playbookScore });
      }
      next.reasons = mergeReasons(prev.reasons, scam.reasons);
      next.matchedSignals = [...new Set([...(prev.matchedSignals ?? []), ...(scam.matchedSignals ?? [])])];
      session.scam = next;
    }

    // 4. Merge slots.
    const turnCorrections = [...analysis.correctionsApplied];
    this.mergeSlots(session, analysis, turnCorrections, now);
    if (text && session.lastAskedSlots.length && isUnknownAnswer(text)) {
      for (const slot of session.lastAskedSlots) if (session.slots[slot] === null && !session.unknownSlots.includes(slot)) session.unknownSlots.push(slot);
    }
    session.corrections.push(...turnCorrections.filter((c) => !session.corrections.includes(c)));
    this.refreshMinutesAgo(session, now);

    const base = {
      sessionId: session.id,
      usedCloud,
      aiReview: aiAssessment
        ? { used: Boolean(aiAssessment.data), effect: aiEffect, mode: analysis.scam.aiOnly ? 'ai_only' : 'second_opinion', ruleLevel: analysis.scam.ruleLevel ?? null, provider: aiAssessment.meta?.provider ?? null, model: aiAssessment.meta?.model ?? null, latencyMs: aiAssessment.meta?.latencyMs ?? null, skipped: aiAssessment.skipped ?? null, error: aiAssessment.error ?? null }
        : null,
      detectedLanguage: lang,
      transcript: text,
      correctionsApplied: [...session.corrections],
      correctionDetails: session.corrections.map(parseCorrection).filter(Boolean),
      turnCorrections,
      matchedSignals: session.scam?.matchedSignals ?? [],
    };

    const response = session.flow === 'emergency_loss' ? this.emergencyTurn(session, { skipFollowUp, lang, now }) : this.preventionTurn(session, { lang, now });
    this.save(session);
    return { ...base, ...response };
  }

  mergeSlots(session, analysis, corrections, now) {
    const { entities } = analysis;
    const flow = session.flow;
    for (const slot of ['amount', 'bank', 'channel', 'suspectContact', 'utr', 'timeElapsed']) {
      const incoming = entities[slot];
      if (incoming === null || incoming === undefined) continue;
      const current = session.slots[slot];
      const fromPrevention = session.slotSource[slot] === 'prevention';
      const explicitCorrection = analysis.hasCorrectionMarker;
      const wasAsked = session.lastAskedSlots.includes(slot);
      const shouldWrite = current === null || (String(current) !== String(incoming) && (explicitCorrection || wasAsked || fromPrevention));
      if (!shouldWrite) continue;
      if (current !== null && String(current) !== String(incoming) && !fromPrevention) {
        corrections.push(describeCorrection(slot, formatSlotValue(slot, current), formatSlotValue(slot, incoming)));
      }
      session.slots[slot] = incoming;
      session.slotSource[slot] = flow === 'emergency_loss' ? 'emergency' : 'prevention';
      session.unknownSlots = session.unknownSlots.filter((s) => s !== slot);
      if (slot === 'timeElapsed') {
        session.incidentAt = new Date(now.getTime() - entities.minutesAgo * 60000).toISOString();
      }
    }
  }

  refreshMinutesAgo(session, now) {
    if (session.incidentAt) {
      session.slots.minutesAgo = Math.max(0, Math.round((now.getTime() - new Date(session.incidentAt).getTime()) / 60000));
    }
  }

  missingSlots(session) {
    return REQUIRED_SLOTS.filter((s) => session.slots[s] === null && !session.unknownSlots.includes(s));
  }

  /** Chooses ≤ 2 related missing facts to ask about in one calm sentence. */
  pickQuestionSlots(missing) {
    const first = missing[0];
    const partner = RELATED_SLOTS[first].find((s) => missing.includes(s));
    return partner ? [first, partner] : [first];
  }

  buildFollowUpQuestion(session, askSlots, lang) {
    const known = ['amount', 'bank', 'channel', 'timeElapsed', 'suspectContact']
      .filter((s) => session.slots[s] !== null)
      .map((s) => formatSlotValue(s, session.slots[s]));
    const [q1, q2] = askSlots.map((s) => QUESTION_FRAGMENTS[s]);
    const firstAsk = session.followUpTurns === 0;
    const hi = [
      firstAsk ? 'Ghabraiye mat, hum abhi freeze request banayenge.' : 'Bahut accha, bas thodi si jaankari aur.',
      known.length ? `Maine note kar liya hai: ${known.join(', ')}.` : '',
      `${capitalize(q1.hi)}${q2 ? `, aur ${q2.hi}` : ''}?`,
    ].filter(Boolean).join(' ');
    const en = [
      firstAsk ? "Don't worry, we will prepare the freeze request right now." : 'Very good, just a little more information.',
      known.length ? `I have noted: ${known.join(', ')}.` : '',
      `Please tell me ${q1.en}${q2 ? `, and ${q2.en}` : ''}.`,
    ].filter(Boolean).join(' ');
    const knownDev = ['amount', 'bank', 'channel', 'timeElapsed', 'suspectContact']
      .filter((sl) => session.slots[sl] !== null)
      .map((sl) => (sl === 'timeElapsed' ? timeAgoDev(session.slots.minutesAgo) ?? session.slots[sl] : sl === 'channel' ? String(session.slots[sl]).split(' / ')[0] : formatSlotValue(sl, session.slots[sl])));
    return {
      spokenReply: lang === 'en' ? en : hi,
      spokenReplyEnglish: en,
      spokenReplyHinglish: hi,
      // What the Hindi voice actually reads (Devanagari); captions stay in Hinglish.
      spokenReplyDevanagari: followUpQuestionDev({ slots: session.slots, askSlots, firstAsk }),
      replyParts: [
        { id: firstAsk ? 'followup.lead.first' : 'followup.lead.again' },
        ...(known.length
          ? [{
              id: 'followup.noted',
              vars: {
                list: {
                  byLang: { en: known.join(', '), 'hi-Latn': known.join(', '), hi: knownDev.join(', ') },
                  // Other languages: the same facts with the time in that language (catalog.js renders it).
                  facts: {
                    amount: session.slots.amount !== null ? formatSlotValue('amount', session.slots.amount) : null,
                    bank: session.slots.bank,
                    channel: session.slots.channel !== null ? String(session.slots.channel).split(' / ')[0] : null,
                    minutesAgo: session.slots.timeElapsed !== null ? session.slots.minutesAgo : null,
                    suspectContact: session.slots.suspectContact,
                  },
                },
              },
            }]
          : []),
        { id: `followup.ask.${askSlots.join('+')}` },
      ],
    };
  }

  preventionTurn(session, { lang, now }) {
    const key = langKey(lang);
    const scam = session.scam ?? { id: SAFE_PATTERN.id, riskLevel: 'SAFE', title: SAFE_PATTERN.title };
    const pattern = getPlaybook(scam.id) ?? SUSPICIOUS_PATTERN;
    const amount = session.slots.amount;
    const isAlarm = levelRank(scam.riskLevel) >= levelRank('HIGH');
    const amountLine =
      isAlarm && amount
        ? { hi: ` Yeh ${formatINR(amount)} bilkul mat bhejiye.`, en: ` Do not send this ${formatINR(amount)}.` }
        : { hi: '', en: '' };
    const spokenReplyEnglish = `${pattern.warning.en}${amountLine.en}`;
    const spokenReply = key === 'en' ? spokenReplyEnglish : `${pattern.warning.hi}${amountLine.hi}`;
    const spokenReplyDevanagari = `${WARNINGS_DEV[pattern.id] ?? WARNINGS_DEV.SUSPICIOUS_REQUEST}${amountLine.hi ? amountWarningDev(amount) : ''}`;
    const replyParts = [{ id: `warning.${pattern.id}` }, ...(amountLine.hi ? [{ id: 'amount.doNotSend', vars: { amount: formatINR(amount) } }] : [])];
    const profile = this.store.getProfile();
    const familyContact = this.store.getFamilyContact();
    const familyAlert = buildPreventionFamilyAlert({ scam: { id: scam.id, title: scam.title }, amount: isAlarm ? amount : null, profile, familyContact, contacts: this.store.getContacts?.() ?? [], now });

    if (isAlarm) {
      session.incidentId = session.incidentId ?? randomUUID();
      this.store.upsertIncident({
        id: session.incidentId,
        sessionId: session.id,
        createdAt: session.createdAt,
        flow: 'prevention',
        riskLevel: scam.riskLevel,
        scamPattern: scam.id,
        scamTitle: scam.title,
        amount,
        status: 'blocked',
        outcome: `${scam.title} identified before any money was sent.`,
      });
    }

    session.completed = true;
    session.lastAskedSlots = [];
    return {
      flow: 'prevention',
      riskLevel: scam.riskLevel,
      riskBasis: scam.riskBasis,
      reasons: scam.reasons ?? [],
      links: scam.links ?? null,
      scamPattern: scam.id,
      scamTitle: scam.title,
      scamTitleHi: scam.titleHi,
      extractedSlots: { ...session.slots },
      missingSlots: [],
      unknownSlots: [],
      needsFollowUp: false,
      followUpTurn: 0,
      askedSlots: [],
      spokenReply,
      spokenReplyEnglish,
      spokenReplyHinglish: `${pattern.warning.hi}${amountLine.hi}`,
      spokenReplyDevanagari,
      replyParts,
      titleId: `title.${pattern.id}`,
      doNotRules: pattern.doNotRules[key],
      doNotRulesEnglish: pattern.doNotRules.en,
      doNotRulesHinglish: pattern.doNotRules.hi,
      doNotIds: pattern.doNotRules.en.map((_, i) => `doNot.${pattern.id}.${i}`),
      familyAlert,
      actionPacket: null,
    };
  }

  emergencyTurn(session, { skipFollowUp, lang, now }) {
    const key = langKey(lang);
    const pattern = session.scam?.playbookId ? getPlaybook(session.scam.playbookId) : GENERIC_LOSS_PATTERN;
    const missing = this.missingSlots(session);
    const common = {
      flow: 'emergency_loss',
      riskLevel: 'CRITICAL',
      riskBasis: 'money already lost',
      reasons: session.scam?.reasons ?? [],
      scamPattern: pattern.id,
      scamTitle: pattern.title,
      scamTitleHi: pattern.titleHi,
      extractedSlots: { ...session.slots },
      unknownSlots: [...session.unknownSlots],
      doNotRules: EMERGENCY_DO_NOT[key],
      doNotRulesEnglish: EMERGENCY_DO_NOT.en,
      doNotRulesHinglish: EMERGENCY_DO_NOT.hi,
      doNotIds: EMERGENCY_DO_NOT.en.map((_, i) => `doNot.EMERGENCY.${i}`),
      titleId: `title.${pattern.id}`,
      familyAlert: null,
    };

    const canAskMore = session.followUpTurns < MAX_FOLLOW_UP_TURNS;
    if (missing.length && !skipFollowUp && canAskMore) {
      const askSlots = this.pickQuestionSlots(missing);
      const question = this.buildFollowUpQuestion(session, askSlots, key);
      session.followUpTurns += 1;
      session.lastAskedSlots = askSlots;
      session.completed = false;
      const partialPacket = this.partialGoldenHour(session, now);
      return {
        ...common,
        missingSlots: missing,
        needsFollowUp: true,
        followUpTurn: session.followUpTurns,
        maxFollowUpTurns: MAX_FOLLOW_UP_TURNS,
        askedSlots: askSlots,
        ...question,
        actionPacket: null,
        goldenHour: partialPacket,
      };
    }

    // Build the Golden-Hour Freeze Packet with whatever we have.
    const familyContact = this.store.getFamilyContact();
    const profile = this.store.getProfile();
    const actionPacket = buildActionPacket({
      slots: session.slots,
      scam: pattern,
      familyContact,
      contacts: this.store.getContacts?.() ?? [],
      profile,
      transcripts: session.transcripts,
      incidentAt: session.incidentAt,
      sessionId: session.id,
      transactionNature: classifyTransactionNature(session.transcripts),
      now,
    });
    session.completed = true;
    session.lastAskedSlots = [];
    session.incidentId = session.incidentId ?? randomUUID();
    this.store.upsertIncident({
      id: session.incidentId,
      sessionId: session.id,
      createdAt: session.createdAt,
      flow: 'emergency_loss',
      riskLevel: 'CRITICAL',
      scamPattern: pattern.id,
      scamTitle: pattern.title,
      amount: session.slots.amount,
      bank: session.slots.bank,
      channel: session.slots.channel,
      suspectContact: session.slots.suspectContact,
      utr: session.slots.utr,
      incidentAt: actionPacket.incidentAt,
      status: 'packet_generated',
      outcome: 'Golden-Hour Freeze Packet generated. Call 1930 and file on cybercrime.gov.in.',
    });

    const remaining = actionPacket.goldenHourRemainingMinutes;
    const who = familyContact?.name ?? 'Parivaar';
    const hi = [
      'Aapka 1930 Freeze Packet taiyaar hai.',
      remaining > 0
        ? `Golden Hour mein lagbhag ${remaining} minute bache hain. Abhi turant 1930 par call kijiye aur screen par likhi teen lines dheere-dheere padhiye.`
        : 'Golden Hour nikal gaya hai, lekin phir bhi abhi turant 1930 par call kijiye — paisa ab bhi roka ja sakta hai.',
      `${who} ke liye WhatsApp message bhi taiyaar hai.`,
    ].join(' ');
    const en = [
      'Your 1930 Freeze Packet is ready.',
      remaining > 0
        ? `About ${remaining} minutes of the Golden Hour remain. Call 1930 right now and slowly read the three lines on the screen.`
        : 'The Golden Hour has passed, but call 1930 right now anyway — the money can still be stopped.',
      `A WhatsApp message for ${familyContact?.name ?? 'your family'} is also ready.`,
    ].join(' ');

    return {
      ...common,
      missingSlots: missing,
      needsFollowUp: false,
      followUpTurn: session.followUpTurns,
      askedSlots: [],
      spokenReply: key === 'en' ? en : hi,
      spokenReplyEnglish: en,
      spokenReplyHinglish: hi,
      spokenReplyDevanagari: packetReadyDev({ remaining, familyName: familyContact?.name }),
      replyParts: [
        { id: 'packet.ready' },
        remaining > 0 ? { id: 'packet.remaining', vars: { minutes: remaining } } : { id: 'packet.passed' },
        familyContact?.name ? { id: 'packet.whatsapp', vars: { name: familyContact.name } } : { id: 'packet.whatsappFamily' },
      ],
      actionPacket,
    };
  }

  partialGoldenHour(session, now) {
    if (!session.incidentAt) return null;
    const minutesAgo = Math.max(0, Math.round((now.getTime() - new Date(session.incidentAt).getTime()) / 60000));
    return {
      incidentAt: session.incidentAt,
      goldenHourRemainingMinutes: Math.max(0, 60 - minutesAgo),
      goldenHourEndsAt: new Date(new Date(session.incidentAt).getTime() + 3600000).toISOString(),
    };
  }
}
