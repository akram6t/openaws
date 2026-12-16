---
title: Installation
description: Run LocalStack and OpenAWS together with Docker Compose.
---
# Installation

The quickest way to run OpenAWS is Docker Compose. It starts **LocalStack** and the **OpenAWS console** together, and seeds a few demo resources so the console isn't empty.

## Requirements

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) on Windows or macOS, or Docker Engine on Linux
- About 2 GB of free memory
- Git

## 1. Clone the repository

```bash
git clone https://github.com/akram6t/openaws.git
cd openaws
```

## 2. Start the stack

```bash
docker compose up -d --build
docker compose ps        # localstack should become "healthy"
```

The first build downloads the LocalStack image and builds the console, so give it a few minutes.

## 3. Open the console

| What | URL | Purpose |
|---|---|---|
| OpenAWS console | http://localhost:3000 | This web app |
| LocalStack gateway | http://localhost:4566 | All AWS APIs |
| LocalStack service ports | 4510 to 4559 | External ports, for example OpenSearch |

Open **http://localhost:3000**. The home page shows your account, region, service health, and a count of resources per service.

## Demo data

When LocalStack becomes ready, the hook `init/01-seed.sh` creates a bucket, a table, a queue, a topic, a parameter and a secret. Delete them whenever you like, or edit the script to seed your own resources.

## The Docker socket

The compose file mounts `/var/run/docker.sock` into LocalStack. LocalStack needs it to start Lambda runtime containers, so keep that mount if you want to invoke functions.

## LocalStack Pro (optional)

RDS, ECS, EKS, Cognito, AppSync and other Pro services need a LocalStack auth token:

```bash
# macOS / Linux
export LOCALSTACK_AUTH_TOKEN=your-token
# Windows PowerShell
$env:LOCALSTACK_AUTH_TOKEN="your-token"

docker compose up -d
```

Or put `LOCALSTACK_AUTH_TOKEN=your-token` in a `.env` file next to `docker-compose.yml`.

## CLI tools (optional)

```bash
pip install localstack awscli-local
localstack status services
awslocal s3 ls
```

## Updating

```bash
git pull
docker compose up -d --build
```

## Stopping

```bash
docker compose down        # stop and remove the containers
```

LocalStack Community keeps state in memory, so resources are gone after a restart unless you use [persistence](/docs/configuration/).
