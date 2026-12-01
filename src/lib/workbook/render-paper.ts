import {
	AlignmentType,
	BorderStyle,
	HeightRule,
	Paragraph,
	Table,
	TableCell,
	TableLayoutType,
	TableRow,
	TextRun,
	WidthType
} from 'docx';
import type { WorkbookActivity } from './types';

type DocChild = Paragraph | Table;

const FULL = 8000;
const nil = { style: BorderStyle.NIL, size: 0, color: 'FFFFFF' };
const hair = { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB' };
const rule = { style: BorderStyle.SINGLE, size: 8, color: '888888' };

function run(
	content: string,
	opts: { bold?: boolean; italics?: boolean; size?: number; color?: string; font?: string } = {}
) {
	return new TextRun({
		text: content,
		font: opts.font ?? 'Arial',
		size: opts.size ?? 22,
		bold: opts.bold,
		italics: opts.italics,
		color: opts.color ?? '000000'
	});
}

function para(
	content: string,
	opts: { bold?: boolean; italics?: boolean; before?: number; after?: number; size?: number } = {}
): Paragraph {
	return new Paragraph({
		spacing: { before: opts.before ?? 0, after: opts.after ?? 60 },
		children: [run(content, opts)]
	});
}

function boxBorders() {
	return { top: hair, bottom: hair, left: hair, right: hair };
}

function lineTable(count: number, width: number): Table {
	const rows = Array.from({ length: Math.max(1, count) }, () =>
		new TableRow({
			cantSplit: true,
			height: { value: 520, rule: HeightRule.ATLEAST },
			children: [
				new TableCell({
					borders: { top: nil, left: nil, right: nil, bottom: rule },
					width: { size: width, type: WidthType.DXA },
					margins: { top: 40, bottom: 0, left: 40, right: 20 },
					children: [
						new Paragraph({
							spacing: { before: 0, after: 0 },
							children: [run('\u00a0')]
						})
					]
				})
			]
		})
	);
	return new Table({
		width: { size: width, type: WidthType.DXA },
		columnWidths: [width],
		layout: TableLayoutType.FIXED,
		rows
	});
}

function labeledLines(label: string, count: number, width = FULL): DocChild[] {
	return [para(label, { bold: true, before: 80, after: 20 }), lineTable(count, width)];
}

function fixedTable(widths: number[], rows: TableRow[]): Table {
	const total = widths.reduce((sum, width) => sum + width, 0);
	return new Table({
		width: { size: total, type: WidthType.DXA },
		columnWidths: widths,
		layout: TableLayoutType.FIXED,
		rows
	});
}

function textCell(text: string, width: number, opts: { bold?: boolean; center?: boolean } = {}): TableCell {
	return new TableCell({
		borders: boxBorders(),
		width: { size: width, type: WidthType.DXA },
		margins: { top: 80, bottom: 80, left: 80, right: 80 },
		children: [
			new Paragraph({
				alignment: opts.center ? AlignmentType.CENTER : AlignmentType.LEFT,
				spacing: { before: 0, after: 0 },
				children: [run(text || '\u00a0', { bold: opts.bold })]
			})
		]
	});
}

/** Printed layouts that are not a plain lined answer. Returns nothing for other kinds. */
export function renderPaperActivity(activity: WorkbookActivity): DocChild[] | null {
	switch (activity.type) {
		case 'odd_one_out':
			return renderOdd(activity.options);
		case 'mistake':
			return renderMistake(activity.sample);
		case 'stems':
			return activity.stems.flatMap((stem) => labeledLines(stem, 2));
		case 'cer':
			return [
				...labeledLines('Claim', 2),
				...labeledLines('Evidence', 2),
				...labeledLines('Reasoning', 2)
			];
		case 'balance':
			return renderBalance(activity.leftLabel, activity.rightLabel, activity.lines);
		case 'frayer':
			return renderFrayer(activity.term);
		case 'trace':
			return renderTrace(activity.steps);
		case 'join':
			return renderJoin(activity.left, activity.right);
		case 'brief':
			return activity.parts.flatMap((part) => labeledLines(part, /step/i.test(part) ? 3 : 2));
		default:
			return null;
	}
}

function renderOdd(options: string[]): DocChild[] {
	const items = (options.length ? options : ['Option A', 'Option B', 'Option C']).slice(0, 4);
	const width = Math.floor(FULL / items.length);
	return [
		para('Circle the odd one out.', { italics: true, after: 80 }),
		fixedTable(
			Array.from({ length: items.length }, () => width),
			[
				new TableRow({
					cantSplit: true,
					height: { value: 700, rule: HeightRule.ATLEAST },
					children: items.map((item) => textCell(item, width, { center: true }))
				})
			]
		),
		...labeledLines('Why it does not belong', 2)
	];
}

function renderMistake(sample: string): DocChild[] {
	const lines = sample
		.replaceAll('\r\n', '\n')
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
	const body = (lines.length ? lines : ['(sample)']).map(
		(line) =>
			new Paragraph({
				spacing: { after: 40 },
				children: [run(line, { font: 'Consolas', size: 20 })]
			})
	);
	return [
		para('Circle the mistake in the sample.', { italics: true, after: 60 }),
		fixedTable(
			[FULL],
			[
				new TableRow({
					cantSplit: true,
					children: [
						new TableCell({
							borders: boxBorders(),
							width: { size: FULL, type: WidthType.DXA },
							margins: { top: 80, bottom: 80, left: 120, right: 120 },
							children: [para('Sample', { bold: true, size: 18, after: 40 }), ...body]
						})
					]
				})
			]
		),
		...labeledLines('Correction', 2)
	];
}

function renderBalance(leftLabel: string, rightLabel: string, lines: number): DocChild[] {
	const half = Math.floor(FULL / 2);
	const inner = half - 200;
	const column = (label: string) =>
		new TableCell({
			borders: boxBorders(),
			width: { size: half, type: WidthType.DXA },
			margins: { top: 60, bottom: 60, left: 80, right: 60 },
			children: [para(label, { bold: true, after: 40 }), lineTable(lines, inner)]
		});
	return [
		fixedTable(
			[half, half],
			[new TableRow({ cantSplit: true, children: [column(leftLabel), column(rightLabel)] })]
		),
		...labeledLines('My decision', 2)
	];
}

function renderFrayer(term: string): DocChild[] {
	const half = Math.floor(FULL / 2);
	const inner = half - 220;
	const cell = (label: string) =>
		new TableCell({
			borders: boxBorders(),
			width: { size: half, type: WidthType.DXA },
			margins: { top: 60, bottom: 40, left: 80, right: 60 },
			children: [para(label, { bold: true, after: 20 }), lineTable(2, inner)]
		});
	const grid = fixedTable(
		[half, half],
		[
			new TableRow({
				cantSplit: true,
				children: [cell('Definition'), cell('Features')]
			}),
			new TableRow({
				cantSplit: true,
				children: [cell('Example'), cell('Non-example')]
			})
		]
	);
	return [...(term ? [para(term, { bold: true, size: 24, after: 80 })] : []), grid];
}

function renderTrace(steps: string[]): DocChild[] {
	const given = steps.length ? steps : ['Step 1', 'Step 2', 'Step 3'];
	const stepW = 3200;
	const outW = FULL - stepW;
	const header = new TableRow({
		cantSplit: true,
		tableHeader: true,
		children: [textCell('Step', stepW, { bold: true }), textCell('What happens', outW, { bold: true })]
	});
	const body = given.map(
		(step) =>
			new TableRow({
				cantSplit: true,
				height: { value: 560, rule: HeightRule.ATLEAST },
				children: [
					textCell(step, stepW),
					new TableCell({
						borders: boxBorders(),
						width: { size: outW, type: WidthType.DXA },
						margins: { top: 40, bottom: 20, left: 60, right: 40 },
						children: [lineTable(1, outW - 160)]
					})
				]
			})
	);
	return [fixedTable([stepW, outW], [header, ...body])];
}

function renderJoin(left: string[], right: string[]): DocChild[] {
	const pairs = Math.max(left.length, right.length, 1);
	const side = 3300;
	const gap = FULL - side * 2;
	const header = new TableRow({
		cantSplit: true,
		children: [
			textCell('Item', side, { bold: true }),
			new TableCell({
				borders: { top: nil, bottom: nil, left: nil, right: nil },
				width: { size: gap, type: WidthType.DXA },
				children: [para(' ')]
			}),
			textCell('Match', side, { bold: true })
		]
	});
	const rows = Array.from({ length: pairs }, (_, index) => {
		const item = left[index] ? `${index + 1}. ${left[index]}` : `${index + 1}.`;
		const match = right[index] ? `${String.fromCharCode(65 + index)}. ${right[index]}` : '';
		return new TableRow({
			cantSplit: true,
			height: { value: 640, rule: HeightRule.ATLEAST },
			children: [
				textCell(item, side),
				new TableCell({
					borders: { top: nil, bottom: nil, left: nil, right: nil },
					width: { size: gap, type: WidthType.DXA },
					children: [para(' ')]
				}),
				textCell(match, side)
			]
		});
	});
	return [
		para('Draw a line from each number to one letter.', { italics: true, after: 80 }),
		fixedTable([side, gap, side], [header, ...rows])
	];
}
