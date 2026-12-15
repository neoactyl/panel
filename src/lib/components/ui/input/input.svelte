<script lang="ts">
	import { cn, type WithElementRef } from "#lib/utils.js";
	import type { HTMLInputAttributes, HTMLInputTypeAttribute } from "svelte/elements";

	type InputType = Exclude<HTMLInputTypeAttribute, "file">;

	type Props = WithElementRef<
		Omit<HTMLInputAttributes, "type"> &
			({ type: "file"; files?: FileList } | { type?: InputType; files?: undefined })
	>;

	let {
		ref = $bindable(null),
		value = $bindable(),
		checked = $bindable(),
		type,
		files = $bindable(),
		class: className,
		"data-slot": dataSlot = "input",
		...restProps
	}: Props = $props();
</script>

{#if type === "file"}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={cn(
			"w-full border border-white/10 bg-[#121212] px-3 py-2 text-sm text-white placeholder:text-white/25 transition focus:border-indigo-500/60 focus:outline-none aria-invalid:border-red-500/50 file:h-7 file:text-sm file:font-medium file:inline-flex file:border-0 file:bg-transparent file:text-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
			className
		)}
		type="file"
		bind:files
		bind:value
		{...restProps}
	/>
{:else if type === "checkbox"}
	<!-- bind:value is invalid for checkboxes (Svelte throws in dev and the
	     value gets clobbered to "" in prod, so a checked box submits an
	     empty string). Bind checked instead and forward value as a plain
	     attribute so the default "on" survives when none is given. -->
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={cn(
			"w-full border border-white/10 bg-[#121212] px-3 py-2 text-sm text-white placeholder:text-white/25 transition focus:border-indigo-500/60 focus:outline-none aria-invalid:border-red-500/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
			className
		)}
		type="checkbox"
		value={value}
		bind:checked
		{...restProps}
	/>
{:else}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={cn(
			"w-full border border-white/10 bg-[#121212] px-3 py-2 text-sm text-white placeholder:text-white/25 transition focus:border-indigo-500/60 focus:outline-none aria-invalid:border-red-500/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
			className
		)}
		{type}
		bind:value
		{...restProps}
	/>
{/if}
