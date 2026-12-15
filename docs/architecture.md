# Architecture

Neoactyl is a SvelteKit application with a single long-lived Node/Bun process. This document is a map of the moving parts; it is not an exhaustive API reference.

## Stack

| Layer          | Technology                                                        |
| -------------- | ----------------------------------------------------------------- |
| Framework      | SvelteKit 3 with Svelte 5 runes                                   |
| Language       | TypeScript                                                        |
| Build tool     | Vite                                                              |
| Styling        | Tailwind CSS, shadcn-svelte, bits-ui, Tabler icons                |
| Database       | SQLite/libSQL through Drizzle ORM                                 |
| Authentication | Better Auth (email/password and optional Discord OAuth)           |
| Payments       | Stripe checkout and webhooks for credit top-ups                   |
| Integrations   | discord.js for the invite bot; `ws` for the AFK WebSocket gateway |
| Runtime        | Bun in development and production, `@sveltejs/adapter-node` output |

## Request flow

Most requests go through `src/hooks.server.ts`:

1. Apply a rate limiter to sensitive endpoints.
2. Ensure the operational schema exists and load cached settings.
3. Resolve the Better Auth session and attach the user to `event.locals`.
4. Delegate to SvelteKit, then add security headers and record timing metrics.

One-time server initialization (`initializeServer`) runs from `server.ts` in
production and from the lifecycle Vite plugin in development. It is not tied to
the first web request.

Unexpected errors are captured by `handleError`, stored in the error log, and shown to the user with a reference ID. Activity and error logs are retained for 30 days; expired rows are pruned by the background worker, and administrators can clear all logs from the admin logs page.

## Routes

| Route group        | Purpose                                                                 |
| ------------------ | ----------------------------------------------------------------------- |
| `/setup`           | One-time first administrator and adapter setup                          |
| `/auth/*`          | Login, registration, and logout                                          |
| `/dashboard`       | User overview                                                            |
| `/server/*`        | Server console, files, backups, schedules, databases, and settings      |
| `/storefront`      | Purchase server plans and other items with credits                       |
| `/credits`         | Balance and top-ups                                                      |
| `/afk`             | Earn credits by staying active                                           |
| `/rewards`, `/j4r` | Reward tasks and Discord join-for-reward flows                          |
| `/invite`          | Discord invite rewards                                                   |
| `/admin/*`         | Server, user, storefront, economy, software, node, log, and settings UI |
| `/api/adapter`     | Authenticated RPC endpoint that exposes the selected adapter             |
| `/api/auth/*`      | Better Auth and Stripe webhook endpoints                                |
| `/api/afk/*`       | AFK session setup and internal gateway ingest                            |

Server-only modules live under `src/lib/server` and are imported with the `#lib/*` alias. Browser code talks to the adapter through `src/lib/adapter/client.ts`, which posts method calls to `/api/adapter`; the server validates the session and dispatches to the adapter.

## Adapter layer

The adapter layer is the boundary between the panel and a game hosting backend. Three similarly named directories have distinct roles:

- `src/lib/adapter/` — the browser-safe contract: `sdk.ts` types/capabilities/error codes and the `client.ts` RPC client. No server secrets or implementations live here.
- `src/lib/server/panel/` — server-only implementations: the abstract `Adapter` base, the Calagopus/Pterodactyl/Mock backends, the guarded selection wrapper, and addon discovery.
- `src/lib/panel/` — browser UI components that render adapter-driven pages and prompts (blueprint forms, prompt host). Presentation only; no backend logic.

- `src/lib/adapter/sdk.ts` defines the contract types and capabilities; `src/lib/server/panel/base.ts` holds the abstract `Adapter` implementation (authenticated requests, error mapping, shared sequences such as the Minecraft EULA prompt/accept flow) that real adapters extend. Normalized types include `Server`, `Node`, `Backup`, and `Schedule`.
- `src/lib/adapter/client.ts` is the typed browser client used by Svelte components.
- `src/lib/server/panel/guarded-adapter.ts` selects and caches an adapter from panel settings. It also wraps calls with error normalization, activity logging, and per-user ownership checks. Adapters that cannot link panel accounts use the `server_ownership` table so server ids stay bound to Neoactyl users.
- `src/lib/server/panel/calagopus.ts`, `pterodactyl.ts`, and `mock.ts` are the current implementations (one file per backend; shared logic lives in the base class, and a backend file is split by capability only when that area is next reworked).

Adapters declare capabilities so the UI can hide unsupported features. Required methods throw `AdapterError` with a normalized code (`UNAUTHORIZED`, `NOT_FOUND`, `VALIDATION`, `NETWORK`, `UNSUPPORTED`, and so on), which the server logs and the UI can display safely.

See [Adapters](adapters.md) for implementation details.

## Discord

All Discord API interaction is owned by `src/lib/server/discord/`:

- `bot.ts` — the embedded gateway bot (sharding, invite/boost event tracking).
- `commands.ts` — slash commands.
- `membership.ts` — linked-account OAuth membership sync and join-for-reward (J4R) claims, including the `DiscordError` codes routes translate.

`src/lib/server/rewards/` owns only payout rules and computation (invite counting, boost reward amounts, reward configuration); it contains no Discord API calls. Membership sync reads reward configuration from `rewards/config.ts` and pays through the billing module.

## Economy ownership

Credit movement has one ledger and several earning sources. Placement follows this table:

| Concern | Owner |
| --- | --- |
| Credit ledger (balances, transactions, idempotent references) | `billing/credits.ts` |
| Server renewals, suspension, deletion | `billing/billing.ts` |
| Stripe top-ups and checkout fulfillment | `billing/topup.ts` |
| Referral codes and rewards | `billing/referrals.ts` |
| Earn tasks, vouchers, gifts | `rewards/earn.ts` |
| Linkvertise attempt verification | `rewards/linkvertise.ts` |
| Ad slots and rewarded ad frames | `rewards/ads.ts` |
| Discord invite and boost payouts | `rewards/invites.ts`, `rewards/boosts.ts` |
| AFK (active-time) earning | `afk/` |

Earning mechanisms live in `rewards/` (or `afk/`); they pay into the ledger through `billing/credits.ts` and never maintain balances themselves. `billing/` owns money movement and pricing only.

## Data layer

The database is accessed with Drizzle ORM over libSQL. There are two schema sources:

- `src/lib/server/db/auth.schema.ts` is generated by the Better Auth CLI.
- `src/lib/server/db/schema.ts` and the files it re-exports define the panel's own tables.

`src/lib/server/db/bootstrap.ts` creates many operational tables with `CREATE TABLE IF NOT EXISTS` and performs small additive migrations at startup. This lets new features work on older databases without a manual migration step. Larger or destructive changes belong in Drizzle migration files under `drizzle/`.

`src/lib/server/config/settings.ts` stores configuration in a key/value table with defaults and an in-memory cache. Secrets such as panel tokens are encrypted before storage.

## Background work

`src/lib/server/lifecycle.ts` starts background work when the process starts:
`server.ts` calls it in production and the lifecycle Vite plugin calls it for
the dev server.

- **Renewals** run roughly every minute. Renewals may suspend or delete servers according to the configured interval and grace period.
- **Discord bot** starts in the web process when `DISCORD_EMBED_BOT` is enabled. It can instead run separately with `bun run bot`.
- **AFK gateway** is attached to the same HTTP server as the app. `server.ts` imports the adapter-node build and attaches the WebSocket server, so the AFK socket shares the app's port, process, and TLS termination.

Because of the AFK gateway and background timers, production runs a single Node process rather than a serverless platform. Scale vertically, or run separate instances with a shared external database only if you understand how the timers and Discord shards interact.

## Frontend structure

- `src/lib/components/ui` contains shadcn-svelte primitives.
- `src/lib/components/app` and `src/lib/components/admin` contain panel-specific UI.
- `src/lib/panel` contains shared panel runtime pieces: blueprint rendering, prompts, feedback, and state.
- Svelte 5 runes are enabled for project files in `vite.config.ts`.

## Security boundaries

- Never import `src/lib/server` code into client components.
- API tokens and integration secrets stay in the database or environment, never in the client bundle.
- The adapter RPC endpoint requires an authenticated session and applies rate limits.
- Server operations for adapters that support panel accounts are scoped to the linked panel user.
- Responses include CSP, HSTS (on HTTPS origins), and other security headers from `hooks.server.ts`.
