/**
 * How ready you are for a race goal: fitness gap, where you should be by now,
 * and supporting markers (volume, long run, race-pace work). Pure functions.
 * Volume and long-run targets are common coaching guidelines, not science.
 */
import { addDays, dayOf } from '../metrics/load';
import { RUN_SPORTS } from '../metrics/volume';
import { predictTime, vdot } from '../performance/vdot';
import type { Phase } from './phases';

export function requiredVdot(distance: number, targetTime: number): number {
	return vdot(distance, targetTime);
}

/** "3:20", "3:20:00", "45:30" (mm:ss when the first part ≥ 10 and there are 2 parts) */
export function parseGoalTime(raw: string, distance: number): number | null {
	const parts = raw.trim().split(':').map(Number);
	if (parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
	let sec: number;
	if (parts.length === 3) sec = parts[0] * 3600 + parts[1] * 60 + parts[2];
	else if (parts.length === 2) {
		// "3:20" for a marathon means hours:minutes; "22:30" for a 5K means minutes:seconds
		sec =
			distance >= 20_000 && parts[0] < 10
				? parts[0] * 3600 + parts[1] * 60
				: parts[0] * 60 + parts[1];
	} else return null;
	return sec > 0 ? sec : null;
}

/**
 * Expected VDOT on `day`: a straight line from the starting VDOT to the
 * target, reached when the taper starts, then flat to race day.
 */
export function expectedVdot(
	startDay: string,
	startVdot: number,
	targetVdot: number,
	taperStart: string,
	day: string
): number {
	const span = Date.parse(taperStart) - Date.parse(startDay);
	if (span <= 0) return targetVdot;
	const t = Math.min(Math.max((Date.parse(day) - Date.parse(startDay)) / span, 0), 1);
	return startVdot + (targetVdot - startVdot) * t;
}

export type GoalStatus = 'ahead' | 'on-track' | 'behind';

/** Training done against what the plan asked for so far; within 10% is on track. */
export function trainingStatus(done: number, planned: number): GoalStatus | null {
	if (planned <= 0) return null;
	const share = done / planned;
	return share > 1.1 ? 'ahead' : share >= 0.9 ? 'on-track' : 'behind';
}

export function goalStatus(current: number, expected: number): GoalStatus {
	const diff = current - expected;
	if (diff > 0.5) return 'ahead';
	if (diff >= -0.3) return 'on-track';
	return 'behind';
}

/**
 * Needing more than this many VDOT points a week makes a goal a long shot.
 * Rule of thumb: trained runners gain about 1 point every 4 to 6 weeks.
 */
export const MAX_GAIN_PER_WEEK = 0.35;

export interface GoalOutlook {
	/** VDOT points still to gain; 0 when you are already there */
	gap: number;
	weeksToTaper: number;
	/** points a week needed until the taper; null once the taper has started */
	gainPerWeek: number | null;
	longShot: boolean;
	/** race times (s) if you gain 1 point every 4 and every 6 weeks */
	likely: { fast: number; slow: number };
}

/** What a goal asks of you between now and the taper, and what steady training would give. */
export function goalOutlook(
	current: number,
	target: number,
	distance: number,
	daysToTaper: number
): GoalOutlook {
	const weeks = Math.max(0, daysToTaper / 7);
	const gap = Math.max(0, target - current);
	const gainPerWeek = weeks > 0 ? gap / weeks : null;
	return {
		gap,
		weeksToTaper: weeks,
		gainPerWeek,
		longShot: gap >= 1.5 && (gainPerWeek == null || gainPerWeek > MAX_GAIN_PER_WEEK),
		likely: {
			fast: predictTime(current + weeks / 4, distance),
			slow: predictTime(current + weeks / 6, distance)
		}
	};
}

export interface ReadinessTargets {
	/** km per week at the peak of training */
	peakWeeklyKm: number;
	/** longest single run to reach, km */
	longRunKm: number;
	/** km at goal pace over 4 weeks, at peak; 0 when not relevant */
	goalPaceKm4w: number;
}

/**
 * Peak targets by distance and ambition (target VDOT). Faster goals need
 * more volume; e.g. a 3:20 marathon (VDOT ~47) peaks around 62 km/week.
 */
export function readinessTargets(distance: number, targetVdot: number): ReadinessTargets {
	const ambition = Math.min(Math.max((targetVdot - 40) / 20, 0), 1); // 0 at VDOT 40, 1 at 60
	const lerp = (a: number, b: number) => Math.round(a + (b - a) * ambition);
	if (distance >= 40_000) {
		return {
			peakWeeklyKm: lerp(40, 100),
			longRunKm: distance > 43_000 ? 35 : 32,
			goalPaceKm4w: lerp(15, 40)
		};
	}
	if (distance >= 20_000) {
		return { peakWeeklyKm: lerp(35, 85), longRunKm: 20, goalPaceKm4w: lerp(10, 30) };
	}
	if (distance >= 9_000)
		return { peakWeeklyKm: lerp(30, 70), longRunKm: 15, goalPaceKm4w: lerp(6, 15) };
	return { peakWeeklyKm: lerp(25, 60), longRunKm: 12, goalPaceKm4w: lerp(4, 10) };
}

/**
 * Share of the peak target expected by `day`: ramps from the plan start up to
 * 100% by the start of the peak phase, holds, and drops during the taper.
 */
export function rampShare(phases: Phase[], day: string, startShare: number): number {
	const peak = phases.find((p) => p.name === 'peak');
	const taper = phases.find((p) => p.name === 'taper');
	if (!phases.length || !peak) return 1;
	if (taper && day >= taper.start) return 0.6;
	const span = Date.parse(peak.start) - Date.parse(phases[0].start);
	const t =
		span > 0 ? Math.min(Math.max((Date.parse(day) - Date.parse(phases[0].start)) / span, 0), 1) : 1;
	return startShare + (1 - startShare) * t;
}

export interface RunLike {
	startDateLocal: string;
	sportType: string;
	distance: number;
	movingTime: number;
	elevationGain: number;
	laps?: { distance: number; movingTime: number }[] | null;
	splits?: { distance: number; movingTime: number }[] | null;
}

export function weeklyKmAverage(runs: RunLike[], today: string, weeks = 4): number {
	const from = addDays(today, -7 * weeks + 1);
	const km = runs
		.filter(
			(r) =>
				RUN_SPORTS.has(r.sportType) &&
				dayOf(r.startDateLocal) >= from &&
				dayOf(r.startDateLocal) <= today
		)
		.reduce((s, r) => s + r.distance / 1000, 0);
	return km / weeks;
}

/**
 * Longest road run in the window. Trail runs and runs much longer than the
 * goal (an ultra) are left out: they don't show marathon-specific readiness.
 */
export function longestRoadRun(
	runs: RunLike[],
	today: string,
	goalDistance: number,
	days = 42
): number {
	const from = addDays(today, -days + 1);
	return runs
		.filter(
			(r) =>
				r.sportType === 'Run' &&
				dayOf(r.startDateLocal) >= from &&
				dayOf(r.startDateLocal) <= today &&
				r.distance <= goalDistance * 1.1
		)
		.reduce((m, r) => Math.max(m, r.distance / 1000), 0);
}

/**
 * Pace (s/km) for goal-pace work: your race pace at current fitness until that
 * reaches the goal. A goal well ahead of your fitness would otherwise put long
 * blocks at or above threshold effort.
 */
export function trainingGoalPace(goalPace: number, currentRacePace: number): number {
	return Math.max(goalPace, currentRacePace);
}

/**
 * Km run at goal pace ±3%, counted from laps, else per-km splits. `slowest` is
 * the eased pace goal work was prescribed at, so those kilometres count too.
 */
export function goalPaceKm(
	runs: RunLike[],
	today: string,
	goalPace: number,
	days = 28,
	slowest = goalPace
): number {
	const from = addDays(today, -days + 1);
	let km = 0;
	for (const r of runs) {
		if (r.sportType !== 'Run' || dayOf(r.startDateLocal) < from || dayOf(r.startDateLocal) > today)
			continue;
		const segs = r.laps && r.laps.length > 1 ? r.laps : r.splits;
		for (const s of segs ?? []) {
			if (s.distance < 200 || s.movingTime <= 0) continue;
			const pace = s.movingTime / (s.distance / 1000);
			if (pace >= goalPace * 0.97 && pace <= slowest * 1.03) km += s.distance / 1000;
		}
	}
	return km;
}

export interface PlannedRun {
	date: string;
	kind: string;
	type: string;
	optional: boolean;
	details: unknown;
}

interface StepLike {
	kind: string;
	km?: number;
	minutes?: number;
	seconds?: number;
	pace?: string;
	reps?: number;
	steps?: StepLike[];
}

/** Kilometres prescribed at goal pace in a run's structure. */
export function goalPaceKmIn(steps: StepLike[] | undefined, goalPace: number): number {
	let km = 0;
	for (const s of steps ?? []) {
		if (s.kind === 'repeat') km += (s.reps ?? 1) * goalPaceKmIn(s.steps, goalPace);
		else if (s.pace === 'goal') km += s.km ?? ((s.minutes ?? 0) * 60 + (s.seconds ?? 0)) / goalPace;
	}
	return km;
}

export interface PlanToDate {
	/** required run km scheduled from the plan start up to yesterday */
	km: number;
	/** longest long run scheduled so far */
	longKm: number;
	goalPaceKm: number;
	/** the same, over the whole plan up to race day */
	totalKm: number;
	totalGoalPaceKm: number;
	nextLong: { date: string; km: number } | null;
	firstGoalPace: string | null;
	/** the peak week's long run, for the note */
	peakLong: { date: string; km: number } | null;
}

/**
 * What your own plan asked for so far. Readiness compares you with this, not
 * with a generic ramp, so you are only "behind" if you're behind your plan.
 * Today's sessions don't count yet, so an unfinished day never looks missed.
 */
export function planToDate(
	sessions: PlannedRun[],
	start: string,
	today: string,
	goalPace: number
): PlanToDate {
	const runs = sessions.filter((s) => s.kind === 'run' && !s.optional && s.date >= start);
	const past = runs.filter((s) => s.date < today);
	const km = (s: PlannedRun) => (s.details as { km?: number })?.km ?? 0;
	const paceKm = (s: PlannedRun) =>
		goalPaceKmIn((s.details as { steps?: StepLike[] })?.steps, goalPace);
	const longs = runs.filter((s) => s.type === 'long');
	const future = (s: PlannedRun) => s.date >= today;
	const nextLong = longs.find(future);
	const goalWork = runs.filter((s) => paceKm(s) > 0);
	const peak = longs.reduce<PlannedRun | null>((m, s) => (!m || km(s) > km(m) ? s : m), null);
	return {
		km: past.reduce((t, s) => t + km(s), 0),
		longKm: past.filter((s) => s.type === 'long').reduce((m, s) => Math.max(m, km(s)), 0),
		goalPaceKm: past.reduce((t, s) => t + paceKm(s), 0),
		totalKm: runs.reduce((t, s) => t + km(s), 0),
		totalGoalPaceKm: runs.reduce((t, s) => t + paceKm(s), 0),
		nextLong: nextLong ? { date: nextLong.date, km: km(nextLong) } : null,
		firstGoalPace: goalWork.find(future)?.date ?? null,
		peakLong: peak ? { date: peak.date, km: km(peak) } : null
	};
}
