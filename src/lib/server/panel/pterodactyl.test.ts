import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdapterError } from "#lib/adapter/sdk.ts";
import { Pterodactyl } from "./pterodactyl.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const serverAttributes = {
  id: 7,
  uuid: "uuid-7",
  identifier: "abc12345",
  name: "Test Server",
  description: "A test server",
  status: null,
  suspended: false,
  user: 3,
  node: 2,
  allocation: 11,
  limits: { memory: 512, disk: 1024, cpu: 50, swap: 0, io: 500 },
  feature_limits: { databases: 1, allocations: 2, backups: 2 },
  container: { image: "ghcr.io/pterodactyl/yolks:java_21" },
  relationships: {
    user: {
      attributes: { id: 3, uuid: "uuid-user", username: "owner", email: "o@e.com" },
    },
    node: { attributes: { id: 2, name: "Node A" } },
    allocations: {
      data: [
        { attributes: { id: 11, ip: "10.0.0.1", port: 25565 } },
        { attributes: { id: 12, ip: "10.0.0.1", port: 25566 } },
      ],
    },
  },
};

const route = (
  url: URL,
  handlers: Record<string, () => Response>,
): Response => {
  const handler = handlers[url.pathname];
  if (handler) return handler();
  return json({ errors: [{ detail: "Not found" }] }, 404);
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Pterodactyl adapter", () => {
  it("normalizes server lists and merges client resource usage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return route(url, {
          "/api/application/servers": () =>
            json({
              data: [{ attributes: serverAttributes }],
              meta: { pagination: { total_pages: 1 } },
            }),
          "/api/client/servers": () =>
            json({
              data: [
                {
                  attributes: {
                    identifier: "abc12345",
                    uuid: "uuid-7",
                    internal_id: 7,
                    name: "Test Server",
                    status: "running",
                    is_suspended: false,
                    limits: { memory: 512, disk: 1024, cpu: 50 },
                  },
                },
              ],
              meta: { pagination: { total_pages: 1 } },
            }),
          "/api/client/servers/abc12345/resources": () =>
            json({
              attributes: {
                current_state: "running",
                is_suspended: false,
                resources: {
                  memory_bytes: 1024 * 1024,
                  cpu_absolute: 12.4,
                  disk_bytes: 2 * 1024 * 1024,
                  uptime: 99,
                },
              },
            }),
        });
      }),
    );

    const adapter = new Pterodactyl(
      "https://panel.example.com",
      "ptla_application",
      "ptlc_client",
    );

    const [server] = await adapter.getServers();

    expect(server).toMatchObject({
      id: "7",
      identifier: "abc12345",
      name: "Test Server",
      node: "Node A",
      state: "running",
      ownerId: "uuid-user",
      cpu: { used: 12, limit: 50 },
      memory: { used: 1, limit: 512 },
      disk: { used: 2, limit: 1024 },
    });
  });

  it("maps Pterodactyl error responses to AdapterError codes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json(
          { errors: [{ code: "NotFoundHttpException", detail: "Server not found" }] },
          404,
        ),
      ),
    );

    const adapter = new Pterodactyl(
      "https://panel.example.com",
      "ptla_application",
    );

    await expect(adapter.getServer("123")).rejects.toMatchObject({
      name: "AdapterError",
      code: "NOT_FOUND",
      statusCode: 404,
      message: "Server not found",
    } satisfies Partial<AdapterError>);
  });

  it("only advertises client features when a client token is configured", () => {
    const withoutClient = new Pterodactyl("https://panel.example.com", "ptla_x");
    const withClient = new Pterodactyl(
      "https://panel.example.com",
      "ptla_x",
      "ptlc_y",
    );

    expect(withoutClient.capabilities.servers.power).toBe(false);
    expect(withoutClient.capabilities.files.read).toBe(false);
    expect(withoutClient.capabilities.files.manage).toBe(false);
    expect(withoutClient.capabilities.console.history).toBe(false);
    expect(withClient.capabilities.servers.power).toBe(true);
    expect(withClient.capabilities.files.read).toBe(true);
    expect(withClient.capabilities.files.manage).toBe(true);
    expect(withClient.capabilities.console.history).toBe(true);
  });

  it("collects console history over a short-lived websocket", async () => {
    const wss = new WebSocketServer({ port: 0 });
    const port = (wss.address() as AddressInfo).port;

    wss.on("connection", (socket) => {
      socket.on("message", (raw) => {
        const message = JSON.parse(String(raw)) as { event?: string };
        if (message.event === "auth") {
          socket.send(JSON.stringify({ event: "auth success", args: [] }));
        }
        if (message.event === "send logs") {
          socket.send(
            JSON.stringify({
              event: "console output",
              args: [
                "[12:00:01] [Server/INFO]: Server started\n[12:00:02] [Server/WARN]: Low memory\n",
              ],
            }),
          );
          socket.send(JSON.stringify({ event: "stats", args: ["{}"] }));
        }
      });
    });

    try {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) => {
          const url = new URL(String(input));
          return route(url, {
            "/api/application/servers": () =>
              json({
                data: [{ attributes: serverAttributes }],
                meta: { pagination: { total_pages: 1 } },
              }),
            "/api/client/servers/abc12345/websocket": () =>
              json({
                data: { socket: `ws://127.0.0.1:${port}`, token: "ws-token" },
              }),
          });
        }),
      );

      const adapter = new Pterodactyl(
        "https://panel.example.com",
        "ptla_application",
        "ptlc_client",
      );

      await adapter.getServers();
      const lines = await adapter.getConsole("7");

      expect(lines).toEqual([
        { time: "12:00:01", level: "INFO", text: "[Server/INFO]: Server started" },
        { time: "12:00:02", level: "WARN", text: "[Server/WARN]: Low memory" },
      ]);
    } finally {
      for (const client of wss.clients) client.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    }
  });
 });

describe("Pterodactyl adapter operations", () => {
  const calls: Array<{
    method: string;
    pathname: string;
    body: unknown;
    contentType: string | null;
  }> = [];

  const stub = (handler: (url: URL, init?: RequestInit) => Response) => {
    calls.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        let body: unknown = null;
        if (init?.body !== undefined && init?.body !== null) {
          const raw = String(init.body);
          try {
            body = JSON.parse(raw);
          } catch {
            body = raw;
          }
        }
        calls.push({
          method: init?.method ?? "GET",
          pathname: url.pathname,
          body,
          contentType: new Headers(init?.headers).get("content-type"),
        });
        return handler(url, init);
      }),
    );
  };

  const resolveStub = (url: URL, init?: RequestInit) => {
    if (url.pathname === "/api/application/servers/7") {
      return json({ attributes: serverAttributes });
    }
    return json({ errors: [{ detail: "Not found" }] }, 404);
  };

  const adapter = () =>
    new Pterodactyl("https://panel.example.com", "ptla_application", "ptlc_client");

  it("sends power actions to the client power endpoint", async () => {
    stub((url, init) =>
      url.pathname.endsWith("/power") ? json({}) : resolveStub(url, init),
    );

    await adapter().startServer("7");
    await adapter().stopServer("7");
    await adapter().restartServer("7");
    await adapter().killServer("7");

    const power = calls.filter((call) => call.pathname.endsWith("/power"));
    expect(power.map((call) => call.body)).toEqual([
      { signal: "start" },
      { signal: "stop" },
      { signal: "restart" },
      { signal: "kill" },
    ]);
    expect(power[0]?.pathname).toBe("/api/client/servers/abc12345/power");
  });

  it("reads and writes files through the client contents endpoints", async () => {
    stub((url, init) => {
      if (url.pathname.endsWith("/files/contents")) return new Response("file-body");
      if (url.pathname.endsWith("/files/write")) return new Response(null, { status: 204 });
      return resolveStub(url, init);
    });

    await expect(adapter().readFile("7", "/home/container/notes.txt")).resolves.toBe("file-body");
    await adapter().writeFile("7", "/home/container/notes.txt", "updated");

    const write = calls.find((call) => call.pathname.endsWith("/files/write"));
    expect(write?.method).toBe("POST");
    expect(write?.body).toBe("updated");
  });

  it("returns the client download URL for a server file", async () => {
    stub((url, init) =>
      url.pathname.endsWith("/files/download")
        ? json({ attributes: { url: "https://files.example.com/x" } })
        : resolveStub(url, init),
    );

    await expect(
      adapter().getFileDownloadUrl("7", "/home/container/notes.txt"),
    ).resolves.toBe("https://files.example.com/x");
  });

  it("creates backups and restores them without truncation", async () => {
    stub((url, init) => {
      if (url.pathname === "/api/client/servers/abc12345/backups" && init?.method === "POST") {
        return json({
          attributes: {
            uuid: "bak-1",
            name: "Daily",
            bytes: 2048,
            is_successful: true,
            completed_at: "2026-01-02T00:00:00.000Z",
            created_at: "2026-01-02T00:00:00.000Z",
          },
        });
      }
      if (url.pathname.endsWith("/restore")) return json({});
      return resolveStub(url, init);
    });

    const backup = await adapter().createBackup("7", { name: "Daily" });
    expect(backup).toMatchObject({
      id: "bak-1",
      name: "Daily",
      size: 2048,
      status: "completed",
      actions: ["download", "restore", "delete"],
    });
    const create = calls.find(
      (call) => call.method === "POST" && call.pathname.endsWith("/backups"),
    );
    expect(create?.body).toMatchObject({ name: "Daily", ignored_files: [] });

    await adapter().restoreBackup("7", "bak-1");
    const restore = calls.find((call) => call.pathname.endsWith("/restore"));
    expect(restore?.method).toBe("POST");
    expect(restore?.body).toEqual({ truncate: false });
  });

  it("lists databases with host and port mapped", async () => {
    stub((url, init) =>
      url.pathname.endsWith("/databases")
        ? json({
            data: [
              {
                attributes: {
                  id: 5,
                  name: "srv_probe",
                  username: "u_probe",
                  host: { address: "db.example.com", port: 3307 },
                },
              },
            ],
            meta: { pagination: { total_pages: 1 } },
          })
        : resolveStub(url, init),
    );

    await expect(adapter().listDatabases("7")).resolves.toEqual([
      {
        id: "5",
        name: "srv_probe",
        username: "u_probe",
        host: "db.example.com",
        port: 3307,
        actions: ["rotate-password", "delete"],
      },
    ]);
  });

  it("creates a server with limits, allocation, and egg on the wire", async () => {
    const createdAttributes = { ...serverAttributes, id: 9, identifier: "new12345", name: "Created" };
    stub((url, init) => {
      if (url.pathname === "/api/application/nests") {
        return json({
          data: [{ attributes: { id: 1, uuid: "nest-1", name: "Minecraft" } }],
          meta: { pagination: { total_pages: 1 } },
        });
      }
      if (url.pathname === "/api/application/nests/1/eggs") {
        return json({
          data: [
            {
              attributes: {
                id: 10,
                uuid: "egg-1",
                name: "Paper",
                docker_images: { java21: "ghcr.io/pterodactyl/yolks:java_21" },
                startup: "java -jar server.jar",
              },
            },
          ],
          meta: { pagination: { total_pages: 1 } },
        });
      }
      if (url.pathname === "/api/application/nodes") {
        return json({
          data: [
            {
              attributes: {
                id: 2,
                uuid: "node-uuid",
                name: "Node A",
                memory: 8192,
                disk: 51200,
                maintenance_mode: false,
              },
            },
          ],
          meta: { pagination: { total_pages: 1 } },
        });
      }
      if (url.pathname === "/api/application/servers" && init?.method !== "POST") {
        return json({ data: [], meta: { pagination: { total_pages: 1 } } });
      }
      if (url.pathname === "/api/application/nodes/2/allocations") {
        return json({
          data: [{ attributes: { id: 21, ip: "10.0.0.1", port: 25565, assigned: false } }],
          meta: { pagination: { total_pages: 1 } },
        });
      }
      if (url.pathname === "/api/application/users") {
        return json({
          data: [
            {
              attributes: {
                id: 3,
                uuid: "uuid-user",
                username: "owner",
                email: "o@e.com",
                root_admin: true,
              },
            },
          ],
          meta: { pagination: { total_pages: 1 } },
        });
      }
      if (url.pathname === "/api/application/servers" && init?.method === "POST") {
        return json({ attributes: createdAttributes });
      }
      if (url.pathname === "/api/application/servers/9") {
        return json({ attributes: createdAttributes });
      }
      if (url.pathname === "/api/client/servers/new12345/resources") {
        return json({
          attributes: {
            current_state: "offline",
            is_suspended: false,
            resources: { memory_bytes: 0, cpu_absolute: 0, disk_bytes: 0, uptime: 0 },
          },
        });
      }
      return json({ errors: [{ detail: "Not found" }] }, 404);
    });

    const server = await adapter().createServer({
      name: "Created",
      cpu: 100,
      ram: 1024,
      disk: 2048,
      software: 0,
      softwareGroup: 0,
      node: "2",
    });

    expect(server).toMatchObject({ id: "9", identifier: "new12345", name: "Created" });

    const create = calls.find(
      (call) => call.method === "POST" && call.pathname === "/api/application/servers",
    );
    expect(create?.body).toMatchObject({
      name: "Created",
      user: 3,
      egg: 10,
      docker_image: "ghcr.io/pterodactyl/yolks:java_21",
      startup: "java -jar server.jar",
      limits: { memory: 1024, disk: 2048, cpu: 100 },
      feature_limits: { databases: 0, allocations: 1, backups: 2 },
      allocation: { default: 21, additional: [] },
      start_on_completion: true,
    });
  });

  it("rejects typed requests that unexpectedly return 204", async () => {
    stub((url, init) =>
      url.pathname === "/api/application/servers/7"
        ? new Response(null, { status: 204 })
        : resolveStub(url, init),
    );

    await expect(adapter().getServer("7")).rejects.toMatchObject({
      name: "AdapterError",
      code: "UNKNOWN",
      statusCode: 204,
    });
  });

  it("accepts 204 responses on void power actions", async () => {
    stub((url, init) => {
      if (url.pathname.endsWith("/power")) return new Response(null, { status: 204 });
      return resolveStub(url, init);
    });

    await expect(adapter().startServer("7")).resolves.toBeUndefined();
  });
});
