import { afterEach, describe, expect, it, vi } from "vitest";
import { Calagopus } from "./calagopus.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const schedule = {
  uuid: "sched-1",
  name: "Daily restart",
  enabled: true,
  triggers: [{ type: "cron", schedule: "0 0 4 * * *" }],
  condition: { type: "none" },
  last_run: null,
  last_failure: null,
  created: "2026-01-01T00:00:00.000Z",
};

const steps = [
  {
    uuid: "step-1",
    action: { type: "send_power", ignore_failure: false, action: "restart" },
    order: 1,
    error: null,
    created: "2026-01-01T00:00:00.000Z",
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Calagopus adapter", () => {
  it("advertises schedules, activities, and file management", () => {
    const adapter = new Calagopus("https://panel.example.com", "token");

    expect(adapter.capabilities.schedules).toBe(true);
    expect(adapter.capabilities.activities).toBe(true);
    expect(adapter.capabilities.files.manage).toBe(true);
  });

  it("maps backend schedules and their first step to the SDK shape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.pathname === "/api/client/servers/srv1/schedules") {
          return json({ schedules: { data: [schedule], total: 1 } });
        }
        if (url.pathname === "/api/client/servers/srv1/schedules/sched-1/steps") {
          return json({ schedule_steps: steps });
        }
        return json({ errors: ["Not found"] }, 404);
      }),
    );

    const adapter = new Calagopus("https://panel.example.com", "token");
    const schedules = await adapter.listSchedules("srv1");

    expect(schedules).toEqual([
      {
        id: "sched-1",
        name: "Daily restart",
        cron: "0 4 * * *",
        action: "restart",
        enabled: true,
        lastRun: null,
        nextRun: "",
        actions: ["toggle", "delete"],
      },
    ]);
  });

  it("creates a schedule with a cron trigger and a backup step", async () => {
    const requests: Array<{ method: string; url: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        requests.push({
          method: init?.method ?? "GET",
          url: url.pathname,
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        if (url.pathname === "/api/client/servers/srv1/schedules" && init?.method === "POST") {
          return json({ schedule: { ...schedule, name: "Nightly backup" } });
        }
        if (
          url.pathname === "/api/client/servers/srv1/schedules/sched-1/steps" &&
          init?.method === "POST"
        ) {
          return json({
            schedule_step: {
              uuid: "step-9",
              action: { type: "create_backup" },
              order: 1,
              error: null,
            },
          });
        }
        return json({ errors: ["Not found"] }, 404);
      }),
    );

    const adapter = new Calagopus("https://panel.example.com", "token");
    const result = await adapter.createSchedule("srv1", {
      name: "Nightly backup",
      cron: "30 3 * * *",
      action: "backup run",
      enabled: true,
    });

    expect(result).toMatchObject({ id: "sched-1", name: "Nightly backup", cron: "0 4 * * *", action: "backup run" });
    expect(requests[0]!.body).toEqual({
      name: "Nightly backup",
      enabled: true,
      triggers: [{ type: "cron", schedule: "0 30 3 * * *" }],
      condition: { type: "none" },
    });
    expect(requests[1]!.body).toMatchObject({
      order: 1,
      action: { type: "create_backup", ignore_failure: false, foreground: true, name: null, ignored_files: [] },
    });
  });

  it("maps backend activity to the SDK shape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.pathname === "/api/client/servers/srv1/activity") {
          return json({
            activities: {
              data: [
                {
                  user: { uuid: "user-1", username: "owner" },
                  impersonator: null,
                  event: "server:power.start",
                  ip: "1.2.3.4",
                  data: { action: "start" },
                  api_key: null,
                  is_schedule: false,
                  created: "2026-01-01T00:00:00.000Z",
                },
              ],
              total: 1,
            },
          });
        }
        return json({ errors: ["Not found"] }, 404);
      }),
    );

    const adapter = new Calagopus("https://panel.example.com", "token");
    const activities = await adapter.listActivities("srv1");

    expect(activities).toEqual([
      {
        id: "2026-01-01T00:00:00.000Z:server:power.start:user-1",
        actor: "owner",
        event: "server:power.start",
        detail: JSON.stringify({ action: "start" }),
        ip: "1.2.3.4",
        timestamp: "2026-01-01T00:00:00.000Z",
      },
    ]);
  });
});

describe("Calagopus adapter operations", () => {
  const calls: Array<{ method: string; pathname: string; body: unknown }> = [];

  const stub = (handler: (url: URL, init?: RequestInit) => Response) => {
    calls.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        let body: unknown = null;
        if (init?.body) {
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
        });
        return handler(url, init);
      }),
    );
  };

  it("reinstalls via the install endpoint with default options", async () => {
    stub(() => json({}));
    const adapter = new Calagopus("https://panel.example.com", "token");

    await adapter.reinstallServer("srv1");

    expect(calls).toEqual([
      {
        method: "POST",
        pathname: "/api/client/servers/srv1/settings/install",
        body: { truncate_directory: false, start_on_completion: false },
      },
    ]);
  });

  it("restores backups with truncate_directory", async () => {
    stub(() => json({}));
    const adapter = new Calagopus("https://panel.example.com", "token");

    await adapter.restoreBackup("srv1", "bak1");

    expect(calls[0]).toMatchObject({
      method: "POST",
      pathname: "/api/client/servers/srv1/backups/bak1/restore",
      body: { truncate_directory: false },
    });
  });

  it("aborts a running backup", async () => {
    stub(() => json({}, 202));
    const adapter = new Calagopus("https://panel.example.com", "token");

    await adapter.abortBackup("srv1", "bak1");

    expect(calls[0]).toMatchObject({
      method: "POST",
      pathname: "/api/client/servers/srv1/backups/bak1/abort",
    });
  });

  it("rotates a database password and returns the new one", async () => {
    stub(() => json({ password: "new-secret" }));
    const adapter = new Calagopus("https://panel.example.com", "token");

    await expect(adapter.rotateDatabasePassword("srv1", "db1")).resolves.toBe("new-secret");
    expect(calls[0]).toMatchObject({
      method: "POST",
      pathname: "/api/client/servers/srv1/databases/db1/rotate_password",
    });
  });

  it("chmods files grouped by parent directory", async () => {
    stub(() => json({}));
    const adapter = new Calagopus("https://panel.example.com", "token");

    await adapter.chmodFiles("srv1", ["/home/container/a.txt", "/home/container/sub/b.txt"], "644", false);

    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({
      pathname: "/api/client/servers/srv1/files/chmod",
      body: { files: [{ file: "a.txt", mode: "644", recursive: false }] },
    });
  });

  it("maps resource history points", async () => {
    stub(() =>
      json({
        history: {
          resolution: 60,
          points: [
            {
              start: "2026-01-01T00:00:00Z",
              cpu_average: 12.6,
              memory_average_bytes: 10 * 1024 * 1024,
              disk_bytes: 20 * 1024 * 1024,
            },
          ],
        },
      }),
    );
    const adapter = new Calagopus("https://panel.example.com", "token");

    await expect(adapter.getResourcesHistory("srv1")).resolves.toEqual([
      { time: "2026-01-01T00:00:00Z", cpu: 13, memory: 10, disk: 20 },
    ]);
  });

  it("sends description and settings extras on updateServer", async () => {
    stub((url) => {
      if (url.pathname === "/api/admin/servers/srv1" && !url.search) {
        return json({
          server: {
            uuid: "srv1",
            uuid_short: "srv1",
            name: "Old",
            description: "old",
            is_suspended: false,
            limits: { cpu: 100, memory: 1024, swap: -1, disk: 2048 },
            feature_limits: { databases: 1, allocations: 1 },
          },
        });
      }
      return json({});
    });
    const adapter = new Calagopus("https://panel.example.com", "token");

    await adapter.updateServer("srv1", {
      name: "New",
      description: "shiny",
      autoStart: "never",
      autoKillEnabled: true,
      autoKillSeconds: 45,
      timezone: "Europe/Berlin",
    });

    const patch = calls.find((call) => call.method === "PATCH");
    expect(patch?.body).toMatchObject({ name: "New", description: "shiny" });
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: "PUT",
        pathname: "/api/client/servers/srv1/settings/auto-start",
        body: { behavior: "NEVER" },
      }),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: "PUT",
        pathname: "/api/client/servers/srv1/settings/auto-kill",
        body: { enabled: true, seconds: 45 },
      }),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: "PUT",
        pathname: "/api/client/servers/srv1/settings/timezone",
        body: { timezone: "Europe/Berlin" },
      }),
    );
  });

  it("sends power actions to the client power endpoint", async () => {
    stub(() => json({}));
    const adapter = new Calagopus("https://panel.example.com", "token");

    await adapter.startServer("srv1");
    await adapter.stopServer("srv1");
    await adapter.restartServer("srv1");
    await adapter.killServer("srv1");

    expect(calls.map((call) => call.body)).toEqual([
      { action: "start" },
      { action: "stop" },
      { action: "restart" },
      { action: "kill" },
    ]);
    expect(calls[0]).toMatchObject({
      method: "POST",
      pathname: "/api/client/servers/srv1/power",
    });
  });

  it("reads and writes files through the contents endpoints", async () => {
    stub((url) =>
      url.pathname.endsWith("/files/contents") ? new Response("file-body") : json({}),
    );
    const adapter = new Calagopus("https://panel.example.com", "token");

    await expect(adapter.readFile("srv1", "/home/container/notes.txt")).resolves.toBe("file-body");

    await adapter.writeFile("srv1", "/home/container/notes.txt", "updated");
    const write = calls.find((call) => call.pathname.endsWith("/files/write"));
    expect(write?.method).toBe("POST");
    expect(write?.body).toBe("updated");
  });

  it("returns the client download URL for a server file", async () => {
    stub(() => json({ attributes: { url: "https://files.example.com/x" } }));
    const adapter = new Calagopus("https://panel.example.com", "token");

    await expect(
      adapter.getFileDownloadUrl("srv1", "/home/container/notes.txt"),
    ).resolves.toBe("https://files.example.com/x");
  });

  it("creates backups and maps database listings", async () => {
    stub((url, init) => {
      if (url.pathname === "/api/client/servers/srv1/backups" && init?.method === "POST") {
        return json({
          backup: {
            uuid: "bak-1",
            name: "Daily",
            bytes: 2048,
            is_successful: true,
            completed: "2026-01-02T00:00:00.000Z",
          },
        });
      }
      if (url.pathname === "/api/client/servers/srv1/databases") {
        return json({
          databases: {
            data: [
              {
                uuid: "db-1",
                name: "srv_probe",
                username: "u_probe",
                host: "db.example.com",
                port: 3307,
              },
            ],
            total: 1,
          },
        });
      }
      return json({ errors: ["Not found"] }, 404);
    });
    const adapter = new Calagopus("https://panel.example.com", "token");

    const backup = await adapter.createBackup("srv1", { name: "Daily" });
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

    await expect(adapter.listDatabases("srv1")).resolves.toEqual([
      {
        id: "db-1",
        name: "srv_probe",
        username: "u_probe",
        host: "db.example.com",
        port: 3307,
        actions: ["rotate-password", "delete"],
      },
    ]);
  });

  it("creates a server with node, owner, egg, and allocation on the wire", async () => {
    stub((url, init) => {
      if (url.pathname === "/api/admin/nests") {
        return json({ nests: { data: [{ uuid: "nest-1", name: "Minecraft" }], total: 1 } });
      }
      if (url.pathname === "/api/admin/nests/nest-1/eggs") {
        return json({
          eggs: {
            data: [
              {
                uuid: "egg-1",
                name: "Paper",
                docker_images: { java21: "ghcr.io/pterodactyl/yolks:java_21" },
                startup_commands: { startup: "java -jar server.jar" },
              },
            ],
            total: 1,
          },
        });
      }
      if (url.pathname === "/api/admin/nodes") {
        return json({
          nodes: {
            data: [{ uuid: "node-1", name: "Node A", memory: 8192, disk: 51200 }],
            total: 1,
          },
        });
      }
      if (url.pathname === "/api/admin/nodes/capacities") {
        return json({ allocated: {} });
      }
      if (url.pathname === "/api/admin/nodes/node-1/allocations/available") {
        return json({ allocations: { data: [{ uuid: "alloc-1" }], total: 1 } });
      }
      if (url.pathname === "/api/admin/servers" && init?.method === "POST") {
        return json({
          server: {
            uuid: "srv-new",
            uuid_short: "srvnew",
            name: "Created",
            is_suspended: false,
            limits: { cpu: 100, memory: 1024, swap: -1, disk: 2048 },
            feature_limits: { databases: 1, allocations: 1 },
            uptime: 0,
          },
        });
      }
      return json({ errors: ["Not found"] }, 404);
    });
    const adapter = new Calagopus("https://panel.example.com", "token");

    const server = await adapter.createServer({
      name: "Created",
      cpu: 100,
      ram: 1024,
      disk: 2048,
      software: 0,
      softwareGroup: 0,
      node: "node-1",
      ownerId: "owner-1",
    });

    expect(server).toMatchObject({ id: "srv-new", name: "Created" });

    const create = calls.find(
      (call) => call.method === "POST" && call.pathname === "/api/admin/servers",
    );
    expect(create?.body).toMatchObject({
      node_uuid: "node-1",
      owner_uuid: "owner-1",
      egg_uuid: "egg-1",
      allocation_uuid: "alloc-1",
      name: "Created",
      start_on_completion: true,
      limits: { cpu: 100, memory: 1024, disk: 2048 },
    });
  });
});
