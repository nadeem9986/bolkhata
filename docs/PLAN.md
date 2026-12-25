# 26–29 December: the build plan

Solo build. Deadline is 12 AM IST on 30 December, so **29 December is the last
full day** and the demo video plus the submission come last, not first.

Two things only Nadeem can do, and both block day 26:

1. Create an API key on [indus.sarvam.ai](https://indus.sarvam.ai) (1,000 credits
   for the hackathon) and paste it into `.env`.
2. Join the Discord, which is where the final submission details are posted.

Nothing below needs a paid account except the live link on day 27, and that is
one free host.

---

## Day 1 — Saturday 26 December: make it real

**Goal: the real models doing the real work, proven on real speech.**

- [ ] Paste the key into `.env`, restart, check the header badge turns green and
      `GET /api/health` reports `saaras:v4`, `sarvam-105b`, `bulbul:v4-flash`.
- [ ] Record 10 real clips on the phone or laptop mic: 4 Kannada, 3 Hindi, 3
      English/Hindi mix, one of them deliberately messy ("ಆಟೋಗೆ ಇನ್ನೂರು, ಚಾ
      ಕೂಡ"). Check the transcript Saaras returns before anything else.
- [ ] Fix whatever the chat model gets wrong: amount off, category off, note in
      the wrong language. Keep the JSON schema, tune the system prompt in
      `server/sarvam.js`. Target: 9 of 10 entries right on the first pass.
- [ ] Confirm Bulbul speaks Kannada, not just Hindi. If the v4 speaker gives a
      400, set `SARVAM_TTS_MODEL=bulbul:v3` and `SARVAM_TTS_SPEAKER=shubh` and
      note which worked in the README.
- [ ] Save the first real summary WAV into `docs/` as evidence.
- [ ] Commit. Send the update form once (repo link + the three products).

**Done when:** one Kannada clip goes in, a correct entry comes out, and the
summary is a real voice. Roughly 3–4 hours including the waiting.

## Day 2 — Sunday 27 December: harden and put it on a URL

**Goal: it survives a stranger using it, and there is a link to click.**

- [ ] 10 sentences per language, written down as a table in `docs/`, with what
      the app did for each. Fix the misses in the prompt, not by hand.
- [ ] Error states: no key, key with no credits (402), bad key (403), no mic
      permission, a 30-second clip, a sentence with no amount, an empty week.
      Each one has to say something a person can act on.
- [ ] Phone layout: open it on the phone over the LAN (`http://<laptop-ip>:3000`),
      record with the phone mic, fix anything that overlaps.
- [ ] Live link: deploy the server to a free host (Render free tier works and the
      app is one process with no database). If no account, a tunnel for the demo
      only, and say so in the README.
- [ ] Screenshots of the loop into `docs/`, README updated with the real outputs.
- [ ] Commit. Update form.

**Done when:** a public URL answers `/api/health` and a stranger can log one
expense without instructions. Roughly 4–5 hours.

## Day 3 — Monday 28 December: the demo and the paper trail

**Goal: everything a judge reads or watches exists, except the final cut.**

- [ ] Write the demo script (below), record it once as a rough cut, watch it,
      fix what is confusing. Target 2 minutes.
- [ ] README pass: what it does, what is real, what is stubbed, how to run it,
      the three products with file references, the proof numbers.
- [ ] Three posts on X/LinkedIn with a screenshot each (up to 5 a day count).
- [ ] Fill the product feedback form (it earns points).
- [ ] Commit. Update form.

**Done when:** a rough video exists that you would not be embarrassed by, and the
README answers "what did he build" in 30 seconds. Roughly 3–4 hours.

## Day 4 — Tuesday 29 December: ship

**Goal: submitted with hours to spare, not minutes.**

- [ ] Record the final video: screen recording, phone clip of speaking Kannada,
      the summary playing out loud.
- [ ] Upload it (YouTube unlisted is fine), put the link at the top of the README.
- [ ] Read the submission instructions on Discord, fill the form: track 3, team
      name, repo, live link, video, products used.
- [ ] Last check: repo is public, README renders, live link works, video plays
      in a logged-out browser.
- [ ] Submit **by 9 PM IST**, three hours before the midnight close, so a broken
      form still has a fix window.
- [ ] Commit. Final update form.

**Done when:** the submission is in and confirmed. Roughly 3 hours, then stop.

---

## The demo script (2 minutes)

1. **0:00** — "I log my spending in a notebook and never add it up. Watch."
2. **0:10** — Say, in Kannada, `ಆಟೋಗೆ ಇನ್ನೂರು ರೂಪಾಯಿ, ಚಾ ಕೂಡ` — the transcript
   appears, then the entry: ₹200 + chai, travel and food, ready to save.
3. **0:35** — Save it. Two more, one Hindi and one English, one of them typed
   because the room is noisy.
4. **0:55** — "Speak the week" → the Kannada summary plays out loud, the total on
   screen matches it.
5. **1:20** — The code: three files, three Sarvam calls, one config point. "Swap
   the key and it runs on real models; without one it still runs, and says so."
6. **1:45** — Close: "Same app for anyone in the family, in the language they
   think in."

## What earns points, and when

Per the hackathon FAQ: progress updates, each Sarvam product the public code
uses, each day you commit, Indian languages, a live link, a demo video, a README,
the project score, social posts (up to 5 a day) and the product feedback form.
The leaderboard is 10% of the final score; judges score the rest.

So the daily habit is: **commit something real, send one update, post one thing.**
No padded commits — a judge reads the history.

## If a day is lost

Drop in this order: posts, then the live link, then the phone check. Never drop
the key on day 1, the demo video, or the submission.
