---
title: Development mode
description: Run the console with hot reload while LocalStack runs in Docker.
---
# Development mode

Run LocalStack in Docker and the console on your machine with hot reload. You need **Node.js 18.18 or newer**.

```bash
docker compose up -d localstack
cd localstack-console
cp .env.example .env.local
npm install
npm run dev              # http://localhost:3000
```

## Production build

```bash
npm run build
npm start
```

The Docker image uses the Next.js **standalone** output, so the container ships only what the server needs.

## Without Docker at all

You can point the console at any LocalStack you already run, for example one started with the CLI:

```bash
pip install localstack
localstack start -d
```

Then run `npm run dev` and keep the default endpoint `http://localhost:4566`.

## Useful scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server with hot reload |
| `npx tsc --noEmit` | Type-check the project |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
