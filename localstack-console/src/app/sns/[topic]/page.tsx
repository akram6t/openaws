"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Breadcrumbs, Button, Container, DataTable, Field, Input, JsonView, KeyValue, KVEditor, Modal, PageHeader, Select, Textarea, useToast } from "@/components/ui";

export default function TopicPage() {
  const { topic } = useParams<{ topic: string }>();
  const arn = decodeURIComponent(topic);
  const aws = useAws();
  const toast = useToast();
  const [attrs, setAttrs] = useState<any>({});
  const [subs, setSubs] = useState<any[]>();
  const [sub, setSub] = useState(false);
  const [sf, setSf] = useState({ protocol: "sqs", endpoint: "", raw: false, filter: "" });
  const [queues, setQueues] = useState<{ value: string; label: string }[]>([]);
  const [lambdas, setLambdas] = useState<{ value: string; label: string }[]>([]);
  const [msg, setMsg] = useState({ subject: "", body: '{\n  "event": "hello"\n}', group: "default" });
  const [mattrs, setMattrs] = useState<{ k: string; v: string }[]>([]);
  const fifo = attrs.FifoTopic === "true";
  const load = useCallback(() => {
    aws("sns", "GetTopicAttributes", { TopicArn: arn }).then((d) => setAttrs(d.Attributes ?? {})).catch(toast.error);
    aws("sns", "ListSubscriptionsByTopic", { TopicArn: arn }).then((d) => setSubs(d.Subscriptions ?? [])).catch(toast.error);
  }, [aws, arn, toast.error]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!sub) return;
    aws("sqs", "ListQueues", {}).then(async (d) => {
      const out = await Promise.all((d.QueueUrls ?? []).map((u: string) => aws("sqs", "GetQueueAttributes", { QueueUrl: u, AttributeNames: ["QueueArn"] }).then((a) => ({ value: a.Attributes.QueueArn, label: u.split("/").pop()! })).catch(() => null)));
      setQueues(out.filter(Boolean) as any);
    }).catch(() => {});
    aws("lambda", "ListFunctions", {}).then((d) => setLambdas((d.Functions ?? []).map((f: any) => ({ value: f.FunctionArn, label: f.FunctionName })))).catch(() => {});
  }, [sub, aws]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon SNS", href: "/sns" }, { label: "Topics", href: "/sns" }, { label: arn.split(":").pop()! }]} />
      <PageHeader title={arn.split(":").pop()} />
      <Container title="Details"><KeyValue items={[{ label: "ARN", value: arn, copy: arn }, { label: "Type", value: fifo ? "FIFO" : "Standard" }, { label: "Display name", value: attrs.DisplayName || "-" }, { label: "Confirmed subscriptions", value: attrs.SubscriptionsConfirmed }, { label: "Owner", value: attrs.Owner }]} /></Container>
      <Container title="Publish message" actions={<Button variant="primary" onClick={async () => {
        try {
          const r = await aws("sns", "Publish", { TopicArn: arn, Subject: msg.subject || undefined, Message: msg.body, MessageGroupId: fifo ? msg.group : undefined, MessageDeduplicationId: fifo ? String(Date.now()) : undefined, MessageAttributes: mattrs.length ? Object.fromEntries(mattrs.filter((a) => a.k).map((a) => [a.k, { DataType: "String", StringValue: a.v }])) : undefined });
          toast.success(`Published ${r.MessageId}`);
        } catch (e) { toast.error(e); }
      }}>Publish message</Button>}>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Subject (optional)"><Input value={msg.subject} onChange={(e) => setMsg({ ...msg, subject: e.target.value })} /></Field>
          {fifo && <Field label="Message group ID"><Input value={msg.group} onChange={(e) => setMsg({ ...msg, group: e.target.value })} /></Field>}
        </div>
        <div className="mt-3"><Textarea value={msg.body} onChange={(e) => setMsg({ ...msg, body: e.target.value })} /></div>
        <div className="mt-3"><Field label="Message attributes"><KVEditor value={mattrs} onChange={setMattrs} keyLabel="Name" /></Field></div>
      </Container>
      <DataTable title="Subscriptions" rows={subs} rowKey={(s) => s.SubscriptionArn} selectable="none" onRefresh={load}
        actions={<Button variant="primary" onClick={() => setSub(true)}>Create subscription</Button>}
        columns={[
          { key: "Protocol", header: "Protocol" },
          { key: "Endpoint", header: "Endpoint" },
          { key: "SubscriptionArn", header: "ID", render: (s) => s.SubscriptionArn.split(":").pop() },
          { key: "_d", header: "", render: (s) => <Button variant="link" onClick={async () => { try { await aws("sns", "Unsubscribe", { SubscriptionArn: s.SubscriptionArn }); load(); } catch (e) { toast.error(e); } }}>Delete</Button> },
        ]} />
      <Container title="Topic attributes"><JsonView value={attrs} /></Container>
      <Modal open={sub} onClose={() => setSub(false)} title="Create subscription" footer={<><Button variant="link" onClick={() => setSub(false)}>Cancel</Button><Button variant="primary" disabled={!sf.endpoint} onClick={async () => {
        try {
          const Attributes: Record<string, string> = {};
          if (sf.raw) Attributes.RawMessageDelivery = "true";
          if (sf.filter.trim()) Attributes.FilterPolicy = JSON.stringify(JSON.parse(sf.filter));
          await aws("sns", "Subscribe", { TopicArn: arn, Protocol: sf.protocol, Endpoint: sf.endpoint, Attributes, ReturnSubscriptionArn: true });
          toast.success("Subscription created"); setSub(false); load();
        } catch (e) { toast.error(e); }
      }}>Create subscription</Button></>}>
        <Field label="Protocol"><Select value={sf.protocol} onChange={(e) => setSf({ ...sf, protocol: e.target.value, endpoint: "" })} options={["sqs", "lambda", "http", "https", "email", "sms", "application", "firehose"]} /></Field>
        {sf.protocol === "sqs" && <Field label="Queue"><Select value={sf.endpoint} onChange={(e) => setSf({ ...sf, endpoint: e.target.value })} options={[{ value: "", label: "Choose…" }, ...queues]} /></Field>}
        {sf.protocol === "lambda" && <Field label="Function"><Select value={sf.endpoint} onChange={(e) => setSf({ ...sf, endpoint: e.target.value })} options={[{ value: "", label: "Choose…" }, ...lambdas]} /></Field>}
        <Field label="Endpoint"><Input value={sf.endpoint} onChange={(e) => setSf({ ...sf, endpoint: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sf.raw} onChange={(e) => setSf({ ...sf, raw: e.target.checked })} /> Enable raw message delivery</label>
        <Field label="Filter policy (JSON, optional)"><Textarea value={sf.filter} onChange={(e) => setSf({ ...sf, filter: e.target.value })} className="!min-h-[80px]" placeholder='{"eventType": ["order_placed"]}' /></Field>
      </Modal>
    </div>
  );
}
