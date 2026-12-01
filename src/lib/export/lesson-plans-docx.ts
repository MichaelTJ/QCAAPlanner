import {
	AlignmentType,
	BorderStyle,
	Document,
	Footer,
	Header,
	HeadingLevel,
	Packer,
	PageBreak,
	PageNumber,
	Paragraph,
	ShadingType,
	Table,
	TableCell,
	TableRow,
	TextRun,
	VerticalAlign,
	WidthType,
	convertInchesToTwip
} from 'docx';
import type {
	LessonActivity,
	LessonEnhancePath,
	LessonPlan,
	TeachingWeek,
	UnitPlan
} from '$lib/types';
import {
	exitTicketFromSmartFinish,
	workbookActivityFromLessonFields
} from '$lib/workbook/parse';
import { handwritingLines, renderWorkbookActivity } from '$lib/workbook/render-docx';
import type { WorkbookActivity } from '$lib/workbook/types';

type DocChild = Paragraph | Table;

const PATH_LABEL: Record<LessonEnhancePath, string> = {
	'skill-building': 'Skill-building (I Do / We Do / You Do)',
	'knowledge-building': 'Knowledge-building (vocabulary / guided notes / generative)'
};

/** Teacher-management phrases that must not appear on the student sheet. */
const TEACHER_SPEAK =
	/\b(laptops?\s+down|eyes?\s+up|observe the model(l?ing)?|observe the teacher|contribute to the class draft|move to the (back|rear)|from the (back|rear) of the room|workbookmaterials|oneNote template|teacher monitors|classroom management)\b[^.]*\.?/gi;

function text(value: unknown): string {
	if (value == null) return '';
	return String(value).trim();
}

function workbookWording(value: string): string {
	return value
		.replace(/\bdigital workbooks?\b/gi, 'workbook')
		.replace(/\bDigital Workbooks?\b/g, 'Workbook');
}

function studentSafe(value: string): string {
	return workbookWording(value)
		.replace(TEACHER_SPEAK, '')
		.replace(/\s{2,}/g, ' ')
		.replace(/\s+\./g, '.')
		.trim();
}

/** Prefer visible "I can…" goal; coerce cognitive-verb goals into that form. */
function asICanGoal(lesson: LessonPlan): string {
	const display = text(lesson.orientate?.learningGoalDisplay);
	const fallback = text(lesson.learningGoal);
	let goal = display || fallback;
	if (!goal) return '';
	goal = workbookWording(goal).replace(/\.$/, '');
	if (/^i can\b/i.test(goal)) {
		return goal.replace(/^i can/i, 'I can');
	}
	return `I can ${goal.charAt(0).toLowerCase()}${goal.slice(1)}`;
}

const INK = '1B3A4B';
const MUTED = '5C7280';
const PAGE = 9000;

const READ = { fill: 'E7F3F7', accent: '1F6F8B' };
const START = { fill: 'F3F0FA', accent: '5C4D7A' };
const FINISH = { fill: 'F8F1E7', accent: '9A5B2F' };
const ANSWER = { fill: 'FBF6E8', accent: '8A6A2F' };

const ACTIVITY_BAND = {
	recall: { fill: 'E7F3F7', accent: '1F6F8B', label: 'Recall' },
	use: { fill: 'E6F5F0', accent: '0E7C66', label: 'Use' },
	judge: { fill: 'FBF3E4', accent: 'B86E00', label: 'Judge' },
	make: { fill: 'F8EBEB', accent: '9C3B4A', label: 'Make' }
} as const;

function run(
	content: string,
	opts: { bold?: boolean; italics?: boolean; size?: number; color?: string } = {}
) {
	return new TextRun({
		text: content,
		font: 'Arial',
		size: opts.size ?? 22,
		bold: opts.bold,
		italics: opts.italics,
		color: opts.color
	});
}

function para(
	content: string,
	opts: { bold?: boolean; italics?: boolean; after?: number; before?: number; size?: number; color?: string } = {}
): Paragraph {
	return new Paragraph({
		spacing: { after: opts.after ?? 120, before: opts.before ?? 0 },
		children: [run(content, opts)]
	});
}

function rich(
	children: TextRun[],
	opts: { after?: number; before?: number } = {}
): Paragraph {
	return new Paragraph({
		spacing: { after: opts.after ?? 80, before: opts.before ?? 0 },
		children
	});
}

function heading(content: string, level: (typeof HeadingLevel)[keyof typeof HeadingLevel]): Paragraph {
	const size =
		level === HeadingLevel.HEADING_1
			? 32
			: level === HeadingLevel.HEADING_2
				? 28
				: level === HeadingLevel.HEADING_3
					? 24
					: 22;
	return new Paragraph({
		heading: level,
		spacing: { before: level === HeadingLevel.HEADING_4 ? 280 : 240, after: 120 },
		children: [run(content, { bold: true, size, color: INK })]
	});
}

function kicker(label: string, color = INK): Paragraph {
	return new Paragraph({
		spacing: { before: 280, after: 80 },
		children: [run(label.toUpperCase(), { bold: true, size: 18, color })]
	});
}

type PanelTone = { fill: string; accent: string };

function panel(children: DocChild[], tone: PanelTone): Table {
	return new Table({
		width: { size: PAGE, type: WidthType.DXA },
		columnWidths: [PAGE],
		rows: [
			new TableRow({
				children: [
					new TableCell({
						borders: {
							top: { style: BorderStyle.SINGLE, size: 4, color: tone.accent },
							bottom: { style: BorderStyle.SINGLE, size: 4, color: tone.accent },
							right: { style: BorderStyle.SINGLE, size: 4, color: tone.accent },
							left: { style: BorderStyle.SINGLE, size: 20, color: tone.accent }
						},
						width: { size: PAGE, type: WidthType.DXA },
						margins: {
							top: convertInchesToTwip(0.06),
							bottom: convertInchesToTwip(0.08),
							left: convertInchesToTwip(0.14),
							right: convertInchesToTwip(0.12)
						},
						children: children.length ? children : [para(' ')]
					})
				]
			})
		]
	});
}

function markdownRuns(line: string, color = INK): TextRun[] {
	const source = workbookWording(line).replace(/`([^`]+)`/g, '$1');
	const runs: TextRun[] = [];
	const pattern = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
	let cursor = 0;
	for (const match of source.matchAll(pattern)) {
		const index = match.index ?? 0;
		if (index > cursor) runs.push(run(source.slice(cursor, index), { color }));
		if (match[1]) runs.push(run(match[1], { bold: true, color }));
		else if (match[2]) runs.push(run(match[2], { italics: true, color }));
		cursor = index + match[0].length;
	}
	if (cursor < source.length) runs.push(run(source.slice(cursor), { color }));
	return runs.length ? runs : [run(source, { color })];
}

function activityBand(activity: LessonActivity): (typeof ACTIVITY_BAND)[keyof typeof ACTIVITY_BAND] {
	const title = activity.title.toLowerCase();
	if (/^check\b|match the words|\bremember\b|\bidentify\b|\bdescribe\b/.test(title)) {
		return ACTIVITY_BAND.recall;
	}
	if (/\bexplain\b|\bapply\b/.test(title)) return ACTIVITY_BAND.use;
	if (/\banalyse\b|\banalyze\b|\bevaluate\b|\bjustify\b/.test(title)) return ACTIVITY_BAND.judge;
	if (/\bcreate\b/.test(title)) return ACTIVITY_BAND.make;
	if (activity.stage === 'vocabulary') return ACTIVITY_BAND.recall;
	if (activity.stage === 'guided-notes' || activity.stage === 'i-do' || activity.stage === 'we-do') {
		return ACTIVITY_BAND.use;
	}
	return ACTIVITY_BAND.judge;
}

function paragraphsFrom(content: string): Paragraph[] {
	const trimmed = text(content);
	if (!trimmed) return [];
	return trimmed.split(/\r?\n/).map((line) => para(line || ' '));
}

/** True when two workbook strings are the same once spacing is ignored. */
function sameWorkbookText(left: string, right: string): boolean {
	const norm = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();
	const a = norm(left);
	const b = norm(right);
	return a !== '' && a === b;
}

/** The lesson students read, set apart from the tasks that follow it. */
function lessonContentBlocks(source: string): DocChild[] {
	const raw = text(source);
	if (!raw) return [];
	const body: DocChild[] = [
		rich(
			[
				run('READ', { bold: true, size: 18, color: '000000' }),
				run('    The lesson', { size: 18, color: '000000' })
			],
			{ after: 120 }
		)
	];
	for (const line of raw.replaceAll('\r\n', '\n').split('\n')) {
		const trimmed = line.trim();
		if (!trimmed || /^(-{3,}|\*{3,})$/.test(trimmed)) continue;
		const headingMatch = /^(#{1,3})\s+(.*)$/.exec(trimmed);
		if (headingMatch?.[2]) {
			body.push(
				para(workbookWording(headingMatch[2].replace(/[#*_]/g, '')), {
					bold: true,
					size: headingMatch[1].length <= 2 ? 26 : 22,
					color: '000000',
					before: 140,
					after: 60
				})
			);
			continue;
		}
		const isBullet = /^[-*]\s+/.test(trimmed);
		body.push(
			new Paragraph({
				spacing: { after: 80 },
				children: [
					...(isBullet ? [run('•  ', { color: '000000' })] : []),
					...markdownRuns(trimmed.replace(/^[-*]\s+/, ''), '000000')
				]
			})
		);
	}
	return [panel(body, READ)];
}

function labeled(label: string, content: string): Paragraph[] {
	const body = paragraphsFrom(content);
	if (!body.length) return [];
	return [para(label, { bold: true, after: 60, before: 80 }), ...body];
}

/** Strip Wait-Time stage directions from questioning text. */
function stripWaitTimeScripts(raw: string): string {
	return raw
		.replace(/\(?\s*Question\s*,?\s*Pause\s*,?\s*Name\s*[:.]?\s*\)?/gi, '')
		.replace(/\bPause\.?\s*Name:\s*\[[^\]]*\]\.?/gi, '')
		.replace(/\bPause\.?\s*Name:\s*[A-Za-z][A-Za-z\-']*\.?/gi, '')
		.replace(/\bName:\s*\[[^\]]*\]\.?/gi, '')
		.replace(/\bWait\s*Time\b[^.]*\.?/gi, '')
		.replace(/\bScript:\s*/gi, '')
		.replace(/\s{2,}/g, ' ')
		.replace(/\s+([,.;:])/g, '$1')
		.trim();
}

/**
 * Format questioning as multiple Q + Expected pairs for the teacher doc.
 */
function questioningBlocks(raw: string): Paragraph[] {
	const cleaned = stripWaitTimeScripts(workbookWording(raw));
	if (!cleaned) return [];

	const pairs: Array<{ q: string; a: string }> = [];
	// "…? (Expected: …)" / "…? Expected: …" / "…? Sample: …"
	const pairedRe =
		/([^?]+?\?)\s*(?:\((?:Expected(?:\s+answer)?|Sample|Expectation)\s*[:\-–]\s*([^)]+)\)|(?:Expected(?:\s+answer)?|Sample|Expectation)\s*[:\-–]\s*([^.]+)\.?)/gi;
	let m: RegExpExecArray | null;
	const consumed: Array<{ start: number; end: number }> = [];
	while ((m = pairedRe.exec(cleaned)) !== null) {
		pairs.push({
			q: m[1].replace(/^\d+[\).:\s]+/, '').trim(),
			a: (m[2] || m[3] || '').trim().replace(/\.$/, '')
		});
		consumed.push({ start: m.index, end: m.index + m[0].length });
	}

	// Also pick up bare questions with no expected answer attached
	const bareRe = /([^?]+?\?)/g;
	while ((m = bareRe.exec(cleaned)) !== null) {
		const already = consumed.some((c) => m!.index >= c.start && m!.index < c.end);
		if (already) continue;
		const q = m[1].replace(/^\d+[\).:\s]+/, '').trim();
		if (q.length > 8) pairs.push({ q, a: '' });
	}

	if (!pairs.length) {
		return labeled('Questioning', cleaned);
	}

	const out: Paragraph[] = [para('Questioning', { bold: true, before: 80, after: 60 })];
	pairs.forEach((p, i) => {
		out.push(para(`Q${i + 1}. ${p.q}`, { after: 40 }));
		if (p.a) {
			out.push(para(`Expected: ${p.a}`, { italics: true, after: 100 }));
		}
	});
	return out;
}

/** Avoid printing literal "[object Object]" left by a bad stringify. */
function answerKeyText(activity: LessonActivity): string {
	const raw = text(activity.teacherAnswerKey);
	if (raw && raw !== '[object Object]') return workbookWording(raw);
	const model = activity.workbookSpec?.modelAnswer;
	if (typeof model === 'string' && model.trim()) return workbookWording(model.trim());
	// Last resort: scaffolding often holds the worked definitions
	const scaf = text(activity.scaffolding);
	if (scaf) return workbookWording(scaf);
	return '';
}

function pageBreak(): Paragraph {
	return new Paragraph({ children: [new PageBreak()] });
}

function writingLines(count: number): Table[] {
	return [handwritingLines(count)];
}

/** Lines of handwriting for a short written task. Ladder titles set the count. */
function writingRoom(title: string): number | undefined {
	const name = title.trim().toLowerCase();
	if (/^(describe|remember)\b/.test(name)) return 1;
	if (/^explain\b/.test(name)) return 3;
	if (/^apply\b/.test(name)) return 4;
	if (/^(analyse|analyze)\b/.test(name)) return 5;
	if (/^(evaluate|justify)\b/.test(name)) return 6;
	if (/^create\b/.test(name)) return 8;
	return undefined;
}

function withWritingRoom(activity: LessonActivity, spec: WorkbookActivity): WorkbookActivity {
	if (spec.type !== 'written' || spec.numbered || spec.sections?.length) return spec;
	const lines = writingRoom(activity.title);
	if (lines == null) return spec;
	return { ...spec, lines };
}

export function weeksWithLessons(plan: UnitPlan): TeachingWeek[] {
	return [...plan.teachingSequence]
		.filter((week) => (week.lessons?.length ?? 0) > 0)
		.sort((a, b) => Number(a.week.value) - Number(b.week.value));
}

function sortedLessons(week: TeachingWeek): LessonPlan[] {
	return [...(week.lessons ?? [])].sort((a, b) => a.lessonNumber - b.lessonNumber);
}

function unitSubtitle(plan: UnitPlan): string {
	const yearLevel = plan.yearLevel.value === '' ? '' : `Year ${plan.yearLevel.value}`;
	const unitNumber = plan.unitNumber.value === '' ? '' : `Unit ${plan.unitNumber.value}`;
	return [yearLevel, text(plan.subject.value), unitNumber].filter(Boolean).join('  ·  ');
}

function looksLikeClockRange(label: string): boolean {
	return /\d{1,2}\s*[:.]\s*\d{2}/.test(label);
}

/** Stage aliases wrongly stuffed into timeLabel by the model (e.g. "I Do: Modeling"). */
function looksLikeStageAlias(label: string): boolean {
	if (looksLikeClockRange(label)) return false;
	return /\b(i\s*do|we\s*do|you\s*do|vocabulary|guided[- ]?notes?|generative|model(l?ing)?|competitor study)\b/i.test(
		label
	);
}

function activityTiming(activity: LessonActivity): string {
	const rawLabel = text(activity.timeLabel);
	if (looksLikeClockRange(rawLabel)) return rawLabel;
	if (activity.minutes) return `${activity.minutes} min`;
	if (rawLabel && !looksLikeStageAlias(rawLabel)) return rawLabel;
	return '';
}

function resolveActivityWidget(activity: LessonActivity) {
	return workbookActivityFromLessonFields({
		workbookSpec: activity.workbookSpec,
		workbookMaterials: activity.workbookMaterials,
		workbookKind: activity.workbookKind,
		scaffolding: activity.scaffolding,
		title: activity.title,
		visibleInstructions: activity.visibleInstructions,
		studentsDo: activity.studentsDo
	});
}

function pageNumberFooter(label: string): Footer {
	return new Footer({
		children: [
			new Paragraph({
				alignment: AlignmentType.RIGHT,
				children: [
					run(`${label}  ·  Page `, { size: 16, italics: true, color: MUTED }),
					new TextRun({
						children: [PageNumber.CURRENT],
						font: 'Arial',
						size: 16,
						color: MUTED
					})
				]
			})
		]
	});
}

function coverPage(opts: {
	school: string;
	eyebrow: string;
	title: string;
	subtitle: string;
	extra?: string[];
}): Paragraph[] {
	return [
		para(opts.school, { bold: true, after: 40, color: READ.accent, size: 20 }),
		para(opts.eyebrow, { after: 160, color: MUTED, size: 18 }),
		new Paragraph({
			border: { bottom: { style: BorderStyle.SINGLE, size: 16, color: INK, space: 8 } },
			spacing: { after: 160 },
			children: [run(opts.title, { bold: true, size: 48, color: INK })]
		}),
		para(opts.subtitle, { after: 200, color: MUTED }),
		...((opts.extra ?? []).map((line) => para(line, { color: INK, after: 60 })))
	];
}

function lessonBanner(weekLabel: string, lesson: LessonPlan, extra = ''): Table {
	const goal = asICanGoal(lesson);
	const duration = lesson.durationMinutes || 60;
	const meta = [weekLabel, `Lesson ${lesson.lessonNumber}`, `${duration} min`, extra]
		.filter(Boolean)
		.join('   ·   ');
	return panel(
		[
			para(meta.toUpperCase(), { bold: true, size: 16, color: '000000', after: 60 }),
			para(lesson.title || 'Untitled lesson', { bold: true, size: 36, color: '000000', after: 60 }),
			...(goal ? [para(goal, { italics: true, size: 22, color: '000000', after: 20 })] : [])
		],
		{ fill: INK, accent: INK }
	);
}

function activityBanner(index: number, activity: LessonActivity): Table {
	const band = activityBand(activity);
	const timing = activityTiming(activity);
	const numberWidth = 900;
	const textWidth = PAGE - numberWidth;
	return new Table({
		width: { size: PAGE, type: WidthType.DXA },
		columnWidths: [numberWidth, textWidth],
		rows: [
			new TableRow({
				cantSplit: true,
				children: [
					new TableCell({
						borders: {
							top: { style: BorderStyle.SINGLE, size: 4, color: band.accent },
							bottom: { style: BorderStyle.SINGLE, size: 4, color: band.accent },
							left: { style: BorderStyle.SINGLE, size: 4, color: band.accent },
							right: { style: BorderStyle.NIL, size: 0, color: band.accent }
						},
						width: { size: numberWidth, type: WidthType.DXA },
						shading: { fill: band.accent, type: ShadingType.CLEAR, color: 'auto' },
						margins: { top: 80, bottom: 80, left: 60, right: 40 },
						verticalAlign: VerticalAlign.CENTER,
						children: [
							new Paragraph({
								alignment: AlignmentType.CENTER,
								children: [
									run(String(index + 1).padStart(2, '0'), {
										bold: true,
										size: 28,
										color: 'FFFFFF'
									})
								]
							})
						]
					}),
					new TableCell({
						borders: {
							top: { style: BorderStyle.SINGLE, size: 4, color: band.accent },
							bottom: { style: BorderStyle.SINGLE, size: 4, color: band.accent },
							right: { style: BorderStyle.SINGLE, size: 4, color: band.accent },
							left: { style: BorderStyle.NIL, size: 0, color: band.accent }
						},
						width: { size: textWidth, type: WidthType.DXA },
						shading: { fill: band.accent, type: ShadingType.CLEAR, color: 'auto' },
						margins: { top: 70, bottom: 70, left: 140, right: 120 },
						children: [
							para(activity.title || 'Activity', {
								bold: true,
								size: 24,
								color: 'FFFFFF',
								after: 20
							}),
							para([band.label, timing].filter(Boolean).join('   ·   '), {
								size: 16,
								color: 'F4FBFC',
								after: 0
							})
						]
					})
				]
			})
		]
	});
}

/** Word drops the gap between two tables unless a real paragraph sits between them. */
function blockGap(): Paragraph {
	return new Paragraph({
		spacing: { before: 200, after: 280 },
		children: [run('\u00a0', { size: 8 })]
	});
}

/**
 * Teacher activity block.
 * teacherDoes is generated but intentionally not printed for now (kept in JSON for later).
 */
function answerPanel(answer: string): DocChild[] {
	const body = paragraphsFrom(answer);
	if (!body.length) return [];
	return [
		panel(
			[
				rich(
					[
						run('ANSWERS', { bold: true, size: 18, color: ANSWER.accent }),
						run('    Teacher only', { italics: true, size: 18, color: MUTED })
					],
					{ after: 80 }
				),
				...body
			],
			ANSWER
		),
		blockGap()
	];
}

function workbookCard(activity: LessonActivity, index: number): DocChild[] {
	const workbookSpec = resolveActivityWidget(activity);
	const ready = workbookSpec ? withWritingRoom(activity, workbookSpec) : undefined;
	const band = activityBand(activity);
	const inner: DocChild[] = [];
	if (ready) inner.push(...renderWorkbookActivity(ready));
	else if (text(activity.workbookMaterials)) {
		inner.push(...paragraphsFrom(workbookWording(activity.workbookMaterials ?? '')));
	} else {
		inner.push(
			para('This activity has no workbook yet.', { italics: true, color: MUTED, after: 60 }),
			...writingLines(3)
		);
	}
	return [activityBanner(index, activity), panel(inner, band), para(' ', { after: 40 })];
}

function teacherActivity(activity: LessonActivity, index: number): DocChild[] {
	const workbookSpec = resolveActivityWidget(activity);
	const widgetPrompt = workbookSpec?.prompt ?? '';
	const studentsDo = text(activity.studentsDo);
	const visible = text(activity.visibleInstructions);
	return [
		...workbookCard(activity, index),
		...questioningBlocks(activity.questioning),
		...(sameWorkbookText(studentsDo, widgetPrompt)
			? []
			: labeled('Students do', workbookWording(studentsDo))),
		...(sameWorkbookText(visible, widgetPrompt) || sameWorkbookText(visible, studentsDo)
			? []
			: labeled('Visible instructions', workbookWording(visible))),
		...labeled('Scaffolding', workbookWording(activity.scaffolding)),
		...answerPanel(answerKeyText(activity)),
		...labeled('Transition', workbookWording(activity.transition))
	];
}

/** Coloured title bar, same shape as an activity heading. */
function sectionTitleBar(title: string, subtitle: string, accent: string): Table {
	return new Table({
		width: { size: PAGE, type: WidthType.DXA },
		columnWidths: [PAGE],
		rows: [
			new TableRow({
				cantSplit: true,
				children: [
					new TableCell({
						borders: {
							top: { style: BorderStyle.SINGLE, size: 4, color: accent },
							bottom: { style: BorderStyle.SINGLE, size: 4, color: accent },
							left: { style: BorderStyle.SINGLE, size: 4, color: accent },
							right: { style: BorderStyle.SINGLE, size: 4, color: accent }
						},
						width: { size: PAGE, type: WidthType.DXA },
						shading: { fill: accent, type: ShadingType.CLEAR, color: 'auto' },
						margins: { top: 70, bottom: 70, left: 140, right: 120 },
						children: [
							para(title, {
								bold: true,
								size: 24,
								color: 'FFFFFF',
								after: subtitle ? 20 : 0
							}),
							...(subtitle ? [para(subtitle, { size: 16, color: 'F4FBFC', after: 0 })] : [])
						]
					})
				]
			})
		]
	});
}

function startPanel(textValue: string, lines: DocChild[] = []): DocChild[] {
	const body = paragraphsFrom(studentSafe(textValue));
	if (!body.length && !lines.length) return [];
	return [
		sectionTitleBar('Start', 'Before the lesson', START.accent),
		panel([...body, ...lines], START)
	];
}

function finishPanel(parts: Array<{ label: string; value: string }>, lines: DocChild[] = []): DocChild[] {
	const body = parts.flatMap((part) => {
		const rows = paragraphsFrom(studentSafe(part.value));
		if (!rows.length) return [];
		return [para(part.label, { bold: true, color: FINISH.accent, before: 80, after: 40 }), ...rows];
	});
	if (!body.length && !lines.length) return [];
	return [
		panel(
			[
				rich(
					[
						run('FINISH', { bold: true, size: 18, color: FINISH.accent }),
						run('    Close the lesson', { size: 18, color: MUTED })
					],
					{ after: 40 }
				),
				...body,
				...lines
			],
			FINISH
		)
	];
}

function teacherLesson(weekLabel: string, lesson: LessonPlan): DocChild[] {
	const path = PATH_LABEL[lesson.enhancePath] ?? lesson.enhancePath;
	return [
		para(' ', { after: 80 }),
		lessonBanner(weekLabel, lesson, path),
		...startPanel(lesson.orientate?.smartStart ?? ''),
		...lessonContentBlocks(lesson.lessonContent ?? ''),
		kicker('Activities', INK),
		...(lesson.enhance?.activities ?? []).flatMap((activity, index) => teacherActivity(activity, index)),
		...finishPanel([
			{ label: 'Smart finish', value: lesson.culminate?.smartFinish ?? '' },
			{ label: 'Summarise', value: lesson.culminate?.summarise ?? '' },
			{ label: 'Next', value: lesson.culminate?.nextSteps ?? '' }
		]),
		...labeled('Resources', workbookWording(lesson.resources))
	];
}

/** Drop instructions that only tell students to add headers already printed on the widget. */
function stripRedundantWidgetInstructions(prompt: string, spec: NonNullable<ReturnType<typeof resolveActivityWidget>>): string {
	let next = prompt;
	if (spec.type === 'table' && spec.headers.length) {
		next = next
			.replace(/\b(label|add|write|fill in|complete)\s+(the\s+)?headers?\b[^.?!]*[.?!]/gi, '')
			.replace(/\bheaders?\s+(of\s+your\s+)?(matrix|table)\s+(as|with|should be)\b[^.?!]*[.?!]/gi, '')
			.replace(/\blabel\s+[^.]{0,80}\bas\s+['"][^'"]+['"][^.?!]*[.?!]/gi, '');
		// If every named header is already in the table and the sentence is only about labelling them, drop leftover fragments
		const lower = next.toLowerCase();
		const onlyHeadersLeft = spec.headers.every((h) => lower.includes(h.toLowerCase()))
			&& !/\b(tick|compare|rate|justify|complete the|fill|write about|explain)\b/i.test(next);
		if (onlyHeadersLeft && /['"]/.test(next)) {
			next = '';
		}
	}
	if (spec.type === 'checklist' && spec.items.length) {
		next = next.replace(/\b(copy|write|add)\s+(the\s+)?(checklist|criteria)\b[^.?!]*[.?!]/gi, '');
	}
	return next.replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim();
}

/** Student payload: the activity card, plus any instruction the widget does not already show. */
function studentActivity(activity: LessonActivity, index: number): DocChild[] {
	const workbookSpec = resolveActivityWidget(activity);
	let prompt =
		studentSafe(activity.visibleInstructions) ||
		studentSafe(activity.studentsDo);
	if (prompt && workbookSpec) {
		prompt = stripRedundantWidgetInstructions(prompt, workbookSpec);
	}
	if (!prompt && workbookSpec?.prompt) {
		prompt = studentSafe(workbookSpec.prompt);
	}
	const widgetPrompt = workbookSpec?.prompt ? studentSafe(workbookSpec.prompt) : '';
	const shouldPrintPrompt =
		Boolean(prompt) &&
		(!widgetPrompt || prompt.toLowerCase() !== widgetPrompt.toLowerCase());
	return [
		...(shouldPrintPrompt ? paragraphsFrom(prompt) : []),
		...workbookCard(activity, index)
	];
}

function studentLesson(weekLabel: string, lesson: LessonPlan): DocChild[] {
	const start = lesson.orientate?.smartStart ?? '';
	const rankingHint = /rank/i.test(start);
	const exit = exitTicketFromSmartFinish(lesson.culminate?.smartFinish ?? '');
	return [
		para(' ', { after: 80 }),
		lessonBanner(weekLabel, lesson),
		...startPanel(start, rankingHint ? writingLines(6) : writingLines(4)),
		...lessonContentBlocks(lesson.lessonContent ?? ''),
		kicker('Activities', INK),
		...(lesson.enhance?.activities ?? []).flatMap((activity, index) => studentActivity(activity, index)),
		...finishPanel(
			[
				...(exit ? [] : [{ label: 'To finish', value: lesson.culminate?.smartFinish ?? '' }]),
				{ label: 'Next lesson', value: lesson.culminate?.nextSteps ?? '' }
			],
			exit ? renderWorkbookActivity(exit) : writingLines(4)
		)
	];
}

async function pack(children: DocChild[], opts: { header: string; footer: string }): Promise<Buffer> {
	const doc = new Document({
		styles: {
			default: {
				document: {
					run: { font: 'Arial', size: 22 }
				}
			},
			paragraphStyles: [
				{
					id: 'Heading1',
					name: 'Heading 1',
					basedOn: 'Normal',
					next: 'Normal',
					run: { font: 'Arial', size: 32, bold: true },
					paragraph: { spacing: { before: 240, after: 120 } }
				},
				{
					id: 'Heading2',
					name: 'Heading 2',
					basedOn: 'Normal',
					next: 'Normal',
					run: { font: 'Arial', size: 28, bold: true },
					paragraph: { spacing: { before: 240, after: 120 } }
				},
				{
					id: 'Heading3',
					name: 'Heading 3',
					basedOn: 'Normal',
					next: 'Normal',
					run: { font: 'Arial', size: 24, bold: true },
					paragraph: { spacing: { before: 200, after: 100 } }
				},
				{
					id: 'Heading4',
					name: 'Heading 4',
					basedOn: 'Normal',
					next: 'Normal',
					run: { font: 'Arial', size: 22, bold: true },
					paragraph: { spacing: { before: 280, after: 120 } }
				}
			]
		},
		sections: [
			{
				properties: {
					page: {
						margin: {
							top: convertInchesToTwip(0.7),
							bottom: convertInchesToTwip(0.7),
							left: convertInchesToTwip(0.75),
							right: convertInchesToTwip(0.75)
						}
					}
				},
				headers: {
					default: new Header({
						children: [
							new Paragraph({
								border: {
									bottom: {
										style: BorderStyle.SINGLE,
										size: 6,
										color: 'CCCCCC',
										space: 4
									}
								},
								children: [run(opts.header, { size: 16, italics: true })]
							})
						]
					})
				},
				footers: { default: pageNumberFooter(opts.footer) },
				children
			}
		]
	});
	return Packer.toBuffer(doc);
}

export async function buildLessonPlansTeacherDocx(
	plan: UnitPlan,
	school = "St Brendan's College (Yeppoon)"
): Promise<Buffer> {
	const weeks = weeksWithLessons(plan);
	if (!weeks.length) throw new Error('No lesson plans to export');

	const children: DocChild[] = [
		...coverPage({
			school,
			eyebrow: 'Teacher document  ·  ASPIRE (Orientate → Enhance → Culminate)',
			title: text(plan.unitTitle.value) || 'Unit',
			subtitle: unitSubtitle(plan),
			extra: [
				'60-minute lessons using Orientate / Enhance / Culminate (SMART start & finish).',
				'Includes questioning, scaffolding/definitions, rendered workbook artefacts, and answer keys.',
				'Teacher delivery scripts (teacherDoes) are stored in the app but not printed in this export.'
			]
		}),
		pageBreak()
	];

	for (const [index, week] of weeks.entries()) {
		if (index > 0) children.push(pageBreak());
		const weekLabel = `Week ${week.week.value}`;
		children.push(kicker(`Week ${week.week.value}`, INK));
		const theme = text(week.outlineTheme?.value);
		if (theme) children.push(...labeled('Week outline', theme));
		for (const lesson of sortedLessons(week)) {
			children.push(...teacherLesson(weekLabel, lesson));
		}
	}

	return pack(children, {
		header: `${school}  ·  ${text(plan.unitTitle.value) || 'Unit'}  ·  Teacher lesson plans`,
		footer: 'Teacher'
	});
}

export async function buildLessonPlansStudentDocx(
	plan: UnitPlan,
	school = "St Brendan's College (Yeppoon)"
): Promise<Buffer> {
	const weeks = weeksWithLessons(plan);
	if (!weeks.length) throw new Error('No lesson plans to export');

	const children: DocChild[] = [
		...coverPage({
			school,
			eyebrow: 'Student workbook',
			title: text(plan.unitTitle.value) || 'Unit',
			subtitle: unitSubtitle(plan),
			extra: [
				'Name: ________________________________    Class: ________',
				'Write in pencil. Keep this workbook for the whole unit.'
			]
		})
	];

	for (const week of weeks) {
		const weekLabel = `Week ${week.week.value}`;
		for (const lesson of sortedLessons(week)) {
			children.push(pageBreak());
			children.push(...studentLesson(weekLabel, lesson));
		}
	}

	return pack(children, {
		header: `${text(plan.unitTitle.value) || 'Unit'}  ·  Student workbook`,
		footer: 'Student'
	});
}
