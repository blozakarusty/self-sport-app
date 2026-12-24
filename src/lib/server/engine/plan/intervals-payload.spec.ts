import { describe, expect, it } from 'vitest';
import { Decoder, Stream } from '@garmin/fitsdk';
import { eventPayload, externalId, runFingerprint } from './intervals-payload';
import type { FitPaces } from './fit';

const paces: FitPaces = {
	table: {
		easy: 360,
		marathon: 311,
		threshold: 291,
		interval: 268,
		strides: 250,
		jog: 400,
		goal: 284
	},
	easyRange: [335, 386]
};
const run = {
	id: 551,
	date: '2026-11-13',
	title: 'Easy run 5 km',
	details: {
		kind: 'run' as const,
		km: 5,
		purpose: 'Easy aerobic running.',
		steps: [{ kind: 'steady' as const, km: 5, pace: 'easy' as const }]
	}
};

describe('eventPayload', () => {
	it('is a dated planned run with a valid FIT workout and a stable id', () => {
		const p = eventPayload(run, paces);
		expect(p).toMatchObject({
			category: 'WORKOUT',
			start_date_local: '2026-11-13T00:00:00',
			type: 'Run',
			name: 'Easy run 5 km',
			external_id: 'fulcrum-551',
			filename: '2026-11-13-easy-run-5-km.fit'
		});
		const bytes = Array.from(Buffer.from(p.file_contents_base64, 'base64'));
		const d = new Decoder(Stream.fromByteArray(bytes));
		expect(d.isFIT() && d.checkIntegrity()).toBe(true);
		expect(externalId(7)).toBe('fulcrum-7');
	});
});

describe('runFingerprint', () => {
	it('changes when the date, workout or paces change, and only then', () => {
		const base = runFingerprint(run, paces);
		expect(runFingerprint({ ...run }, paces)).toBe(base);
		expect(runFingerprint({ ...run, date: '2026-11-14' }, paces)).not.toBe(base);
		expect(runFingerprint({ ...run, details: { ...run.details, km: 4.5 } }, paces)).not.toBe(base);
		expect(runFingerprint(run, { ...paces, easyRange: [330, 380] })).not.toBe(base);
	});
});
