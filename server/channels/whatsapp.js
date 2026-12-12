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

export const WHATSAPP_PATH = '/api/whatsapp/webhook';
const MAX_REPLY = 1500; // Twilio's WhatsApp body limit is 1600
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
export const twiml = (body, mediaUrl) =>
  `<?xml version="1.0" encoding="UTF-8"?><Response><Message><Body>${xml(body)}</Body>${mediaUrl ? `<Media>${xml(mediaUrl)}</Media>` : ''}</Message></Response>`;

const ICON = { CRITICAL: '🛑', HIGH: '⚠️', CAUTION: '🔵', SAFE: '✅' };
const HEAD = {
  en: { CRITICAL: 'STOP — this is a SCAM', HIGH: 'CAREFUL — this looks like a scam', CAUTION: 'Wait — check before you do anything', SAFE: 'No known warning signs', doNot: 'Do NOT:', links: 'Links:', footer: 'Money gone? Call 1930 now. Reply HELP for help.' },
  hi: { CRITICAL: 'RUKIYE — yeh DHOKHA hai', HIGH: 'SAAVDHAAN — yeh dhokha lagta hai', CAUTION: 'Rukiye — pehle pakka kijiye', SAFE: 'Koi khatre ka nishaan nahi mila', doNot: 'Yeh mat kijiye:', links: 'Link:', footer: 'Paisa kat gaya? Abhi 1930 par call kijiye. Madad ke liye HELP likhiye.' },
};
export const WELCOME = {
  en: '🛡️ Kavach — your scam shield.\nForward me any suspicious message, send a screenshot, or send a voice note about a call. I will tell you if it is a scam and what to do.\nIf money has already gone, say "paise kat gaye" — I will help you call 1930 within the Golden Hour.',
  hi: '🛡️ Kavach — aapka dhokha-kavach.\nKoi bhi shaq wala message forward kijiye, screenshot bhejiye, ya call ke baare mein voice note bhejiye. Main bataungi ki yeh dhokha hai ya nahi, aur kya karna hai.\nAgar paisa kat gaya hai, toh "paise kat gaye" likhiye — main Golden Hour mein 1930 par call karne mein madad karungi.',
};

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
    const send = (text, media) => res.type('text/xml').send(twiml(text, media));
    if (!from) return res.status(400).type('text/plain').send('missing From');

    try {
      let text = String(params.Body ?? '').trim();
      let language = /[ऀ-ॿ]/.test(text) || /\b(hai|kya|nahi|paise|kat|bhej|aaya|bol)\b/i.test(text) ? 'hi-IN' : 'en-IN';
      const n = Number(params.NumMedia ?? 0);
      const type = String(params.MediaContentType0 ?? '');
      if (n > 0 && type.startsWith('image/') && messageReader) {
        const read = await messageReader.read(await downloadMedia(params.MediaUrl0), type.split(';')[0]);
        if (!read.ok || !read.data.isMessage) return send(language === 'en-IN' ? 'I could not read a message in that picture. Please forward the message text, or send a clearer screenshot.' : 'Is photo mein message nahi padh paayi. Message ka text forward kijiye, ya saaf screenshot bhejiye.');
        text = [text, read.data.text].filter(Boolean).join('\n');
      } else if (n > 0 && type.startsWith('audio/') && voiceAvailable()) {
        const heard = await sarvam.transcribe(await downloadMedia(params.MediaUrl0), type.split(';')[0], 'unknown');
        if (!heard.ok || !heard.data.transcript) return send('Voice note could not be understood. Please try again, or type the message.');
        text = heard.data.transcript;
        language = heard.data.languageCode || 'hi-IN';
      } else if (n > 0) {
        return send('Please send the message as text, a screenshot or a voice note.');
      }
      const lang = language.startsWith('en') ? 'en' : 'hi';
      if (!text || /^(hi|hello|help|start|namaste|madad)\b/i.test(text)) return send(WELCOME[lang]);

      // Continue the open case (follow-up answers), or start a new one after 30 quiet minutes.
      const open = cases.get(from);
      const sessionId = open && Date.now() - open.at < CASE_TTL_MS ? open.sessionId : undefined;
      const display = lang === 'en' ? 'en' : 'hi-Latn';
      const out = await analyzeTurn(spaceForKey(spaceKeyForWhatsApp(from)), { transcript: text.slice(0, 4000), language, sessionId, displayLanguage: display });
      if (out.status !== 200) return send(WELCOME[lang]);
      const r = out.body;
      cases.set(from, { sessionId: r.needsFollowUp ? r.sessionId : r.flow === 'emergency_loss' ? r.sessionId : undefined, at: Date.now() });
      if (cases.size > 5000) cases.delete(cases.keys().next().value);

      // A voice-note reply (Twilio fetches the streamed MP3 from Kavach) when the cloud voice is on.
      const base = config.publicUrl;
      const speech = r.speech?.text && base && voiceAvailable() ? `${base}/api/tts/stream?language=${encodeURIComponent(r.speech.lang)}&text=${encodeURIComponent(r.speech.text.slice(0, 600))}` : null;
      return send(formatWhatsAppReply(r, lang), speech);
    } catch (err) {
      logger.warn(`[whatsapp] ${err.message}`);
      return send('Kavach could not check this right now. If money has gone, call 1930 now.');
    }
  });
}
