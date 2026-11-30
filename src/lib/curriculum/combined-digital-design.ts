/** Catalogue id for the shared 9–10 Digital and Design Technologies subject. */
export const COMBINED_DIGITAL_DESIGN_PLAN_TYPE = '9-10-digital-and-design' as const;

/**
 * True when a subject or title names both Digital and Design.
 * "Digital Technologies" and "Design Technologies" do not match.
 */
export function isCombinedDigitalDesignText(text: string): boolean {
	const value = text.toLowerCase().replace(/–/g, '-');
	return /\bdigital\b/.test(value) && /\bdesign\b/.test(value);
}

/** Prompt text so generated units, weeks, and lessons keep both student pathways. */
export const COMBINED_PATHWAY_NOTE = `This class is Digital and Design Technologies. Students share a problem in a digital context.
Design pathway: Design Technologies students investigate a need, develop criteria, and design a solution (ideas, drawings, prototypes, evaluation).
Digital pathway: Digital Technologies students define the problem and program or develop a digital solution (algorithms, implementation, testing).
Name both pathways in tasks, practical work, and assessment. Do not collapse the unit into only drawing or only coding.
When choosing content descriptors, include at least one Design Technologies descriptor (AC9TDE) and one Digital Technologies descriptor (AC9TDI).`;

export function combinedPathwayNote(subject: string): string {
	return isCombinedDigitalDesignText(subject) ? COMBINED_PATHWAY_NOTE : '';
}

export function pathwayNoteForPlanType(planType: string | null | undefined): string {
	return planType === COMBINED_DIGITAL_DESIGN_PLAN_TYPE ? COMBINED_PATHWAY_NOTE : '';
}
