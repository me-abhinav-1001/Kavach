/**
 * The WhatsApp messages Kavach pre-fills for the family, in the senior's display language.
 *
 * The family member who receives it may have to read the facts out to the 1930 helpline or a
 * bank, so every message starts with an English heading and each fact is labelled in English
 * too ("रकम / Amount: ₹18,000"). Values (amounts, bank names, numbers, UTR) are never translated.
 * In English, the message is English only.
 *
 * The packet builder stores the facts as `message` data; this module turns them into text.
 */
import { renderEntry } from './catalog.js';
import { formatIST } from '../engine/packetBuilder.js';
import { formatINR } from '../engine/hinglishParser.js';

const SOS_HEADING = '🚨 KAVACH SOS — Cyber fraud, money lost';
const ALERT_HEADING = '⚠️ KAVACH ALERT — Scam call or message in progress';

/**
 * @param {object} msg       facts from packetBuilder (`kind: 'sos' | 'alert'`)
 * @param {string} display   'en' | 'hi' | 'hi-Latn' | 'ta' | …
 * @param {(id: string, vars?: object) => Promise<string>} render  catalog → live translation → English
 */
export async function renderFamilyMessage(msg, display, render) {
  const english = display === 'en';
  const en = (id, vars) => renderEntry(id, 'en', vars) ?? '';
  const local = (id, vars) => (english ? Promise.resolve(en(id, vars)) : render(id, vars));
  const titleLocal = msg.scamId ? (await local(`title.${msg.scamId}`)) || msg.scamTitle : msg.scamTitle;
  const titleEn = (msg.scamId && en(`title.${msg.scamId}`)) || msg.scamTitle;

  /** "• रकम / Amount: ₹18,000" — the English label is left out when it would repeat. */
  const fact = async (key, value) => {
    const l = await local(`sos.label.${key}`);
    const e = en(`sos.label.${key}`);
    return `• ${english || l === e ? e : `${l} / ${e}`}: ${value}`;
  };
  const unknownValue = async (id) => (english ? en(id) : `${await local(id)} / ${en(id)}`);
  const typeValue = english || titleLocal === titleEn ? titleEn : `${titleLocal} (${titleEn})`;

  if (msg.kind === 'alert') {
    const time = formatIST(msg.at);
    const body = msg.seniorName
      ? await local('alert.body', { name: msg.seniorName, title: titleLocal, time })
      : await local('alert.bodyNoName', { title: titleLocal, time });
    return [
      ALERT_HEADING,
      ...(english ? [] : [`⚠️ ${await local('alert.title')}`]),
      '',
      body,
      msg.amount ? await local('alert.asked', { amount: formatINR(msg.amount) }) : await local('alert.stopped'),
      await local('alert.callThem'),
      await local('alert.if1930'),
      '',
      await fact('type', typeValue),
    ].join('\n');
  }

  let when;
  if (!msg.incidentAt) when = await unknownValue('sos.recently');
  else {
    const ago = msg.minutesAgo != null && msg.minutesAgo <= 2 ? await local('sos.justNow') : msg.minutesAgo != null ? await local('sos.minutesAgo', { minutes: msg.minutesAgo }) : null;
    when = `${formatIST(msg.incidentAt)}${ago ? ` (${ago})` : ''}`;
  }
  return [
    SOS_HEADING,
    ...(english ? [] : [`🚨 ${await local('sos.title')}`]),
    msg.seniorName ? await local('sos.lost', { name: msg.seniorName }) : await local('sos.lostNoName'),
    '',
    await fact('amount', msg.amount ? formatINR(msg.amount) : await unknownValue('sos.unknown')),
    await fact('bank', msg.bank ?? (await unknownValue('sos.unknown'))),
    await fact('mode', msg.channel ?? (await unknownValue('sos.unknown'))),
    await fact('time', when),
    await fact('suspect', msg.suspect ?? (await unknownValue('sos.unknown'))),
    await fact('utr', msg.utr ?? (await unknownValue('sos.notYet'))),
    await fact('type', typeValue),
    await fact('ends', formatIST(msg.goldenHourEndsAt)),
    '',
    `✅ ${english ? en('sos.todo') : `${await local('sos.todo')} / ${en('sos.todo')}`}`,
    `1) ${await local('sos.step1')}`,
    `2) ${await local('sos.step2')}`,
    `3) ${await local('sos.step3')}`,
    `4) ${await local('sos.step4')}`,
  ].join('\n');
}

/** Same link, new text: swaps the `text` parameter of a wa.me URL. */
export function withWhatsAppText(url, text) {
  if (!url) return url;
  const base = url.split('?')[0];
  return `${base}?text=${encodeURIComponent(text)}`;
}
