import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import AdmZip from 'adm-zip';
import {
	buildLessonPlansStudentDocx,
	buildLessonPlansTeacherDocx
} from './export/lesson-plans-docx';
import type { LessonActivity, LessonPlan, UnitPlan } from './types';

const quiz = [
	'1. What sends power to the motors?',
	'A. The wheel',
	'B. The mCore',
	'',
	'2. Which turn pivots right?',
	'A. Left forward, right reverse',
	'B. Both motors stopped'
].join('\n');

const answers = '1. B\n2. A';

function activity(partial: Partial<LessonActivity> & Pick<LessonActivity, 'id' | 'title'>): LessonActivity {
	return {
		minutes: 4,
		timeLabel: '0:10–0:14',
		stage: 'vocabulary',
		teacherDoes: 'Take the answers up.',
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

const check = activity({
	id: 'check',
	title: 'Check the lesson',
	studentsDo: quiz,
	visibleInstructions: quiz,
	workbookKind: 'written',
	teacherAnswerKey: answers,
	workbookSpec: {
		type: 'written',
		prompt: quiz,
		lines: 2,
		numbered: true,
		modelAnswer: answers
	}
});

const match = activity({
	id: 'match',
	title: 'Match the words',
	timeLabel: '0:14–0:18',
	studentsDo: 'Match each word to its definition. Write the letter from the bank.',
	visibleInstructions: 'Match each word to its definition. Write the letter from the bank.',
	workbookKind: 'table',
	teacherAnswerKey: '1. mCore — The board\n2. Motor — The part that turns the wheels',
	workbookSpec: {
		type: 'table',
		prompt: 'Match each word to its definition. Write the letter from the bank.',
		headers: ['Term', 'Match'],
		rows: [
			[
				{ mode: 'locked', value: 'mCore' },
				{ mode: 'blank', value: '' }
			],
			[
				{ mode: 'locked', value: 'Motor' },
				{ mode: 'blank', value: '' }
			]
		],
		bank: ['The board that controls the robot', 'The part that turns the wheels'],
		modelAnswer: '1. mCore — The board\n2. Motor — The part that turns the wheels'
	}
});

const lesson: LessonPlan = {
	id: 'lesson-1',
	lessonNumber: 1,
	durationMinutes: 60,
	title: 'Motors',
	enhancePath: 'knowledge-building',
	learningGoal: 'Explain the motors',
	orientate: { smartStart: 'Name one moving part.', learningGoalDisplay: 'I can explain the motors' },
	enhance: { activities: [check, match] },
	culminate: { smartFinish: 'Finish the create task.', summarise: 'The board drives the motors.', nextSteps: '' },
	resources: '',
	lessonContent: '## Motors\n\nThe **mCore** sends power to the motors.'
};

const plan = {
	unitTitle: { value: 'Robotics' },
	yearLevel: { value: 8 },
	subject: { value: 'Digital Technologies' },
	unitNumber: { value: 3 },
	teachingSequence: [
		{
			id: 'week-1',
			week: { value: 1 },
			lessons: [lesson]
		}
	]
} as UnitPlan;

function documentXml(buffer: Buffer): string {
	const entry = new AdmZip(buffer).getEntry('word/document.xml');
	if (!entry) throw new Error('document.xml missing');
	return entry.getData().toString('utf8');
}

function runTexts(xml: string): string[] {
	return [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((match) =>
		match[1].replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
	);
}

describe('workbook export formatting', () => {
	it('prints each question line once, inside the workbook, with one answer key', async () => {
		const teacher = documentXml(await buildLessonPlansTeacherDocx(plan, 'Test School'));
		const student = documentXml(await buildLessonPlansStudentDocx(plan, 'Test School'));
		const teacherText = runTexts(teacher);
		const studentText = runTexts(student);

		assert.equal(teacherText.filter((line) => line === 'Students do').length, 0);
		assert.equal(teacherText.filter((line) => line === 'Visible instructions').length, 0);
		assert.equal(teacherText.filter((line) => line.includes('Model answer')).length, 0);
		assert.equal(teacherText.filter((line) => line === 'ANSWERS').length, 2);
		assert.ok(teacherText.includes('READ'));
		assert.ok(studentText.includes('READ'));
		assert.ok(teacherText.includes('01'));
		assert.ok(studentText.includes('02'));
		assert.ok(teacherText.includes('ACTIVITIES'));

		for (const texts of [teacherText, studentText]) {
			assert.ok(texts.includes('1. What sends power to the motors?'));
			assert.ok(texts.includes('A. The wheel'));
			assert.ok(texts.includes('2. Which turn pivots right?'));
			assert.equal(
				texts.some((line) => line.includes('What sends power') && line.includes('The wheel')),
				false
			);
		}

		const teacherJoined = teacherText.join('\n');
		assert.match(teacherJoined, /The board that controls the robot/);
		assert.match(teacherJoined, /The part that turns the wheels/);
		assert.equal(
			teacherText.some(
				(line) =>
					line.includes('The board that controls the robot') &&
					line.includes('The part that turns the wheels')
			),
			false
		);
	});
});
