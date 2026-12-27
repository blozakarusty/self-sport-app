import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm';
import { db } from './db';
import { activity, goal, planSession, type Athlete, type Goal } from './db/schema';
import { athleteToday } from './dashboard';
import { addDays } from './engine/metrics/load';
import { weekStart } from './engine/metrics/volume';
import { estimateVdot, predictTime, ESTIMATE_WINDOW_DAYS } from './engine/performance/vdot';
import { macroPhases, PHASE_INFO, phaseOn, planWeek } from './engine/goals/phases';
import {
	expectedVdot,
	goalOutlook,
	goalPaceKm,
	goalStatus,
	longestRoadRun,
	planToDate,
	readinessTargets,
	requiredVdot,
	trainingStatus
} from './engine/goals/readiness';
import { athleteEfforts, weeklyVdot } from './performance';
import { DETAIL_SPORTS } from './sources/strava/index';
import { dayLabel } from '../format';

export function activeGoal(athleteId: number): Goal | null {
	return (
		db
			.select()
			.from(goal)
			.where(and(eq(goal.athleteId, athleteId), eq(goal.active, true)))
			.orderBy(desc(goal.date))
			.get() ?? null
	);
}

/** Phases and the current position in them, without the heavier readiness numbers. */
export function goalTimeline(g: Goal, today: string) {
	const phases = macroPhases(g.startDate, g.date, g.distance);
	const current = phaseOn(phases, today);
	return {
		phases: phases.map((p) => ({ ...p, ...PHASE_INFO[p.name] })),
		current: current && { ...current, ...PHASE_INFO[current.name] },
		week: planWeek(phases, today),
		totalWeeks: phases.reduce((n, p) => n + p.weeks, 0),
		daysToGo: Math.round((Date.parse(g.date) - Date.parse(today)) / 864e5)
	};
}

export function getGoalView(a: Athlete) {
	const g = activeGoal(a.id);
	if (!g) return null;
	const today = athleteToday(a.id);
	const timeline = goalTimeline(g, today);
	const efforts = athleteEfforts(a.id);
	const estimate = estimateVdot(efforts, today);
	const current = estimate?.value ?? null;
	const target = requiredVdot(g.distance, g.targetTime);
	const start = g.startVdot ?? current;
	const taper = timeline.phases.find((p) => p.name === 'taper');
	const taperStart = taper?.start ?? g.date;
	const expected =
		start != null ? expectedVdot(g.startDate, start, target, taperStart, today) : null;

	// Fitness path as race times: one point per week from 26 weeks ago to race
	// week. Yours up to today; the target line from the goal start to race day.
	const actualByWeek = new Map(
		weeklyVdot(efforts, today, 26).map((p) => [weekStart(p.day), p.value])
	);
	const time = (v: number | null) => (v == null ? null : predictTime(v, g.distance));
	const path: { day: string; actual: number | null; target: number | null }[] = [];
	for (let w = addDays(weekStart(today), -25 * 7); w <= weekStart(g.date); w = addDays(w, 7)) {
		const end = addDays(w, 6);
		const day = end > g.date ? g.date : end > today && w <= today ? today : end;
		path.push({
			day,
			actual: time(w <= today ? (actualByWeek.get(w) ?? null) : null),
			target: time(
				start != null && day >= g.startDate
					? expectedVdot(g.startDate, start, target, taperStart, day)
					: null
			)
		});
	}

	// Readiness: your running since the plan started, against what the plan asked for
	const runs = db
		.select({
			startDateLocal: activity.startDateLocal,
			sportType: activity.sportType,
			distance: activity.distance,
			movingTime: activity.movingTime,
			elevationGain: activity.elevationGain,
			laps: activity.laps,
			splits: activity.splits
		})
		.from(activity)
		.where(
			and(
				eq(activity.athleteId, a.id),
				inArray(activity.sportType, DETAIL_SPORTS),
				gte(activity.startDateLocal, g.startDate)
			)
		)
		.all();
	const targets = readinessTargets(g.distance, target);
	const goalPace = g.targetTime / (g.distance / 1000);
	// goal work is prescribed at your race pace of the moment, so count from the slowest of those
	const lowest = Math.min(start ?? target, current ?? target);
	const slowestGoalPace = Math.max(goalPace, predictTime(lowest, g.distance) / (g.distance / 1000));
	const sinceStart = Math.round((Date.parse(today) - Date.parse(g.startDate)) / 864e5) + 1;
	// once you've run today, today's planned run counts too
	const ranToday = runs.some((r) => r.startDateLocal.startsWith(today));
	const planned = planToDate(
		db
			.select({
				date: planSession.date,
				kind: planSession.kind,
				type: planSession.type,
				optional: planSession.optional,
				details: planSession.details
			})
			.from(planSession)
			.where(and(eq(planSession.athleteId, a.id), eq(planSession.goalId, g.id)))
			.orderBy(asc(planSession.date))
			.all(),
		g.startDate,
		ranToday ? addDays(today, 1) : today,
		goalPace
	);
	const day = (d: string) => dayLabel(d);
	const readiness = [
		{
			key: 'volume',
			label: 'Km run since the plan started',
			unit: 'km',
			value: runs.reduce((km, r) => km + r.distance / 1000, 0),
			target: Math.round(planned.km),
			raceDay: Math.round(planned.totalKm),
			note: `Builds toward about ${targets.peakWeeklyKm} km a week in the peak phase.`
		},
		{
			key: 'longrun',
			label: 'Longest road run',
			unit: 'km',
			value: longestRoadRun(runs, today, g.distance, sinceStart),
			target: planned.longKm,
			raceDay: planned.peakLong?.km ?? 0,
			note: [
				planned.nextLong && `Next: ${planned.nextLong.km} km on ${day(planned.nextLong.date)}.`,
				planned.peakLong && `Peaks at ${planned.peakLong.km} km on ${day(planned.peakLong.date)}.`
			]
				.filter(Boolean)
				.join(' ')
		},
		{
			key: 'goalpace',
			label: 'Km at goal pace',
			unit: 'km',
			value: goalPaceKm(runs, today, goalPace, sinceStart, slowestGoalPace),
			target: Math.round(planned.goalPaceKm),
			raceDay: Math.round(planned.totalGoalPaceKm),
			note: planned.firstGoalPace
				? `Goal-pace work starts on ${day(planned.firstGoalPace)}.`
				: 'Laps or km splits at goal pace, or at the eased pace your plan starts from.'
		}
	].map((r) => ({ ...r, status: trainingStatus(r.value, r.target) }));

	return {
		goal: g,
		today,
		...timeline,
		goalPace,
		fitness: {
			start,
			current,
			target,
			expected,
			status: current != null && expected != null ? goalStatus(current, expected) : null,
			predicted: time(current),
			/** race times at the start of the plan and where the path says you should be */
			startTime: time(start),
			expectedTime: time(expected),
			/** the one effort the estimate rests on */
			setBy: estimate && {
				label: estimate.effort.label,
				date: estimate.effort.date,
				ageDays: Math.round((Date.parse(today) - Date.parse(estimate.effort.date)) / 864e5),
				countsUntil: addDays(estimate.effort.date, ESTIMATE_WINDOW_DAYS)
			},
			outlook:
				current != null
					? goalOutlook(
							current,
							target,
							g.distance,
							(Date.parse(taperStart) - Date.parse(today)) / 864e5
						)
					: null
		},
		path,
		readiness
	};
}
