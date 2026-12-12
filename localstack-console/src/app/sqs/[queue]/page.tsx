"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, Container, DataTable, Field, Input, JsonView, KeyValue, KVEditor, Modal, PageHeader, Tabs, Textarea, useToast } from "@/components/ui";
import { fmtDate, pretty, tryJson } from "@/lib/util";

export default function QueuePage() {
  const { queue } = useParams<{ queue: string }>();
  const url = decodeURIComponent(queue);
  const name = url.split("/").pop()!;
  const aws = useAws();
  const toast = useToast();
  const [attrs, setAttrs] = useState<any>({});
  const [tab, setTab] = useState("messages");
  const load = useCallback(() => aws("sqs", "GetQueueAttributes", { QueueUrl: url, AttributeNames: ["All"] }).then((d) => setAttrs(d.Attributes ?? {})).catch(toast.error), [aws, url, toast.error]);
  useEffect(() => { load(); }, [load]);
  const fifo = attrs.FifoQueue === "true";
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon SQS", href: "/sqs" }, { label: "Queues", href: "/sqs" }, { label: name }]} />
      <PageHeader title={name} actions={<Button onClick={async () => { try { await aws("sqs", "PurgeQueue", { QueueUrl: url }); toast.success("Queue purged"); load(); } catch (e) { toast.error(e); } }}>Purge</Button>} />
      <Container title="Details">
        <KeyValue cols={4} items={[
          { label: "Type", value: fifo ? "FIFO" : "Standard" },
          { label: "URL", value: url, copy: url },
          { label: "ARN", value: attrs.QueueArn, copy: attrs.QueueArn },
          { label: "Messages available", value: attrs.ApproximateNumberOfMessages },
          { label: "In flight", value: attrs.ApproximateNumberOfMessagesNotVisible },
          { label: "Delayed", value: attrs.ApproximateNumberOfMessagesDelayed },
          { label: "Visibility timeout", value: `${attrs.VisibilityTimeout}s` },
          { label: "Created", value: fmtDate(+attrs.CreatedTimestamp) },
        ]} />
      </Container>
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "messages", label: "Send and receive messages" }, { id: "config", label: "Configuration" }, { id: "policy", label: "Access policy" }, { id: "redrive", label: "Dead-letter queue" }]} />
      {tab === "messages" && <Messages url={url} fifo={fifo} onChange={load} />}
      {tab === "config" && <Config url={url} attrs={attrs} onChange={load} />}
      {tab === "policy" && <AttrJson url={url} attr="Policy" value={attrs.Policy} onChange={load} template={{ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: "*", Action: "sqs:SendMessage", Resource: attrs.QueueArn }] }} />}
      {tab === "redrive" && <AttrJson url={url} attr="RedrivePolicy" value={attrs.RedrivePolicy} onChange={load} template={{ deadLetterTargetArn: "arn:aws:sqs:us-east-1:000000000000:my-dlq", maxReceiveCount: 3 }} />}
    </div>
  );
}

function Messages({ url, fifo, onChange }: { url: string; fifo: boolean; onChange: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [body, setBody] = useState('{\n  "hello": "world"\n}');
  const [group, setGroup] = useState("default");
  const [dedup, setDedup] = useState("");
  const [delay, setDelay] = useState("0");
  const [attrs, setAttrs] = useState<{ k: string; v: string }[]>([]);
  const [msgs, setMsgs] = useState<any[]>([]);
  const [polling, setPolling] = useState(false);
  const [view, setView] = useState<any>(null);
  const [batch, setBatch] = useState("1");
  const send = async () => {
    try {
      const n = Math.max(1, Math.min(100, +batch || 1));
      for (let i = 0; i < n; i++) {
        await aws("sqs", "SendMessage", {
          QueueUrl: url, MessageBody: body,
          DelaySeconds: fifo ? undefined : +delay,
          MessageGroupId: fifo ? group : undefined,
          MessageDeduplicationId: fifo && dedup ? `${dedup}${n > 1 ? `-${i}` : ""}` : fifo ? `${Date.now()}-${i}` : undefined,
          MessageAttributes: attrs.length ? Object.fromEntries(attrs.filter((a) => a.k).map((a) => [a.k, { DataType: "String", StringValue: a.v }])) : undefined,
        });
      }
      toast.success(`Sent ${n} message(s)`); onChange();
    } catch (e) { toast.error(e); }
  };
  const poll = async () => {
    setPolling(true);
    try {
      const d = await aws("sqs", "ReceiveMessage", { QueueUrl: url, MaxNumberOfMessages: 10, WaitTimeSeconds: 2, VisibilityTimeout: 30, AttributeNames: ["All"], MessageAttributeNames: ["All"] });
      const got = d.Messages ?? [];
      setMsgs((m) => [...got, ...m.filter((x) => !got.some((g: any) => g.MessageId === x.MessageId))]);
      if (!got.length) toast.info("No messages available");
      onChange();
    } catch (e) { toast.error(e); } finally { setPolling(false); }
  };
  return (
    <div className="space-y-5">
      <Container title="Send message" actions={<><Input className="!w-24" type="number" value={batch} onChange={(e) => setBatch(e.target.value)} title="How many copies" /><Button variant="primary" onClick={send}>Send message</Button></>}>
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {fifo ? <>
            <Field label="Message group ID"><Input value={group} onChange={(e) => setGroup(e.target.value)} /></Field>
            <Field label="Deduplication ID" hint="Blank = auto"><Input value={dedup} onChange={(e) => setDedup(e.target.value)} /></Field>
          </> : <Field label="Delivery delay (s)"><Input type="number" value={delay} onChange={(e) => setDelay(e.target.value)} /></Field>}
        </div>
        <div className="mt-3"><Field label="Message attributes (String)"><KVEditor value={attrs} onChange={setAttrs} keyLabel="Name" /></Field></div>
      </Container>
      <DataTable
        title="Received messages" rows={msgs} rowKey={(m) => m.MessageId} selectable="none"
        description="Received messages stay invisible for 30 seconds unless deleted."
        actions={<><Button onClick={() => setMsgs([])}>Clear list</Button><Button variant="primary" loading={polling} onClick={poll}>Poll for messages</Button></>}
        columns={[
          { key: "MessageId", header: "ID", render: (m) => <button className="text-[#0972d3] hover:underline" onClick={() => setView(m)}>{m.MessageId}</button> },
          { key: "Body", header: "Body" },
          { key: "sent", header: "Sent", render: (m) => fmtDate(+m.Attributes?.SentTimestamp) },
          { key: "rc", header: "Receive count", render: (m) => m.Attributes?.ApproximateReceiveCount },
          { key: "_d", header: "", render: (m) => <Button variant="link" onClick={async () => { try { await aws("sqs", "DeleteMessage", { QueueUrl: url, ReceiptHandle: m.ReceiptHandle }); setMsgs((x) => x.filter((y) => y.MessageId !== m.MessageId)); onChange(); } catch (e) { toast.error(e); } }}>Delete</Button> },
        ]}
      />
      <Modal open={!!view} onClose={() => setView(null)} title="Message" size="lg">
        {view && <><Field label="Body"><JsonView value={pretty(view.Body)} /></Field><Field label="Full message"><JsonView value={view} /></Field></>}
      </Modal>
    </div>
  );
}

function Config({ url, attrs, onChange }: { url: string; attrs: any; onChange: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const keys = ["VisibilityTimeout", "MessageRetentionPeriod", "DelaySeconds", "MaximumMessageSize", "ReceiveMessageWaitTimeSeconds"];
  const [f, setF] = useState<Record<string, string>>({});
  useEffect(() => setF(Object.fromEntries(keys.map((k) => [k, attrs[k] ?? ""]))), // eslint-disable-next-line react-hooks/exhaustive-deps
  [attrs]);
  return (
    <Container title="Configuration" actions={<Button variant="primary" onClick={async () => { try { await aws("sqs", "SetQueueAttributes", { QueueUrl: url, Attributes: f }); toast.success("Saved"); onChange(); } catch (e) { toast.error(e); } }}>Save</Button>}>
      <div className="grid gap-3 md:grid-cols-3">{keys.map((k) => <Field key={k} label={k}><Input value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>)}</div>
      <div className="mt-4"><JsonView value={attrs} /></div>
    </Container>
  );
}

function AttrJson({ url, attr, value, onChange, template }: { url: string; attr: string; value?: string; onChange: () => void; template: any }) {
  const aws = useAws();
  const toast = useToast();
  const [text, setText] = useState<string | null>(null);
  const p = text != null ? tryJson(text) : null;
  return (
    <Container title={attr} actions={text == null ? <Button onClick={() => setText(value ? pretty(value) : pretty(template))}>Edit</Button> : <><Button variant="link" onClick={() => setText(null)}>Cancel</Button><Button variant="primary" disabled={!p?.ok} onClick={async () => {
      try { await aws("sqs", "SetQueueAttributes", { QueueUrl: url, Attributes: { [attr]: text!.trim() ? JSON.stringify(JSON.parse(text!)) : "" } }); toast.success("Saved"); setText(null); onChange(); } catch (e) { toast.error(e); }
    }}>Save</Button></>}>
      {text != null ? <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-[240px]" /> : value ? <JsonView value={pretty(value)} /> : <Alert type="info">Not configured.</Alert>}
    </Container>
  );
}
