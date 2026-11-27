/**
 * One-click demo scenarios for judges (headless / muted laptops, Firefox, no mic).
 * They run through exactly the same /api/analyze + TTS pipeline as real speech.
 */
export const DEMO_PRESETS = [
  {
    id: 'digital-arrest',
    tag: { hi: 'Flow A · CRITICAL', en: 'Flow A · CRITICAL' },
    tone: 'crimson',
    title: { hi: 'Digital Arrest call', en: 'Digital Arrest call' },
    text: 'Beta, abhi Mumbai Police se WhatsApp video call aaya hai, bol rahe hain mera Aadhaar illegal parcel mein mila hai aur arrest rokne ke liye 50,000 transfer karo, kya karoon?',
    language: 'hi-IN',
  },
  {
    id: 'upi-qr',
    tag: { hi: 'Flow A · CRITICAL', en: 'Flow A · CRITICAL' },
    tone: 'crimson',
    title: { hi: 'UPI QR "paise milenge" jaal', en: 'UPI Collect / QR receive trap' },
    text: 'OLX par purana sofa bech raha tha, buyer ne QR code bheja aur bola UPI PIN dalo toh 8,000 rupaye mere account mein aayenge, daal doon kya?',
    language: 'hi-IN',
  },
  {
    id: 'electricity-loss',
    tag: { hi: 'Flow B · Turn 1', en: 'Flow B · Turn 1' },
    tone: 'amber',
    title: { hi: 'Bijli bill — paisa kat gaya (khud sudhaar ke saath)', en: 'Electricity scam — money lost + self-correction' },
    text: 'Abhi bijli bill update karne ke chakkar mein mere HDFC account se 18,500 rupaye kat gaye, nahi nahi 18,000 rupaye the, PhonePe se gaya!',
    language: 'hi-IN',
  },
  {
    id: 'follow-up',
    tag: { hi: 'Flow B · Turn 2', en: 'Flow B · Turn 2' },
    tone: 'amber',
    title: { hi: 'Agle sawaal ka jawab', en: 'Follow-up answer' },
    text: '10 minute pehle kata tha, aur jis number se call aaya woh 9876543210 tha.',
    language: 'hi-IN',
    continuesSession: true,
  },
];
