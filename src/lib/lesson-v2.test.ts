import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	assembleV2Lesson,
	buildV2ActivitiesPrompt,
	buildV2CorePrompt,
	coreFromModelText,
	V2_LADDER,
	type V2PromptContext
} from './lesson-v2';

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

function promptContext(subject: string): V2PromptContext {
	return {
		unitTitle: 'Shared problem',
		yearLevel: '9-10',
		subject,
		description: '',
		weekNumber: 1,
		lessonNumber: 1,
		lessonCount: 3,
		outlineTheme: '',
		keyTeachingExperiences: '',
		theory: '',
		prac: '',
		assessment: '',
		resources: '',
		nextWeekOutlineTheme: '',
		priorLessons: [],
		aiNotes: ''
	};
}

describe('version 2 prompts on a combined subject', () => {
	it('names both pathways for Digital and Design and stays quiet for one subject', () => {
		const combined = promptContext('Digital and Design Technologies');
		const prompts = [
			buildV2CorePrompt(combined),
			buildV2ActivitiesPrompt({ ...combined, core: CORE })
		];
		for (const prompt of prompts) {
			assert.match(prompt, /Design pathway/);
			assert.match(prompt, /Digital pathway/);
			assert.match(prompt, /AC9TDE/);
			assert.match(prompt, /AC9TDI/);
		}
		const digital = promptContext('Digital Technologies');
		assert.doesNotMatch(buildV2CorePrompt(digital), /Design pathway/);
		assert.doesNotMatch(
			buildV2ActivitiesPrompt({ ...digital, core: CORE }),
			/Design pathway/
		);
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

	it('turns the upper rungs into paper layouts and still accepts a plain written answer', () => {
		const lesson = assembleV2Lesson({
			lessonNumber: 1,
			core: CORE,
			activitiesRaw: {
				...ACTIVITIES,
				explain: {
					prompt: 'Explain how the robot starts moving.',
					because: 'The mCore sends power to the motors.',
					but: 'The wheels slip if the power is too high.',
					so: 'A low power keeps the first drive controlled.'
				},
				apply: {
					prompt: 'What happens on this slow drive?',
					steps: [
						{ step: 'Both motors at power 80', happens: 'The robot creeps forward.' },
						{ step: 'Wait 2 seconds', happens: 'It travels a short distance.' }
					]
				},
				analyse: {
					prompt: 'Find the mistake in this drive plan.',
					sample: 'WAIT 0 seconds\nThen turn',
					error: 'The wait is zero, so the robot never drives.',
					fix: 'Wait long enough for the forward move.'
				},
				evaluate: {
					prompt: 'Is full power a good choice for a slow search?',
					for: ['It finishes the path quickly.'],
					against: ['It is too fast to search carefully.'],
					decision: 'No. Use a low power.'
				},
				justify: {
					prompt: 'Justify a low motor power for the first drive.',
					claim: 'Low power is the safer first drive.',
					evidence: 'High power makes the wheels slip.',
					reasoning: 'A slow start is easier to stop.'
				},
				create: {
					prompt: 'Plan a straight drive and a stop.',
					goal: 'Travel in a straight line, then stop.',
					steps: 'Both motors forward, wait, then both motors off.',
					check: 'The robot stops at the end of the path.'
				}
			},
			resources: 'mBot kits',
			lastGenerated: '2026-12-01T00:00:00.000Z',
			model: 'gemini-test'
		});
		const kinds = lesson.enhance.activities.map((activity) => activity.workbookSpec?.type);
		assert.deepEqual(kinds, [
			'written',
			'table',
			'cloze',
			'stems',
			'trace',
			'mistake',
			'balance',
			'cer',
			'brief'
		]);
		const explain = lesson.enhance.activities[3];
		assert.match(explain?.teacherAnswerKey ?? '', /Because: The mCore/);
		assert.equal(explain?.workbookSpec?.type === 'stems' ? explain.workbookSpec.stems.join(',') : '', 'Because,But,So');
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
