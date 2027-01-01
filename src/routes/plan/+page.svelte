<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { dragToDay } from '#lib/actions/dragToDay.ts';
	import SessionCard from '#lib/components/SessionCard.svelte';
	import { dayLabel, shortDay } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const keep =
		() =>
		async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) =>
			update({ reset: false });

	const PHASE_COLOR: Record<string, string> = {
		base: 'var(--series-1)',
		build: 'var(--series-2)',
		peak: 'var(--series-3)',
		taper: 'var(--series-4)'
	};
	let moveNote = $state('');
	/** Drop a session on another day: same as the Move button. */
	async function moveTo(monday: string, s: { id: number; title: string }, day: string) {
		moveNote = `Moving ${s.title}…`;
		const body = new FormData();
		body.set('id', String(s.id));
		body.set('date', day);
		const r = await fetch(`?week=${monday}&/move`, {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		const res = deserialize(await r.text());
		if (res.type === 'success') {
			await invalidateAll();
			moveNote = `Moved ${s.title} to ${dayLabel(day)}.`;
		} else {
			moveNote = 'Could not move that session. Try the Move button.';
		}
	}
	// every session can be dragged, done ones too (e.g. to the day you actually did it)
	const canDrag = (_x: { status: string }) => true;

	let busyGarmin = $state(false);
	const sending = () => {
		busyGarmin = true;
		return async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
			await update({ reset: false });
			busyGarmin = false;
		};
	};
	const onGarmin = (week: {
		days: { sessions: { kind: string; skipped: boolean; status: string; onGarmin?: boolean }[] }[];
	}) =>
		week.days
			.flatMap((d) => d.sessions)
			.filter(
				(x) =>
					x.kind === 'run' &&
					!x.skipped &&
					x.onGarmin &&
					(x.status === 'planned' || x.status === 'today')
			).length;

	/** Runs still ahead this week, matching what the zip download contains. */
	const remainingRuns = (week: {
		days: { sessions: { kind: string; skipped: boolean; status: string }[] }[];
	}) =>
		week.days
			.flatMap((d) => d.sessions)
			.filter(
				(x) => x.kind === 'run' && !x.skipped && (x.status === 'planned' || x.status === 'today')
			).length;

	const STRENGTH_CHIP: Record<string, string> = {
		'full-push': 'Push',
		'full-legs': 'Legs',
		'full-pull': 'Pull',
		'move-push': 'Upper',
		'move-pull': 'Upper',
		'move-core': 'Core',
		'move-legs': 'Balance',
		'move-flow': 'Mobility',
		legs: 'Legs',
		upper: 'Upper',
		push: 'Push',
		pull: 'Pull'
	};
	/** A short label for the week calendar. */
	function chip(x: { kind: string; type: string; title: string; details: object }) {
		if (x.kind === 'run') {
			const d = x.details as { km?: number };
			const km = d.km ? `${Math.round(d.km)}k` : '';
			if (x.type === 'long') return `Long ${km}`;
			if (x.type === 'race') return 'Race';
			if (x.type === 'quality')
				return x.title.startsWith('Easy') ? 'Strides' : x.title.split(' ')[0];
			return `Easy ${km}`;
		}
		if (x.kind === 'strength') return STRENGTH_CHIP[x.type] ?? 'Strength';
		return x.title;
	}
	const hasTest = (d: object) => !!(d as { test?: string[] }).test?.length;
	const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
	const weekday = (d: string) => WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()];

	const DECISIONS: Record<string, string> = {
		progress: 'Keep going',
		hold: 'Hold steady',
		reduce: 'Lighter week',
		recover: 'Recovery focus'
	};
	let maxKm = $derived(
		data.season ? Math.max(...data.season.map((w) => Math.max(w.plannedKm, w.actualKm ?? 0))) : 1
	);
</script>

<h1>Plan</h1>

{#if !data.goal}
	<section class="card">
		<p>Set a race goal first; the plan is built around it.</p>
		<a class="button" href="/goals">Set a goal</a>
	</section>
{:else}
	{@const w = data.week}
	<section class="card weekcard">
		<nav class="weeknav">
			<a class="button small" href="?week={data.prev}" aria-label="Previous week">←</a>
			<div class="wk">
				<strong>Week of {shortDay(w.monday)}</strong>
				{#if w.week}<span class="secondary"> · week {w.week}</span>{/if}
				{#if w.phase}
					<span class="phase" style:--c={PHASE_COLOR[w.phase.name]}
						>{w.phase.label}{w.phase.recovery ? ' · recovery' : ''}{w.phase.test
							? ' · test week'
							: ''}</span
					>
				{/if}
			</div>
			{#if w.monday !== data.thisMonday}<a class="small" href="/plan">This week</a>{/if}
			<a class="button small" href="?week={data.next}" aria-label="Next week">→</a>
		</nav>

		<ol class="cal" aria-label="This week at a glance">
			{#each w.days as d (d.date)}
				<li class:today={d.date === w.today} class:past={d.date < w.today} data-drop-day={d.date}>
					<a href="#day-{d.date}" class="cal-head">
						<span>{weekday(d.date)}</span>
						<b>{Number(d.date.slice(8))}</b>
					</a>
					{#each d.sessions.filter((x) => x.kind !== 'gtg') as x (x.id)}
						<a
							href="#day-{d.date}"
							class="chip {x.kind} {x.status}"
							class:skipped={x.skipped}
							class:optional={x.optional}
							class:draggable={canDrag(x)}
							title={canDrag(x) ? `${x.title} · drag to another day` : x.title}
							use:dragToDay={{
								from: d.date,
								enabled: canDrag(x),
								onDrop: (day) => moveTo(w.monday, x, day)
							}}
							>{chip(x)}{#if hasTest(x.details)}<i title="Benchmark test">T</i>{/if}</a
						>
					{/each}
				</li>
			{/each}
		</ol>
		<p class="small muted drag-hint" aria-live="polite">
			{moveNote || 'Drag a session to another day to move it.'}
		</p>

		<div class="totals small">
			<span
				><span class="secondary">Running</span> <strong>{w.summary.actualKm}</strong>
				<span class="muted">/ {w.summary.plannedKm} km</span></span
			>
			<span
				><span class="secondary">Key</span> <strong>{w.summary.keyDone}</strong>
				<span class="muted">/ {w.summary.keyTotal}</span></span
			>
			<span
				><span class="secondary">Done</span> <strong>{w.summary.requiredDone}</strong>
				<span class="muted">/ {w.summary.required}</span></span
			>
		</div>

		{#if remainingRuns(w) > 0}
			<div class="garmin-week small">
				{#if data.intervalsEnabled}
					<form method="POST" action="?week={w.monday}&/sendGarmin" use:enhance={sending}>
						<input type="hidden" name="monday" value={w.monday} />
						<input type="hidden" name="weeks" value="1" />
						<button class="small" disabled={busyGarmin}>Send week to Garmin</button>
					</form>
					<form method="POST" action="?week={w.monday}&/sendGarmin" use:enhance={sending}>
						<input type="hidden" name="monday" value={w.monday} />
						<input type="hidden" name="weeks" value="4" />
						<button class="small" disabled={busyGarmin}>4 weeks</button>
					</form>
					<span class="muted"
						>{busyGarmin ? 'Sending…' : `${onGarmin(w)}/${remainingRuns(w)} runs on Garmin`}</span
					>
				{/if}
				<a
					href="/api/workout/week/{w.monday}"
					download
					title="A zip of .FIT files for GARMIN/NewFiles">.FIT zip</a
				>
			</div>
			{#if form?.garminMessage}<p class="small secondary garmin-msg">{form.garminMessage}</p>{/if}
		{/if}
	</section>

	{#if w.warnings.length}
		<section class="card warnings">
			{#each w.warnings as msg, i (i)}<p class="small">⚠ {msg}</p>{/each}
		</section>
	{/if}

	<details class="card review">
		<summary class="review-head">
			<h2>
				Weekly review{#if data.revision}<span class="secondary">
						&nbsp;· {DECISIONS[data.revision.decision]}</span
					>{/if}
			</h2>
			<span class="small muted">{data.revision ? 'Details' : 'Not run yet'}</span>
		</summary>
		{#if data.revision}
			{@const r = data.revision}
			<p class="small muted">
				Week of {shortDay(r.reviewedWeek)} · by {r.source === 'claude'
					? 'Claude coach'
					: 'rules'}{r.undone ? ' · changes undone' : ''}
			</p>
			<p class="small">{r.explanation}</p>
			{#if r.tips.length}<ul class="small">
					{#each r.tips as t, i (i)}<li>{t}</li>{/each}
				</ul>{/if}
			<p class="small muted">
				{r.metrics.actualKm} of {r.metrics.plannedKm} km · {r.metrics.keyDone} of {r.metrics
					.keyTotal} key sessions
			</p>
			{#if r.changes.length}
				<details class="small">
					<summary>{r.changes.length} sessions changed</summary>
					<ul>
						{#each r.changes as c, i (i)}<li>{c}</li>{/each}
					</ul>
				</details>
			{/if}
			<div class="review-actions">
				{#if r.canUndo}
					<form method="POST" action="?week={w.monday}&/undoReview" use:enhance={keep}>
						<input type="hidden" name="id" value={r.id} />
						<button class="small">Undo changes</button>
					</form>
				{/if}
				{#if r.undone}
					<form method="POST" action="?week={w.monday}&/review" use:enhance={keep}>
						<button class="small">Review again</button>
					</form>
				{/if}
			</div>
		{:else}
			<p class="small muted">
				Each Monday the app compares last week with the plan and adjusts what's ahead. Nothing to
				show yet.
			</p>
			<form method="POST" action="?week={w.monday}&/review" use:enhance={keep}>
				<button class="small">Review last week now</button>
			</form>
		{/if}
		{#if form?.reviewMessage}<p class="small secondary">{form.reviewMessage}</p>{/if}
		{#if !data.coachEnabled}<p class="small muted">
				Claude coach is off; the rules still adapt your plan. Add ANTHROPIC_API_KEY to .env to turn
				it on.
			</p>{/if}
	</details>

	<section class="days">
		{#each w.days as d (d.date)}
			<div
				class="day"
				id="day-{d.date}"
				class:today={d.date === w.today}
				class:past={d.date < w.today}
				data-drop-day={d.date}
			>
				<div class="day-head">
					<strong>{dayLabel(d.date)}</strong>
					{#if d.date === w.today}<span class="now">today</span>{/if}
				</div>
				{#each d.sessions as s (s.id)}
					<div
						class="drag-wrap"
						class:draggable={canDrag(s)}
						use:dragToDay={{
							from: d.date,
							enabled: canDrag(s),
							touchHandle: '.grip',
							onDrop: (day) => moveTo(w.monday, s, day)
						}}
					>
						<span class="grip" aria-hidden="true" title="Drag to another day">⠿</span>
						<SessionCard {s} open={d.date === w.today && s.kind !== 'gtg' && s.kind !== 'leisure'}>
							{#snippet actions()}
								{#if s.status === 'done' && s.activity && !s.activity.id.startsWith('app:')}
									<form method="POST" action="?week={w.monday}&/unlink" use:enhance={keep}>
										<input type="hidden" name="id" value={s.id} />
										<input type="hidden" name="activity" value={s.activity.id} />
										<button
											class="small"
											title="{s.activity
												.name} wasn't this session: unlink it and mark the session not done"
											>Not done</button
										>
									</form>
								{/if}
								{#if s.unlinked}
									<form method="POST" action="?week={w.monday}&/unlink" use:enhance={keep}>
										<input type="hidden" name="id" value={s.id} />
										<input type="hidden" name="relink" value="1" />
										<button
											class="small"
											title="Let activities you unlinked match this session again">Relink</button
										>
									</form>
								{/if}
								{#if s.status !== 'done'}
									<form
										method="POST"
										action="?week={w.monday}&/move"
										use:enhance={keep}
										class="inline"
									>
										<input type="hidden" name="id" value={s.id} />
										<select name="date" aria-label="Move {s.title} to">
											{#each w.days as opt (opt.date)}
												<option value={opt.date} selected={opt.date === d.date}
													>{dayLabel(opt.date)}</option
												>
											{/each}
										</select>
										<button class="small">Move</button>
									</form>
									<form method="POST" action="?week={w.monday}&/skip" use:enhance={keep}>
										<input type="hidden" name="id" value={s.id} />
										<button class="small">{s.skipped ? 'Unskip' : 'Skip'}</button>
									</form>
								{/if}
							{/snippet}
						</SessionCard>
					</div>
				{:else}
					<p class="small muted rest">
						{d.date < data.goal.startDate ? 'Before your plan started' : 'Rest'}
					</p>
				{/each}
				{#each d.unplanned as u (u.id)}
					<p class="small unplanned">
						+ <a href="/activities/{encodeURIComponent(u.id)}">{u.name}</a>
						<span class="muted"
							>({u.sportType}{u.km > 0 ? `, ${u.km.toFixed(1)} km` : ''}, not in plan)</span
						>
					</p>
				{/each}
			</div>
		{/each}
	</section>

	{#if w.phase}
		<section class="card">
			<h2>{w.phase.label} phase focus</h2>
			<p class="small"><span class="secondary">Run:</span> {w.phase.run}</p>
			<p class="small"><span class="secondary">Strength:</span> {w.phase.strength}</p>
		</section>
	{/if}

	{#if data.season}
		<section class="card">
			<h2>Season: weekly km, planned vs run</h2>
			<div class="season" role="table" aria-label="Weekly planned and actual running km">
				{#each data.season as s (s.week)}
					<a class="srow" role="row" href="?week={s.monday}" class:current={s.monday === w.monday}>
						<span role="cell" class="sw">{s.week}</span>
						<span role="cell" class="sd">{shortDay(s.monday)}</span>
						<span role="cell" class="sp"
							><i style:background={PHASE_COLOR[s.phase]}></i>{s.phase}{s.recovery
								? ' R'
								: ''}</span
						>
						<span role="cell" class="sbar">
							<span class="planned" style:width="{(s.plannedKm / maxKm) * 100}%"></span>
							{#if s.actualKm != null}<span
									class="actual"
									style:width="{(s.actualKm / maxKm) * 100}%"
								></span>{/if}
						</span>
						<span role="cell" class="skm"
							>{s.actualKm != null ? `${Math.round(s.actualKm)} / ` : ''}{s.plannedKm} km</span
						>
						<span role="cell" class="slong muted">long {s.longKm || '–'}</span>
					</a>
				{/each}
			</div>
			<p class="small muted">
				Light bar: planned; dark bar: what you ran. R = recovery week. Click a week to open it.
			</p>
		</section>
	{/if}

	<section class="card">
		<h2>Preferences</h2>
		<form method="POST" action="?/prefs" use:enhance={keep} class="inline">
			<label class="small">
				Long run on
				<select name="longRunDay" value={data.prefs.longRunDay}>
					<option value="sun">Sunday</option>
					<option value="sat">Saturday</option>
				</select>
			</label>
			<label class="small"
				><input type="checkbox" name="optionalExtraRun" checked={data.prefs.optionalExtraRun} /> Optional
				extra easy run (build and peak)</label
			>
			<label class="small">
				Difficulty
				<select name="difficulty" value={String(data.prefs.difficulty ?? 0)}>
					{#each data.difficulties as d (d.value)}<option value={String(d.value)}>{d.label}</option
						>{/each}
				</select>
			</label>
			<p class="small muted pref-note">
				Each step harder makes every training pace faster (about 2 VDOT points), starts the tempo
				and interval ladders one step further along, and adds about 8% weekly volume and a longer
				long run. Recovery weeks stay easy.
			</p>
			<button class="small">Save and rebuild plan</button>
		</form>
		<form method="POST" action="?/regenerate" use:enhance class="inline">
			<button class="small">Rebuild remaining weeks</button>
			<span class="small muted"
				>Uses your latest fitness, volume, pull-up max and working weights. Moved and skipped
				sessions are kept.</span
			>
		</form>
		{#if form?.regenerated || form?.prefsSaved}<p class="small secondary">Plan rebuilt.</p>{/if}
	</section>
{/if}

<style>
	h1 {
		font-size: 1.4rem;
	}
	section {
		margin-bottom: 1rem;
	}
	.weekcard {
		display: grid;
		gap: 0.6rem;
	}
	.weeknav {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.weeknav .wk {
		flex: 1;
	}
	.drag-hint {
		margin: 0.3rem 0 0;
	}
	.chip.draggable {
		cursor: grab;
		touch-action: none;
		user-select: none;
	}
	.drag-wrap {
		display: flex;
		align-items: flex-start;
		gap: 0.25rem;
	}
	.drag-wrap > :global(:not(.grip)) {
		flex: 1;
		min-width: 0;
	}
	.drag-wrap.draggable {
		cursor: grab;
	}
	.grip {
		flex: none;
		width: 1.4rem;
		padding: 0.55rem 0;
		text-align: center;
		color: var(--muted);
		touch-action: none;
		user-select: none;
		cursor: grab;
	}
	:global(.dragging) {
		opacity: 0.35;
	}
	:global(body.is-dragging),
	:global(body.is-dragging *) {
		cursor: grabbing !important;
		user-select: none;
	}
	:global([data-drop-day].drop-over) {
		outline: 2px dashed var(--accent) !important;
		outline-offset: -2px;
		background: var(--series-1-wash);
	}
	.cal {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 4px;
	}
	.cal li {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-height: 4.5rem;
		padding: 4px;
		border-radius: 6px;
		background: var(--page);
	}
	.cal li.today {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.cal li.past {
		opacity: 0.75;
	}
	.cal-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		font-size: 0.7rem;
		color: var(--ink-2);
		text-decoration: none;
	}
	.cal-head b {
		font-size: 0.85rem;
		color: var(--ink);
	}
	.chip {
		display: block;
		font-size: 0.7rem;
		line-height: 1.3;
		padding: 1px 4px;
		border-radius: 4px;
		border-left: 3px solid var(--border);
		background: var(--surface);
		color: var(--ink);
		text-decoration: none;
		overflow-wrap: anywhere;
		hyphens: auto;
	}
	.chip.run {
		border-left-color: var(--series-1);
	}
	.chip.strength {
		border-left-color: var(--series-2);
	}
	.chip.leisure {
		border-left-color: var(--series-4);
		color: var(--ink-2);
	}
	.chip.optional {
		border-left-style: dashed;
	}
	.chip.done {
		background: var(--series-1-wash);
	}
	.chip.done::after {
		content: ' ✓';
	}
	.chip.missed {
		color: var(--warning);
	}
	.chip.skipped {
		text-decoration: line-through;
		color: var(--muted);
	}
	.chip i {
		font-style: normal;
		font-weight: 700;
		font-size: 0.6rem;
		margin-left: 3px;
		padding: 0 3px;
		border-radius: 3px;
		background: var(--series-1);
		color: #fff;
	}
	@media (max-width: 560px) {
		.cal {
			gap: 2px;
		}
		.cal li {
			padding: 2px;
		}
		.cal-head {
			flex-direction: column;
			align-items: center;
		}
		.chip {
			font-size: 0.62rem;
			padding: 1px 2px;
			border-left-width: 2px;
		}
	}
	.totals {
		display: flex;
		gap: 0.25rem 1.25rem;
		flex-wrap: wrap;
	}
	.day {
		scroll-margin-top: 1rem;
	}
	.phase {
		font-size: 0.8rem;
		margin-left: 0.4rem;
		padding: 0.05rem 0.45rem;
		border-radius: 4px;
		border: 1px solid var(--c);
	}
	.review p {
		margin: 0.25rem 0;
	}
	.review ul {
		margin: 0.25rem 0;
		padding-left: 1.1rem;
	}
	.review-head {
		cursor: pointer;
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		align-items: baseline;
	}
	.review-head h2 {
		margin: 0;
		font-size: 1rem;
	}
	.review[open] .review-head {
		margin-bottom: 0.4rem;
	}
	.review-actions {
		display: flex;
		gap: 0.4rem;
		margin-top: 0.4rem;
	}
	.garmin-week form {
		margin: 0;
	}
	.garmin-msg {
		flex-basis: 100%;
		margin: 0;
	}
	.garmin-week {
		flex-basis: 100%;
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.75rem;
		align-items: center;
	}
	.warnings p {
		margin: 0.2rem 0;
	}
	.days {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.6rem;
	}
	.day {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.35rem;
	}
	.day-head {
		display: flex;
		gap: 0.5rem;
		align-items: baseline;
		font-size: 0.9rem;
	}
	.day.past .day-head {
		color: var(--ink-2);
	}
	.now {
		font-size: 0.7rem;
		background: var(--accent);
		color: #fff;
		border-radius: 4px;
		padding: 0 5px;
	}
	.rest {
		margin: 0;
		padding-left: 0.6rem;
	}
	.unplanned {
		margin: 0;
		padding-left: 0.6rem;
	}
	.pref-note {
		flex-basis: 100%;
		margin: 0;
	}
	.inline {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
		margin: 0.25rem 0;
	}
	.season {
		display: grid;
		gap: 2px;
		font-size: 0.8rem;
	}
	.srow {
		display: grid;
		grid-template-columns: 1.6rem 3.6rem 4.4rem 1fr 5.5rem 4rem;
		gap: 0.5rem;
		align-items: center;
		color: var(--ink);
		text-decoration: none;
		padding: 2px 4px;
		border-radius: 4px;
		font-variant-numeric: tabular-nums;
	}
	.srow:hover,
	.srow.current {
		background: var(--page);
	}
	.sp i {
		display: inline-block;
		width: 8px;
		height: 8px;
		border-radius: 2px;
		margin-right: 4px;
	}
	.sbar {
		position: relative;
		height: 10px;
	}
	.sbar .planned,
	.sbar .actual {
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		border-radius: 0 3px 3px 0;
	}
	.sbar .planned {
		background: var(--series-1-wash);
		outline: 1px solid var(--series-1);
		outline-offset: -1px;
	}
	.sbar .actual {
		background: var(--series-1);
		top: 2px;
		bottom: 2px;
	}
	.skm {
		text-align: right;
	}
	@media (max-width: 560px) {
		.srow {
			grid-template-columns: 1.4rem 3.4rem 1fr 4.8rem;
		}
		.sp,
		.slong {
			display: none;
		}
	}
</style>
