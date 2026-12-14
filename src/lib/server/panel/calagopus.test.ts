import { afterEach, describe, expect, it, vi } from "vitest";
import { Calagopus } from "./calagopus.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const schedule = {
  id: 5,
  name: "Daily restart",
  cron: { minute: "0", hour: "4", day_of_month: "*", month: "*", day_of_week: "*" },
  is_active: true,
  last_run_at: null,
  next_run_at: "2026-01-01T04:00:00.000Z",
  relationships: {
    tasks: {
      data: [{ attributes: { action: "power", payload: "restart", sequence_id: 1 } }],
    },
  },
};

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

  it("maps backend schedules to the SDK shape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.pathname === "/api/client/servers/srv1/schedules") {
          return json({ schedules: { data: [schedule], total: 1 } });
        }
        return json({ errors: ["Not found"] }, 404);
      }),
    );

    const adapter = new Calagopus("https://panel.example.com", "token");
    const schedules = await adapter.listSchedules("srv1");

    expect(schedules).toEqual([
      {
        id: "5",
        name: "Daily restart",
        cron: "0 4 * * *",
        action: "restart",
        enabled: true,
        lastRun: null,
        nextRun: "2026-01-01T04:00:00.000Z",
        actions: ["toggle", "delete"],
      },
    ]);
  });

  it("creates a schedule and resolves it from the list", async () => {
    const created = {
      ...schedule,
      id: 6,
      name: "Nightly backup",
      cron: { minute: "30", hour: "3", day_of_month: "*", month: "*", day_of_week: "*" },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        if (url.pathname === "/api/client/servers/srv1/schedules" && init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          expect(body).toMatchObject({
            name: "Nightly backup",
            is_active: true,
            cron: { minute: "30", hour: "3", day_of_month: "*", month: "*", day_of_week: "*" },
            tasks: [{ action: "backup", payload: "", sequence_id: 1 }],
          });
          return json({ schedule: created });
        }
        if (url.pathname === "/api/client/servers/srv1/schedules") {
          return json({ schedules: { data: [created], total: 1 } });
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

    expect(result).toMatchObject({ id: "6", name: "Nightly backup", cron: "30 3 * * *" });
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
                  id: 9,
                  event: "server:power.start",
                  description: "Server started",
                  ip_address: "1.2.3.4",
                  timestamp: "2026-01-01T00:00:00.000Z",
                  relationships: { actor: { attributes: { username: "owner" } } },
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
        id: "9",
        actor: "owner",
        event: "server:power.start",
        detail: "Server started",
        ip: "1.2.3.4",
        timestamp: "2026-01-01T00:00:00.000Z",
      },
    ]);
  });
});
