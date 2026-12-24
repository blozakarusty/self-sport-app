import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { planSession } from '#lib/server/db/schema.ts';
import { fitFileName, runWorkoutFit } from '#lib/server/engine/plan/fit.ts';
import type { RunDetails } from '#lib/server/engine/plan/runs.ts';
import { fitPacesFor } from '#lib/server/workouts.ts';
import type { RequestHandler } from './$types';

/** A planned run as a Garmin FIT workout, with paces from your current fitness. */
export const GET: RequestHandler = ({ locals, params }) => {
	if (!locals.athlete) error(401, 'Sign in first.');
	const s = db
		.select()
		.from(planSession)
		.where(and(eq(planSession.id, Number(params.id)), eq(planSession.athleteId, locals.athlete.id)))
		.get();
	if (!s) error(404, 'Session not found');
	if (s.kind !== 'run') error(400, 'Only runs can be exported as Garmin workouts.');

	const bytes = runWorkoutFit(s.title, s.details as RunDetails, fitPacesFor(locals.athlete));
	return new Response(new Uint8Array(bytes), {
		headers: {
			'content-type': 'application/vnd.ant.fit',
			'content-disposition': `attachment; filename="${fitFileName(s.date, s.title)}"`
		}
	});
};
