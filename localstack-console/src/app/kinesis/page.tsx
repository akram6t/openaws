"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useAws } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, Container, DataTable, Field, Input, JsonView, KeyValue, Modal, PageHeader, Select, StatusText, Textarea, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

export default function KinesisPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState(false);
  const [f, setF] = useState({ name: "", mode: "ON_DEMAND", shards: "1" });
  const [detail, setDetail] = useState<any>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await aws("kinesis", "ListStreams", {});
      setRows(await Promise.all((d.StreamNames ?? []).map((n: string) => aws("kinesis", "DescribeStreamSummary", { StreamName: n }).then((x) => x.StreamDescriptionSummary).catch(() => ({ StreamName: n })))));
    } catch (e) { toast.error(e); } finally { setLoading(false); }
  }, [aws, toast.error]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Kinesis", href: "/kinesis" }, { label: "Data streams" }]} />
      <PageHeader title="Data streams" />
      <DataTable title="Data streams" rows={rows} loading={loading} onRefresh={load} rowKey={(s) => s.StreamName} selected={sel} onSelect={setSel}
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => setCreate(true)}>Create data stream</Button></>}
        columns={[
          { key: "StreamName", header: "Name", render: (s) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(s); }}>{s.StreamName}</button> },
          { key: "StreamStatus", header: "Status", render: (s) => <StatusText status={s.StreamStatus} /> },
          { key: "mode", header: "Capacity mode", render: (s) => s.StreamModeDetails?.StreamMode ?? "PROVISIONED" },
          { key: "OpenShardCount", header: "Open shards" },
          { key: "RetentionPeriodHours", header: "Retention (h)" },
          { key: "StreamCreationTimestamp", header: "Created", render: (s) => fmtDate(s.StreamCreationTimestamp) },
        ]} />
      <Modal open={create} onClose={() => setCreate(false)} title="Create data stream" footer={<><Button variant="link" onClick={() => setCreate(false)}>Cancel</Button><Button variant="primary" disabled={!f.name} onClick={async () => {
        try { await aws("kinesis", "CreateStream", { StreamName: f.name, StreamModeDetails: { StreamMode: f.mode }, ...(f.mode === "PROVISIONED" ? { ShardCount: +f.shards } : {}) }); setCreate(false); setTimeout(load, 800); } catch (e) { toast.error(e); }
      }}>Create</Button></>}>
        <Field label="Stream name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Capacity mode"><Select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })} options={["ON_DEMAND", "PROVISIONED"]} /></Field>
        {f.mode === "PROVISIONED" && <Field label="Shards"><Input type="number" value={f.shards} onChange={(e) => setF({ ...f, shards: e.target.value })} /></Field>}
      </Modal>
      {detail && <StreamDetail s={detail} onClose={() => setDetail(null)} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete stream" resource={sel[0] ?? ""} onConfirm={async () => { try { await aws("kinesis", "DeleteStream", { StreamName: sel[0], EnforceConsumerDeletion: true }); setSel([]); setTimeout(load, 500); } catch (e) { toast.error(e); } }} />
    </div>
  );
}

function StreamDetail({ s, onClose }: { s: any; onClose: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [data, setData] = useState('{"hello":"kinesis"}');
  const [pk, setPk] = useState("pk-1");
  const [records, setRecords] = useState<any[]>([]);
  const [shards, setShards] = useState<any[]>([]);
  useEffect(() => { aws("kinesis", "ListShards", { StreamName: s.StreamName }).then((d) => setShards(d.Shards ?? [])).catch(toast.error); }, [aws, s.StreamName, toast.error]);
  const read = async () => {
    try {
      const out: any[] = [];
      for (const sh of shards) {
        const it = await aws("kinesis", "GetShardIterator", { StreamName: s.StreamName, ShardId: sh.ShardId, ShardIteratorType: "TRIM_HORIZON" });
        const r = await aws("kinesis", "GetRecords", { ShardIterator: it.ShardIterator, Limit: 100 });
        out.push(...(r.Records ?? []).map((x: any) => ({ ...x, shard: sh.ShardId, text: x.Data?.$text ?? x.Data?.$binary })));
      }
      setRecords(out);
    } catch (e) { toast.error(e); }
  };
  return (
    <Modal open onClose={onClose} title={s.StreamName} size="xl">
      <KeyValue items={[{ label: "ARN", value: s.StreamARN, copy: s.StreamARN }, { label: "Shards", value: shards.length }, { label: "Encryption", value: s.EncryptionType }]} />
      <Container title="Put record" actions={<Button variant="primary" onClick={async () => { try { const r = await aws("kinesis", "PutRecord", { StreamName: s.StreamName, PartitionKey: pk, Data: { $text: data } }); toast.success(`Seq ${r.SequenceNumber} on ${r.ShardId}`); } catch (e) { toast.error(e); } }}>Put record</Button>}>
        <Field label="Partition key"><Input value={pk} onChange={(e) => setPk(e.target.value)} /></Field>
        <Textarea className="mt-3 !min-h-[80px]" value={data} onChange={(e) => setData(e.target.value)} />
      </Container>
      <DataTable title="Records (from TRIM_HORIZON, 100 per shard)" rows={records} rowKey={(r) => r.SequenceNumber} selectable="none" actions={<Button onClick={read}>Read records</Button>}
        columns={[{ key: "shard", header: "Shard" }, { key: "PartitionKey", header: "Partition key" }, { key: "text", header: "Data" }, { key: "ApproximateArrivalTimestamp", header: "Arrived", render: (r) => fmtDate(r.ApproximateArrivalTimestamp) }]} />
      <JsonView value={shards} />
    </Modal>
  );
}
