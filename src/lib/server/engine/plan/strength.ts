/**
 * Strength side of the planner for kettlebells (8–24 kg, pairs), bodyweight,
 * paralettes and a pull-up bar. Pure data and functions.
 */
import type { PhaseName } from '../goals/phases';

export type Focus =
	| 'strength'
	| 'hypertrophy'
	| 'power'
	| 'endurance'
	| 'skill'
	| 'conditioning'
	| 'mobility'
	| 'balance'
	| 'core';

export const FOCUS_INFO: Record<Focus, { label: string; tip: string }> = {
	strength: {
		label: 'Strength',
		tip: '3–8 reps with a heavy load, 1.5–3 min rest. Builds maximal force; stop 1–2 reps before failure. With bells up to 24 kg, rows and presses sit at 6–8.'
	},
	hypertrophy: {
		label: 'Hypertrophy',
		tip: '6–12 reps, moderate load, 60–90 s rest. Builds muscle, which also helps you lose fat. Hard bodyweight moves like dips sit at the low end.'
	},
	power: {
		label: 'Power',
		tip: 'Low reps done explosively, full rest. Builds speed and stiffness that improve running economy.'
	},
	endurance: {
		label: 'Muscular endurance',
		tip: '15+ reps or timed holds, short rest. Builds resistance to fatigue late in a run.'
	},
	conditioning: {
		label: 'Conditioning',
		tip: 'Several lifts back to back without putting the bells down: strength and engine in one. Rest fully between rounds and stop a round early if form slips.'
	},
	mobility: {
		label: 'Mobility',
		tip: 'Slow, controlled movement to the end of your range, breathing out as you go. A stretch, never pain. Frequency beats intensity.'
	},
	balance: {
		label: 'Balance',
		tip: 'Barefoot and unhurried. Running is hopping from one leg to the other, so steady ankles and hips save energy and protect your knees.'
	},
	core: {
		label: 'Core',
		tip: 'Resist movement instead of making it: hold your trunk still while arms or legs move. Stop the set when your back arches.'
	},
	skill: {
		label: 'Skill',
		tip: 'Easy, frequent, crisp reps far from failure. Trains the movement pattern and your nervous system.'
	}
};

export interface ExerciseDef {
	key: string;
	name: string;
	/** null for bodyweight-only */
	defaultKg: number | null;
	/** "per arm", "per leg", "total (two bells)" */
	loadNote?: string;
	cue: string;
}

export const EXERCISES: Record<string, ExerciseDef> = {
	'double-front-squat': {
		key: 'double-front-squat',
		name: 'Double kettlebell front squat',
		defaultKg: 16,
		loadNote: 'each bell',
		cue: 'Bells in the rack, elbows down, sit between your heels.'
	},
	'goblet-squat': {
		key: 'goblet-squat',
		name: 'Goblet squat',
		defaultKg: 24,
		cue: 'Bell at your chest, knees out, hips below knees.'
	},
	'kb-swing': {
		key: 'kb-swing',
		name: 'Kettlebell swing',
		defaultKg: 24,
		cue: 'Hinge, snap the hips, float the bell to chest height.'
	},
	'sl-rdl': {
		key: 'sl-rdl',
		name: 'Single-leg Romanian deadlift',
		defaultKg: 20,
		loadNote: 'per leg, bell in opposite hand',
		cue: 'Square hips, long spine, feel the hamstring.'
	},
	'split-squat': {
		key: 'split-squat',
		name: 'Rear-foot-elevated split squat',
		defaultKg: 12,
		loadNote: 'each hand',
		cue: 'Back foot on a bench, front shin near vertical.'
	},
	'pistol-progression': {
		key: 'pistol-progression',
		name: 'Pistol squat (to a box if needed)',
		defaultKg: null,
		loadNote: 'per leg',
		cue: 'Slow down, full control; lower the box as you improve.'
	},
	'calf-raise-sl': {
		key: 'calf-raise-sl',
		name: 'Single-leg calf raise',
		defaultKg: 16,
		loadNote: 'per leg',
		cue: 'Off a step, full range, 2 s up and 2 s down.'
	},
	copenhagen: {
		key: 'copenhagen',
		name: 'Copenhagen plank (short lever)',
		defaultKg: null,
		loadNote: 'per side',
		cue: 'Knee on a bench, hips high; protects the groin and hips.'
	},
	'hollow-hold': {
		key: 'hollow-hold',
		name: 'Hollow body hold',
		defaultKg: null,
		cue: 'Lower back pressed down, arms and legs long.'
	},
	'side-plank': {
		key: 'side-plank',
		name: 'Side plank',
		defaultKg: null,
		loadNote: 'per side',
		cue: 'Straight line from head to feet.'
	},
	'pullup-negative': {
		key: 'pullup-negative',
		name: 'Pull-up negatives',
		defaultKg: null,
		cue: 'Jump or step to the top, lower in 5 seconds.'
	},
	pullup: {
		key: 'pullup',
		name: 'Strict pull-ups',
		defaultKg: null,
		cue: 'Dead hang to chin over bar; stop with 1–2 reps in the tank.'
	},
	'kb-row': {
		key: 'kb-row',
		name: 'Kettlebell bent-over row',
		defaultKg: 24,
		loadNote: 'per arm',
		cue: 'Flat back, pull the bell to your hip.'
	},
	'dead-hang': {
		key: 'dead-hang',
		name: 'Dead hang',
		defaultKg: null,
		cue: 'Active shoulders, breathe.'
	},
	'paralette-pushup': {
		key: 'paralette-pushup',
		name: 'Deficit push-up on paralettes',
		defaultKg: null,
		cue: 'Chest below the handles, body straight.'
	},
	pushup: { key: 'pushup', name: 'Push-ups', defaultKg: null, cue: 'Full range, body straight.' },
	'kb-press': {
		key: 'kb-press',
		name: 'Kettlebell strict press',
		defaultKg: 16,
		loadNote: 'per arm',
		cue: 'Squeeze glutes, press straight up, no lean.'
	},
	'kb-floor-press': {
		key: 'kb-floor-press',
		name: 'Double kettlebell floor press',
		defaultKg: 16,
		loadNote: 'each bell',
		cue: 'Lie on your back, upper arms touch the floor, pause, press both bells up.'
	},
	'paralette-dip': {
		key: 'paralette-dip',
		name: 'Paralette dips, feet raised',
		defaultKg: null,
		cue: 'Shoulders down, elbows back.'
	},
	lsit: {
		key: 'lsit',
		name: 'L-sit (or tuck) on paralettes',
		defaultKg: null,
		cue: 'Push the floor away, legs as straight as you can.'
	},
	'lunge-rotation': {
		key: 'lunge-rotation',
		name: 'Lunge with rotation',
		defaultKg: null,
		loadNote: 'per side',
		cue: 'Long lunge, elbow to the instep, then open the chest and reach up.'
	},
	'hip-90-90': {
		key: 'hip-90-90',
		name: '90/90 hip switches',
		defaultKg: null,
		loadNote: 'per side',
		cue: 'Sit tall, rotate both knees side to side; use your hands only if you must.'
	},
	'couch-stretch': {
		key: 'couch-stretch',
		name: 'Couch stretch',
		defaultKg: null,
		loadNote: 'per side',
		cue: 'Back foot up on a couch, squeeze that glute, ribs down.'
	},
	'ankle-rock': {
		key: 'ankle-rock',
		name: 'Knee-to-wall ankle rocks',
		defaultKg: null,
		loadNote: 'per side',
		cue: 'Heel stays down, knee travels over the little toe.'
	},
	'open-book': {
		key: 'open-book',
		name: 'Open book',
		defaultKg: null,
		loadNote: 'per side',
		cue: 'On your side, knees stacked; follow your hand with your eyes.'
	},
	'deep-squat-hold': {
		key: 'deep-squat-hold',
		name: 'Deep squat hold',
		defaultKg: null,
		cue: 'Heels down, elbows push the knees out, breathe. Hold a doorframe if needed.'
	},
	'sl-reach': {
		key: 'sl-reach',
		name: 'Single-leg reach',
		defaultKg: null,
		loadNote: 'per leg',
		cue: 'Stand on one leg, tap the other foot forward, sideways and back; knee over toes.'
	},
	'sl-stand-closed': {
		key: 'sl-stand-closed',
		name: 'Single-leg stand, eyes closed',
		defaultKg: null,
		loadNote: 'per leg',
		cue: 'Barefoot, soft knee. Stand near a wall.'
	},
	'step-down': {
		key: 'step-down',
		name: 'Slow step-down',
		defaultKg: null,
		loadNote: 'per leg',
		cue: 'Three seconds down from a step, hips level, knee over toes.'
	},
	'hop-stick': {
		key: 'hop-stick',
		name: 'Side hop and stick',
		defaultKg: null,
		loadNote: 'per leg',
		cue: 'Small hop sideways, land softly and hold still for two seconds.'
	},
	'dead-bug': {
		key: 'dead-bug',
		name: 'Dead bug',
		defaultKg: null,
		loadNote: 'per side',
		cue: 'Lower back stays on the floor while the opposite arm and leg reach out.'
	},
	'bird-dog': {
		key: 'bird-dog',
		name: 'Bird dog',
		defaultKg: null,
		loadNote: 'per side',
		cue: 'Reach long, hips square, no wobble.'
	},
	'sl-bridge': {
		key: 'sl-bridge',
		name: 'Single-leg glute bridge',
		defaultKg: null,
		loadNote: 'per leg',
		cue: 'Drive through the heel, hips level.'
	},
	'suitcase-carry': {
		key: 'suitcase-carry',
		name: 'Suitcase carry',
		defaultKg: 20,
		loadNote: 'one side at a time',
		cue: 'Walk tall; the bell tries to tip you, your trunk says no.'
	},
	plank: { key: 'plank', name: 'Plank', defaultKg: null, cue: 'Squeeze glutes, ribs down.' },
	'turkish-getup': {
		key: 'turkish-getup',
		name: 'Turkish get-up',
		defaultKg: 12,
		loadNote: 'per side',
		cue: 'Eyes on the bell, arm locked; slow and smooth from floor to standing and back.'
	},
	'kb-clean-press': {
		key: 'kb-clean-press',
		name: 'Double kettlebell clean and press',
		defaultKg: 16,
		loadNote: 'each bell',
		cue: 'Clean both bells to the rack, pause, press overhead; re-clean every rep.'
	},
	'kb-snatch': {
		key: 'kb-snatch',
		name: 'Kettlebell snatch',
		defaultKg: 16,
		loadNote: 'per arm',
		cue: 'Swing, then pull high and punch through; the bell lands softly overhead.'
	},
	'kb-thruster': {
		key: 'kb-thruster',
		name: 'Double kettlebell thruster',
		defaultKg: 12,
		loadNote: 'each bell',
		cue: 'Front squat, drive up and use the momentum to press overhead in one motion.'
	},
	'lateral-raise': {
		key: 'lateral-raise',
		name: 'Kettlebell lateral raise',
		defaultKg: 8,
		loadNote: 'each hand',
		cue: 'Elbows bent, lead with the elbows, stop at shoulder height; no swinging. One arm at a time if 8 kg is too much.'
	},
	'kb-curl': {
		key: 'kb-curl',
		name: 'Kettlebell curl',
		defaultKg: 12,
		loadNote: 'per arm',
		cue: 'Elbow stays at your side; lower for three seconds.'
	},
	'renegade-row': {
		key: 'renegade-row',
		name: 'Renegade row',
		defaultKg: 16,
		loadNote: 'per arm, plank on two bells',
		cue: 'Feet wide, hips square to the floor; row without twisting.'
	},
	'kb-windmill': {
		key: 'kb-windmill',
		name: 'Kettlebell windmill',
		defaultKg: 12,
		loadNote: 'per side',
		cue: 'Bell locked overhead, eyes on it, hinge sideways to the floor.'
	},
	'complex-upper': {
		key: 'complex-upper',
		name: 'Single-bell complex: clean → press → bent-over row',
		defaultKg: 16,
		loadNote: 'per side, all reps one side then switch',
		cue: 'Never put the bell down: all cleans, then presses, then rows, then switch hands.'
	},
	'complex-legs': {
		key: 'complex-legs',
		name: 'Double-bell complex: clean → front squat → press',
		defaultKg: 16,
		loadNote: 'each bell',
		cue: 'Bells stay in your hands: cleans, squats, then presses. The press sets the weight.'
	},
	'complex-swing-snatch': {
		key: 'complex-swing-snatch',
		name: 'Single-bell flow: swing → clean → snatch',
		defaultKg: 16,
		loadNote: 'per side',
		cue: 'One fluid chain per side; keep the hips doing the work.'
	}
};

/**
 * Lifts whose weight follows another one until you set it yourself: a complex
 * is limited by its press, so it starts at your press weight.
 */
const FOLLOWS: Record<string, string> = {
	'kb-clean-press': 'kb-press',
	'complex-upper': 'kb-press',
	'complex-legs': 'kb-press',
	'kb-floor-press': 'kb-press'
};

/** Your bells. Weights snap to these. */
export const BELLS = [8, 12, 16, 20, 24];

export function snapToBell(kg: number): number {
	return BELLS.reduce((best, b) => (Math.abs(b - kg) < Math.abs(best - kg) ? b : best), BELLS[0]);
}

export interface PlannedExercise {
	key: string;
	sets: number;
	/** "6–8", "20–30 s", "max − 1" */
	reps: string;
	focus: Focus;
	restSec: number;
	kg: number | null;
	note?: string;
	/** seconds of work per set, for the session length (default 40) */
	workSec?: number;
}

export interface StrengthDetails {
	kind: 'strength';
	focus: Focus[];
	minutes: number;
	exercises: PlannedExercise[];
	/** benchmark test day */
	test?: string[];
	/** which of the two alternating versions this is */
	variant?: number;
}

export interface GtgDetails {
	kind: 'gtg';
	exercise: 'pullup';
	sets: string;
	reps: number;
	note: string;
}

type Template = Omit<PlannedExercise, 'kg'>[];

const ex = (
	key: string,
	sets: number,
	reps: string,
	focus: Focus,
	restSec: number,
	note?: string,
	workSec?: number
) => ({
	key,
	sets,
	reps,
	focus,
	restSec,
	note,
	...(workSec ? { workSec } : {})
});
/** A complex or flow: a round takes about a minute and a half. */
const cx = (key: string, rounds: number, reps: string, restSec: number, note?: string) =>
	ex(key, rounds, reps, 'conditioning', restSec, note, 90);

/** Thursday: legs and core. Heavier in base, power in build, maintenance later. */
const LEGS: Partial<Record<PhaseName, Template>> = {
	base: [
		ex('double-front-squat', 4, '6–8', 'strength', 150),
		ex('kb-swing', 5, '10', 'power', 60),
		ex('sl-rdl', 3, '8–10', 'hypertrophy', 75),
		ex('split-squat', 3, '8–10', 'hypertrophy', 75),
		ex('calf-raise-sl', 3, '12–15', 'endurance', 45),
		ex('hollow-hold', 3, '20–30 s', 'endurance', 45)
	],
	build: [
		ex('double-front-squat', 3, '4–6', 'strength', 180),
		ex('kb-snatch', 5, '5 per arm', 'power', 60, 'Fast and crisp; stop when the snap fades.', 45),
		ex('pistol-progression', 3, '3–5', 'strength', 90),
		ex('sl-rdl', 2, '6–8', 'strength', 90),
		ex('calf-raise-sl', 3, '15', 'endurance', 45),
		ex('copenhagen', 2, '20 s', 'endurance', 45)
	],
	peak: [
		ex('goblet-squat', 2, '6–8', 'strength', 120, 'Maintenance: leave plenty in the tank.'),
		ex('complex-swing-snatch', 3, '5 + 3 + 3 per side', 'power', 60, undefined, 60),
		ex('calf-raise-sl', 2, '15', 'endurance', 45),
		ex('side-plank', 2, '30 s', 'endurance', 30)
	]
};

/** Saturday: upper body, push and pull. Pull-ups get the most attention. */
const UPPER: Partial<Record<PhaseName, Template>> = {
	base: [
		ex('pullup-negative', 3, '3', 'strength', 120, '5-second lowering on every rep.'),
		ex('kb-row', 4, '8–10', 'hypertrophy', 75),
		ex('paralette-pushup', 4, '8–12', 'hypertrophy', 75),
		ex('kb-press', 3, '6–8', 'strength', 120),
		ex('lsit', 4, '10–20 s', 'skill', 60),
		ex('dead-hang', 2, 'max', 'endurance', 60)
	],
	build: [
		ex('pullup', 4, 'max − 1', 'strength', 150, 'Stop one rep short of failure.'),
		ex('pullup-negative', 2, '2', 'strength', 90),
		cx('complex-upper', 3, '3 cleans + 3 presses + 5 rows', 90),
		ex('paralette-dip', 3, '6–10', 'hypertrophy', 90),
		ex('kb-press', 3, '5', 'strength', 120),
		ex('lsit', 3, '15–20 s', 'skill', 60)
	],
	peak: [
		ex('pullup', 3, 'max − 2', 'strength', 120),
		ex('pushup', 2, 'max − 3', 'endurance', 60),
		ex('kb-row', 2, '10', 'hypertrophy', 60),
		ex('plank', 2, '45 s', 'endurance', 30)
	],
	taper: [
		ex('pullup', 2, '3', 'skill', 90, 'Light: just stay sharp.'),
		ex('pushup', 2, '10', 'skill', 60),
		ex('plank', 2, '30 s', 'endurance', 30)
	]
};

/**
 * Base phase: three full-body sessions of about 45 minutes, in two versions
 * that alternate week by week so the work stays fresh. Each opens with a
 * whole-body kettlebell lift or complex. Only Thursday loads the legs heavily;
 * Tuesday (before Wednesday's key run) and Saturday (before the long run) keep
 * legs light.
 */
const LIGHT_WED = 'Light legs: Wednesday is a key run.';
const LIGHT_SUN = 'Light legs: the long run is tomorrow.';
const FULL_PUSH: [Template, Template] = [
	[
		ex('turkish-getup', 3, '1 per side', 'skill', 45, 'Slow; own every position.', 75),
		ex('kb-clean-press', 5, '3', 'strength', 120),
		ex('paralette-pushup', 3, '8–12', 'hypertrophy', 60),
		ex('renegade-row', 3, '5 per arm', 'hypertrophy', 60),
		ex('calf-raise-sl', 2, '15', 'endurance', 45, LIGHT_WED),
		ex('lsit', 3, '10–20 s', 'skill', 45)
	],
	[
		cx('complex-upper', 5, '3 cleans + 3 presses + 5 rows', 90),
		ex('paralette-pushup', 4, '8–12', 'hypertrophy', 60),
		ex('kb-floor-press', 3, '8–10', 'hypertrophy', 60),
		ex('kb-windmill', 2, '5 per side', 'skill', 45),
		ex('copenhagen', 2, '20 s', 'endurance', 30, LIGHT_WED),
		ex('plank', 2, '45 s', 'endurance', 30)
	]
];
const FULL_LEGS: [Template, Template] = [
	[
		ex('kb-swing', 5, '10', 'power', 60),
		ex('double-front-squat', 4, '5–6', 'strength', 150),
		cx('complex-legs', 4, '2 cleans + 3 squats + 1 press', 120),
		ex('sl-rdl', 3, '8', 'hypertrophy', 60),
		ex('hollow-hold', 2, '30 s', 'endurance', 30)
	],
	[
		ex('kb-snatch', 5, '5 per arm', 'power', 60, 'Switch arms each set.', 45),
		ex('kb-thruster', 4, '6', 'strength', 120),
		ex('split-squat', 3, '8 per leg', 'hypertrophy', 75),
		ex('kb-row', 3, '6–8', 'strength', 90),
		ex('side-plank', 2, '30 s', 'endurance', 30)
	]
];
const FULL_PULL: [Template, Template] = [
	[
		ex('pullup-negative', 3, '3', 'strength', 120, '5-second lowering on every rep.'),
		cx('complex-upper', 4, '3 cleans + 3 presses + 5 rows', 90),
		ex('paralette-dip', 3, '6–10', 'hypertrophy', 75),
		ex('dead-hang', 2, 'max', 'endurance', 60),
		ex('calf-raise-sl', 2, '15', 'endurance', 45, LIGHT_SUN),
		ex('side-plank', 2, '30 s', 'endurance', 30)
	],
	[
		ex('pullup-negative', 3, '3', 'strength', 120, '5-second lowering on every rep.'),
		ex('turkish-getup', 2, '1 per side', 'skill', 45, undefined, 75),
		ex('kb-row', 4, '8–10', 'hypertrophy', 75),
		ex('kb-press', 3, '6–8', 'strength', 90),
		ex('calf-raise-sl', 2, '15', 'endurance', 45, LIGHT_SUN),
		ex('hollow-hold', 3, '20–30 s', 'endurance', 45)
	]
];

/**
 * Mobility focus: balance and light leg strength on Thursday, upper body on
 * Tuesday and the free weekend day, each with some core or mobility. Upper body
 * gets about 10 push and 10 pull sets a week: enough to keep (or slightly build)
 * muscle while running a lot and eating less, without tiring the legs. Two
 * versions alternate week by week. Legs are only loaded on Thursday.
 */
const mob = (key: string, sets: number, reps: string, workSec = 60, note?: string) =>
	ex(key, sets, reps, 'mobility', 15, note, workSec);
const bal = (key: string, sets: number, reps: string, workSec = 60) =>
	ex(key, sets, reps, 'balance', 20, undefined, workSec);
const core = (key: string, sets: number, reps: string, workSec = 50) =>
	ex(key, sets, reps, 'core', 30, undefined, workSec);

/** Upper-body sets, done in push/pull pairs, so rests are short. */
const up = (key: string, sets: number, reps: string, workSec: number, note?: string) =>
	ex(key, sets, reps, 'hypertrophy', 45, note, workSec);

export type MoveType = 'move-push' | 'move-legs' | 'move-pull';
const MOVE: Record<MoveType, [Template, Template]> = {
	'move-push': [
		[
			mob('lunge-rotation', 1, '5 per side'),
			mob('open-book', 1, '6 per side'),
			up('paralette-pushup', 3, '8–12', 40, 'Pair with the row: alternate sets.'),
			up('kb-row', 4, '8–10', 60),
			up('kb-press', 3, '6–8', 60),
			ex('turkish-getup', 2, '1 per side', 'core', 45, 'Slow; own every position.', 75),
			core('side-plank', 2, '30 s per side', 70)
		],
		[
			mob('lunge-rotation', 1, '5 per side'),
			mob('open-book', 1, '6 per side'),
			up('kb-floor-press', 3, '8–10', 45, 'Pair with the row: alternate sets.'),
			up('kb-row', 3, '8–10', 60),
			up('kb-press', 3, '6–8', 60),
			up('renegade-row', 2, '6 per arm', 50),
			core('suitcase-carry', 2, '40 m per side', 70),
			core('dead-bug', 2, '8 per side')
		]
	],
	'move-legs': [
		[
			mob('ankle-rock', 2, '10 per side'),
			mob('deep-squat-hold', 2, '45 s', 45),
			ex('goblet-squat', 3, '6–8', 'strength', 90),
			ex('sl-rdl', 3, '8', 'balance', 60, 'Balance and hamstrings in one.', 70),
			bal('step-down', 3, '8 per leg'),
			bal('hop-stick', 2, '6 per leg'),
			ex('calf-raise-sl', 3, '12–15', 'strength', 45),
			mob('couch-stretch', 2, '45 s per side', 95)
		],
		[
			mob('ankle-rock', 2, '10 per side'),
			mob('hip-90-90', 2, '8 per side'),
			ex('split-squat', 3, '8 per leg', 'strength', 75, undefined, 70),
			ex('kb-swing', 3, '10', 'power', 60),
			bal('sl-reach', 3, '5 per leg'),
			core('sl-bridge', 2, '10 per leg'),
			ex('calf-raise-sl', 2, '12–15', 'strength', 45),
			mob('couch-stretch', 2, '45 s per side', 95)
		]
	],
	'move-pull': [
		[
			ex('pullup', 3, 'max − 1', 'strength', 90, 'Stop one rep short of failure.'),
			up('paralette-dip', 3, '6–10', 40, 'Pair with the row: alternate sets.'),
			up('kb-row', 3, '8–10', 60),
			up('lateral-raise', 2, '8–12', 40, 'Pair with the curls.'),
			up('kb-curl', 2, '8–12', 60),
			mob('hip-90-90', 2, '8 per side'),
			mob('open-book', 1, '6 per side'),
			mob('couch-stretch', 2, '45 s per side', 95)
		],
		[
			ex('pullup-negative', 3, '3', 'strength', 90, '5-second lowering on every rep.'),
			up('paralette-pushup', 3, '8–12', 40, 'Pair with the row: alternate sets.'),
			up('kb-row', 3, '8–10', 60),
			up('lateral-raise', 2, '8–12', 40, 'Pair with the curls.'),
			up('kb-curl', 2, '8–12', 60),
			mob('lunge-rotation', 2, '5 per side'),
			mob('deep-squat-hold', 2, '45 s', 45),
			mob('couch-stretch', 2, '45 s per side', 95)
		]
	]
};

/** Main emphasis of the sessions next to running. */
export type StrengthStyle = 'mobility' | 'strength';

type LiftType = 'legs' | 'upper' | 'full-legs' | 'full-push' | 'full-pull';
export type StrengthType = LiftType | MoveType;

const TO_MOVE: Record<LiftType, MoveType> = {
	'full-push': 'move-push',
	'full-legs': 'move-legs',
	legs: 'move-legs',
	'full-pull': 'move-pull',
	upper: 'move-pull'
};
/** Earlier mobility sessions, still found in existing plans. */
const RETIRED: Record<string, MoveType> = { 'move-core': 'move-push', 'move-flow': 'move-pull' };

/** The session type that fills the same day of the week in the other style. */
export function typeInStyle(stored: string, phase: PhaseName, style: StrengthStyle): StrengthType {
	const type = RETIRED[stored] ?? stored;
	if (style === 'mobility') return TO_MOVE[type as LiftType] ?? (type as StrengthType);
	const base = phase === 'base';
	if (type === 'move-push') return 'full-push';
	if (type === 'move-legs') return base ? 'full-legs' : 'legs';
	if (type === 'move-pull') return base ? 'full-pull' : 'upper';
	return type as StrengthType;
}
/** Session types that load the legs heavily (kept ≥ 48 h before key runs). */
export const HEAVY_LEG_TYPES = new Set(['legs', 'full-legs', 'move-legs']);

function minutesFor(t: Template) {
	return (
		Math.round(t.reduce((m, e) => m + e.sets * (e.restSec + (e.workSec ?? 40)), 300) / 60 / 5) * 5
	);
}

function withWeights(
	t: Template,
	weights: Record<string, number>,
	lighter: boolean
): PlannedExercise[] {
	return t.map((e) => {
		const def = EXERCISES[e.key];
		const follow = FOLLOWS[e.key];
		const base =
			weights[e.key] ??
			(follow && weights[follow] != null ? weights[follow] : null) ??
			def?.defaultKg ??
			null;
		return {
			...e,
			sets: lighter ? Math.max(1, e.sets - 1) : e.sets,
			kg: base == null ? null : lighter ? snapToBell(base * 0.8) : base
		};
	});
}

/**
 * A strength session for a phase. Recovery weeks drop a set per exercise and
 * use lighter bells. Returns null when the phase has no such session.
 */
export function strengthSession(
	type: StrengthType,
	phase: PhaseName,
	weights: Record<string, number>,
	recovery: boolean,
	test?: string[],
	/** 0 or 1: base and mobility sessions alternate between two versions, week by week */
	variant = 0
): { title: string; details: StrengthDetails } | null {
	if (type in MOVE) {
		// like the lifting plan: only the weekend session is left in the taper
		if (phase === 'taper' && type !== 'move-pull') return null;
		const late = phase === 'peak' || phase === 'taper';
		const v = MOVE[type as MoveType][variant % 2].map((e) =>
			late ? { ...e, sets: Math.ceil(e.sets / 2) } : e
		);
		const exercises = withWeights(v, weights, recovery);
		const label = {
			'move-push': 'Upper body and core',
			'move-legs': 'Balance and leg strength',
			'move-pull': 'Upper body and mobility'
		}[type as MoveType];
		return {
			title: `${label}${recovery ? ' (light week)' : ''}`,
			details: {
				kind: 'strength',
				focus: [...new Set(v.map((e) => e.focus))],
				minutes: minutesFor(exercises),
				exercises,
				test,
				variant: variant % 2
			}
		};
	}
	const lift = type as LiftType;
	const full = { 'full-legs': FULL_LEGS, 'full-push': FULL_PUSH, 'full-pull': FULL_PULL } as const;
	const t =
		lift === 'legs' || lift === 'upper'
			? (lift === 'legs' ? LEGS : UPPER)[phase]
			: phase === 'base'
				? full[lift][variant % 2]
				: undefined;
	if (!t) return null;
	const exercises = withWeights(t, weights, recovery);
	const focus = [...new Set(t.map((e) => e.focus))];
	const label = {
		legs: 'Legs and core',
		upper: 'Upper body: push and pull',
		'full-legs': 'Full body · heavy legs',
		'full-push': 'Full body · push focus',
		'full-pull': 'Full body · pull focus'
	}[lift];
	return {
		title: `${label}${recovery ? ' (light week)' : ''}`,
		details: {
			kind: 'strength',
			focus,
			minutes: minutesFor(exercises),
			exercises,
			test,
			...(type.startsWith('full-') ? { variant: variant % 2 } : {})
		}
	};
}

/**
 * Grease the groove: frequent submaximal pull-up sets through the day.
 * About half your max per set, never to failure.
 */
export function gtg(
	pullupMax: number | null,
	phase: PhaseName,
	raceWeek: boolean
): GtgDetails | null {
	if (raceWeek) return null;
	const max = pullupMax ?? 4;
	const reps = Math.max(1, Math.floor(max * 0.5));
	return {
		kind: 'gtg',
		exercise: 'pullup',
		sets: phase === 'taper' ? '3–4' : '5–8',
		reps,
		note: `${reps} strict ${reps === 1 ? 'rep' : 'reps'} per set, spread through the day with at least 15 minutes between sets. Never to failure; if a set feels hard, stop for the day.`
	};
}
