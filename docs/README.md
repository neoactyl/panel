# Neoactyl documentation

This directory contains the practical documentation for running, configuring, and extending Neoactyl.

| Document                             | What it covers                                                        |
| ------------------------------------ | --------------------------------------------------------------------- |
| [Getting started](getting-started.md) | Local setup, first-run configuration, and common commands             |
| [Configuration](configuration.md)     | Environment variables, panel settings, and secrets                    |
| [Architecture](architecture.md)       | How the app is put together and how a request flows through it        |
| [Adapters](adapters.md)               | The backend contract, available adapters, and how to add a new one    |
| [Deployment](deployment.md)           | Docker Compose, reverse proxies, backups, and upgrades                |

For contribution guidelines, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## Keeping the website in sync

These files are the canonical copy. The website republishes them from its own
`docs/` directory (`website/src/lib/docs.ts` imports them with `?raw`), so
edit the docs here and then copy them over with:

```bash
bun run docs:sync          # panel/docs -> ../website/docs
bun run docs:sync:check    # fail if the two copies differ
```

Do not edit the website's copies directly; the next sync would overwrite them.
