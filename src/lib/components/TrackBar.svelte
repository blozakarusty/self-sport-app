<script lang="ts">
	/**
	 * One measure from the start of the plan (`from`) to race day (`to`): the bar
	 * is filled to where you are, the marker shows where the plan says you should
	 * be today. Works for lower-is-better values when `from` > `to`.
	 */
	let {
		label,
		from,
		to,
		you,
		should,
		format,
		status,
		gap
	}: {
		label: string;
		from: number;
		to: number;
		you: number;
		should: number;
		format: (n: number) => string;
		status: 'ahead' | 'on-track' | 'behind' | null;
		gap: string;
	} = $props();

	const share = (n: number) =>
		to === from ? 100 : Math.min(Math.max((n - from) / (to - from), 0), 1) * 100;
	let youAt = $derived(share(you));
	let shouldAt = $derived(share(should));
</script>

<div class="track">
	<div class="head small">
		<span>{label}</span>
		{#if status === 'behind'}
			<span class="status warning"><b aria-hidden="true">!</b> {gap} behind</span>
		{:else if status}
			<span class="status good"
				><b aria-hidden="true">✓</b> {status === 'ahead' ? `${gap} ahead` : 'On track'}</span
			>
		{:else}
			<span class="muted">Nothing planned yet</span>
		{/if}
	</div>
	<div class="body">
		<div>
			<!-- shifting each label by its own share keeps it inside the bar's width -->
			<div class="pin small">
				<span style:left="{youAt}%" style:transform="translateX(-{youAt}%)"
					>You <strong>{format(you)}</strong></span
				>
			</div>
			<div
				class="bar"
				role="img"
				aria-label="{label}: you are at {format(you)}, today you should be at {format(
					should
				)}, race day {format(to)}"
			>
				{#if youAt > 0}<div class="fill" style:width="{Math.max(youAt, 1)}%"></div>{/if}
				{#if status}<div class="should" style:left="{shouldAt}%"></div>{/if}
			</div>
			<div class="pin small secondary">
				{#if status}<span style:left="{shouldAt}%" style:transform="translateX(-{shouldAt}%)"
						>Should be {format(should)}</span
					>{/if}
			</div>
		</div>
		<div class="end small">
			<strong>{format(to)}</strong>
			<span class="muted">race day</span>
		</div>
	</div>
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.25rem 0.75rem;
		margin-bottom: 0.2rem;
	}
	.status b {
		display: inline-grid;
		place-items: center;
		width: 16px;
		height: 16px;
		border-radius: 8px;
		font-size: 10px;
		color: #0b0b0b;
		margin-right: 2px;
	}
	.good b {
		background: var(--good);
	}
	.warning b {
		background: var(--warning);
	}
	.body {
		display: grid;
		grid-template-columns: 1fr 4rem;
		gap: 0.75rem;
		align-items: center;
	}
	.pin {
		position: relative;
		height: 1.3rem;
	}
	.pin span {
		position: absolute;
		white-space: nowrap;
	}
	.bar {
		position: relative;
		height: 12px;
		margin: 5px 0;
		border-radius: 4px;
		background: var(--series-1-wash);
	}
	.fill {
		height: 100%;
		border-radius: 0 4px 4px 0;
		background: var(--series-1);
	}
	.should {
		position: absolute;
		top: -4px;
		bottom: -4px;
		width: 3px;
		margin-left: -1.5px;
		background: var(--ink);
		box-shadow: 0 0 0 2px var(--surface);
	}
	.end {
		display: grid;
		line-height: 1.25;
	}
</style>
