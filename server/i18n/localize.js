/**
 * Renders one /api/analyze response in the senior's display language.
 *
 * Order of preference for every sentence: the committed catalog (works with no API key) →
 * a live Sarvam translation (if a key is set) → English. The AI's own reasons are free text,
 * so they come from the AI (English / Hinglish) or a live translation.
 *
 * Adds `speech: { text, lang, fallbackText }`: exactly what the voice should say. Hindi is always
 * voiced from Devanagari (Hinglish is the fallback for browsers without a Hindi voice).
 */
import { HARD_RULES, CATEGORIES } from '../engine/riskEngine.js';
import { REGIONAL_CODES, renderEntry, toSpeechLanguage } from './catalog.js';
import { renderFamilyMessage, withWhatsAppText } from './familyMessage.js';
import { RECOVERY_IDS, recoveryEntryIds } from '../engine/recovery.js';

const RULE_IDS = new Set(HARD_RULES.map((r) => r.id));
const isRegional = (lang) => REGIONAL_CODES.includes(lang);

/** Catalog ids (and vars) for a reason produced by the risk engine. */
function reasonIds(reason) {
  if (RULE_IDS.has(reason.id)) return { title: [`rule.${reason.id}.title`], why: [`rule.${reason.id}.why`] };
  if (CATEGORIES[reason.id]) return { title: [`category.${reason.id}`] };
  if (reason.id === 'GENUINE_CONTEXT') return { title: ['reason.genuine'] };
  if (reason.id?.startsWith('SIGNATURE_')) return { title: ['reason.signature', { title: { ref: `title.${reason.id.slice(10)}` } }] };
  return null; // AI reasons: free text
}

/**
 * @param {object} turn      response body from the session manager (mutated copy returned)
 * @param {string} display   'en' | 'hi' | 'hi-Latn' | 'bn' | 'ta' | …
 * @param {{ translate: Function } | null} translator
 */
export async function localizeTurn(turn, display, translator) {
  const out = { ...turn };
  const speechLang = toSpeechLanguage(display);
  const live = async (english) => {
    if (!english || !translator || (!isRegional(display) && display !== 'hi')) return null;
    // Formal mode keeps the text in the language's own script; the colloquial mode leaves
    // English words in English letters, which many seniors cannot read.
    const res = await translator.translate(english, { from: 'en-IN', to: speechLang, mode: 'formal' });
    return res.ok ? res.text : null;
  };
  let usedEnglishFallback = false;
  const render = async (id, vars = {}) => {
    const text = renderEntry(id, display, vars) ?? (await live(renderEntry(id, 'en', vars)));
    if (text != null) return text;
    usedEnglishFallback = true;
    return renderEntry(id, 'en', vars) ?? '';
  };

  // Reply text
  if (Array.isArray(turn.replyParts) && turn.replyParts.length) {
    out.spokenReply = (await Promise.all(turn.replyParts.map((p) => render(p.id, p.vars)))).join(' ').trim();
  } else if (display === 'en') out.spokenReply = turn.spokenReplyEnglish ?? turn.spokenReply;
  else if (display === 'hi-Latn') out.spokenReply = turn.spokenReplyHinglish ?? turn.spokenReply;

  // Do-NOT rules, title
  if (Array.isArray(turn.doNotIds)) out.doNotRules = await Promise.all(turn.doNotIds.map((id) => render(id)));
  if (turn.titleId) out.scamTitleLocal = await render(turn.titleId);

  // Reasons
  out.reasons = await Promise.all(
    (turn.reasons ?? []).map(async (r) => {
      const ids = reasonIds(r);
      if (ids) {
        return {
          ...r,
          text: await render(ids.title[0], ids.title[1]),
          why: ids.why ? await render(ids.why[0]) : undefined,
          // Quotes are the senior's own words only when we analysed their words directly.
          evidence: isRegional(display) && turn.transcriptEnglish ? undefined : r.evidence,
        };
      }
      const base = display === 'en' ? r.en : display === 'hi-Latn' ? r.hi : (await live(r.en)) ?? (display === 'hi' ? r.hi : r.en);
      return { ...r, text: base, why: undefined, evidence: isRegional(display) && turn.transcriptEnglish ? undefined : r.evidence };
    }),
  );

  // WhatsApp messages to the family, in the senior's language (+ English labels)
  if (turn.actionPacket?.familyMessage) {
    const text = await renderFamilyMessage(turn.actionPacket.familyMessage, display, render);
    out.actionPacket = {
      ...turn.actionPacket,
      familyWhatsAppText: text,
      familyWhatsAppUrl: withWhatsAppText(turn.actionPacket.familyWhatsAppUrl, text),
      familyAlerts: turn.actionPacket.familyAlerts?.map((a) => ({ ...a, url: withWhatsAppText(a.url, text) })),
    };
  }
  if (turn.familyAlert?.message) {
    const text = await renderFamilyMessage(turn.familyAlert.message, display, render);
    out.familyAlert = {
      ...turn.familyAlert,
      text,
      url: withWhatsAppText(turn.familyAlert.url, text),
      alerts: turn.familyAlert.alerts?.map((a) => ({ ...a, url: withWhatsAppText(a.url, text) })),
    };
  }

  // Link check: each link's verdict and reasons in the senior's language.
  if (turn.links?.links?.length) {
    out.links = {
      ...turn.links,
      links: await Promise.all(
        turn.links.links.map(async (l) => ({
          ...l,
          reasons: await Promise.all(
            l.reasons.map(async (r) => ({ ...r, text: display === 'en' ? r.en : display === 'hi-Latn' || display === 'hi' ? r.hi : (await live(r.en)) ?? r.en })),
          ),
        })),
      ),
    };
  }

  // "I already did X" recovery steps (fixed, reviewed text)
  if (Array.isArray(turn.recoveryIds) && turn.recoveryIds.length) {
    out.recovery = await renderRecoveryPlans(turn.recoveryIds, display, render);
  }

  // What the voice says
  if (display === 'hi' || display === 'hi-Latn') {
    const dev = turn.replyParts ? (await Promise.all(turn.replyParts.map((p) => renderEntry(p.id, 'hi', p.vars) ?? ''))).join(' ').trim() : turn.spokenReplyDevanagari;
    const hinglish = turn.replyParts ? (await Promise.all(turn.replyParts.map((p) => renderEntry(p.id, 'hi-Latn', p.vars) ?? ''))).join(' ').trim() : turn.spokenReplyHinglish;
    out.speech = { text: dev || out.spokenReply, lang: 'hi-IN', fallbackText: hinglish || out.spokenReply };
  } else if (usedEnglishFallback && isRegional(display)) {
    out.speech = { text: out.spokenReply, lang: 'en-IN' }; // text is (partly) English: don't voice it as Tamil
  } else {
    out.speech = { text: out.spokenReply, lang: speechLang };
  }
  out.replyLanguage = display;
  out.displayFallback = usedEnglishFallback ? 'Some text is shown in English (translation not available yet)' : null;
  return out;
}

/**
 * Recovery plans in a display language: [{ id, title, steps[] }] plus what the voice should say.
 * `render` is localizeTurn's renderer (catalog → live translation → English).
 */
export async function renderRecoveryPlans(ids, display, render) {
  const plans = [];
  for (const id of ids.filter((x) => RECOVERY_IDS.includes(x))) {
    const e = recoveryEntryIds(id);
    plans.push({ id, title: await render(e.title), steps: await Promise.all(e.steps.map((s) => render(s))) });
  }
  return { plans, intro: await render('recovery.intro'), moneyGone: await render('recovery.moneyGone') };
}

/** Standalone rendering for POST /api/recovery, with speech in the senior's language. */
export async function localizeRecovery(ids, display, translator, speakIds = ids) {
  const speechLang = toSpeechLanguage(display);
  let usedEnglishFallback = false;
  const live = async (english) => {
    if (!english || !translator || (!isRegional(display) && display !== 'hi')) return null;
    const res = await translator.translate(english, { from: 'en-IN', to: speechLang, mode: 'formal' });
    return res.ok ? res.text : null;
  };
  const render = async (id) => {
    const text = renderEntry(id, display) ?? (await live(renderEntry(id, 'en')));
    if (text != null) return text;
    usedEnglishFallback = true;
    return renderEntry(id, 'en') ?? '';
  };
  const recovery = await renderRecoveryPlans(ids, display, render);
  const say = (r) => [r.intro, ...r.plans.flatMap((p) => p.steps), r.moneyGone].join(' ');
  let speech;
  if (display === 'hi' || display === 'hi-Latn') {
    const dev = await renderRecoveryPlans(speakIds, 'hi', async (id) => renderEntry(id, 'hi') ?? '');
    const hing = await renderRecoveryPlans(speakIds, 'hi-Latn', async (id) => renderEntry(id, 'hi-Latn') ?? '');
    speech = { text: say(dev), lang: 'hi-IN', fallbackText: say(hing) };
  } else {
    const spoken = speakIds === ids ? recovery : await renderRecoveryPlans(speakIds, display, render);
    speech = { text: say(spoken), lang: usedEnglishFallback && isRegional(display) ? 'en-IN' : speechLang };
  }
  return { recovery, speech, replyLanguage: display };
}
