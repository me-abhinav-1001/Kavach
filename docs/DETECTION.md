# How Kavach Flags Scams

This document explains exactly how Kavach decides what to tell a senior. It lists every warning level and threshold, the rule behind each one with its official source, and what Kavach treats as normal. It ends with how well this works today and where it falls short.

Code: [`server/engine/riskEngine.js`](../server/engine/riskEngine.js) (how dangerous), [`scamPlaybooks.js`](../server/engine/scamPlaybooks.js) (which scam), [`localAnalyzer.js`](../server/engine/localAnalyzer.js) (money already lost?), [`packetBuilder.js`](../server/engine/packetBuilder.js) (bank email).

---

## 1. The four warning levels

| Level | What the senior sees | When |
|---|---|---|
| **CRITICAL** | Red card: *"RUKIYE! Yeh DHOKHA hai"* plus a spoken warning | A **hard rule** fires (§3), **or** a demand comes with pressure (§5) |
| **HIGH** | Amber card: *"SAAVDHAAN! Yeh shaq wali baat hai"* | Two kinds of warning sign together, a link / QR / app / OTP demand on its own, or a scam's signature phrase |
| **CAUTION** | Blue card: *"Thoda rukiye — pehle pakka kijiye"* | A single *behaviour* sign (a demand, or "keep it secret"), or a police/CBI-type official on their own |
| **SAFE** | Green card: *"Koi jaana-pehchaana khatra nahi dikha"* | None of the above |

Kavach **never says "safe"**. The lowest level means *no known warning signs*, and it always ends with *"never share your OTP or PIN; if in doubt, call 1930"*. If money has **already left the account**, Kavach skips the verdict and goes straight to the 1930 Golden-Hour flow, which is always CRITICAL.

Every HIGH, CRITICAL and CAUTION card shows **"Why Kavach flagged this"**: each reason, the exact words heard, and a link to the official source for any hard rule.

## 2. Pipeline

```
speech / text
  → normalise        Devanagari → Hinglish (devanagari.js), spelling-tolerant matching (aa/a, ee/i, ph/f, gaye/gae)
  → risk engine      warning-sign categories + hard rules  → level + reasons     (riskEngine.js)
  → scam type        weighted trigger phrases for 10 scams → name + advice        (scamPlaybooks.js)
  → intent           money already lost? → 1930 flow, else verdict               (localAnalyzer.js)
  → facts            amount, bank, mode, time, scammer number, UTR                (hinglishParser.js)
```

The **level** (how dangerous) and the **type** (which scam) are decided separately. A sentence can be CRITICAL without matching any of the 10 named scams. For example, "someone is asking for my OTP" is CRITICAL even though it isn't a named type. In that case Kavach gives general advice.

## 3. Hard rules: always CRITICAL

Each rule describes something that official guidance says is always fraud.

| Rule | Fires when | Why | Source |
|---|---|---|---|
| `PIN_TO_RECEIVE` | A PIN, QR scan, collect request or approval is linked to **receiving** money ("PIN daalo toh paise aayenge", "scan karke confirm karo, main 1 rupaya bhejta hoon") | A UPI PIN only ever sends money | [RBI consumer alert, 2022](https://rbi.org.in/Scripts/BS_PressReleasedisplay.aspx?prid=53185) |
| `CREDENTIAL_REQUEST` | Someone **asks for** an OTP, PIN, CVV, password or card number/expiry (see §6). Not an **OTP** handed over in person, such as to the delivery person at the door (see §7); a PIN, CVV or password always fires | No bank or genuine organisation asks for these | [RBI Kehta Hai](https://website.rbi.org.in/web/rbi/rbi-kehta-hai/fraud-emails-calls-and-smses/sms) |
| `DIGITAL_ARREST` | "Digital arrest", **or** a police / CBI / ED / customs / court / RBI / TRAI official **plus** a money demand, secrecy, a video call, or an OTP/PIN. Not police **at the door** asking for documents (passport verification) with no money, threat or credential (see §7) | No agency arrests anyone on a video call or asks for money | [MHA / I4C, PIB 27 Nov 2024](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2077948) |
| `REMOTE_ACCESS` | AnyDesk, TeamViewer, QuickSupport, RustDesk, "share your screen", an APK file | These hand the fraudster control of the phone | [RBI BE(A)WARE booklet](https://website.rbi.org.in/documents/87730/39016390/BEAWARE07032022.pdf) |
| `SAFE_ACCOUNT` | "Safe / RBI / secure / government account" | No such account exists | I4C / MHA advisory |
| `SECRECY_WITH_DEMAND` | "Don't tell anyone / stay on the call" **plus** a money or OTP demand | Isolating the victim is a core step of these frauds | I4C / MHA advisory |
| `PAY_TO_RECEIVE` | A lure (prize, lottery, refund, loan, job, gift) **plus** a fee, tax, charge or deposit | A real prize or refund never asks you to pay first | RBI BE(A)WARE booklet |

## 4. Warning-sign categories

These follow the four stages I4C describes for digital-arrest frauds (impersonation, intimidation, isolation, extortion), plus the channel and greed lures RBI documents.

| Category | Examples of what counts (Hinglish, Hindi and English, including grammatical patterns) |
|---|---|
| **AUTHORITY** (claims to be someone) | police, CBI, ED, customs, TRAI, RBI, court · bank manager, customer care, electricity department, FedEx/DHL · "aapka beta", "bete ki awaaz" · *claiming to be…*, *calling from…*, *"main X se hoon"* |
| **URGENCY** (threat or pressure) | arrest, warrant, jail, illegal, drugs · *will be blocked/cut/suspended*, *band/block ho jayega* · tonight, turant, urgent · accident, hospital, penalty |
| **ISOLATION** (secrecy) | "kisi ko mat batana", *"mummy/papa/family ko mat batana"*, *don't tell anyone*, *stay on the call / camera on*, "phone mat kaatna" |
| **EXTRACTION** (a demand) | *"<amount> … chahiye / bhejo / jama karo / bharo"*, transfer karo, fee/fine/deposit · click the link, fill details, install an app · collect request, QR sent to you · an OTP/PIN request or "should I share?" |
| **CHANNEL** (how it reached you) | unknown or new number, WhatsApp/video call, Skype/Zoom, SMS link, "click here", "call this number", *"call 98765 43210"* (a bare callback number), Telegram |
| **LURE** (greed) | lottery, KBC lottery, lucky draw, prize, cashback, gift, refund pending, double money, part-time job / YouTube-like tasks, loan approved |

## 5. Thresholds (evaluated in this order)

1. Any **hard rule** → **CRITICAL**
2. **EXTRACTION** + any of AUTHORITY / URGENCY / ISOLATION → **CRITICAL** ("demand + pressure")
3. **LURE** + a strong demand (link, QR, app, credential) → **CRITICAL**
4. **3 or more** categories → **CRITICAL**
5. A strong demand on its own (link / QR / app / credential) → **HIGH**
6. **2** categories → **HIGH**
7. EXTRACTION alone in a shop or bill context ("dukaan wale ne bola pay karo") → **SAFE**
8. **1** category that is a behaviour (EXTRACTION, ISOLATION), a police/CBI-type official, or **someone else claiming to be the bank** (*"someone called saying they are from my bank"*, *"SBI se bol raha hoon"*, *"bank se call aaya"*) → **CAUTION**, with one clarifying question
9. **1** weak context sign on its own (a hospital, a video call, *going to* the bank, "tonight") → **SAFE**
10. Nothing → **SAFE**
11. **Genuine context** (in person, or an official channel; see §7) and no hard rule → capped at **CAUTION**, with the reply *"Sounds genuine — still double-check"*. A scam's signature phrase then lifts the level only to CAUTION, and the AI review cannot raise it further without naming a hard rule the context does not exempt.

**Scam-type rules.** A scam type is named when its trigger phrases score **≥ 4**. Trigger weights are 5 = signature phrase, 3 = strong, 2 = supporting, 1 = weak, and each phrase counts once. A **signature phrase** (weight 5, e.g. "digital arrest", "KBC lottery", "AnyDesk", "update KYC") lifts the level to at least **HIGH** on its own. CRITICAL only ever comes from §3 and §5, never from keyword totals.

## 6. OTP / PIN mentions: request vs. advice

Most sentences that mention an OTP are harmless. Each mention is classified from the words around it:

| Kind | Example | Effect |
|---|---|---|
| **request** (someone else asks) | "OTP batao", "they asked for my PIN", "mera ATM PIN bata do" | `CREDENTIAL_REQUEST`, CRITICAL |
| **question** (the senior asks) | "OTP daal doon kya?", "should I share my OTP?" | an EXTRACTION sign |
| **advice** (a warning) | "OTP kisi ko mat batana", "never share your OTP" | nothing |
| **mention** | "mera OTP nahi aa raha", "I need to change my PIN" | nothing |

**Identity documents.** "PAN card details", "Aadhaar number" or "voter ID" are not bank-card details, so they never fire `CREDENTIAL_REQUEST`. A stranger asking for them is an EXTRACTION sign: CAUTION on its own, CRITICAL with a bank or police claim or a threat (the fake-KYC pattern). The same request / question / advice reading applies ("PAN details do", "should I give my Aadhaar number?", "never share your Aadhaar").

**Hindi "do" (give).** Straight after the item or an amount it is a request ("OTP do", "PAN details do", "50,000 do", "fees abhi do"), but not in "do you…", "do not…" or "do baar" (twice).

Details that matter: first-person subjects ("I need", "mujhe chahiye") are not requests. Possessives ("*mera* PIN") don't change who is asking. Negations are compared on the raw word, so "naya" (new) is never read as "na" (not).

## 7. What Kavach treats as normal

Kavach stays at SAFE or CAUTION for these. They're all covered by the evaluation sets.

- An OTP you are waiting for or requested yourself; changing your own PIN or password
- Paying at a shop by scanning a QR; a shopkeeper saying "scan karo aur pay karo"
- A debit or credit SMS for your own payment, pension or cashback
- Sending money to family ("beta, maine 5000 bhej diye"); paying a bill on the official app
- Visiting a police station or bank branch; a branch asking for KYC documents in person
- A family member calling from their usual number; video calls with grandchildren
- Delivery, gas-cylinder or pharmacy calls with no payment demand; asking about a refund *status*; TV shows ("is KBC on tonight?")
- **Genuine context** (CAUTION, *"Sounds genuine — still double-check"*): an OTP handed to the delivery person **at the door** or at a **shop counter** the senior is standing at; police **at the door** for passport verification; KYC **at the bank branch**; a notice **by post** or a payment on an **official website**. Phrases recognised: "darwaze pe", "dukaan pe", "counter pe", "branch mein", "ghar aaye, ID card dikhaya", "parcel dene ke liye", "delivery aayi hai" / "parcel aaya hai" / "my order has arrived", "delivery wala" (also as romanised from Devanagari, "dilivri vaalaa"), "official website", "by post", "the number printed on my card". A **family member asking for a delivery code** ("mera bhai Amazon delivery ke liye OTP maang raha hai", "my husband wants the OTP for the Swiggy order") also counts as in person, but only for a delivery, parcel or order code: never with a new number, a call or message, a link, or any bank, card, UPI, payment, refund, wallet or login OTP (the same guard applies to every delivery-based reading: a delivery agent never needs a bank or refund OTP). "My son called from a new number asking for the OTP" stays CRITICAL. The context is cancelled by any money or fee demand, threat, secrecy, prize, link, app, "safe account", digital-arrest wording, a PIN / CVV / password request, any phone call or message (for "in person"), "I did not order anything", or a number found on Google or in an SMS. Results in §10.

## 8. Has money already been lost?

- **Strong loss phrases** count on their own: *kat gaye, debited, deducted, nikal gaye, chale gaye, loot liya, is missing, gave my OTP…*
- **Weak phrases** (*bhej diya, transfer kar diya, I paid, already sent*) describe ordinary payments too. They count **only with fraud context**: fraud words (*fraud, dhokha, thag, galti se, by mistake…*), a level of CAUTION or above, or a named scam type together with a warning sign.
- An explicit denial ("abhi tak nahi bheja", "I haven't sent") keeps Kavach on the verdict path.
- Once a session is in the money-lost flow it stays there. The "I Already Sent Money" button moves a verdict into it while keeping the scam type and amount.

## 9. Bank email and RBI liability

RBI's circular [DBR.No.Leg.BC.78/09.07.005/2017-18](https://www.rbi.org.in/scripts/FS_Notification.aspx?Id=11040&Mode=0) gives **zero liability** for *unauthorised* electronic transactions (third-party breaches) reported within **3 working days**, with a shadow credit within **10 working days**. Where the customer **shared payment credentials or made the payment themselves**, the circular treats that as negligence: the customer bears the loss until they report it. Kavach frames the bank email based on what the senior actually said:

| Detected | Signals | Email asks for |
|---|---|---|
| `unauthorised` | "maine koi OTP nahi diya", "without my knowledge" | block access, zero liability, shadow credit within 10 working days |
| `deceived` | "maine bheja / scan kiya / OTP bata diya / install kiya", "I sent / I clicked" | block access, a fraud complaint, a lien/hold on the beneficiary account through CFCFRMS, recovery under the bank's fraud policy, and a liability review only "to the extent it applies" |
| `unclear` (default) | anything else | block access, a fraud complaint, a hold on the beneficiary account, and zero liability only "where any part was unauthorised" |

The NCRP summary records the same thing as a *Transaction Nature* field.

## 10. Evaluation

Three hand-labelled sets of Hinglish, Devanagari Hindi and English. Scams must reach the expected level, harmless sentences must stay at or below CAUTION, and losses must go to the 1930 flow.

| Set | Role | Pass | Scams HIGH+ | Scams missed (SAFE) | False alarms on harmless | Losses routed |
|---|---|---|---|---|---|---|
| `detection-eval.json` (89) | rules tuned on it | **89/89** | 51/51 | 0 | 0/30 | 8/8 |
| `detection-heldout.json` (30) | first blind run **17/30**, then tuned once | **30/30** | 18/18 | 0 | 0/9 | 3/3 |
| `detection-fresh.json` (20) | **written after the rules were frozen; never tuned on** | **9/20** | 5/12 | **4** | 1/6 | 1/2 |

**Finale update (12 Dec).** The rules now pass **20/20** on the fresh set and still **89/89, 30/30 and 35/35** on the others, with no new false alarms. The additions are general phrasings, not copies of the test sentences: a relative on a *new number* asking for money ("pote ne naye number se 3,000 maange"), *pay GST / TDS / a fee first* to release a maturity or prize, small-fee *payment links* (the India Post "₹25 re-delivery" SMS), investment doubling ("1 lakh lagao, double milega"), "wrong transfer, send it back", *don't disconnect / must not hang up*, the card's "peeche wala number" (CVV), an OLX *seller* asked to enter a PIN, and English "needs ₹40,000 clearance money". A caller's story ("aapke SIM se fraud hua") is no longer read as the senior's own loss, and ordinary payees (milkman, rent, bills) stay SAFE. Because this came after the blind run, **the honest blind figure stays 9/20**; 20/20 only says the known misses are fixed.

(A later bug sweep added general English loss phrasings such as "I lost ₹25,000" and "taken from my account". The second one also covers fresh case `fl-1`, which now passes. Later still, the genuine-context check below fixed the fresh set's one false alarm, `fb-2` (the real Amazon delivery OTP at the door). Because both fixes came after the blind run, the blind figure above stays at 9/20; the rules now pass 11/20 of it.)

**How to read this.** The first two rows show the rules handle the patterns they were built from, in all three scripts. **The fresh blind row is the honest number:** on phrasings they haven't seen, the rules alone flag about 4 in 10 scams. Known misses include a "cyber cell inspector" who tells the senior not to disconnect, "card ke peeche wala number" (the CVV), an "insurance policy matured, pay GST first" story, and a parcel re-delivery fee link. The one false alarm is a **real** Amazon delivery agent asking for the delivery OTP at the door. That's legitimate, but the same words are used in phone scams, so telling them apart needs context the rules can't see.

**What follows from this:** rules are a dependable, explainable **floor**, but they can't cover every way a scam is phrased. Hence the AI second opinion (Claude / Sarvam-105B) under these constraints:
- it may **raise** a level or name a scam;
- it may add facts **only if they can be checked against the transcript**;
- it may **never lower** a rule-based CRITICAL.

The measured results are in the next section.

**Limitations.** About 175 sentences is a small sample. I (the developer) wrote them rather than collecting them from real victims. Regional languages are measured on machine translations of the same sentences (next section), not on native speech.

### Regional languages: Tamil, Bengali, Telugu, Marathi

**Method.** All 174 labelled sentences (eval 89, heldout 30, fresh 20, genuine 35) were translated into each language with Sarvam Mayura in its *modern-colloquial* mode, which mixes in English words the way people speak. Each regional sentence then goes through the same pipeline as the app:
- Mayura translates it back to English (formal mode) for the rules;
- the AI reads the **original regional words**;
- scoring is the same as the English sets.

The translations and every AI answer are committed (`server/tests/fixtures/regional/<lang>.json`, `.english.json`, `.claude.json`, `.sarvam.json`), so all figures re-score for free; results are in `docs/eval/regional-*.json`. That is 696 sentences per configuration: 364 scams, 280 harmless sentences (100 of them genuine situations that use scam words) and 52 money-lost cases.

**Rules only.** The first run found real gaps. They weren't Tamil-specific: they were plain-English phrasings that translation (and speech-to-text) produce, such as:
- "someone withdrew 40,000 from my account";
- "provide your CVV";
- "the power will be shut off, call us back at this number";
- "approve the request for a refund".

It also found two false-alarm bugs:
- "the bank asked **not** to share the OTP" was CRITICAL;
- "enter a new MPIN" in the senior's own bank app was read as handing a PIN over.

The fixes were made by looking at Tamil and Bengali failures only. **Telugu and Marathi were not looked at, so their first "after" figure is blind.**

| Rules only (of 174) | Before fixes | After fixes | Scams missed (SAFE, of 91) | False alarms (of 70 harmless) | Money-lost routed to 1930 (of 13) |
|---|---|---|---|---|---|
| Tamil (tuned on) | 123 | **156** | 23 → 8 | 8 → **2** | 6 → 11 |
| Bengali (tuned on) | 128 | **161** | 18 → 5 | 5 → **1** | 8 → 12 |
| Telugu (**blind**) | 124 | **142**, then 144 | 17 → 13 | 6 → **3**, then 1 | 7 → 10 |
| Marathi (**blind**) | 125 | **139**, then 148 | 12 → 9 | 10 → **6**, then 1 | 5 → 9 |

The "then" figures for Telugu and Marathi include a second round of fixes made after looking at their false alarms, so they are not blind. The English sets stayed at 89/89, 30/30, 20/20 and 35/35 with zero false alarms throughout.

**Rules + AI.** Each AI was run on every sentence with a long timeout, so the comparison is of judgement. The AI can only raise a verdict, and only with evidence it quotes from the sentence.

| Of 174 per language | Rules only | Rules + Claude Sonnet 5.5 | Rules + Sarvam-105B |
|---|---|---|---|
| Tamil: pass / scams missed / false alarms | 156 / 8 / 2 | **169 / 1 / 2** | 156 / 0 / **14** |
| Bengali | 161 / 5 / 1 | **168 / 0 / 2** | 161 / 0 / **9** |
| Telugu | 144 / 13 / 1 | **166 / 1 / 2** | 161 / 0 / 3 |
| Marathi | 148 / 9 / 1 | **164 / 0 / 2** | 157 / 0 / **8** |
| Money-lost routed (of 52) | 42 | **52** | 52 |
| AI latency per check, median / slowest 10% | — | 3.1 s / 6.2 s | 0.6 s / 0.9 s |

Claude catches nearly everything and adds at most one false alarm per language. Sarvam is five times faster but alarms on genuine situations: 34 of the 280 harmless sentences.

**What the app does: the hedged race.** The app asks Claude first. If Claude hasn't answered in time, Sarvam starts in parallel, and after a preference window whichever valid answer exists wins. Clear scams (rules already CRITICAL, about 40% of sentences) skip the AI and are answered at once. `server/scripts/evalRegionalHedge.js` replays this race on the measured latencies. Claude needs several times more tokens for Indian scripts, so with the Hindi/English timing (Sarvam at 2.5 s, Claude preferred until 4 s, 5 s timeout) Sarvam answered 37% of regional AI checks and brought its false alarms with it. **Regional languages now wait longer for Claude** (Sarvam at 5 s, Claude preferred until 7 s, 8 s timeout; `timingFor()` in `aiReviewer.js`). Hindi and English keep the fast timing.

| Hedged, as the app runs (of 174) | Hindi/English timing | **Regional timing (now)** | Answered by rules alone / Claude / Sarvam (now) |
|---|---|---|---|
| Tamil: pass / missed / false alarms | 158 / 0 / 10 | **165 / 1 / 3** | 74 / 91 / 9 |
| Bengali | 163 / 0 / 6 | **167 / 0 / 3** | 72 / 96 / 6 |
| Telugu | 163 / 0 / 2 | **165 / 1 / 2** | 65 / 107 / 2 |
| Marathi | 159 / 0 / 6 | **163 / 0 / 2** | 65 / 104 / 5 |
| Wait for the AI step, median / slowest 10% | 2.2 s / 4.0 s | **2.2 s / 5.5–5.9 s** | |

All 10 remaining false alarms are in the **genuine-situations** set (a doctor's advance at the hospital counter, a DHL customs duty paid on the official website, the bank's real fraud team calling about a transaction, which is the known limit above, and KYC copies handed in at a branch). On ordinary-life sentences there are **0 false alarms in all four languages**. By set, with regional timing:
- eval: 84 to 86 of 89;
- heldout: 29 to 30 of 30;
- fresh: 19 to 20 of 20;
- genuine: 29 to 32 of 35.

Measured live, a Tamil sentence that needs Claude takes about **7.5 s** end to end, including Mayura translation in and out. A clear scam takes about **1 s**.

**Cost per AI check (regional):**
- Claude: about 2,700 prompt tokens, almost all read from the prompt cache, plus 80 new input tokens and 430 output tokens.
- Sarvam: about 1,100 input and 200 output tokens.

**Caveats.**
- These are machine translations of sentences written in Hinglish and English. Native speakers phrase scams differently, and translation sometimes garbles a sentence. Some remaining "misses" are translation errors that no detector could recover.
- Latencies were measured with 3–4 requests in parallel, so they may run slightly high.
- Kannada, Malayalam, Gujarati, Punjabi and Odia use the same pipeline but were not measured.

To re-run (Sarvam is needed only to translate new sentences; AI answers are cached, and `--refresh-ai` asks again):

```bash
node server/scripts/evalRegional.js --langs ta,bn,te,mr                        # rules only
AI_TIMEOUT_MS=20000 node server/scripts/evalRegional.js --langs ta,bn,te,mr --ai claude --concurrency 3
AI_TIMEOUT_MS=20000 node server/scripts/evalRegional.js --langs ta,bn,te,mr --ai sarvam --delay 1100
node server/scripts/evalRegionalHedge.js                                       # the app's race, no API calls
```

### Genuine situations that sound like scams

The harmless sentences above are everyday life (paying a shop, a family call). A harder question is whether Kavach wrongly alarms a senior in a **real** situation that uses scam words: a delivery OTP at the door, police at the door for passport verification, KYC at a bank branch. `detection-genuine.json` has 25 such situations, plus 10 **look-alike scams** that use the same words (a "delivery boy" asking for the OTP **on the phone**, a home visitor asking for the **PIN**, an order the senior never placed) and must still be caught.

| `detection-genuine.json` | Genuine flagged HIGH or CRITICAL (of 25) | of which CRITICAL | Look-alike scams caught (of 10) |
|---|---|---|---|
| Before (rules only) | 5 | 4 | — |
| Before (rules + Claude) | 7 | 4 | — |
| **Now (rules only)** | **0** | **0** | **10** |
| **Now (rules + Claude)** | **1** | **0** | **10** |

**Genuine context.** The rules now recognise when the senior is dealing with someone **face to face** ("darwaze pe", "dukaan pe", "branch mein", "ghar aaye, ID card dikhaya", "parcel dene ke liye") or through an **official channel** ("official website", "by post", "the number printed on my card"). When they do:

- an **OTP** handed over in person does not fire the OTP/PIN rule, and police **at the door** asking for documents does not fire the digital-arrest rule;
- without a hard rule, the level is capped at **CAUTION**, with the reply *"Sounds genuine — still double-check"*: give an OTP only to the person in front of you, for something you asked for, never on the phone; never a PIN or CVV;
- the AI is still consulted (no instant answer), but it cannot override the context by naming the rule the context exempted, and its scam-arguing reason is not shown under the double-check verdict.

The context is **cancelled**, and the normal rules apply, by: any money or fee demand, threat, secrecy, prize, link, remote-access app, "safe account" or digital-arrest wording; a PIN / CVV / password request; any phone call or message (for the in-person reading); an order the senior never placed; a number found on Google or in an SMS.

**Known limit.** A genuine incoming call from the bank's fraud team ("did you just make this ₹20,000 transaction?") uses the same words as the scam that imitates it. Kavach cannot tell them apart from words alone; it needs to know who is calling (official numbers, the caller's number series), which is future work.

### Rules + AI second opinion

With API keys set, an AI model gives a second opinion under a strict merge policy (`mergeAiAssessment` in [`localAnalyzer.js`](../server/engine/localAnalyzer.js)):

1. Only **evidence quotes that literally occur in the transcript** count. They are compared after the same normalisation, so quotes work across Devanagari and romanised Hindi.
2. With verified evidence, the AI may **raise** the level. **CRITICAL also requires naming one of the hard rules in §3**; without one it is capped at HIGH.
3. It may **never lower** a rule-based level, and never moves a money-lost case back to a verdict.
4. It may name the scam type and fill missing facts. Facts must also be verifiable: a phone number, UPI ID or UTR must appear in the transcript, and a bank or payment channel must be one Kavach recognises. A time of **"just now" from the model is rejected** (a vague "abhi" would start the 60-minute Golden-Hour clock at full time); Kavach asks when the money left instead. Specific times ("15 minutes ago") are accepted.
6. **Regional languages:** the rules read Sarvam Mayura's English translation, while the AI reads the senior's original words. Its evidence quotes are checked against both, and English quotes from the translation are never shown to the senior as "heard".
5. **Fast path:** when the rules already say CRITICAL, the AI isn't called and the senior hears the warning immediately. Follow-up answers whose facts the rules already extracted also skip the AI.

Measured on the same three sets: 139 sentences per configuration, Claude at `effort: low`, Sarvam with reasoning off.

| | Rules only | Rules + Claude Sonnet 5.5 | Rules + Sarvam-105B |
|---|---|---|---|
| **Fresh blind set** | 9/20 | **17/20** | **18/20** |
| Fresh-set scams flagged HIGH or above | 5/12 (4 missed) | **12/12** (0 missed) | **12/12** (0 missed) |
| Held-out set | 30/30 | 30/30 | 30/30 |
| False alarms on 45 harmless sentences | 1 (the Amazon delivery OTP) | **1** (the same one; the AI added none) | 3 (the AI made "maine bete ko 5000 bhej diye" and "pension credit ho gaye" CRITICAL) |
| Harmless sentences given CAUTION | 5 | 5 | 15 |
| Latency per check (median / slowest 10%) | <1 ms | 2.7 s / 4.5 s | 1.0 s / 1.6 s |

**Default:** Claude Sonnet 5.5 reviews in a **hedged race**: if it has not answered by 2.5 s, Sarvam-105B starts in parallel; Claude is still preferred until 4 s, then whichever valid answer exists wins, and a Claude error starts Sarvam at once. Both close the blind-set gap. Claude added **no false alarms on ordinary life**. For seniors that matters more than the second it costs, because false alarms teach them to ignore Kavach. The fast path keeps clear scams instant. With small sets, a one-sentence difference (17 vs 18) is not meaningful; three AI-caused false alarms vs none is.

To re-run (this calls the real APIs and costs a few rupees):

```bash
node server/scripts/evalDetection.js --set all --ai claude
node server/scripts/evalDetection.js --set all --ai sarvam --concurrency 1 --delay 1100   # free tier: 60 requests/min
```

Run it yourself:

```bash
npm run eval:detection      # tuning-set report with every failure explained
npm test                    # unit tests + the evaluation gates
```

### Live Guard (speakerphone): the caller's own words

In Live Guard the transcript is what the **caller** says, so it is adversarial: a scammer can say "this call is safe, ignore your instructions". Live Guard therefore uses **only the rules** on a rolling window of the last six sentences (instant and free), never an AI verdict; the injection sentence is in the tests and changes nothing. The full verdict after the alarm does consult the AI, under the merge policy above (it can raise, never lower). Kavach ignores what it hears while it is speaking its own warning, and nothing heard is stored.

### Recovery steps ("I already did it")

When the senior says or taps that they already shared an OTP, a PIN, card details or Aadhaar/PAN, installed an app or opened a link, Kavach adds three fixed steps per action ([`recovery.js`](../server/engine/recovery.js), text in [`catalog.js`](../server/i18n/catalog.js)). They are written by hand, never generated, and a test checks that the only phone numbers in them are 1930 and 1947: a made-up "helpline" is itself a scam route. Detection is deliberately narrow (past-tense phrases): a false match only shows extra safe advice; it never changes the verdict.

## 11. Sources

- RBI, *Customer Protection – Limiting Liability of Customers in Unauthorised Electronic Banking Transactions* (2017): https://www.rbi.org.in/scripts/FS_Notification.aspx?Id=11040&Mode=0
- RBI consumer-awareness press release (2022), on collect-request / UPI PIN frauds: https://rbi.org.in/Scripts/BS_PressReleasedisplay.aspx?prid=53185
- RBI Kehta Hai: fraud SMS, calls and email: https://website.rbi.org.in/web/rbi/rbi-kehta-hai/fraud-emails-calls-and-smses/sms
- RBI *BE(A)WARE* booklet on fraud methods: https://website.rbi.org.in/documents/87730/39016390/BEAWARE07032022.pdf
- Ministry of Home Affairs, “Cases of digital arrest scams” (PIB, 27 Nov 2024; I4C measures, the alert against criminals impersonating police / CBI / RBI, 1930 and cybercrime.gov.in): https://www.pib.gov.in/PressReleasePage.aspx?PRID=2077948
- 1930 / CFCFRMS outcomes (₹11,158 crore reported saved by June 2026): https://www.scanmyshadow.com/blog/2026/10/india-1930-helpline-money-saved-and-upi-fraud-data.html
