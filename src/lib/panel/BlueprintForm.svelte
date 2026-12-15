<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import type { PanelField } from '#lib/adapter/sdk.ts';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Select } from '#lib/components/ui/select/index.js';
	import { Label } from '#lib/components/ui/label/index.js';

	let {
		actionId,
		fields,
		submitLabel = 'Save',
		busy = false,
		onsubmit
	}: {
		actionId: string;
		fields: PanelField[];
		submitLabel?: string;
		busy?: boolean;
		onsubmit: (values: Record<string, string | number | boolean>) => void;
	} = $props();

	const defaults = () =>
		Object.fromEntries(
			fields.map((field) => [
				field.name,
				field.type === 'checkbox'
					? Boolean(field.value)
					: (field.value ??
						(field.type === 'select'
							? (field.options?.[0]?.value ?? '')
							: field.type === 'number'
								? 0
								: ''))
			])
		) as Record<string, string | number | boolean>;

	let values = $state<Record<string, string | number | boolean>>(defaults());
	let lastKey = '';

	$effect(() => {
		const key = `${actionId}:${JSON.stringify(fields)}`;

		if (key !== lastKey) {
			lastKey = key;
			values = defaults();
		}
	});

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		onsubmit(values);
	};
</script>

<form class="space-y-3" onsubmit={submit}>
	{#each fields as field (field.name)}
		<div class="block space-y-1.5">
			<Label class="text-white/50">
				{field.label}
			</Label>

			{#if field.type === 'textarea'}
				<Textarea
					class="h-24"
					name={field.name}
					placeholder={field.placeholder}
					required={field.required}
					value={String(values[field.name] ?? '')}
					oninput={(event) => (values[field.name] = event.currentTarget.value)}
				/>
			{:else if field.type === 'select'}
				<Select
					name={field.name}
					required={field.required}
					value={String(values[field.name] ?? '')}
					onchange={(event) => (values[field.name] = event.currentTarget.value)}
				>
					{#each field.options ?? [] as option (option.value)}
						<option value={option.value}>{option.label}</option>
					{/each}
				</Select>
			{:else if field.type === 'checkbox'}
				<span class="flex items-center gap-2 border border-white/10 bg-[#121212] px-3 py-2">
					<Input
						type="checkbox"
						name={field.name}
						checked={Boolean(values[field.name])}
						onchange={(event) => (values[field.name] = event.currentTarget.checked)}
						class="size-3.5 accent-indigo-500 border-0 bg-transparent p-0"
					/>
					<span class="text-sm text-white/70">{field.placeholder ?? field.label}</span>
				</span>
			{:else}
				<Input
					type={field.type}
					name={field.name}
					placeholder={field.placeholder}
					required={field.required}
					value={String(values[field.name] ?? '')}
					oninput={(event) =>
						(values[field.name] =
							field.type === 'number'
								? Number(event.currentTarget.value)
								: event.currentTarget.value)}
				/>
			{/if}

			{#if field.help}
				<span class="block text-[11px] text-white/35">{field.help}</span>
			{/if}
		</div>
	{/each}

	<Button type="submit" disabled={busy} class="bg-indigo-500 text-white hover:bg-indigo-400">
		{busy ? 'Working...' : submitLabel}
	</Button>
</form>
