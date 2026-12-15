<script lang="ts">
	import type { Snippet } from "svelte";
	import { cn } from "#lib/utils.js";

	let {
		eyebrow,
		title,
		description,
		class: className,
		children
	}: {
		eyebrow?: string;
		title: string;
		description?: string;
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<div class={cn("flex flex-wrap items-start justify-between gap-4", className)}>
	<div>
		{#if eyebrow}
			<p class="text-[10px] font-semibold tracking-[0.2em] text-indigo-300 uppercase">{eyebrow}</p>
		{/if}
		<h1 class={cn("text-xl font-extrabold tracking-tight text-white", eyebrow && "mt-1")}>
			{title}
		</h1>
		{#if description}
			<p class="mt-1 text-sm text-white/50">{description}</p>
		{/if}
	</div>
	{@render children?.()}
</div>
