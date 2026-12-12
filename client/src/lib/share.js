/**
 * Share → Kavach (installed app). The service worker receives the shared text / screenshot,
 * keeps it in a private cache for a moment and opens /?shared=1; this reads it once and clears it.
 */
const CACHE = 'kavach-share';

export async function readSharedItem() {
  if (new URLSearchParams(window.location.search).get('shared') !== '1' || !('caches' in window)) return null;
  window.history.replaceState(null, '', '/');
  try {
    const cache = await caches.open(CACHE);
    const meta = await cache.match('/shared/meta');
    if (!meta) return null;
    const { text = '', url = '', title = '', hasImage = false } = await meta.json();
    const imgRes = hasImage ? await cache.match('/shared/image') : null;
    const blob = imgRes ? await imgRes.blob() : null;
    await caches.delete(CACHE);
    const image = blob ? new File([blob], 'shared.png', { type: blob.type || 'image/png' }) : null;
    const joined = [title, text, url].filter(Boolean).join('\n').trim();
    return image || joined ? { text: joined, image } : null;
  } catch {
    return null;
  }
}
