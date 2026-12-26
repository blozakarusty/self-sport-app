import { and, asc, eq } from 'drizzle-orm';
import { db } from './db';
import { benchmark, benchmarkResult, type Athlete } from './db/schema';
import { athleteToday } from './dashboard';
import { phaseOn } from './engine/goals/phases';
import { addDays } from './engine/metrics/load';
import {
	dayPlan,
	restingKcal,
	scaleOn,
	trendAdvice,
	weightOutlook,
	type PlannedItem
} from './engine/nutrition/nutrition';
import { weeklyTrend } from './engine/strength/benchmarks';
import { activeGoal, goalTimeline } from './goals';
import { sessionsBetween } from './plan';
import { addBenchmarkFromLibrary, ensureStarterBenchmarks } from './strength';

/** Body weight lives with the benchmarks, so Strength and Nutrition share one log. */
export function weightBenchmark(athleteId: number) {
	const find = () =>
		db
			.select()
			.from(benchmark)
			.where(and(eq(benchmark.athleteId, athleteId), eq(benchmark.key, 'body-weight')))
			.get();
	ensureStarterBenchmarks(athleteId);
	if (!find()) addBenchmarkFromLibrary(athleteId, 'body-weight');
	return find()!;
}

export function getNutrition(a: Athlete) {
	const today = athleteToday(a.id);
	const b = weightBenchmark(a.id);
	const log = db
		.select({ id: benchmarkResult.id, date: benchmarkResult.date, value: benchmarkResult.value })
		.from(benchmarkResult)
		.where(eq(benchmarkResult.benchmarkId, b.id))
		.orderBy(asc(benchmarkResult.date), asc(benchmarkResult.id))
		.all();
	// average the last week of weigh-ins: one day says little
	const last = log.at(-1);
	const lately = last ? log.filter((r) => r.date > addDays(last.date, -7)) : [];
	const kg = lately.length
		? lately.reduce((n, r) => n + r.value, 0) / lately.length
		: (a.weightKg ?? null);

	const g = activeGoal(a.id);
	const race = g && g.date > today ? g : null;
	const phases = race ? goalTimeline(race, today).phases : [];
	const phaseOf = (d: string) => phaseOn(phases, d)?.name ?? null;
	const items: PlannedItem[] = race
		? sessionsBetween(a.id, today, race.date)
				.filter((s) => !s.skipped && !s.optional)
				.map((s) => {
					const d = s.details as { km?: number; minutes?: number };
					return { date: s.date, kind: s.kind, type: s.type, km: d.km, minutes: d.minutes };
				})
		: [];

	const profile = a.bodyProfile ?? null;
	const body = kg ? { kg, resting: restingKcal(kg, Number(today.slice(0, 4)), profile) } : null;
	const outlook =
		body && race && b.target != null
			? weightOutlook(today, race.date, items, body, b.target, phaseOf)
			: null;
	const scale = outlook?.scale ?? 0;
	const days =
		body && race
			? Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) =>
					dayPlan(d, items, race.date, body, scaleOn(scale, phaseOf(d)))
				)
			: [];

	const recent = log.filter((r) => r.date >= addDays(today, -28));
	const trend = weeklyTrend(recent);
	return {
		today,
		kg,
		fromStrava: !lately.length && kg != null,
		target: b.target,
		log,
		race: race && { name: race.name, date: race.date },
		phase: phaseOf(today),
		profile,
		outlook,
		days,
		trend,
		advice: trendAdvice(recent, trend, outlook?.perWeek ?? 0)
	};
}
