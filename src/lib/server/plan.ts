import { isNotNull, and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { db } from './db';
import {
	activity,
	benchmark,
	benchmarkResult,
	planRevision,
	planSession,
	workingWeight,
	type Athlete,
	type Goal,
	type PlanPrefs
} from './db/schema';
import { athleteToday } from './dashboard';
import { addDays, dayOf } from './engine/metrics/load';
import { weekStart } from './engine/metrics/volume';
import { macroPhases, PHASE_INFO, phaseOn } from './engine/goals/phases';
import {
	longestRoadRun,
	readinessTargets,
	requiredVdot,
	weeklyKmAverage
} from './engine/goals/readiness';
import {
	baseVariant,
	DEFAULT_PREFS,
	difficultyLevel,
	generatePlan,
	planWeeks,
	TESTS,
	type SessionDetails
} from './engine/plan/generate';
import { weeklyTargets, type Step } from './engine/plan/runs';
import {
	BELLS,
	EXERCISES,
	FOCUS_INFO,
	snapToBell,
	type StrengthDetails,
	HEAVY_LEG_TYPES,
	strengthSession,
	typeInStyle,
	type StrengthType
} from './engine/plan/strength';
import { benchmarkDef, STRENGTH_SPORTS } from './engine/strength/benchmarks';
import { matchActivities, sessionStatus, summarizeWeek, type PlanItem } from './engine/plan/match';
import type { PhaseName } from './engine/goals/phases';
import { activeGoal } from './goals';
import { forgetEvents, refreshSent } from './intervals';
import { paceTableFor } from './performance';
import { DETAIL_SPORTS } from './sources/strava/index';

export function prefsFor(a: Athlete): PlanPrefs {
	return { ...DEFAULT_PREFS, ...(a.planPrefs ?? {}) };
}

export function weightsFor(athleteId: number): Record<string, number> {
	return Object.fromEntries(
		db
			.select()
			.from(workingWeight)
			.where(eq(workingWeight.athleteId, athleteId))
			.all()
			.map((w) => [w.exercise, w.kg])
	);
}

function latestPullups(athleteId: number): number | null {
	const row = db
		.select({ value: benchmarkResult.value })
		.from(benchmarkResult)
		.innerJoin(benchmark, eq(benchmarkResult.benchmarkId, benchmark.id))
		.where(and(eq(benchmark.athleteId, athleteId), eq(benchmark.key, 'pullups-max')))
		.orderBy(desc(benchmarkResult.date), desc(benchmarkResult.id))
		.get();
	return row?.value ?? null;
}

function recentRuns(athleteId: number, today: string) {
	return db
		.select({
			startDateLocal: activity.startDateLocal,
			sportType: activity.sportType,
			distance: activity.distance,
			movingTime: activity.movingTime,
			elevationGain: activity.elevationGain
		})
		.from(activity)
		.where(
			and(
				eq(activity.athleteId, athleteId),
				inArray(activity.sportType, DETAIL_SPORTS),
				gte(activity.startDateLocal, addDays(today, -90))
			)
		)
		.all();
}

function planInputs(a: Athlete, g: Goal) {
	const today = athleteToday(a.id);
	const target = requiredVdot(g.distance, g.targetTime);
	const paces = paceTableFor(a, g);
	const runs = recentRuns(a.id, today);
	const t = readinessTargets(g.distance, target);
	// harder plans: about 8% more volume and a slightly longer long run per level
	const level = difficultyLevel(a.planPrefs);
	const more = 1 + 0.08 * level;
	// Where to start. A quiet spell (after an ultra, say) shouldn't reset you, so
	// look back 12 weeks too, leaving out runs far longer than the race, and never
	// start below what the plan already asks of you this week.
	const roadRuns = runs.filter((r) => r.distance <= g.distance * 1.1);
	const thisWeek = sessionsBetween(a.id, weekStart(today), addDays(weekStart(today), 6)).filter(
		(s) => s.goalId === g.id && s.kind === 'run' && !s.optional
	);
	const plannedKm = thisWeek.reduce((t, s) => t + ((s.details as { km?: number }).km ?? 0), 0);
	const plannedLong = Math.max(
		0,
		...thisWeek.filter((s) => s.type === 'long').map((s) => (s.details as { km: number }).km)
	);
	const baseKm = Math.max(
		weeklyKmAverage(runs, today),
		weeklyKmAverage(roadRuns, today, 12),
		plannedKm
	);
	const baseLong = Math.max(
		Math.round(longestRoadRun(runs, today, g.distance) * 0.9),
		Math.round(longestRoadRun(runs, today, g.distance, 84) * 0.9),
		plannedLong
	);
	return {
		today,
		paces,
		input: {
			today,
			raceDay: g.date,
			raceKm: g.distance / 1000,
			phases: macroPhases(g.startDate, g.date, g.distance),
			startKm: Math.round(baseKm * more),
			startLongKm: Math.max(12, baseLong + Math.max(0, level)),
			peakKm: Math.round(t.peakWeeklyKm * more),
			peakLongKm: Math.min(35, t.longRunKm + 2 * level),
			paces: paces.table,
			prefs: prefsFor(a),
			pullupMax: latestPullups(a.id),
			weights: weightsFor(a.id)
		}
	};
}

/**
 * (Re)generate the plan from today on. Sessions you moved or skipped are kept,
 * and the generator's version of a moved session that week is dropped.
 */
export function regeneratePlan(a: Athlete) {
	const g = activeGoal(a.id);
	if (!g) return 0;
	const { today, input } = planInputs(a, g);
	const kept = db
		.select()
		.from(planSession)
		.where(
			and(
				eq(planSession.athleteId, a.id),
				eq(planSession.goalId, g.id),
				gte(planSession.date, today)
			)
		)
		.all()
		.filter((s) => s.moved || s.skipped);
	const keptKeys = new Set(kept.map((s) => `${s.week}:${s.type}`));
	const { sessions } = generatePlan(input);
	// Runs already on Garmin get new ids: remove the old events, re-send those dates
	const onGarmin = db
		.select({ date: planSession.date, eventId: planSession.intervalsEventId })
		.from(planSession)
		.where(
			and(
				eq(planSession.athleteId, a.id),
				gte(planSession.date, today),
				isNotNull(planSession.intervalsEventId)
			)
		)
		.all();
	const resendDates = new Set(onGarmin.map((r) => r.date));
	const resend = (date: string, kind: string) =>
		kind === 'run' && resendDates.has(date)
			? { intervalsEventId: 'pending', intervalsHash: null }
			: { intervalsEventId: null, intervalsHash: null };
	db.transaction((tx) => {
		tx.delete(planSession)
			.where(and(eq(planSession.athleteId, a.id), gte(planSession.date, today)))
			.run();
		// sessions from goals that are no longer active go too
		for (const s of kept) {
			const { id: _id, ...rest } = s;
			tx.insert(planSession)
				.values({ ...rest, ...resend(s.date, s.kind) })
				.run();
		}
		for (const s of sessions) {
			if (keptKeys.has(`${s.week}:${s.type}`)) continue;
			tx.insert(planSession)
				.values({ ...s, athleteId: a.id, goalId: g.id, ...resend(s.date, s.kind) })
				.run();
		}
		// adjusted sessions are gone, so earlier reviews can no longer be undone
		tx.update(planRevision).set({ before: null }).where(eq(planRevision.athleteId, a.id)).run();
	});
	forgetEvents(onGarmin.flatMap((r) => (r.eventId && r.eventId !== 'pending' ? [r.eventId] : [])));
	if (resendDates.size) void refreshSent(a).catch((e) => console.warn('[intervals]', e.message));
	return sessions.length;
}

/**
 * Bring base-phase strength in an existing plan up to date, in place (a full
 * regeneration would reset volume from recent mileage). Older plans had
 * upper/push/pull/legs sessions; the base phase is now three full-body
 * sessions. Moves and skips are kept. Does nothing once converted.
 */
const BASE_CONVERSION: Record<string, StrengthType> = {
	legs: 'full-legs',
	push: 'full-push',
	pull: 'full-pull',
	upper: 'full-pull'
};

export function convertBaseStrength(a: Athlete) {
	const g = activeGoal(a.id);
	if (!g) return 0;
	const today = athleteToday(a.id);
	const ahead = sessionsBetween(a.id, today, g.date);
	// old push/pull/legs sessions, and full-body ones from before the A/B versions
	const old = ahead.filter(
		(s) =>
			s.phase === 'base' &&
			s.kind === 'strength' &&
			(s.type in BASE_CONVERSION ||
				(s.type.startsWith('full-') && (s.details as StrengthDetails).variant === undefined))
	);
	if (!old.length) return 0;
	const weights = weightsFor(a.id);
	const flags = new Map(
		planWeeks(macroPhases(g.startDate, g.date, g.distance)).map((w) => [w.monday, w])
	);
	const session = (type: StrengthType, monday: string, week: number, test?: string[]) => {
		const w = flags.get(monday);
		return strengthSession(
			type,
			'base',
			weights,
			!!w?.recovery,
			test ?? (w?.test ? TESTS[type] : undefined),
			baseVariant(week)
		)!;
	};
	db.transaction((tx) => {
		for (const s of old) {
			const type = BASE_CONVERSION[s.type] ?? (s.type as StrengthType);
			const next = session(type, weekStart(s.date), s.week, (s.details as StrengthDetails).test);
			tx.update(planSession)
				.set({ type, title: next.title, details: next.details })
				.where(eq(planSession.id, s.id))
				.run();
		}
		// Plans from before Tuesday sessions existed get one added
		const weeks = new Set(old.filter((s) => s.type === 'upper').map((s) => weekStart(s.date)));
		for (const monday of weeks) {
			const tuesday = addDays(monday, 1);
			if (tuesday < today) continue;
			const week = old.find((s) => weekStart(s.date) === monday)!.week;
			const push = session('full-push', monday, week);
			tx.insert(planSession)
				.values({
					athleteId: a.id,
					goalId: g.id,
					date: tuesday,
					kind: 'strength',
					type: 'full-push',
					title: push.title,
					optional: false,
					key: false,
					details: push.details,
					phase: 'base',
					week
				})
				.run();
		}
	});
	return old.length;
}

/**
 * Bring upcoming strength sessions in line with your chosen style, in place:
 * dates, moves, skips and planned tests stay, runs are not touched. Today's
 * session is left alone once you've trained. The mobility style has a Tuesday
 * session in the build and peak phases and the strength style doesn't, so those
 * are added or removed.
 */
export function applyStrengthStyle(a: Athlete) {
	const g = activeGoal(a.id);
	if (!g) return 0;
	const today = athleteToday(a.id);
	const style = prefsFor(a).strengthStyle ?? 'mobility';
	const from = trainedStrengthOn(a.id, today) ? addDays(today, 1) : today;
	const monday = weekStart(from);
	const strength = sessionsBetween(a.id, monday, g.date).filter(
		(s) => s.goalId === g.id && s.kind === 'strength'
	);
	const ahead = strength.filter((s) => s.date >= from);
	const sharp = (phase: string) => phase === 'build' || phase === 'peak';
	const extra = ahead.filter(
		(s) => style === 'strength' && sharp(s.phase) && s.type === 'move-push'
	);
	const stale = ahead.filter(
		(s) => !extra.includes(s) && typeInStyle(s.type, s.phase as PhaseName, style) !== s.type
	);
	const tuesdays =
		style === 'mobility'
			? planWeeks(macroPhases(g.startDate, g.date, g.distance))
					.map((w, i) => ({ ...w, week: i + 1, tuesday: addDays(w.monday, 1) }))
					.filter((w) => {
						const own = strength.filter((s) => s.week === w.week);
						return (
							sharp(w.phase) &&
							w.tuesday >= from &&
							own.length > 0 &&
							!own.some((s) => typeInStyle(s.type, w.phase, style) === 'move-push')
						);
					})
			: [];
	if (!stale.length && !extra.length && !tuesdays.length) return 0;
	const weights = weightsFor(a.id);
	db.transaction((tx) => {
		for (const s of extra) tx.delete(planSession).where(eq(planSession.id, s.id)).run();
		for (const w of tuesdays) {
			const next = strengthSession(
				'move-push',
				w.phase,
				weights,
				w.recovery,
				w.test ? TESTS['move-push'] : undefined,
				baseVariant(w.week)
			)!;
			tx.insert(planSession)
				.values({
					athleteId: a.id,
					goalId: g.id,
					date: w.tuesday,
					kind: 'strength',
					type: 'move-push',
					title: next.title,
					details: next.details,
					phase: w.phase,
					week: w.week
				})
				.run();
		}
		for (const s of stale) {
			const type = typeInStyle(s.type, s.phase as PhaseName, style);
			const next = strengthSession(
				type,
				s.phase as PhaseName,
				weights,
				s.title.includes('light week'),
				(s.details as StrengthDetails).test,
				baseVariant(s.week)
			);
			if (!next) continue;
			tx.update(planSession)
				.set({ type, title: next.title, details: next.details })
				.where(eq(planSession.id, s.id))
				.run();
		}
	});
	return stale.length + extra.length + tuesdays.length;
}

function trainedStrengthOn(athleteId: number, day: string) {
	return !!db
		.select({ id: activity.id })
		.from(activity)
		.where(
			and(
				eq(activity.athleteId, athleteId),
				gte(activity.startDateLocal, day),
				lte(activity.startDateLocal, `${day}T23:59:59`),
				inArray(activity.sportType, [...STRENGTH_SPORTS])
			)
		)
		.get();
}

/**
 * Sets your working weight for one exercise and updates it in every strength
 * session from today on (light weeks use the lighter bell). Past sessions keep
 * what they prescribed.
 */
export function setWorkingWeight(a: Athlete, exercise: string, kg: number) {
	if (!EXERCISES[exercise] || !BELLS.includes(kg)) return 0;
	const today = athleteToday(a.id);
	const ahead = db
		.select()
		.from(planSession)
		.where(
			and(
				eq(planSession.athleteId, a.id),
				eq(planSession.kind, 'strength'),
				gte(planSession.date, today)
			)
		)
		.all();
	let changed = 0;
	db.transaction((tx) => {
		tx.insert(workingWeight)
			.values({ athleteId: a.id, exercise, kg })
			.onConflictDoUpdate({
				target: [workingWeight.athleteId, workingWeight.exercise],
				set: { kg, updatedAt: new Date() }
			})
			.run();
		for (const s of ahead) {
			const d = s.details as StrengthDetails;
			if (!d.exercises?.some((e) => e.key === exercise && e.kg != null)) continue;
			const light = s.title.includes('light week');
			const exercises = d.exercises.map((e) =>
				e.key === exercise && e.kg != null ? { ...e, kg: light ? snapToBell(kg * 0.8) : kg } : e
			);
			tx.update(planSession)
				.set({ details: { ...d, exercises } })
				.where(eq(planSession.id, s.id))
				.run();
			changed++;
		}
	});
	return changed;
}

/** Strength session types a benchmark can be tested in, by category. */
const TEST_TYPES: Record<string, string[]> = {
	pull: ['full-pull', 'upper', 'move-pull'],
	push: ['full-push', 'upper', 'move-push'],
	legs: ['full-legs', 'legs', 'move-legs'],
	core: ['full-push', 'upper', 'full-legs', 'legs', 'move-push', 'move-legs', 'move-pull'],
	balance: ['move-legs', 'full-legs', 'legs'],
	mobility: ['move-legs', 'move-pull', 'full-legs', 'legs']
};

/**
 * Keeps benchmark tests in the plan. A benchmark is due when it has never been
 * tested, or when a planned test passed without a result logged after it. A due
 * test with nothing planned in the next two weeks goes on the next suitable
 * strength session, so a missed test simply comes back.
 */
export function planBenchmarkTests(a: Athlete) {
	const g = activeGoal(a.id);
	if (!g) return 0;
	const today = athleteToday(a.id);
	const rows = db.select().from(benchmark).where(eq(benchmark.athleteId, a.id)).all();
	if (!rows.length) return 0;
	const lastResult = new Map<number, string>();
	for (const r of db
		.select()
		.from(benchmarkResult)
		.where(
			inArray(
				benchmarkResult.benchmarkId,
				rows.map((b) => b.id)
			)
		)
		.all())
		if ((lastResult.get(r.benchmarkId) ?? '') < r.date) lastResult.set(r.benchmarkId, r.date);

	const strength = sessionsBetween(a.id, g.startDate, g.date).filter((s) => s.kind === 'strength');
	const testsOf = (s: (typeof strength)[number]) =>
		((s.details as { test?: string[] }).test ?? []) as string[];
	// today's session only counts while it hasn't been done
	const doneToday = trainedStrengthOn(a.id, today);
	const ahead = strength.filter(
		(s) => !s.skipped && (s.date > today || (s.date === today && !doneToday))
	);
	const horizon = addDays(today, 14);

	const add = new Map<number, string[]>();
	const strip = new Map<number, string[]>();
	for (const b of rows) {
		const done = lastResult.get(b.id);
		// just tested: drop extra tests of it planned in the next three weeks
		if (done)
			for (const s of ahead)
				if (s.date <= addDays(done, 21) && testsOf(s).includes(b.key ?? ''))
					strip.set(s.id, [...(strip.get(s.id) ?? []), b.key!]);
	}
	for (const b of rows) {
		const types = TEST_TYPES[b.category];
		if (!types || !b.key) continue;
		const last = lastResult.get(b.id);
		const missed = strength.some(
			(s) => s.date < today && testsOf(s).includes(b.key!) && (!last || s.date > last)
		);
		if (last && !missed) continue;
		const planned = ahead.some(
			(s) => s.date <= horizon && (testsOf(s).includes(b.key!) || add.get(s.id)?.includes(b.key!))
		);
		if (planned) continue;
		const slot = ahead.find((s) => types.includes(s.type));
		if (slot) add.set(slot.id, [...(add.get(slot.id) ?? []), b.key]);
	}
	const ids = new Set([...add.keys(), ...strip.keys()]);
	if (!ids.size) return 0;
	db.transaction((tx) => {
		for (const id of ids) {
			const s = strength.find((x) => x.id === id)!;
			const test = [...testsOf(s), ...(add.get(id) ?? [])].filter(
				(k) => !strip.get(id)?.includes(k)
			);
			const details = { ...(s.details as object), test: test.length ? test : undefined };
			tx.update(planSession)
				.set({ details: details as SessionDetails })
				.where(eq(planSession.id, id))
				.run();
		}
	});
	return ids.size;
}

/** The next planned test date for each benchmark key. */
export function nextBenchmarkTests(a: Athlete): Record<string, string> {
	const g = activeGoal(a.id);
	if (!g) return {};
	const today = athleteToday(a.id);
	const out: Record<string, string> = {};
	for (const s of sessionsBetween(a.id, today, g.date)) {
		if (s.kind !== 'strength' || s.skipped) continue;
		for (const k of (s.details as { test?: string[] }).test ?? []) out[k] ??= s.date;
	}
	return out;
}

export function hasPlan(athleteId: number, goalId: number) {
	return !!db
		.select({ id: planSession.id })
		.from(planSession)
		.where(and(eq(planSession.athleteId, athleteId), eq(planSession.goalId, goalId)))
		.get();
}

// ------------------------------------------------------------------ views

const fmtPace = (s: number) =>
	`${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export interface ResolvedStep {
	label: string;
	pace: string | null;
	children?: ResolvedStep[];
	reps?: number;
}

const STEP_LABEL: Record<string, string> = {
	warmup: 'Warm-up',
	cooldown: 'Cool-down',
	steady: 'Run',
	work: 'Hard',
	recover: 'Recover'
};
const PACE_LABEL: Record<string, string> = {
	easy: 'easy',
	marathon: 'marathon pace',
	threshold: 'threshold',
	interval: 'interval pace',
	strides: 'strides, relaxed fast',
	jog: 'easy jog',
	goal: 'goal pace'
};

function resolveSteps(steps: Step[], paces: ReturnType<typeof paceTableFor>): ResolvedStep[] {
	return steps.map((s) => {
		if (s.kind === 'repeat')
			return {
				label: `${s.reps} ×`,
				pace: null,
				reps: s.reps,
				children: resolveSteps(s.steps, paces)
			};
		const amount = s.km
			? `${Math.round(s.km * 10) / 10} km`
			: s.minutes
				? `${s.minutes} min`
				: `${s.seconds} s`;
		const sec = s.pace === 'goal' ? paces.table.goal : paces.table[s.pace];
		const pace =
			s.pace === 'easy'
				? `${fmtPace(paces.easyRange[0])}–${fmtPace(paces.easyRange[1])} /km`
				: s.pace === 'jog'
					? 'easy jog'
					: sec
						? `${fmtPace(sec)} /km`
						: null;
		const name =
			s.pace === 'goal' && paces.easedFrom
				? 'goal pace, eased to your fitness'
				: PACE_LABEL[s.pace];
		return { label: `${STEP_LABEL[s.kind] ?? s.kind} ${amount} · ${name}`, pace };
	});
}

const hasGoalPace = (steps: Step[]): boolean =>
	steps.some((s) => (s.kind === 'repeat' ? hasGoalPace(s.steps) : s.pace === 'goal'));

function resolveDetails(d: SessionDetails, paces: ReturnType<typeof paceTableFor>) {
	if (d.kind === 'run') {
		const eased = paces.easedFrom && hasGoalPace(d.steps);
		return {
			...d,
			resolved: resolveSteps(d.steps, paces),
			paceNote: eased
				? `Your goal pace is ${fmtPace(paces.easedFrom!)} /km. This starts at your current race pace and speeds up as you get fitter.`
				: null
		};
	}
	if (d.kind === 'strength') {
		return {
			...d,
			exercises: d.exercises.map((e) => ({
				...e,
				name: EXERCISES[e.key]?.name ?? e.key,
				cue: EXERCISES[e.key]?.cue ?? '',
				loadNote: EXERCISES[e.key]?.loadNote ?? null,
				focusLabel: FOCUS_INFO[e.focus].label,
				focusTip: FOCUS_INFO[e.focus].tip
			})),
			focusInfo: d.focus.map((f) => ({ key: f, ...FOCUS_INFO[f] })),
			testNames: (d.test ?? []).map((k) => benchmarkDef(k)?.name ?? k)
		};
	}
	return d;
}

export function sessionsBetween(athleteId: number, from: string, to: string) {
	return db
		.select()
		.from(planSession)
		.where(
			and(
				eq(planSession.athleteId, athleteId),
				gte(planSession.date, from),
				lte(planSession.date, to)
			)
		)
		.orderBy(asc(planSession.date), asc(planSession.id))
		.all();
}

function activitiesBetween(athleteId: number, from: string, to: string) {
	return db
		.select({
			id: activity.id,
			startDateLocal: activity.startDateLocal,
			sportType: activity.sportType,
			distance: activity.distance,
			movingTime: activity.movingTime,
			name: activity.name
		})
		.from(activity)
		.where(
			and(
				eq(activity.athleteId, athleteId),
				gte(activity.startDateLocal, from),
				lte(activity.startDateLocal, `${to}T23:59:59`)
			)
		)
		.all();
}

const toItem = (s: ReturnType<typeof sessionsBetween>[number]): PlanItem => ({
	id: s.id,
	date: s.date,
	kind: s.kind,
	type: s.type,
	optional: s.optional,
	key: s.key,
	skipped: s.skipped,
	unmatched: s.unmatched ?? undefined,
	km: (s.details as SessionDetails).kind === 'run' ? (s.details as { km: number }).km : undefined
});

/** One week of the plan with paces, statuses and matched activities. */
export function getWeek(a: Athlete, monday: string) {
	const today = athleteToday(a.id);
	const g = activeGoal(a.id);
	const sunday = addDays(monday, 6);
	const rows = sessionsBetween(a.id, monday, sunday);
	const items = rows.map(toItem);
	// Match together with the weeks around it: an activity can match a session a
	// day off, so Sunday's long run must be claimed by Sunday's session before
	// Monday's easy run can look at it.
	const acts = activitiesBetween(a.id, addDays(monday, -7), addDays(sunday, 7));
	const matched = matchActivities(
		sessionsBetween(a.id, addDays(monday, -7), addDays(sunday, 7)).map(toItem),
		acts
	);
	const paces = paceTableFor(a, g);
	const weekActs = acts.filter(
		(x) => dayOf(x.startDateLocal) >= monday && dayOf(x.startDateLocal) <= sunday
	);
	const phases = g ? macroPhases(g.startDate, g.date, g.distance) : [];
	const phase = phaseOn(phases, monday) ?? phaseOn(phases, sunday);

	return {
		monday,
		today,
		phase: phase && {
			name: phase.name,
			...PHASE_INFO[phase.name],
			recovery: phase.recoveryWeeks.includes(monday),
			test: phase.testWeek === monday
		},
		week: rows[0]?.week ?? null,
		days: Array.from({ length: 7 }, (_, i) => {
			const date = addDays(monday, i);
			return {
				date,
				sessions: rows
					.filter((s) => s.date === date)
					.map((s, _i, all) => {
						const m = matched.get(s.id);
						return {
							id: s.id,
							kind: s.kind,
							type: s.type,
							title: s.title,
							optional: s.optional,
							key: s.key,
							moved: s.moved,
							skipped: s.skipped,
							unlinked: s.unmatched?.length ?? 0,
							onGarmin: !!s.intervalsEventId,
							status: sessionStatus(toItem(s), !!m, today),
							activity: m
								? { id: m.id, name: m.name, km: m.distance / 1000, movingTime: m.movingTime }
								: null,
							details: resolveDetails(s.details as SessionDetails, paces)
						};
					}),
				unplanned: acts
					.filter(
						(x) =>
							dayOf(x.startDateLocal) === date && ![...matched.values()].some((m) => m.id === x.id)
					)
					.map((x) => ({ id: x.id, name: x.name, sportType: x.sportType, km: x.distance / 1000 }))
			};
		}),
		summary: summarizeWeek(items, matched, weekActs),
		hasGoal: !!g
	};
}

export function getWeekWithWarnings(a: Athlete, monday: string) {
	const w = getWeek(a, monday);
	return { ...w, warnings: weekWarnings(w.days) };
}

/**
 * Rule checks after you move things around: legs the day before a key run,
 * or two key runs on consecutive days.
 */
export function weekWarnings(
	days: {
		date: string;
		sessions: { type: string; key: boolean; skipped: boolean; title: string }[];
	}[]
) {
	const warnings: string[] = [];
	const active = (d: (typeof days)[number]) => d.sessions.filter((s) => !s.skipped);
	for (let i = 0; i < days.length - 1; i++) {
		const today = active(days[i]);
		const tomorrow = active(days[i + 1]);
		const nextKey = tomorrow.find((s) => s.key);
		if (nextKey && today.some((s) => HEAVY_LEG_TYPES.has(s.type))) {
			warnings.push(
				`Legs on ${days[i].date} is the day before “${nextKey.title}”; heavy legs can blunt that session.`
			);
		}
		if (nextKey && today.some((s) => s.key)) {
			warnings.push(
				`Two key runs back to back (${days[i].date} and ${days[i + 1].date}); consider an easy day between.`
			);
		}
	}
	return warnings;
}

/** Every week of the plan with planned vs actual km, for the season overview. */
export function getSeason(a: Athlete) {
	const g = activeGoal(a.id);
	if (!g) return null;
	const today = athleteToday(a.id);
	const { input } = planInputs(a, g);
	const weeks = planWeeks(input.phases);
	const targets = weeklyTargets(weeks, input);
	const runs = db
		.select({ startDateLocal: activity.startDateLocal, distance: activity.distance })
		.from(activity)
		.where(
			and(
				eq(activity.athleteId, a.id),
				inArray(activity.sportType, ['Run', 'TrailRun', 'VirtualRun']),
				gte(activity.startDateLocal, targets[0]?.monday ?? today)
			)
		)
		.all();
	const actual = new Map<string, number>();
	for (const r of runs) {
		const w = weekStart(dayOf(r.startDateLocal));
		actual.set(w, (actual.get(w) ?? 0) + r.distance / 1000);
	}
	// Show what is actually stored, including weekly adjustments; the targets
	// are recomputed from recent volume and would drift from the real plan.
	const stored = new Map<string, { km: number; long: number }>();
	for (const r of sessionsBetween(a.id, g.startDate, g.date)) {
		if (r.kind !== 'run' || r.optional) continue;
		const w = weekStart(r.date);
		const km = (r.details as { km: number }).km;
		const e = stored.get(w) ?? { km: 0, long: 0 };
		stored.set(w, { km: e.km + km, long: r.type === 'long' ? km : e.long });
	}
	return targets.map((t) => ({
		week: t.week,
		monday: t.monday,
		phase: t.phase,
		recovery: t.recovery,
		plannedKm: stored.has(t.monday) ? Math.round(stored.get(t.monday)!.km) : t.km,
		longKm: stored.has(t.monday) ? stored.get(t.monday)!.long : t.longKm,
		actualKm: t.monday <= today ? Math.round((actual.get(t.monday) ?? 0) * 10) / 10 : null
	}));
}

/** Today's and tomorrow's sessions for the Today page. */
export function getUpcoming(a: Athlete) {
	const today = athleteToday(a.id);
	const week = getWeek(a, weekStart(today));
	const next = addDays(today, 1);
	const nextWeek = next > addDays(weekStart(today), 6) ? getWeek(a, weekStart(next)) : week;
	return {
		today: week.days.find((d) => d.date === today)!,
		tomorrow: nextWeek.days.find((d) => d.date === next)!
	};
}
