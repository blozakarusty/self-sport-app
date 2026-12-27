import { describe, expect, it } from 'vitest';
import { macroPhases, phaseOn, planWeek, taperWeeks } from './phases';
import {
	expectedVdot,
	goalPaceKmIn,
	planToDate,
	goalPaceKm,
	trainingGoalPace,
	goalStatus,
	trainingStatus,
	longestRoadRun,
	rampShare,
	readinessTargets,
	requiredVdot,
	weeklyKmAverage,
	goalOutlook,
	parseGoalTime
} from './readiness';

describe('macroPhases', () => {
	// Your goal: marathon on Sun 11 Apr 2027, planning from Fri 6 Nov 2026
	const phases = macroPhases('2026-11-06', '2027-04-11', 42195);

	it('splits 23 weeks into base, build, peak and a 3-week taper', () => {
		expect(phases.map((p) => [p.name, p.weeks])).toEqual([
			['base', 7],
			['build', 7],
			['peak', 6],
			['taper', 3]
		]);
		expect(phases[0].start).toBe('2026-11-02'); // Monday of this week
		expect(phases.at(-1)!.end).toBe('2027-04-11');
	});

	it('is contiguous', () => {
		for (let i = 1; i < phases.length; i++) {
			expect(Date.parse(phases[i].start) - Date.parse(phases[i - 1].end)).toBe(864e5);
		}
	});

	it('marks every 4th week as recovery and tests in the last week of each phase', () => {
		expect(phases[0].recoveryWeeks).toEqual(['2026-11-23']);
		expect(phases[0].testWeek).toBe('2026-12-14');
		expect(phases.at(-1)!.testWeek).toBeNull();
	});

	it('drops base for short runways and shortens taper for short races', () => {
		expect(macroPhases('2026-11-06', '2026-12-13', 10000).map((p) => p.name)).toEqual([
			'build',
			'peak',
			'taper'
		]);
		expect(taperWeeks(5000)).toBe(1);
		expect(taperWeeks(21097)).toBe(2);
	});

	it('finds the phase and week for a day', () => {
		expect(phaseOn(phases, '2026-11-06')?.name).toBe('base');
		expect(phaseOn(phases, '2027-04-11')?.name).toBe('taper');
		expect(planWeek(phases, '2026-11-09')).toBe(2);
	});

	it('returns nothing for a race in the past', () => {
		expect(macroPhases('2026-11-06', '2026-10-01', 42195)).toEqual([]);
	});
});

describe('goal fitness', () => {
	it('knows a 3:20 marathon needs VDOT ~47', () => {
		expect(requiredVdot(42195, 3 * 3600 + 20 * 60)).toBeCloseTo(47.2, 1);
	});

	it('expects a straight line to the target by the taper', () => {
		const e = (d: string) => expectedVdot('2026-11-06', 42, 47, '2027-03-22', d);
		expect(e('2026-11-06')).toBe(42);
		expect(e('2027-03-22')).toBe(47);
		expect(e('2027-04-11')).toBe(47);
		expect(e('2027-01-13')).toBeCloseTo(44.5, 1);
	});

	it('rates progress against the line', () => {
		expect(goalStatus(44, 43)).toBe('ahead');
		expect(goalStatus(43, 43.2)).toBe('on-track');
		expect(goalStatus(42, 43)).toBe('behind');
	});
});

describe('readiness', () => {
	const run = (day: string, km: number, extra: object = {}) => ({
		startDateLocal: `${day}T10:00:00`,
		sportType: 'Run',
		distance: km * 1000,
		movingTime: km * 300,
		elevationGain: 0,
		...extra
	});

	it('scales targets with distance and ambition', () => {
		const m320 = readinessTargets(42195, 47.2);
		expect(m320.peakWeeklyKm).toBeGreaterThanOrEqual(55);
		expect(m320.peakWeeklyKm).toBeLessThanOrEqual(70);
		expect(m320.longRunKm).toBe(32);
		expect(readinessTargets(42195, 55).peakWeeklyKm).toBeGreaterThan(m320.peakWeeklyKm);
		expect(readinessTargets(5000, 47).peakWeeklyKm).toBeLessThan(m320.peakWeeklyKm);
	});

	it('ramps expected volume up to the peak phase and down in the taper', () => {
		const phases = macroPhases('2026-11-06', '2027-04-11', 42195);
		expect(rampShare(phases, '2026-11-02', 0.5)).toBe(0.5);
		expect(rampShare(phases, phases[2].start, 0.5)).toBe(1);
		expect(rampShare(phases, '2027-04-01', 0.5)).toBe(0.6);
	});

	it('averages weekly km and ignores other sports', () => {
		const runs = [
			run('2026-11-01', 20),
			run('2026-10-20', 20),
			{ ...run('2026-11-02', 50), sportType: 'Ride' }
		];
		expect(weeklyKmAverage(runs, '2026-11-06')).toBe(10);
	});

	it('takes the longest road run but skips ultras and trail', () => {
		const runs = [
			run('2026-10-10', 104),
			run('2026-10-20', 21),
			{ ...run('2026-10-25', 30), sportType: 'TrailRun' }
		];
		expect(longestRoadRun(runs, '2026-11-06', 42195)).toBe(21);
	});

	it('counts km near goal pace from laps', () => {
		const r = run('2026-11-01', 16, {
			laps: [
				{ distance: 3000, movingTime: 3 * 330 },
				{ distance: 10000, movingTime: 10 * 286 }, // 4:46 vs goal 4:44 → counts
				{ distance: 3000, movingTime: 3 * 330 }
			]
		});
		expect(goalPaceKm([r], '2026-11-06', 284)).toBeCloseTo(10);
	});

	it('counts goal work done at an eased pace, but not easy running', () => {
		const r = run('2026-11-01', 16, {
			laps: [
				{ distance: 10000, movingTime: 10 * 350 },
				{ distance: 6000, movingTime: 6 * 308 }
			]
		});
		expect(goalPaceKm([r], '2026-11-06', 284)).toBe(0);
		expect(goalPaceKm([r], '2026-11-06', 284, 28, 316)).toBeCloseTo(6);
	});

	it('holds goal pace back to current race pace, never past the goal', () => {
		expect(trainingGoalPace(284, 308)).toBe(308);
		expect(trainingGoalPace(284, 280)).toBe(284);
	});
});

describe('trainingStatus', () => {
	it('counts within 10% of the plan as on track', () => {
		expect(trainingStatus(95, 100)).toBe('on-track');
		expect(trainingStatus(80, 100)).toBe('behind');
		expect(trainingStatus(120, 100)).toBe('ahead');
	});
	it('says nothing before the plan asks for anything', () => {
		expect(trainingStatus(5, 0)).toBeNull();
	});
});

describe('planToDate', () => {
	const easy = (date: string, km: number, extra = {}) => ({
		date,
		kind: 'run',
		type: 'easy',
		optional: false,
		details: { km, steps: [{ kind: 'steady', km, pace: 'easy' }] },
		...extra
	});
	const sessions = [
		easy('2026-11-01', 9), // before the plan
		easy('2026-11-06', 5),
		easy('2026-11-08', 19, { type: 'long' }),
		easy('2026-11-09', 4.5),
		easy('2026-11-12', 6), // today: not counted yet
		easy('2026-11-14', 6, { optional: true }),
		easy('2026-11-15', 17, { type: 'long' }),
		{
			date: '2026-12-27',
			kind: 'run',
			type: 'long',
			optional: false,
			details: {
				km: 28,
				steps: [
					{ kind: 'steady', km: 24, pace: 'easy' },
					{ kind: 'work', km: 4, pace: 'goal' }
				]
			}
		},
		{
			date: '2026-12-30',
			kind: 'run',
			type: 'quality',
			optional: false,
			details: {
				km: 9,
				steps: [{ kind: 'repeat', reps: 2, steps: [{ kind: 'work', minutes: 10, pace: 'goal' }] }]
			}
		}
	];
	const p = planToDate(sessions, '2026-11-06', '2026-11-12', 284);

	it('counts what was planned from the start up to yesterday, without optional runs', () => {
		expect(p.km).toBe(28.5);
		expect(p.longKm).toBe(19);
	});

	it('looks ahead to the next long run, first goal-pace work and the peak long run', () => {
		expect(p.nextLong).toEqual({ date: '2026-11-15', km: 17 });
		expect(p.firstGoalPace).toBe('2026-12-27');
		expect(p.peakLong).toEqual({ date: '2026-12-27', km: 28 });
		expect(p.goalPaceKm).toBe(0);
	});

	it('converts timed goal-pace work to km', () => {
		expect(
			goalPaceKmIn(
				[{ kind: 'repeat', reps: 2, steps: [{ kind: 'work', minutes: 10, pace: 'goal' }] }],
				300
			)
		).toBe(4);
	});
});

describe('goalOutlook', () => {
	it('flags a goal that needs faster gains than usual', () => {
		const o = goalOutlook(41.6, 47.2, 42195, 91);
		expect(o.gainPerWeek).toBeCloseTo(0.43, 2);
		expect(o.longShot).toBe(true);
		expect(o.likely.fast).toBeLessThan(o.likely.slow);
		expect(o.likely.fast).toBeGreaterThan(12000);
	});
	it('is relaxed about reachable goals and handles the taper', () => {
		expect(goalOutlook(45, 47.2, 42195, 91).longShot).toBe(false);
		expect(goalOutlook(48, 47.2, 42195, 91)).toMatchObject({ gap: 0, longShot: false });
		expect(goalOutlook(41.6, 47.2, 42195, -3)).toMatchObject({ gainPerWeek: null, longShot: true });
	});
});

describe('parseGoalTime', () => {
	it('reads hours for long races and minutes for short ones', () => {
		expect(parseGoalTime('3:20:00', 42195)).toBe(12000);
		expect(parseGoalTime('3:20', 42195)).toBe(12000);
		expect(parseGoalTime('22:30', 5000)).toBe(1350);
		expect(parseGoalTime('fast', 5000)).toBeNull();
	});
});
