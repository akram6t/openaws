"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, Container, DataTable, Field, Input, JsonView, KeyValue, Modal, PageHeader, Select, Tabs, Textarea, useToast } from "@/components/ui";
import { fmtDate, pretty } from "@/lib/util";

interface Attr { name: string; type: "String" | "Number" | "Binary"; value: string }

export default function SendReceivePage() {
  const { queue } = useParams<{ queue: string }>();
  const url = decodeURIComponent(queue);
  const name = url.split("/").pop()!;
  const fifo = name.endsWith(".fifo");
  const aws = useAws();
  const toast = useToast();
  const [body, setBody] = useState("Hello from OpenAWS");
  const [group, setGroup] = useState("group-1");
  const [dedup, setDedup] = useState("");
  const [delay, setDelay] = useState("0");
  const [attrs, setAttrs] = useState<Attr[]>([]);
  const [counts, setCounts] = useState<any>({});
  const [msgs, setMsgs] = useState<any[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [duration, setDuration] = useState("20");
  const [maxCount, setMaxCount] = useState("10");
  const [polling, setPolling] = useState(false);
  const [progress, setProgress] = useState(0);
  const [view, setView] = useState<any>(null);
  const [viewTab, setViewTab] = useState("body");
  const stop = useRef(false);
  const loadCounts = useCallback(() => aws("sqs", "GetQueueAttributes", { QueueUrl: url, AttributeNames: ["ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible", "ApproximateNumberOfMessagesDelayed", "ContentBasedDeduplication", "VisibilityTimeout"] }).then((d) => setCounts(d.Attributes ?? {})).catch(() => {}), [aws, url]);
  useEffect(() => { loadCounts(); }, [loadCounts]);
  const cbd = counts.ContentBasedDeduplication === "true";

  const send = async () => {
    try {
      const d = await aws("sqs", "SendMessage", {
        QueueUrl: url, MessageBody: body,
        DelaySeconds: fifo ? undefined : +delay || undefined,
        MessageGroupId: fifo ? group : undefined,
        MessageDeduplicationId: fifo ? (dedup || (cbd ? undefined : `${Date.now()}`)) : undefined,
        MessageAttributes: attrs.filter((x) => x.name).length ? Object.fromEntries(attrs.filter((x) => x.name).map((x) => [x.name, x.type === "Binary" ? { DataType: "Binary", BinaryValue: { $text: x.value } } : { DataType: x.type, StringValue: x.value }])) : undefined,
      });
      toast.success(`Your message has been sent and is ready to be received. Message ID: ${d.MessageId}`);
      loadCounts();
    } catch (e) { toast.error(e); }
  };
  const poll = async () => {
    setPolling(true); stop.current = false; setProgress(0);
    const end = Date.now() + +duration * 1000;
    const limit = +maxCount || 10;
    let got = 0;
    try {
      while (!stop.current && Date.now() < end && got < limit) {
        const d = await aws("sqs", "ReceiveMessage", { QueueUrl: url, MaxNumberOfMessages: Math.min(10, limit - got), WaitTimeSeconds: Math.min(5, Math.ceil((end - Date.now()) / 1000)), AttributeNames: ["All"], MessageAttributeNames: ["All"] });
        const batch = d.Messages ?? [];
        got += batch.length;
        if (batch.length) setMsgs((m) => [...batch.map((x: any) => ({ ...x, receivedAt: Date.now() })), ...m.filter((x) => !batch.some((b: any) => b.MessageId === x.MessageId))]);
        setProgress(Math.min(100, Math.round(((+duration * 1000 - (end - Date.now())) / (+duration * 1000)) * 100)));
      }
    } catch (e) { toast.error(e); } finally { setPolling(false); setProgress(100); loadCounts(); }
  };
  const del = async (ids: string[]) => {
    const items = msgs.filter((m) => ids.includes(m.MessageId));
    try {
      for (let i = 0; i < items.length; i += 10) await aws("sqs", "DeleteMessageBatch", { QueueUrl: url, Entries: items.slice(i, i + 10).map((m, j) => ({ Id: String(j), ReceiptHandle: m.ReceiptHandle })) });
      setMsgs((x) => x.filter((m) => !ids.includes(m.MessageId))); setSel([]); toast.success(`Deleted ${items.length} message(s)`); loadCounts();
    } catch (e) { toast.error(e); }
  };
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon SQS", href: "/sqs" }, { label: "Queues", href: "/sqs" }, { label: name, href: `/sqs/${encodeURIComponent(url)}` }, { label: "Send and receive messages" }]} />
      <PageHeader title="Send and receive messages" description={`Send messages to and receive messages from ${name}.`} />
      <Container title={`Send message`} actions={<><Button onClick={() => { setBody(""); setAttrs([]); }}>Clear content</Button><Button variant="primary" disabled={!body} onClick={send}>Send message</Button></>}>
        <Field label="Message body"><Textarea value={body} onChange={(e) => setBody(e.target.value)} className="!min-h-[140px]" /></Field>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {fifo ? <>
            <Field label="Message group ID"><Input value={group} onChange={(e) => setGroup(e.target.value)} /></Field>
            <Field label="Message deduplication ID" hint={cbd ? "Optional: content-based deduplication is on" : "Blank: a timestamp is used"}><Input value={dedup} onChange={(e) => setDedup(e.target.value)} /></Field>
          </> : <Field label="Delivery delay (seconds)" hint="0 to 900"><Input type="number" value={delay} onChange={(e) => setDelay(e.target.value)} /></Field>}
        </div>
        <div className="mt-4 space-y-2">
          <div className="text-sm font-bold">Message attributes <i className="font-normal text-slate-500">- optional</i></div>
          {attrs.map((x, i) => (
            <div key={i} className="grid grid-cols-[1fr_140px_1fr_auto] gap-2">
              <Input placeholder="Name" value={x.name} onChange={(e) => setAttrs(attrs.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
              <Select value={x.type} onChange={(e) => setAttrs(attrs.map((y, j) => (j === i ? { ...y, type: e.target.value as Attr["type"] } : y)))} options={["String", "Number", "Binary"]} />
              <Input placeholder="Value" value={x.value} onChange={(e) => setAttrs(attrs.map((y, j) => (j === i ? { ...y, value: e.target.value } : y)))} />
              <Button onClick={() => setAttrs(attrs.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
          <Button disabled={attrs.length >= 10} onClick={() => setAttrs([...attrs, { name: "", type: "String", value: "" }])}>Add attribute</Button>
        </div>
      </Container>
      <Container title="Receive messages" description={`Messages available: ${counts.ApproximateNumberOfMessages ?? "-"} · In flight: ${counts.ApproximateNumberOfMessagesNotVisible ?? "-"} · Delayed: ${counts.ApproximateNumberOfMessagesDelayed ?? "-"}`}
        actions={<><Button onClick={() => { setMsgs([]); setSel([]); }}>Clear</Button>{polling ? <Button onClick={() => { stop.current = true; }}>Stop polling</Button> : <Button variant="primary" onClick={poll}>Poll for messages</Button>}</>}>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Polling duration (seconds)"><Input type="number" value={duration} onChange={(e) => setDuration(e.target.value)} /></Field>
          <Field label="Maximum message count"><Input type="number" value={maxCount} onChange={(e) => setMaxCount(e.target.value)} /></Field>
          <Field label="Polling progress"><div className="mt-2 h-2 overflow-hidden rounded bg-slate-200"><div className="h-2 bg-[#0972d3] transition-all" style={{ width: `${polling ? progress : msgs.length ? 100 : 0}%` }} /></div></Field>
        </div>
        <p className="mt-2 text-xs text-slate-500">Received messages are hidden from other consumers for the visibility timeout ({counts.VisibilityTimeout ?? 30}s) unless you delete them.</p>
      </Container>
      <DataTable title={`Messages (${msgs.length})`} rows={msgs} rowKey={(m) => m.MessageId} selectable="multi" selected={sel} onSelect={setSel}
        actions={<Button disabled={!sel.length} onClick={() => del(sel)}>Delete</Button>}
        emptyTitle="No messages" columns={[
          { key: "MessageId", header: "ID", render: (m) => <button className="text-[#0972d3] hover:underline" onClick={() => { setView(m); setViewTab("body"); }}>{m.MessageId}</button> },
          { key: "sent", header: "Sent", render: (m) => fmtDate(+m.Attributes?.SentTimestamp) },
          { key: "Body", header: "Size", render: (m) => `${new Blob([m.Body]).size} bytes` },
          { key: "rc", header: "Receive count", render: (m) => m.Attributes?.ApproximateReceiveCount },
          ...(fifo ? [{ key: "g", header: "Group ID", render: (m: any) => m.Attributes?.MessageGroupId }] : []),
        ]} />
      <Modal open={!!view} onClose={() => setView(null)} size="lg" title={`Message: ${view?.MessageId ?? ""}`} footer={<><Button onClick={() => { del([view.MessageId]); setView(null); }}>Delete</Button><Button variant="primary" onClick={() => setView(null)}>Done</Button></>}>
        {view && <>
          <Tabs active={viewTab} onChange={setViewTab} tabs={[{ id: "body", label: "Body" }, { id: "attributes", label: "Attributes" }, { id: "details", label: "Details" }]} />
          {viewTab === "body" && <JsonView value={pretty(view.Body)} />}
          {viewTab === "attributes" && (Object.keys(view.MessageAttributes ?? {}).length ? <DataTable rows={Object.entries(view.MessageAttributes).map(([k, v]: any) => ({ k, t: v.DataType, v: v.StringValue ?? v.BinaryValue?.$text ?? "" }))} rowKey={(r) => r.k} selectable="none" columns={[{ key: "k", header: "Name" }, { key: "t", header: "Type" }, { key: "v", header: "Value" }]} /> : <Alert type="info">No message attributes.</Alert>)}
          {viewTab === "details" && <KeyValue cols={2} items={[
            { label: "Message ID", value: view.MessageId, copy: view.MessageId }, { label: "MD5 of body", value: view.MD5OfBody },
            { label: "Sent", value: fmtDate(+view.Attributes?.SentTimestamp) }, { label: "First received", value: fmtDate(+view.Attributes?.ApproximateFirstReceiveTimestamp) },
            { label: "Receive count", value: view.Attributes?.ApproximateReceiveCount }, { label: "Sender", value: view.Attributes?.SenderId },
            ...(fifo ? [{ label: "Group ID", value: view.Attributes?.MessageGroupId }, { label: "Deduplication ID", value: view.Attributes?.MessageDeduplicationId }, { label: "Sequence number", value: view.Attributes?.SequenceNumber }] : []),
          ]} />}
        </>}
      </Modal>
    </div>
  );
}
