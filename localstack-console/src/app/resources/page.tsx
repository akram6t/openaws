"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAws, useConnection } from "@/lib/connection";
import { DataTable, PageHeader } from "@/components/ui";
import { ServiceIcon } from "@/components/ServiceIcon";

interface Res { service: string; type: string; name: string; id: string; href: string }

// Each scanner lists one resource type and maps it to a row with a deep link.
const SCANNERS: { service: string; type: string; op: string; input?: any; map: (d: any) => Omit<Res, "service" | "type">[] }[] = [
  { service: "s3", type: "Bucket", op: "ListBuckets", map: (d) => (d.Buckets ?? []).map((b: any) => ({ name: b.Name, id: `arn:aws:s3:::${b.Name}`, href: `/s3/${encodeURIComponent(b.Name)}` })) },
  { service: "dynamodb", type: "Table", op: "ListTables", map: (d) => (d.TableNames ?? []).map((n: string) => ({ name: n, id: n, href: `/dynamodb/${encodeURIComponent(n)}` })) },
  { service: "lambda", type: "Function", op: "ListFunctions", map: (d) => (d.Functions ?? []).map((f: any) => ({ name: f.FunctionName, id: f.FunctionArn, href: `/lambda/${encodeURIComponent(f.FunctionName)}` })) },
  { service: "sqs", type: "Queue", op: "ListQueues", map: (d) => (d.QueueUrls ?? []).map((u: string) => ({ name: u.split("/").pop()!, id: u, href: `/sqs/${encodeURIComponent(u)}` })) },
  { service: "sns", type: "Topic", op: "ListTopics", map: (d) => (d.Topics ?? []).map((t: any) => ({ name: t.TopicArn.split(":").pop(), id: t.TopicArn, href: `/sns/${encodeURIComponent(t.TopicArn)}` })) },
  { service: "iam", type: "Role", op: "ListRoles", map: (d) => (d.Roles ?? []).map((r: any) => ({ name: r.RoleName, id: r.Arn, href: "/iam" })) },
  { service: "iam", type: "User", op: "ListUsers", map: (d) => (d.Users ?? []).map((r: any) => ({ name: r.UserName, id: r.Arn, href: "/iam" })) },
  { service: "logs", type: "Log group", op: "DescribeLogGroups", map: (d) => (d.logGroups ?? []).map((g: any) => ({ name: g.logGroupName, id: g.arn, href: `/logs/${encodeURIComponent(g.logGroupName)}` })) },
  { service: "secretsmanager", type: "Secret", op: "ListSecrets", map: (d) => (d.SecretList ?? []).map((s: any) => ({ name: s.Name, id: s.ARN, href: "/secretsmanager" })) },
  { service: "ssm", type: "Parameter", op: "DescribeParameters", map: (d) => (d.Parameters ?? []).map((p: any) => ({ name: p.Name, id: p.Name, href: "/ssm" })) },
  { service: "kms", type: "Key", op: "ListKeys", map: (d) => (d.Keys ?? []).map((k: any) => ({ name: k.KeyId, id: k.KeyArn, href: "/kms" })) },
  { service: "kinesis", type: "Stream", op: "ListStreams", map: (d) => (d.StreamNames ?? []).map((n: string) => ({ name: n, id: n, href: "/kinesis" })) },
  { service: "stepfunctions", type: "State machine", op: "ListStateMachines", map: (d) => (d.stateMachines ?? []).map((s: any) => ({ name: s.name, id: s.stateMachineArn, href: "/stepfunctions" })) },
  { service: "events", type: "Rule", op: "ListRules", map: (d) => (d.Rules ?? []).map((r: any) => ({ name: r.Name, id: r.Arn, href: "/events" })) },
  { service: "cloudformation", type: "Stack", op: "DescribeStacks", map: (d) => (d.Stacks ?? []).map((s: any) => ({ name: s.StackName, id: s.StackId, href: "/cloudformation" })) },
  { service: "apigateway", type: "REST API", op: "GetRestApis", map: (d) => (d.items ?? []).map((a: any) => ({ name: a.name, id: a.id, href: "/apigateway" })) },
  { service: "cloudwatch", type: "Alarm", op: "DescribeAlarms", map: (d) => (d.MetricAlarms ?? []).map((a: any) => ({ name: a.AlarmName, id: a.AlarmArn, href: "/cloudwatch" })) },
  { service: "ec2", type: "Instance", op: "DescribeInstances", map: (d) => (d.Reservations ?? []).flatMap((r: any) => r.Instances ?? []).map((i: any) => ({ name: i.InstanceId, id: i.InstanceId, href: "/ec2" })) },
  { service: "route53", type: "Hosted zone", op: "ListHostedZones", map: (d) => (d.HostedZones ?? []).map((z: any) => ({ name: z.Name, id: z.Id, href: "/services/route53" })) },
  { service: "ses", type: "Identity", op: "ListIdentities", map: (d) => (d.Identities ?? []).map((i: string) => ({ name: i, id: i, href: "/services/ses" })) },
  { service: "acm", type: "Certificate", op: "ListCertificates", map: (d) => (d.CertificateSummaryList ?? []).map((c: any) => ({ name: c.DomainName, id: c.CertificateArn, href: "/services/acm" })) },
  { service: "firehose", type: "Delivery stream", op: "ListDeliveryStreams", map: (d) => (d.DeliveryStreamNames ?? []).map((n: string) => ({ name: n, id: n, href: "/services/firehose" })) },
];

export default function ResourcesPage() {
  const aws = useAws();
  const { active } = useConnection();
  const [rows, setRows] = useState<Res[]>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string[]>([]);
  const scan = useCallback(async () => {
    setLoading(true);
    const fails: string[] = [];
    const all = await Promise.all(SCANNERS.map((s) => aws(s.service, s.op, s.input ?? {}).then((d) => s.map(d).map((r) => ({ ...r, service: s.service, type: s.type }))).catch(() => { fails.push(`${s.service}:${s.op}`); return []; })));
    setRows(all.flat());
    setFailed(fails);
    setLoading(false);
  }, [aws]);
  useEffect(() => { scan(); }, [scan]);
  return (
    <div className="space-y-5">
      <PageHeader title="Resource Explorer" description={`Every resource found across ${SCANNERS.length} resource types in ${active.name}, ${active.region}.`} />
      <DataTable title="Resources" rows={rows} loading={loading} onRefresh={scan} rowKey={(r) => `${r.service}|${r.type}|${r.id}`} selectable="none" pageSize={50}
        description={failed.length ? `Unavailable: ${failed.join(", ")}` : undefined}
        columns={[
          { key: "service", header: "Service", render: (r) => <span className="flex items-center gap-2"><ServiceIcon id={r.service} size={20} />{r.service}</span> },
          { key: "type", header: "Type" },
          { key: "name", header: "Name", render: (r) => <Link className="text-[#0972d3] hover:underline" href={r.href}>{r.name}</Link> },
          { key: "id", header: "Identifier / ARN" },
        ]} />
    </div>
  );
}
