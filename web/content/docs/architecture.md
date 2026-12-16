---
title: Architecture
description: How the console is built, and how to add a service.
---
# Architecture

```text
Browser (React UI) ──fetch /api/*──▶ Next.js route handlers ──▶ AWS SDK v3 clients ──▶ LocalStack :4566
        │
        └── profiles in localStorage
```

- **No CORS headaches, no leaked keys**: the browser only talks to the Next.js server, which calls LocalStack.
- **One generic engine**: `src/lib/aws.server.ts` loads any service client, caches it per connection, invokes any operation, and serializes binary data, dates and streams to JSON.

## Project structure

```text
openaws/
├── docker-compose.yml          # LocalStack + console
├── init/01-seed.sh             # demo data on first start
├── tests/                      # e2e, UI flow, crawl and screenshot scripts
├── web/                        # this website (landing page + docs)
└── localstack-console/         # the console app
    ├── Dockerfile
    └── src/
        ├── app/                # one folder per service console, plus api/
        ├── components/         # AppShell, ui.tsx, form.tsx
        └── lib/
            ├── aws.server.ts   # SDK loader and invoker
            ├── services.ts     # service registry
            ├── serviceNav.ts   # per-service left navigation
            └── connection.tsx  # profiles, hooks, activity log
```

## Building blocks

- `components/ui.tsx`: the design system (buttons, tables, badges, modals, tabs).
- `components/form.tsx`: AWS-style full-page forms (`FormPage`, `Section`, `FormField`, `Tiles`, `RadioGroup`, `Checkbox`, `Expandable`, `TagEditor`, `Wizard`).
- `lib/connection.tsx`: `useAws()`, `useAwsQuery()` and `paginate()` hooks that call `/api/aws` with the active profile.

## Adding a new service

1. Add the SDK client to the `LOADERS` map in `src/lib/aws.server.ts`.
2. Add an entry to `SERVICES` in `src/lib/services.ts`, either a generic list config or a dedicated route.
3. Optionally build a dedicated page under `src/app/<service>/` and add its left navigation to `serviceNav.ts`.
