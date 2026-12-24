/**
 * The coach brief on the Today page: why this stretch of training matters and
 * what to focus on in the next seven days. Built from the plan and your data,
 * no AI call, so it is instant and always matches the plan.
 */
import type { Athlete } from './db/schema';
import { athleteToday, getDashboard } from './dashboard';
import { addDays } from './engine/metrics/load';
import { weekStart } from './engine/metrics/volume';
import { benchmarkDef } from './engine/strength/benchmarks';
import { getGoalView } from './goals';
import { getWeek, nextBenchmarkTests } from './plan';
import { latestRevision } from './adapt';
import { dayLabel, raceTime } from '../format';

export interface Brief {
	headline: string;
	why: string[];
	focus: string[];
}

const short = (d: string) => dayLabel(d).split(' ')[0];

export function getBrief(a: Athlete): Brief | null {
	const v = getGoalView(a);
	if (!v) return null;
	const today = athleteToday(a.id);
	const weeks = Math.floor(v.daysToGo / 7);
	const { current: cur, target, expected, status, predicted } = v.fitness;
	const phase = v.current;
	const next = v.phases.find((p) => p.start > today);
	const weeksToNext = next ? Math.round((Date.parse(next.start) - Date.parse(today)) / 6048e5) : 0;

	// --- the last two finished weeks
	const monday = weekStart(today);
	const sundayToday = addDays(monday, 6) === today;
	const past = [sundayToday ? monday : addDays(monday, -7), addDays(monday, sundayToday ? -7 : -14)]
		.map((m) => getWeek(a, m).summary)
		.filter((s) => s.plannedKm > 0);
	const planned = past.reduce((n, s) => n + s.plannedKm, 0);
	const ran = past.reduce((n, s) => n + s.actualKm, 0);
	const share = planned ? ran / planned : 1;

	// --- why now
	const why: string[] = [];
	if (phase) {
		why.push(
			`${phase.label} phase, week ${v.week} of ${v.totalWeeks}.` +
				(next
					? ` ${next.label} starts in ${weeksToNext} week${weeksToNext === 1 ? '' : 's'} (${dayLabel(next.start)}); ` +
						(phase.name === 'base'
							? 'the threshold and marathon-pace work there only pays off on top of the easy kilometres you put in now.'
							: phase.name === 'build'
								? 'the longest runs come then, and they need the engine you build in these weeks.'
								: 'after that it is about arriving fresh, not getting fitter.')
					: '')
		);
	}
	if (cur != null) {
		const gap = target - cur;
		const pathGap = expected != null ? expected - cur : 0;
		if (gap > 0)
			why.push(
				`Running fitness VDOT ${cur.toFixed(1)}; ${raceTime(v.goal.targetTime)} needs ${target.toFixed(1)}. ` +
					(status === 'behind'
						? `You are ${pathGap.toFixed(1)} behind where the plan expects you today, and the gap only closes with weeks of consistent running.`
						: `${gap.toFixed(1)} points to find in ${weeks} weeks: realistic, but only with steady weeks.`) +
					(predicted ? ` Today you would run about ${raceTime(predicted)}.` : '')
			);
		else
			why.push(
				`Your fitness already supports ${raceTime(v.goal.targetTime)} (VDOT ${cur.toFixed(1)}); now it is about the marathon-specific endurance to hold it for 42 km.`
			);
	}
	if (past.length && share < 0.85)
		why.push(
			`The last ${past.length === 1 ? 'week' : `${past.length} weeks`}: ${Math.round(ran)} of ${planned} planned km. Missed easy runs don't hurt one week, but they stack up: the plan has to slow down until you are back on it.`
		);
	else if (past.length)
		why.push(
			`The last ${past.length === 1 ? 'week' : `${past.length} weeks`}: ${Math.round(ran)} of ${planned} planned km. That is the habit that wins: keep stacking those weeks.`
		);
	const month = today.slice(5, 7);
	if (month === '12' || (month === '01' && today.slice(8) < '07'))
		why.push(
			'The holidays are where most marathon plans quietly fall apart. Book your runs in the calendar like meetings.'
		);

	const headline =
		weeks <= 3
			? `${v.daysToGo} days to ${v.goal.name}. Trust the work, stay sharp, rest well.`
			: status === 'behind' || share < 0.85
				? `${weeks} weeks to ${v.goal.name}. This is the moment to lock in.`
				: `${weeks} weeks to ${v.goal.name}. You are on track; lock it in.`;

	// --- focus for the next 7 days
	const focus: string[] = [];
	const rev = latestRevision(a.id);
	if (rev && !rev.undone && rev.reviewedWeek >= addDays(monday, -7))
		focus.push(...((rev.tips as string[] | null) ?? []).slice(0, 2));

	// "this week": the rest of this week, or the coming week once it's Sunday
	const focusMonday = sundayToday ? addDays(monday, 7) : monday;
	const days = getWeek(a, focusMonday).days.filter((d) => d.date >= today);
	const upcoming = days.flatMap((d) =>
		d.sessions
			.filter((s) => !s.skipped && s.status !== 'done' && s.kind !== 'gtg')
			.map((s) => ({ ...s, date: d.date }))
	);
	const keys = upcoming.filter((s) => s.key);
	if (keys.length)
		focus.push(
			`Key runs: ${keys.map((s) => `${s.title} (${short(s.date)})`).join(' and ')}. Protect these; if the week gets tight, drop an easy run instead.`
		);
	const easy = upcoming.filter((s) => s.kind === 'run' && !s.key && !s.optional);
	if (easy.length && share < 0.85)
		focus.push(
			`Run every easy run this week (${easy.length}), slow enough to talk. The volume is the gap, not the speed.`
		);
	const strength = upcoming.filter((s) => s.kind === 'strength');
	if (strength.length)
		focus.push(
			`${strength.length} strength session${strength.length === 1 ? '' : 's'} (${strength.map((s) => short(s.date)).join(', ')}). ${phase?.name === 'base' ? 'Base is the time to get stronger: add a rep or a bell when the last set feels easy.' : 'Keep them crisp and leave the legs fresh for key runs.'}`
		);
	const tests = Object.entries(nextBenchmarkTests(a)).filter(
		([, d]) => d <= addDays(focusMonday, 6)
	);
	if (tests.length)
		focus.push(
			`Benchmark test${tests.length === 1 ? '' : 's'} on ${short(tests[0][1])}: ${tests.map(([k]) => benchmarkDef(k)?.name ?? k).join(', ')}. Go in rested.`
		);

	const d = getDashboard(a).current;
	if (d.acwrZone === 'high' || d.acwrZone === 'caution')
		focus.push(
			'Your load jumped faster than usual. Keep easy runs truly easy and sleep well this week.'
		);
	else if (d.tsb < -30)
		focus.push(
			'You are carrying a lot of fatigue. Easy means easy; skip extras until form recovers.'
		);

	return { headline, why, focus: focus.slice(0, 5) };
}
