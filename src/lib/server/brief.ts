/**
 * Gathers the data for the overview card on the Today page. The wording and
 * priorities live in engine/brief. No AI call, so it is instant and always
 * matches the plan.
 */
import type { Athlete } from './db/schema';
import { athleteToday, getDashboard } from './dashboard';
import { buildBrief, type Brief } from './engine/brief/brief';
import { addDays } from './engine/metrics/load';
import { weekStart } from './engine/metrics/volume';
import type { SessionDetails } from './engine/plan/generate';
import type { Step } from './engine/plan/runs';
import { benchmarkDef } from './engine/strength/benchmarks';
import { getGoalView } from './goals';
import { getWeek, nextBenchmarkTests } from './plan';

const allEasy = (steps: Step[]): boolean =>
	steps.every((s) => (s.kind === 'repeat' ? allEasy(s.steps) : s.pace === 'easy'));

export function getBrief(a: Athlete): Brief | null {
	const v = getGoalView(a);
	if (!v) return null;
	const today = athleteToday(a.id);
	const monday = weekStart(today);
	const daysTo = (d: string) => Math.round((Date.parse(d) - Date.parse(today)) / 864e5);

	// On Sunday, look ahead to next week once today's sessions are done
	const thisWeek = getWeek(a, monday);
	const weekDone =
		addDays(monday, 6) === today &&
		v.goal.date > today &&
		!thisWeek.days[6].sessions.some(
			(s) => s.status === 'today' && !s.optional && (s.kind === 'run' || s.kind === 'strength')
		);
	const focusMonday = weekDone ? addDays(monday, 7) : monday;
	const focus = weekDone ? getWeek(a, focusMonday) : thisWeek;

	const past = [addDays(focusMonday, -7), addDays(focusMonday, -14)]
		.map((m) => getWeek(a, m).summary)
		.filter((s) => s.plannedKm > 0);

	const next = v.phases.find((p) => p.start > today);
	const taper = v.phases.find((p) => p.name === 'taper');
	const { acwrZone, tsb } = getDashboard(a).current;

	return buildBrief({
		goalName: v.goal.name,
		targetTime: v.goal.targetTime,
		daysToGo: v.daysToGo,
		daysToTaper: daysTo(taper?.start ?? v.goal.date),
		phase: v.current,
		nextPhase: next ?? null,
		week: v.week,
		totalWeeks: v.totalWeeks,
		fitness: v.fitness,
		past: past.length
			? {
					weeks: past.length,
					plannedKm: past.reduce((n, s) => n + s.plannedKm, 0),
					ranKm: past.reduce((n, s) => n + s.actualKm, 0)
				}
			: null,
		// a mild "caution" is normal when you pick up again after a quiet week
		load: { ramping: acwrZone === 'high', tired: tsb < -30 },
		nextWeek: weekDone,
		recoveryWeek: focus.phase?.recovery ?? false,
		sessions: focus.days.flatMap((d) =>
			d.sessions.map((s) => {
				const details = s.details as SessionDetails;
				return { ...s, date: d.date, easy: details.kind === 'run' && allEasy(details.steps) };
			})
		),
		tests: Object.entries(nextBenchmarkTests(a))
			.filter(([, date]) => date >= focusMonday && date <= addDays(focusMonday, 6))
			.map(([k, date]) => ({ date, name: benchmarkDef(k)?.name ?? k }))
	});
}
