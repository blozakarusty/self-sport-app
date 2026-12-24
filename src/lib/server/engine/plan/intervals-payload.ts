/**
 * What Fulcrum sends to intervals.icu for one planned run. intervals.icu puts
 * it on its calendar and, with Garmin connected, on your Garmin calendar.
 */
import { createHash } from 'node:crypto';
import { fitFileName, runWorkoutFit, type FitPaces } from './fit';
import type { RunDetails } from './runs';

export interface SendableRun {
	id: number;
	date: string;
	title: string;
	details: RunDetails;
}

export const externalId = (sessionId: number) => `fulcrum-${sessionId}`;

/** Changes when anything that shapes the workout on the watch changes. */
export function runFingerprint(r: SendableRun, paces: FitPaces): string {
	return (
		createHash('sha256')
			// bump the version when the FIT encoding changes, so sent runs are re-sent
			.update(JSON.stringify(['v2', r.date, r.title, r.details, paces.table, paces.easyRange]))
			.digest('hex')
			.slice(0, 16)
	);
}

export function eventPayload(r: SendableRun, paces: FitPaces) {
	return {
		category: 'WORKOUT',
		start_date_local: `${r.date}T00:00:00`,
		type: 'Run',
		name: r.title,
		description: r.details.purpose || undefined,
		filename: fitFileName(r.date, r.title),
		file_contents_base64: Buffer.from(runWorkoutFit(r.title, r.details, paces)).toString('base64'),
		external_id: externalId(r.id)
	};
}
