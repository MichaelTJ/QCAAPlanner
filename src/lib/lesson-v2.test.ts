import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assembleV2Lesson, coreFromModelText, V2_LADDER } from './lesson-v2';

const CORE = `## Motors and the mCore

The mCore board sends power to the motors.

## Summary

A robot moves when the board drives the motors.`;

const ACTIVITIES = {
	title: 'Motors on the mBot',
	learningGoal: 'Explain how the mCore drives the motors',
	learningGoalDisplay: 'Explain how the mCore drives the motors',
	smartStart: 'Name one part of a robot that moves.',
	summarise: 'The board drives the motors.',
	nextSteps: 'Next lesson adds sensors.',
	check: {
		questions: [
			{
				prompt: 'What sends power to the motors?',
				choices: ['The wheel', 'The mCore', 'The chassis', 'The USB cable'],
				answer: 'B'
			}
		]
	},
	identify: {
		pairs: [
			{ left: 'mCore', right: 'The board that controls the robot' },
			{ left: 'Motor', right: 'The part that turns the wheels' }
		]
	},
	describe: {
		text: 'The {{blank}} sends power to the {{blank}}.',
		answers: ['mCore', 'motors']
	},
	explain: {
		prompt: 'Explain how the robot starts moving.',
		modelAnswer: 'The mCore sends power to the motors, and the wheels turn.'
	},
	apply: {
		prompt: 'The robot must creep forward. What should the motors do?',
		modelAnswer: 'They should turn slowly so the robot creeps.'
	},
	analyse: {
		prompt: 'What happens to movement if the board cannot power the motors?',
		modelAnswer: 'The wheels do not turn, so the robot stays still.'
	},
	evaluate: {
		prompt: 'Is full power a good choice for a slow search? Why?',
		modelAnswer: 'No. Full power makes the robot too fast to search carefully.'
	},
	justify: {
		prompt: 'Justify using a low motor power for the first drive.',
		modelAnswer: 'Low power keeps the robot slow enough to stop safely.'
	},
	create: {
		prompt: 'Write a short drive plan for a straight path and a stop.',
		modelAnswer: 'Drive forward slowly, then stop when the path ends.'
	}
};

describe('coreFromModelText', () => {
	it('unwraps a fence and a JSON markdown field', () => {
		assert.equal(coreFromModelText('```markdown\n## Hello\n```'), '## Hello');
		assert.equal(coreFromModelText('{"markdown":"## Hello"}'), '## Hello');
	});
});

describe('assembleV2Lesson', () => {
	it('keeps cognition order, cloze blanks, and the match bank', () => {
		const lesson = assembleV2Lesson({
			lessonNumber: 1,
			core: CORE,
			activitiesRaw: ACTIVITIES,
			resources: 'mBot kits',
			lastGenerated: '2026-12-01T00:00:00.000Z',
			model: 'gemini-test'
		});

		assert.deepEqual(
			lesson.enhance.activities.map((activity) => activity.title),
			V2_LADDER.map((step) => step.title)
		);
		assert.equal(lesson.generatorVersion, 'v2');
		assert.equal(lesson.lessonContent, CORE);
		assert.equal(lesson.orientate.learningGoalDisplay, 'I can explain how the mCore drives the motors');
		assert.ok(lesson.enhance.activities.every((activity) => activity.minutes <= 15));
		const minutes = lesson.enhance.activities.reduce((sum, activity) => sum + activity.minutes, 0);
		assert.ok(minutes <= 40);

		const match = lesson.enhance.activities[1]?.workbookSpec;
		assert.equal(match?.type, 'table');
		if (match?.type === 'table') {
			assert.equal(match.rows.length, 2);
			assert.equal(match.bank?.length, match.rows.length);
		}

		const cloze = lesson.enhance.activities[2]?.workbookSpec;
		assert.equal(cloze?.type, 'cloze');
		if (cloze?.type === 'cloze') {
			assert.match(cloze.text, /\{\{1\}\}/);
			assert.match(cloze.text, /\{\{2\}\}/);
			assert.deepEqual(cloze.wordBank, ['mCore', 'motors']);
		}
	});

	it('rejects a reply that does not climb the ladder', () => {
		assert.throws(
			() =>
				assembleV2Lesson({
					lessonNumber: 1,
					core: CORE,
					activitiesRaw: { explain: { prompt: 'Why?', modelAnswer: 'Because.' } },
					resources: '',
					lastGenerated: '2026-12-01T00:00:00.000Z',
					model: 'gemini-test'
				}),
			/incomplete/
		);
	});
});
