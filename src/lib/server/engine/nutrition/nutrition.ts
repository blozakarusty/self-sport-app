/**
 * Daily energy and macros around the training plan, with a modest deficit when
 * you want to lose weight. Pure functions; all numbers are estimates.
 */
import { addDays } from '../metrics/load';
import type { PhaseName } from '../goals/phases';

export interface BodyProfile {
	heightCm: number;
	birthYear: number;
	formula: 'male' | 'female';
}

/** Resting energy in kcal/day: Mifflin-St Jeor, or a rough 22 kcal/kg without a profile. */
export function restingKcal(kg: number, year: number, p: BodyProfile | null): number {
	if (!p) return 22 * kg;
	return 10 * kg + 6.25 * p.heightCm - 5 * (year - p.birthYear) + (p.formula === 'male' ? 5 : -161);
}

export type DayType = 'rest' | 'easy' | 'hard' | 'before' | 'long' | 'load' | 'race';

/** Deficit in kcal and carbs in g/kg per kind of day. Hard training is fuelled. */
const DAY: Record<DayType, { label: string; deficit: number; carbs: number }> = {
	rest: { label: 'No run', deficit: 600, carbs: 2.5 },
	easy: { label: 'Easy run', deficit: 600, carbs: 3.5 },
	hard: { label: 'Key run', deficit: 400, carbs: 4.5 },
	before: { label: 'Day before long run', deficit: 300, carbs: 5 },
	long: { label: 'Long run', deficit: 300, carbs: 6 },
	load: { label: 'Carb loading', deficit: 0, carbs: 8 },
	race: { label: 'Race day', deficit: 0, carbs: 8 }
};

/** Lose weight in base and build, less in peak, not at all in the taper. */
const PHASE_FACTOR: Record<PhaseName, number> = { base: 1, build: 1, peak: 0.5, taper: 0 };

const PROTEIN_G_PER_KG = 1.8;
const MIN_FAT_G_PER_KG = 0.8;
const KCAL_PER_KG_LOST = 7700;
/** Net cost of running */
export const RUN_KCAL_PER_KG_KM = 1;
const STRENGTH_KCAL_PER_MIN = 4;
/** Daily life without training: mostly sitting */
const DAILY_LIFE = 1.35;

export interface PlannedItem {
	date: string;
	kind: string;
	type: string;
	km?: number;
	minutes?: number;
}

export interface DayPlan {
	date: string;
	type: DayType;
	label: string;
	km: number;
	kcal: number;
	deficit: number;
	protein: number;
	carbs: number;
	fat: number;
	/** g of carbs per hour during the run; null when not needed */
	duringRun: string | null;
}

export function dayType(date: string, items: PlannedItem[], raceDay: string | null): DayType {
	if (raceDay) {
		if (date === raceDay) return 'race';
		if (date === addDays(raceDay, -1) || date === addDays(raceDay, -2)) return 'load';
	}
	const has = (d: string, t: string) =>
		items.some((i) => i.date === d && i.kind === 'run' && i.type === t);
	if (has(date, 'long')) return 'long';
	if (has(date, 'quality')) return 'hard';
	if (has(addDays(date, 1), 'long')) return 'before';
	return items.some((i) => i.date === date && i.kind === 'run') ? 'easy' : 'rest';
}

interface Body {
	kg: number;
	resting: number;
}

/** Targets for one day. `scale` 0..1 sets how much of the deficit to use. */
export function dayPlan(
	date: string,
	items: PlannedItem[],
	raceDay: string | null,
	body: Body,
	scale: number
): DayPlan {
	const today = items.filter((i) => i.date === date);
	const type = dayType(date, items, raceDay);
	const km = today.reduce((n, i) => n + (i.kind === 'run' ? (i.km ?? 0) : 0), 0);
	const minutes = today.reduce((n, i) => n + (i.kind === 'strength' ? (i.minutes ?? 0) : 0), 0);
	const exercise = km * body.kg * RUN_KCAL_PER_KG_KM + minutes * STRENGTH_KCAL_PER_MIN;
	const burn = body.resting * DAILY_LIFE + exercise;
	// after paying for training, never leave less than your resting needs
	let kcal = Math.max(burn - DAY[type].deficit * scale, body.resting + exercise);

	const protein = PROTEIN_G_PER_KG * body.kg;
	const minFat = MIN_FAT_G_PER_KG * body.kg;
	let carbs = DAY[type].carbs * body.kg;
	if (type === 'load' || type === 'race')
		kcal = Math.max(kcal, protein * 4 + carbs * 4 + minFat * 9);
	carbs = Math.min(carbs, (kcal - protein * 4 - minFat * 9) / 4);
	const fat = (kcal - protein * 4 - carbs * 4) / 9;
	return {
		date,
		type,
		label: DAY[type].label,
		km,
		kcal: Math.round(kcal / 50) * 50,
		deficit: Math.max(0, burn - kcal),
		protein: Math.round(protein / 5) * 5,
		carbs: Math.round(carbs / 5) * 5,
		fat: Math.round(fat / 5) * 5,
		duringRun: type === 'race' ? '60–90 g' : km >= 24 ? '60–90 g' : km >= 15 ? '30–60 g' : null
	};
}

export interface WeightOutlook {
	/** 0..1: share of the full deficit that is needed */
	scale: number;
	/** expected weight on race day */
	projected: number;
	reachable: boolean;
	/** average loss per week until the taper, kg */
	perWeek: number;
}

const factorOn = (scale: number, phase: PhaseName | null) =>
	scale * (phase ? PHASE_FACTOR[phase] : 1);

/** The deficit scale for a day, given the phase it falls in. */
export const scaleOn = factorOn;

/**
 * Where a sensible deficit takes you by race day, adding up the planned days.
 * Uses less than the full deficit when that is enough for the target.
 */
export function weightOutlook(
	today: string,
	raceDay: string,
	items: PlannedItem[],
	body: Body,
	target: number,
	phaseOf: (day: string) => PhaseName | null
): WeightOutlook {
	const loss = (scale: number) => {
		let kcal = 0;
		let days = 0;
		for (let d = today; d < raceDay; d = addDays(d, 1)) {
			const phase = phaseOf(d);
			if (phase === 'taper') continue;
			days++;
			kcal += dayPlan(d, items, raceDay, body, factorOn(scale, phase)).deficit;
		}
		return { kg: kcal / KCAL_PER_KG_LOST, days };
	};
	const wanted = Math.max(0, body.kg - target);
	const full = loss(1);
	const scale = wanted === 0 || full.kg === 0 ? 0 : Math.min(1, wanted / full.kg);
	const used = loss(scale);
	const lost = Math.min(used.kg, wanted);
	return {
		scale,
		projected: body.kg - lost,
		reachable: wanted - lost < 0.3,
		perWeek: used.days ? (lost / used.days) * 7 : 0
	};
}

export type TrendAdvice = 'too-fast' | 'stalled' | 'on-track';

/** What the scale says, once there are enough weigh-ins to trust it. */
export function trendAdvice(
	results: { date: string; value: number }[],
	trendPerWeek: number | null,
	plannedPerWeek: number
): TrendAdvice | null {
	if (trendPerWeek == null || results.length < 4) return null;
	const span = Date.parse(results.at(-1)!.date) - Date.parse(results[0].date);
	if (span < 14 * 864e5) return null;
	const kg = results.at(-1)!.value;
	if (-trendPerWeek > kg * 0.009) return 'too-fast';
	if (plannedPerWeek > 0.1 && -trendPerWeek < plannedPerWeek * 0.4) return 'stalled';
	return 'on-track';
}
