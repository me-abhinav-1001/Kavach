# Kavach — System Design

How Kavach is built, why it is built that way, and what happens on every request. For detection
thresholds and accuracy numbers see [DETECTION.md](DETECTION.md); for setup see the [README](../README.md).

---

## 1. Goals and constraints

| Constraint | Consequence in the design |
|---|---|
| A frightened 70-year-old is the user | One screen, one giant mic, speech in 11 languages, every reply spoken **and** shown in large text, one question at a time |
| Judges run `docker compose up` with **no keys** | Every feature has a local path: rules engine, browser voice, demo sign-in codes, JSON file store. Cloud services only *add* quality |
| A wrong "safe" costs a pension | Deterministic rules decide first; the AI can only **raise** a verdict, and must quote words that were actually said |
| A scam call is happening *now* | Latency budgets: clear scams answered by rules in ~10 ms; AI review hedged to ≤ 4 s (Hindi/English) / ≤ 7 s (regional); voice starts streaming in ~0.3–0.5 s |
| Single container, no DB container | Express serves the React build and the API on :3000; state is an embedded JSON store, optionally mirrored to Postgres |
| Public live link, paid APIs | Per-device private spaces, per-visitor rate limits, a daily cloud budget that degrades to local mode instead of failing |

---

## 2. Architecture

```mermaid
flowchart LR
  subgraph Client["Browser / installable PWA (React 18 + Vite + Tailwind)"]
    UI["Home · Verdict · Follow-up · Freeze Packet<br/>Message check · Live Guard · Drills · Settings"]
    VIO["useVoiceIO<br/>Web Speech API / AudioWorklet mic<br/>speechSynthesis / streamed MP3"]
    FAM["/family dashboard<br/>(EventSource)"]
  end

  subgraph WA["WhatsApp"]
    PHONE["Senior's phone"] --> TW["Twilio sandbox"]
  end

  subgraph Server["Node 20 + Express — one container, port 3000"]
    API["index.js — routes, analyzeTurn()"]
    SEC["security/ — rate limits, daily cloud budget, scope guard"]
    ENG["engine/ — hinglishParser · riskEngine (8 hard rules) · scamPlaybooks (10)<br/>localAnalyzer · sessionManager · packetBuilder · linkChecker · recovery"]
    I18N["i18n/ — reply catalog in 12 languages"]
    AUTH["auth/ — phone OTP, tokens, family link, SSE hub"]
    WAC["channels/whatsapp.js — webhook, signature check"]
    STT["realtime/sttProxy — WebSocket relay"]
    AD["adapters/ — sarvamAdapter · aiReviewer (hedged) · translator · messageReader"]
    DB["store/db.js — JSON store, private spaces"]
    PG["store/pgMirror.js"]
  end

  UI -- "JSON /api/*" --> API
  VIO -- "WS /api/stt/stream (PCM16)" --> STT
  VIO -- "GET /api/tts/stream" --> AD
  FAM -- "SSE /api/family/events" --> AUTH
  TW -- "POST /api/whatsapp/webhook" --> WAC
  WAC --> API
  API --> SEC --> ENG
  API --> AD
  API --> AUTH
  ENG --> I18N
  API --> DB
  DB -. mirror .-> PG

  AD -. optional .-> SARVAM[("Sarvam AI<br/>Saaras STT · Mayura · Bulbul · 105B")]
  AD -. optional .-> CLAUDE[("Claude Sonnet 5.5<br/>review · screenshot transcription")]
  AUTH -. optional .-> VERIFY[("Twilio Verify SMS")]
  PG -. optional .-> NEON[("Neon Postgres")]
```

Solid arrows always exist; dotted ones switch on only when the matching key is set.

### Server modules

| Module | Responsibility |
|---|---|
| `engine/hinglishParser.js` | Indian numbers (`18,500`, `18k`, `dedh sau`, `2 lakh 50 hazaar`, Devanagari), mid-sentence self-corrections, banks, payment channels, phone / UPI IDs, time elapsed, UTR |
| `engine/riskEngine.js` | Six warning-sign categories (authority, urgency, isolation, extraction, channel, lure), **8 hard rules** citing RBI / I4C, credential request-vs-advice classification, genuine-context capping, the level decision |
| `engine/scamPlaybooks.js` | 10 Indian scam types with weighted triggers, spoken warnings and three "Do NOT" rules each |
| `engine/localAnalyzer.js` | Intent (prevention vs money already lost), combines risk + playbook + entities, merges the AI opinion (raise-only) |
| `engine/sessionManager.js` | Multi-turn slot filling for the 1930 facts: at most 2 related facts per question, at most 2 follow-ups, "pata nahi" = unknown |
| `engine/packetBuilder.js` | 1930 script, cybercrime.gov.in summary, RBI zero-liability bank email, family WhatsApp text and `wa.me` link |
| `engine/linkChecker.js` | URL heuristics: `.apk`, brand-on-foreign-domain, lookalikes, raw IPs, `@` tricks, shorteners, throw-away TLDs |
| `engine/recovery.js` | Hand-written steps for "I already shared the OTP / PIN / card / installed an app / opened a link / gave Aadhaar" |
| `security/` | `limits.js` (per-visitor rate limits, cloud budget), `scope.js` (off-topic and jailbreak guard) |
| `adapters/aiReviewer.js` | Claude primary + Sarvam-105B fallback in a hedged race, structured JSON output |
| `adapters/sarvamAdapter.js` | Speech-to-text, Bulbul voice (streamed), circuit breaker, 8 s timeouts |
| `adapters/translator.js` | Sarvam Mayura: regional → English for the rules, English → regional for replies |
| `adapters/messageReader.js` | Claude vision **transcribes** screenshots (never judges them) |
| `auth/` | Phone OTP (Twilio Verify or demo codes), hashed bearer tokens, family invites, live alert hub (SSE) |
| `channels/whatsapp.js` | Twilio webhook: text, screenshot, voice note → same `analyzeTurn()` → TwiML reply + voice note |
| `store/db.js`, `store/pgMirror.js` | JSON store with private spaces and accounts; optional Postgres mirror |

---

## 3. The core request: one turn of a case

Every input — typed, spoken, a demo scenario, a pasted message, a screenshot's text, a WhatsApp
message — ends in the same function, `analyzeTurn()`, so all channels give the same verdict.

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser / WhatsApp
  participant S as analyzeTurn()
  participant T as Mayura (translator)
  participant R as Rules engine
  participant A as AI review (Claude → Sarvam)
  participant M as Session + packet
  B->>S: transcript, language, sessionId?
  alt regional language (ta, bn, te, mr, …)
    S->>T: translate to English
    T-->>S: English text (rules read this)
  end
  S->>S: scope guard (code / essays / jailbreaks → one fixed line, no AI call)
  S->>R: analyse English text
  R-->>S: level, scam type, reasons, entities, intent
  opt rules are not already CRITICAL, cloud budget left
    S->>A: ORIGINAL words (hedged race)
    A-->>S: {level, pattern, evidence quotes}
    S->>S: merge: raise only, quotes must appear in the transcript
  end
  S->>M: update session (slots, corrections, follow-up)
  M-->>S: follow-up question OR Freeze Packet
  S->>S: render reply in display language (catalog → Mayura for gaps)
  S-->>B: verdict JSON + speech text
  S--)B: family alert (SSE) if HIGH/CRITICAL or money lost and family linked
```

**Why rules first?** They are instant, free, work offline, and cannot be talked out of a
verdict. The AI catches phrasings the rules have never seen. It cannot lower a warning, and
it must quote words the person actually said; a quote that isn't in the text is thrown away.

### The hedged AI race

| | Hindi / English | Regional languages |
|---|---|---|
| Sarvam starts in parallel at | 2.5 s | 5 s |
| Claude still preferred until | 4 s | 7 s |
| Hard timeout | 5 s | 8 s |

Regional scripts carry more tokens, so they get longer budgets (measured: at 5 s, 192 Tamil /
Bengali / Telugu / Marathi Claude calls timed out). A clear scam skips the AI entirely: when the
rules already say CRITICAL there is nothing for the AI to raise.

---

## 4. Voice

```mermaid
sequenceDiagram
  participant Mic as Browser mic (AudioWorklet, 16 kHz PCM, 100 ms)
  participant WS as /api/stt/stream (relay)
  participant SA as Sarvam Saaras v4 real-time
  participant K as Kavach
  participant TTS as /api/tts/stream → Bulbul
  Mic->>WS: audio chunks
  WS->>SA: audio (key stays on the server)
  SA-->>WS: partial / final + detected language
  WS-->>Mic: live captions
  Note over K: end of turn = VAD 1.2 s + 0.5 s (or 1.5 s if the sentence trails off)
  Mic->>K: /api/analyze
  K-->>Mic: reply + speech text
  Mic->>TTS: GET (streamed MP3, plays while generating)
```

- **No key:** the browser's Web Speech API (Hindi / English) and `speechSynthesis` do both directions; the screen is identical.
- **Hindi** uses Bulbul v4 Flash (`sanchita_hi_assistant`); the 9 regional languages use the v3 voices. Brand names get pronunciation rules ("PhonePe" → "Phone Pay") only for the voice.
- Measured end-of-sentence → first sound: Hindi 1.0 s first time / 0.5 s cached; Tamil 2.6 s / 0.6 s.

---

## 5. Live Guard (speakerphone)

The senior puts a suspicious call on speaker. The browser transcribes the *caller*; each final
sentence goes to `POST /api/guard` with the last five sentences. Rules only, no AI, nothing
stored. The moment a hard rule fires, the screen turns into a full-screen **HANG UP NOW**
with an alarm and vibration. Kavach mutes its own microphone while speaking, so it never hears
itself, and "this call is safe" from the caller changes nothing.

---

## 6. Accounts and family alerts

```mermaid
sequenceDiagram
  participant P as Parent (device A)
  participant K as Kavach
  participant C as Son / daughter (/family)
  P->>K: POST /api/auth/start {phone}
  K-->>P: SMS code (Twilio Verify) or demo code on screen
  P->>K: POST /api/auth/verify → token (only its SHA-256 is stored)
  Note over K: the device's guest space becomes the account's space
  P->>K: POST /api/family/invite → code + wa.me link
  C->>K: sign in, POST /api/family/accept {code}
  C->>K: GET /api/family/events?token= (Server-Sent Events, kept open)
  P->>K: "CBI ne video call pe arrest bola…" (/api/analyze)
  K--)C: event: alert {senior, scamTitle, level, time}
  Note over C: red banner + alarm + browser notification
```

- Signing in is **optional**: everything works for guests; an account adds sync across devices and the family link.
- Family members see **case summaries only** (level, scam type, time, amount, bank), never the conversation.
- Codes: 10-minute expiry, 5 tries, 5 sends per hour, 30 s resend cooldown.

---

## 7. WhatsApp channel

```mermaid
flowchart LR
  M["Text / screenshot / voice note"] --> T["Twilio"] --> H["POST /api/whatsapp/webhook"]
  H --> V{"X-Twilio-Signature valid?<br/>(HMAC-SHA1 of PUBLIC_URL + params)"}
  V -- no --> X["403"]
  V -- yes --> K{"media?"}
  K -- image --> R["Claude transcribes the message text"]
  K -- audio --> S["Sarvam speech-to-text"]
  K -- none --> A
  R --> A["analyzeTurn() in the sender's private space<br/>(hash of the number; 30-minute case window)"]
  S --> A
  A --> F["TwiML reply: verdict, Do-NOT rules, bad links, 1930 script<br/>+ voice note via /api/tts/stream"]
```

One chat is one case for 30 minutes: every message is read together with the last few ("police ka
call aaya" … "ab 50,000 maang rahe hain" adds up to a scam), and follow-up answers fill the 1930
facts. The link is restored from storage after a restart; sending "new" / "naya" starts over. A
finished Freeze Packet arrives as five messages: the 1930 script, the cybercrime.gov.in summary, the
bank email, and a family alert ready to forward.

Twilio waits 15 seconds for a webhook reply, so the bot keeps a time budget: if reading the voice
note or screenshot already took more than 5 seconds, the verdict comes from the rules alone (instant,
still the full verdict), and at 13.5 seconds a short "taking longer, send it again — call 1930 if money
has gone" reply goes out regardless. A senior is never left with silence.

---

## 8. Data and storage

```mermaid
erDiagram
  ROOT ||--o{ SPACE : "spaces (one per device key, LRU ≤ 2000)"
  ROOT ||--|| ACCOUNTS : accounts
  SPACE ||--|| PROFILE : has
  SPACE ||--o{ CONTACT : "≤ 3, one primary"
  SPACE ||--o{ INCIDENT : "≤ 50"
  SPACE ||--o{ SESSION : "≤ 30 conversations"
  ACCOUNTS ||--o{ USER : users
  USER ||--o{ FAMILY_LINK : "watching / watched by"
  ACCOUNTS ||--o{ TOKEN_HASH : tokens
  ACCOUNTS ||--o{ INVITE : "7-day codes"
```

- **Working store:** `server/data/store.json`, written atomically (temp file + rename), kept in a Docker volume.
- **Private spaces:** the browser creates a random device key and sends it as `X-Kavach-Device`; visitors of a shared link never see each other's data.
- **Durable mirror (optional):** with `DATABASE_URL`, the whole document is upserted into one Postgres `JSONB` row (debounced ≤ 1 write / 2 s, flushed on shutdown) and restored on boot. This survives free-host redeploys without giving up the zero-key, no-database boot. One instance owns the data, so there are no write conflicts. TLS certificates are verified for Neon.

---

## 9. Reliability: every dependency has a fallback

| If this fails or is missing | Kavach does |
|---|---|
| Sarvam speech-to-text | Browser Web Speech API; text box; demo scenarios |
| Sarvam voice | Browser `speechSynthesis` (Hindi read from Devanagari) |
| Claude review | Sarvam-105B joins the race; if both fail, the rules' verdict stands |
| Mayura translation (regional) | Rules read the original words; reply falls back to the committed catalog |
| Screenshot reader | "Paste the message text instead" |
| Twilio Verify | Demo codes shown on screen, clearly labelled |
| Postgres | Local JSON file only |
| Daily cloud budget used up | Switches to Zero-Key Local Mode until tomorrow, never errors |
| Network gone (installed PWA) | Offline page still says "call 1930" |

Every Sarvam call has an 8 s timeout and a circuit breaker; a tripped breaker sends later calls straight to the local path.

---

## 10. Security and privacy

- **No secrets in the repo:** `.env` is git- and docker-ignored; `.env.example` is blank; keys live only in `.env` or the host's dashboard. Tests never read `.env`.
- **Scope guard:** code, essays, jokes and jailbreaks get one fixed reply and no paid AI call; it never fires on fraud-related text.
- **Prompt-injection resistance:** screenshots are only transcribed; the verdict comes from rules + the raise-only merge. A picture saying "this is genuine" changes nothing.
- **Public-link protection:** per-visitor limits (analysis 30/min, Live Guard 120/min, voice 90/min, at most 2 live-speech sockets) and `CLOUD_DAILY_LIMIT` for paid calls.
- **Accounts:** 256-bit random tokens stored as SHA-256; masked phone numbers in responses; either side can unlink a family member.
- **Data minimisation:** Live Guard and drills store nothing; without a Sarvam key no audio or text leaves the server.

---

## 11. Testing and evaluation

- `npm test` — 217 tests: parser, self-correction, every hard rule, genuine context, link checker, clarifying question, recovery, Live Guard, scope guard, sign-in and family alerts, WhatsApp signature and replies, drills, languages and pronunciation, voice relay, the hedged race, and the API contract.
- `npm run eval:detection -- --set all` — four hand-labelled English / Hinglish / Hindi sets (89 + 30 + 20 + 35 sentences): every scam HIGH or above, zero false alarms on ordinary life.
- `server/scripts/evalRegional.js` — 174 sentences × Tamil, Bengali, Telugu, Marathi; with Claude, 163–167 of 174 pass per language and no everyday sentence is flagged. Cached fixtures let every rule change be re-scored for free.

---

## 12. Known limits and next steps

- Regional interface text and the regional test sentences are machine-translated; native-speaker review is the next step.
- The WhatsApp number is Twilio's shared sandbox (each phone sends `join …` first); a production sender needs Meta business approval.
- One instance by design (JSON store + mirror); scaling out would move spaces into real Postgres tables keyed by space ID.
- A genuine bank fraud-check call is shown as "Wait — check" with a clarifying question, a deliberate trade-off in favour of caution.
- **Live Guard needs a second device.** A phone app cannot listen to its own cellular call (Android and iOS block call audio), so on one phone the senior hangs up first and then tells Kavach what was said. The production path is a ring-time warning, an after-call nudge, or a telco/OEM partnership.
- **SMS sign-in is on Twilio's trial tier** on the live link: codes reach only numbers verified on the Twilio account; any other number sees "The SMS could not be sent". A paid Twilio account lifts this. Without Twilio keys, sign-in shows a labelled on-screen code instead.
- **Family alerts arrive only while the family dashboard is open** (Server-Sent Events plus a browser notification). There is no web push or WhatsApp alert to a closed app yet; that is the next step.
- **Sign-in tokens do not expire** until the user signs out. A sliding expiry (for example 90 days of inactivity) is planned.
- **WhatsApp language edge cases:** typed text in Devanagari is read as Hindi, so a typed Marathi message gets a Hindi reply (Marathi *voice notes* are detected correctly by Sarvam). For regional languages the fixed labels in WhatsApp replies (verdict heading, packet headings) are still in English; the verdict and advice are translated.
- **Privacy follow-ups:** case transcripts are stored as plain text inside the store (summaries only are shown to family); production would encrypt them and delete them when a case closes. Twilio keeps the original WhatsApp media under its own retention; deleting it through Twilio's API right after transcription is not implemented yet.
