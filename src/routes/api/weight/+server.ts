import { error, json } from '@sveltejs/kit';
import { setWorkingWeight } from '#lib/server/plan.ts';
import { BELLS, EXERCISES } from '#lib/server/engine/plan/strength.ts';
import type { RequestHandler } from './$types';

/** Change your working weight for one exercise: { exercise, kg }. */
export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.athlete) error(401, 'Not signed in');
	const body = (await request.json().catch(() => ({}))) as { exercise?: unknown; kg?: unknown };
	const exercise = String(body.exercise ?? '');
	const kg = Number(body.kg);
	if (!EXERCISES[exercise] || !BELLS.includes(kg)) error(400, 'Invalid exercise or weight');
	const updated = setWorkingWeight(locals.athlete, exercise, kg);
	return json({ ok: true, updated });
};
