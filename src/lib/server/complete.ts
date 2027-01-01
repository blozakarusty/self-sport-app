/**
 * Marking a planned session done without a Strava recording. The completion is
 * stored as an in-app activity (source 'app'), so matching, training load,
 * strength counts and coach feedback treat it like any synced activity.
 */
import { and, eq } from 'drizzle-orm';
import { db } from './db';
import { activity, planSession, type Athlete, type StrengthSplit } from './db/schema';
import { athleteToday } from './dashboard';

const SPORT: Record<string, string> = { strength: 'WeightTraining', leisure: 'Tennis' };
const SPLIT: Record<string, StrengthSplit> = {
	'full-push': 'full',
	'full-legs': 'full',
	'full-pull': 'full',
	'move-core': 'full',
	'move-push': 'full',
	'move-legs': 'full',
	'move-flow': 'full',
	'move-pull': 'full',
	legs: 'legs',
	upper: 'full',
	push: 'push',
	pull: 'pull'
};

export const appActivityId = (sessionId: number) => `app:plan-${sessionId}`;

export class CompleteError extends Error {}

export function completeSession(
	a: Athlete,
	sessionId: number,
	input: { minutes: number; rpe: number | null }
) {
	const s = db
		.select()
		.from(planSession)
		.where(and(eq(planSession.id, sessionId), eq(planSession.athleteId, a.id)))
		.get();
	if (!s) throw new CompleteError('Session not found.');
	const sportType = SPORT[s.kind];
	if (!sportType) throw new CompleteError('Runs are recorded through Strava.');
	if (s.date > athleteToday(a.id)) throw new CompleteError("You can't complete a future session.");
	const minutes = Math.round(Math.min(Math.max(input.minutes, 5), 300));
	const rpe = input.rpe == null ? null : Math.round(Math.min(Math.max(input.rpe, 1), 10));

	const values = {
		id: appActivityId(s.id),
		source: 'app',
		sourceId: `plan-${s.id}`,
		athleteId: a.id,
		name: s.title,
		sportType,
		startDate: `${s.date}T17:00:00Z`,
		startDateLocal: `${s.date}T18:00:00`,
		movingTime: minutes * 60,
		elapsedTime: minutes * 60,
		strengthSplit: SPLIT[s.type] ?? null,
		rpe
	};
	db.insert(activity)
		.values(values)
		.onConflictDoUpdate({
			target: activity.id,
			set: { movingTime: values.movingTime, elapsedTime: values.elapsedTime, rpe, name: s.title }
		})
		.run();
}

/** Removes a completion made in the app; Strava activities are never touched. */
export function uncompleteSession(a: Athlete, sessionId: number) {
	db.delete(activity)
		.where(
			and(
				eq(activity.id, appActivityId(sessionId)),
				eq(activity.athleteId, a.id),
				eq(activity.source, 'app')
			)
		)
		.run();
}
