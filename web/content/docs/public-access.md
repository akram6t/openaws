---
title: Sharing and security
description: Keep the console safe, and share it with a tunnel when you need to.
---
# Sharing and security

OpenAWS is built for **local development**. The compose file binds both ports to `127.0.0.1`, so only your machine can reach them.

## Before you share it

Anyone with the link can create and delete resources. Uncomment `LOCALSTACK_LOCK_ENDPOINT` in `docker-compose.yml` first, then rebuild. This:

- pins every call to one backend, so visitors can't point the server at other hosts
- disables **Restart** and **Reset state**

## Share with a Cloudflare quick tunnel

```bash
winget install --id Cloudflare.cloudflared    # Windows
docker compose up -d --build
cloudflared tunnel --url http://localhost:3000
```

Open the `https://….trycloudflare.com` URL it prints. Quick-tunnel URLs change every run. If you get a 429 error, wait a minute and retry. For a stable hostname, create a named tunnel in your Cloudflare account.

## What never leaves the server

Access keys travel from the browser to the Next.js server as request headers and are used there to sign SDK calls. They're never bundled into client code or sent to any third party.
