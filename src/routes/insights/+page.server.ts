import { redirect } from '@sveltejs/kit';
import { getInsights } from '#lib/server/insights.ts';
import { recentFeedback } from '#lib/server/feedback.ts';
import { getDashboard } from '#lib/server/dashboard.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (!locals.athlete) redirect(303, '/');
	return {
		...getInsights(locals.athlete),
		feedback: recentFeedback(locals.athlete.id, 30),
		dashboard: getDashboard(locals.athlete)
	};
};
