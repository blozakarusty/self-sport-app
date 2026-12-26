<script lang="ts">
	import type { Snippet } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { duration } from '#lib/format.ts';

	// Shape produced by getWeek() in src/lib/server/plan.ts
	interface ResolvedStep {
		label: string;
		pace: string | null;
		reps?: number;
		children?: ResolvedStep[];
	}
	interface Session {
		id: number;
		kind: string;
		type: string;
		title: string;
		optional: boolean;
		key: boolean;
		skipped: boolean;
		moved: boolean;
		onGarmin?: boolean;
		status: 'done' | 'skipped' | 'missed' | 'planned' | 'today';
		activity: { id: string; name: string; km: number; movingTime: number } | null;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		details: any;
	}

	let { s, open = false, actions }: { s: Session; open?: boolean; actions?: Snippet } = $props();

	const STATUS = {
		done: { label: 'Done', icon: '✓', cls: 'good' },
		missed: { label: 'Missed', icon: '!', cls: 'warning' },
		skipped: { label: 'Skipped', icon: '–', cls: 'neutral' },
		today: { label: 'Today', icon: '●', cls: 'accent' },
		planned: null
	} as const;

	let st = $derived(STATUS[s.status]);
	let showTip = $state<string | null>(null);

	// Mark strength and tennis done without a Strava recording
	const completable = $derived(
		(s.kind === 'strength' || s.kind === 'leisure') &&
			!s.skipped &&
			(s.status === 'today' || s.status === 'missed')
	);
	const loggedInApp = $derived(s.status === 'done' && !!s.activity?.id.startsWith('app:'));
	let logging = $state(false);
	let minutes = $state(0);
	let rpe = $state('6');
	let busy = $state(false);
	let error = $state('');
	const EFFORT = [
		[3, 'easy'],
		[5, 'moderate'],
		[6, 'somewhat hard'],
		[7, 'hard'],
		[8, 'very hard'],
		[10, 'max']
	] as const;

	function startLog() {
		minutes = s.details.minutes ?? 60;
		rpe = s.kind === 'leisure' ? '5' : '6';
		error = '';
		logging = true;
	}

	// Change a working weight; every session from today on follows
	const BELLS = [8, 12, 16, 20, 24];
	const editWeights = $derived(s.status === 'today' || s.status === 'planned');
	const lightWeek = $derived(s.title.includes('light week'));
	let weightNote = $state('');
	async function setWeight(exercise: string, kg: number) {
		busy = true;
		error = '';
		try {
			const r = await fetch('/api/weight', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ exercise, kg })
			});
			if (!r.ok) {
				error = 'Could not save the weight. Try again.';
				return;
			}
			const d = await r.json();
			weightNote = `Saved: ${kg} kg from now on, in ${d.updated} upcoming session${d.updated === 1 ? '' : 's'}.`;
			await invalidateAll();
		} catch {
			error = 'Could not reach the app. Is it running?';
		} finally {
			busy = false;
		}
	}

	async function call(method: 'POST' | 'DELETE', body?: object) {
		busy = true;
		error = '';
		try {
			const r = await fetch(`/api/session/${s.id}/complete`, {
				method,
				headers: { 'content-type': 'application/json' },
				body: body ? JSON.stringify(body) : undefined
			});
			if (!r.ok) {
				error = (await r.json().catch(() => null))?.message ?? 'Could not save. Try again.';
				return;
			}
			logging = false;
			await invalidateAll();
		} catch {
			error = 'Could not reach the app. Is it running?';
		} finally {
			busy = false;
		}
	}
</script>

{#snippet steps(list: ResolvedStep[])}
	<ul class="steps">
		{#each list as step, i (i)}
			<li>
				{#if step.children}
					<span class="secondary">{step.label}</span>
					{@render steps(step.children)}
				{:else}
					{step.label}{#if step.pace}{' · '}<span class="pace">{step.pace}</span>{/if}
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<details
	class="session {s.kind}"
	class:optional={s.optional}
	class:muted-card={s.skipped || (s.optional && s.status === 'missed')}
	{open}
>
	<summary>
		<span class="title">
			{s.title}
			{#if s.key}<span class="tag key">key</span>{/if}
			{#if s.details.test?.length}<span class="tag test-tag">test</span>{/if}
			{#if s.optional}<span class="tag">optional</span>{/if}
			{#if s.moved}<span class="tag">moved</span>{/if}
			{#if s.onGarmin && !s.skipped}<span class="tag" title="Sent to Garmin via intervals.icu"
					>on Garmin</span
				>{/if}
		</span>
		{#if st && !(s.optional && s.status === 'missed')}
			<span class="status {st.cls}"><b>{st.icon}</b> {st.label}</span>
		{/if}
	</summary>

	<div class="body">
		{#if loggedInApp && s.activity}
			<div class="actions">
				<span class="small">✓ Logged in the app · {duration(s.activity.movingTime)}</span>
				<button class="small" type="button" disabled={busy} onclick={() => call('DELETE')}
					>Undo</button
				>
			</div>
		{:else if s.activity}
			<p class="small">
				<a href="/activities/{encodeURIComponent(s.activity.id)}">{s.activity.name}</a>
				<span class="muted"
					>· {s.activity.km > 0 ? `${s.activity.km.toFixed(1)} km · ` : ''}{duration(
						s.activity.movingTime
					)}</span
				>
			</p>
		{/if}

		{#if s.details.kind === 'run'}
			<p class="small secondary">{s.details.purpose}</p>
			{@render steps(s.details.resolved)}
			{#if s.details.paceNote}<p class="small secondary">{s.details.paceNote}</p>{/if}
			<p class="small muted">
				≈ {s.details.km} km{#if s.details.progression}
					· {s.details.progression}{/if}
			</p>
			{#if s.status === 'planned' || s.status === 'today'}
				<p class="small garmin">
					<a href="/api/workout/{s.id}" download>Download for Garmin (.FIT)</a>
					<span class="muted">· copy it to the watch's GARMIN/NewFiles folder over USB</span>
				</p>
			{/if}
		{:else if s.details.kind === 'strength'}
			{#if s.details.test?.length}
				<p class="small test">
					<strong>Benchmark test:</strong>
					{s.details.testNames.join(', ')}. Do these first while fresh, log them on
					<a href="/strength">Strength</a>, then a lighter version of this session.
				</p>
			{/if}
			<div class="focus">
				<span class="small muted">What each exercise trains:</span>
				{#each s.details.focusInfo as f (f.key)}
					<button
						type="button"
						class="focus-tag {f.key}"
						aria-expanded={showTip === f.key}
						onclick={() => (showTip = showTip === f.key ? null : f.key)}
					>
						{f.label} ⓘ
					</button>
				{/each}
				<span class="small muted">~{s.details.minutes} min</span>
			</div>
			{#if showTip}
				{@const f = s.details.focusInfo.find((x: { key: string }) => x.key === showTip)}
				<p class="small tip">
					{f.label}: {f.tip}
					<span class="muted">Highlighted below.</span>
				</p>
			{/if}
			<table class="exercises">
				<tbody>
					{#each s.details.exercises as e (e.key)}
						<tr class:dim={showTip && e.focus !== showTip} class:hit={showTip === e.focus}>
							<td>
								<span title={e.cue}>{e.name}</span>
								{#if e.note}<div class="small muted">{e.note}</div>{/if}
								{#if ['mobility', 'balance', 'core'].includes(e.focus)}<div class="small muted">
										{e.cue}
									</div>{/if}
							</td>
							<td class="num">{e.sets} × {e.reps}</td>
							<td class="num"
								>{#if e.kg && editWeights}<select
										class="kg"
										value={String(e.kg)}
										disabled={busy}
										aria-label="Weight for {e.name}"
										onchange={(ev) => setWeight(e.key, Number(ev.currentTarget.value))}
									>
										{#each BELLS as b (b)}<option value={String(b)}>{b}</option>{/each}
									</select> kg{:else}{e.kg ? `${e.kg} kg` : 'BW'}{/if}{#if e.kg && e.loadNote}<div
										class="small muted"
									>
										{e.loadNote}
									</div>{/if}</td
							>
							<td
								><span class="focus-dot {e.focus}" title="{e.focusLabel}: {e.focusTip}"
									>{e.focusLabel}</span
								></td
							>
						</tr>
					{/each}
				</tbody>
			</table>
			{#if weightNote}<p class="small secondary">{weightNote}</p>{/if}
			<p class="small muted">
				Go up a bell when you hit the top of the rep range in every set{#if editWeights}; change a
					weight here and all upcoming sessions follow{#if lightWeek}
						(light weeks use one bell lighter, so pick your normal weight){/if}{/if}. Hover an
				exercise for a cue.
			</p>
		{:else if s.details.kind === 'gtg'}
			<p class="small">{s.details.note}</p>
			<p class="small muted">
				Grease the groove: frequent easy sets train the movement without tiring you, so your max
				climbs.
			</p>
		{:else if s.details.kind === 'leisure'}
			<p class="small muted">{s.details.note}</p>
		{/if}

		{#if completable && !logging}
			<div class="actions">
				<button class="small primary" type="button" onclick={startLog}>Mark done</button>
				<span class="small muted">No Strava recording needed.</span>
			</div>
		{:else if logging}
			<form
				class="log-done"
				onsubmit={(e) => {
					e.preventDefault();
					call('POST', { minutes, rpe: Number(rpe) });
				}}
			>
				<label class="small"
					>Minutes <input type="number" min="5" max="300" step="5" bind:value={minutes} /></label
				>
				<label class="small"
					>Effort
					<select bind:value={rpe}>
						{#each EFFORT as [v, label] (v)}<option value={String(v)}>{v} · {label}</option>{/each}
					</select></label
				>
				<button class="small primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
				<button class="small" type="button" onclick={() => (logging = false)}>Cancel</button>
			</form>
		{/if}
		{#if error}<p class="small err">{error}</p>{/if}
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</div>
</details>

<style>
	.session {
		border: 1px solid var(--border);
		border-left: 3px solid var(--border);
		border-radius: 0 8px 8px 0;
		padding: 0.4rem 0.6rem;
		background: var(--surface);
	}
	.session.run {
		border-left-color: var(--series-1);
	}
	.session.strength {
		border-left-color: var(--series-3);
	}
	.session.gtg {
		border-left-color: var(--series-2);
	}
	.session.leisure {
		border-left-color: var(--axis);
	}
	.muted-card {
		opacity: 0.6;
	}
	summary {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		cursor: pointer;
		list-style: none;
		align-items: baseline;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	.title {
		font-weight: 500;
		font-size: 0.9rem;
	}
	.session.gtg .title,
	.session.leisure .title {
		font-weight: 400;
		color: var(--ink-2);
	}
	.tag {
		font-size: 0.65rem;
		border: 1px solid var(--border);
		border-radius: 4px;
		padding: 0 4px;
		color: var(--ink-2);
		font-weight: 400;
		vertical-align: 1px;
	}
	.tag.key {
		border-color: var(--accent);
		color: var(--accent);
	}
	.status {
		font-size: 0.75rem;
		white-space: nowrap;
		color: var(--ink-2);
	}
	.status b {
		display: inline-grid;
		place-items: center;
		width: 14px;
		height: 14px;
		border-radius: 7px;
		font-size: 9px;
		color: #0b0b0b;
		background: var(--grid);
	}
	.status.good b {
		background: var(--good);
	}
	.status.warning b {
		background: var(--warning);
	}
	.status.accent b {
		background: var(--accent);
		color: #fff;
	}
	.body {
		margin-top: 0.4rem;
	}
	.body p {
		margin: 0.25rem 0;
	}
	.steps {
		margin: 0.25rem 0;
		padding-left: 1.1rem;
		font-size: 0.85rem;
	}
	.steps .steps {
		margin: 0;
	}
	.pace {
		color: var(--ink);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.focus {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		align-items: center;
	}
	.focus-tag {
		font-size: 0.75rem;
		padding: 0.05rem 0.45rem;
		border-radius: 10px;
	}
	.tip {
		background: var(--page);
		border-radius: 6px;
		padding: 0.35rem 0.5rem;
	}
	.test-tag {
		border-color: var(--series-1);
		color: var(--series-1);
	}
	.test {
		color: var(--ink);
		background: var(--series-1-wash);
		border-radius: 6px;
		padding: 0.35rem 0.5rem;
	}
	.exercises td {
		font-size: 0.85rem;
		padding: 0.3rem 0.35rem;
		white-space: normal;
		vertical-align: top;
	}
	.exercises {
		width: 100%;
	}
	.exercises td:first-child {
		min-width: 7rem;
	}
	.exercises tr.dim {
		opacity: 0.4;
	}
	.exercises tr.hit td {
		background: var(--page);
	}
	.focus-dot {
		font-size: 0.7rem;
		color: var(--ink-2);
		cursor: help;
		border-bottom: 1px dotted var(--muted);
	}
	select.kg {
		font-size: 0.8rem;
		padding: 0.1rem 0.2rem;
	}
	.log-done {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 0.75rem;
		align-items: center;
		margin-top: 0.5rem;
	}
	.log-done input {
		width: 4.5rem;
	}
	.err {
		color: var(--critical);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-top: 0.5rem;
		align-items: center;
	}
</style>
