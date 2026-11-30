import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	getCurriculumForPlanType,
	inferCurriculumPlanType,
	inferCurriculumPlanTypeFromTitle,
	isCurriculumPlanTypeId
} from './curriculum-catalogue';
import {
	combinedPathwayNote,
	pathwayNoteForPlanType
} from './combined-digital-design';
import {
	parseSubjectFamily,
	unitCompatibleWithFaculty
} from '../curriculum-match';
import {
	inferWizardSubjectAndBand,
	resolveWizardPlanType,
	subjectLabelForPlanType
} from '../unit-wizard-client';
import {
	getInstrumentCatalogue,
	resolveDigiTechBand,
	resolveInstrumentCatalogueKey
} from '../assessment/digitech-instruments';
import { isDtSubject } from '../../../scripts/lesson-batch-shared';

describe('9-10 Digital and Design Technologies', () => {
	it('resolves the combined name and leaves the single subjects alone', () => {
		assert.equal(
			inferCurriculumPlanType('Digital and Design Technologies', '9-10'),
			'9-10-digital-and-design'
		);
		assert.equal(inferCurriculumPlanType('Digital and Design Technologies', '7-8'), null);
		assert.equal(
			inferCurriculumPlanType('Digital Technologies', '9-10'),
			'9-10-digital-technologies'
		);
		assert.equal(inferCurriculumPlanType('Design Technologies', '9-10'), '9-10-design');
		assert.equal(
			inferCurriculumPlanTypeFromTitle('9-10 Digital and Design Technologies'),
			'9-10-digital-and-design'
		);
		assert.equal(parseSubjectFamily('Digital and Design Technologies'), 'digital-design');
		assert.equal(parseSubjectFamily('Digital Technologies'), 'digital');
		assert.equal(parseSubjectFamily('Design and Technologies'), 'design');
		assert.equal(isCurriculumPlanTypeId('9-10-digital-and-design'), true);
	});

	it('holds both descriptor sets, both standards, and both pathway labels', () => {
		const combined = getCurriculumForPlanType('9-10-digital-and-design');
		const digital = getCurriculumForPlanType('9-10-digital-technologies');
		const design = getCurriculumForPlanType('9-10-design');
		assert.equal(
			combined.contentDescriptors.length,
			digital.contentDescriptors.length + design.contentDescriptors.length
		);
		const codes = combined.contentDescriptors.map((row) => row.code);
		assert.equal(new Set(codes).size, codes.length);
		assert.ok(codes.includes('AC9TDE10K01'));
		assert.ok(codes.includes('AC9TDI10P09'));
		const designRow = combined.contentDescriptors.find((row) => row.code === 'AC9TDE10K01');
		const digitalRow = combined.contentDescriptors.find((row) => row.code === 'AC9TDI10P09');
		assert.match(designRow?.strand ?? '', /Design Technologies/);
		assert.match(digitalRow?.strand ?? '', /Digital Technologies/);
		assert.equal(
			design.contentDescriptors.find((row) => row.code === 'AC9TDE10K01')?.strand,
			'Technologies and society'
		);
		assert.match(combined.achievementStandard, /Digital Technologies/);
		assert.match(combined.achievementStandard, /Design Technologies/);
		assert.match(combined.levelDescription, /Design Technologies students design a solution/);
		assert.match(combined.levelDescription, /Digital Technologies students develop a solution/);
		assert.match(combinedPathwayNote('Digital and Design Technologies'), /Design pathway/);
		assert.equal(combinedPathwayNote('Digital Technologies'), '');
		assert.match(pathwayNoteForPlanType('9-10-digital-and-design'), /Digital pathway/);
		assert.equal(pathwayNoteForPlanType('9-10-design'), '');
	});

	it('matches combined units only to the combined level plan', () => {
		assert.equal(
			unitCompatibleWithFaculty(
				'Digital and Design Technologies',
				10,
				'Digital and Design Technologies',
				'9-10',
				'9-10-digital-and-design'
			),
			true
		);
		assert.equal(
			unitCompatibleWithFaculty(
				'Digital Technologies',
				10,
				'Digital and Design Technologies',
				'9-10',
				'9-10-digital-and-design'
			),
			false
		);
		assert.equal(
			unitCompatibleWithFaculty('Digital Technologies', 10, 'Digital Technologies', '9-10'),
			true
		);
	});

	it('is a 9-10 wizard subject and a combined assessment catalogue', () => {
		assert.equal(resolveWizardPlanType('digital-design', '9-10'), '9-10-digital-and-design');
		assert.equal(resolveWizardPlanType('digital-design', '7-8'), null);
		assert.equal(subjectLabelForPlanType('9-10-digital-and-design'), 'Digital and Design Technologies');
		assert.equal(
			inferWizardSubjectAndBand('Digital and Design Technologies 9-10').subjectFamily,
			'digital-design'
		);
		assert.equal(inferWizardSubjectAndBand('9-10 Digital Technologies').subjectFamily, 'digital');

		assert.equal(
			resolveInstrumentCatalogueKey(10, 'Digital and Design Technologies'),
			'digital-design-9-10'
		);
		assert.equal(resolveInstrumentCatalogueKey(10, 'Digital Technologies'), 'digital-9-10');
		assert.equal(resolveDigiTechBand(10, 'Digital and Design Technologies'), null);
		assert.equal(resolveDigiTechBand(10, 'Digital Technologies'), '9-10');

		const catalogue = getInstrumentCatalogue('digital-design-9-10');
		assert.ok(catalogue.contentDescriptors.some((row) => row.code.startsWith('AC9TDE')));
		assert.ok(catalogue.contentDescriptors.some((row) => row.code.startsWith('AC9TDI')));
		assert.ok(
			catalogue.criteriaRows.length >
				getInstrumentCatalogue('digital-9-10').criteriaRows.length
		);
		assert.ok(catalogue.criteriaRows.some((row) => row.strand.startsWith('Design Technologies')));
		assert.ok(catalogue.criteriaRows.some((row) => row.strand.startsWith('Digital Technologies')));
		assert.equal(isDtSubject('Digital and Design Technologies'), true);
		assert.equal(isDtSubject('Digital Technologies'), true);
		assert.equal(isDtSubject('Manual Arts (wood)'), false);
	});
});
