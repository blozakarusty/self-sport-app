import { fail, redirect } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { athlete, planSession } from '#lib/server/db/schema.ts';
import { athleteToday } from '#lib/server/dashboard.ts';
import { addDays } from '#lib/server/engine/metrics/load.ts';
import { weekStart } from '#lib/server/engine/metrics/volume.ts';
import { activeGoal } from '#lib/server/goals.ts';
import {
	applyStrengthStyle,
	convertBaseStrength,
	planBenchmarkTests,
	getSeason,
	getWeekWithWarnings,
	hasPlan,
	prefsFor,
	regeneratePlan
} from '#lib/server/plan.ts';
import { coachEnabled, latestRevision, runWeeklyReview, undoRevision } from '#lib/server/adapt.ts';
import { difficultyLevel, DIFFICULTY } from '#lib/server/engine/plan/generate.ts';
import { IntervalsError, intervalsEnabled, refreshSent, sendRange } from '#lib/server/intervals.ts';
import type { Athlete } from '#lib/server/db/schema.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	if (!locals.athlete) redirect(303, '/');
	const a = locals.athlete;
	const g = activeGoal(a.id);
	if (!g) return { goal: null };
	if (!hasPlan(a.id, g.id)) regeneratePlan(a);
	convertBaseStrength(a);
	applyStrengthStyle(a);
	planBenchmarkTests(a);

	const today = athleteToday(a.id);
	const requested = url.searchParams.get('week');
	const monday = weekStart(requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : today);
	return {
		goal: { name: g.name, date: g.date, startDate: g.startDate },
		thisMonday: weekStart(today),
		prev: addDays(monday, -7),
		next: addDays(monday, 7),
		week: getWeekWithWarnings(a, monday),
		season: getSeason(a),
		prefs: prefsFor(a),
		difficulties: DIFFICULTY,
		revision: latestRevision(a.id),
		coachEnabled,
		intervalsEnabled
	};
};

function ownSession(athleteId: number, id: number) {
	return db
		.select()
		.from(planSession)
		.where(and(eq(planSession.id, id), eq(planSession.athleteId, athleteId)))
		.get();
}

function keepGarminInStep(a: Athlete) {
	void refreshSent(a).catch((e) => console.warn('[intervals]', e.message));
}

export const actions: Actions = {
	sendGarmin: async ({ locals, request }) => {
		if (!locals.athlete) return fail(401);
		const form = await request.formData();
		const monday = String(form.get('monday') ?? '');
		const weeks = Math.min(Math.max(Number(form.get('weeks')) || 1, 1), 8);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(monday)) return fail(400, { garminMessage: 'Pick a week.' });
		try {
			const r = await sendRange(locals.athlete, monday, addDays(monday, weeks * 7 - 1));
			return {
				garminMessage: r.sent
					? `${r.sent} runs sent to intervals.icu${r.removed ? `, ${r.removed} skipped runs removed` : ''}. Garmin picks them up within a few minutes.`
					: 'No runs left to send in that range.'
			};
		} catch (e) {
			if (e instanceof IntervalsError) return fail(502, { garminMessage: e.message });
			throw e;
		}
	},

	review: async ({ locals }) => {
		if (!locals.athlete) return fail(401);
		const id = await runWeeklyReview(locals.athlete, { force: true });
		if (id) keepGarminInStep(locals.athlete);
		return id
			? { reviewed: true }
			: { reviewMessage: 'Nothing to review: last week is already reviewed or had no plan.' };
	},

	undoReview: async ({ locals, request }) => {
		if (!locals.athlete) return fail(401);
		const id = Number((await request.formData()).get('id'));
		if (!undoRevision(locals.athlete.id, id))
			return fail(400, { reviewMessage: 'This review can no longer be undone.' });
		keepGarminInStep(locals.athlete);
		return { undone: true };
	},

	move: async ({ locals, request }) => {
		if (!locals.athlete) return fail(401);
		const form = await request.formData();
		const s = ownSession(locals.athlete.id, Number(form.get('id')));
		const date = String(form.get('date') ?? '');
		if (!s) return fail(404, { error: 'Session not found.' });
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(400, { error: 'Pick a day.' });
		db.update(planSession).set({ date, moved: true }).where(eq(planSession.id, s.id)).run();
		keepGarminInStep(locals.athlete);
		return { moved: s.id };
	},

	/** "Not done": this activity isn't that session; or relink to clear the list again */
	unlink: async ({ locals, request }) => {
		if (!locals.athlete) return fail(401);
		const form = await request.formData();
		const s = ownSession(locals.athlete.id, Number(form.get('id')));
		if (!s) return fail(404, { error: 'Session not found.' });
		const activityId = String(form.get('activity') ?? '');
		const unmatched =
			form.get('relink') === '1'
				? null
				: activityId
					? [...new Set([...(s.unmatched ?? []), activityId])]
					: s.unmatched;
		db.update(planSession).set({ unmatched }).where(eq(planSession.id, s.id)).run();
		keepGarminInStep(locals.athlete);
		return { unlinked: s.id };
	},

	skip: async ({ locals, request }) => {
		if (!locals.athlete) return fail(401);
		const s = ownSession(locals.athlete.id, Number((await request.formData()).get('id')));
		if (!s) return fail(404, { error: 'Session not found.' });
		db.update(planSession).set({ skipped: !s.skipped }).where(eq(planSession.id, s.id)).run();
		keepGarminInStep(locals.athlete);
		return { skipped: s.id };
	},

	prefs: async ({ locals, request }) => {
		if (!locals.athlete) return fail(401);
		const form = await request.formData();
		const longRunDay = form.get('longRunDay') === 'sat' ? 'sat' : 'sun';
		const optionalExtraRun = form.get('optionalExtraRun') === 'on';
		const difficulty = difficultyLevel({ difficulty: Number(form.get('difficulty') ?? 0) });
		const planPrefs = {
			...prefsFor(locals.athlete),
			longRunDay,
			optionalExtraRun,
			difficulty
		} as const;
		db.update(athlete).set({ planPrefs }).where(eq(athlete.id, locals.athlete.id)).run();
		regeneratePlan({ ...locals.athlete, planPrefs });
		keepGarminInStep({ ...locals.athlete, planPrefs });
		return { prefsSaved: true };
	},

	regenerate: async ({ locals }) => {
		if (!locals.athlete) return fail(401);
		regeneratePlan(locals.athlete);
		return { regenerated: true };
	}
};
