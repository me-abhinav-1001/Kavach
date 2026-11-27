# Kavach — Voice-First Senior Scam Shield & 1930 Golden-Hour Copilot
> **Claude Code Master Context & Initial Build Prompt**  
> **Hackathon:** Build for Bharat (Scaler × Wispr Flow) — Round 2 Prototype  
> **Theme:** Everyday access for all  
> **Deadline:** Monday, Nov 30, 2026 (11:59 PM IST)  
> *(Working Name: **Kavach** — easily configurable via a single app constant)*

---

## 1. Mission & Product Summary

You are building **Kavach**, a mobile-first, vernacular **voice-first digital bodyguard for Indian senior citizens**.

### The Real-World Problem
When an Indian parent or grandparent receives a terrifying scam call (e.g., *"Digital Arrest" by fake Mumbai Police/CBI*, fake SBI KYC expiry, fake electricity disconnection, or a UPI Collect Request trick) or realizes money was just debited from their bank account:
1. **Panic + English interfaces paralyze them.** They cannot fill out the 15-field English form on `cybercrime.gov.in` or decode banking jargon like "12-digit UTR number."
2. **The Golden Hour is lost.** Calling India's official 24×7 National Cyber Crime Helpline (**1930** / CFCFRMS) within the first 60 minutes allows banks to freeze stolen money across mule accounts—but only if the victim provides 5 specific facts calmly: **Bank Name, Exact Amount, Payment Mode, Time Elapsed, and Scammer's Phone/UPI ID (plus UTR if available)**.
3. **Children miss calls at work.** Seniors freeze, cry, and lose life savings before anyone can intervene.

### The Core Voice-First Solution
One zero-clutter screen with **one giant microphone button** (*"Darr lag raha hai? Bas bol do"* / *"Feeling unsure? Just speak"*). The senior speaks naturally in Hindi, Hinglish, or English (with optional regional language support), and Kavach handles two critical flows end-to-end:
* **Flow A — Prevention Mode (Before Money Leaves):** Detects active Indian scam playbooks in seconds, flips to a high-contrast RED/AMBER/GREEN alert card, speaks back slow, reassuring mother-tongue instructions (*"Rukiye! Yeh 100% nakli call hai..."*), lists 3 simple "Do NOT" rules, and offers 1-tap **Alert Family on WhatsApp** (`wa.me`) or **"I Already Sent Money"** (seamless handoff to Flow B).
* **Flow B — Golden-Hour Emergency Mode (After Money Leaves):** Calms the user down, parses panicked Hinglish speech **including mid-sentence self-corrections** (e.g., *"18,500 kat gaye, nahi nahi 18,000 the"* -> `₹18,000`), runs a **1-question-at-a-time spoken slot-filling loop** to collect missing 1930 facts, and instantly generates a **Golden-Hour Freeze Packet**:
  1. Live 60-minute Golden-Hour urgency timer.
  2. **Exact 3-line 1930 Call Script** (large readable text + Read Aloud button + `tel:1930` action).
  3. Structured **NCRP (`cybercrime.gov.in`) Case Summary** (one-tap copy).
  4. Formal **RBI Zero-Liability Bank Dispute Email Draft** (copy + `mailto:` link).
  5. **Instant Family SOS WhatsApp Alert** (`wa.me` link pre-filled with the full structured incident report so the son/daughter can file immediately from work).

---

## 2. Non-Negotiable Hackathon Compliance Gates

**Violating any of these rules results in automatic disqualification during automated judging:**

1. **Mandatory `docker-compose.yml`:** The entire app MUST start cleanly with a single command (`docker compose up --build` or `docker compose up`) and serve the working web application on **port `3000`**.
2. **Zero-Key Boot Requirement (CRITICAL):** Judges will clone the public GitHub repo and run it **with NO `.env` file and NO API keys**.
   * The app MUST boot straight into its working main screen without crashing or blocking on missing keys.
   * All core flows (Flow A Prevention, Flow B Golden-Hour Multi-Turn Intake, 1930 Freeze Packet, Family WhatsApp SOS, Incident Log) MUST work 100% end-to-end in **Zero-Key Local Mode**.
   * Display a clean, honest status indicator when cloud keys are absent (e.g., *"Local Voice Mode — Cloud AI key not set"*).
3. **Single-Container Simplicity:** Do NOT add external database containers (no Postgres, Redis, or MongoDB) that can cause startup race conditions. Use one Node.js container serving both the built React frontend and Express API with an embedded JSON file store (`data/store.json`).
4. **Original Code Depth:** Write clean, modular, original domain logic (Indian scam signature engine, Hinglish self-correction parser, slot-filling state machine, 1930 packet builder, accessible voice UI) well over 300+ lines of genuine application code—no thin starter templates.
5. **Zero Committed Secrets:** Include `.env.example` documenting optional keys (`SARVAM_API_KEY`), and ensure `.env` is in `.gitignore`.

---

## 3. System Architecture & Tech Stack

### Tech Stack
* **Frontend:** React 18 + Vite + Tailwind CSS + Lucide Icons (Mobile-first, high-contrast senior accessibility).
* **Backend:** Node.js (v20 LTS) + Express.js (serves static Vite `dist/` + `/api/*` routes on port `3000`).
* **Persistence:** Lightweight local JSON store (`server/data/store.json`) auto-seeded on first boot with a realistic family emergency contact (*"Rohan (Son)"*) and 2 sample resolved incidents.
* **Voice & AI Pipeline (Dual-Mode with Automatic Circuit Breaker):**
  * **Default — Zero-Key Local Mode:**
    * STT: Browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition` with `hi-IN` & `en-IN` support) + **Collapsible "Test Voice Scenarios" Presets** (so judges on headless/muted laptops or Firefox can test every voice scenario in one click).
    * NLU / Reasoning: Custom **Deterministic Indian Scam & Hinglish Extraction Engine** (Node.js backend).
    * TTS: Browser `window.speechSynthesis` (selecting Hindi/Indian English voices at a calm `0.92x` rate) paired with large live captions.
  * **Optional Upgrade — Sarvam AI Cloud Mode (Auto-enabled when `SARVAM_API_KEY` is present in env):**
    * STT: Audio blob recorded via `MediaRecorder` -> `POST /api/stt` -> Sarvam AI Speech-to-Text (`saarika:v2.5` or `saaras:v3` / auto language detect).
    * NLU / Reasoning: `POST /api/analyze` -> Sarvam Chat Completion returning the exact shared JSON schema (merged/validated with deterministic safety checks so scam verdicts never hallucinate).
    * TTS: `POST /api/tts` -> Sarvam Bulbul TTS returning base64 audio played natively in the browser.
    * **Circuit Breaker:** If `SARVAM_API_KEY` is missing, invalid, rate-limited (`429`), or times out (`> 8s`), automatically fall back to Local Mode per-request without ever failing the user.

### Target Repository Structure
```text
kavach/
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── .gitignore
├── package.json                  # Root scripts & workspaces or unified build
├── README.md                     # Clear setup, docker compose up, architecture & fallback docs
├── server/
│   ├── index.js                  # Express app (:3000), static frontend serving, API routes
│   ├── config.js                 # Reads env vars, exposes cloud/local mode status
│   ├── engine/
│   │   ├── scamPlaybooks.js      # 10 Indian scam signatures, keywords, weights, Hindi/En advice
│   │   ├── hinglishParser.js     # Indian numbers, mid-sentence self-corrections, entity extractors
│   │   ├── localAnalyzer.js      # Deterministic Prevention vs Emergency classifier & scorer
│   │   ├── sessionManager.js     # Multi-turn slot-filling state machine (1 calm Q at a time)
│   │   └── packetBuilder.js      # 1930 script, NCRP summary, RBI dispute email, wa.me SOS URL
│   ├── adapters/
│   │   └── sarvamAdapter.js      # Optional Sarvam STT / LLM / Bulbul TTS + circuit breaker
│   ├── store/
│   │   └── db.js                 # Embedded JSON store (profile, family contact, incident history)
│   └── tests/
│       └── engine.test.js        # Automated Node test suite for parser, self-correction & flows
└── client/
    ├── index.html
    ├── vite.config.js
    ├── tailwind.config.js
    └── src/
        ├── App.jsx
        ├── hooks/
        │   └── useVoiceIO.js     # Manages Web Speech API, MediaRecorder, and TTS playback
        ├── components/
        │   ├── HeaderBar.jsx     # App branding, Mode Badge (Local vs Sarvam), Language toggle
        │   ├── VoiceConsole.jsx  # Giant 112px Mic Button, live waveform, calm Hindi/En prompts
        │   ├── DemoPresets.jsx   # Collapsible 1-click realistic test scripts for judges
        │   ├── VerdictCard.jsx   # Flow A: RED/AMBER/GREEN shield, Do-NOT rules, Family SOS, Escalate
        │   ├── FollowUpCard.jsx  # Flow B (Mid-intake): Shows extracted pills + 1 calm question
        │   ├── FreezePacket.jsx  # Flow B (Complete): Golden-Hour timer, 1930 script, RBI email, WhatsApp
        │   └── FamilyDrawer.jsx  # Configure Son/Daughter emergency WhatsApp + view saved incidents
        └── data/
            └── presets.js        # Realistic panicked Hinglish/English voice demo utterances
```

---

## 4. Detailed Feature & Engine Specifications

### 4.1 Senior-First UX Principles
* **High Contrast & Big Targets:** Minimum body font `18px`, primary headings `24px–30px`, primary mic button `112px × 112px` with clear pulsing ring while listening.
* **Zero Jargon on Main Screen:** Primary CTA reads `"Darr lag raha hai? Bas bol do"` with English subtitle `"Tap & Speak in Hindi, Hinglish, or English"`.
* **Calm Visual Hierarchy:** Warm reassuring neutral background (`#F8FAFC` / `#FFFDF9`), switching to unmistakable high-contrast crimson (`#B91C1C`) only on confirmed `CRITICAL` scams, amber (`#B45309`) on `HIGH` / suspicious, and emerald (`#047857`) on `SAFE`.
* **Always Provide Audio + Text:** Every spoken reply is simultaneously rendered in large, scannable text with a **"Sunne ke liye dabayein / Play Audio Again"** button.
* **Judge-Friendly Demo Presets:** Include a clean, subtle toggle (`"Try Demo Voice Scenarios"`) with 4 realistic 1-click scenarios that run through the exact same `/api/analyze` + TTS pipeline:
  1. *Digital Arrest Call (Flow A — CRITICAL)*: `"Beta, abhi Mumbai Police se WhatsApp video call aaya hai, bol rahe hain mera Aadhaar illegal parcel mein mila hai aur arrest rokne ke liye 50,000 transfer karo, kya karoon?"`
  2. *UPI Collect / QR Receive Trap (Flow A — CRITICAL)*: `"OLX par purana sofa bech raha tha, buyer ne QR code bheja aur bola UPI PIN dalo toh 8,000 rupaye mere account mein aayenge, daal doon kya?"`
  3. *Electricity Scam — Money Already Lost + Self-Correction (Flow B — Turn 1)*: `"Abhi bijli bill update karne ke chakkar mein mere HDFC account se 18,500 rupaye kat gaye, nahi nahi 18,000 rupaye the, PhonePe se gaya!"`
  4. *Follow-Up Answer (Flow B — Turn 2)*: `"10 minute pehle kata tha, aur jis number se call aaya woh 9876543210 tha."`

### 4.2 Local Deterministic Engine (`server/engine/`)

#### A. 10 Indian Scam Playbooks (`scamPlaybooks.js`)
Each playbook defines weighted Hinglish/Hindi/English triggers, risk level, localized spoken warning (Hindi/Hinglish + English), and 3 concrete **"Do NOT"** rules:
1. `DIGITAL_ARREST` — CBI, Mumbai Police, TRAI, customs, WhatsApp video call, Aadhaar parcel, arrest warrant, verification transfer.
2. `KYC_FRAUD` — SBI/HDFC/ICICI/bank KYC expired, account block tonight, PAN update link, OTP share.
3. `ELECTRICITY_SCAM` — bijli bill, electricity cut tonight, meter disconnect, update bill APK/link.
4. `UPI_COLLECT_QR` — QR code to *receive* money, enter UPI PIN to get payment, OLX/army officer buyer, collect request.
5. `APK_SCREEN_SHARE` — AnyDesk, TeamViewer, QuickSupport, RustDesk, install `.apk` file from WhatsApp.
6. `COURIER_PARCEL` — FedEx, DHL, drugs/passport found in parcel, customs clearance fee.
7. `RELATIVE_VOICE_CLONE` — son/daughter/relative in hospital or accident, urgent transfer to unknown friend's UPI, don't tell anyone.
8. `JOB_TASK_SCAM` — Telegram/WhatsApp YouTube like task, prepaid task deposit, double money investment.
9. `LOTTERY_CASHBACK` — KBC lottery, scratch card, processing fee to claim prize/cashback.
10. `TAX_REFUND_FRAUD` — Income tax refund link, click to claim pending refund.

#### B. Hinglish Parser & Mid-Sentence Self-Correction (`hinglishParser.js`)
Must reliably handle messy, panicked speech:
* **Indian Number Normalization:** Parse commas (`18,500`), shorthand (`18k`, `50k`), and Hinglish words (`sau`, `hazaar`, `lakh`, `dedh sau` -> 150, `dhai sau` -> 250, `pachaas hazaar` -> 50000, `atharah hazaar` -> 18000, `paanch hazaar` -> 5000).
* **Self-Correction Resolver (Showcase Feature):** Detect correction markers (`nahi`, `nahi nahi`, `matlab`, `sorry`, `actually`, `galti se`, `corrected`). When a user says `"18,500 kat gaye, nahi nahi 18,000 the"` or `"SBI nahi HDFC se"`, discard the superseded value, capture the final value (`18000`, `HDFC Bank`), AND return a `correctionsApplied` array (e.g., `["Amount corrected: ₹18,500 → ₹18,000"]`) so the UI can display a subtle badge proving voice self-correction worked!
* **Entity Extraction:**
  * `bank`: SBI, HDFC, ICICI, Axis, PNB, Kotak, Canara, Bank of Baroda, Union Bank, Yes Bank, Paytm Payments Bank, Post Office/IPPB.
  * `channel`: PhonePe, Google Pay / GPay, Paytm, BHIM, UPI, Net Banking, Debit Card, Credit Card, ATM.
  * `suspectContact`: 10-digit Indian mobile numbers (`[6-9]\d{9}`), masked/spaced phone numbers, or UPI IDs (`[a-zA-Z0-9._-]+@[a-zA-Z]+`).
  * `timeElapsed`: `"10 minute pehle"`, `"abhi"`, `"half an hour ago"`, `"2 ghante pehle"`, `"kal raat"`, etc., normalized into `minutesAgo` (used to calculate remaining Golden-Hour countdown!).
  * `utr`: 12-digit UTR / reference number if mentioned.

#### C. Intent Classification (`localAnalyzer.js`)
* Distinguish **`emergency_loss`** (past-tense loss indicators: *kat gaye, chala gaya, bhej diya, debited, deducted, transferred, loot liya, paisa gaya, fraud ho gaya*) vs. **`prevention`** (active call/message/question indicators: *call aaya, message aaya, bol rahe hain, kya karoon, daal doon kya, sach hai kya*).
* Always allow a 1-tap button on the Prevention card (`"Paise pehle hi kat gaye / I Already Sent Money"`) to pivot the current session directly into `emergency_loss` while preserving detected scam type and amount!

#### D. Multi-Turn Slot-Filling State Machine (`sessionManager.js`)
For `emergency_loss` sessions:
* Required 1930 slots: `amount`, `bank`, `channel`, `timeElapsed`, `suspectContact`. (Optional bonus slot: `utr`).
* Maintain in-memory + persisted session state keyed by `sessionId`.
* Merge newly extracted entities across turns without overwriting already-confirmed slots unless the user explicitly corrects them.
* **Rule of One Calm Question:** If critical slots are missing (and user has not clicked *"Generate Packet Now with Available Info"*), set `needsFollowUp: true` and ask for **at most 2 closely related missing slots** in a single calm, reassuring sentence in the user's language (e.g., *"Ghabraiye mat, hum abhi freeze request banayenge. Paisa kitni der pehle kata, aur scammer ka phone number ya UPI ID kya tha?"*).
* Once critical slots are filled (or after max 2 follow-up turns / user skips), set `needsFollowUp: false` and invoke `packetBuilder.js`.

#### E. Golden-Hour Action Packet Builder (`packetBuilder.js`)
Generates 4 concrete, verifiable artifacts:
1. **`call1930Script`:** Clean 3-sentence script (both Hindi/Hinglish and English) containing exact extracted Amount, Bank, Channel, Time, and Suspect Number/UPI so a trembling senior can simply read it aloud to the 1930 operator.
2. **`ncrpSummary`:** Structured key-value summary matching `cybercrime.gov.in` fields (Incident Category, Financial Loss INR, Victim Bank, Payment Mode, Time of Fraud, Suspect Contact/UPI, UTR Status, Action Requested: CFCFRMS Lien/Freeze).
3. **`bankDisputeDraft`:** Formal RBI Zero-Liability Circular (`DBR.No.Leg.BC.78/09.07.005/2017-18`) unauthorized-transaction dispute email subject + body ready for `mailto:` or copy.
4. **`familyWhatsAppUrl` & `familyWhatsAppText`:** Complete `https://wa.me/<familyPhone>?text=...` deep link sending the structured alert + 1930 checklist directly to the saved emergency contact (Son/Daughter).

---

## 5. Shared API Contract (`server/index.js`)

Lock these exact endpoints so the frontend works identically in Local Mode and Sarvam Cloud Mode:

* `GET /api/health` → `{ status: "ok", mode: "sarvam_cloud" | "local_fallback", sarvamConfigured: boolean }`
* `GET /api/state` → Returns saved `familyContact` (`{ name, relation, phone }`) and `incidents[]` (recent saved cases).
* `PUT /api/family-contact` → Updates emergency contact in `server/data/store.json`.
* `POST /api/stt` → Accepts multipart audio (`audio/webm` or `audio/wav`) + `language`. If `SARVAM_API_KEY` exists, calls Sarvam STT; otherwise returns `{ mode: "local_fallback", message: "SARVAM_API_KEY not set — use browser Web Speech API" }` with HTTP `200` (graceful, never crashes).
* `POST /api/tts` → Accepts `{ text, language }`. If `SARVAM_API_KEY` exists, calls Sarvam Bulbul TTS and returns `{ mode: "sarvam_cloud", audioBase64 }`; otherwise returns `{ mode: "local_fallback", audioBase64: null }` so frontend seamlessly uses `window.speechSynthesis`.
* `POST /api/analyze` → Accepts:
  ```json
  {
    "sessionId": "optional-uuid",
    "transcript": "User spoken text",
    "language": "hi-IN",
    "forceFlow": null,
    "skipFollowUp": false
  }
  ```
  Returns:
  ```json
  {
    "sessionId": "uuid",
    "engineMode": "local_fallback | sarvam_cloud",
    "fallbackNotice": "Cloud AI key not set — running Local Voice Mode",
    "detectedLanguage": "hi-IN",
    "flow": "prevention | emergency_loss",
    "riskLevel": "CRITICAL | HIGH | SAFE",
    "scamPattern": "DIGITAL_ARREST",
    "scamTitle": "Digital Arrest Fraud",
    "correctionsApplied": ["Amount corrected: ₹18,500 → ₹18,000"],
    "extractedSlots": {
      "amount": 18000,
      "bank": "HDFC Bank",
      "channel": "PhonePe / UPI",
      "timeElapsed": "10 minutes ago",
      "minutesAgo": 10,
      "suspectContact": "9876543210",
      "utr": null
    },
    "missingSlots": [],
    "needsFollowUp": false,
    "spokenReply": "Rukiye! Yeh 100% nakli call hai...",
    "spokenReplyEnglish": "Stop! This is a 100% fake call...",
    "doNotRules": [
      "Do NOT stay on video call or share Aadhaar/OTP",
      "Do NOT transfer money for 'police verification'",
      "Hang up immediately and call your family"
    ],
    "actionPacket": {
      "goldenHourRemainingMinutes": 50,
      "call1930Script": "...",
      "ncrpSummary": "...",
      "bankDisputeSubject": "...",
      "bankDisputeBody": "...",
      "familyWhatsAppText": "...",
      "familyWhatsAppUrl": "https://wa.me/919876543210?text=..."
    }
  }
  ```

---

## 6. Phased Build Instructions for Claude Code

Please execute this build cleanly in **4 verified phases**. After completing each phase, run the checks listed before moving to the next phase.

### Phase 1: Repository Scaffold & Docker Foundation
1. Initialize the repo structure (`server/`, `client/`, root `package.json`, `Dockerfile`, `docker-compose.yml`, `.env.example`, `.gitignore`, `README.md`).
2. Write a multi-stage `Dockerfile` (builds React/Vite client in stage 1, runs Express server serving `client/dist` on port `3000` in stage 2) and a clean `docker-compose.yml` mapping `3000:3000` with optional env passthrough (`SARVAM_API_KEY=${SARVAM_API_KEY:-}`).
3. Verify `/api/health` responds `200 OK`.

### Phase 2: Local Intelligence Engine, State Machine & Tests
1. Implement `scamPlaybooks.js` (all 10 Indian scams with bilingual Hindi/Hinglish + English responses), `hinglishParser.js` (Indian numbers, mid-sentence self-corrections, entity extraction), `localAnalyzer.js`, `sessionManager.js`, `packetBuilder.js`, and `db.js` (pre-seeded with emergency contact `"Rohan (Son)"` and 2 sample incidents).
2. Write comprehensive unit tests in `server/tests/engine.test.js` covering:
   * Digital Arrest detection (Flow A)
   * UPI Collect / QR Receive trap detection (Flow A)
   * Electricity scam with money lost + self-correction `"18,500 nahi nahi 18,000"` (Flow B Turn 1)
   * Multi-turn follow-up completion with time & suspect number (Flow B Turn 2) -> full 1930 packet & `wa.me` URL
   * Escalation from Flow A to Flow B
3. Run the test suite and ensure 100% pass.

### Phase 3: Senior-Accessible Voice-First Frontend
1. Build the mobile-first React + Tailwind UI (`VoiceConsole`, `VerdictCard`, `FollowUpCard`, `FreezePacket`, `DemoPresets`, `FamilyDrawer`, `HeaderBar`) and `useVoiceIO.js` hook.
2. Ensure Web Speech API (`hi-IN` / `en-IN`) works smoothly in Chrome/Edge, with graceful fallback messaging + 1-click Demo Presets and an optional text-input box (also great for Wispr Flow dictation!) if mic permissions are unavailable.
3. Ensure `FreezePacket` displays a live ticking Golden-Hour countdown timer, 1-tap Copy buttons (with visual "Copied!" confirmation), 1-tap `tel:1930`, 1-tap `mailto:` RBI dispute draft, and 1-tap WhatsApp Family SOS button.
4. Build the Vite bundle and verify zero console/build errors.

### Phase 4: Optional Sarvam AI Adapter, Polish & Zero-Key Docker Verification
1. Implement `server/adapters/sarvamAdapter.js` for optional `SARVAM_API_KEY` (STT, Chat JSON extraction, Bulbul TTS) wrapped in an 8-second timeout + automatic fallback to Local Mode.
2. Write a crisp, judge-ready `README.md` explaining:
   * Problem & Solution
   * One-command startup (`docker compose up --build`) with zero keys required
   * How Local Fallback Mode vs Optional Sarvam Cloud Mode works
   * How to test Flows A & B in 60 seconds
3. Run final verification:
   * Start with NO `.env` file via `docker compose up --build` (or verify build + server boot if Docker daemon isn't active in the shell).
   * Confirm all automated tests pass and zero secrets are committed.

---

## 7. First Action to Take Now

Start immediately with **Phase 1**: create the project scaffold, `Dockerfile`, `docker-compose.yml`, `.env.example`, and base Express + Vite setup, then proceed sequentially through Phases 2, 3, and 4. Keep code clean, well-commented, and free of placeholder stubs.