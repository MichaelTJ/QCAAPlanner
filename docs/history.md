# History

Line cap: 300

## 2026-12 — Manual Arts band plans removed

The Year 9–10 Manual Arts wood and metal band plans are no longer in the faculty. The overnight lesson batch already skipped them, and it still does.

## 2026-12 — Batch wait writes version 2 workbooks

`npm run lessons:batch:wait` writes the lesson and the workbook together, then keeps going through rate limits. It uses `data/lesson-batch-v2-progress.json` and does not run the old enrich pass. The other batch commands stay on version 1.

## 2026-12 — Printed workbook layouts beyond lined writing

Version 2 can print Because/But/So, a step trace, find-the-mistake, for and against, claim-evidence-reasoning, and a goal/steps/check plan. Odd one out, a four-box definition, and draw-a-line matching are in the workbook catalog as well. Lined writing remains when a task does not use one of those shapes.

## 2026-12 — Version 2 is the lesson-plans default

Workbook generation writes the lesson first, then activities from identify through create. Version 1 remains on the tab for the one-shot ASPIRE script plus enrich.

## 2026-12 — Combined 9–10 is its own catalogue

Digital and Design Technologies 9–10 is not an alias of Digital Technologies or of Design Technologies. The name contains both words, so matching it as whichever check runs first would drop one set of criteria. The catalogue, band plan, units, and instruments carry both, and classwork keeps a design pathway and a digital pathway.

## 2026-10 — Agent bridge for best-model weeks

Generate/enrich weeks can run outside the Gemini API via `lessons:agent`, using the same prompts and normalisers as the batch. Used so Gemini 3.8 Flash subagents in Cursor can fill weeks when API keys are rate-limited. Batch still owns Flash-Lite enrich and resume state unless `enrich-import` marks the week done.

## 2026-10 — Rate-limit split

"Too many requests" is not always a daily quota. Per-minute 429s wait and retry; daily 429s skip the model until Pacific midnight. Treating every 429 as daily was burning the cascade and forcing weaker models too early.

## 2026-09 — Upgrade regenerate ≠ enrich on 3.8

Upgrade mode regenerates on 3.8/3.7 only. Enrich after regenerate stays on Flash-Lite so enrich tokens are not spent on the best generate models.
