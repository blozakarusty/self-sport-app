<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import SessionCard from '#lib/components/SessionCard.svelte';
	import { dayLabel, duration, relativeTime } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let syncing = $state(false);

	function formLabel(tsb: number) {
		if (tsb > 5) return 'fresh';
		if (tsb >= -10) return 'neutral';
		if (tsb >= -30) return 'training';
		return 'very tired';
	}

	// While the first backfill runs in the background, poll until it finishes.
	$effect(() => {
		if (data.dashboard && !data.dashboard.sync?.backfillComplete) {
			const t = setInterval(() => invalidateAll(), 4000);
			return () => clearInterval(t);
		}
	});
</script>

{#if !data.dashboard}
	<section class="hero card">
		<h1>Your training, your plan</h1>
		<p class="secondary">
			Connect Strava to import your activities and see your fitness, fatigue and weekly volume.
			Plans and strength training come next.
		</p>
		{#if data.authError === 'scopes'}
			<p class="notice">
				Please allow all requested permissions; missing: <code>{data.missingScopes}</code>. Private
				activities and HR zones are needed for accurate load.
			</p>
		{:else if data.authError === 'denied'}
			<p class="notice">Strava access was not granted.</p>
		{/if}
		<a class="button primary" href="/auth/strava">Connect with Strava</a>
	</section>
{:else}
	{@const d = data.dashboard}
	<section class="head">
		<div>
			<h1>{dayLabel(d.today)}</h1>
			<p class="small muted">
				{data.activityCount} activities · synced {relativeTime(d.sync?.lastSyncAt ?? null)}
				{#if d.sync && !d.sync.backfillComplete}· importing history…{/if}
			</p>
			{#if d.sync?.lastError?.includes('rate limit')}
				<p class="small muted">
					Paused at Strava's rate limit; the import resumes on the next sync.
				</p>
			{:else if d.sync?.lastError}
				<p class="small notice">Last sync: {d.sync.lastError}</p>
			{/if}
			{#if form?.error}<p class="small notice">{form.error}</p>{/if}
		</div>
		<form
			method="POST"
			action="?/sync"
			use:enhance={() => {
				syncing = true;
				return async ({ update }) => {
					await update();
					syncing = false;
				};
			}}
		>
			<button disabled={syncing}>{syncing ? 'Syncing…' : 'Sync now'}</button>
		</form>
	</section>

	{#if data.brief}
		{@const b = data.brief}
		<section class="card lockin">
			<h2>{b.headline}</h2>
			<ul>
				{#each b.why as w, i (i)}<li>{w}</li>{/each}
			</ul>
		</section>
	{/if}

	<section class="card focus">
		<div class="pt-head">
			<h2>Focus this week</h2>
			<a class="small" href="/plan">Plan →</a>
		</div>
		{#if data.brief?.focus.length}
			<ol>
				{#each data.brief.focus as f, i (i)}<li>{f}</li>{/each}
			</ol>
		{/if}
	</section>

	<section class="card today">
		<div class="pt-head">
			<h2>Today</h2>
			<a class="small" href="/insights#coach-feedback">Earlier feedback →</a>
		</div>
		{#if data.upcoming}
			{@const u = data.upcoming}
			{#each u.today.sessions.filter((s) => s.kind !== 'gtg') as s (s.id)}
				<SessionCard
					{s}
					open={s.status !== 'done' && (s.kind === 'run' || s.kind === 'strength')}
				/>
			{:else}
				<p class="small muted">Rest day.</p>
			{/each}
			{#each u.today.unplanned as x (x.id)}
				<p class="small muted">+ {x.name} ({x.sportType}, not in plan)</p>
			{/each}
		{/if}
		{#if data.latest && data.latest.startDateLocal >= data.recentFrom}
			{@const l = data.latest}
			<div class="coach-note small">
				<a href="/activities/{encodeURIComponent(l.id)}"><strong>{l.name}</strong></a>
				<span class="muted"
					>· {dayLabel(l.startDateLocal)} · {l.sportType === 'WeightTraining'
						? 'Strength'
						: l.sportType}{l.km > 0 ? ` · ${l.km.toFixed(1)} km` : ''} · {duration(
						l.movingTime
					)}</span
				>
				{#if l.feedback}<p>{l.feedback}</p>{/if}
			</div>
		{/if}

		<div class="nums">
			{#if data.week}
				<div>
					<span class="small secondary">Running this week</span>
					<strong
						>{Math.round(data.week.actualKm)}<span class="muted">
							/ {data.week.plannedKm} km</span
						></strong
					>
				</div>
				<div>
					<span class="small secondary">Key runs</span>
					<strong>{data.week.keyDone}<span class="muted"> / {data.week.keyTotal}</span></strong>
				</div>
			{/if}
			<div>
				<span class="small secondary">Fitness</span>
				<strong
					>{Math.round(d.current.ctl)}<span class="muted small">
						{d.current.ctlDelta >= 0 ? '+' : ''}{d.current.ctlDelta.toFixed(1)} wk</span
					></strong
				>
			</div>
			<div>
				<span class="small secondary">Form</span>
				<strong
					>{d.current.tsb > 0 ? '+' : ''}{Math.round(d.current.tsb)}<span class="muted small">
						{formLabel(d.current.tsb)}</span
					></strong
				>
			</div>
		</div>
		{#if data.upcoming}
			{@const t = data.upcoming.tomorrow.sessions.filter((s) => s.kind !== 'gtg')}
			<p class="small tomorrow">
				<strong>Tomorrow</strong>
				{t.map((s) => s.title).join(' · ') || 'Rest day'}
				<a href="/plan">Plan →</a>
			</p>
		{/if}
	</section>
{/if}

<style>
	section {
		margin-bottom: 1rem;
	}
	.hero {
		max-width: 520px;
		margin: 3rem auto;
		text-align: center;
		padding: 2rem;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1rem;
	}
	.head h1 {
		font-size: 1.4rem;
		margin: 0;
	}
	.head p {
		margin: 0.2rem 0 0;
	}
	.pt-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 1rem;
	}
	h2 {
		margin: 0;
	}
	.lockin {
		border-left: 4px solid var(--accent);
	}
	.lockin h2 {
		font-size: 1.15rem;
	}
	.lockin ul,
	.focus ol {
		margin: 0.5rem 0 0;
		padding-left: 1.2rem;
		display: grid;
		gap: 0.35rem;
		font-size: 0.92rem;
	}
	.today {
		display: grid;
		gap: 0.5rem;
	}
	.nums {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
		gap: 0.5rem;
		border-top: 1px solid var(--border);
		padding-top: 0.6rem;
	}
	.nums div {
		display: grid;
	}
	.nums strong {
		font-size: 1.3rem;
	}
	.nums .muted {
		font-weight: 400;
		font-size: 0.9rem;
		margin-left: 0.25rem;
	}
	.tomorrow {
		margin: 0;
	}
	.tomorrow a {
		margin-left: 0.4rem;
	}
	.coach-note {
		background: var(--page);
		border-radius: 6px;
		padding: 0.4rem 0.6rem;
	}
	.coach-note p {
		margin: 0.25rem 0 0;
	}
	.notice {
		color: var(--critical);
	}
</style>
