import Link from "next/link";
import {
  ArrowRight, Boxes, Database, FileCode2, Github, Globe2, KeyRound, Layers, Lock, MonitorSmartphone,
  Rocket, Search, Server, ShieldCheck, Sparkles, TerminalSquare, Users, Zap, CheckCircle2,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { BrowserFrame } from "@/components/BrowserFrame";
import { Gallery } from "@/components/Gallery";
import { CopyCode } from "@/components/CopyCode";
import { SITE } from "@/lib/site";

const STATS = [
  { k: "34", v: "AWS services" },
  { k: "17", v: "dedicated consoles" },
  { k: "∞", v: "accounts and regions" },
  { k: "$0", v: "cloud bill" },
];

const FEATURES = [
  { icon: MonitorSmartphone, title: "Feels like the AWS Console", body: "Same layout, same flows, same names: service nav, breadcrumbs, tables with bulk actions and full-page create forms." },
  { icon: Users, title: "Multi-account, multi-region", body: "LocalStack isolates state per access key and region. OpenAWS turns that into two dropdowns in the top bar." },
  { icon: TerminalSquare, title: "API Explorer for everything", body: "Run any operation of all 34 services with a JSON input, see the response, and copy the matching awslocal command." },
  { icon: Search, title: "Resource Explorer", body: "One table of buckets, tables, functions, queues, topics, roles and more across 22 resource types." },
  { icon: Lock, title: "Credentials stay server-side", body: "The browser talks only to the Next.js server, which calls LocalStack. No CORS hacks, no keys in the client." },
  { icon: Server, title: "LocalStack system control", body: "Version, edition, per-service health, init hooks, plus restart and state reset in one click." },
  { icon: Zap, title: "Fast by default", body: "Next.js 14, cached SDK clients per connection, pagination everywhere and a live activity log of every call." },
  { icon: ShieldCheck, title: "Safe to share", body: "Lock the console to one endpoint and disable restart and reset with a single environment variable." },
];

const DEEP = [
  {
    eyebrow: "Amazon S3", title: "A real object browser, not a JSON dump",
    body: "Browse folders, drag in files or whole directories, preview and edit objects in place, and manage versioning, encryption, policies, CORS, lifecycle and static website hosting, all from the same tabs you know from AWS.",
    points: ["Folder and drag-and-drop upload", "Versioning, encryption, CORS, lifecycle", "Full-page Create bucket form"], img: "s3-objects", path: "/s3/acme-web-assets",
  },
  {
    eyebrow: "Amazon EC2", title: "Launch instances with the wizard you already know",
    body: "Pick an AMI from the Quick Start tiles, choose an instance type, key pair, network and storage, and see a live summary before you click Launch. Instances, VPCs, subnets, security groups, key pairs and volumes are one tab away.",
    points: ["AMI quick start and catalog", "Key pairs, security groups, storage", "Start, stop, reboot, terminate"], img: "ec2-launch", path: "/ec2/launch",
  },
  {
    eyebrow: "Amazon DynamoDB", title: "Explore items, run PartiQL, edit in place",
    body: "Scan or query with filters and paging, switch between plain JSON and DynamoDB JSON, and write PartiQL statements. Create on-demand or provisioned tables with GSIs, streams and TTL.",
    points: ["Scan, query and filter expressions", "PartiQL editor", "GSIs, streams and TTL"], img: "dynamodb-items", path: "/dynamodb/Users",
  },
  {
    eyebrow: "API Explorer", title: "Every operation of every service",
    body: "When a dedicated console doesn't cover something yet, the API Explorer does. Choose a service and operation, write JSON input, press Ctrl + Enter, and get the response with the equivalent awslocal command.",
    points: ["34 services, every operation", "awslocal command for each call", "Call history"], img: "explorer", path: "/explorer",
  },
];

const CONSOLES = [
  ["🪣", "S3"], ["🖥️", "EC2"], ["λ", "Lambda"], ["📊", "DynamoDB"], ["📨", "SQS"], ["📣", "SNS"], ["🔑", "IAM"], ["📜", "CloudWatch Logs"], ["📈", "CloudWatch"],
  ["🤫", "Secrets Manager"], ["⚙️", "SSM Parameters"], ["🔒", "KMS"], ["🗓️", "EventBridge"], ["🌊", "Kinesis"], ["🔀", "Step Functions"], ["🏗️", "CloudFormation"], ["🌐", "API Gateway"],
];
const MORE = ["STS", "Route 53", "Route 53 Resolver", "ACM", "SES", "Firehose", "OpenSearch", "Redshift", "Scheduler", "Config", "Tagging", "Resource Groups", "DynamoDB Streams", "S3 Control", "Transcribe", "SWF", "Support"];

export default function Home() {
  return (
    <>
      <Navbar dark />

      {/* HERO */}
      <section className="relative overflow-hidden bg-ink-900 pb-24 pt-32 text-white">
        <div className="grid-bg absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-brand-500/25 blur-[120px]" />
        <div className="relative mx-auto max-w-7xl px-5">
          <div className="mx-auto max-w-3xl text-center">
            <a href={SITE.repo} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-slate-300 backdrop-blur hover:bg-white/10">
              <Sparkles className="h-3.5 w-3.5 text-brand-400" /> Open source · MIT licensed · 34 services <ArrowRight className="h-3.5 w-3.5" />
            </a>
            <h1 className="mt-7 text-5xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
              The AWS Console,<br /><span className="text-gradient">for your local cloud.</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-slate-300">
              OpenAWS is a fast, AWS-style management console for <span className="font-semibold text-white">LocalStack</span>. Create buckets, launch instances, query tables and debug Lambdas visually, across every account and region, without touching real AWS.
            </p>
            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/docs/installation/" className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-6 py-3.5 text-sm font-semibold text-slate-950 shadow-lg shadow-brand-500/30 transition hover:bg-brand-400">
                <Rocket className="h-4 w-4" /> Get started in 60 seconds
              </Link>
              <a href={SITE.repo} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/10">
                <Github className="h-4 w-4" /> View on GitHub
              </a>
            </div>
            <div className="mx-auto mt-10 max-w-xl">
              <CopyCode lines={["git clone https://github.com/akram6t/openaws.git", "cd openaws && docker compose up -d --build", "# open http://localhost:3000"]} />
            </div>
          </div>
          <div className="relative mx-auto mt-16 max-w-6xl">
            <div className="absolute -inset-x-10 -bottom-10 top-10 rounded-[40px] bg-gradient-to-t from-brand-500/20 to-transparent blur-2xl" />
            <BrowserFrame src="/screenshots/home.png" alt="OpenAWS console home" className="glow relative" />
          </div>
        </div>
      </section>

      {/* STATS */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-5xl grid-cols-2 gap-6 px-5 py-12 md:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.v} className="text-center">
              <div className="text-4xl font-extrabold tracking-tight text-slate-900">{s.k}</div>
              <div className="mt-1 text-sm font-medium text-slate-500">{s.v}</div>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="scroll-mt-16 bg-white py-24">
        <div className="mx-auto max-w-7xl px-5">
          <SectionHead eyebrow="Why OpenAWS" title="Everything you love about the console. None of the bill." body="LocalStack gives you a full AWS cloud on localhost:4566. OpenAWS gives it the console it deserves." />
          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="group rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-1 hover:border-brand-300 hover:shadow-xl hover:shadow-brand-500/10">
                <div className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100 transition group-hover:bg-brand-500 group-hover:text-white"><f.icon className="h-5 w-5" /></div>
                <h3 className="mt-5 font-semibold text-slate-900">{f.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* GALLERY */}
      <section id="screenshots" className="scroll-mt-16 border-y border-slate-200 bg-gradient-to-b from-slate-50 to-white py-24">
        <div className="mx-auto max-w-6xl px-5">
          <SectionHead eyebrow="Screenshots" title="Take the tour" body="Real screenshots of OpenAWS running against a local cloud with demo data. Use the arrow keys, or click for full size." />
          <div className="mt-12"><Gallery /></div>
        </div>
      </section>

      {/* DEEP DIVES */}
      <section className="bg-white py-24">
        <div className="mx-auto max-w-7xl space-y-28 px-5">
          {DEEP.map((d, i) => (
            <div key={d.title} className={`grid items-center gap-12 lg:grid-cols-5 ${i % 2 ? "lg:[&>*:first-child]:order-2" : ""}`}>
              <div className="lg:col-span-2">
                <span className="text-sm font-semibold uppercase tracking-wider text-brand-600">{d.eyebrow}</span>
                <h3 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">{d.title}</h3>
                <p className="mt-4 leading-7 text-slate-600">{d.body}</p>
                <ul className="mt-6 space-y-2.5">
                  {d.points.map((p) => <li key={p} className="flex items-center gap-2.5 text-sm font-medium text-slate-700"><CheckCircle2 className="h-5 w-5 text-brand-500" /> {p}</li>)}
                </ul>
              </div>
              <div className="lg:col-span-3">
                <BrowserFrame src={`/screenshots/${d.img}.png`} alt={d.title} url={`localhost:3000${d.path}`} className="shadow-2xl shadow-slate-900/15" />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* SERVICES */}
      <section className="relative overflow-hidden bg-ink-900 py-24 text-white">
        <div className="grid-bg absolute inset-0 opacity-20" />
        <div className="relative mx-auto max-w-6xl px-5">
          <SectionHead dark eyebrow="Services" title="17 dedicated consoles. 34 services in total." body="Purpose-built pages for the services you use most, and resource views plus the API Explorer for the rest." />
          <div className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {CONSOLES.map(([e, n]) => (
              <div key={n} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-medium backdrop-blur transition hover:border-brand-400/50 hover:bg-white/[0.08]">
                <span className="text-lg">{e}</span>{n}
              </div>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {MORE.map((m) => <span key={m} className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-400">{m}</span>)}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="bg-white py-24">
        <div className="mx-auto max-w-6xl px-5">
          <SectionHead eyebrow="Architecture" title="Simple by design" body="One generic engine loads any AWS SDK v3 client, invokes any operation and serializes the result for the UI." />
          <div className="mt-14 grid gap-4 md:grid-cols-4">
            {[
              { icon: Globe2, t: "Browser", d: "React UI. Profiles live in localStorage." },
              { icon: Layers, t: "Next.js API", d: "Route handlers run every call server-side." },
              { icon: Boxes, t: "AWS SDK v3", d: "34 clients, cached per endpoint, region and key." },
              { icon: Database, t: "LocalStack", d: "Your local cloud on port 4566." },
            ].map((s, i) => (
              <div key={s.t} className="relative rounded-2xl border border-slate-200 p-6 text-center">
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-slate-900 text-white"><s.icon className="h-5 w-5" /></div>
                <div className="mt-4 font-semibold text-slate-900">{s.t}</div>
                <p className="mt-1.5 text-sm text-slate-600">{s.d}</p>
                {i < 3 && <ArrowRight className="absolute -right-4 top-1/2 z-10 hidden h-6 w-6 -translate-y-1/2 rounded-full bg-white text-brand-500 md:block" />}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* QUICK START */}
      <section id="quick-start" className="scroll-mt-16 border-t border-slate-200 bg-slate-50 py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-2">
          <div>
            <span className="text-sm font-semibold uppercase tracking-wider text-brand-600">Quick start</span>
            <h2 className="mt-3 text-4xl font-bold tracking-tight text-slate-900">Up and running in one command</h2>
            <p className="mt-4 leading-7 text-slate-600">All you need is Docker Desktop on Windows, macOS or Linux. Compose starts LocalStack and the console together, and a seed script adds demo resources so you have something to click on.</p>
            <ol className="mt-8 space-y-5">
              {[
                ["Clone the repo", "Grab the source from GitHub."],
                ["Start the stack", "docker compose up -d --build starts LocalStack on :4566 and OpenAWS on :3000."],
                ["Open the console", "Visit localhost:3000 and pick a service."],
              ].map(([t, d], i) => (
                <li key={t} className="flex gap-4">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-500 text-sm font-bold text-slate-950">{i + 1}</span>
                  <div><div className="font-semibold text-slate-900">{t}</div><div className="text-sm text-slate-600">{d}</div></div>
                </li>
              ))}
            </ol>
            <Link href="/docs/installation/" className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:text-brand-600">Read the installation guide <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="space-y-4">
            <CopyCode title="docker" lines={["# 1. Clone", "git clone https://github.com/akram6t/openaws.git", "cd openaws", "# 2. Start LocalStack + OpenAWS", "docker compose up -d --build", "# 3. Open http://localhost:3000"]} />
            <CopyCode title="dev mode" lines={["# Run the console without Docker", "docker compose up -d localstack", "cd localstack-console && npm install", "npm run dev"]} />
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="bg-white py-24">
        <div className="mx-auto max-w-5xl px-5">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-squid via-ink-800 to-ink-900 px-8 py-16 text-center text-white shadow-2xl">
            <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-brand-500/30 blur-3xl" />
            <div className="absolute -bottom-24 -left-10 h-72 w-72 rounded-full bg-orange-600/20 blur-3xl" />
            <FileCode2 className="relative mx-auto h-10 w-10 text-brand-400" />
            <h2 className="relative mt-5 text-4xl font-bold tracking-tight">Build on AWS without paying for AWS.</h2>
            <p className="relative mx-auto mt-4 max-w-xl text-slate-300">OpenAWS is free, open source and built by the community. Star the repo, try it today, and help us reach full console parity.</p>
            <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <a href={SITE.repo} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 py-3.5 text-sm font-semibold text-slate-950 hover:bg-brand-400"><Github className="h-4 w-4" /> Star on GitHub</a>
              <Link href="/docs/" className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 px-6 py-3.5 text-sm font-semibold hover:bg-white/10"><KeyRound className="h-4 w-4" /> Read the docs</Link>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </>
  );
}

function SectionHead({ eyebrow, title, body, dark = false }: { eyebrow: string; title: string; body: string; dark?: boolean }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <span className="text-sm font-semibold uppercase tracking-wider text-brand-500">{eyebrow}</span>
      <h2 className={`mt-3 text-4xl font-bold tracking-tight ${dark ? "text-white" : "text-slate-900"}`}>{title}</h2>
      <p className={`mt-4 text-lg leading-8 ${dark ? "text-slate-400" : "text-slate-600"}`}>{body}</p>
    </div>
  );
}
