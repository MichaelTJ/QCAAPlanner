import {
	FLEX_REQUEST_TIMEOUT_MS,
	LESSON_REQUEST_TIMEOUT_MS,
	MODEL_CASCADE,
	type CascadeModel,
	type GenerationResult,
	type GenerationUsage,
	type ModelAttempt
} from '$lib/gemini-models';
import {
	assembleV2Lesson,
	buildV2ActivitiesPrompt,
	buildV2CorePrompt,
	coreFromModelText,
	type V2PromptContext
} from '$lib/lesson-v2';
import { LESSONS_PER_WEEK } from '$lib/defaults';
import { generateContentWithCascade } from '$lib/server/gemini';
import { getSettings, getUnitPlan } from '$lib/server/data';
import { parseJsonLenient } from '$lib/server/repair-json';
import type { LessonGenerateRequest, LessonPlan } from '$lib/types';
import type { GenerateContentParams } from '$lib/gemini-client';

function usageFromResult(result: GenerationResult): GenerationUsage {
	return {
		model: result.model,
		modelLabel: result.modelLabel,
		attemptedModels: result.attemptedModels,
		usedFallback: result.usedFallback,
		...(result.apiAccount ? { apiAccount: result.apiAccount } : {})
	};
}

function mergeUsage(parts: GenerationUsage[]): GenerationUsage {
	const last = parts[parts.length - 1];
	if (!last) {
		return { model: '', modelLabel: '', attemptedModels: [], usedFallback: false };
	}
	return {
		model: last.model,
		modelLabel: last.modelLabel,
		attemptedModels: parts.flatMap((part) => part.attemptedModels),
		usedFallback: parts.some((part) => part.usedFallback),
		...(last.apiAccount ? { apiAccount: last.apiAccount } : {})
	};
}

async function callCascade<T>(
	params: GenerateContentParams,
	parse: (text: string) => T
): Promise<{ value: T; result: GenerationResult }> {
	const models: CascadeModel[] = [...(params.models?.length ? params.models : MODEL_CASCADE)];
	let start = 0;
	let lastError: unknown;
	const extra: ModelAttempt[] = [];
	while (start < models.length) {
		const result = await generateContentWithCascade({
			...params,
			models: models.slice(start)
		});
		try {
			return {
				value: parse(result.text),
				result: { ...result, attemptedModels: [...extra, ...result.attemptedModels] }
			};
		} catch (error) {
			lastError = error;
			const used = models.slice(start).findIndex((model) => model.id === result.model);
			extra.push(
				...result.attemptedModels.map((attempt) =>
					attempt.model === result.model && !attempt.error
						? { ...attempt, error: error instanceof Error ? error.message : String(error) }
						: attempt
				)
			);
			start += (used < 0 ? 0 : used) + 1;
		}
	}
	throw lastError instanceof Error ? lastError : new Error('Version 2 generation failed');
}

function promptContext(
	request: LessonGenerateRequest,
	unit: {
		unitTitle: { value: unknown };
		yearLevel: { value: unknown };
		subject: { value: unknown };
	},
	unitTitle: string,
	description: string,
	priorLessons: V2PromptContext['priorLessons']
): V2PromptContext {
	const week = request.weekContext;
	return {
		unitTitle,
		yearLevel: String(unit.yearLevel.value ?? ''),
		subject: String(unit.subject.value ?? ''),
		description,
		weekNumber: request.weekNumber,
		lessonNumber: 1,
		lessonCount: LESSONS_PER_WEEK,
		outlineTheme: String(week.outlineTheme ?? ''),
		keyTeachingExperiences: String(week.keyTeachingExperiences ?? ''),
		theory: String(week.theory ?? ''),
		prac: String(week.prac ?? ''),
		assessment: String(week.assessment ?? ''),
		resources: String(week.resources ?? ''),
		nextWeekOutlineTheme: request.nextWeekOutlineTheme ?? '',
		priorLessons,
		aiNotes: request.aiNotes ?? ''
	};
}

/** Write the lesson, then workbook activities of increasing cognitive difficulty. */
export async function generateWeekLessonsV2(request: LessonGenerateRequest) {
	const settings = await getSettings();
	const unit = await getUnitPlan(request.levelPlanId, request.unitId);
	if (!unit) {
		throw new Error(`Unit plan not found: ${request.levelPlanId}/${request.unitId}`);
	}

	const mode = request.mode === 'enrich' ? 'enrich' : 'generate';
	const existing = [...(request.existingLessons ?? [])].sort(
		(a, b) => a.lessonNumber - b.lessonNumber
	);
	const single = request.lessonNumber != null && request.lessonNumber >= 1;
	const numbers = single
		? [Number(request.lessonNumber)]
		: mode === 'enrich'
			? existing.map((lesson) => lesson.lessonNumber)
			: Array.from({ length: LESSONS_PER_WEEK }, (_, index) => index + 1);
	if (mode === 'enrich' && numbers.length === 0) {
		throw new Error('Enrich mode requires existingLessons for this week');
	}

	const unitTitle = request.unitSnapshot?.unitTitle ?? String(unit.unitTitle.value);
	const description = request.unitSnapshot?.description ?? String(unit.unitDescription.value);
	const systemInstruction = `You write secondary lesson materials for Australian Curriculum / QCAA classes.
School: ${settings.school}
Tone and style: ${settings.aiTone}
Use Australian English.
Call the student booklet a workbook, never a digital workbook.`;
	const flex =
		request.serviceTier === 'flex' && !request.models?.some((model) => model.serviceTier)
			? { serviceTier: 'flex' as const, timeoutMs: FLEX_REQUEST_TIMEOUT_MS }
			: {};
	const models = request.models?.length ? request.models : undefined;

	const usages: GenerationUsage[] = [];
	const produced = new Map<number, LessonPlan>();
	const written: V2PromptContext['priorLessons'] = [];
	const lastGenerated = new Date().toISOString();

	for (const lessonNumber of numbers) {
		const preserve = existing.find((lesson) => lesson.lessonNumber === lessonNumber);
		const base = promptContext(request, unit, unitTitle, description, [
			...(request.priorLessons ?? []).map((lesson) => ({
				lessonNumber: lesson.lessonNumber,
				title: lesson.title,
				learningGoal: lesson.learningGoal
			})),
			...written
		]);
		const context: V2PromptContext = {
			...base,
			lessonNumber,
			lessonCount: Math.max(LESSONS_PER_WEEK, lessonNumber, numbers.length)
		};
		const keptCore = mode === 'enrich' ? preserve?.lessonContent?.trim() ?? '' : '';
		let core = keptCore;
		let coreUsage: GenerationUsage | null = null;
		if (!core) {
			const generated = await callCascade(
				{
					contents: buildV2CorePrompt(context),
					...(models ? { models } : {}),
					config: {
						systemInstruction,
						maxOutputTokens: 8192,
						timeoutMs: LESSON_REQUEST_TIMEOUT_MS,
						thinkingLevel: 'low',
						...flex
					}
				},
				(text) => {
					const markdown = coreFromModelText(text);
					if (!markdown) throw new Error('The model returned empty lesson content.');
					return markdown;
				}
			);
			core = generated.value;
			coreUsage = usageFromResult(generated.result);
			usages.push(coreUsage);
		}

		const activities = await callCascade(
			{
				contents: buildV2ActivitiesPrompt({ ...context, core }),
				...(models ? { models } : {}),
				config: {
					systemInstruction: `${systemInstruction}\nRespond with valid JSON only.`,
					maxOutputTokens: 8192,
					responseMimeType: 'application/json',
					timeoutMs: LESSON_REQUEST_TIMEOUT_MS,
					thinkingLevel: 'low',
					...flex
				}
			},
			(text) => {
				const parsed = parseJsonLenient(text);
				return assembleV2Lesson({
					lessonNumber,
					core,
					activitiesRaw: parsed,
					resources: context.resources,
					nextSteps: context.nextWeekOutlineTheme
						? `Next week: ${context.nextWeekOutlineTheme}`
						: '',
					preserve,
					lastGenerated,
					model: 'pending'
				});
			}
		);
		const activityUsage = usageFromResult(activities.result);
		usages.push(activityUsage);
		const model = activityUsage.model || coreUsage?.model || '';
		const lesson: LessonPlan = {
			...activities.value,
			generatedWith: coreUsage?.model || model,
			enrichedWith: model
		};
		produced.set(lessonNumber, lesson);
		written.push({
			lessonNumber,
			title: lesson.title,
			learningGoal: lesson.learningGoal
		});
	}

	let lessons: LessonPlan[];
	if (!single && mode === 'generate') {
		lessons = numbers.map((lessonNumber) => {
			const lesson = produced.get(lessonNumber);
			if (!lesson) throw new Error(`No lesson returned for lesson ${lessonNumber}`);
			return lesson;
		});
	} else if (existing.length === 0) {
		lessons = [...produced.values()].sort((a, b) => a.lessonNumber - b.lessonNumber);
	} else {
		lessons = existing.map((lesson) => produced.get(lesson.lessonNumber) ?? lesson);
		for (const [lessonNumber, lesson] of produced) {
			if (!lessons.some((item) => item.lessonNumber === lessonNumber)) lessons.push(lesson);
		}
		lessons.sort((a, b) => a.lessonNumber - b.lessonNumber);
	}

	return {
		weekNumber: request.weekNumber,
		lessons,
		mode,
		lastGenerated,
		...mergeUsage(usages)
	};
}
