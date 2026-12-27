import { describe, expect, it } from 'vitest';
import { goalOutlook } from '../goals/readiness';
import { briefText, buildBrief, mainGap, type BriefInput, type BriefSession } from './brief';

let id = 0;
const session = (s: Partial<BriefSession>): BriefSession => ({
	id: ++id,
	date: '2026-12-25',
	kind: 'run',
	type: 'easy',
	title: 'Easy run 6 km',
	key: false,
	optional: false,
	status: 'planned',
	easy: true,
	...s
});
const long = (s: Partial<BriefSession> = {}) =>
	session({ date: '2026-12-27', type: 'long', title: 'Long run 20.5 km', key: true, ...s });
const strength = (date: string, s: Partial<BriefSession> = {}) =>
	session({ date, kind: 'strength', type: 'upper', title: 'Upper', easy: false, ...s });

/** Thu 24 Dec, 15 weeks before a 3:20 marathon, short on kilometres. */
const input = (o: Partial<BriefInput> = {}): BriefInput => ({
	goalName: 'Marathon',
	targetTime: 12000,
	daysToGo: 108,
	outlook: goalOutlook(41.6, 47.2, 42195, 88),
	phase: { name: 'build', label: 'Build' },
	nextPhase: { label: 'Peak', start: '2027-02-08' },
	week: 8,
	totalWeeks: 23,
	fitness: { current: 41.6, target: 47.2, status: 'behind', predicted: 13327 },
	past: { weeks: 2, plannedKm: 77, ranKm: 47 },
	load: { ramping: false, tired: false },
	nextWeek: false,
	recoveryWeek: false,
	sessions: [strength('2026-12-24'), session({}), strength('2026-12-26'), long()],
	tests: [],
	...o
});
const onTrack = { current: 45, target: 47.2, status: 'on-track' as const, predicted: 12500 };
const goodWeeks = { weeks: 2, plannedKm: 77, ranKm: 75 };

describe('buildBrief', () => {
	it('sums up position, status and the main gap', () => {
		const b = buildBrief(input());
		expect(b.headline).toBe('15 weeks to Marathon');
		expect(b.position).toBe('Build, week 8 of 23 · Peak from 8 Feb');
		expect(b.status).toEqual({ label: 'Behind plan', tone: 'warning' });
		expect(b.summary).toBe(
			'Today you would run about 3:42; your goal is 3:20. You ran 47 of 77 planned km in the last 2 weeks: volume is the gap, not speed.'
		);
	});

	it('groups the week into at most three actions', () => {
		const b = buildBrief(
			input({
				sessions: [
					session({ date: '2026-12-21', status: 'done' }),
					session({
						date: '2026-12-23',
						type: 'quality',
						title: 'Threshold 3 × 8 min',
						key: true,
						easy: false,
						status: 'done'
					}),
					session({}),
					strength('2026-12-24'),
					strength('2026-12-26'),
					long(),
					session({ optional: true }),
					session({ kind: 'gtg', type: 'gtg' }),
					session({ status: 'skipped' })
				]
			})
		);
		expect(b.actions.map((a) => a.label)).toEqual([
			'Key runs',
			'2 easy runs',
			'2 strength sessions'
		]);
		expect(b.actions[0].sessions.map((s) => [s.text, s.state])).toEqual([
			['Threshold 3 × 8 min (Wed)', 'done'],
			['Long run 20.5 km (Sun)', 'open']
		]);
		expect(b.actions.some((a) => a.done)).toBe(false);
	});

	it('ticks off an action once all its sessions are done, and never says to make up misses', () => {
		const b = buildBrief(
			input({
				sessions: [session({ status: 'done' }), strength('2026-12-22', { status: 'missed' })]
			})
		);
		expect(b.actions[0]).toMatchObject({ kind: 'easy', done: true, hint: null });
		expect(b.actions[1]).toMatchObject({
			kind: 'strength',
			done: false,
			hint: "Don't try to make up what you missed."
		});
		expect(b.ifTight).toBeNull();
	});

	it('drops strength before running when volume is the gap, and easy runs first otherwise', () => {
		expect(buildBrief(input()).ifTight).toBe(
			'If the week gets tight, drop strength first, then the easy run. Keep the long run.'
		);
		expect(buildBrief(input({ past: goodWeeks, fitness: onTrack })).ifTight).toBe(
			'If the week gets tight, drop the easy run first, then strength. Keep the long run.'
		);
	});

	it('only calls a long run conversational when it has no faster parts', () => {
		const hint = (easy: boolean) =>
			buildBrief(input({ sessions: [long({ easy })] })).actions[0].hint;
		expect(hint(true)).toContain('pace you can talk');
		expect(hint(false)).toContain('Hit the paces');
	});

	it('suggests a goal check only when the needed gain is unrealistic', () => {
		expect(buildBrief(input()).goalCheck).toContain('5.6 VDOT points in the 13 weeks');
		expect(buildBrief(input({ fitness: onTrack })).goalCheck).toBeNull();
		expect(buildBrief(input({ outlook: goalOutlook(44, 47.2, 42195, 88) })).goalCheck).toBeNull();
		expect(buildBrief(input({ outlook: goalOutlook(41.6, 47.2, 42195, -3) })).goalCheck).toBeNull();
	});

	it('names benchmark tests with the strength session they belong to', () => {
		const b = buildBrief(input({ tests: [{ date: '2026-12-26', name: 'Max pull-ups' }] }));
		expect(b.actions[2].hint).toContain('Benchmark test Sat: Max pull-ups.');
	});

	it('handles a plan without fitness data, past weeks or sessions', () => {
		const b = buildBrief(
			input({
				outlook: null,
				fitness: { current: null, target: 47.2, status: null, predicted: null },
				past: null,
				sessions: []
			})
		);
		expect(b).toMatchObject({ status: null, summary: '', actions: [], ifTight: null });
	});

	it('suggests questions that match the card', () => {
		expect(buildBrief(input()).questions).toEqual([
			'Is 3:20 still realistic?',
			'How do I get back on track?',
			'What changes in the peak phase?'
		]);
		expect(
			buildBrief(input({ past: goodWeeks, fitness: onTrack, nextPhase: null })).questions
		).toEqual(['Am I on course for 3:20?', 'What matters most this week?']);
	});

	it('counts days near the race', () => {
		expect(buildBrief(input({ daysToGo: 1 })).headline).toBe('1 day to Marathon');
		expect(buildBrief(input({ daysToGo: 0 })).headline).toBe('Race day: Marathon');
	});
});

describe('mainGap', () => {
	it('puts recovery first, then the taper, volume and fitness', () => {
		const tired = { ramping: false, tired: true };
		const taper = { name: 'taper' as const, label: 'Taper' };
		expect(mainGap(input({ load: tired, phase: taper }))).toBe('load');
		expect(mainGap(input({ phase: taper }))).toBe('taper');
		expect(mainGap(input())).toBe('volume');
		expect(mainGap(input({ past: goodWeeks }))).toBe('fitness');
		expect(mainGap(input({ past: goodWeeks, fitness: onTrack }))).toBe('none');
	});
});

describe('briefText', () => {
	it('gives the coach what the card shows, without empty lines', () => {
		const t = briefText(buildBrief(input()));
		expect(t).toContain(
			'15 weeks to Marathon\nBuild, week 8 of 23 · Peak from 8 Feb · Behind plan'
		);
		expect(t).toContain('This week:\n- Key run: Long run 20.5 km (Sun) [open].');
		expect(t).not.toMatch(/null|undefined|\n\n/);
	});
});
