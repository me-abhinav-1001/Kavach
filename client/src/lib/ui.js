/** Picks the Hindi/Hinglish or English string for the current UI language. */
export const pick = (lang, hi, en) => (String(lang).startsWith('en') ? en : hi);
export const isEnglish = (lang) => String(lang).startsWith('en');

export const formatINR = (amount) =>
  amount === null || amount === undefined ? '' : `₹${Number(amount).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

const IST = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
});
export const formatISTShort = (iso) => (iso ? IST.format(new Date(iso)) : '');

export const cx = (...parts) => parts.filter(Boolean).join(' ');

/** Copies text, falling back to a hidden textarea on non-secure origins (e.g. http://<LAN-IP>:3000). */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy path */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}
