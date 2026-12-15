<script lang="ts">
	import { cn, type WithElementRef } from "#lib/utils.js";
	import type { HTMLSelectAttributes } from "svelte/elements";
	import type { Snippet } from "svelte";

	type Props = WithElementRef<HTMLSelectAttributes> & {
		children?: Snippet;
	};

	let {
		ref = $bindable(null),
		value = $bindable(),
		class: className,
		children,
		"data-slot": dataSlot = "select",
		...restProps
	}: Props = $props();
</script>

<select
	bind:this={ref}
	data-slot={dataSlot}
	class={cn(
		"w-full border border-white/10 bg-[#121212] px-3 py-2 text-sm text-white transition focus:border-indigo-500/60 focus:outline-none aria-invalid:border-red-500/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
		className
	)}
	bind:value
	{...restProps}
>
	{@render children?.()}
</select>
