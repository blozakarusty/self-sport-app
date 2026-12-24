import { and, asc, eq, gte, lte } from 'drizzle-orm';
import { db } from './db';
import { planSession, type Athlete } from './db/schema';
import { athleteToday } from './dashboard';
import { requiredVdot } from './engine/goals/readiness';
import type { FitPaces, WeekRun } from './engine/plan/fit';
import type { RunDetails } from './engine/plan/runs';
import { addDays } from './engine/metrics/load';
import { activeGoal } from './goals';
import { paceTableFor } from './performance';

/** Training paces for workout files, from your fitness right now. */
export function fitPacesFor(a: Athlete): FitPaces {
	const g = activeGoal(a.id);
	const paces = paceTableFor(
		a,
		g ? requiredVdot(g.distance, g.targetTime) : 45,
		g ? g.targetTime / (g.distance / 1000) : undefined
	);
	return { table: paces.table, easyRange: paces.easyRange };
}

/** The week's runs still ahead: from today on, not skipped. Optional runs included. */
export function remainingRuns(a: Athlete, monday: string): WeekRun[] {
	const today = athleteToday(a.id);
	const from = monday > today ? monday : today;
	return db
		.select()
		.from(planSession)
		.where(
			and(
				eq(planSession.athleteId, a.id),
				eq(planSession.kind, 'run'),
				eq(planSession.skipped, false),
				gte(planSession.date, from),
				lte(planSession.date, addDays(monday, 6))
			)
		)
		.orderBy(asc(planSession.date))
		.all()
		.map((s) => ({ date: s.date, title: s.title, details: s.details as RunDetails }));
}
