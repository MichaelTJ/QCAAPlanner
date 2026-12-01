import { createId, LESSON_ACTIVITY_MAX_MINUTES, LESSON_DURATION_MINUTES } from './defaults';
import type { LessonActivity, LessonActivityStage, LessonPlan } from './types';
import { parseWorkbookActivity } from './workbook/parse';
import type { WorkbookActivity } from './workbook/types';

/** Workbook tasks after the lesson is written. Difficulty increases down the list. */
export const V2_LADDER = [
	{ verb: 'check', title: 'Check the lesson', minutes: 4, stage: 'vocabulary' },
	{ verb: 'identify', title: 'Match the words', minutes: 4, stage: 'vocabulary' },
	{ verb: 'describe', title: 'Remember', minutes: 4, stage: 'vocabulary' },
	{ verb: 'explain', title: 'Explain in a couple of sentences', minutes: 5, stage: 'guided-notes' },
	{ verb: 'apply', title: 'Apply this', minutes: 5, stage: 'guided-notes' },
	{ verb: 'analyse', title: 'Analyse this', minutes: 5, stage: 'generative' },
	{ verb: 'evaluate', title: 'Evaluate this', minutes: 4, stage: 'generative' },
	{ verb: 'justify', title: 'Justify a choice', minutes: 4, stage: 'generative' },
	{ verb: 'create', title: 'Create something new', minutes: 5, stage: 'generative' }
] as const satisfies ReadonlyArray<{
	verb: string;
	title: string;
	minutes: number;
	stage: LessonActivityStage;
}>;

const MIN_ACTIVITIES = 4;

export type V2PromptContext = {
	unitTitle: string;
	yearLevel: string;
	subject: string;
	description: string;
	weekNumber: number;
	lessonNumber: number;
	lessonCount: number;
	outlineTheme: string;
	keyTeachingExperiences: string;
	theory: string;
	prac: string;
	assessment: string;
	resources: string;
	nextWeekOutlineTheme: string;
	priorLessons: Array<{ lessonNumber: number; title: string; learningGoal: string }>;
	aiNotes: string;
};

export type V2LessonInput = {
	lessonNumber: number;
	core: string;
	activitiesRaw: unknown;
	resources: string;
	nextSteps?: string;
	preserve?: LessonPlan;
	lastGenerated: string;
	model: string;
};

function record(value: unknown): Record<string, unknown> | null {
	if (value && typeof value === 'object' && !Array.isArray(value)) {
		return value as Record<string, unknown>;
	}
	return null;
}

function textOf(value: unknown): string {
	if (typeof value === 'string') return value.trim();
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	return '';
}

function listOf(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.map((item) => textOf(item)).filter(Boolean);
}

/** Keep the markdown body when the model wraps it in a fence or a JSON object. */
export function coreFromModelText(raw: string): string {
	let text = raw.trim();
	if (text.startsWith('```')) {
		const lines = text.split('\n');
		const end = lines.length > 1 && lines[lines.length - 1].trim() === '```' ? -1 : lines.length;
		text = lines.slice(1, end).join('\n').trim();
	}
	try {
		const parsed = JSON.parse(text) as { markdown?: unknown; content?: unknown };
		const markdown = textOf(parsed.markdown) || textOf(parsed.content);
		if (markdown) return markdown;
	} catch {
		// The model returned markdown, which is what the prompt asks for.
	}
	return text;
}

function firstHeading(markdown: string): string {
	const match = /^#{1,3}\s+(.+)$/m.exec(markdown);
	return match?.[1]?.replace(/[#*_]/g, '').trim() ?? '';
}

function asICan(display: string, goal: string): string {
	const raw = display.trim() || goal.trim();
	if (!raw) return 'I can use the ideas in this lesson';
	if (/^i can\b/i.test(raw)) return raw.replace(/^i can/i, 'I can');
	const body = `${raw.charAt(0).toLowerCase()}${raw.slice(1)}`.replace(/\.$/, '');
	return `I can ${body}`;
}

function clockRange(start: number, minutes: number): string {
	const fmt = (total: number) => {
		const clamped = Math.max(0, total);
		const hour = Math.floor(clamped / 60);
		const minute = clamped % 60;
		return `${hour}:${String(minute).padStart(2, '0')}`;
	};
	return `${fmt(start)}–${fmt(start + minutes)}`;
}

function activityRaw(root: Record<string, unknown>, verb: string): unknown {
	if (verb in root) return root[verb];
	const list = Array.isArray(root.activities) ? root.activities : [];
	for (const item of list) {
		const row = record(item);
		if (row && textOf(row.verb).toLowerCase() === verb) return row;
	}
	return undefined;
}

function checkSpec(raw: unknown): WorkbookActivity | undefined {
	const row = record(raw);
	const list = Array.isArray(raw) ? raw : row?.questions;
	if (!Array.isArray(list)) return undefined;
	const questions = list.flatMap((item) => {
		const question = record(item);
		if (!question) return [];
		const prompt = textOf(question.prompt ?? question.question);
		const choices = listOf(question.choices ?? question.options);
		if (!prompt || choices.length < 2) return [];
		const letter =
			textOf(question.answer).replace(/[^A-Da-d]/g, '').slice(0, 1).toUpperCase() ||
			(typeof question.answerIndex === 'number'
				? 'ABCD'[Math.max(0, Math.min(choices.length - 1, question.answerIndex))]
				: 'A');
		return [{ prompt, choices, letter }];
	});
	if (!questions.length) return undefined;
	const prompt = questions
		.map((question, index) => {
			const choices = question.choices
				.map((choice, choiceIndex) => `${'ABCD'[choiceIndex] ?? String(choiceIndex + 1)}. ${choice}`)
				.join('\n');
			return `${index + 1}. ${question.prompt}\n${choices}`;
		})
		.join('\n\n');
	return parseWorkbookActivity({
		type: 'written',
		prompt,
		lines: questions.length,
		numbered: true,
		modelAnswer: questions.map((question, index) => `${index + 1}. ${question.letter}`).join('\n')
	});
}

function matchSpec(raw: unknown): WorkbookActivity | undefined {
	const row = record(raw);
	const pairsRaw = Array.isArray(raw) ? raw : (row?.pairs ?? row?.matching ?? row?.terms);
	if (!Array.isArray(pairsRaw)) return undefined;
	const pairs = pairsRaw.flatMap((item) => {
		const pair = record(item);
		if (!pair) return [];
		const left = textOf(pair.left ?? pair.term ?? pair.word ?? pair.key);
		const right = textOf(pair.right ?? pair.definition ?? pair.value);
		if (!left || !right) return [];
		return [{ left, right }];
	});
	if (pairs.length < 2) return undefined;
	return parseWorkbookActivity({
		type: 'table',
		prompt: 'Match each word to its definition. Write the letter from the bank.',
		headers: ['Term', 'Match'],
		rows: pairs.map((pair) => [
			{ mode: 'locked', value: pair.left },
			{ mode: 'blank', value: '' }
		]),
		bank: pairs.map((pair) => pair.right),
		modelAnswer: pairs.map((pair, index) => `${index + 1}. ${pair.left} — ${pair.right}`).join('\n')
	});
}

function clozeSpec(raw: unknown): WorkbookActivity | undefined {
	const row = record(raw);
	if (!row) return undefined;
	let passage = textOf(row.text ?? row.passage);
	const answers = listOf(row.wordBank ?? row.answers ?? row.blanks);
	let next = 0;
	passage = passage.replace(/\{\{\s*blank\s*\}\}/gi, () => {
		next += 1;
		return `{{${next}}}`;
	});
	if (!/\{\{\d+\}\}/.test(passage)) return undefined;
	const bank = answers.length ? answers : undefined;
	return parseWorkbookActivity({
		type: 'cloze',
		prompt: 'Fill each gap from the word bank.',
		text: passage,
		...(bank ? { wordBank: bank } : {}),
		modelAnswer: (bank ?? [])
			.map((word, index) => `${index + 1}. ${word}`)
			.join('\n')
	});
}

function writtenSpec(raw: unknown, lines: number): WorkbookActivity | undefined {
	const row = record(raw);
	const prompt = row ? textOf(row.prompt ?? row.question) : textOf(raw);
	if (!prompt) return undefined;
	const modelAnswer = row ? textOf(row.modelAnswer ?? row.answer ?? row.sample) : '';
	return parseWorkbookActivity({
		type: 'written',
		prompt,
		lines,
		...(modelAnswer ? { modelAnswer } : {})
	});
}

function specFor(verb: string, raw: unknown): WorkbookActivity | undefined {
	if (raw == null) return undefined;
	if (verb === 'check') return checkSpec(raw);
	if (verb === 'identify') return matchSpec(raw);
	if (verb === 'describe') return clozeSpec(raw);
	const writtenLines: Record<string, number> = {
		explain: 3,
		apply: 4,
		analyse: 5,
		evaluate: 6,
		justify: 6,
		create: 8
	};
	return writtenSpec(raw, writtenLines[verb] ?? 3);
}

function teacherLine(verb: string): string {
	switch (verb) {
		case 'check':
			return 'Students answer from the lesson they just read. Take the answers up before the next task.';
		case 'identify':
			return 'Students match each word to a definition in the workbook.';
		case 'describe':
			return 'Students complete the passage from the word bank.';
		case 'create':
			return 'Students make something new from the lesson. Collect the paragraph.';
		default:
			return 'Students answer in the workbook using the lesson, not a new explanation.';
	}
}

function toActivity(
	step: (typeof V2_LADDER)[number],
	spec: WorkbookActivity,
	startMinute: number
): LessonActivity {
	const minutes = Math.min(LESSON_ACTIVITY_MAX_MINUTES, step.minutes);
	const prompt = spec.prompt ?? step.title;
	const answer = spec.modelAnswer ?? '';
	return {
		id: createId('lact'),
		minutes,
		timeLabel: clockRange(startMinute, minutes),
		title: step.title,
		stage: step.stage,
		teacherDoes: teacherLine(step.verb),
		studentsDo: prompt,
		visibleInstructions: prompt,
		questioning: '',
		scaffolding: '',
		eLearning: '',
		transition: '',
		workbookKind: spec.type,
		workbookSpec: spec,
		workbookMaterials: '',
		teacherAnswerKey: answer
	};
}

/** Turn lesson markdown plus the activity JSON into one ASPIRE lesson. */
export function assembleV2Lesson(input: V2LessonInput): LessonPlan {
	const core = input.core.trim();
	if (!core) throw new Error('Version 2 lesson content was empty');
	const root = record(input.activitiesRaw) ?? {};
	const activities: LessonActivity[] = [];
	let cursor = 10;
	for (const step of V2_LADDER) {
		const spec = specFor(step.verb, activityRaw(root, step.verb));
		if (!spec) continue;
		const activity = toActivity(step, spec, cursor);
		activities.push(activity);
		cursor += activity.minutes;
	}
	if (activities.length < MIN_ACTIVITIES) {
		throw new Error('Version 2 activities were incomplete');
	}

	const learningGoal =
		textOf(root.learningGoal) ||
		input.preserve?.learningGoal ||
		firstHeading(core) ||
		`Lesson ${input.lessonNumber}`;
	const title =
		textOf(root.title) || input.preserve?.title || firstHeading(core) || `Lesson ${input.lessonNumber}`;
	const summarise =
		textOf(root.summarise) || 'Revisit the learning goal and the main idea from the lesson.';
	const nextSteps = textOf(root.nextSteps) || input.nextSteps || input.preserve?.culminate.nextSteps || '';
	const smartStart =
		textOf(root.smartStart) ||
		input.preserve?.orientate.smartStart ||
		'Write one thing you already know that connects to this lesson.';

	return {
		id: input.preserve?.id ?? createId('lesson'),
		lessonNumber: input.lessonNumber,
		durationMinutes: LESSON_DURATION_MINUTES,
		title,
		enhancePath: 'knowledge-building',
		learningGoal,
		lessonContent: core,
		generatorVersion: 'v2',
		orientate: {
			smartStart,
			learningGoalDisplay: asICan(textOf(root.learningGoalDisplay), learningGoal)
		},
		enhance: { activities },
		culminate: {
			smartFinish: 'Finish the create task in your workbook.',
			summarise,
			nextSteps
		},
		resources: input.resources,
		lastGenerated: input.lastGenerated,
		generatedWith: input.model,
		enrichedWith: input.model
	};
}

export function buildV2CorePrompt(input: V2PromptContext): string {
	const prior = input.priorLessons.length
		? input.priorLessons
				.map(
					(lesson) =>
						`- Lesson ${lesson.lessonNumber}: ${lesson.title} (${lesson.learningGoal || 'no goal yet'})`
				)
				.join('\n')
		: '(none)';
	return [
		'Write comprehensive lesson content in markdown for one secondary-school lesson.',
		'Use Australian English. Explain the ideas for the students who will read this before they do the workbook.',
		`This is lesson ${input.lessonNumber} of ${input.lessonCount} for the week. Cover one distinct slice of the week's theory and practical work.`,
		'Do not repeat a prior lesson.',
		'',
		'Structure the content with ## headings. Include a learning objective, the key concepts explained in full, one practical example from the week, and a short summary.',
		'Return only the markdown body — no JSON wrapper, no code fences around the whole document.',
		'',
		`Unit: ${input.unitTitle}`,
		`Year: ${input.yearLevel}`,
		`Subject: ${input.subject}`,
		input.description ? `Unit description:\n${input.description}` : '',
		`Week ${input.weekNumber}`,
		input.outlineTheme ? `Outline: ${input.outlineTheme}` : '',
		input.keyTeachingExperiences ? `Key teaching experiences:\n${input.keyTeachingExperiences}` : '',
		input.theory ? `Theory:\n${input.theory}` : '',
		input.prac ? `Practical work:\n${input.prac}` : '',
		input.assessment ? `Assessment:\n${input.assessment}` : '',
		input.resources ? `Resources:\n${input.resources}` : '',
		input.nextWeekOutlineTheme ? `Next week: ${input.nextWeekOutlineTheme}` : '',
		`Prior lessons:\n${prior}`,
		`Teacher notes:\n${input.aiNotes.trim() || '(none)'}`
	]
		.filter((line) => line !== '')
		.join('\n');
}

export function buildV2ActivitiesPrompt(input: V2PromptContext & { core: string }): string {
	return [
		'The lesson is already written below. Create the workbook tasks for that lesson.',
		'Use only ideas from the lesson. Difficulty increases from one task to the next. Do not repeat the same fact.',
		'Call it a workbook. Do not invent links, video ids, or placeholder names.',
		'',
		'Return JSON only, with this shape:',
		'{',
		'  "title": "",',
		'  "learningGoal": "cognitive verb plus the subject matter",',
		'  "learningGoalDisplay": "I can…",',
		'  "smartStart": "one closed retrieval task",',
		'  "summarise": "two sentences that revisit the goal",',
		'  "nextSteps": "what the next lesson will do",',
		'  "check": {"questions":[{"prompt":"","choices":["","","",""],"answer":"B"}]},',
		'  "identify": {"pairs":[{"left":"word","right":"definition"}]},',
		'  "describe": {"text":"A short passage with {{1}} and {{2}}.","wordBank":["word","word"]},',
		'  "explain": {"prompt":"Ask for a couple of sentences.","modelAnswer":"Two sentences."},',
		'  "apply": {"prompt":"Use the idea in a new situation.","modelAnswer":"Two sentences."},',
		'  "analyse": {"prompt":"Break the idea into parts and how they relate.","modelAnswer":"Two sentences."},',
		'  "evaluate": {"prompt":"Judge an example against the idea.","modelAnswer":"Two sentences."},',
		'  "justify": {"prompt":"Defend a choice using the idea.","modelAnswer":"Two sentences."},',
		'  "create": {"prompt":"Make something new from the idea.","modelAnswer":"A short paragraph."}',
		'}',
		'',
		'check: one question for each main section, four choices, and the correct letter in a different position each time.',
		'identify: four different words, each with its own definition.',
		'describe: two or three gaps written as {{1}}, {{2}}, and the missing words in wordBank in blank order.',
		'explain through justify: one question each, answered in a couple of sentences.',
		'create: one task that asks the student to make something new.',
		'',
		`Unit: ${input.unitTitle}`,
		`Lesson ${input.lessonNumber} of ${input.lessonCount}, week ${input.weekNumber}`,
		input.nextWeekOutlineTheme ? `Next week: ${input.nextWeekOutlineTheme}` : '',
		`Teacher notes:\n${input.aiNotes.trim() || '(none)'}`,
		'',
		'Lesson:',
		input.core.trim()
	]
		.filter((line) => line !== '')
		.join('\n');
}
