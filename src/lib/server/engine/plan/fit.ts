/**
 * Planned runs as Garmin FIT workout files, using Garmin's official FIT SDK.
 * A watch shows each step with its pace range; repeats become repeat steps.
 * Copy the file to the watch's GARMIN/NewFiles folder over USB.
 */
import { Encoder, Profile } from '@garmin/fitsdk';
import { zipSync } from 'fflate';
import type { PaceKey, PaceTable, RunDetails, Step } from './runs';

const INTENSITY: Record<string, string> = {
	warmup: 'warmup',
	cooldown: 'cooldown',
	recover: 'recovery',
	work: 'active',
	steady: 'active'
};

const STEP_NAME: Record<PaceKey, string> = {
	easy: 'Easy',
	marathon: 'Marathon pace',
	threshold: 'Threshold',
	interval: 'Interval',
	strides: 'Strides, relaxed fast',
	jog: 'Easy jog',
	goal: 'Goal pace'
};

export interface FitPaces {
	table: PaceTable;
	/** [fast, slow] easy range in s/km */
	easyRange: [number, number];
}

/**
 * Pace (s/km) range for a step, fast first. Every step gets a range: an open
 * step turns into "pace zone 1" in intervals.icu, which is wrong for strides.
 */
export function paceRange(pace: PaceKey, paces: FitPaces): [number, number] {
	if (pace === 'easy') return paces.easyRange;
	// recovery jog: anything from easy pace to a slow shuffle
	if (pace === 'jog') return [paces.easyRange[0], Math.round(paces.easyRange[1] * 1.25)];
	// strides: relaxed fast, a wide band around repetition pace
	if (pace === 'strides') return [paces.table.strides * 0.94, paces.table.strides * 1.06];
	const p = pace === 'goal' ? (paces.table.goal ?? paces.table.marathon) : paces.table[pace];
	const band = pace === 'goal' || pace === 'marathon' ? 0.02 : 0.03;
	return [p * (1 - band), p * (1 + band)];
}

/** FIT stores speed in mm/s. */
const speed = (secPerKm: number) => Math.round((1000 / secPerKm) * 1000);

type FitStep = Record<string, unknown>;
/** The SDK's Mesg type doesn't list fields; the profile names below are checked by the tests. */
type Mesg = Parameters<Encoder['onMesg']>[1];

function encodeStep(s: Exclude<Step, { kind: 'repeat' }>, paces: FitPaces, index: number): FitStep {
	const range = paceRange(s.pace, paces);
	const duration = s.km
		? { durationType: 'distance', durationValue: Math.round(s.km * 100_000) } // cm
		: {
				durationType: 'time',
				durationValue: Math.round(((s.minutes ?? 0) * 60 + (s.seconds ?? 0)) * 1000)
			}; // ms
	return {
		messageIndex: index,
		wktStepName: STEP_NAME[s.pace].slice(0, 30),
		...duration,
		...(range
			? {
					targetType: 'speed',
					targetValue: 0,
					customTargetValueLow: speed(range[1]),
					customTargetValueHigh: speed(range[0])
				}
			: { targetType: 'open' }),
		intensity: INTENSITY[s.kind] ?? 'active'
	};
}

/** Flatten steps; a repeat block is its steps followed by a repeat step. */
export function workoutSteps(steps: Step[], paces: FitPaces): FitStep[] {
	const out: FitStep[] = [];
	for (const s of steps) {
		if (s.kind === 'repeat') {
			const first = out.length;
			for (const inner of s.steps) {
				if (inner.kind === 'repeat') throw new Error('Nested repeats are not supported');
				out.push(encodeStep(inner, paces, out.length));
			}
			out.push({
				messageIndex: out.length,
				durationType: 'repeatUntilStepsCmplt',
				durationValue: first,
				targetType: 'open',
				targetValue: s.reps
			});
		} else {
			out.push(encodeStep(s, paces, out.length));
		}
	}
	return out;
}

/** A complete FIT workout file for one planned run. */
export function runWorkoutFit(
	name: string,
	details: RunDetails,
	paces: FitPaces,
	created = new Date()
): Uint8Array {
	const steps = workoutSteps(details.steps, paces);
	const encoder = new Encoder();
	encoder.onMesg(Profile.MesgNum.FILE_ID, {
		type: 'workout',
		manufacturer: 'development',
		product: 1,
		serialNumber: 1,
		timeCreated: created
	} as unknown as Mesg);
	encoder.onMesg(Profile.MesgNum.WORKOUT, {
		sport: 'running',
		subSport: 'generic',
		numValidSteps: steps.length,
		wktName: name.slice(0, 40),
		...(details.purpose ? { wktDescription: details.purpose.slice(0, 120) } : {})
	} as unknown as Mesg);
	for (const step of steps) encoder.onMesg(Profile.MesgNum.WORKOUT_STEP, step as unknown as Mesg);
	return encoder.close();
}

/** "2026-11-18 Fartlek 6 x 1 min" → "2026-11-18-fartlek-6-x-1-min.fit" */
export function fitFileName(date: string, title: string): string {
	const slug = title
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[×]/g, 'x')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 40);
	return `${date}-${slug || 'run'}.fit`;
}

export interface WeekRun {
	date: string;
	title: string;
	details: RunDetails;
}

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * A week's runs as one zip of FIT workouts. Each workout name starts with its
 * weekday ("Wed Fartlek 6 × 1 min") so they sort and read well on the watch.
 */
export function weekWorkoutsZip(
	runs: WeekRun[],
	paces: FitPaces,
	created = new Date()
): Uint8Array {
	const files: Record<string, Uint8Array> = {};
	for (const r of [...runs].sort((a, b) => a.date.localeCompare(b.date))) {
		const day = WEEKDAY[new Date(`${r.date}T00:00:00Z`).getUTCDay()];
		let name = fitFileName(r.date, r.title);
		for (let n = 2; files[name]; n++) name = fitFileName(r.date, `${r.title} ${n}`);
		files[name] = runWorkoutFit(`${day} ${r.title}`, r.details, paces, created);
	}
	// FIT files are already compact; store them uncompressed
	return zipSync(files, { level: 0 });
}
