import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import { MockAdapter } from "./mock.ts";

const SERVER_ID = "a1f9c3e2-1d4b-4b8a-9c77-0e5d2f6a1b30";

describe("Mock adapter", () => {
	it("serves blueprint pages for app and server scopes", async () => {
		const adapter = new MockAdapter();

		const app = await adapter.getPanelBlueprint("app");
		expect(app.pages.map((page) => page.id)).toEqual(["blueprint-app"]);

		const server = await adapter.getPanelBlueprint("server", SERVER_ID);
		expect(server.pages.map((page) => page.id)).toEqual(["blueprint-server"]);

		await expect(adapter.getPanelBlueprint("server", "missing")).rejects.toThrow();
	});
  it("returns a data URL for file downloads", async () => {
    const adapter = new MockAdapter();
    await adapter.writeFile(SERVER_ID, "/hello.txt", "hello-content");

    const url = await adapter.getFileDownloadUrl(SERVER_ID, "/hello.txt");

    expect(url).toBeTruthy();
    const [meta, encoded] = (url ?? "").split(",", 2);
    expect(meta).toContain("base64");
    expect(Buffer.from(encoded ?? "", "base64").toString("utf8")).toBe("hello-content");
    expect(await adapter.getFileDownloadUrl(SERVER_ID, "/missing.txt")).toBeNull();
  });

  it("prompts for the EULA and accepts it", async () => {
    const adapter = new MockAdapter();
    await adapter.writeFile(SERVER_ID, "/eula.txt", "eula=false\n");

    const prompts = await adapter.getPanelPrompts("server", SERVER_ID, {
      output: "You need to agree to the EULA",
    });

    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toMatchObject({ actionId: "accept", serverId: SERVER_ID });

    const result = await adapter.runPanelAction({
      scope: "server",
      serverId: SERVER_ID,
      promptId: prompts[0]!.id,
      actionId: "accept",
    });

    expect(result).toMatchObject({ message: "EULA accepted. Starting server.", refresh: true });
    expect(await adapter.readFile(SERVER_ID, "/eula.txt")).toContain("eula=true");

    const after = await adapter.getPanelPrompts("server", SERVER_ID, {
      output: "You need to agree to the EULA",
    });
    expect(after).toEqual([]);
  });
});
