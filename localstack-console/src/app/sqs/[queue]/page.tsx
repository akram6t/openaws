"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { ActionsMenu, Alert, Breadcrumbs, Button, ConfirmDelete, Container, DataTable, Field, Input, JsonView, KeyValue, Modal, PageHeader, Select, Spinner, StatusText, Tabs, useToast } from "@/components/ui";
import { TagEditor } from "@/components/form";
import { fmtBytes, fmtDate, pretty } from "@/lib/util";

const dur = (s?: string) => {
  const n = +(s ?? 0);
  if (n && n % 86400 === 0) return `${n / 86400} day${n === 86400 ? "" : "s"}`;
  if (n && n % 3600 === 0) return `${n / 3600} hour${n === 3600 ? "" : "s"}`;
  if (n && n % 60 === 0) return `${n / 60} minute${n === 60 ? "" : "s"}`;
  return `${n} second${n === 1 ? "" : "s"}`;
};

export default function QueuePage() {
  return <Suspense><QueueDetail /></Suspense>;
}

function QueueDetail() {
  const { queue } = useParams<{ queue: string }>();
  const url = decodeURIComponent(queue);
  const name = url.split("/").pop()!;
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const tab = params.get("tab") ?? "subscriptions";
  const [a, setA] = useState<any>();
  const [error, setError] = useState<any>();
  const [del, setDel] = useState(false);
  const [purge, setPurge] = useState(false);
  const load = useCallback(() => aws("sqs", "GetQueueAttributes", { QueueUrl: url, AttributeNames: ["All"] }).then((d) => { setA(d.Attributes ?? {}); setError(null); }).catch(setError), [aws, url]);
  useEffect(() => { load(); }, [load]);
  const fifo = a?.FifoQueue === "true";
  const enc = a?.KmsMasterKeyId ? `SSE-KMS (${a.KmsMasterKeyId})` : a?.SqsManagedSseEnabled === "true" ? "Amazon SQS key (SSE-SQS)" : "Disabled";
  const base = `/sqs/${encodeURIComponent(url)}`;
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon SQS", href: "/sqs" }, { label: "Queues", href: "/sqs" }, { label: name }]} />
      <PageHeader title={name} actions={<>
        <Button onClick={load}>Refresh</Button>
        <Button onClick={() => router.push(`${base}/edit`)}>Edit</Button>
        <Button onClick={() => setDel(true)}>Delete</Button>
        <Button onClick={() => setPurge(true)}>Purge</Button>
        <ActionsMenu label="Actions" items={[
          { label: "Subscribe to Amazon SNS topic", onClick: () => router.replace(`${base}?tab=subscriptions&subscribe=1`) },
          { label: "Configure Lambda function trigger", onClick: () => router.replace(`${base}?tab=lambda`) },
          { label: "Start DLQ redrive", disabled: !a || !(a.RedriveAllowPolicy || true), onClick: () => router.replace(`${base}?tab=redrive`) },
        ]} />
        <Button variant="primary" onClick={() => router.push(`${base}/send-receive`)}>Send and receive messages</Button>
      </>} />
      {error && <Alert type="error" title={error.name}>{error.message}</Alert>}
      {!a && !error && <Spinner />}
      {a && (
        <Container title="Details">
          <KeyValue cols={4} items={[
            { label: "Name", value: name }, { label: "Type", value: fifo ? "FIFO" : "Standard" }, { label: "ARN", value: a.QueueArn, copy: a.QueueArn }, { label: "Encryption", value: enc },
            { label: "URL", value: url, copy: url }, { label: "Dead-letter queue", value: a.RedrivePolicy ? JSON.parse(a.RedrivePolicy).deadLetterTargetArn.split(":").pop() : "-" },
            { label: "Created", value: fmtDate(+a.CreatedTimestamp * 1000) }, { label: "Last updated", value: fmtDate(+a.LastModifiedTimestamp * 1000) },
            { label: "Maximum message size", value: fmtBytes(+a.MaximumMessageSize) }, { label: "Message retention period", value: dur(a.MessageRetentionPeriod) },
            { label: "Default visibility timeout", value: dur(a.VisibilityTimeout) }, { label: "Delivery delay", value: dur(a.DelaySeconds) },
            { label: "Receive message wait time", value: dur(a.ReceiveMessageWaitTimeSeconds) },
            { label: "Messages available", value: a.ApproximateNumberOfMessages }, { label: "Messages in flight", value: a.ApproximateNumberOfMessagesNotVisible }, { label: "Messages delayed", value: a.ApproximateNumberOfMessagesDelayed },
            ...(fifo ? [{ label: "Content-based deduplication", value: a.ContentBasedDeduplication === "true" ? "Enabled" : "Disabled" }, { label: "High throughput FIFO", value: a.FifoThroughputLimit === "perMessageGroupId" ? "Enabled" : "Disabled" }] : []),
          ]} />
        </Container>
      )}
      <Tabs active={tab} onChange={(t) => router.replace(`${base}?tab=${t}`, { scroll: false })} tabs={[
        { id: "subscriptions", label: "SNS subscriptions" }, { id: "lambda", label: "Lambda triggers" }, { id: "dlq", label: "Dead-letter queue" }, { id: "monitoring", label: "Monitoring" },
        { id: "tags", label: "Tagging" }, { id: "policy", label: "Access policy" }, { id: "encryption", label: "Encryption" }, { id: "redrive", label: "Dead-letter queue redrive tasks" },
      ]} />
      {a && tab === "subscriptions" && <Subscriptions queueArn={a.QueueArn} url={url} openNow={params.get("subscribe") === "1"} />}
      {a && tab === "lambda" && <LambdaTriggers queueArn={a.QueueArn} />}
      {a && tab === "dlq" && <DeadLetter url={url} a={a} base={base} />}
      {a && tab === "monitoring" && <Monitoring name={name} a={a} />}
      {tab === "tags" && <Tags url={url} />}
      {a && tab === "policy" && <Container title="Access policy" actions={<Button onClick={() => router.push(`${base}/edit`)}>Edit</Button>}>{a.Policy ? <JsonView value={pretty(JSON.parse(a.Policy))} /> : <p className="text-sm text-slate-600">No access policy. Only the queue owner has access.</p>}</Container>}
      {a && tab === "encryption" && <Container title="Server-side encryption" actions={<Button onClick={() => router.push(`${base}/edit`)}>Edit</Button>}><KeyValue cols={3} items={[{ label: "Encryption", value: enc }, { label: "KMS key", value: a.KmsMasterKeyId ?? "-" }, { label: "Data key reuse period", value: a.KmsMasterKeyId ? dur(a.KmsDataKeyReusePeriodSeconds) : "-" }]} /></Container>}
      {a && tab === "redrive" && <Redrive a={a} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete queue ${name}`} resource={name} word="delete" onConfirm={async () => {
        try { await aws("sqs", "DeleteQueue", { QueueUrl: url }); toast.success(`Deleted ${name}`); router.push("/sqs"); } catch (e) { toast.error(e); }
      }}><p className="text-sm text-slate-600">All messages in the queue are deleted along with it.</p></ConfirmDelete>
      <ConfirmDelete open={purge} onClose={() => setPurge(false)} title={`Purge queue ${name}`} resource={name} word="purge" onConfirm={async () => {
        try { await aws("sqs", "PurgeQueue", { QueueUrl: url }); toast.success("Queue purged"); load(); } catch (e) { toast.error(e); }
      }}><p className="text-sm text-slate-600">Deletes every message in the queue. This can&apos;t be undone.</p></ConfirmDelete>
    </div>
  );
}

function Subscriptions({ queueArn, url, openNow }: { queueArn: string; url: string; openNow: boolean }) {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [open, setOpen] = useState(openNow);
  const [topics, setTopics] = useState<string[]>([]);
  const [topic, setTopic] = useState("");
  const [raw, setRaw] = useState(false);
  const load = useCallback(async () => {
    const all: any[] = []; let token: string | undefined;
    do { const d = await aws("sns", "ListSubscriptions", { NextToken: token }).catch(() => ({})); all.push(...(d.Subscriptions ?? [])); token = d.NextToken; } while (token);
    setRows(all.filter((s) => s.Endpoint === queueArn));
  }, [aws, queueArn]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (open) aws("sns", "ListTopics", {}).then((d) => setTopics((d.Topics ?? []).map((t: any) => t.TopicArn))).catch(() => {}); }, [open, aws]);
  return (
    <>
      <DataTable title={`SNS subscriptions (${rows?.length ?? 0})`} description="Topics that deliver messages to this queue." rows={rows} rowKey={(s) => s.SubscriptionArn} selectable="none" onRefresh={load}
        actions={<Button variant="primary" onClick={() => setOpen(true)}>Subscribe to Amazon SNS topic</Button>}
        columns={[
          { key: "TopicArn", header: "Topic", render: (s) => <Link className="text-[#0972d3] hover:underline" href={`/sns/${encodeURIComponent(s.TopicArn)}`}>{s.TopicArn.split(":").pop()}</Link> },
          { key: "SubscriptionArn", header: "Subscription ARN" },
          { key: "x", header: "", render: (s) => <Button variant="link" onClick={async () => { try { await aws("sns", "Unsubscribe", { SubscriptionArn: s.SubscriptionArn }); load(); } catch (e) { toast.error(e); } }}>Unsubscribe</Button> },
        ]} />
      <Modal open={open} onClose={() => setOpen(false)} title="Subscribe to Amazon SNS topic" footer={<><Button variant="link" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!topic} onClick={async () => {
        try {
          await aws("sns", "Subscribe", { TopicArn: topic, Protocol: "sqs", Endpoint: queueArn, Attributes: raw ? { RawMessageDelivery: "true" } : undefined });
          // Let the topic send to the queue.
          const cur = await aws("sqs", "GetQueueAttributes", { QueueUrl: url, AttributeNames: ["Policy"] });
          const pol = cur.Attributes?.Policy ? JSON.parse(cur.Attributes.Policy) : { Version: "2012-10-17", Statement: [] };
          const sid = `topic-subscription-${topic}`;
          if (!pol.Statement.some((s: any) => s.Sid === sid)) {
            pol.Statement.push({ Sid: sid, Effect: "Allow", Principal: { AWS: "*" }, Action: "SQS:SendMessage", Resource: queueArn, Condition: { ArnLike: { "aws:SourceArn": topic } } });
            await aws("sqs", "SetQueueAttributes", { QueueUrl: url, Attributes: { Policy: JSON.stringify(pol) } });
          }
          toast.success(`Subscribed to ${topic.split(":").pop()}`); setOpen(false); load();
        } catch (e) { toast.error(e); }
      }}>Save</Button></>}>
        <Field label="Amazon SNS topic"><Select value={topic} onChange={(e) => setTopic(e.target.value)} options={[{ value: "", label: topics.length ? "Choose a topic" : "No topics" }, ...topics.map((t) => ({ value: t, label: t.split(":").pop()! }))]} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={raw} onChange={(e) => setRaw(e.target.checked)} /> Enable raw message delivery</label>
        <p className="text-xs text-slate-500">The queue access policy gets a statement that lets this topic send messages.</p>
      </Modal>
    </>
  );
}

function LambdaTriggers({ queueArn }: { queueArn: string }) {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [open, setOpen] = useState(false);
  const [fns, setFns] = useState<string[]>([]);
  const [fn, setFn] = useState("");
  const [batch, setBatch] = useState("10");
  const load = useCallback(() => aws("lambda", "ListEventSourceMappings", { EventSourceArn: queueArn }).then((d) => setRows(d.EventSourceMappings ?? [])).catch(() => setRows([])), [aws, queueArn]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (open) aws("lambda", "ListFunctions", {}).then((d) => setFns((d.Functions ?? []).map((f: any) => f.FunctionName))).catch(() => {}); }, [open, aws]);
  return (
    <>
      <DataTable title={`Lambda triggers (${rows?.length ?? 0})`} rows={rows} rowKey={(r) => r.UUID} selectable="none" onRefresh={load}
        actions={<Button variant="primary" onClick={() => setOpen(true)}>Configure Lambda function trigger</Button>}
        columns={[
          { key: "FunctionArn", header: "Function", render: (r) => { const n = r.FunctionArn.split(":function:")[1]; return <Link className="text-[#0972d3] hover:underline" href={`/lambda/${encodeURIComponent(n)}`}>{n}</Link>; } },
          { key: "State", header: "Status", render: (r) => <StatusText status={r.State} /> },
          { key: "BatchSize", header: "Batch size" },
          { key: "LastModified", header: "Last modified", render: (r) => fmtDate(r.LastModified) },
          { key: "x", header: "", render: (r) => <Button variant="link" onClick={async () => { try { await aws("lambda", "DeleteEventSourceMapping", { UUID: r.UUID }); load(); } catch (e) { toast.error(e); } }}>Delete</Button> },
        ]} />
      <Modal open={open} onClose={() => setOpen(false)} title="Configure Lambda function trigger" footer={<><Button variant="link" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!fn} onClick={async () => {
        try { await aws("lambda", "CreateEventSourceMapping", { FunctionName: fn, EventSourceArn: queueArn, BatchSize: +batch }); toast.success("Trigger configured"); setOpen(false); load(); } catch (e) { toast.error(e); }
      }}>Save</Button></>}>
        <Field label="Lambda function"><Select value={fn} onChange={(e) => setFn(e.target.value)} options={[{ value: "", label: fns.length ? "Choose a function" : "No functions" }, ...fns]} /></Field>
        <Field label="Batch size"><Input type="number" value={batch} onChange={(e) => setBatch(e.target.value)} /></Field>
      </Modal>
    </>
  );
}

function DeadLetter({ url, a, base }: { url: string; a: any; base: string }) {
  const aws = useAws();
  const [sources, setSources] = useState<string[]>();
  useEffect(() => { aws("sqs", "ListDeadLetterSourceQueues", { QueueUrl: url }).then((d) => setSources(d.queueUrls ?? [])).catch(() => setSources([])); }, [aws, url]);
  const rp = a.RedrivePolicy ? JSON.parse(a.RedrivePolicy) : null;
  const rap = a.RedriveAllowPolicy ? JSON.parse(a.RedriveAllowPolicy) : null;
  return (
    <div className="space-y-5">
      <Container title="Dead-letter queue" description="Messages this queue can't process are moved here." actions={<Link href={`${base}/edit`}><Button>Edit</Button></Link>}>
        <KeyValue cols={3} items={[{ label: "Status", value: rp ? "Enabled" : "Disabled" }, { label: "Queue", value: rp ? rp.deadLetterTargetArn.split(":").pop() : "-" }, { label: "Maximum receives", value: rp?.maxReceiveCount ?? "-" }]} />
      </Container>
      <Container title="Redrive allow policy"><KeyValue cols={2} items={[{ label: "Permission", value: rap?.redrivePermission ?? "Not set (allow all)" }, { label: "Source queues", value: (rap?.sourceQueueArns ?? []).map((x: string) => x.split(":").pop()).join(", ") || "-" }]} /></Container>
      <DataTable title={`Source queues using this queue as DLQ (${sources?.length ?? 0})`} rows={sources?.map((u) => ({ u }))} rowKey={(r) => r.u} selectable="none"
        columns={[{ key: "u", header: "Queue", render: (r) => <Link className="text-[#0972d3] hover:underline" href={`/sqs/${encodeURIComponent(r.u)}`}>{r.u.split("/").pop()}</Link> }, { key: "url", header: "URL", render: (r) => r.u }]} />
    </div>
  );
}

function Monitoring({ name, a }: { name: string; a: any }) {
  const aws = useAws();
  const [m, setM] = useState<Record<string, number | null>>({});
  useEffect(() => {
    const stat = async (metric: string) => {
      const d = await aws("cloudwatch", "GetMetricStatistics", { Namespace: "AWS/SQS", MetricName: metric, Dimensions: [{ Name: "QueueName", Value: name }], StartTime: new Date(Date.now() - 3 * 3600e3).toISOString(), EndTime: new Date().toISOString(), Period: 3 * 3600, Statistics: ["Sum"] }).catch(() => null);
      const dp = d?.Datapoints ?? []; return dp.length ? dp.reduce((s: number, x: any) => s + (x.Sum ?? 0), 0) : null;
    };
    Promise.all(["NumberOfMessagesSent", "NumberOfMessagesReceived", "NumberOfMessagesDeleted", "NumberOfEmptyReceives"].map(async (k) => [k, await stat(k)] as const)).then((r) => setM(Object.fromEntries(r)));
  }, [aws, name]);
  const tile = (k: string, v: any) => <div key={k} className="rounded-xl border border-slate-200 p-4"><div className="text-xs font-bold text-slate-600">{k}</div><div className="mt-1 text-2xl font-bold">{v ?? "-"}</div></div>;
  return (
    <Container title="Monitoring" description="Current queue depth, and CloudWatch AWS/SQS totals for the last 3 hours (a dash means no datapoints).">
      <div className="grid gap-3 md:grid-cols-4">
        {tile("Approximate number of messages visible", a.ApproximateNumberOfMessages)}
        {tile("Approximate number of messages not visible", a.ApproximateNumberOfMessagesNotVisible)}
        {tile("Approximate number of messages delayed", a.ApproximateNumberOfMessagesDelayed)}
        {Object.entries(m).map(([k, v]) => tile(k.replace(/([A-Z])/g, " $1").trim(), v))}
      </div>
    </Container>
  );
}

function Tags({ url }: { url: string }) {
  const aws = useAws();
  const toast = useToast();
  const [tags, setTags] = useState<Record<string, string>>();
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<{ Key: string; Value: string }[]>([]);
  const load = useCallback(() => aws("sqs", "ListQueueTags", { QueueUrl: url }).then((d) => setTags(d.Tags ?? {})).catch(() => setTags({})), [aws, url]);
  useEffect(() => { load(); }, [load]);
  const rows = Object.entries(tags ?? {}).map(([Key, Value]) => ({ Key, Value }));
  return (
    <>
      <DataTable title={`Tags (${rows.length})`} rows={tags ? rows : undefined} rowKey={(t) => t.Key} selectable="none" actions={<Button onClick={() => { setDraft(rows); setEdit(true); }}>Edit</Button>} columns={[{ key: "Key", header: "Key" }, { key: "Value", header: "Value" }]} />
      <Modal open={edit} onClose={() => setEdit(false)} size="lg" title="Edit tags" footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try {
          const keep = draft.filter((t) => t.Key);
          const removed = rows.map((r) => r.Key).filter((k) => !keep.some((t) => t.Key === k));
          if (removed.length) await aws("sqs", "UntagQueue", { QueueUrl: url, TagKeys: removed });
          if (keep.length) await aws("sqs", "TagQueue", { QueueUrl: url, Tags: Object.fromEntries(keep.map((t) => [t.Key, t.Value])) });
          toast.success("Tags saved"); setEdit(false); load();
        } catch (e) { toast.error(e); }
      }}>Save</Button></>}>
        <TagEditor value={draft} onChange={setDraft} />
      </Modal>
    </>
  );
}

function Redrive({ a }: { a: any }) {
  const aws = useAws();
  const toast = useToast();
  const [tasks, setTasks] = useState<any[]>();
  const [unsupported, setUnsupported] = useState("");
  const [open, setOpen] = useState(false);
  const [dest, setDest] = useState("");
  const [rate, setRate] = useState("");
  const load = useCallback(() => aws("sqs", "ListMessageMoveTasks", { SourceArn: a.QueueArn }).then((d) => setTasks(d.Results ?? [])).catch((e) => { setTasks([]); setUnsupported(e.message); }), [aws, a.QueueArn]);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      {unsupported && <Alert type="info">{unsupported}</Alert>}
      <DataTable title="Dead-letter queue redrive tasks" description="Move messages from this queue (used as a DLQ) back to their source queues, or to another queue." rows={tasks} rowKey={(t) => t.TaskHandle ?? t.StartedTimestamp} selectable="none" onRefresh={load}
        actions={<Button variant="primary" onClick={() => setOpen(true)}>Start DLQ redrive</Button>}
        columns={[
          { key: "Status", header: "Status", render: (t) => <StatusText status={t.Status} /> },
          { key: "DestinationArn", header: "Destination", render: (t) => t.DestinationArn?.split(":").pop() ?? "Source queues" },
          { key: "ApproximateNumberOfMessagesMoved", header: "Moved" },
          { key: "ApproximateNumberOfMessagesToMove", header: "To move" },
          { key: "StartedTimestamp", header: "Started", render: (t) => fmtDate(t.StartedTimestamp) },
          { key: "x", header: "", render: (t) => t.Status === "RUNNING" ? <Button variant="link" onClick={async () => { try { await aws("sqs", "CancelMessageMoveTask", { TaskHandle: t.TaskHandle }); load(); } catch (e) { toast.error(e); } }}>Cancel</Button> : null },
        ]} />
      <Modal open={open} onClose={() => setOpen(false)} title="Start DLQ redrive" footer={<><Button variant="link" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try { await aws("sqs", "StartMessageMoveTask", { SourceArn: a.QueueArn, DestinationArn: dest || undefined, MaxNumberOfMessagesPerSecond: rate ? +rate : undefined }); toast.success("Redrive started"); setOpen(false); setTimeout(load, 800); } catch (e) { toast.error(e); }
      }}>Redrive messages</Button></>}>
        <Field label="Destination queue ARN" hint="Blank: redrive to the source queues"><Input value={dest} onChange={(e) => setDest(e.target.value)} /></Field>
        <Field label="Velocity (messages per second)" hint="Blank: system optimized"><Input type="number" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
      </Modal>
    </>
  );
}
