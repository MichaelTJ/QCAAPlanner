# Architecture

Line cap: 300

QCAA / faculty planning app (SvelteKit). Plans and assessments live as JSON under `data/`. Gemini generates and enriches ASPIRE lesson weeks.

## Lesson generate / enrich

The lesson plans tab has two workbook versions. Version 2 is the default. It writes lesson markdown first (`lessonContent`), then workbook activities in cognition order (check, identify, describe, explain, apply, analyse, evaluate, justify, create) with `workbookSpec` already filled. Explain and the harder tasks use a paper layout (Because/But/So, a step trace, find-the-mistake, for and against, claim-evidence-reasoning, or a goal/steps/check plan) when the model fills that shape, and lined writing when it does not. Further printed layouts — odd one out, a four-box definition, and draw-a-line matching — are in the workbook catalog for version 1 enrich. That path is `src/lib/lesson-v2.ts` and `src/lib/server/generate-lessons-v2.ts`. Version 1 is the one-shot ASPIRE generate in `src/lib/server/generate-lessons.ts`, then enrich one Enhance activity at a time. Overnight `npm run lessons:batch:wait` writes version 2 workbooks (lesson, then activities) and does not run a separate enrich pass. It keeps its own progress file. The other batch commands stay on version 1. Lenient JSON repair is in `src/lib/server/repair-json.ts`.

UI Generate uses Standard tier. Batch generate may use Flex on the last successful model; version 1 enrich stays Standard / Flash-Lite.

## Gemini client

`src/lib/gemini-client.ts` walks the model cascade and optional second key (`GEMINI_API_KEY2`). Thinking config is sent only to Gemini 3.x.

429s: daily (`PerDay`) benches a model until Pacific midnight; per-minute waits for the server retry delay and retries the same model. Batch scripts call `configureRatePacing` (default 4s between calls per model per key). 503 / timeout uses a short cooldown, not a day ban.

## Batch and agent bridge

`scripts/generate-dt-lessons.ts` walks the Digital Technologies and Design Technologies band plans, including the combined 9–10 subject. Manual Arts is not in the faculty. Version 1 commands resume from `data/lesson-batch-progress.json`. `lessons:batch:wait` resumes from `data/lesson-batch-v2-progress.json`. Upgrade regenerates on 3.8 → 3.7 and re-enriches with Flash-Lite.

`scripts/lessons-agent.ts` writes the same prompts for an external model (e.g. Cursor subagent), then imports replies through the same parse path. Prompt/response files go under `data/agent-lessons/` (gitignored). Shared helpers live in `scripts/lesson-batch-shared.ts`.

## Exports

Faculty ZIP and the export page include teacher Word, teacher PowerPoint, and student workbook when a unit has lessons. Those builders are deterministic and do not call Gemini. Learning guides are the only export-time Gemini path.

## Combined 9–10 subject

`9-10-digital-and-design` is its own catalogue: every Years 9–10 Design Technologies descriptor and every Years 9–10 Digital Technologies descriptor, labelled by learning area, plus both achievement standards. A name that contains both "digital" and "design" resolves to it before the single-subject checks. "Digital Technologies" and "Design Technologies" are unchanged.

Units in that subject keep two pathways — Design students design a solution, Digital Technologies students program or develop one — in the level-plan cohort note, the unit cohort note, and the wizard, week, version 1 lesson, version 2 lesson, refine, and learning-guide prompts. The assessment catalogue for the subject includes both A–E sets. Its Word export uses the programmatic document so both criteria are written out. The Digital Technologies template stays for Digital Technologies only.
