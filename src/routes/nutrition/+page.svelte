<script lang="ts">
	import { enhance } from '$app/forms';
	import TrendChart from '#lib/components/TrendChart.svelte';
	import { dayLabel } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const kg = (v: number) => v.toFixed(1);
	/** Keep the form's values after saving (they come back from the server). */
	const keep =
		() =>
		async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) =>
			update({ reset: false });

	let now = $derived(data.days[0] ?? null);
	const WHY: Record<string, string> = {
		rest: 'No run today, so this is where most of the deficit comes from. Fill up on vegetables and protein.',
		easy: 'An easy run needs little extra fuel. Keep protein up and skip the snacks you don’t really want.',
		hard: 'Eat carbs in the hours before your key run and protein after it. Don’t do this one empty.',
		before: 'Long run tomorrow: put the extra carbs in lunch and dinner.',
		long: 'Eat before, during and after. This is not a day to diet.',
		load: 'Fill your glycogen: rice, pasta, bread, juice. Go easy on fibre and fat. The scale will go up; that is water and fuel.',
		race: 'Familiar breakfast about three hours before the start, then the gels you practised with.'
	};
</script>

<h1>Nutrition</h1>

{#if form?.weightError}<p class="small error">{form.weightError}</p>{/if}

<section class="card">
	<h2>Weight</h2>
	{#if data.kg}
		<div class="figures">
			<div><span class="small secondary">Now</span><strong>{kg(data.kg)} kg</strong></div>
			{#if data.outlook && data.target != null}
				<div>
					<span class="small secondary">Expected on race day</span><strong
						>{kg(data.outlook.projected)} kg</strong
					>
				</div>
			{/if}
			{#if data.target != null}
				<div><span class="small secondary">Goal</span><strong>{kg(data.target)} kg</strong></div>
			{/if}
		</div>
		{#if data.fromStrava}<p class="small muted">
				From your Strava profile. Log a weigh-in to start your own trend.
			</p>{/if}
		{#if !data.race}
			<p class="small">
				<a href="/goals">Set a race goal</a> to get daily targets that follow your plan.
			</p>
		{:else if data.target == null}
			<p class="small">
				Add a goal weight to plan a deficit. Until then the targets keep you level.
			</p>
		{:else if data.outlook && data.outlook.scale === 0}
			<p class="small">
				{data.phase === 'taper'
					? 'You’re in the taper: eat to maintain now. Losing more would cost you on race day.'
					: 'You’re at your goal weight, so the targets keep you there.'}
			</p>
		{:else if data.outlook?.reachable}
			<p class="small">
				The targets below get you there by race day, at about {data.outlook.perWeek.toFixed(1)} kg a week.
			</p>
		{:else if data.outlook}
			<p class="small">
				{kg(data.target)} kg by race day needs a bigger deficit than marathon training allows. At about
				{data.outlook.perWeek.toFixed(1)} kg a week you’d start around {Math.round(
					data.outlook.projected
				)} kg, and can go for the rest after the race.
			</p>
		{/if}
		{#if data.advice === 'too-fast'}
			<p class="small warn">
				You’re losing {Math.abs(data.trend!).toFixed(1)} kg a week. That is too fast alongside this training:
				eat about 300 kcal more a day, mostly carbs around your runs.
			</p>
		{:else if data.advice === 'stalled'}
			<p class="small warn">
				Your weight has barely moved in the last weeks. Either you eat more than you think or you
				burn less than estimated. Take about 200 kcal off days without a key or long run.
			</p>
		{:else if data.advice === 'on-track'}
			<p class="small secondary">The scale agrees with the plan. Keep going.</p>
		{/if}
	{:else}
		<p class="small">Log your weight to get daily targets.</p>
	{/if}

	<div class="forms">
		<form method="POST" action="?/weight" use:enhance>
			<label
				>Date <input type="date" name="date" value={data.today} max={data.today} required /></label
			>
			<label>Weight (kg) <input name="kg" inputmode="decimal" required /></label>
			<button>Log weight</button>
		</form>
		<form method="POST" action="?/target" use:enhance={keep}>
			<label>Goal (kg) <input name="target" inputmode="decimal" value={data.target ?? ''} /></label>
			<button>Save goal</button>
		</form>
	</div>
	<p class="small muted">
		Weigh in the morning before eating, 2 or 3 times a week. The page uses your weekly average,
		because a salty meal or a long run easily moves the scale by a kilo.
	</p>
	{#if data.log.length > 1}
		<TrendChart
			points={data.log.map((r) => ({ day: r.date, value: r.value }))}
			format={kg}
			label="Your weigh-ins"
			tableLabel="Weight (kg)"
		/>
	{/if}
</section>

{#if now}
	<section class="card">
		<h2>Today: {now.label.toLowerCase()}{now.km ? `, ${Math.round(now.km)} km` : ''}</h2>
		<div class="figures">
			<div><span class="small secondary">Energy</span><strong>{now.kcal} kcal</strong></div>
			<div><span class="small secondary">Protein</span><strong>{now.protein} g</strong></div>
			<div><span class="small secondary">Carbs</span><strong>{now.carbs} g</strong></div>
			<div><span class="small secondary">Fat</span><strong>{now.fat} g</strong></div>
		</div>
		<p class="small">{WHY[now.type]}</p>
		{#if now.duringRun}<p class="small">
				During the run: <strong>{now.duringRun} of carbs per hour</strong>, from the first half
				hour. Those count toward today’s total.
			</p>{/if}
	</section>

	<section class="card">
		<h2>Next 7 days</h2>
		<div class="scroll">
			<table>
				<thead>
					<tr>
						<th>Day</th><th>Training</th><th class="num">kcal</th><th class="num">Protein</th>
						<th class="num">Carbs</th><th class="num">Fat</th><th class="num">Carbs per hour</th>
					</tr>
				</thead>
				<tbody>
					{#each data.days as d (d.date)}
						<tr>
							<td>{dayLabel(d.date)}</td>
							<td>{d.label}{d.km ? ` · ${Math.round(d.km)} km` : ''}</td>
							<td class="num"><strong>{d.kcal}</strong></td>
							<td class="num">{d.protein} g</td>
							<td class="num">{d.carbs} g</td>
							<td class="num">{d.fat} g</td>
							<td class="num">{d.duringRun ?? '–'}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="small muted">
			Based on your planned runs. Ran more or less? Adjust by about {Math.round(data.kg ?? 0)} kcal per
			km. The deficit halves in the peak phase and stops in the taper.
		</p>
	</section>
{/if}

<section class="card">
	<h2>Your details</h2>
	<p class="small muted">
		{data.profile
			? 'Used to estimate what you burn at rest.'
			: 'Optional. Without these, your resting burn is a rough guess from weight alone.'}
	</p>
	<div class="forms">
		<form method="POST" action="?/profile" use:enhance={keep}>
			<label
				>Height (cm)
				<input
					name="heightCm"
					inputmode="numeric"
					value={data.profile?.heightCm ?? ''}
					required
				/></label
			>
			<label
				>Birth year
				<input
					name="birthYear"
					inputmode="numeric"
					value={data.profile?.birthYear ?? ''}
					required
				/></label
			>
			<label
				>Formula
				<select name="formula" value={data.profile?.formula ?? 'male'}>
					<option value="male">Male</option>
					<option value="female">Female</option>
				</select></label
			>
			<button>Save details</button>
		</form>
	</div>
	{#if form?.profileError}<p class="small error">{form.profileError}</p>{/if}
	<p class="small muted">
		All numbers are estimates, easily 10% off; let the trend on the scale correct them. Constant
		fatigue, poor sleep or getting ill often means you’re eating too little: drop the deficit first.
	</p>
</section>

<style>
	h1 {
		font-size: 1.4rem;
	}
	section {
		margin-bottom: 1rem;
	}
	.figures {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 2rem;
	}
	.figures div {
		display: grid;
	}
	.figures strong {
		font-size: 1.4rem;
		font-weight: 600;
	}
	.forms,
	.forms form {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: flex-end;
	}
	.forms {
		gap: 0.75rem 2rem;
	}
	label {
		display: grid;
		gap: 0.2rem;
		font-size: 0.8rem;
		color: var(--ink-2);
	}
	input:not([type='date']) {
		width: 6.5rem;
	}
	.scroll {
		overflow-x: auto;
	}
	.warn {
		border-left: 3px solid var(--warning);
		padding-left: 0.6rem;
	}
	.error {
		color: var(--critical);
	}
</style>
