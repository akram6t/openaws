"use client";
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, Search, ExternalLink } from "lucide-react";
import { SERVICES, CATEGORIES, serviceHref } from "@/lib/services";
import { Badge, CopyButton, Container, PageHeader, inputCls } from "@/components/ui";
import { ServiceIcon } from "@/components/ServiceIcon";
import { cx } from "@/lib/util";

/* ---------- small doc primitives ---------- */
function Code({ children, lang = "bash" }: { children: string; lang?: string }) {
  return (
    <div className="group relative my-3 overflow-hidden rounded-md border border-slate-700 bg-[#0f1b2a]">
      <div className="flex items-center justify-between border-b border-slate-700 px-3 py-1 text-[11px] uppercase tracking-wide text-slate-400">
        <span>{lang}</span>
        <span className="opacity-70 group-hover:opacity-100 [&_button]:text-slate-300"><CopyButton text={children.trim()} /></span>
      </div>
      <pre className="overflow-x-auto px-4 py-3 font-mono text-[13px] leading-relaxed text-slate-100">{children.trim()}</pre>
    </div>
  );
}
const C = ({ children }: { children: React.ReactNode }) => <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12.5px] text-[#c7254e]">{children}</code>;
const P = ({ children }: { children: React.ReactNode }) => <p className="my-2 text-sm leading-6 text-slate-700">{children}</p>;
const H3 = ({ children }: { children: React.ReactNode }) => <h3 className="mb-1 mt-5 text-base font-bold text-slate-900">{children}</h3>;
const UL = ({ children }: { children: React.ReactNode }) => <ul className="my-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-700">{children}</ul>;
function Note({ tone = "info", title, children }: { tone?: "info" | "warning" | "success"; title?: string; children: React.ReactNode }) {
  const s = { info: "border-[#0972d3] bg-[#f2f8fd]", warning: "border-[#8d6605] bg-[#fffce9]", success: "border-[#037f0c] bg-[#f2fcf3]" }[tone];
  return (
    <div className={cx("my-3 rounded-md border-l-4 px-4 py-3 text-sm text-slate-800", s)}>
      {title && <div className="mb-0.5 font-bold">{title}</div>}
      {children}
    </div>
  );
}
function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="my-3 overflow-x-auto rounded-md border border-slate-200">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-600">
          <tr>{head.map((h) => <th key={h} className="px-3 py-2 font-bold">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-200 align-top">{r.map((c, j) => <td key={j} className="px-3 py-2 text-slate-700">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- content ---------- */
type Section = { id: string; title: string; group: string; keywords: string; body: React.ReactNode };

function ServiceCoverage() {
  return (
    <div className="space-y-4">
      {CATEGORIES.map((cat) => (
        <div key={cat}>
          <div className="mb-1 text-xs font-bold uppercase text-slate-500">{cat}</div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {SERVICES.filter((s) => s.category === cat).map((s) => (
              <Link key={s.id} href={serviceHref(s)} className="flex items-start gap-2 rounded-md border border-slate-200 p-2.5 hover:border-[#0972d3] hover:bg-[#f2f8fd]">
                <ServiceIcon id={s.id} size={22} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                    {s.name}
                    {s.console ? <Badge tone="green">Full console</Badge> : <Badge tone="blue">List + Explorer</Badge>}
                    {s.pro && <Badge tone="amber">Pro</Badge>}
                  </div>
                  <div className="truncate text-xs text-slate-500">{s.description}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const SECTIONS: Section[] = [
  {
    id: "overview", group: "Getting started", title: "Overview", keywords: "intro architecture what is",
    body: (
      <>
        <P>LocalStack Console is an AWS-style web console for <b>LocalStack</b>, the local AWS cloud emulator. It lets you browse, create, edit and delete resources across {SERVICES.length} services, switch between accounts and regions, and call any API operation without touching the AWS CLI.</P>
        <H3>How it works</H3>
        <Code lang="text">{`Browser (React UI)
   │  fetch /api/aws  { service, operation, input }
   ▼
Next.js route handlers (server)
   │  AWS SDK v3 client per service, credentials + region from the active profile
   ▼
LocalStack  :4566   (single edge endpoint for every service)`}</Code>
        <UL>
          <li>All AWS calls run server-side, so there are no CORS problems and access keys never leave the server request.</li>
          <li>The UI picks the endpoint, region and access key from the <b>active profile</b> and sends them as request headers.</li>
          <li>Every call is recorded in the <b>activity log</b> (terminal icon in the top bar) with its duration and result.</li>
        </UL>
      </>
    ),
  },
  {
    id: "quick-start", group: "Getting started", title: "Quick start (Docker)", keywords: "install docker compose run start windows",
    body: (
      <>
        <P>Requires Docker Desktop (Windows/macOS) or Docker Engine (Linux). From the project root:</P>
        <Code>{`docker compose up -d --build
docker compose ps          # localstack should be "healthy"`}</Code>
        <Table head={["Service", "URL", "Purpose"]} rows={[
          ["Console", <C key="a">localhost:3000</C>, "This web app"],
          ["LocalStack edge", <C key="b">localhost:4566</C>, "All AWS APIs"],
          ["LocalStack services", <C key="c">4510–4559</C>, "External ports (e.g. OpenSearch, RDS)"],
        ]} />
        <P>The <C>init/01-seed.sh</C> hook runs when LocalStack becomes ready and creates a few demo resources so the console isn&apos;t empty.</P>
        <Note tone="warning" title="Lambda needs the Docker socket">The compose file mounts <C>/var/run/docker.sock</C> into LocalStack so it can start Lambda runtime containers. Keep that mount if you want to invoke functions.</Note>
      </>
    ),
  },
  {
    id: "dev-mode", group: "Getting started", title: "Run in development mode", keywords: "npm dev node local hot reload",
    body: (
      <>
        <P>Run LocalStack in Docker and the console with hot reload on your machine (Node 18.18+).</P>
        <Code>{`docker compose up -d localstack
cd localstack-console
cp .env.example .env.local
npm install
npm run dev                # http://localhost:3000`}</Code>
        <P>Production build: <C>npm run build && npm start</C>. The Docker image uses Next.js <C>standalone</C> output.</P>
      </>
    ),
  },
  {
    id: "config", group: "Getting started", title: "Environment variables", keywords: "env config settings variables",
    body: (
      <>
        <H3>Console</H3>
        <Table head={["Variable", "Default", "Description"]} rows={[
          [<C key="1">LOCALSTACK_ENDPOINT</C>, <C key="1d">http://localhost:4566</C>, "Default endpoint for new profiles (what the browser shows)."],
          [<C key="2">LOCALSTACK_INTERNAL_ENDPOINT</C>, "—", <>Inside Docker, requests to <C>localhost:4566</C> are rewritten to this (e.g. <C>http://localstack:4566</C>).</>],
          [<C key="3">LOCALSTACK_LOCK_ENDPOINT</C>, "—", "Pins every call to this endpoint, ignores the profile endpoint and disables restart/reset. Set it before exposing the console publicly."],
        ]} />
        <H3>LocalStack</H3>
        <Table head={["Variable", "Description"]} rows={[
          [<C key="a">LOCALSTACK_AUTH_TOKEN</C>, "Unlocks LocalStack Pro services (Cognito, RDS, ECS, EKS, AppSync …)."],
          [<C key="b">PERSISTENCE=1</C>, "Keeps state across restarts (Pro)."],
          [<C key="c">DEBUG=1</C>, "Verbose LocalStack logs."],
          [<C key="d">SERVICES</C>, "Comma-separated list to start only some services. Leave it unset to load all services on demand."],
        ]} />
      </>
    ),
  },
  {
    id: "navigation", group: "Using the console", title: "Navigation & shortcuts", keywords: "search menu favorites keyboard shortcut",
    body: (
      <>
        <Table head={["Action", "How"]} rows={[
          ["Global search (services and pages)", <><C key="k1">/</C> or <C key="k2">Alt + S</C>, then use the arrow keys and Enter</>],
          ["All services by category", "Services menu (grid icon) in the top bar"],
          ["Favorite a service", "Star it in the Services menu; it appears in the side navigation"],
          ["Switch region", "Region dropdown in the top bar"],
          ["Switch account", "Account menu (top right)"],
          ["API activity log", "Terminal icon in the top bar"],
        ]} />
        <H3>Tables</H3>
        <UL>
          <li>Every list supports text filtering, column sorting, pagination and multi-select.</li>
          <li>Bulk actions are in the <b>Actions</b> menu. Destructive actions ask you to type a confirmation word.</li>
          <li>The refresh button re-fetches the list. Most lists follow pagination tokens automatically.</li>
        </UL>
      </>
    ),
  },
  {
    id: "accounts", group: "Using the console", title: "Accounts, profiles & regions", keywords: "account profile region access key multi account switch",
    body: (
      <>
        <P>A <b>profile</b> is an endpoint, a region and an access key and secret. Profiles are stored in your browser (localStorage). Manage them in <Link className="text-[#0972d3] underline" href="/accounts">Accounts</Link>.</P>
        <Note title="How LocalStack picks the account">LocalStack derives the account ID from the access key. A 12-digit numeric access key (e.g. <C>111111111111</C>) becomes that account ID, and each account&apos;s resources are fully isolated. Any other key maps to the default account <C>000000000000</C>.</Note>
        <P>Resources are also isolated per region, so switch region from the top bar if something seems to be missing.</P>
      </>
    ),
  },
  {
    id: "services", group: "Using the console", title: "Service coverage", keywords: "services list supported coverage pro",
    body: (
      <>
        <P><b>Full console</b> services have dedicated management screens. Everything else has a resource list view, and every operation is reachable through the API Explorer.</P>
        <ServiceCoverage />
      </>
    ),
  },
  {
    id: "s3", group: "Service guides", title: "S3", keywords: "bucket object upload download versioning policy cors website",
    body: (
      <UL>
        <li>Create buckets, then browse objects by folder (prefix), with breadcrumbs.</li>
        <li>Upload files or whole folders by drag-and-drop, and create folders.</li>
        <li>Preview text, JSON and images. Edit text objects in place. Download, copy the S3 URI, or delete in bulk.</li>
        <li>Bucket tabs: Properties (versioning, encryption, tags, static website), Permissions (bucket policy, CORS), Management (lifecycle rules) and event notifications.</li>
        <li>The <b>Versions</b> tab lists every object version on versioned buckets.</li>
      </UL>
    ),
  },
  {
    id: "dynamodb", group: "Service guides", title: "DynamoDB", keywords: "table item scan query partiql gsi ttl stream",
    body: (
      <UL>
        <li>Create tables with a partition and sort key, GSIs, and on-demand or provisioned capacity.</li>
        <li><b>Explore items</b> with Scan or Query (key condition plus optional filter), with paging.</li>
        <li>Create or edit items as plain JSON or DynamoDB JSON. The plain form is converted automatically.</li>
        <li>Run <b>PartiQL</b> statements, and configure TTL and Streams.</li>
      </UL>
    ),
  },
  {
    id: "lambda", group: "Service guides", title: "Lambda", keywords: "function invoke code zip runtime test event logs alias version url",
    body: (
      <>
        <UL>
          <li>Create a function from a runtime template (inline code) or upload a .zip.</li>
          <li><b>Test</b> with saved events. The result shows the response payload and the decoded log tail.</li>
          <li>Edit code, environment variables, memory, timeout and handler. Publish versions, manage aliases and function URLs, and view event source mappings (triggers).</li>
        </UL>
        <Note tone="warning">Lambda execution in LocalStack starts a Docker container per runtime. The first invoke can take several seconds while the image downloads.</Note>
      </>
    ),
  },
  {
    id: "messaging", group: "Service guides", title: "SQS, SNS & EventBridge", keywords: "queue message topic subscription event bus rule fifo dlq",
    body: (
      <UL>
        <li><b>SQS:</b> standard and FIFO queues, DLQ redrive policy, send, poll and delete messages, purge, edit attributes.</li>
        <li><b>SNS:</b> topics, subscriptions (SQS, Lambda, HTTP, email…), filter policies, publish with message attributes.</li>
        <li><b>EventBridge:</b> event buses, rules with event patterns or schedules, targets, and a <i>Put events</i> tester.</li>
      </UL>
    ),
  },
  {
    id: "security", group: "Service guides", title: "IAM, KMS, Secrets & SSM", keywords: "iam user role policy kms key encrypt secret parameter",
    body: (
      <UL>
        <li><b>IAM:</b> users, roles, groups and managed policies. Attach and detach policies, edit inline policies, and create access keys. Deleting a user also removes its dependencies.</li>
        <li><b>KMS:</b> create, enable and disable keys, manage aliases, schedule deletion, and use the encrypt/decrypt playground.</li>
        <li><b>Secrets Manager:</b> create secrets, reveal and edit values (key/value or plaintext), view versions, and delete with a recovery window.</li>
        <li><b>SSM Parameter Store:</b> path browser, String, StringList and SecureString values, and history.</li>
      </UL>
    ),
  },
  {
    id: "observability", group: "Service guides", title: "Logs & CloudWatch", keywords: "logs log group stream tail filter metric alarm chart",
    body: (
      <UL>
        <li><b>CloudWatch Logs:</b> log groups and streams, retention, filter patterns across streams, and <b>Live tail</b>.</li>
        <li><b>CloudWatch:</b> metric browser with charts, put custom metric data, and create and manage alarms.</li>
      </UL>
    ),
  },
  {
    id: "others", group: "Service guides", title: "Kinesis, Step Functions, CloudFormation, API Gateway, EC2", keywords: "stream shard state machine execution stack template rest api vpc instance",
    body: (
      <UL>
        <li><b>Kinesis:</b> streams, shards, put records, and read records with a shard iterator.</li>
        <li><b>Step Functions:</b> state machines with a flow diagram of the definition, start executions, and view execution history.</li>
        <li><b>CloudFormation:</b> create stacks from a template, and view resources, events, outputs and the template. Delete stacks.</li>
        <li><b>API Gateway:</b> REST APIs, resources and methods, stages, and the LocalStack invoke URL.</li>
        <li><b>EC2:</b> instances, VPCs, subnets, security groups and key pairs. In Community edition, EC2 is mocked and no VMs run.</li>
      </UL>
    ),
  },
  {
    id: "explorer", group: "Tools", title: "API Explorer", keywords: "api explorer operation call any cli awslocal",
    body: (
      <>
        <P>The <Link className="text-[#0972d3] underline" href="/explorer">API Explorer</Link> can call <b>any operation</b> of every supported SDK client. Pick a service and an operation, write the input JSON, and run it. It also shows the equivalent <C>awslocal</C> command.</P>
        <P>Binary inputs accept <C>{`{"$text": "..."}`}</C> (UTF-8) or <C>{`{"$binary": "<base64>"}`}</C>. Binary outputs come back as <C>$text</C> when printable, otherwise as <C>$binary</C>.</P>
        <Code lang="json">{`{
  "service": "s3",
  "operation": "PutObject",
  "input": { "Bucket": "demo-bucket", "Key": "hello.txt", "Body": { "$text": "hi" } }
}`}</Code>
      </>
    ),
  },
  {
    id: "sdk", group: "Tools", title: "AWS SDK & IAM users", keywords: "sdk javascript boto3 python code iam user access key sts assume role test suite",
    body: (
      <>
        <P>Your own code can use the official AWS SDK against LocalStack. Create an IAM user and access key in <Link className="text-[#0972d3] underline" href="/iam">IAM</Link> (or with the <C>test</C> keys and the CLI), then sign requests with that user&apos;s keys. <C>sts:GetCallerIdentity</C> returns the user&apos;s ARN, and resources land in the user&apos;s account.</P>
        <Code lang="js">{`import { S3Client } from "@aws-sdk/client-s3";
import { NodeHttpHandler } from "@smithy/node-http-handler";

const s3 = new S3Client({
  endpoint: "http://localhost:4566",
  region: "us-east-1",
  credentials: { accessKeyId: "LKIA...", secretAccessKey: "..." },
  forcePathStyle: true,      // bucket in the path, not the host
  disableHostPrefix: true,   // no sync-localhost style hosts
  requestHandler: new NodeHttpHandler(), // HTTP/1.1
});`}</Code>
        <Note tone="info" title="IAM policies">LocalStack Community attributes every call to the right user or role but does not block calls a policy doesn&apos;t allow. LocalStack Pro enforces policies with <C>ENFORCE_IAM=1</C>.</Note>
        <H3>Deep SDK test suite</H3>
        <P><C>tests/sdk</C> creates an IAM user, runs 430+ SDK steps across 32 suites as that user (IAM, S3, DynamoDB and Streams, SQS, SNS, Lambda, Logs, CloudWatch, Secrets Manager, SSM, KMS, EventBridge, Scheduler, Kinesis, Firehose, Step Functions, CloudFormation, API Gateway, EC2, Route 53 and more), cleans up, and deletes the user.</P>
        <Code>{`cd tests/sdk && npm install
npm test                      # all suites
node run.mjs s3 dynamodb sqs  # some suites
node run.mjs --json report.json`}</Code>
        <P>Last full run on LocalStack 4.14.0: 414 passed, 0 failed, 18 skipped. Skips name their reason: Lambda without Docker, Pro-only features, and a few emulator gaps.</P>
      </>
    ),
  },
  {
    id: "resources", group: "Tools", title: "Resource Explorer & System", keywords: "resource explorer system health restart reset init",
    body: (
      <UL>
        <li><Link className="text-[#0972d3] underline" href="/resources">Resource Explorer</Link> lists every resource in the current account and region across all services, with type and search filters.</li>
        <li><Link className="text-[#0972d3] underline" href="/system">LocalStack System</Link> shows the version, edition, per-service state, init hooks and diagnostics, and lets you restart LocalStack (or reset state on Pro).</li>
      </UL>
    ),
  },
  {
    id: "http-api", group: "Reference", title: "Console HTTP API", keywords: "rest api endpoint route headers curl automation",
    body: (
      <>
        <P>The UI uses these routes, and you can script against them too. Connection headers are optional; defaults come from the environment.</P>
        <Table head={["Route", "Method", "Purpose"]} rows={[
          [<C key="1">/api/aws</C>, "POST", "Invoke an operation: { service, operation, input }"],
          [<C key="2">/api/aws/operations?service=s3</C>, "GET", "List the operations of a service"],
          [<C key="3">/api/localstack?path=health</C>, "GET/POST", "Proxy to /_localstack/* (health, info, init, restart)"],
          [<C key="4">/api/s3/object</C>, "GET/POST", "Download (?bucket=&key=[&versionId=]) or upload objects (form data)"],
          [<C key="5">/api/lambda/create</C>, "POST", "Create a Lambda function from inline code (zipped on the server)"],
        ]} />
        <Table head={["Header", "Meaning"]} rows={[
          [<C key="h1">x-ls-endpoint</C>, "LocalStack endpoint URL"],
          [<C key="h2">x-ls-region</C>, "AWS region"],
          [<C key="h3">x-ls-access-key / x-ls-secret-key</C>, "Credentials (the access key selects the account)"],
        ]} />
        <Code>{`curl -s localhost:3000/api/aws -H 'content-type: application/json' \\
  -d '{"service":"sqs","operation":"ListQueues","input":{}}'`}</Code>
        <P>Errors return <C>{`{ error: { name, message, httpStatusCode } }`}</C> with the AWS status code (for example 404 for a missing bucket).</P>
      </>
    ),
  },
  {
    id: "public", group: "Reference", title: "Expose publicly (Cloudflare Tunnel)", keywords: "public share tunnel cloudflare cloudflared internet",
    body: (
      <>
        <Note tone="warning" title="Lock it first">Anyone with the link can create and delete resources. Uncomment <C>LOCALSTACK_LOCK_ENDPOINT</C> in <C>docker-compose.yml</C> so visitors can&apos;t point the server at other hosts, then rebuild.</Note>
        <Code>{`winget install --id Cloudflare.cloudflared     # Windows
docker compose up -d --build
cloudflared tunnel --url http://localhost:3000`}</Code>
        <P>Open the <C>https://….trycloudflare.com</C> URL it prints. Quick-tunnel URLs change every run. If you get a 429 error, wait a minute and retry. For a stable hostname, create a named tunnel in your Cloudflare account.</P>
      </>
    ),
  },
  {
    id: "troubleshooting", group: "Reference", title: "Troubleshooting", keywords: "error problem fix disconnected not working econnrefused",
    body: (
      <Table head={["Symptom", "Fix"]} rows={[
        ["Top bar shows Disconnected", <>Check <C>docker compose ps</C> and the profile endpoint. In Docker, make sure <C>LOCALSTACK_INTERNAL_ENDPOINT</C> is set.</>],
        ["Resources missing", "Check the region and account (access key). Resources are isolated by both."],
        ["Lambda invoke hangs or fails", "Mount the Docker socket into LocalStack, and allow time for the first runtime image pull."],
        ["Service shows a Pro badge or 501 errors", <>That service needs LocalStack Pro. Set <C>LOCALSTACK_AUTH_TOKEN</C>.</>],
        ["State lost after restart", <>Expected on Community. Use <C>PERSISTENCE=1</C> (Pro) or re-seed with <C>init/</C> scripts.</>],
        ["Restart button returns 403", <><C>LOCALSTACK_LOCK_ENDPOINT</C> is set (public mode). Restart from Docker instead.</>],
      ]} />
    ),
  },
];

/* ---------- page ---------- */
export default function DocsPage() {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(SECTIONS[0].id);

  const visible = useMemo(() => {
    const lq = q.trim().toLowerCase();
    return lq ? SECTIONS.filter((s) => (s.title + " " + s.group + " " + s.keywords).toLowerCase().includes(lq)) : SECTIONS;
  }, [q]);
  const groups = Array.from(new Set(visible.map((s) => s.group)));

  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActive(vis[0].target.id);
      },
      { rootMargin: "-70px 0px -65% 0px" }
    );
    visible.forEach((s) => { const el = document.getElementById(s.id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [visible]);

  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (h) setTimeout(() => document.getElementById(h)?.scrollIntoView(), 50);
  }, []);

  const go = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
    setActive(id);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={<span className="flex items-center gap-2"><BookOpen className="h-6 w-6 text-[#0972d3]" /> Documentation</span>}
        description="Set up, use and extend LocalStack Console."
        actions={<a href="https://docs.localstack.cloud" target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm text-[#0972d3] hover:underline">LocalStack docs <ExternalLink className="h-3.5 w-3.5" /></a>}
      />
      <div className="flex gap-6">
        <nav className="sticky top-16 hidden h-[calc(100vh-5rem)] w-56 shrink-0 overflow-y-auto lg:block">
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search docs" className={cx(inputCls, "pl-8")} />
          </div>
          {groups.map((g) => (
            <div key={g} className="mb-3">
              <div className="mb-1 px-2 text-xs font-bold uppercase text-slate-500">{g}</div>
              {visible.filter((s) => s.group === g).map((s) => (
                <button key={s.id} onClick={() => go(s.id)} className={cx("block w-full rounded px-2 py-1 text-left text-sm", active === s.id ? "border-l-2 border-[#0972d3] bg-[#f2f8fd] font-bold text-[#0972d3]" : "text-slate-700 hover:bg-slate-100")}>
                  {s.title}
                </button>
              ))}
            </div>
          ))}
          {!visible.length && <div className="px-2 text-sm text-slate-500">No matches.</div>}
        </nav>

        <div className="min-w-0 flex-1 space-y-5">
          <div className="lg:hidden">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search docs" className={inputCls} />
          </div>
          {visible.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-16">
              <Container title={<a href={`#${s.id}`} className="hover:underline">{s.title}</a>} description={s.group}>
                <div className="max-w-4xl">{s.body}</div>
              </Container>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
