import { error, json } from '@sveltejs/kit';
import { CompleteError, completeSession, uncompleteSession } from '#lib/server/complete.ts';
import type { RequestHandler } from './$types';

/** Mark a planned strength or tennis session done: { minutes, rpe }. */
export const POST: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.athlete) error(401, 'Not signed in');
	const id = Number(params.id);
	const body = (await request.json().catch(() => ({}))) as { minutes?: unknown; rpe?: unknown };
	const minutes = Number(body.minutes);
	const rpe = body.rpe == null || body.rpe === '' ? null : Number(body.rpe);
	if (!Number.isInteger(id) || !Number.isFinite(minutes) || (rpe != null && !Number.isFinite(rpe)))
		error(400, 'Invalid input');
	try {
		completeSession(locals.athlete, id, { minutes, rpe });
	} catch (e) {
		if (e instanceof CompleteError) error(400, e.message);
		throw e;
	}
	return json({ ok: true });
};

/** Undo a completion made in the app. */
export const DELETE: RequestHandler = ({ locals, params }) => {
	if (!locals.athlete) error(401, 'Not signed in');
	const id = Number(params.id);
	if (!Number.isInteger(id)) error(400, 'Invalid id');
	uncompleteSession(locals.athlete, id);
	return json({ ok: true });
};
