# Proof: the pipeline end to end, with the stub

`npm run prove` starts its own server on port 3199 in stub mode and drives it over HTTP.
Run at 2026-12-25T14:28:11.463Z — **21/21 checks passed**.

| Check | Result | Detail |
| --- | --- | --- |
| server is up | pass | mode=stub |
| audio uploaded and answered | pass | 76844 bytes up, transcript "chai twenty rupees" |
| the stub says it did not decode the audio | pass | Stub: the audio was received (75 KB) but nothing decoded it. |
| parsed English/Hindi mix: "auto pe do sau diye" | pass | got ₹200 · transport · spent · note "auto pe diye" |
| parsed English: "chai twenty rupees" | pass | got ₹20 · food · spent · note "chai" |
| parsed Kannada: "ಟಿಫಿನ್ ಬಾಕ್ಸ್‌ಗೆ ನೂರು ರೂಪಾಯಿ" | pass | got ₹100 · food · spent · note "ಟಿಫಿನ್ ಬಾಕ್ಸ್‌ಗೆ" |
| parsed Hindi: "bijli bill ek hazaar do sau" | pass | got ₹1200 · bills · spent · note "bijli bill" |
| parsed Hindi: "doodh aur bread ke pachaas rupaye" | pass | got ₹50 · groceries · spent · note "doodh aur bread ke" |
| parsed money in: "salary mila pandrah hazaar" | pass | got ₹15000 · other · in · note "salary mila" |
| parsed spoken fraction: "auto ke liye dedh sau diye" | pass | got ₹150 · transport · spent · note "auto ke liye diye" |
| summary adds up the week: ₹1,850 over 5 entries | pass | This week you spent ₹1,850 across 5 entries. The biggest was ₹1,200 on electricity bill (bills). Bills took the most: ₹1,200. That is ₹850 more than last week. |
| summary names the biggest and the top category | pass |  |
| summary compares with last week (₹1,000 -> ₹850 more) | pass |  |
| summary came back as audio | pass | 305325 bytes |
| that audio is a real WAV file | pass | 305324 bytes at /workspace/bolkhata/proof-output/summary-en.wav |
| clip length follows the sentence | pass | 9.5s for 159 characters |
| summary in Kannada | pass | ಈ ವಾರ ನೀವು 5 ಖರ್ಚುಗಳಲ್ಲಿ ₹1,850 ಖರ್ಚು ಮಾಡಿದ್ದೀರಿ. ಅತಿ ದೊಡ್ಡ ಖರ್ಚು ₹1,200, ಅದು ಬಿ |
| summary in Hindi | pass | इस हफ़्ते आपने 5 खर्चों में ₹1,850 खर्च किए। सबसे बड़ा खर्च ₹1,200 था, बिल पर। स |
| an empty week says so instead of reading zero | pass | No spending logged this week. |
| an empty request is refused, not crashed | pass | status 400 |
| a sentence with no amount comes back with amount 0 and low confidence | pass | amount 0, confidence 0.2 |

## What this does and does not prove

Proves: audio bytes travel up and a transcript comes back; seven sentences across
Kannada, Hindi and English become the right amount, category and direction; the week
summary adds up the ledger (₹1,850 over five entries) and compares with last week; the
summary comes back as real WAV audio in three languages; bad input is refused, not crashed.

Does not prove: speech recognition. With no key the stub says in the response that
nothing decoded the audio. The first real Saaras run is day 1 of the plan, with a key.

Artifacts from the run: `proof-output/summary-en.wav`, `summary-kn.wav`, `summary-hi.wav`,
`test-clip.wav`, `prove.json` (not committed; regenerate with `npm run prove`).
