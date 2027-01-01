/**
 * Lays runs, strength, grease-the-groove and leisure into your week template
 * for every week from today to race day. Pure function; the result is stored.
 *
 * Default week (long run on Sunday):
 *   Mon easy run · Tue tennis (leisure), push in base · Wed quality run · Thu legs + core
 *   Fri easy run · Sat pull in base, upper body later (+ optional easy run) · Sun long run
 * With the long run on Saturday, Saturday and Sunday swap.
 * Grease-the-groove pull-ups run Monday to Friday.
 */
import { addDays } from '../metrics/load';
import { weekStart } from '../metrics/volume';
import type { Phase, PhaseName } from '../goals/phases';
import {
	easyRun,
	longRun,
	qualitySession,
	weeklyTargets,
	type PaceTable,
	type RunDetails,
	type WeekTarget
} from './runs';
import {
	type StrengthStyle,
	type StrengthType,
	gtg,
	strengthSession,
	typeInStyle,
	type GtgDetails,
	type StrengthDetails
} from './strength';

export interface PlanPrefs {
	longRunDay: 'sat' | 'sun';
	optionalExtraRun: boolean;
	/** -1 easier, 0 standard, 1 harder, 2 much harder */
	difficulty?: number;
	/** balance, mobility and upper body, or strength first */
	strengthStyle?: StrengthStyle;
}

export const DEFAULT_PREFS: PlanPrefs = {
	longRunDay: 'sun',
	optionalExtraRun: true,
	difficulty: 0,
	strengthStyle: 'mobility'
};

export const DIFFICULTY = [
	{ value: -1, label: 'Easier' },
	{ value: 0, label: 'Standard' },
	{ value: 1, label: 'Harder' },
	{ value: 2, label: 'Much harder' }
] as const;

/** Clamp a stored difficulty to the supported levels. */
export const difficultyLevel = (prefs: Partial<PlanPrefs> | null | undefined) =>
	Math.max(-1, Math.min(2, Math.round(prefs?.difficulty ?? 0)));

export interface LeisureDetails {
	kind: 'leisure';
	note: string;
}

export type SessionDetails = RunDetails | StrengthDetails | GtgDetails | LeisureDetails;

export interface PlannedSession {
	date: string;
	kind: 'run' | 'strength' | 'gtg' | 'leisure';
	type: string;
	title: string;
	optional: boolean;
	key: boolean;
	details: SessionDetails;
	phase: PhaseName;
	week: number;
}

export interface PlanInput {
	today: string;
	raceDay: string;
	raceKm: number;
	phases: Phase[];
	/** your recent 4-week average */
	startKm: number;
	/** your recent longest road run */
	startLongKm: number;
	peakKm: number;
	peakLongKm: number;
	paces: PaceTable;
	prefs: PlanPrefs;
	pullupMax: number | null;
	weights: Record<string, number>;
}

/** Benchmarks to re-test on the strength days of a test week. */
export const TESTS = {
	legs: ['kb-swings-5min', 'pistol-squat'],
	upper: ['pullups-max', 'pushups-max', 'plank'],
	'full-legs': ['kb-swings-5min', 'pistol-squat'],
	'full-push': ['pushups-max', 'plank'],
	'full-pull': ['pullups-max'],
	'move-push': ['pushups-max', 'plank'],
	'move-legs': ['kb-swings-5min', 'pistol-squat'],
	'move-pull': ['pullups-max']
};

/** Strength alternates two versions: odd plan weeks get A, even weeks B. */
export const baseVariant = (week: number) => (week + 1) % 2;

export function planWeeks(phases: Phase[]) {
	return phases.flatMap((p) =>
		Array.from({ length: p.weeks }, (_, i) => {
			const monday = addDays(p.start, i * 7);
			return {
				monday,
				phase: p.name,
				recovery: p.recoveryWeeks.includes(monday),
				test: p.testWeek === monday
			};
		})
	);
}

export function generatePlan(input: PlanInput): {
	sessions: PlannedSession[];
	targets: WeekTarget[];
} {
	const weeks = planWeeks(input.phases);
	const targets = weeklyTargets(weeks, {
		startKm: input.startKm,
		peakKm: input.peakKm,
		startLongKm: input.startLongKm,
		peakLongKm: input.peakLongKm
	});
	const longOffset = input.prefs.longRunDay === 'sat' ? 5 : 6;
	const freeWeekendOffset = longOffset === 6 ? 5 : 6;
	const taperWeeks = weeks.filter((w) => w.phase === 'taper').length;
	const out: PlannedSession[] = [];

	targets.forEach((t, i) => {
		const w = weeks[i];
		const day = (offset: number) => addDays(t.monday, offset);
		const add = (offset: number, s: Omit<PlannedSession, 'date' | 'phase' | 'week'>) => {
			const date = day(offset);
			if (date < input.today || date > input.raceDay) return;
			out.push({ ...s, date, phase: t.phase, week: t.week });
		};

		// Runs
		// harder plans start each quality ladder further along (recovery weeks stay easy)
		const level = difficultyLevel(input.prefs);
		const quality = qualitySession(
			t.recovery ? t : { ...t, stepInPhase: Math.max(0, t.stepInPhase + level) },
			input.paces
		);
		const long = longRun(t, input.paces, input.raceKm);
		const restKm = Math.max(0, t.km - quality.details.km - (t.raceWeek ? 0 : long.details.km));
		const monKm = t.raceWeek ? 6 : Math.min(14, Math.max(5, restKm * 0.55));
		const friKm = t.raceWeek ? 5 : Math.min(14, Math.max(5, restKm * 0.45));
		const sharpen = t.phase !== 'base' || t.raceWeek;

		add(0, {
			kind: 'run',
			type: 'easy',
			title: `Easy run ${Math.round(monKm)} km`,
			optional: false,
			key: false,
			details: easyRun(monKm, input.paces)
		});
		add(2, {
			kind: 'run',
			type: 'quality',
			title: quality.title,
			optional: false,
			key: true,
			details: quality.details
		});
		add(4, {
			kind: 'run',
			type: 'easy',
			title: `Easy run ${Math.round(friKm)} km${sharpen ? ' + strides' : ''}`,
			optional: false,
			key: false,
			details: easyRun(friKm, input.paces, sharpen ? 4 : 0)
		});
		if (t.raceWeek) {
			// race on race day itself, whatever weekday it is
			const offset = Math.round((Date.parse(input.raceDay) - Date.parse(t.monday)) / 864e5);
			add(offset, {
				kind: 'run',
				type: 'race',
				title: long.title,
				optional: false,
				key: true,
				details: long.details
			});
		} else {
			add(longOffset, {
				kind: 'run',
				type: 'long',
				title: long.title,
				optional: false,
				key: true,
				details: long.details
			});
		}
		if (
			input.prefs.optionalExtraRun &&
			(t.phase === 'build' || t.phase === 'peak') &&
			!t.recovery
		) {
			add(freeWeekendOffset, {
				kind: 'run',
				type: 'easy',
				title: 'Optional easy run 6 km',
				optional: true,
				key: false,
				details: easyRun(6, input.paces)
			});
		}

		// Tennis: leisure, outside the training rules
		add(1, {
			kind: 'leisure',
			type: 'tennis',
			title: 'Tennis',
			optional: true,
			key: false,
			details: { kind: 'leisure', note: 'Leisure; not part of the training load rules.' }
		});

		// Strength. Base: full body Tue (push focus), Thu (heavy legs), Sat (pull focus).
		// Later phases: legs Thursday and upper body on the free weekend day.
		// Heavy legs stay ≥ 48 h before the Wednesday and weekend key runs.
		const firstTaperWeek = t.phase === 'taper' && t.taperLeft === taperWeeks;
		const strengthDays: [StrengthType, number][] =
			t.phase === 'base'
				? [
						['full-push', 1],
						['full-legs', 3],
						['full-pull', freeWeekendOffset]
					]
				: [
						['legs', 3],
						...(t.phase !== 'taper' || firstTaperWeek
							? [['upper', freeWeekendOffset] as [StrengthType, number]]
							: [])
					];
		// The mobility style uses the same days with other sessions, and keeps
		// Tuesday until the taper: upper body doesn't tire the legs.
		const style = input.prefs.strengthStyle ?? 'mobility';
		if (style === 'mobility' && (t.phase === 'build' || t.phase === 'peak'))
			strengthDays.unshift(['full-push', 1]);
		for (const [slot, offset] of strengthDays) {
			const type = typeInStyle(slot, t.phase, style);
			const s = strengthSession(
				type,
				t.phase,
				input.weights,
				t.recovery,
				w.test ? TESTS[type] : undefined,
				baseVariant(t.week)
			);
			if (s)
				add(offset, {
					kind: 'strength',
					type,
					title: s.title,
					optional: false,
					key: false,
					details: s.details
				});
		}

		// Grease the groove, Monday to Friday
		const g = gtg(input.pullupMax, t.phase, t.raceWeek);
		if (g) {
			for (let d = 0; d < 5; d++) {
				add(d, {
					kind: 'gtg',
					type: 'gtg',
					title: `Pull-ups: ${g.sets} × ${g.reps}`,
					optional: true,
					key: false,
					details: g
				});
			}
		}
	});

	return {
		sessions: out.sort((a, b) => a.date.localeCompare(b.date) || order(a) - order(b)),
		targets
	};
}

const ORDER: Record<string, number> = { run: 0, strength: 1, gtg: 2, leisure: 3 };
function order(s: { kind: string }) {
	return ORDER[s.kind] ?? 9;
}

/** Monday of the week containing `day` (re-exported for callers). */
export { weekStart };
