/**
 * Sends planned runs to intervals.icu, which puts them on your Garmin calendar
 * (with Garmin connected and workout upload switched on in intervals.icu).
 * Sent runs are kept in step: changes are re-sent, skipped runs removed.
 */
import { and, asc, eq, gte, inArray, isNotNull, lte } from 'drizzle-orm';
import { INTERVALS_API_KEY } from '$app/env/private';
import { db } from './db';
import { activity, planSession, type Athlete } from './db/schema';
import { athleteToday } from './dashboard';
import { eventPayload, externalId, runFingerprint } from './engine/plan/intervals-payload';
import type { RunDetails } from './engine/plan/runs';
import { fitPacesFor } from './workouts';

export const intervalsEnabled = !!INTERVALS_API_KEY;

const BASE = 'https://intervals.icu/api/v1/athlete/0';

export class IntervalsError extends Error {}

async function call(path: string, init: RequestInit = {}) {
	const res = await fetch(`${BASE}${path}`, {
		...init,
		headers: {
			authorization: `Basic ${Buffer.from(`API_KEY:${INTERVALS_API_KEY}`).toString('base64')}`,
			'content-type': 'application/json',
			'user-agent': 'Fulcrum training app',
			...init.headers
		}
	});
	if (res.status === 401 || res.status === 403)
		throw new IntervalsError('intervals.icu rejected the API key.');
	if (res.status === 429)
		throw new IntervalsError('intervals.icu rate limit reached; try again in a few minutes.');
	if (!res.ok && res.status !== 404) throw new IntervalsError(`intervals.icu error ${res.status}.`);
	return res;
}

type Row = typeof planSession.$inferSelect;

/**
 * intervals.icu stores pace targets as a % of the threshold pace in your Run
 * settings and turns them back into paces for Garmin. Without a threshold the
 * watch gets no pace at all, so keep it equal to Fulcrum's threshold pace.
 */
async function syncThresholdPace(thresholdSecPerKm: number) {
	const res = await call('/sport-settings');
	if (!res.ok) return;
	const all = (await res.json()) as {
		id: number;
		types: string[];
		threshold_pace: number | null;
	}[];
	const run = all.find((x) => x.types.includes('Run'));
	if (!run) return;
	const target = 1000 / thresholdSecPerKm; // m/s
	if (run.threshold_pace && Math.abs(run.threshold_pace - target) / target < 0.005) return;
	await call(`/sport-settings/${run.id}`, {
		method: 'PUT',
		body: JSON.stringify({ threshold_pace: Math.round(target * 10000) / 10000 })
	});
}

/** Upsert runs by their Fulcrum id and remember what was sent. */
async function upsert(rows: Row[], a: Athlete) {
	if (!rows.length) return 0;
	const paces = fitPacesFor(a);
	await syncThresholdPace(paces.table.threshold);
	let sent = 0;
	for (let i = 0; i < rows.length; i += 20) {
		const batch = rows.slice(i, i + 20).map((r) => ({
			r,
			run: { id: r.id, date: r.date, title: r.title, details: r.details as RunDetails }
		}));
		const res = await call('/events/bulk?upsert=true', {
			method: 'POST',
			body: JSON.stringify(batch.map((b) => eventPayload(b.run, paces)))
		});
		const events = (await res.json()) as { id: number; external_id?: string }[];
		for (const { r, run } of batch) {
			const e = events.find((x) => x.external_id === externalId(r.id));
			if (!e) continue;
			db.update(planSession)
				.set({ intervalsEventId: String(e.id), intervalsHash: runFingerprint(run, paces) })
				.where(eq(planSession.id, r.id))
				.run();
			sent++;
		}
	}
	return sent;
}

async function remove(rows: Row[]) {
	for (const r of rows) {
		// 'pending' marks a run that was due to be re-sent and never reached intervals.icu
		if (r.intervalsEventId !== 'pending')
			await call(`/events/${r.intervalsEventId}`, { method: 'DELETE' });
		db.update(planSession)
			.set({ intervalsEventId: null, intervalsHash: null })
			.where(eq(planSession.id, r.id))
			.run();
	}
	return rows.length;
}

function upcomingRuns(a: Athlete, from: string, to: string) {
	const today = athleteToday(a.id);
	return db
		.select()
		.from(planSession)
		.where(
			and(
				eq(planSession.athleteId, a.id),
				eq(planSession.kind, 'run'),
				gte(planSession.date, from > today ? from : today),
				lte(planSession.date, to)
			)
		)
		.orderBy(asc(planSession.date))
		.all();
}

/** Send every run still ahead between two dates; skipped runs are removed. */
export async function sendRange(a: Athlete, from: string, to: string) {
	if (!intervalsEnabled) throw new IntervalsError('Add INTERVALS_API_KEY to .env first.');
	const today = athleteToday(a.id);
	// a run you've already done today needs no workout on the watch
	const ranToday = db
		.select({ id: activity.id })
		.from(activity)
		.where(
			and(
				eq(activity.athleteId, a.id),
				inArray(activity.sportType, ['Run', 'TrailRun', 'VirtualRun']),
				gte(activity.startDateLocal, today)
			)
		)
		.get();
	const rows = upcomingRuns(a, from, to).filter(
		(r) => !(r.date === today && ranToday && !r.intervalsEventId)
	);
	const sent = await upsert(
		rows.filter((r) => !r.skipped),
		a
	);
	const removed = await remove(rows.filter((r) => r.skipped && r.intervalsEventId));
	return { sent, removed };
}

/**
 * Keep runs already on Garmin in step with the plan: re-send changed ones
 * (weekly review, chat, a move, new paces) and remove skipped ones.
 */
export async function refreshSent(a: Athlete) {
	if (!intervalsEnabled) return { sent: 0, removed: 0 };
	const paces = fitPacesFor(a);
	const rows = db
		.select()
		.from(planSession)
		.where(
			and(
				eq(planSession.athleteId, a.id),
				isNotNull(planSession.intervalsEventId),
				gte(planSession.date, athleteToday(a.id))
			)
		)
		.all();
	const changed = rows.filter(
		(r) =>
			!r.skipped &&
			r.intervalsHash !==
				runFingerprint(
					{ id: r.id, date: r.date, title: r.title, details: r.details as RunDetails },
					paces
				)
	);
	return { sent: await upsert(changed, a), removed: await remove(rows.filter((r) => r.skipped)) };
}

/** Remove events for sessions that are about to be deleted (a plan rebuild). */
export function forgetEvents(eventIds: string[]) {
	if (!intervalsEnabled || !eventIds.length) return;
	void (async () => {
		for (const id of eventIds)
			await call(`/events/${id}`, { method: 'DELETE' }).catch((e) =>
				console.warn('[intervals]', e.message)
			);
	})();
}
