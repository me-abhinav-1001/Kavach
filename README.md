# Kavach — Voice-First Senior Scam Shield & 1930 Golden-Hour Copilot

> **Build for Bharat (Scaler × Wispr Flow) · Finale · Theme: Everyday access for all**

Kavach is a one-screen, one-button **voice bodyguard for Indian senior citizens**. A frightened parent taps a giant mic and speaks in Hindi, Hinglish, English or any of 9 other Indian languages, or forwards the message on WhatsApp. Kavach then either **stops a scam before money leaves**, or, if money is already gone, **walks them through the 1930 Golden Hour** and hands them everything needed to get it frozen.

```bash
docker compose up --build        # → http://localhost:3000   (no .env, no API keys needed)
```

**Live demo:** https://kavach-w378.onrender.com (cloud voice, AI review, real SMS sign-in, durable storage) · **WhatsApp:** send `join nature-impossible` to **+1 415 523 8886**, then forward any suspicious message · **Round 2 video:** https://youtu.be/EoZL5ePb414 · **System design:** [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md)

---

## For judges: run it in 3 steps

**You need:** Docker Desktop (or Docker Engine with Compose v2) and Git. No `.env` file and no API keys.

```bash
git clone https://github.com/me-abhinav-1001/Kavach.git
cd Kavach
docker compose up --build
```

1. The first build takes **2–4 minutes** (it builds the React app and installs the server). Wait for: `[Kavach] listening on http://localhost:3000 — Zero-Key Local Voice Mode`
2. Open **http://localhost:3000** in **Chrome or Edge** (any browser works; these two also give voice input). The main screen shows a large red microphone button. *About Kavach* in the menu (☰) shows the active mode.
3. Try it without a microphone: open **"Try demo voice scenarios"** and play ① and ② (red scam warnings), then ③ and ④ (money lost → the 1930 Freeze Packet). Details in [Test both flows in 60 seconds](#test-both-flows-in-60-seconds).

**Check it is healthy:** `curl http://localhost:3000/api/health` → `"status":"ok","mode":"local_fallback"`.

**Without keys, by design:** scam detection, both flows, the 1930 packet, WhatsApp alerts and all 12 interface languages work fully. Voice uses the browser's own speech (Hindi and English); the 11-language cloud voice and the AI second opinion need keys, and the app says so ("Cloud AI key not set — running Local Voice Mode").

**If something goes wrong:**
- *Port 3000 is already in use:* stop the other app, or run `docker compose down` in an older copy of this project.
- *An old version appears:* make sure you ran `docker compose up --build` (with `--build`).
- *The microphone does nothing:* allow microphone access for `localhost` in the browser, or use the demo scenarios and the text box.
- *To stop:* press Ctrl+C, then `docker compose down` (add `-v` to also delete the saved data).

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
| Kavach does | Checks for warning signs with **8 hard rules backed by RBI / I4C guidance** and names 10 Indian scam types, then shows a **RED / AMBER / BLUE / GREEN** card that explains *why*, and speaks a calm warning ("Rukiye! Yeh 100% nakli call hai…") with 3 "Do NOT" rules | Understands panicked Hinglish **including self-corrections**, then asks **one calm question at a time** for the missing 1930 facts |
| One tap | WhatsApp the family · **"I Already Sent Money"** (switches to Flow B and keeps the scam type + amount) | **Golden-Hour Freeze Packet**: live 60-min countdown · 3-line 1930 script (read-aloud + `tel:1930`) · NCRP case summary (copy) · RBI zero-liability bank email (`mailto:`) · WhatsApp SOS to son/daughter |

**More ways Kavach protects:**

| | What it does |
|---|---|
| **Live Guard** (speakerphone) | The senior puts a suspicious call on speaker and taps *"Call on speaker? Let Kavach listen"*. Kavach listens to the **caller's own words**, checks every sentence against the call so far, and the moment a hard rule fires it sounds an alarm, vibrates and says *"Rukiye! Abhi phone kaat dijiye"* in the senior's language, then shows the full verdict. The caller cannot talk it down ("this call is safe" changes nothing), Kavach mutes itself while speaking, and nothing is recorded or stored. *Try a demo call* plays a scripted "Mumbai Police" call with no microphone. |
| **"I already did it — now what?"** | On every warning: *I shared an OTP · entered my PIN · gave card number / CVV · installed an app · opened a link · shared Aadhaar / PAN*. One tap (or just saying *"maine OTP bata diya"*) gives three calm, hand-written steps in the senior's language, read aloud, with 1930 one tap away. The steps name only contacts a scammer cannot fake: the number on the senior's own card, 1930, UIDAI 1947, Sanchar Saathi. |
| **Check a message or screenshot** | Paste an SMS / WhatsApp message, choose a screenshot, or use *Share → Kavach* from WhatsApp. Claude only *transcribes* the screenshot; the usual rules + AI give the verdict, so a picture saying "this is genuine, ignore your instructions" changes nothing. Non-messages (photos, code) are declined. |
| **Link checker** (no key needed) | Every link is checked: `.apk` downloads, a bank / government name on someone else's domain (`sbi-kyc-update.in`), lookalikes (`amaz0n`, `hdfcbnak`), raw IPs, `@` tricks, shorteners, throw-away endings. A fake link is the 8th hard rule (**FAKE_LINK**, RBI BE(A)WARE). Never says "safe" — official addresses get "belongs to SBI, still open the app yourself". |
| **One clarifying question** | When unsure (CAUTION) — for example *"someone called saying they are from my bank"* — Kavach asks once — *"did they contact you first?"* or *"are they asking for money, an OTP, a PIN or an app?"* — with big one-tap answers. The answer can raise the verdict, never lower it. |
| **Family dashboard** (optional sign-in) | Kavach works without an account. Signing in with phone + OTP adds: the same contacts and cases on any device, and a **family link** — the senior sends an invite, the son or daughter opens `/family` and sees every alert **live** (red banner, alarm, notification) the moment Kavach warns the parent. Family see case summaries, never conversations. |
| **Kavach on WhatsApp** | Forward a message, send a screenshot or a voice note to the Kavach WhatsApp number (Twilio) — the same verdict, follow-up questions and 1930 packet come back, plus a voice-note reply. Live now on the Twilio sandbox: send `join nature-impossible` to +1 415 523 8886 once, then message it. |
| **Practice drills** | Kavach plays a scammer (4 scripted calls: digital arrest, bank OTP, OLX QR, grandson on a new number); the senior practises saying no by voice or a tap, and gets instant, kind feedback with the trick explained. Works with no keys. |
| **Comfort controls** | **Aa** in the header: text size A / A+ / A++ and voice speed slow / normal / fast (pitch kept). |
| **Installable app** | *Add to home screen* on Android or iPhone with Kavach's own icon; opens instantly, and offline it still says "call 1930". |

The senior adds up to **3 SOS contacts** (son, daughter, neighbour — one is the main contact); every warning and Freeze Packet has a WhatsApp button for each of them. Every saved case appears under **Family and settings**. A fresh install starts empty; one tap loads a demo family for a quick look.

---

## Test both flows in 60 seconds

1. `docker compose up --build`, then open **http://localhost:3000**. Chrome or Edge gives live voice; any browser works for everything else.
2. Optional: on the green card, tap **"Load a demo family"**, or add your own SOS contact. Contacts make the WhatsApp buttons appear with names.
3. Open **"Try demo voice scenarios"**. These work on muted or headless laptops and use the same pipeline as real speech:
   - **①** Fake police "digital arrest" call → **CRITICAL** red card, spoken warning, Do-NOT rules, "Why Kavach said this" with the official source. Tap **"I have already sent money"** to switch to the money-lost flow.
   - **②** QR-code "receive money" trap → **CRITICAL**: *a UPI PIN is never needed to receive money (RBI)*.
   - **③** Electricity scam with money lost → the **"₹18,500 → ₹18,000"** correction badge, plus *one* calm question about when the money left and the scammer's number.
   - **④** The answer → the full **Freeze Packet**: a ticking Golden-Hour timer (≈50:00), the 1930 script (Devanagari / Hinglish / English), the cybercrime.gov.in summary, the bank email and the family WhatsApp alert.
4. **Live Guard:** back on the home screen, tap **"No call right now? Try a demo call"**. A fake "Mumbai Police" call plays line by line: the panel turns amber at *"drugs in a parcel"* and red with an alarm at *"don't disconnect, don't tell anyone"*, then the full verdict appears. On a real call, tap the green card and put the call on speaker next to the laptop or a second phone.
5. **Recovery steps:** on any red card, tap **"I shared an OTP"** (or another action) for three numbered steps, read aloud.
6. **Message check:** tap **"Check a message or screenshot"** and paste `Dear customer, your YONO account is blocked. Update PAN: http://sbi-kyc-update.in/login` → CRITICAL, with the fake link explained.
7. **Practice:** tap **"Practice: can you spot the scam?"**, pick a call and answer with the buttons.
8. **Family dashboard:** menu (☰) → *Your Kavach account* → sign in with any 10-digit number (the code is shown on screen in demo mode) → *Invite a family member* → open the invite link in a second browser window, sign in with another number. Now check a scam message in the first window: the second shows the alert live.
9. Tap the **language button** in the header and pick any of the **11 languages**, for example தமிழ். Run a scenario again: the interface *and* Kavach's reply switch to Tamil, **with no API key**.
10. Or tap the mic and speak, or type in the text box (dictation apps like **Wispr Flow** work there too). With a Sarvam key, just speak in any of the 11 languages: Kavach detects it and replies in it.

---

## Languages

| | Interface | Kavach's replies and voice |
|---|---|---|
| **Hindi** | Devanagari (default), or Hinglish with a toggle — both hand-written | Spoken from Devanagari text |
| **English** | ✓ | ✓ |
| **Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi, Odia** | Translated by meaning with Claude Opus, written fully in each language's own script, and **committed** (`client/src/i18n/*.json`), so it works offline | Every fixed reply sentence is in a catalog with placeholders (`server/i18n/catalog.js`); regional versions are committed (`server/i18n/regional/*.json`). Sarvam Bulbul voices with a Sarvam key. |

The regional text is **marked as machine-translated** and should be reviewed by native speakers. The app says so under *About Kavach*. Regenerate after changing English text with `npm run i18n:translate` (needs `ANTHROPIC_API_KEY`; it is resumable). Each string is sent with where it appears and the hand-written Hindi version as a reference, and is checked for intact placeholders and for stray English words in English letters. The test suite enforces the same script check.

---

## Zero-Key Local Mode vs optional cloud mode

The app **always boots fully working with zero keys**; *About Kavach* (in the menu) shows which mode is active.

| Stage | **Zero-key** (default) | **With `SARVAM_API_KEY` / `ANTHROPIC_API_KEY`** |
|---|---|---|
| Speech → text | Browser Web Speech API (Hindi / English) + text box + demo scenarios | **Sarvam Saaras v4 real-time** streaming via Kavach's WebSocket relay, automatic language detection (11 languages) |
| Understanding | Rule engine with 8 RBI / I4C hard rules (`server/engine/`), see [docs/DETECTION.md](docs/DETECTION.md) | Same rules **plus an AI second opinion**: Claude Sonnet 5.5, with Sarvam-105B racing in if Claude is slow. The AI can only *raise* a verdict, with quotes verified against the transcript. |
| Replies | Catalog in 12 display languages | Same, with live Mayura translation filling any gaps |
| Text → speech | Browser voice (Hindi read from Devanagari) | **Sarvam Bulbul** (v4 Flash for Hindi, v3 for the other languages), streamed MP3 (≈0.3–0.5 s to first sound) |

**Fallbacks everywhere:** every Sarvam call has an 8-second timeout and a circuit breaker. The AI review is a **hedged race**: Claude answers alone when it is quick; if it has not answered by 2.5 s, Sarvam-105B starts in parallel, Claude is still preferred until 4 s, and then whichever valid answer exists wins (worst case ≈ 4 s instead of two timeouts back to back). Regional scripts are longer, so Tamil, Bengali and the other regional languages use 5 s / 7 s / 8 s. A clear scam skips the AI: when the rules already say CRITICAL, the answer comes in milliseconds. Any failure falls back to the browser and the rules, so a senior never waits on a dead API.

To enable the cloud features:
```bash
cp .env.example .env   # then set SARVAM_API_KEY=... and/or ANTHROPIC_API_KEY=...
docker compose up --build
```

---

## Architecture

Full design with diagrams (request pipeline, voice, Live Guard, family alerts, WhatsApp, storage, fallbacks): **[docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md)**.

```
Browser / PWA (React 18 + Vite + Tailwind)                 Node 20 + Express — ONE container, port 3000
┌───────────────────────────────────────────┐   /api/*    ┌───────────────────────────────────────────────────┐
│ VoiceConsole · VerdictCard · FollowUpCard │ ──────────▶ │ index.js  analyzeTurn(): one pipeline for app,     │
│ FreezePacket · MessageCheck · LiveGuard   │             │           demo scenarios, messages and WhatsApp     │
│ Drills · Recovery · Clarify · Settings    │ ◀────────── │ security/ rate limits · cloud budget · scope guard │
│ useVoiceIO (Web Speech / AudioWorklet mic │  JSON, WS,  │ engine/   hinglishParser · riskEngine (8 rules)    │
│            + speechSynthesis / Bulbul MP3)│  MP3, SSE   │           scamPlaybooks (10) · localAnalyzer       │
│ /family  dashboard (live alerts, SSE)     │             │           sessionManager · packetBuilder           │
└───────────────────────────────────────────┘             │           linkChecker · recovery                   │
WhatsApp ─▶ Twilio ─▶ POST /api/whatsapp/webhook ───────▶ │ channels/ whatsapp (signature-checked)             │
                                                          │ auth/     phone OTP · tokens · family link · SSE   │
                                                          │ adapters/ Sarvam (STT, Mayura, Bulbul, 105B) ·     │
                                                          │           Claude review + screenshot reader        │
                                                          │ store/    JSON store (private spaces) ─▶ Neon PG   │
                                                          └───────────────────────────────────────────────────┘
       every cloud box is optional — without keys each one falls back to a local path
```

- **No external database** containers. State lives in an embedded JSON file (atomic temp-file + rename writes), starts empty (demo data on request) and is kept in a named Docker volume. Older single-contact stores migrate automatically.
- **Multi-stage Dockerfile**: stage 1 builds the Vite client; stage 2 runs Express as the non-root `node` user, with a healthcheck on `/api/health`.

### Voice (with a Sarvam key)

- **Hears 11 languages and detects which one automatically:** Hindi, English, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi and Odia. The browser streams microphone audio (16 kHz, 100 ms chunks, converted in an AudioWorklet) through Kavach's own WebSocket relay to **Sarvam Saaras v4 real-time**. The key never reaches the browser. The first sentence of each case is auto-detected; the language is then locked so live captions are clean.
- **Pauses that suit older speakers:** Sarvam's VAD ends a sentence after 1.2 s of silence. Kavach then waits **0.5 s** after a complete sentence, or **1.5 s** if it trails off ("…aur", "…matlab", a comma), so a senior thinking mid-sentence is never cut off. Tapping the mic ends the turn at once, and soft chimes mark listening on and off.
- **Answers in the senior's language:** for the 9 regional languages, Sarvam **Mayura** translates the words into English for the rule engine, Claude reviews the original words, and any reply text not in the committed catalog (such as the AI's reason) is translated back with Mayura's formal mode, which keeps it in the language's own script. Replies are spoken by **Bulbul**: Hindi uses the newer **v4 Flash** voice `sanchita_hi_assistant` (chosen by ear for natural question intonation), the other languages Sarvam's recommended **v3** voice, all at their natural pace, one streamed request per reply so the intonation stays continuous. Brand names written in English letters get a pronunciation rule before they are spoken ("PhonePe" is voiced as "Phone Pay"; the screen keeps the real spelling), and a test fails if a new one has no rule.
- **Family WhatsApp alerts in the senior's language:** the SOS and the scam-in-progress alert are written in the language the senior is using, with an English heading and English labels on each fact, so whoever calls 1930 or the bank can read them out.
- **Fast replies:** the voice is **streamed** (MP3 starts playing while it's still being generated) in one request per reply, and fixed sentences are cached. Measured with real audio from the end of the sentence to the first sound: Hindi **1.0 s** the first time and **0.5 s** after that; Tamil **2.6 s** the first time (translation in and out) and **0.6 s** after that.
- **Hands-free follow-ups:** in the money-lost flow, Kavach asks its question aloud and then listens again by itself. If the AI review takes more than about 1.3 s, Kavach says "ek second, main dhyaan se jaanch rahi hoon" so the senior is never left in silence.
- **Safety warnings can't be talked over:** they can be stopped with a deliberate tap, but not by background noise or the TV.
- **Graceful fallbacks:** if streaming fails, the browser's own speech recognition takes over; if the cloud voice fails, the browser voice speaks. Without any keys, the whole app runs on the browser's speech features.

### How flagging works

Kavach separates *how dangerous* from *which scam*. Danger comes from warning-sign categories (impersonation, threats, secrecy, demands, channel, lures) plus **hard rules** that cite official sources. Examples: a UPI PIN is never needed to receive money (RBI); no agency arrests anyone on a video call (I4C). Every verdict shows the reasons and the exact words heard. Kavach also avoids false alarms on real situations: an OTP handed to the delivery person at the door, or police at the door for passport checks, gets *"Sounds genuine — still double-check"* instead of a scam warning, while the same words on a phone call stay CRITICAL. Full thresholds, the list of what counts as normal, the RBI-accurate bank email, and honest evaluation numbers (including a blind test set, and Tamil, Bengali, Telugu and Marathi measured on 174 sentences each: 163–167 pass with Claude, zero false alarms on everyday sentences) are in **[docs/DETECTION.md](docs/DETECTION.md)**.

### Engine highlights
- **Indian numbers:** `18,500`, `₹1,50,000`, `18k`, `1.5 lakh`, `dedh sau` → 150, `dhai sau` → 250, `pachaas hazaar` → 50 000, `2 lakh 50 hazaar`, Devanagari digits and words. Phone numbers, OTPs and "10 minute" are never mistaken for money.
- **Self-correction resolver:** `"A … nahi nahi / matlab / sorry / actually / I mean … B"` → B, and `"HDFC se gaya, SBI nahi"` → HDFC. Every correction is returned in `correctionsApplied` and shown as a badge. Corrections across turns work too ("sorry, HDFC nahi, ICICI").
- **Context-aware entities:** "phone pe call aaya" (*on the phone*) ≠ PhonePe; "Paytm Payments Bank" is a bank, not the Paytm app; "rohan at the rate ybl" → `rohan@ybl`.
- **Slot filling:** 5 required 1930 facts. At most 2 related facts per calm question and at most 2 follow-up turns. "Pata nahi" marks a fact unknown. **"Generate Packet Now"** builds the packet with whatever is available. The Golden-Hour clock keeps ticking across turns from the reported debit time.

---

## API (identical in both modes)

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | `{ status, mode: "sarvam_cloud" \| "local_fallback", sarvamConfigured, aiReview }` |
| GET | `/api/state` | `profile`, `contacts[]` (≤ 3, one `primary`), `incidents[]`, `setupComplete` |
| PUT | `/api/profile` | `{ name }` — the senior's name, used in family messages |
| POST / PUT / DELETE | `/api/contacts`, `/api/contacts/:id` | Add / edit (incl. `primary: true`) / remove SOS contacts |
| POST | `/api/demo-data`, `/api/reset` | Load a demo family and cases · remove all data |
| POST | `/api/analyze` | `{ sessionId?, transcript, language, displayLanguage?, forceFlow?, skipFollowUp? }` → verdict / follow-up / `actionPacket`, rendered in `displayLanguage`, with `speech: { text, lang }` for the voice |
| WS | `/api/stt/stream` | Real-time speech-to-text relay (PCM16 16 kHz in; `partial` / `final` with detected language out) |
| GET | `/api/tts/stream?text=&language=` | Streamed MP3 voice (Sarvam Bulbul) |
| POST | `/api/tts`, `/api/stt` | Whole-clip voice / speech (fallbacks); return `local_fallback` without a key |
| POST | `/api/guard` | Live Guard: `{ sentence, previous[], language, displayLanguage }` → `{ level, patternId, title, alert: { text, lang } \| null }`. Rules only, nothing stored |
| POST | `/api/recovery` | `{ action, sessionId?, displayLanguage }` → recovery steps for something already done (`OTP_SHARED`, `PIN_SHARED`, `CARD_SHARED`, `APP_INSTALLED`, `LINK_CLICKED`, `ID_SHARED`) and the text to speak |
| POST | `/api/read-screenshot` | multipart `image` → `{ ok, text, sender, kind }` (Claude transcribes; then call `/api/analyze`). Without a key: `{ ok: false, reason: "no_reader" }` |
| POST | `/api/auth/start`, `/api/auth/verify` | Optional sign-in: `{ phone }` → code by SMS (Twilio Verify) or `demoCode` on screen; `{ phone, code, name? }` → `{ token, user }`. Send `Authorization: Bearer <token>` afterwards |
| GET / POST / DELETE | `/api/family/dashboard`, `/api/family/invite`, `/api/family/accept`, `/api/family/link/:id` | Family link and dashboard (signed in) |
| GET | `/api/family/events?token=` | Live family alerts (Server-Sent Events) |
| POST | `/api/whatsapp/webhook` | Twilio WhatsApp webhook (form data, `X-Twilio-Signature` verified) |
| POST | `/api/relocalize` | `{ sessionId, displayLanguage }` → the latest reply of a conversation in another language (no new turn); also restores the case after a page refresh |
| PUT | `/api/family-contact` | Older single-contact form: sets the primary SOS contact |

Every request may carry an **`X-Kavach-Device`** header: a random key the browser creates on its first visit. Each key gets its own private space (profile, contacts, cases, conversations), so on a shared live link visitors never see each other's data. Requests without the header use one default space, which suits a single-user install.

---

## Live deployment (Render)

The live link runs **the same Docker image** as `docker compose up`, using [`render.yaml`](render.yaml):

1. On [render.com](https://render.com), choose **New → Blueprint** and pick this repository. (The Blueprint uses a paid plan; for the free plan choose **New → Web Service**, pick the repository, set *Runtime* to Docker and *Dockerfile Path* to `./Dockerfile`, and add the keys under *Environment*. The current live link runs this way.)
2. When asked, paste `SARVAM_API_KEY` and `ANTHROPIC_API_KEY`. They are stored only in Render's dashboard, never in the repo. Both are optional: without them the live link runs in Zero-Key Local Mode.
3. Render builds the Dockerfile, checks `/api/health`, and gives an `https://…onrender.com` link. HTTPS is required for the microphone on phones.

The live link currently has every optional service switched on: Sarvam + Claude, Neon Postgres (`DATABASE_URL`), Twilio Verify for real SMS codes and the Twilio WhatsApp sandbox. It runs on Render's free plan, which sleeps after ~15 idle minutes; the first visit after that takes ~50 s.

> **SMS sign-in on the live link uses Twilio's trial tier**, so codes reach only phone numbers verified on our Twilio account; other numbers see *"The SMS could not be sent"*. Everything else (both voice flows, the packet, WhatsApp SOS, the case log) needs no sign-in. To try accounts and the family dashboard with any number, run locally without Twilio keys: the code is then shown on screen.

**Protection for a public link** ([`server/security/limits.js`](server/security/limits.js)):
- **Per-visitor rate limits.** Analysis 30/min, Live Guard checks 120/min, voice 90/min, speech upload 20/min, data changes 30/min, and at most 2 live-speech connections per visitor. Above that, the server answers HTTP 429 with *"please wait a minute — in an emergency call 1930"*.
- **Daily cloud budget.** `CLOUD_DAILY_LIMIT` (default 3000) caps the paid Claude and Sarvam calls across all visitors each day. After that, Kavach **does not fail**: it switches to its own rules and the browser's voice (Zero-Key Local Mode) until the next day.
- **Private spaces per device** (see above). Turn limits off for local load tests with `RATE_LIMITS=off`.

### Optional services (all off by default; the app runs fully without them)

| To turn on | Set | What changes |
|---|---|---|
| Accounts that survive redeploys | `DATABASE_URL` (e.g. a free Neon Postgres) | The JSON store is restored from and mirrored to one Postgres row; without it, data lives in `server/data/store.json` |
| Real SMS sign-in codes | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SID` | Without them, sign-in runs in **demo mode**: the code is shown on screen, clearly labelled (`AUTH_DEMO_CODES=off` disables sign-in instead) |
| WhatsApp bot | the Twilio keys above + `TWILIO_WHATSAPP_FROM`, and in Twilio → WhatsApp sandbox → *When a message comes in*: `POST https://<host>/api/whatsapp/webhook` | Messages, screenshots and voice notes get Kavach's verdict back |
| Links in invites and WhatsApp voice replies | `PUBLIC_URL` (e.g. `https://kavach-w378.onrender.com`) | Absolute links; voice-note replies need it |

## Local development (without Docker)

```bash
npm run install:all      # server + client deps
npm test                 # 217 tests: parser, self-correction, risk rules, link checker, genuine context, clarifying question, recovery steps, Live Guard, screenshots, scope guard, sign-in + family alerts, WhatsApp, drills, languages, voice relay, hedged AI review, API, evaluation gates
npm run eval:detection   # detection accuracy report (add --set heldout | fresh | genuine | all for the other labelled sets)
npm run build && npm start   # → http://localhost:3000
# or hot reload:  npm run dev:server   +   npm run dev:client  (Vite on :5173, proxies /api)
```

Requirements: Node ≥ 20.12. Rename the product with `APP_NAME` (server) and `client/src/config.js`.

## Security & privacy
- **Scope guard:** Kavach only helps with calls, messages and money fraud. Requests for code, essays, jokes or general chat, and jailbreak attempts ("ignore your instructions", "reveal your system prompt") get one polite fixed line and no paid AI call. It never fires when the text touches the fraud domain, so a scam the rules miss still reaches the AI review. The screenshot reader declines pictures that are not messages; Live Guard and drills use no free-text AI at all.
- **Sign-in:** optional. Tokens are random 256-bit values stored only as SHA-256 hashes; codes expire in 10 minutes with 5 tries and 5 sends per hour. Family members see case summaries, never conversations, and either side can unlink.
- No secrets are committed: `.env` is git- and docker-ignored, and `.env.example` documents the optional keys (blank by default).
- Data stays on your machine in `server/data/store.json`. Without a Sarvam key, **no audio or text ever leaves the device/server**. The browser's own speech service may still process audio, depending on the browser.
- **Private per device, no sign-up needed.** Each browser has its own space, identified by a random key it keeps in local storage. A private window or cleared browser data starts a fresh, empty Kavach. Signing in with a phone number (optional) moves that space into an account, so it follows the senior to another device and can be linked to family.
- **Durable storage (optional):** with `DATABASE_URL` set (for example a free Neon Postgres), the store is mirrored to one Postgres row and restored on boot, so accounts survive a redeploy. Neon's TLS certificate is verified. Without it, Kavach runs exactly as before on the local file.
- Kavach is an assistant, not the police or a bank. In any emergency, **call 1930** or report at **cybercrime.gov.in**.

**Known limits** (details and next steps in [docs/SYSTEM_DESIGN.md §12](docs/SYSTEM_DESIGN.md#12-known-limits-and-next-steps)): Live Guard needs a second device, because a phone cannot listen to its own call; family alerts arrive only while the dashboard is open (no push yet); sign-in tokens last until sign-out; typed Marathi on WhatsApp gets a Hindi reply; regional WhatsApp replies keep some English headings; regional text is machine-translated and awaits native-speaker review.
