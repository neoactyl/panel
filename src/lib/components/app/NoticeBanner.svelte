<script lang="ts">
	import type { Snippet } from "svelte";
	import { cn } from "#lib/utils.js";

	let {
		tone = "info",
		class: className,
		children
	}: {
		tone?: "error" | "success" | "warning" | "info";
		class?: string;
		children?: Snippet;
	} = $props();

	const tones = {
		error: "border-red-500/30 bg-red-500/10 text-red-200",
		success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200",
		warning: "border-amber-500/30 bg-amber-500/10 text-amber-200",
		info: "border-white/10 bg-white/5 text-white/70"
	};
</script>

<div
	class={cn("border px-3 py-2 text-sm", tones[tone], className)}
	role={tone === "error" ? "alert" : "status"}
>
	{@render children?.()}
</div>
