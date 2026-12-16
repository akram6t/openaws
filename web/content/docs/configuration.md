---
title: Configuration
description: Environment variables for the console and LocalStack.
---
# Configuration

OpenAWS is configured with environment variables, set in `docker-compose.yml` or in `localstack-console/.env.local` for dev mode.

## Console

| Variable | Default | Purpose |
|---|---|---|
| `LOCALSTACK_ENDPOINT` | `http://localhost:4566` | Default endpoint for new profiles, the address the browser shows |
| `LOCALSTACK_INTERNAL_ENDPOINT` | not set | Inside Docker, requests to `localhost:4566` are rewritten to this, for example `http://localstack:4566` |
| `LOCALSTACK_LOCK_ENDPOINT` | not set | Pins every call to one endpoint, ignores the profile endpoint, and disables restart and reset. Set it before exposing the console publicly |

## LocalStack

| Variable | Purpose |
|---|---|
| `LOCALSTACK_IMAGE` | Docker image to run. Defaults to `localstack/localstack:4.14.0`, the last release that needs no account |
| `LOCALSTACK_AUTH_TOKEN` | Required for `localstack/localstack:latest` (2026.03 and newer). Also unlocks Pro services |
| `PERSISTENCE=1` | Keeps state across restarts |
| `DEBUG=1` | Verbose LocalStack logs |
| `SERVICES` | Comma-separated list of services to start. The compose file lists the 34 services OpenAWS supports |

## Example: a shared, locked-down console

```yaml
services:
  console:
    environment:
      - LOCALSTACK_ENDPOINT=http://localhost:4566
      - LOCALSTACK_INTERNAL_ENDPOINT=http://localstack:4566
      - LOCALSTACK_LOCK_ENDPOINT=http://localstack:4566
```

See [Sharing and security](/docs/public-access/) before you put the console on the internet.
