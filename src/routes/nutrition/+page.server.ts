import { fail, redirect } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { athlete, benchmark, benchmarkResult } from '#lib/server/db/schema.ts';
import { athleteToday } from '#lib/server/dashboard.ts';
import { getNutrition, weightBenchmark } from '#lib/server/nutrition.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (!locals.athlete) redirect(303, '/');
	return getNutrition(locals.athlete);
};

function parseNumber(raw: FormDataEntryValue | null, min: number, max: number): number | null {
	const s = String(raw ?? '')
		.trim()
		.replace(',', '.');
	const n = Number(s);
	return s && Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export const actions: Actions = {
	weight: async ({ locals, request }) => {
		if (!locals.athlete) return fail(401);
		const form = await request.formData();
		const value = parseNumber(form.get('kg'), 35, 250);
		const date = String(form.get('date') ?? '');
		if (value == null) return fail(400, { weightError: 'Enter your weight in kg, like 80.5.' });
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > athleteToday(locals.athlete.id))
			return fail(400, { weightError: 'Pick today or an earlier date.' });
		const b = weightBenchmark(locals.athlete.id);
		// one weigh-in per day: logging again corrects it
		db.transaction((tx) => {
			tx.delete(benchmarkResult)
				.where(and(eq(benchmarkResult.benchmarkId, b.id), eq(benchmarkResult.date, date)))
				.run();
			tx.insert(benchmarkResult).values({ benchmarkId: b.id, date, value }).run();
		});
		return { weightSaved: true };
	},

	target: async ({ locals, request }) => {
		if (!locals.athlete) return fail(401);
		const raw = (await request.formData()).get('target');
		const target = parseNumber(raw, 35, 250);
		if (String(raw ?? '').trim() && target == null)
			return fail(400, { weightError: 'Enter a goal weight in kg, or leave it empty.' });
		const p = locals.athlete.bodyProfile;
		if (target != null && p && target < 18.5 * (p.heightCm / 100) ** 2)
			return fail(400, { weightError: 'That is below a healthy weight for your height.' });
		const b = weightBenchmark(locals.athlete.id);
		db.update(benchmark).set({ target }).where(eq(benchmark.id, b.id)).run();
		return { targetSaved: true };
	},

	profile: async ({ locals, request }) => {
		if (!locals.athlete) return fail(401);
		const form = await request.formData();
		const year = Number(athleteToday(locals.athlete.id).slice(0, 4));
		const heightCm = parseNumber(form.get('heightCm'), 130, 220);
		const birthYear = parseNumber(form.get('birthYear'), year - 100, year - 18);
		const formula = form.get('formula') === 'female' ? 'female' : 'male';
		if (heightCm == null || birthYear == null)
			return fail(400, { profileError: 'Enter your height in cm and your birth year.' });
		db.update(athlete)
			.set({ bodyProfile: { heightCm, birthYear, formula } })
			.where(eq(athlete.id, locals.athlete.id))
			.run();
		return { profileSaved: true };
	}
};
