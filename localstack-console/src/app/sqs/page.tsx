"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAws } from "@/lib/connection";
import { Badge, Breadcrumbs, Button, ConfirmDelete, DataTable, Field, Input, Modal, PageHeader, Select, Toggle, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

export default function SqsPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await aws("sqs", "ListQueues", { MaxResults: 1000 });
      const urls: string[] = d.QueueUrls ?? [];
      setRows(await Promise.all(urls.map(async (url) => {
        const a = await aws("sqs", "GetQueueAttributes", { QueueUrl: url, AttributeNames: ["All"] }).catch(() => ({ Attributes: {} }));
        return { url, name: url.split("/").pop(), ...a.Attributes };
      })));
      setError(null);
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon SQS", href: "/sqs" }, { label: "Queues" }]} />
      <PageHeader title="Queues" description="Standard and FIFO message queues." />
      <DataTable
        title="Queues" rows={rows} loading={loading} error={error} onRefresh={load} rowKey={(q) => q.url} selectable="multi" selected={sel} onSelect={setSel}
        actions={<>
          <Button disabled={!sel.length} onClick={async () => { for (const u of sel) { try { await aws("sqs", "PurgeQueue", { QueueUrl: u }); } catch (e) { toast.error(e); } } toast.success("Purged"); load(); }}>Purge</Button>
          <Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button>
          <Button variant="primary" onClick={() => setCreate(true)}>Create queue</Button>
        </>}
        emptyAction={<Button onClick={() => setCreate(true)}>Create queue</Button>}
        columns={[
          { key: "name", header: "Name", render: (q) => <Link className="text-[#0972d3] hover:underline" href={`/sqs/${encodeURIComponent(q.url)}`}>{q.name}</Link> },
          { key: "FifoQueue", header: "Type", render: (q) => <Badge tone={q.FifoQueue === "true" ? "blue" : "gray"}>{q.FifoQueue === "true" ? "FIFO" : "Standard"}</Badge> },
          { key: "ApproximateNumberOfMessages", header: "Available", sortValue: (q) => +q.ApproximateNumberOfMessages },
          { key: "ApproximateNumberOfMessagesNotVisible", header: "In flight", sortValue: (q) => +q.ApproximateNumberOfMessagesNotVisible },
          { key: "ApproximateNumberOfMessagesDelayed", header: "Delayed" },
          { key: "RedrivePolicy", header: "DLQ", render: (q) => (q.RedrivePolicy ? JSON.parse(q.RedrivePolicy).deadLetterTargetArn.split(":").pop() : "-") },
          { key: "CreatedTimestamp", header: "Created", render: (q) => fmtDate(+q.CreatedTimestamp) },
        ]}
      />
      <CreateQueue open={create} onClose={() => setCreate(false)} onDone={load} queues={rows ?? []} />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete queues" resource={sel.map((u) => u.split("/").pop()).join(", ")} onConfirm={async () => {
        for (const u of sel) { try { await aws("sqs", "DeleteQueue", { QueueUrl: u }); } catch (e) { toast.error(e); } }
        setSel([]); load();
      }} />
    </div>
  );
}

function CreateQueue({ open, onClose, onDone, queues }: { open: boolean; onClose: () => void; onDone: () => void; queues: any[] }) {
  const aws = useAws();
  const toast = useToast();
  const [f, setF] = useState({ name: "", fifo: false, dedup: false, visibility: "30", retention: "345600", delay: "0", maxSize: "262144", wait: "0", dlq: "", maxReceive: "3" });
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const name = f.fifo && !f.name.endsWith(".fifo") ? `${f.name}.fifo` : f.name;
  return (
    <Modal open={open} onClose={onClose} title="Create queue" size="lg" footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!f.name} onClick={async () => {
      setBusy(true);
      try {
        const attrs: Record<string, string> = { VisibilityTimeout: f.visibility, MessageRetentionPeriod: f.retention, DelaySeconds: f.delay, MaximumMessageSize: f.maxSize, ReceiveMessageWaitTimeSeconds: f.wait };
        if (f.fifo) { attrs.FifoQueue = "true"; if (f.dedup) attrs.ContentBasedDeduplication = "true"; }
        if (f.dlq) attrs.RedrivePolicy = JSON.stringify({ deadLetterTargetArn: f.dlq, maxReceiveCount: +f.maxReceive });
        await aws("sqs", "CreateQueue", { QueueName: name, Attributes: attrs });
        toast.success(`Queue ${name} created`); onDone(); onClose();
      } catch (e) { toast.error(e); } finally { setBusy(false); }
    }}>Create queue</Button></>}>
      <div className="flex gap-6">
        <label className="flex items-center gap-1.5 text-sm"><input type="radio" checked={!f.fifo} onChange={() => set("fifo", false)} /> Standard</label>
        <label className="flex items-center gap-1.5 text-sm"><input type="radio" checked={f.fifo} onChange={() => set("fifo", true)} /> FIFO</label>
      </div>
      <Field label="Name" hint={f.fifo ? "'.fifo' suffix is added automatically" : undefined}><Input value={f.name} onChange={(e) => set("name", e.target.value)} autoFocus /></Field>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Visibility timeout (s)"><Input type="number" value={f.visibility} onChange={(e) => set("visibility", e.target.value)} /></Field>
        <Field label="Message retention (s)"><Input type="number" value={f.retention} onChange={(e) => set("retention", e.target.value)} /></Field>
        <Field label="Delivery delay (s)"><Input type="number" value={f.delay} onChange={(e) => set("delay", e.target.value)} /></Field>
        <Field label="Maximum message size (bytes)"><Input type="number" value={f.maxSize} onChange={(e) => set("maxSize", e.target.value)} /></Field>
        <Field label="Receive wait time (s)"><Input type="number" value={f.wait} onChange={(e) => set("wait", e.target.value)} /></Field>
      </div>
      {f.fifo && <Toggle checked={f.dedup} onChange={(v) => set("dedup", v)} label="Content-based deduplication" />}
      <div className="grid gap-3 md:grid-cols-[1fr_160px]">
        <Field label="Dead-letter queue"><Select value={f.dlq} onChange={(e) => set("dlq", e.target.value)} options={[{ value: "", label: "None" }, ...queues.filter((q) => (q.FifoQueue === "true") === f.fifo).map((q) => ({ value: q.QueueArn, label: q.name }))]} /></Field>
        <Field label="Max receives"><Input type="number" value={f.maxReceive} onChange={(e) => set("maxReceive", e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
