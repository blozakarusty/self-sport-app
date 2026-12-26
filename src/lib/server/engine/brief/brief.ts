/**
 * The overview card on the Today page: where you are in the plan, the one thing
 * that matters most now, and what that means for this week's sessions.
 * One `gap` drives all the wording, so the advice can't contradict itself.
 * Pure functions only.
 */
import type { GoalOutlook, GoalStatus } from '../goals/readiness';
import type { PhaseName } from '../goals/phases';
import type { SessionStatus } from '../plan/match';
import { dayLabel, raceTime, shortDay } from '../../../format';

/** Below this share of planned km, volume is the problem to fix first. */
const VOLUME_OK = 0.85;

/** What needs attention first. */
export type Gap = 'load' | 'taper' | 'volume' | 'fitness' | 'none';

export interface BriefSession {
	id: number;
	date: string;
	kind: string;
	type: string;
	title: string;
	key: boolean;
	optional: boolean;
	status: SessionStatus;
	/** the whole run is at easy pace */
	easy: boolean;
}

export interface BriefInput {
	goalName: string;
	targetTime: number;
	daysToGo: number;
	/** what the goal still asks of you; null without a fitness estimate */
	outlook: GoalOutlook | null;
	phase: { name: PhaseName; label: string } | null;
	nextPhase: { label: string; start: string } | null;
	week: number | null;
	totalWeeks: number;
	fitness: {
		current: number | null;
		target: number;
		status: GoalStatus | null;
		predicted: number | null;
	};
	/** the last one or two finished weeks, null when the plan just started */
	past: { weeks: number; plannedKm: number; ranKm: number } | null;
	load: { ramping: boolean; tired: boolean };
	/** the focus week: this week, or next week once this one is finished */
	nextWeek: boolean;
	recoveryWeek: boolean;
	sessions: BriefSession[];
	/** benchmark tests planned in the focus week */
	tests: { date: string; name: string }[];
}

export interface BriefAction {
	kind: 'key' | 'easy' | 'strength';
	label: string;
	sessions: { id: number; text: string; state: 'done' | 'missed' | 'open' }[];
	hint: string | null;
	done: boolean;
}

export interface Brief {
	headline: string;
	/** position in the plan, e.g. "Build, week 8 of 23" */
	position: string | null;
	status: { label: string; tone: 'good' | 'warning' } | null;
	summary: string;
	/** set when the goal time looks out of reach */
	goalCheck: string | null;
	weekLabel: string;
	actions: BriefAction[];
	ifTight: string | null;
	/** starter questions for the coach, matching what the card says */
	questions: string[];
}

const weekday = (d: string) => dayLabel(d).split(' ')[0];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Times over an hour without the seconds: false precision for a prediction. */
function roughTime(s: number) {
	return s >= 3600 ? raceTime(Math.round(s / 60) * 60).replace(/:00$/, '') : raceTime(s);
}
const goalTime = (s: number) => (s >= 3600 ? raceTime(s).replace(/:00$/, '') : raceTime(s));

export function mainGap(i: Pick<BriefInput, 'past' | 'load' | 'phase' | 'fitness'>): Gap {
	if (i.load.ramping || i.load.tired) return 'load';
	if (i.phase?.name === 'taper') return 'taper';
	if (i.past && i.past.ranKm / i.past.plannedKm < VOLUME_OK) return 'volume';
	if (i.fitness.status === 'behind') return 'fitness';
	return 'none';
}

function headline(i: BriefInput) {
	if (i.daysToGo < 0) return `${i.goalName} is behind you`;
	if (i.daysToGo === 0) return `Race day: ${i.goalName}`;
	if (i.daysToGo <= 21) return `${plural(i.daysToGo, 'day')} to ${i.goalName}`;
	return `${Math.floor(i.daysToGo / 7)} weeks to ${i.goalName}`;
}

function status(i: BriefInput): Brief['status'] {
	if (i.fitness.status === 'behind') return { label: 'Behind plan', tone: 'warning' };
	if (i.phase?.name !== 'taper' && i.past && i.past.ranKm / i.past.plannedKm < VOLUME_OK)
		return { label: 'Behind on km', tone: 'warning' };
	if (i.fitness.status === 'ahead') return { label: 'Ahead of plan', tone: 'good' };
	if (i.fitness.status) return { label: 'On track', tone: 'good' };
	return null;
}

function summary(i: BriefInput, gap: Gap) {
	const f = i.fitness;
	const goal = goalTime(i.targetTime);
	const out: string[] = [];
	if (f.current != null && f.current >= f.target)
		out.push(`Your fitness already supports ${goal}.`);
	else if (f.predicted)
		out.push(`Today you would run about ${roughTime(f.predicted)}; your goal is ${goal}.`);

	const span = i.past && (i.past.weeks === 1 ? 'last week' : `in the last ${i.past.weeks} weeks`);
	const ran =
		i.past && `You ran ${Math.round(i.past.ranKm)} of ${i.past.plannedKm} planned km ${span}`;
	if (gap === 'load')
		out.push(
			i.load.ramping
				? 'Your load jumped faster than usual, so recovery comes first.'
				: 'You are carrying a lot of fatigue, so recovery comes first.'
		);
	else if (gap === 'taper') out.push('The training is done; what counts now is arriving fresh.');
	else if (gap === 'volume') out.push(`${ran}: volume is the gap, not speed.`);
	else if (gap === 'fitness')
		out.push(
			ran
				? `${ran}, but your fitness is still behind the plan: the key runs matter most.`
				: 'Your fitness is behind the plan: the key runs matter most.'
		);
	else if (ran) out.push(`${ran}. Keep doing this.`);
	return out.join(' ');
}

function goalCheck(i: BriefInput) {
	const o = i.outlook;
	if (!o?.longShot || o.gainPerWeek == null || i.fitness.status !== 'behind') return null;
	return `${goalTime(i.targetTime)} is a long shot: it needs ${o.gap.toFixed(1)} VDOT points in the ${plural(Math.max(1, Math.round(o.weeksToTaper)), 'week')} before your taper, faster than most runners improve.`;
}

function action(
	kind: BriefAction['kind'],
	label: string,
	rows: BriefSession[],
	text: (s: BriefSession) => string,
	hint: (open: BriefSession[]) => string
): BriefAction | null {
	if (!rows.length) return null;
	const sessions = rows.map((s) => ({
		id: s.id,
		text: text(s),
		state:
			s.status === 'done'
				? ('done' as const)
				: s.status === 'missed'
					? ('missed' as const)
					: ('open' as const)
	}));
	const open = rows.filter((_, n) => sessions[n].state === 'open');
	const done = sessions.every((s) => s.state === 'done');
	return {
		kind,
		label,
		sessions,
		done,
		hint: open.length ? hint(open) : done ? null : "Don't try to make up what you missed."
	};
}

export function buildBrief(i: BriefInput): Brief {
	const gap = mainGap(i);
	const planned = i.sessions.filter((s) => !s.optional && s.status !== 'skipped');
	const key = planned.filter((s) => s.kind === 'run' && s.key);
	const easy = planned.filter((s) => s.kind === 'run' && !s.key);
	const strength = planned.filter((s) => s.kind === 'strength');

	const actions = [
		action(
			'key',
			key.length === 1 ? 'Key run' : 'Key runs',
			key,
			(s) => `${s.title} (${weekday(s.date)})`,
			(open) => {
				if (open.some((s) => s.type === 'race'))
					return 'Start controlled, at the pace in your plan.';
				if (gap === 'load') return 'Stop early if your legs feel heavy.';
				return open.every((s) => s.easy)
					? 'The priority this week. Relaxed, at a pace you can talk.'
					: 'The priority this week. Hit the paces, keep the rest easy.';
			}
		),
		action(
			'easy',
			plural(easy.length, 'easy run'),
			easy,
			(s) => weekday(s.date),
			() =>
				gap === 'volume'
					? "Slow enough to talk. Don't add km to catch up."
					: gap === 'load'
						? 'Very easy, or cut short if you feel flat.'
						: 'Slow enough to talk.'
		),
		action(
			'strength',
			plural(strength.length, 'strength session'),
			strength,
			(s) => weekday(s.date),
			(open) => {
				const tests = i.tests.filter((t) => open.some((s) => s.date === t.date));
				const advice =
					gap === 'load'
						? 'Keep it light.'
						: i.phase?.name === 'base'
							? 'Add a rep or a heavier bell when the last set feels easy.'
							: 'Stop with reps to spare, so your legs are fresh for the key runs.';
				return tests.length
					? `${advice} Benchmark ${tests.length === 1 ? 'test' : 'tests'} ${[...new Set(tests.map((t) => weekday(t.date)))].join(', ')}: ${tests.map((t) => t.name).join(', ')}.`
					: advice;
			}
		)
	].filter((a) => a !== null);

	return {
		headline: headline(i),
		position: i.phase
			? `${i.phase.label}, week ${i.week} of ${i.totalWeeks}` +
				(i.nextPhase ? ` · ${i.nextPhase.label} from ${shortDay(i.nextPhase.start)}` : '')
			: null,
		status: status(i),
		summary: summary(i, gap),
		goalCheck: goalCheck(i),
		weekLabel: `${i.nextWeek ? 'Next week' : 'This week'}${i.recoveryWeek ? ' · recovery week' : ''}`,
		actions,
		ifTight: ifTight(gap, key, easy, strength),
		questions: questions(i, gap)
	};
}

function questions(i: BriefInput, gap: Gap) {
	const goal = goalTime(i.targetTime);
	return [
		goalCheck(i) ? `Is ${goal} still realistic?` : `Am I on course for ${goal}?`,
		{
			load: 'How should I recover this week?',
			taper: 'How should I pace the race?',
			volume: 'How do I get back on track?',
			fitness: 'What would close the gap fastest?',
			none: 'What matters most this week?'
		}[gap],
		...(i.nextPhase ? [`What changes in the ${i.nextPhase.label.toLowerCase()} phase?`] : [])
	];
}

/** What to drop first. Short on km: strength goes before running; otherwise easy runs go first. */
function ifTight(gap: Gap, key: BriefSession[], easy: BriefSession[], strength: BriefSession[]) {
	const open = (l: BriefSession[]) =>
		l.filter((s) => s.status === 'planned' || s.status === 'today');
	const keys = open(key);
	const easyName = open(easy).length && (open(easy).length === 1 ? 'the easy run' : 'an easy run');
	const strengthName = open(strength).length && 'strength';
	const order = (gap === 'volume' ? [strengthName, easyName] : [easyName, strengthName]).filter(
		(x) => !!x
	);
	if (!order.length || !keys.length) return null;
	const keep =
		keys.length > 1
			? 'the key runs'
			: keys[0].type === 'long'
				? 'the long run'
				: keys[0].type === 'race'
					? 'the race'
					: 'the key run';
	return `If the week gets tight, drop ${order[0]} first${order[1] ? `, then ${order[1]}` : ''}. Keep ${keep}.`;
}

/** The card as plain text, so the coach talks about what you see. */
export function briefText(b: Brief): string {
	return [
		b.headline,
		[b.position, b.status?.label].filter(Boolean).join(' · '),
		b.summary,
		b.goalCheck,
		b.actions.length ? `${b.weekLabel}:` : null,
		...b.actions.map(
			(a) =>
				`- ${a.label}: ${a.sessions.map((s) => `${s.text} [${s.state}]`).join(', ')}${a.hint ? `. ${a.hint}` : ''}`
		),
		b.ifTight
	]
		.filter(Boolean)
		.join('\n');
}
