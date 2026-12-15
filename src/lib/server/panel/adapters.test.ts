import { describe, expect, it } from "vitest";
import {
	DEFAULT_PANEL_ADAPTER,
	PANEL_ADAPTERS,
	PANEL_ADAPTER_IDS,
	findPanelAdapter
} from "#lib/adapter/registry.ts";
import { createPanelAdapter } from "#lib/server/panel/create-panel-adapter.ts";
import { MockAdapter } from "#lib/server/panel/mock.ts";
import { Calagopus } from "#lib/server/panel/calagopus.ts";
import { Pterodactyl } from "#lib/server/panel/pterodactyl.ts";

describe("panel adapter registry", () => {
	it("lists mock, calagopus, and pterodactyl with credential requirements", () => {
		expect(PANEL_ADAPTER_IDS).toEqual(["mock", "calagopus", "pterodactyl"]);
		expect(DEFAULT_PANEL_ADAPTER).toBe("mock");

		const byId = Object.fromEntries(PANEL_ADAPTERS.map((adapter) => [adapter.id, adapter]));
		expect(byId.mock).toMatchObject({ requiresUrl: false, requiresToken: false });
		expect(byId.calagopus).toMatchObject({ requiresUrl: true, requiresToken: true, requiresClientToken: false });
		expect(byId.pterodactyl).toMatchObject({ requiresUrl: true, requiresToken: true, requiresClientToken: true });
	});

	it("finds definitions by exact id and returns undefined otherwise", () => {
		expect(findPanelAdapter("calagopus")?.label).toBe("Calagopus");
		expect(findPanelAdapter("CALAGOPUS")).toBeUndefined();
		expect(findPanelAdapter("unknown")).toBeUndefined();
	});

	it("creates the matching adapter class per id", () => {
		const config = { url: "https://panel.example.com", token: "tok", clientToken: "ctok" };
		expect(createPanelAdapter("mock", config)).toBeInstanceOf(MockAdapter);
		expect(createPanelAdapter("calagopus", config)).toBeInstanceOf(Calagopus);
		expect(createPanelAdapter("pterodactyl", config)).toBeInstanceOf(Pterodactyl);
	});
});
