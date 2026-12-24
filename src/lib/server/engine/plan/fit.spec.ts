import { describe, expect, it } from 'vitest';
import { Decoder, Stream } from '@garmin/fitsdk';
import { unzipSync } from 'fflate';
import {
	fitFileName,
	paceRange,
	runWorkoutFit,
	weekWorkoutsZip,
	workoutSteps,
	type FitPaces
} from './fit';
import type { RunDetails } from './runs';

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

const fartlek: RunDetails = {
	kind: 'run',
	km: 7.9,
	purpose: 'Short surges at 5K effort.',
	steps: [
		{ kind: 'warmup', km: 2, pace: 'easy' },
		{
			kind: 'repeat',
			reps: 6,
			steps: [
				{ kind: 'work', minutes: 1, pace: 'interval' },
				{ kind: 'recover', minutes: 1, pace: 'jog' }
			]
		},
		{ kind: 'cooldown', km: 2, pace: 'easy' }
	]
};

function decode(bytes: Uint8Array) {
	const decoder = new Decoder(Stream.fromByteArray(Array.from(bytes)));
	expect(decoder.isFIT()).toBe(true);
	expect(decoder.checkIntegrity()).toBe(true);
	const { messages, errors } = decoder.read();
	expect(errors).toEqual([]);
	return messages;
}

describe('workoutSteps', () => {
	it('flattens a repeat block and points back to its first step', () => {
		const steps = workoutSteps(fartlek.steps, paces);
		expect(steps).toHaveLength(5);
		expect(steps[3]).toMatchObject({
			durationType: 'repeatUntilStepsCmplt',
			durationValue: 1,
			targetValue: 6
		});
	});

	it('uses distance in cm, time in ms and speed in mm/s', () => {
		const [warmup, work, jog] = workoutSteps(fartlek.steps, paces);
		expect(warmup).toMatchObject({
			durationType: 'distance',
			durationValue: 200_000,
			intensity: 'warmup'
		});
		expect(work).toMatchObject({
			durationType: 'time',
			durationValue: 60_000,
			targetType: 'speed'
		});
		// 4:28/km ± 3%: slow end is the low speed
		expect(work.customTargetValueLow).toBe(Math.round((1000 / (268 * 1.03)) * 1000));
		expect(jog).toMatchObject({ targetType: 'speed', intensity: 'recovery' });
		// the jog allows anything from easy pace down to a slow shuffle
		expect(jog.customTargetValueHigh).toBe(Math.round((1000 / 335) * 1000));
	});

	it('gives every step a pace range, strides and jogs included', () => {
		expect(paceRange('easy', paces)).toEqual([335, 386]);
		expect(paceRange('strides', paces)[0]).toBeCloseTo(250 * 0.94);
		expect(paceRange('jog', paces)).toEqual([335, Math.round(386 * 1.25)]);
		expect(paceRange('goal', paces)![0]).toBeCloseTo(284 * 0.98);
	});
});

describe('runWorkoutFit', () => {
	it('writes a valid FIT workout that decodes back to the same steps', () => {
		const messages = decode(runWorkoutFit('Fartlek 6 x 1 min', fartlek, paces));
		expect(messages.fileIdMesgs![0].type).toBe('workout');
		expect(messages.workoutMesgs![0]).toMatchObject({
			sport: 'running',
			numValidSteps: 5,
			wktName: 'Fartlek 6 x 1 min'
		});
		const steps = messages.workoutStepMesgs!;
		expect(steps).toHaveLength(5);
		expect(steps[1]).toMatchObject({ durationType: 'time', durationTime: 60, targetType: 'speed' });
		expect(steps[3]).toMatchObject({
			durationType: 'repeatUntilStepsCmplt',
			durationStep: 1,
			repeatSteps: 6
		});
		expect(steps[0].durationDistance).toBe(2000);
	});

	it('handles a plain easy run', () => {
		const easy: RunDetails = {
			kind: 'run',
			km: 8,
			purpose: '',
			steps: [{ kind: 'steady', km: 8, pace: 'easy' }]
		};
		expect(decode(runWorkoutFit('Easy run 8 km', easy, paces)).workoutStepMesgs).toHaveLength(1);
	});
});

describe('fitFileName', () => {
	it('makes a safe file name', () => {
		expect(fitFileName('2026-11-18', 'Fartlek 6 × 1 min')).toBe('2026-11-18-fartlek-6-x-1-min.fit');
		expect(fitFileName('2026-11-18', '!!!')).toBe('2026-11-18-run.fit');
	});
});

describe('weekWorkoutsZip', () => {
	it('packs each run as a valid workout named after its weekday', () => {
		const easy: RunDetails = {
			kind: 'run',
			km: 5,
			purpose: '',
			steps: [{ kind: 'steady', km: 5, pace: 'easy' }]
		};
		const zip = weekWorkoutsZip(
			[
				{ date: '2026-11-20', title: 'Easy run 5 km', details: easy },
				{ date: '2026-11-18', title: 'Fartlek 6 × 1 min', details: fartlek },
				{ date: '2026-11-20', title: 'Easy run 5 km', details: easy }
			],
			paces
		);
		const files = unzipSync(zip);
		expect(Object.keys(files)).toEqual([
			'2026-11-18-fartlek-6-x-1-min.fit',
			'2026-11-20-easy-run-5-km.fit',
			'2026-11-20-easy-run-5-km-2.fit'
		]);
		const wed = decode(files['2026-11-18-fartlek-6-x-1-min.fit']);
		expect(wed.workoutMesgs![0].wktName).toBe('Wed Fartlek 6 × 1 min');
	});
});
