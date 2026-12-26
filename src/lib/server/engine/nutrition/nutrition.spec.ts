import { describe, expect, it } from 'vitest';
import { addDays } from '../metrics/load';
import {
	dayPlan,
	dayType,
	restingKcal,
	trendAdvice,
	weightOutlook,
	type PlannedItem
} from './nutrition';

const race = '2027-04-11';
// Mon easy, Wed quality, Fri easy, Sun long
const items: PlannedItem[] = [];
for (let mon = '2026-12-28'; mon < race; mon = addDays(mon, 7))
	items.push(
		{ date: mon, kind: 'run', type: 'easy', km: 8 },
		{ date: addDays(mon, 2), kind: 'run', type: 'quality', km: 12 },
		{ date: addDays(mon, 3), kind: 'strength', type: 'move-legs', minutes: 40 },
		{ date: addDays(mon, 4), kind: 'run', type: 'easy', km: 8 },
		{ date: addDays(mon, 6), kind: 'run', type: 'long', km: 26 }
	);
const body = { kg: 87, resting: 1850 };
const phaseOf = (d: string) =>
	d < '2027-02-22' ? ('build' as const) : d < '2027-03-22' ? ('peak' as const) : ('taper' as const);

describe('restingKcal', () => {
	it('uses Mifflin-St Jeor, or a rough guess without a profile', () => {
		expect(restingKcal(80, 2026, { heightCm: 180, birthYear: 1986, formula: 'male' })).toBe(1730);
		expect(restingKcal(80, 2026, null)).toBe(1760);
	});
});

describe('dayPlan', () => {
	it('knows the kind of day', () => {
		expect(dayType('2027-01-04', items, race)).toBe('easy');
		expect(dayType('2027-01-05', items, race)).toBe('rest');
		expect(dayType('2027-01-06', items, race)).toBe('hard');
		expect(dayType('2027-01-09', items, race)).toBe('before');
		expect(dayType('2027-01-10', items, race)).toBe('long');
		expect(dayType('2027-04-10', items, race)).toBe('load');
	});

	it('eats more on long-run days, and macros add up', () => {
		const rest = dayPlan('2027-01-05', items, race, body, 1);
		const long = dayPlan('2027-01-10', items, race, body, 1);
		expect(long.kcal).toBeGreaterThan(rest.kcal + 1500);
		expect(long.duringRun).toBe('60–90 g');
		for (const d of [rest, long])
			expect(Math.abs(d.protein * 4 + d.carbs * 4 + d.fat * 9 - d.kcal)).toBeLessThan(75);
	});

	it('never drops below resting needs after paying for training', () => {
		const small = { kg: 50, resting: 1200 };
		expect(dayPlan('2027-01-05', items, race, small, 1).kcal).toBeGreaterThanOrEqual(1200);
	});
});

describe('weightOutlook', () => {
	it('is honest when the target is further than a sensible deficit reaches', () => {
		const o = weightOutlook('2026-12-26', race, items, body, 80, phaseOf);
		expect(o.scale).toBe(1);
		expect(o.reachable).toBe(false);
		expect(o.projected).toBeGreaterThan(81);
		expect(o.projected).toBeLessThan(84);
		expect(o.perWeek).toBeLessThan(0.55);
	});

	it('eases the deficit when less is enough, and keeps weight at the target', () => {
		const o = weightOutlook('2026-12-26', race, items, body, 85.5, phaseOf);
		expect(o.scale).toBeLessThan(1);
		expect(o.reachable).toBe(true);
		expect(weightOutlook('2026-12-26', race, items, body, 87, phaseOf).scale).toBe(0);
	});
});

describe('trendAdvice', () => {
	const log = [0, 7, 14, 21].map((d) => ({ date: addDays('2027-01-04', d), value: 86 }));
	it('needs a few weeks, then flags too fast and stalled', () => {
		expect(trendAdvice(log.slice(0, 2), 0, 0.4)).toBeNull();
		expect(trendAdvice(log, -1.1, 0.4)).toBe('too-fast');
		expect(trendAdvice(log, 0, 0.4)).toBe('stalled');
		expect(trendAdvice(log, -0.4, 0.4)).toBe('on-track');
	});
});
