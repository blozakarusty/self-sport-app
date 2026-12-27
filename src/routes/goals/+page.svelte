<script lang="ts">
	import { enhance } from '$app/forms';
	import GoalPathChart from '#lib/components/GoalPathChart.svelte';
	import PhaseTimeline from '#lib/components/PhaseTimeline.svelte';
	import TrackBar from '#lib/components/TrackBar.svelte';
	import { dayLabel, paceStr, raceTime, roughTime, shortDay } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let v = $derived(data.view);
	let editing = $state(false);

	const KINDS = [
		{ value: '5k', label: '5K', distance: 5000 },
		{ value: '10k', label: '10K', distance: 10000 },
		{ value: 'half', label: 'Half marathon', distance: 21097.5 },
		{ value: 'marathon', label: 'Marathon', distance: 42195 },
		{ value: 'custom', label: 'Other distance', distance: 0 }
	];
	let initialKind = $derived(
		v ? (KINDS.find((k) => k.distance === v.goal.distance)?.value ?? 'custom') : 'marathon'
	);
	let kind = $state('marathon');
	$effect(() => {
		kind = initialKind;
	});

	const fmtKm = (km: number) => (km >= 10 || km < 0.05 ? Math.round(km).toString() : km.toFixed(1));
	const gapTime = (you: number, should: number) => {
		const d = Math.round(Math.abs(you - should));
		return d < 60 ? `${d} s` : `${Math.round(d / 60)} min`;
	};
	const gapKm = (you: number, should: number) => `${fmtKm(Math.abs(you - should))} km`;

	let checked = $derived(
		v ? [v.fitness.status, ...v.readiness.map((r) => r.status)].filter((s) => s != null) : []
	);
	let onTrack = $derived(checked.filter((s) => s !== 'behind').length);
	$effect(() => {
		if (form?.saved) editing = false;
	});
</script>

<h1>Goals</h1>

{#if v && !editing}
	{@const f = v.fitness}
	<section class="card">
		<div class="goal-head">
			<div>
				<p class="small secondary">
					{v.goal.name} · {(v.goal.distance / 1000).toFixed(v.goal.distance % 1000 ? 1 : 0)} km
					{#if v.goal.elevationGain}· {Math.round(v.goal.elevationGain)} m climb{/if}
					· {dayLabel(v.goal.date)}
					{v.goal.date.slice(0, 4)}
				</p>
				<p class="goal-time">
					Goal {raceTime(v.goal.targetTime)}
					<span class="secondary">{paceStr(v.goalPace)} /km</span>
				</p>
			</div>
			<div class="head-right">
				<span class="small secondary">
					{Math.floor(v.daysToGo / 7)} weeks {v.daysToGo % 7 ? `${v.daysToGo % 7} days` : ''} to go
					{#if v.week}· week {v.week} of {v.totalWeeks}{/if}
				</span>
			</div>
		</div>

		<h2>Where you are, and where you should be today</h2>
		{#if checked.length}
			<p class="small secondary">
				On track or ahead on <strong>{onTrack} of {checked.length}</strong>. Each bar runs from the
				start of your plan to race day.
			</p>
		{/if}
		<div class="tracks">
			{#if f.predicted && f.startTime && f.expectedTime}
				<TrackBar
					label="{v.goal.name} time at today's fitness"
					from={Math.max(f.startTime, f.predicted, f.expectedTime)}
					to={v.goal.targetTime}
					you={f.predicted}
					should={f.expectedTime}
					format={roughTime}
					status={f.status}
					gap={gapTime(f.predicted, f.expectedTime)}
				/>
				{#if f.setBy}
					<p class="small muted under">
						Rests on one result: {f.setBy.label}, {shortDay(f.setBy.date)}. Normal training runs
						don't move it.
						{#if f.setBy.ageDays > 42}
							It's {Math.floor(f.setBy.ageDays / 7)} weeks old and stops counting after
							{shortDay(f.setBy.countsUntil)}, so run a hard 5K or 10K to see where you really are.
						{/if}
					</p>
				{/if}
			{:else}
				<p class="small muted">
					No recent hard effort to estimate your race time from. Add a race or time trial on
					<a href="/performance">Performance</a>.
				</p>
			{/if}
			{#each v.readiness as r (r.key)}
				<TrackBar
					label={r.label}
					from={0}
					to={Math.max(r.raceDay, r.target)}
					you={r.value}
					should={r.target}
					format={(n) => `${fmtKm(n)} km`}
					status={r.status}
					gap={gapKm(r.value, r.target)}
				/>
				<p class="small muted under">{r.note}</p>
			{/each}
		</div>

		{#if data.easyPace?.recent}
			{@const e = data.easyPace}
			{@const diff = e.earlier ? Math.round(e.earlier.pace - e.recent!.pace) : null}
			<div class="easy">
				<div>
					<div class="small secondary">Pace at {e.refHr} bpm, last 4 weeks</div>
					<div class="easy-value">{paceStr(e.recent!.pace)} <span class="secondary">/km</span></div>
				</div>
				<p class="small secondary">
					{#if diff != null && e.earlier}
						<strong
							>{diff === 0
								? 'Same pace as'
								: `${Math.abs(diff)} s/km ${diff > 0 ? 'faster' : 'slower'} than`}</strong
						>
						8 to 12 weeks ago ({paceStr(e.earlier.pace)}).
					{/if}
					This one does move with your normal runs. <a href="/performance">See the trend</a>
				</p>
			</div>
		{/if}

		<h3>{v.goal.name} time, week by week</h3>
		<GoalPathChart points={v.path} today={v.today} goalTime={v.goal.targetTime} />
	</section>

	<section class="card">
		<h2>Macro phases</h2>
		<PhaseTimeline phases={v.phases} today={v.today} raceDay={v.goal.date} />
		<div class="phases">
			{#each v.phases as p (p.name)}
				<div class="phase" class:current={v.current?.name === p.name}>
					<div class="phase-head">
						<strong>{p.label}</strong>
						{#if v.current?.name === p.name}<span class="now">now</span>{/if}
						<span class="small muted">{shortDay(p.start)} – {shortDay(p.end)} · {p.weeks} wk</span>
					</div>
					<p class="small"><span class="secondary">Run:</span> {p.run}</p>
					<p class="small">
						<span class="secondary">Strength ({p.strengthPerWeek}×/week):</span>
						{p.strength}
					</p>
					{#if p.testWeek}<p class="small muted">
							Benchmark test: week of {shortDay(p.testWeek)}
						</p>{/if}
				</div>
			{/each}
		</div>
		<p class="small muted">
			The week-by-week sessions come with the planner in the next milestone.
		</p>
	</section>

	<div class="actions">
		<button onclick={() => (editing = true)}>Edit goal</button>
		<form method="POST" action="?/end" use:enhance>
			<button class="small">End goal</button>
		</form>
	</div>
{:else}
	<section class="card">
		<h2>{v ? 'Edit goal' : 'Set a race goal'}</h2>
		<form method="POST" action="?/save" use:enhance class="goal-form">
			<label>
				Distance
				<select name="kind" bind:value={kind}>
					{#each KINDS as k (k.value)}<option value={k.value}>{k.label}</option>{/each}
				</select>
			</label>
			{#if kind === 'custom'}
				<label
					>Km <input
						name="km"
						inputmode="decimal"
						value={v ? v.goal.distance / 1000 : ''}
						required
					/></label
				>
			{/if}
			<label
				>Race date <input
					type="date"
					name="date"
					min={data.today}
					value={v?.goal.date ?? ''}
					required
				/></label
			>
			<label
				>Target time <input
					name="time"
					placeholder="3:20:00"
					value={v ? raceTime(v.goal.targetTime) : ''}
					required
				/></label
			>
			<label
				>Climb (m) <input
					name="elevation"
					inputmode="numeric"
					placeholder="0"
					value={v?.goal.elevationGain || ''}
				/></label
			>
			<label class="wide"
				>Name <input
					name="name"
					placeholder="Rotterdam Marathon"
					value={v?.goal.name ?? ''}
				/></label
			>
			<div class="buttons">
				<button>{v ? 'Save' : 'Set goal'}</button>
				{#if v}<button type="button" onclick={() => (editing = false)}>Cancel</button>{/if}
			</div>
		</form>
		{#if form?.error}<p class="small error">{form.error}</p>{/if}
		{#if !v}
			<p class="small muted">
				The app splits the time until race day into base, build, peak and taper phases, and tracks
				your fitness against what the goal needs.
			</p>
		{/if}
	</section>
{/if}

<style>
	h1 {
		font-size: 1.4rem;
	}
	section {
		margin-bottom: 1rem;
	}
	p {
		margin: 0.25rem 0;
	}
	.goal-head {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
	}
	.goal-time {
		font-size: 1.5rem;
		font-weight: 600;
		margin: 0;
	}
	.goal-time span {
		font-size: 0.95rem;
		font-weight: 400;
	}
	.head-right {
		display: grid;
		justify-items: end;
		gap: 0.25rem;
		align-content: start;
	}
	h2 {
		margin-top: 1.25rem;
	}
	h3 {
		font-size: 0.95rem;
		margin: 1.25rem 0 0.5rem;
	}
	.tracks {
		margin-top: 0.75rem;
	}
	.under {
		margin: 0.1rem 0 1.1rem;
	}
	.easy {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.5rem;
		align-items: center;
		border-top: 1px solid var(--border);
		padding-top: 0.75rem;
	}
	.easy p {
		flex: 1 1 16rem;
	}
	.easy-value {
		font-size: 1.3rem;
		font-weight: 600;
	}
	.easy-value span {
		font-size: 0.9rem;
		font-weight: 400;
	}
	.phases {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 0.75rem;
		margin-top: 1rem;
	}
	.phase {
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 0.6rem 0.75rem;
	}
	.phase.current {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.phase-head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
		align-items: baseline;
	}
	.now {
		font-size: 0.7rem;
		background: var(--accent);
		color: #fff;
		border-radius: 4px;
		padding: 0 5px;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	.actions form {
		margin: 0;
	}
	.goal-form {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		align-items: flex-end;
	}
	.goal-form label {
		display: grid;
		gap: 0.2rem;
		font-size: 0.8rem;
		color: var(--ink-2);
	}
	.goal-form input {
		width: 9rem;
	}
	.goal-form .wide input {
		width: 14rem;
	}
	.buttons {
		display: flex;
		gap: 0.5rem;
	}
	.error {
		color: var(--critical);
	}
</style>
