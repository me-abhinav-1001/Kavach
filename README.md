# Kavach — Voice-First Senior Scam Shield & 1930 Golden-Hour Copilot

> **Build for Bharat (Scaler × Wispr Flow) · Round 2 · Theme: Everyday access for all**

Kavach is a one-screen, one-button **voice bodyguard for Indian senior citizens**. A frightened parent taps a giant mic and speaks in Hindi, Hinglish or English. Kavach then either **stops a scam before money leaves**, or, if money is already gone, **walks them through the 1930 Golden Hour** and hands them everything needed to get it frozen.

```bash
docker compose up --build        # → http://localhost:3000   (no .env, no API keys needed)
```

---

## The problem

When an Indian senior gets a *"Digital Arrest"* video call from "Mumbai Police", a fake SBI KYC message, or an OLX buyer's QR code, or sees money debited:

1. **Panic plus English-only forms paralyse them.** `cybercrime.gov.in` has 15+ English fields and jargon like "12-digit UTR".
2. **The Golden Hour is lost.** Calling **1930** (CFCFRMS) within ~60 minutes lets banks freeze stolen money across mule accounts, but only if the caller calmly gives **Bank, Amount, Payment Mode, Time, and Scammer Phone/UPI**.
3. **Their children are at work** and miss the call.

## The solution: two voice flows

| | **Flow A: Prevention** (before money leaves) | **Flow B: Golden-Hour Emergency** (after money leaves) |
|---|---|---|
| Trigger | "Call aaya hai… kya karoon?" | "18,500 kat gaye, nahi nahi 18,000 the!" |
| Kavach does | Matches 10 Indian scam playbooks, then shows a **RED / AMBER / GREEN** card and speaks a calm warning ("Rukiye! Yeh 100% nakli call hai…") with 3 "Do NOT" rules | Understands panicked Hinglish **including self-corrections**, then asks **one calm question at a time** for the missing 1930 facts |
| One tap | WhatsApp the family · **"I Already Sent Money"** (switches to Flow B and keeps the scam type + amount) | **Golden-Hour Freeze Packet**: live 60-min countdown · 3-line 1930 script (read-aloud + `tel:1930`) · NCRP case summary (copy) · RBI zero-liability bank email (`mailto:`) · WhatsApp SOS to son/daughter |

Every saved case shows up in the **Family drawer** (seeded with *Rohan (Son)* and 2 past incidents).

---

## Test both flows in 60 seconds

1. `docker compose up --build`, then open **http://localhost:3000** (Chrome/Edge gives live voice; any browser works for the rest).
2. Open **"Try Demo Voice Scenarios"** (works on muted or headless laptops; uses the same pipeline as real speech):
   - **①** Digital Arrest call → **CRITICAL** red card, spoken Hinglish warning, Do-NOT rules. Tap **"Paise pehle hi kat gaye"** to see the escalation into Flow B.
   - **②** UPI QR "receive money" trap → **CRITICAL**: *"Paise lene ke liye kabhi UPI PIN nahi daalna padta."*
   - **③** Electricity scam with money lost → the **"Amount corrected: ₹18,500 → ₹18,000"** badge plus *one* question: *"Paisa kitni der pehle kata, aur scammer ka phone number ya UPI ID kya tha?"*
   - **④** Follow-up answer → full **Freeze Packet** with a ticking timer (≈50:00), 1930 script, NCRP summary, RBI email, WhatsApp SOS.
3. Or tap the mic and say anything. You can also type, or dictate with **Wispr Flow**, in the text box.
4. Tap **हिं / EN** to switch language and the 👥 icon to edit the family contact and see the incident log.

---

## Zero-Key Local Mode vs optional Sarvam Cloud Mode

The app **always boots fully working with zero keys**. The header badge says honestly which mode is active.

| Stage | **Zero-Key Local Mode** (default) | **Sarvam AI Cloud Mode** (when `SARVAM_API_KEY` is set) |
|---|---|---|
| Speech → text | Browser Web Speech API (`hi-IN` / `en-IN`) + text box + demo presets | `MediaRecorder` → `POST /api/stt` → Sarvam **saarika:v2.5** (auto language) |
| Understanding | Deterministic Indian scam + Hinglish engine (`server/engine/`) | Sarvam chat (`sarvam-m`) JSON extraction, **validated by the local engine** |
| Text → speech | `speechSynthesis` (Hindi / Indian-English voice, calm 0.92×) + large captions | `POST /api/tts` → Sarvam **Bulbul** (base64 WAV) |

**Circuit breaker** (`server/adapters/sarvamAdapter.js`): every Sarvam call has an **8-second timeout**. If the key is missing, wrong (401/403), rate-limited (429), slow or down, that request is silently answered by Local Mode. Repeated failures pause cloud calls (60 s, or 10 min for a bad key), so a senior never waits on a dead API.

**No hallucinated verdicts.** The cloud model can only *fill gaps* with facts that validate: phone, UPI and UTR values must literally appear in the transcript, and banks and channels must be known. A cloud scam label is accepted only when the local engine already sees evidence for that playbook, and **CRITICAL can only come from local scoring**.

To enable cloud mode:
```bash
cp .env.example .env   # then set SARVAM_API_KEY=...
docker compose up --build
```

---

## Architecture

```
Browser (React 18 + Vite + Tailwind, mobile-first)          Node 20 + Express, single container, port 3000
┌──────────────────────────────────────────┐     /api/*     ┌──────────────────────────────────────────────┐
│ VoiceConsole  (112px mic, waveform, text)│ ─────────────▶ │ index.js     routes + static client/dist     │
│ useVoiceIO    (Web Speech / MediaRecorder│                │ engine/                                      │
│               + speechSynthesis / Bulbul)│                │  hinglishParser  numbers, self-corrections,  │
│ VerdictCard   Flow A  RED/AMBER/GREEN    │                │                  bank/UPI/time/UTR entities  │
│ FollowUpCard  Flow B  slot pills + 1 Q   │ ◀───────────── │  scamPlaybooks   10 weighted bilingual sigs  │
│ FreezePacket  timer · 1930 · NCRP · RBI  │   JSON (one    │  localAnalyzer   intent + risk + cloud guard │
│ DemoPresets · FamilyDrawer · HeaderBar   │   contract)    │  sessionManager  multi-turn slot filling     │
└──────────────────────────────────────────┘                │  packetBuilder   1930 / NCRP / RBI / wa.me   │
                                                            │ adapters/sarvamAdapter  STT·LLM·TTS+breaker  │
                                                            │ store/db.js   server/data/store.json (atomic)│
                                                            └──────────────────────────────────────────────┘
```

- **No external database** containers. State lives in an embedded JSON file (atomic temp-file + rename writes), auto-seeded on first boot and kept in a named Docker volume.
- **Multi-stage Dockerfile**: stage 1 builds the Vite client; stage 2 runs Express as the non-root `node` user, with a healthcheck on `/api/health`.

### Engine highlights
- **Indian numbers:** `18,500`, `₹1,50,000`, `18k`, `1.5 lakh`, `dedh sau` → 150, `dhai sau` → 250, `pachaas hazaar` → 50 000, `2 lakh 50 hazaar`, Devanagari digits and words. Phone numbers, OTPs and "10 minute" are never mistaken for money.
- **Self-correction resolver:** `"A … nahi nahi / matlab / sorry / actually / I mean … B"` → B, and `"HDFC se gaya, SBI nahi"` → HDFC. Every correction is returned in `correctionsApplied` and shown as a badge. Corrections across turns work too ("sorry, HDFC nahi, ICICI").
- **Context-aware entities:** "phone pe call aaya" (*on the phone*) ≠ PhonePe; "Paytm Payments Bank" is a bank, not the Paytm app; "rohan at the rate ybl" → `rohan@ybl`.
- **Slot filling:** 5 required 1930 facts. At most 2 related facts per calm question and at most 2 follow-up turns. "Pata nahi" marks a fact unknown. **"Generate Packet Now"** builds the packet with whatever is available. The Golden-Hour clock keeps ticking across turns from the reported debit time.

---

## API (identical in both modes)

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | `{ status: "ok", mode: "sarvam_cloud" \| "local_fallback", sarvamConfigured }` |
| GET | `/api/state` | `familyContact` + recent `incidents[]` |
| PUT | `/api/family-contact` | `{ name, relation, phone }` (validated, normalised to `91XXXXXXXXXX`) |
| POST | `/api/analyze` | `{ sessionId?, transcript, language, forceFlow?, skipFollowUp? }` → verdict / follow-up / `actionPacket` |
| POST | `/api/stt` | multipart `audio` + `language` → Sarvam transcript, or `200 { mode: "local_fallback" }` |
| POST | `/api/tts` | `{ text, language }` → `{ mode, audioBase64 }` (`null` in local mode → browser voice) |

---

## Local development (without Docker)

```bash
npm run install:all      # server + client deps
npm test                 # 74 tests: parser, self-correction, 10 playbooks, Flows A/B, escalation, API, circuit breaker
npm run build && npm start   # → http://localhost:3000
# or hot reload:  npm run dev:server   +   npm run dev:client  (Vite on :5173, proxies /api)
```

Requirements: Node ≥ 20.12. Rename the product with `APP_NAME` (server) and `client/src/config.js`.

## Security & privacy
- No secrets are committed: `.env` is git- and docker-ignored, and `.env.example` documents the only optional key.
- Data stays on your machine in `server/data/store.json`. Without a Sarvam key, **no audio or text ever leaves the device/server**. The browser's own speech service may still process audio, depending on the browser.
- Kavach is an assistant, not the police or a bank. In any emergency, **call 1930** or report at **cybercrime.gov.in**.
