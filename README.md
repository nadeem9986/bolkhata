# BolKhata — speak your spend

Say what you spent, in Kannada, Hindi or English, and it becomes a clean ledger
entry: amount, category, note, person. Then ask for the week and hear it back.

Built for the **Sarvam Year-End Hackathon**, Track 3 *Save More Money*.

![The week summary, spoken](docs/screenshot-summary.png)

## The loop

1. Tap the mic and say `auto pe do sau diye`, `ಟಿಫಿನ್ ಬಾಕ್ಸ್‌ಗೆ ನೂರು ರೂಪಾಯಿ`
   or `bijli bill ek hazaar do sau`. Typing the sentence works too, which is how
   it runs on a laptop with no microphone.
2. **Saaras** turns the audio into text.
3. The **Sarvam chat model** reads the messy sentence and returns one structured
   entry: amount, direction, category, note, confidence. It is called with a JSON
   schema, so the answer is always the shape the app expects.
4. You check the entry and save it. It lands in the ledger next to everything else.
5. "Speak the week" adds up the last seven days and **Bulbul** says the result:
   the total, the biggest spend, the category that took the most, and how it
   compares with last week.

Three Sarvam products, each doing a job the app cannot do without:

| Product | Where | What breaks without it |
| --- | --- | --- |
| Saaras (`saaras:v4`) | `server/sarvam.js` → `transcribe()` | You have to type instead of speak |
| Chat (`sarvam-105b`) | `server/sarvam.js` → `parse()` | A keyword parser has to guess the sentence (it can, badly) |
| Bulbul (`bulbul:v4-flash`) | `server/sarvam.js` → `speak()` | The summary is silent |

## Run it

Node 18 or newer. There is nothing to install: no dependencies, no build step.

```bash
git clone https://github.com/nadeem9986/bolkhata
cd bolkhata
node server/index.js          # http://localhost:3000
```

It starts in **stub mode** with a yellow badge in the header, and works end to
end: record a clip, get an entry, get a spoken summary.

### Then put the real models in

Create a key on [Indus](https://indus.sarvam.ai), then:

```bash
cp .env.example .env          # paste the key after SARVAM_API_KEY=
node server/index.js
```

The badge turns green and every call switches to Sarvam. `server/config.js` is
the only place a model name or the key is read; nothing else in the app knows
Sarvam exists.

Model names are current as of the docs read on 2026-12-25. If Bulbul rejects the
speaker, `.env` takes `SARVAM_TTS_MODEL=bulbul:v3` and `SARVAM_TTS_SPEAKER=shubh`.

## What is real and what is stubbed

| Piece | With no key (stub) | With a key |
| --- | --- | --- |
| Speech to text | **Stub.** The audio really is uploaded, and the server says plainly that nothing decoded it. The transcript is the sentence you typed, or a sample phrase if you only recorded. | **Real.** Saaras, 22 Indic languages, auto-detected unless you pick one. |
| Sentence → entry | **Stub.** An offline rules parser reads number words (`do sau` = 200, `dedh sau` = 150), rupee words and 60-odd category keywords in three languages. | **Real.** The chat model with a JSON schema. If the call fails the rules parser takes over and the entry is labelled "read by the rules parser". |
| Week summary words | **Real logic.** Totals, biggest entry, top category and the week-over-week change are computed in `server/summary.js` from the actual entries, then phrased in Kannada, Hindi or English. | Same. Numbers are never handed to a model to add up. |
| Spoken summary | **Stub.** A WAV of four quiet notes, its length following the sentence. Playable, labelled, not speech. | **Real.** Bulbul returns WAV audio in the response. |
| Ledger, CSV, backup import | **Real.** localStorage, the statement CSV and reading a Money Ledger backup all work offline. | Same. |

The app never pretends: every stub response carries `provider: "stub"` and a note
the UI shows in amber, and the entry card is labelled with what read it.

## Proof

```bash
npm test        # 17 parser checks + 8 ledger checks
npm run prove   # 21 checks end to end, against a real running server
```

`npm run prove` starts its own server on a spare port in stub mode, sends a real
WAV up, walks seven sentences across three languages, builds a week, asks for the
summary in three languages, and checks the audio that comes back is a real WAV.
It writes `proof-output/summary-{en,kn,hi}.wav` and a JSON report.
The run on 2026-12-25: **21/21**, output kept in [docs/PROOF.md](docs/PROOF.md).

To see it without a microphone:

- `http://localhost:3000/?seed=demo` — fills a sample week
- `http://localhost:3000/?seed=demo&demo=entry` — opens the review card
- `http://localhost:3000/?seed=demo&demo=summary` — speaks the week

## The ledger is Nadeem's own

The data layer is carried over from [nadeem9986/expense-tracker](https://github.com/nadeem9986/expense-tracker)
(Money Ledger), his earlier Android/web app for money he holds for other people:

- the model — `members[]` and `txns[{id, m, type: 'in' | 'spent', amount, note, date, ts, img}]`
- the statement CSV writer, including its paise rounding and its guard against a
  note that a spreadsheet would run as a formula (`=SUM(...)` gets a leading `'`)
- the backup file format, so **Import MoneyLedger backup** in this app reads a
  file exported from that one, people and entries included

One difference in the CSV: a `category` column is appended, because the week
summary reads by category. Everything before it is identical.

BolKhata adds what that app never had: voice in, categories, and a spoken week.
That app remains the place to keep deposits and payment screenshots.

## Layout

```
server/
  config.js     the only place the key and the model names are read
  sarvam.js     the three real Sarvam calls
  stub.js       the labelled stand-in for each of the three
  provider.js   picks stub or Sarvam; speech never falls back silently
  parse.js      offline rules reader (stub, and fallback when a call fails)
  summary.js    week totals and the three-language sentence
  wav.js        the stub voice
  index.js      HTTP server, no dependencies
public/
  index.html, app.js, styles.css, ledger.js
scripts/
  prove.js      the end-to-end proof
  test-parse.js, test-ledger.js, make-clip.js
docs/
  PROOF.md, PLAN.md, screenshots
```

## API

```
GET  /api/health    which mode, which models
POST /api/voice     { audioBase64, mimeType, language } or { typedText, language }
                    -> { transcript, languageCode, entry, entryProvider, notes }
POST /api/summary   { entries, language: "kn" | "hi" | "en" }
                    -> { text, stats, audio: { base64, mimeType }, audioError }
```

Sarvam endpoints used, all with the `api-subscription-key` header:
`POST /speech-to-text` (multipart), `POST /v2/chat/completions` (JSON schema
output), `POST /text-to-speech` (base64 WAV back). Docs:
[speech to text](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe),
[chat](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2),
[text to speech](https://docs.sarvam.ai/api-reference/text-to-speech/convert).

## Privacy

Audio leaves the machine only when a key is set, and then only to Sarvam. With no
key nothing leaves at all. Entries live in this browser's localStorage; the
statement CSV and the backup import are the ways out.

## What this does not do yet

- No accounts and no sync: the ledger is one browser on one machine.
- No editing or deleting an entry after it is saved (Money Ledger has that; this
  app is the voice front door for now).
- The stub cannot hear. Only a key makes the mic do real work.
- Tested on desktop Chrome. The layout is responsive but has not been used on a
  phone yet.

## Day plan

26–29 December, solo, with the demo video and the submission last: see
[docs/PLAN.md](docs/PLAN.md).
