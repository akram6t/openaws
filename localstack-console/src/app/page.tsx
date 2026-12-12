"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { accountIdOf, useAws, useConnection, useLocalStack } from "@/lib/connection";
import { SERVICES, SERVICE_MAP, serviceHref } from "@/lib/services";
import { Alert, Badge, Container, KeyValue, PageHeader, Spinner } from "@/components/ui";
import { ServiceIcon } from "@/components/ServiceIcon";
import { cx } from "@/lib/util";

const COUNTERS: { id: string; label: string; op: string; key: string; input?: Record<string, unknown> }[] = [
  { id: "s3", label: "S3 buckets", op: "ListBuckets", key: "Buckets" },
  { id: "dynamodb", label: "DynamoDB tables", op: "ListTables", key: "TableNames" },
  { id: "lambda", label: "Lambda functions", op: "ListFunctions", key: "Functions" },
  { id: "sqs", label: "SQS queues", op: "ListQueues", key: "QueueUrls" },
  { id: "sns", label: "SNS topics", op: "ListTopics", key: "Topics" },
  { id: "secretsmanager", label: "Secrets", op: "ListSecrets", key: "SecretList" },
  { id: "iam", label: "IAM roles", op: "ListRoles", key: "Roles" },
  { id: "logs", label: "Log groups", op: "DescribeLogGroups", key: "logGroups" },
  { id: "stepfunctions", label: "State machines", op: "ListStateMachines", key: "stateMachines" },
  { id: "kinesis", label: "Kinesis streams", op: "ListStreams", key: "StreamNames" },
  { id: "cloudformation", label: "CloudFormation stacks", op: "ListStacks", key: "StackSummaries" },
  { id: "ssm", label: "SSM parameters", op: "DescribeParameters", key: "Parameters" },
];

export default function Home() {
  const { active } = useConnection();
  const aws = useAws();
  const health = useLocalStack("health", 15000);
  const [ident, setIdent] = useState<Record<string, string> | null>(null);
  const [counts, setCounts] = useState<Record<string, number | "err">>({});

  useEffect(() => {
    aws("sts", "GetCallerIdentity").then(setIdent).catch(() => setIdent(null));
    setCounts({});
    COUNTERS.forEach((c) =>
      aws(c.id, c.op, c.input ?? {})
        .then((d) => setCounts((x) => ({ ...x, [c.id]: (d[c.key] ?? []).filter((s: { StackStatus?: string }) => s?.StackStatus !== "DELETE_COMPLETE").length })))
        .catch(() => setCounts((x) => ({ ...x, [c.id]: "err" }))),
    );
  }, [aws]);

  const services: Record<string, string> = health.data?.services ?? {};

  return (
    <div className="space-y-6">
      <PageHeader title="Console Home" description="Manage every LocalStack service, account and region from one place." />
      {health.error && (
        <Alert type="error" title="LocalStack is not reachable">
          {health.error}. Start it with <code className="rounded bg-white px-1">docker compose up -d</code> or change the endpoint under <Link className="text-[#0972d3] underline" href="/accounts">Accounts</Link>.
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <Container title="Account" className="lg:col-span-2">
          <KeyValue
            items={[
              { label: "Profile", value: <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: active.color }} />{active.name}</span> },
              { label: "Account ID", value: <span className="font-mono">{ident?.Account ?? accountIdOf(active)}</span>, copy: ident?.Account ?? accountIdOf(active) },
              { label: "Region", value: active.region },
              { label: "Endpoint", value: <span className="font-mono">{active.endpoint}</span> },
              { label: "Caller ARN", value: <span className="font-mono text-xs">{ident?.Arn ?? "-"}</span> },
              { label: "LocalStack", value: health.data ? <span>{health.data.version} <Badge tone="blue">{health.data.edition ?? "community"}</Badge></span> : "-" },
            ]}
          />
        </Container>
        <Container title="Service health" actions={<Link href="/system" className="text-sm text-[#0972d3] hover:underline">System</Link>}>
          {health.loading && !health.data ? <Spinner /> : (
            <div className="grid grid-cols-3 gap-3 text-center">
              {(["running", "available", "disabled"] as const).map((st) => (
                <div key={st}>
                  <div className={cx("text-3xl font-bold", st === "running" ? "text-green-700" : st === "available" ? "text-[#0972d3]" : "text-slate-400")}>
                    {Object.values(services).filter((v) => v === st).length}
                  </div>
                  <div className="text-xs capitalize text-slate-500">{st}</div>
                </div>
              ))}
            </div>
          )}
        </Container>
      </div>

      <Container title="Resources in this account & region">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
          {COUNTERS.map((c) => (
            <Link key={c.id} href={serviceHref(SERVICE_MAP[c.id])} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 hover:border-[#0972d3] hover:shadow">
              <ServiceIcon id={c.id} size={34} />
              <div>
                <div className="text-xl font-bold text-slate-900">{counts[c.id] === undefined ? "…" : counts[c.id] === "err" ? "–" : counts[c.id]}</div>
                <div className="text-xs text-slate-600">{c.label}</div>
              </div>
            </Link>
          ))}
        </div>
      </Container>

      <Container title="All services" counter={SERVICES.length}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {SERVICES.map((s) => {
            const st = services[s.healthKey];
            return (
              <Link key={s.id} href={serviceHref(s)} className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 hover:border-[#0972d3] hover:shadow">
                <ServiceIcon id={s.id} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-900">{s.name}</span>
                    {st && <Badge tone={st === "running" ? "green" : st === "available" ? "blue" : "gray"}>{st}</Badge>}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-xs text-slate-600">{s.description}</div>
                </div>
              </Link>
            );
          })}
        </div>
      </Container>
    </div>
  );
}
