import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import AdmZip from 'adm-zip';
import { buildLessonPlansStudentDocx, buildLessonPlansTeacherDocx } from './export/lesson-plans-docx';
import { parseWorkbookActivity } from './workbook/parse';
import type { LessonActivity, LessonPlan, UnitPlan } from './types';

function activity(partial: Partial<LessonActivity> & Pick<LessonActivity, 'id' | 'title'>): LessonActivity {
	return {
		minutes: 4,
		timeLabel: '0:10–0:14',
		stage: 'generative',
		teacherDoes: '',
		studentsDo: '',
		visibleInstructions: '',
		questioning: '',
		scaffolding: '',
		eLearning: '',
		transition: '',
		workbookMaterials: '',
		teacherAnswerKey: '',
		...partial
	};
}

const specs = [
	parseWorkbookActivity({
		type: 'odd_one_out',
		prompt: 'Which item is not a hardware part?',
		options: ['mCore', 'Motor', 'Chassis', 'Wait block'],
		modelAnswer: 'Wait block. It is a program step, not hardware.'
	}),
	parseWorkbookActivity({
		type: 'mistake',
		prompt: 'Find the mistake in this drive plan.',
		sample: 'Both motors forward\nWAIT 0 seconds\nTurn right',
		modelAnswer: 'The wait is zero, so the robot never drives forward.'
	}),
	parseWorkbookActivity({
		type: 'stems',
		prompt: 'Explain why the first drive should be slow.',
		stems: ['Because', 'But', 'So'],
		modelAnswer: 'Because the wheels slip at full power.'
	}),
	parseWorkbookActivity({
		type: 'cer',
		prompt: 'Justify a low motor power.',
		modelAnswer: 'Claim: Low power is safer.'
	}),
	parseWorkbookActivity({
		type: 'balance',
		prompt: 'Is full power a good search speed?',
		leftLabel: 'For',
		rightLabel: 'Against',
		lines: 3,
		modelAnswer: 'Decision: No.'
	}),
	parseWorkbookActivity({
		type: 'frayer',
		prompt: 'Describe this term.',
		term: 'Actuator',
		modelAnswer: 'Definition: A device that turns power into motion.'
	}),
	parseWorkbookActivity({
		type: 'trace',
		prompt: 'Write what happens at each step.',
		steps: ['Both motors at power 80', 'Wait 2 seconds', 'Both motors off'],
		modelAnswer: '1. The robot creeps forward.'
	}),
	parseWorkbookActivity({
		type: 'join',
		prompt: 'Draw a line from each word to its meaning.',
		left: ['mCore', 'Actuator'],
		right: ['Turns power into motion', 'The control board'],
		modelAnswer: '1-B, 2-A'
	}),
	parseWorkbookActivity({
		type: 'brief',
		prompt: 'Plan a straight drive and a stop.',
		parts: ['Goal', 'Steps', 'How I will check'],
		modelAnswer: 'Goal: Travel straight, then stop.'
	})
];

const lesson: LessonPlan = {
	id: 'lesson-paper',
	lessonNumber: 1,
	durationMinutes: 60,
	title: 'Paper layouts',
	enhancePath: 'knowledge-building',
	learningGoal: 'Use a workbook page',
	orientate: { smartStart: 'Name one robot part.', learningGoalDisplay: 'I can use a workbook page' },
	enhance: {
		activities: specs.map((spec, index) =>
			activity({
				id: `paper-${index}`,
				title: spec?.type ?? 'Task',
				studentsDo: spec?.prompt ?? '',
				visibleInstructions: spec?.prompt ?? '',
				workbookKind: spec?.type,
				workbookSpec: spec,
				teacherAnswerKey: spec?.modelAnswer ?? ''
			})
		)
	},
	culminate: { smartFinish: '', summarise: '', nextSteps: '' },
	resources: '',
	lessonContent: '## Layouts\n\nEach task uses a different page.'
};

const plan = {
	unitTitle: { value: 'Robotics' },
	yearLevel: { value: 8 },
	subject: { value: 'Digital Technologies' },
	unitNumber: { value: 3 },
	teachingSequence: [{ id: 'week-1', week: { value: 1 }, lessons: [lesson] }]
} as UnitPlan;

function texts(buffer: Buffer): string[] {
	const xml = new AdmZip(buffer).getEntry('word/document.xml')!.getData().toString('utf8');
	return [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((match) => match[1] ?? '');
}

describe('paper workbook layouts', () => {
	it('prints each layout and keeps the teacher key off the student page', async () => {
		const student = texts(await buildLessonPlansStudentDocx(plan, 'Test School'));
		const teacher = texts(await buildLessonPlansTeacherDocx(plan, 'Test School'));
		for (const label of [
			'Circle the odd one out.',
			'Why it does not belong',
			'Circle the mistake in the sample.',
			'WAIT 0 seconds',
			'Correction',
			'Because',
			'But',
			'So',
			'Claim',
			'Evidence',
			'Reasoning',
			'For',
			'Against',
			'My decision',
			'Actuator',
			'Definition',
			'Non-example',
			'What happens',
			'Both motors at power 80',
			'Draw a line from each number to one letter.',
			'1. mCore',
			'B. The control board',
			'How I will check'
		]) {
			assert.ok(student.includes(label), label);
		}
		assert.equal(student.includes('Wait block. It is a program step'), false);
		assert.ok(teacher.includes('Wait block. It is a program step, not hardware.'));
		assert.equal(teacher.filter((line) => line === 'ANSWERS').length, specs.length);
	});
});
