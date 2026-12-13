/**
 * Kavach on WhatsApp (Twilio) — no app to install: forward a suspicious message, send a
 * screenshot, or just send a voice note, and Kavach replies with the verdict (and, when the cloud
 * voice is on, a voice note in the same language).
 *
 *   Twilio console → Messaging → WhatsApp sandbox → "When a message comes in":
 *     POST https://<your-host>/api/whatsapp/webhook
 *
 * Every number gets its own private Kavach space (keyed by a hash of the number), so a follow-up
 * ("10 minute pehle kata tha") continues the same case, exactly like the app.
 * Requests are verified with Twilio's X-Twilio-Signature (HMAC-SHA1 of URL + sorted params).
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { toDisplayCode } from '../i18n/catalog.js';

export const WHATSAPP_PATH = '/api/whatsapp/webhook';
const MAX_REPLY = 1500; // Twilio's WhatsApp body limit is 1600
const REPLY_DEADLINE_MS = 13500; // Twilio stops waiting at 15 s
const AI_SKIP_AFTER_MS = 5000; // media took this long → answer from the rules alone
const SLOW = {
  en: '⏳ Kavach is taking longer than usual. Please send it again in a minute.\nIf money has gone, call 1930 now. Do not share any OTP or PIN meanwhile.',
  hi: '⏳ Kavach ko aaj thoda zyada samay lag raha hai. Ek minute baad dobara bhejiye.\nPaisa kat gaya ho toh abhi 1930 par call kijiye. Tab tak koi OTP ya PIN mat bataiye.',
};
const CASE_TTL_MS = 30 * 60 * 1000; // a new message after 30 quiet minutes starts a new case

/** Twilio request signature (https://www.twilio.com/docs/usage/security#validating-requests). */
export function twilioSignature(authToken, url, params) {
  const data = url + Object.keys(params).sort().map((k) => `${k}${params[k]}`).join('');
  return createHmac('sha1', authToken).update(Buffer.from(data, 'utf8')).digest('base64');
}
export function validTwilioSignature(authToken, url, params, signature) {
  if (!authToken || !signature) return false;
  const expected = Buffer.from(twilioSignature(authToken, url, params));
  const got = Buffer.from(String(signature));
  return expected.length === got.length && timingSafeEqual(expected, got);
}

export const spaceKeyForWhatsApp = (from) => `wa-${createHash('sha256').update(String(from)).digest('hex').slice(0, 40)}`;

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** One or more WhatsApp messages; the voice note (if any) goes with the first. */
export const twiml = (bodies, mediaUrl) =>
  `<?xml version="1.0" encoding="UTF-8"?><Response>${[bodies]
    .flat()
    .map((b, i) => `<Message><Body>${xml(b)}</Body>${i === 0 && mediaUrl ? `<Media>${xml(mediaUrl)}</Media>` : ''}</Message>`)
    .join('')}</Response>`;

// Typed text in an Indian script → that language (Devanagari is read as Hindi; Latin script is
// Hinglish unless it reads as English).
const SCRIPTS = [['bn-IN', /[\u0980-\u09FF]/], ['pa-IN', /[\u0A00-\u0A7F]/], ['gu-IN', /[\u0A80-\u0AFF]/], ['od-IN', /[\u0B00-\u0B7F]/], ['ta-IN', /[\u0B80-\u0BFF]/], ['te-IN', /[\u0C00-\u0C7F]/], ['kn-IN', /[\u0C80-\u0CFF]/], ['ml-IN', /[\u0D00-\u0D7F]/], ['hi-IN', /[\u0900-\u097F]/]];
export function languageOfText(text) {
  for (const [code, re] of SCRIPTS) if (re.test(text)) return code;
  return /\b(hai|hain|kya|nahi|paise|paisa|kat|bhej|aaya|bol|raha|rahe|mera|mere|karo|kijiye|tha|naya)\b/i.test(text) ? 'hi-IN' : 'en-IN';
}
/** Reply text language: Hinglish for Hindi (easy to read on any phone), the senior's own script for regional languages. */
export const displayForLanguage = (language) => (String(language).startsWith('hi') ? 'hi-Latn' : toDisplayCode(language) ?? 'en');

const ICON = { CRITICAL: '🛑', HIGH: '⚠️', CAUTION: '🔵', SAFE: '✅' };
const HEAD = {
  en: { CRITICAL: 'STOP — this is a SCAM', HIGH: 'CAREFUL — this looks like a scam', CAUTION: 'Wait — check before you do anything', SAFE: 'No known warning signs', doNot: 'Do NOT:', links: 'Links:', footer: 'Money gone? Call 1930 now. Reply HELP for help.' },
  hi: { CRITICAL: 'RUKIYE — yeh DHOKHA hai', HIGH: 'SAAVDHAAN — yeh dhokha lagta hai', CAUTION: 'Rukiye — pehle pakka kijiye', SAFE: 'Koi khatre ka nishaan nahi mila', doNot: 'Yeh mat kijiye:', links: 'Link:', footer: 'Paisa kat gaya? Abhi 1930 par call kijiye. Madad ke liye HELP likhiye.' },
};
export const WELCOME = {
  en: '🛡️ Kavach — your scam shield.\nForward me any suspicious message, send a screenshot, or send a voice note about a call. I will tell you if it is a scam and what to do.\nIf money has already gone, say "paise kat gaye" — I will help you call 1930 within the Golden Hour.\nI remember the last 30 minutes of our chat. Send *new* to start a fresh case.',
  hi: '🛡️ Kavach — aapka dhokha-kavach.\nKoi bhi shaq wala message forward kijiye, screenshot bhejiye, ya call ke baare mein voice note bhejiye. Main bataungi ki yeh dhokha hai ya nahi, aur kya karna hai.\nAgar paisa kat gaya hai, toh "paise kat gaye" likhiye — main Golden Hour mein 1930 par call karne mein madad karungi.\nMujhe pichhle 30 minute ki baat yaad rehti hai. Naya mamla shuru karne ke liye *naya* likhiye.',
};
const NEW_CASE = {
  en: '🆕 New case started. Send the message, screenshot or voice note you want me to check.',
  hi: '🆕 Naya mamla shuru. Jo message, screenshot ya voice note jaanchna hai, bhejiye.',
};
/** A greeting or help request on its own (not "Hi, I got this SMS: …"). */
export const isGreeting = (text) => /^(?:hi+|hello|hey|help|start|namaste|namaskar|madad)[\s!.?🙏]*$/i.test(text);
/** "new" / "naya" on its own starts a fresh case. */
export const isNewCase = (text) => /^(?:new|new case|naya|nayi|naya mamla|reset|clear)[\s!.]*$/i.test(text);

const PACKET = {
  en: {
    head: (m) => (m > 0 ? `🆘 *1930 Freeze Packet* — about ${m} minutes of the Golden Hour left.` : '🆘 *1930 Freeze Packet* — the Golden Hour has passed, but still call now.'),
    call: '*Call 1930 now* and read these lines slowly:',
    callFoot: '📞 1930 — free, 24×7',
    ncrp: '📝 *Complaint for cybercrime.gov.in* — keep this. The 1930 operator or your family can use it to file the complaint:',
    bank: "🏦 *Email to your bank* — send it to your bank's customer-care email address:",
    subject: 'Subject:',
    family: '👨‍👩‍👧 *Forward the next message to your son or daughter* (press and hold it → Forward):',
  },
  hi: {
    head: (m) => (m > 0 ? `🆘 *1930 Freeze Packet* — Golden Hour mein lagbhag ${m} minute bache hain.` : '🆘 *1930 Freeze Packet* — Golden Hour beet gaya, phir bhi abhi call kijiye.'),
    call: '*Abhi 1930 par call kijiye* aur yeh lines dheere-dheere padhiye:',
    callFoot: '📞 1930 — muft, 24 ghante',
    ncrp: '📝 *cybercrime.gov.in ke liye shikayat* — ise sambhal kar rakhiye. 1930 wale ya aapka parivaar isse complaint bhar sakte hain:',
    bank: '🏦 *Bank ko email* — apne bank ke customer-care email par bhejiye:',
    subject: 'Subject:',
    family: '👨‍👩‍👧 *Agla message apne bete ya beti ko forward kijiye* (daba kar rakhiye → Forward):',
  },
};
const clip = (t) => (t.length > MAX_REPLY ? `${t.slice(0, MAX_REPLY - 1)}…` : t);

/**
 * Everything to send back, as separate WhatsApp messages. A finished 1930 Freeze Packet cannot
 * point at a screen the senior does not have, so each part arrives as its own message, ready to
 * read out, copy or forward: the 1930 script, the cybercrime.gov.in summary, the bank email,
 * and the family alert.
 */
export function whatsAppMessages(r, lang = 'en') {
  const p = r.actionPacket;
  if (r.flow !== 'emergency_loss' || r.needsFollowUp || !p?.call1930Script) return [formatWhatsAppReply(r, lang)];
  const L = PACKET[lang === 'en' ? 'en' : 'hi'];
  const script = lang === 'en' ? p.call1930Script : p.call1930ScriptHindi || p.call1930Script;
  const out = [`${L.head(p.goldenHourRemainingMinutes ?? 0)}\n${L.call}\n\n${script}\n\n${L.callFoot}`];
  if (p.ncrpSummary) out.push(`${L.ncrp}\n\n${p.ncrpSummary}`);
  if (p.bankDisputeBody) out.push(`${L.bank}\n*${L.subject}* ${p.bankDisputeSubject ?? ''}\n\n${p.bankDisputeBody}`);
  if (p.familyWhatsAppText) out.push(L.family, p.familyWhatsAppText);
  return out.map(clip);
}

/** The verdict / follow-up / freeze packet as one WhatsApp message. */
export function formatWhatsAppReply(r, lang = 'en') {
  const L = HEAD[lang === 'en' ? 'en' : 'hi'];
  const out = [];
  if (r.flow === 'emergency_loss') {
    out.push(`🆘 ${r.spokenReply}`);
    const p = r.actionPacket;
    if (p?.call1930Script) out.push(`\n📞 1930:\n${p.call1930Script}`);
  } else if (r.offTopic) {
    out.push(`🛡️ ${r.spokenReply}`);
  } else {
    out.push(`${ICON[r.riskLevel] ?? '⚠️'} *${L[r.riskLevel] ?? L.HIGH}*${['HIGH', 'CRITICAL'].includes(r.riskLevel) && r.scamTitleLocal ? ` — ${r.scamTitleLocal}` : ''}`);
    out.push(r.spokenReply);
    if (r.riskLevel !== 'SAFE' && r.doNotRules?.length) out.push(`\n${L.doNot}\n${r.doNotRules.map((d) => `• ${d}`).join('\n')}`);
    const bad = r.links?.links?.filter((l) => l.verdict === 'DANGEROUS' || l.verdict === 'SUSPICIOUS') ?? [];
    if (bad.length) out.push(`\n${L.links}\n${bad.map((l) => `🔗 ${l.host}: ${l.reasons[0]?.text ?? l.reasons[0]?.en ?? ''}`).join('\n')}`);
  }
  out.push(`\n${L.footer}`);
  const text = out.join('\n').trim();
  return text.length > MAX_REPLY ? `${text.slice(0, MAX_REPLY - 1)}…` : text;
}

/**
 * Mounts the webhook. `analyzeTurn(spaceCtx, body)` is the same turn function the app uses.
 */
export function mountWhatsApp(app, { config, analyzeTurn, spaceForKey, messageReader, sarvam, voiceAvailable, fetchImpl = globalThis.fetch, logger = console }) {
  const { accountSid, authToken } = config.twilio ?? {};
  const cases = new Map(); // from → { sessionId, at }
  const timing = { replyDeadlineMs: REPLY_DEADLINE_MS, aiSkipAfterMs: AI_SKIP_AFTER_MS, ...(config.whatsappTiming ?? {}) }; // tests shorten these

  const downloadMedia = async (url) => {
    const res = await fetchImpl(url, {
      headers: accountSid && authToken ? { Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}` } : {},
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`media HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  };

  app.post(WHATSAPP_PATH, async (req, res) => {
    const params = req.body ?? {};
    // Verify it really is Twilio (skipped only when no auth token is configured, e.g. local tests).
    if (authToken) {
      const base = config.publicUrl || `${req.get('x-forwarded-proto') ?? req.protocol}://${req.get('host')}`;
      if (!validTwilioSignature(authToken, `${base}${req.originalUrl}`, params, req.get('x-twilio-signature'))) {
        return res.status(403).type('text/plain').send('invalid signature');
      }
    }
    const from = String(params.From ?? '');
    const send = (text, media) => (res.headersSent || res.destroyed ? undefined : res.type('text/xml').send(twiml(text, media)));
    if (!from) return res.status(400).type('text/plain').send('missing From');

    // Twilio gives a webhook 15 s. Media + AI can be slow on a bad day, so: after 5 s spent on the
    // media, the verdict comes from the rules alone, and at 13.5 s a short reply goes out anyway —
    // a senior is never left with silence.
    const started = Date.now();
    const lastResort = setTimeout(() => send(SLOW[languageOfText(String(params.Body ?? '')).startsWith('hi') ? 'hi' : 'en']), timing.replyDeadlineMs);
    res.on('finish', () => clearTimeout(lastResort));

    try {
      let text = String(params.Body ?? '').trim();
      let language = languageOfText(text);
      const n = Number(params.NumMedia ?? 0);
      const type = String(params.MediaContentType0 ?? '');
      if (n > 0 && type.startsWith('image/') && messageReader) {
        const read = await messageReader.read(await downloadMedia(params.MediaUrl0), type.split(';')[0]);
        if (!read.ok || !read.data.isMessage) return send(language === 'en-IN' ? 'I could not read a message in that picture. Please forward the message text, or send a clearer screenshot.' : 'Is photo mein message nahi padh paayi. Message ka text forward kijiye, ya saaf screenshot bhejiye.');
        text = [text, read.data.text].filter(Boolean).join('\n');
        language = languageOfText(text);
      } else if (n > 0 && type.startsWith('audio/') && voiceAvailable()) {
        const heard = await sarvam.transcribe(await downloadMedia(params.MediaUrl0), type.split(';')[0], 'unknown');
        if (!heard.ok || !heard.data.transcript) return send('Voice note could not be understood. Please try again, or type the message.');
        text = heard.data.transcript;
        language = heard.data.languageCode || 'hi-IN';
      } else if (n > 0) {
        return send('Please send the message as text, a screenshot or a voice note.');
      }
      // Fixed labels ("STOP — this is a SCAM") are Hinglish for Hindi and English otherwise; the
      // verdict itself comes back in the senior's own language.
      const lang = language.startsWith('hi') ? 'hi' : 'en';
      if (!text || isGreeting(text)) return send(WELCOME[lang]);
      const space = spaceForKey(spaceKeyForWhatsApp(from));
      if (isNewCase(text)) {
        cases.set(from, { sessionId: undefined, at: Date.now() });
        return send(NEW_CASE[/^n(?:aya|ayi)/i.test(text) ? 'hi' : lang]);
      }

      // One chat = one case for 30 minutes: earlier messages stay part of the picture ("police ka
      // call aaya" … "ab 50,000 maang rahe hain"), and follow-up answers fill the 1930 facts.
      // The link survives a restart: without the in-memory entry, the space's latest
      // conversation is resumed if it is still fresh. "new" / "naya" starts over.
      const fresh = (iso) => iso && Date.now() - Date.parse(iso) < CASE_TTL_MS;
      const open = cases.get(from);
      let sessionId;
      if (open) sessionId = Date.now() - open.at < CASE_TTL_MS ? open.sessionId : undefined;
      else {
        const last = space.store.latestSession?.();
        sessionId = last && fresh(last.updatedAt) ? last.id : undefined;
      }
      const display = displayForLanguage(language);
      const quick = Date.now() - started > timing.aiSkipAfterMs;
      const out = await analyzeTurn(space, { transcript: text.slice(0, 4000), language, sessionId, displayLanguage: display, quick });
      if (out.status !== 200) return send(WELCOME[lang]);
      const r = out.body;
      cases.set(from, { sessionId: r.sessionId, at: Date.now() });
      if (cases.size > 5000) cases.delete(cases.keys().next().value);

      // A voice-note reply (Twilio fetches the streamed MP3 from Kavach) when the cloud voice is on.
      const base = config.publicUrl;
      const speech = r.speech?.text && base && voiceAvailable() ? `${base}/api/tts/stream?language=${encodeURIComponent(r.speech.lang)}&text=${encodeURIComponent(r.speech.text.slice(0, 600))}` : null;
      return send(whatsAppMessages(r, lang), speech);
    } catch (err) {
      logger.warn(`[whatsapp] ${err.message}`);
      return send('Kavach could not check this right now. If money has gone, call 1930 now.');
    }
  });
}
