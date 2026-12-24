import { error } from '@sveltejs/kit';
import { weekStart } from '#lib/server/engine/metrics/volume.ts';
import { weekWorkoutsZip } from '#lib/server/engine/plan/fit.ts';
import { fitPacesFor, remainingRuns } from '#lib/server/workouts.ts';
import type { RequestHandler } from './$types';

/** All runs still ahead in a week, as a zip of Garmin FIT workouts. */
export const GET: RequestHandler = ({ locals, params }) => {
	if (!locals.athlete) error(401, 'Sign in first.');
	if (!/^\d{4}-\d{2}-\d{2}$/.test(params.monday)) error(400, 'Use a YYYY-MM-DD date.');
	const monday = weekStart(params.monday);
	const runs = remainingRuns(locals.athlete, monday);
	if (!runs.length) error(404, 'No runs left to download in this week.');
	return new Response(new Uint8Array(weekWorkoutsZip(runs, fitPacesFor(locals.athlete))), {
		headers: {
			'content-type': 'application/zip',
			'content-disposition': `attachment; filename="garmin-workouts-week-of-${monday}.zip"`
		}
	});
};
