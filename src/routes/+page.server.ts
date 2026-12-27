import { fail } from '@sveltejs/kit';
import { athleteToday, getDashboard } from '#lib/server/dashboard.ts';
import { addDays } from '#lib/server/engine/metrics/load.ts';
import { weekStart } from '#lib/server/engine/metrics/volume.ts';
import { syncAthlete } from '#lib/server/jobs/sync.ts';
import { activityCount } from '#lib/server/sources/strava/index.ts';
import { latestActivity } from '#lib/server/feedback.ts';
import { getBrief } from '#lib/server/brief.ts';
import {
	applyStrengthStyle,
	convertBaseStrength,
	planBenchmarkTests,
	getUpcoming,
	getWeek,
	hasPlan,
	regeneratePlan
} from '#lib/server/plan.ts';
import { activeGoal } from '#lib/server/goals.ts';
import type { Actions, PageServerLoad } from './$types';

function upcomingFor(a: NonNullable<App.Locals['athlete']>) {
	const g = activeGoal(a.id);
	if (!g) return null;
	if (!hasPlan(a.id, g.id)) regeneratePlan(a);
	convertBaseStrength(a);
	applyStrengthStyle(a);
	planBenchmarkTests(a);
	return getUpcoming(a);
}

export const load: PageServerLoad = ({ locals, url }) => {
	if (!locals.athlete) {
		return {
			dashboard: null,
			upcoming: null,
			latest: null,
			brief: null,
			week: null,
			recentFrom: '',
			authError: url.searchParams.get('auth'),
			missingScopes: url.searchParams.get('missing')
		};
	}
	const today = athleteToday(locals.athlete.id);
	return {
		dashboard: getDashboard(locals.athlete),
		week: getWeek(locals.athlete, weekStart(today)).summary,
		// the latest activity's coach note shows on Today when it's from today or yesterday
		recentFrom: addDays(today, -1),
		activityCount: activityCount(locals.athlete.id),
		upcoming: upcomingFor(locals.athlete),
		latest: latestActivity(locals.athlete.id),
		brief: getBrief(locals.athlete),
		authError: null,
		missingScopes: null
	};
};

export const actions: Actions = {
	sync: async ({ locals }) => {
		if (!locals.athlete) return fail(401);
		try {
			const results = await syncAthlete(locals.athlete.id);
			return {
				synced: results.reduce((n, r) => n + r.upserted, 0),
				partial: results.some((r) => r.partial)
			};
		} catch (e) {
			return fail(502, { error: e instanceof Error ? e.message : 'Sync failed' });
		}
	}
};
