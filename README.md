<div align="center">

# ☁️ OpenAWS

### The AWS Console experience, for your local cloud.

A fast, open-source, AWS-style management console for **[LocalStack](https://github.com/localstack/localstack)**.<br/>
Browse, create, and debug S3 buckets, DynamoDB tables, Lambda functions, queues, and more across **34 services**, multiple **accounts**, and every **region**, all on your own machine.

<br/>

![Next.js](https://img.shields.io/badge/Next.js-14-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![AWS SDK v3](https://img.shields.io/badge/AWS_SDK-v3-FF9900?style=for-the-badge&logo=amazonwebservices&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)

![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)
![PRs Welcome](https://img.shields.io/badge/PRs-welcome-a855f7?style=flat-square)
![Services](https://img.shields.io/badge/services-34-f97316?style=flat-square)

[**Screenshots**](#-screenshots) · [**Quick start**](#-quick-start) · [**Features**](#-features) · [**Architecture**](#-architecture) · [**Docs**](#-documentation) · [**Contributing**](#-contributing)

<br/>

<img src="docs/screenshots/home.png" alt="OpenAWS console home" width="100%"/>

</div>

---

## ✨ Why OpenAWS?

LocalStack gives you a full AWS cloud on `localhost:4566`, but you drive it through the CLI. **OpenAWS** puts a familiar, AWS-standard console on top of it, so you can:

- 🔎 **See everything at a glance**: health of every service, resource counts, and a cross-service Resource Explorer.
- 🛠️ **Manage resources visually**: the same flows you know from the AWS Console, with no clicking through real billing.
- 👥 **Switch accounts and regions instantly**: LocalStack isolates state per access key and region, and OpenAWS makes that a dropdown.
- 🧪 **Call any API**: the API Explorer runs every operation of all 34 services and shows the matching `awslocal` command.
- 🔐 **Stay local**: credentials never leave the app's server, and nothing touches real AWS.

---

## 📸 Screenshots

<table>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/home.png"><img src="docs/screenshots/home.png" alt="Console home"/></a><br/><b>Console home</b><br/><sub>Account, region, service health, and resource counts</sub></td>
<td width="50%" valign="top"><a href="docs/screenshots/s3-buckets.png"><img src="docs/screenshots/s3-buckets.png" alt="S3 buckets"/></a><br/><b>S3 buckets</b><br/><sub>Account snapshot, bucket list, bulk actions</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/s3-objects.png"><img src="docs/screenshots/s3-objects.png" alt="S3 object browser"/></a><br/><b>S3 object browser</b><br/><sub>Folders, upload, download, versions, properties</sub></td>
<td width="50%" valign="top"><a href="docs/screenshots/s3-create.png"><img src="docs/screenshots/s3-create.png" alt="Create bucket"/></a><br/><b>Create bucket</b><br/><sub>Full AWS-style create form</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/ec2-instances.png"><img src="docs/screenshots/ec2-instances.png" alt="EC2 instances"/></a><br/><b>EC2 instances</b><br/><sub>Start, stop, reboot, terminate, IPs and AZs</sub></td>
<td width="50%" valign="top"><a href="docs/screenshots/ec2-launch.png"><img src="docs/screenshots/ec2-launch.png" alt="Launch an instance"/></a><br/><b>Launch an instance</b><br/><sub>AMI quick start, instance type, key pair, network, storage</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/dynamodb-tables.png"><img src="docs/screenshots/dynamodb-tables.png" alt="DynamoDB tables"/></a><br/><b>DynamoDB tables</b><br/><sub>Status, keys, item counts, capacity mode</sub></td>
<td width="50%" valign="top"><a href="docs/screenshots/dynamodb-items.png"><img src="docs/screenshots/dynamodb-items.png" alt="DynamoDB item explorer"/></a><br/><b>DynamoDB item explorer</b><br/><sub>Scan, query, filter, PartiQL, edit items</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/lambda-functions.png"><img src="docs/screenshots/lambda-functions.png" alt="Lambda functions"/></a><br/><b>Lambda functions</b><br/><sub>Runtime, memory, timeout, code size</sub></td>
<td width="50%" valign="top"><a href="docs/screenshots/sqs-queues.png"><img src="docs/screenshots/sqs-queues.png" alt="SQS queues"/></a><br/><b>SQS queues</b><br/><sub>Standard and FIFO, in-flight and delayed counts</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/iam.png"><img src="docs/screenshots/iam.png" alt="IAM"/></a><br/><b>IAM</b><br/><sub>Users, roles, groups, and policies</sub></td>
<td width="50%" valign="top"><a href="docs/screenshots/explorer.png"><img src="docs/screenshots/explorer.png" alt="API Explorer"/></a><br/><b>API Explorer</b><br/><sub>Call any operation of 34 services, with awslocal command</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/screenshots/resources.png"><img src="docs/screenshots/resources.png" alt="Resource Explorer"/></a><br/><b>Resource Explorer</b><br/><sub>Every resource across services in one table</sub></td>
<td width="50%" valign="top"><a href="docs/screenshots/system.png"><img src="docs/screenshots/system.png" alt="LocalStack system"/></a><br/><b>LocalStack system</b><br/><sub>Runtime info, services, init hooks, restart and reset</sub></td>
</tr>
</table>

<sub>Captured with demo data from <code>tests/screenshots.py</code>. Click any image to see it full size.</sub>

---

## 🚀 Quick start

> **Prerequisite:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows, macOS, or Linux)

```bash
git clone https://github.com/akram6t/openaws.git
cd openaws
docker compose up -d --build
```

| What | URL |
|---|---|
| 🖥️ OpenAWS console | http://localhost:3000 |
| ☁️ LocalStack gateway | http://localhost:4566 |

On first start, `init/01-seed.sh` seeds demo resources (a bucket, table, queue, topic, parameter, and secret) so the console isn't empty.

> **Heads-up:** since March 2026, `localstack/localstack:latest` needs an auth token and exits with code 55 without one. The compose file therefore pins **`localstack/localstack:4.14.0`**, the last Community release that runs without an account. To use the newest LocalStack, create a free Hobby account (non-commercial use), then set `LOCALSTACK_AUTH_TOKEN` and `LOCALSTACK_IMAGE=localstack/localstack:latest`.

<details>
<summary><b>💻 Run the console without Docker (dev mode)</b></summary>

```bash
# 1. Start LocalStack (Docker, or the CLI)
docker compose up -d localstack          # or: pip install localstack && localstack start -d

# 2. Run the console
cd localstack-console
npm install
npm run dev                              # http://localhost:3000
```

</details>

<details>
<summary><b>⭐ Unlock LocalStack Pro services</b></summary>

RDS, ECS, EKS, Cognito, AppSync and other Pro services need a LocalStack auth token. Set it before starting:

```bash
# macOS / Linux
export LOCALSTACK_AUTH_TOKEN=your-token
# Windows PowerShell
$env:LOCALSTACK_AUTH_TOKEN="your-token"

docker compose up -d
```

Or put `LOCALSTACK_AUTH_TOKEN=your-token` in a `.env` file next to `docker-compose.yml`.

</details>

<details>
<summary><b>🧰 Optional: LocalStack CLI tools</b></summary>

```bash
pip install localstack awscli-local
localstack status services
awslocal s3 ls
```

</details>

---

## 🧩 Features

### Dedicated consoles

| Service | Highlights |
|---|---|
| 🪣 **S3** | Buckets, folder browser, drag-and-drop and folder upload, preview and in-place edit, versioning, encryption, policy, CORS, ACL, lifecycle, notifications, static website hosting |
| 📊 **DynamoDB** | On-demand or provisioned tables, streams, GSIs, scan and query with filters and paging, item editor (plain or DynamoDB JSON), PartiQL editor, TTL |
| λ **Lambda** | Create from inline code (Node, Python, Ruby) or .zip, test events with log tail, env vars, event source mappings, function URLs, versions and aliases |
| 📨 **SQS** | Standard and FIFO queues, DLQs, send (batch and attributes), poll, delete, purge, access and redrive policies |
| 📣 **SNS** | Topics, publish with attributes, subscriptions, raw delivery, filter policies |
| 🔑 **IAM** | Users, roles, groups, managed and inline policies, access keys, cascading deletes |
| 📜 **CloudWatch Logs** | Log groups, retention, streams, filter patterns, time ranges, live tail |
| 📈 **CloudWatch** | Alarms, metrics browser with charts, put metric data |
| 🤫 **Secrets Manager** | Key/value or plaintext secrets, reveal, versioned edits, restore, force delete |
| ⚙️ **SSM Parameter Store** | String, StringList, SecureString, history |
| 🔒 **KMS** | Symmetric, RSA, ECC and HMAC keys, aliases, rotation, scheduled deletion, encrypt and decrypt playground |
| 🗓️ **EventBridge** | Buses, pattern and schedule rules, targets, test events |
| 🌊 **Kinesis** | On-demand or provisioned streams, put and read records |
| 🔀 **Step Functions** | ASL editor, flow diagram, start and stop executions, event history |
| 🏗️ **CloudFormation** | Create and update stacks from YAML or JSON, validate, events, resources, outputs |
| 🌐 **API Gateway** | REST APIs, resources, methods (Lambda proxy or mock), stages, invoke URLs |
| 🖥️ **EC2** | Instances, VPCs, subnets, security groups, key pairs, volumes |

### Everything else

- **18 more services** (STS, Route 53, Resolver, ACM, SES, Firehose, OpenSearch, Redshift, Scheduler, Config, Tagging, Resource Groups, DynamoDB Streams, S3 Control, Transcribe, SWF, Support) with resource list views.
- **API Explorer**: every operation of every service, JSON input, `awslocal` equivalent, and call history.
- **Resource Explorer**: 22 resource types across the current account and region in one view.
- **System**: LocalStack version, edition, per-service state, init hooks, restart, and state reset.
- **Built-in Docs**: an in-app guide at `/docs`.
- **Activity log**: a live panel of every API call the console makes.

### ⌨️ Keyboard shortcuts

| Keys | Action |
|---|---|
| `/` or `Alt` + `S` | Focus global search |
| `Ctrl` + `Enter` | Run the call in the API Explorer |

---

## 👥 Multi-account and multi-region

LocalStack isolates state by **access key ID** and **region**:

| Access key | Account |
|---|---|
| `test` | `000000000000` (default) |
| `111111111111` | `111111111111` |
| any 12-digit key | its own isolated account |

Add profiles under **Accounts**, then switch account and region from the top bar.

---

## 🧪 Use it from your code (AWS SDK + IAM user)

Create an IAM user and access key (console **IAM → Users**, or `aws iam create-user` / `create-access-key` with the `test` keys), then point the SDK at LocalStack with that user's keys:

```js
const client = new S3Client({
  endpoint: "http://localhost:4566", region: "us-east-1", forcePathStyle: true,
  credentials: { accessKeyId: "LKIA...", secretAccessKey: "..." },
});
```

`tests/sdk` does this for every supported service: it creates a user, runs **430+ SDK steps across 32 suites** as that user, and cleans up. Last run on LocalStack 4.14.0: **414 passed, 0 failed, 18 skipped** (Lambda without Docker, Pro-only features, emulator gaps).

```bash
cd tests/sdk && npm install && npm test
```

Note: LocalStack Community signs requests as the user but doesn't enforce IAM policies; Pro does with `ENFORCE_IAM=1`.

---

## 🏛️ Architecture

```mermaid
flowchart LR
    A["🖥️ Browser<br/>React UI"] -->|fetch /api/*| B["⚡ Next.js route handlers<br/>(server side)"]
    B --> C["📦 AWS SDK v3 clients<br/>34 services"]
    C -->|endpoint · region · access key| D["☁️ LocalStack<br/>:4566"]
    A -.->|profiles| E[("localStorage")]
```

- **No CORS headaches, no leaked keys**: the browser only talks to the Next.js server, which calls LocalStack.
- **One generic engine**: `src/lib/aws.server.ts` loads any service client, caches it per connection, invokes any operation, and serializes binary data, dates, and streams to JSON.

<details>
<summary><b>📁 Project structure</b></summary>

```
openaws/
├── docker-compose.yml          # LocalStack + console
├── init/01-seed.sh             # demo data on first start
├── tests/                      # e2e, UI flow, crawl and screenshot scripts
│   └── sdk/                    # deep AWS SDK v3 tests, signed as an IAM user
├── web/                        # landing page + docs (Next.js)
└── localstack-console/         # the Next.js app
    ├── Dockerfile
    └── src/
        ├── app/
        │   ├── s3/ dynamodb/ lambda/ sqs/ sns/ iam/ ...   # dedicated consoles
        │   ├── explorer/  resources/  accounts/  system/  docs/
        │   └── api/
        │       ├── aws/              # run any operation
        │       ├── aws/operations/   # list a service's operations
        │       ├── localstack/       # health, info, init, restart, reset
        │       ├── s3/object/        # uploads and downloads
        │       └── lambda/create/    # zip inline code, create or update
        ├── components/          # AppShell, design system (ui.tsx)
        └── lib/
            ├── aws.server.ts    # SDK loader and invoker
            ├── services.ts      # service registry
            └── connection.tsx   # profiles, hooks, activity log
```

</details>

<details>
<summary><b>➕ Adding a new service</b></summary>

1. Add the SDK client to the `LOADERS` map in `src/lib/aws.server.ts`.
2. Add an entry to `SERVICES` in `src/lib/services.ts` (a generic list config, or a dedicated route).
3. Optionally build a dedicated page under `src/app/<service>/`.

</details>

---

## ⚙️ Configuration

| Variable | Where | Purpose |
|---|---|---|
| `LOCALSTACK_ENDPOINT` | console | Default endpoint shown to the browser (`http://localhost:4566`) |
| `LOCALSTACK_INTERNAL_ENDPOINT` | console | Rewrites that endpoint inside Docker (`http://localstack:4566`) |
| `LOCALSTACK_LOCK_ENDPOINT` | console | Pins every call to one backend and disables restart and reset. Use it before exposing the console publicly |
| `LOCALSTACK_IMAGE` | localstack | Image to run. Default `localstack/localstack:4.14.0` (no account needed) |
| `LOCALSTACK_AUTH_TOKEN` | localstack | Required for `localstack/localstack:latest`. Also unlocks Pro services |
| `PERSISTENCE` | localstack | `1` keeps state across restarts |
| `DEBUG` | localstack | `1` for verbose LocalStack logs |

---

## 🛡️ Security

OpenAWS is built for **local development**. The compose file binds both ports to `127.0.0.1`.

If you share it (for example through a Cloudflare Tunnel), uncomment `LOCALSTACK_LOCK_ENDPOINT` in `docker-compose.yml` first, so visitors can't point the console at other endpoints or restart LocalStack.

---

## 📚 Documentation

A full guide (installation, configuration, every service console, the API Explorer, the HTTP API, security and testing) lives in the **[`web/`](web/)** app, a Next.js landing page and docs site. Run it with `cd web && npm install && npm run dev`, then open http://localhost:3001.

You can also open **Docs** in the top bar of the running console (`/docs`) for the full guide: getting started, using each console, service guides, tools, and reference.

---

## 🗺️ Roadmap

- [ ] HTTP APIs (API Gateway v2)
- [ ] Cognito, RDS, and ECS consoles for LocalStack Pro
- [ ] CloudWatch Logs Insights
- [ ] Dark mode
- [x] Screenshots, landing page and docs site
- [ ] Demo GIF

---

## 🤝 Contributing

Contributions are welcome, from typo fixes to whole new service consoles.

```bash
git checkout -b feature/my-change
cd localstack-console && npm install && npm run dev
npx tsc --noEmit && npm run build     # make sure it type-checks and builds
git commit -m "feat: my change" && git push origin feature/my-change
```

Then open a pull request. For big changes, please open an issue first so we can talk it through.

---

## 📄 License

Released under the [MIT License](LICENSE).

> OpenAWS is a community project and is not affiliated with, endorsed by, or sponsored by Amazon Web Services or LocalStack. AWS and the AWS service names are trademarks of Amazon.com, Inc. or its affiliates.

<div align="center">
<br/>

Made with ☕ by [**Akram Khan**](https://github.com/akram6t)

If OpenAWS saves you time, give it a ⭐

</div>
