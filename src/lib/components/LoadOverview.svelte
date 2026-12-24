<script lang="ts">
	import FitnessChart from '#lib/components/FitnessChart.svelte';
	import ColumnChart from '#lib/components/ColumnChart.svelte';
	import { shortDay } from '#lib/format.ts';
	import type { getDashboard } from '#lib/server/dashboard.ts';

	/** Fitness, fatigue, form and weekly volume (moved here from Today). */
	let { d }: { d: ReturnType<typeof getDashboard> } = $props();

	const acwrInfo = {
		low: { label: 'Below usual load', status: 'warning', icon: '↓' },
		optimal: { label: 'In usual range', status: 'good', icon: '✓' },
		caution: { label: 'Ramping fast', status: 'serious', icon: '!' },
		high: { label: 'Big spike', status: 'critical', icon: '!!' }
	} as const;

	function formLabel(tsb: number) {
		if (tsb > 5) return 'Fresh';
		if (tsb >= -10) return 'Neutral';
		if (tsb >= -30) return 'Training';
		return 'Very fatigued';
	}
</script>

<section class="tiles">
	<div class="card tile">
		<div class="label secondary">Fitness</div>
		<div class="value">{Math.round(d.current.ctl)}</div>
		<div class="small muted">
			{d.current.ctlDelta >= 0 ? '+' : ''}{d.current.ctlDelta.toFixed(1)} vs last week
		</div>
	</div>
	<div class="card tile">
		<div class="label secondary">Fatigue</div>
		<div class="value">{Math.round(d.current.atl)}</div>
		<div class="small muted">{Math.round(d.current.last7)} load in last 7 days</div>
	</div>
	<div class="card tile">
		<div class="label secondary">Form</div>
		<div class="value">{d.current.tsb > 0 ? '+' : ''}{Math.round(d.current.tsb)}</div>
		<div class="small muted">{formLabel(d.current.tsb)}</div>
	</div>
	<div class="card tile">
		<div class="label secondary">Acute : chronic</div>
		{#if d.current.acwr != null && d.current.acwrZone}
			{@const info = acwrInfo[d.current.acwrZone]}
			<div class="value">{d.current.acwr.toFixed(2)}</div>
			<div class="small status">
				<span class="badge" style:background="var(--{info.status})">{info.icon}</span>
				{info.label}
			</div>
		{:else}
			<div class="value">–</div>
			<div class="small muted">Not enough history yet</div>
		{/if}
	</div>
</section>

<section class="card">
	<h2>Fitness &amp; fatigue</h2>
	<p class="small muted">
		Daily load from {d.hr ? 'heart rate (TRIMP)' : 'duration estimates'}; fitness and fatigue are
		42- and 7-day weighted averages.
		{#if d.hr}Max HR {d.hr.maxHr} ({d.hr.maxHrSource}), rest HR {d.hr.restHr}.{/if}
		<a href="/settings">Adjust</a>
	</p>
	<FitnessChart points={d.chart} />
</section>

<section class="card">
	<h2>Running volume per week (km)</h2>
	<ColumnChart
		items={d.weeks.map((w) => ({
			key: w.week,
			label: shortDay(w.week),
			value: w.runKm,
			tooltip: [
				`Week of ${shortDay(w.week)}`,
				`${w.runKm.toFixed(1)} km`,
				`${w.runCount} runs · ${Math.round(w.runElevation)} m climb`
			]
		}))}
		label="Running kilometres per week, last {d.weeks.length} weeks"
		tableHeaders={['Week', 'km']}
	/>
</section>

<style>
	section {
		margin-bottom: 1rem;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		gap: 0.75rem;
	}
	.tile .label {
		font-size: 0.85rem;
	}
	.tile .value {
		font-size: 1.8rem;
		font-weight: 600;
		line-height: 1.2;
	}
	.status {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--ink-2);
	}
	.badge {
		display: inline-grid;
		place-items: center;
		min-width: 18px;
		height: 18px;
		padding: 0 4px;
		border-radius: 9px;
		color: #0b0b0b;
		font-size: 11px;
		font-weight: 700;
	}
</style>
