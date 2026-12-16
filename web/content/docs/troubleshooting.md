---
title: Troubleshooting
description: Fixes for common problems.
---
# Troubleshooting

| Problem | Fix |
|---|---|
| LocalStack exits with code 55, console shows "Cannot reach LocalStack" | You're running `localstack/localstack:latest` without a token. Use the default `4.14.0` image (remove `LOCALSTACK_IMAGE`), or set `LOCALSTACK_AUTH_TOKEN`. Check with `docker logs localstack` |
| Console shows disconnected or `ECONNREFUSED` | Check `docker compose ps` and the profile endpoint. In Docker, make sure `LOCALSTACK_INTERNAL_ENDPOINT` is set |
| Resources are missing | Check the region and the account (access key). Resources are isolated by both |
| Lambda invoke hangs or fails | Mount the Docker socket into LocalStack, and allow time for the first runtime image pull |
| A service shows a Pro badge or 501 errors | That service needs LocalStack Pro. Set `LOCALSTACK_AUTH_TOKEN` |
| State is lost after a restart | Expected on Community. Use `PERSISTENCE=1` or re-seed with the `init/` scripts |
| Restart button returns 403 | `LOCALSTACK_LOCK_ENDPOINT` is set (public mode). Restart from Docker instead |
| Port 3000 or 4566 is already in use | Stop the other process, or change the published port in `docker-compose.yml` |

## Still stuck?

Open the **activity log** (terminal icon) to see the exact API call and error, then [open an issue](https://github.com/akram6t/openaws/issues) with the steps to reproduce.
