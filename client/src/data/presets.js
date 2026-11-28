/**
 * One-click demo scenarios (headless / muted laptops, any browser). They run through exactly
 * the same /api/analyze + voice pipeline as real speech. Titles come from the i18n files.
 */
export const DEMO_PRESETS = [
  {
    id: 'digital-arrest',
    titleKey: 'demo.s1',
    tag: 'CRITICAL',
    tone: 'crimson',
    text: 'Beta, abhi Mumbai Police se WhatsApp video call aaya hai, bol rahe hain mera Aadhaar illegal parcel mein mila hai aur arrest rokne ke liye 50,000 transfer karo, kya karoon?',
    language: 'hi-IN',
  },
  {
    id: 'upi-qr',
    titleKey: 'demo.s2',
    tag: 'CRITICAL',
    tone: 'crimson',
    text: 'OLX par purana sofa bech raha tha, buyer ne QR code bheja aur bola UPI PIN dalo toh 8,000 rupaye mere account mein aayenge, daal doon kya?',
    language: 'hi-IN',
  },
  {
    id: 'electricity-loss',
    titleKey: 'demo.s3',
    tag: '1930 · 1',
    tone: 'amber',
    text: 'Abhi bijli bill update karne ke chakkar mein mere HDFC account se 18,500 rupaye kat gaye, nahi nahi 18,000 rupaye the, PhonePe se gaya!',
    language: 'hi-IN',
  },
  {
    id: 'follow-up',
    titleKey: 'demo.s4',
    tag: '1930 · 2',
    tone: 'amber',
    text: '10 minute pehle kata tha, aur jis number se call aaya woh 9876543210 tha.',
    language: 'hi-IN',
    continuesSession: true,
  },
];
