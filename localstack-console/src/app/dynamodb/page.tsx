"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAws } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, Field, Input, Modal, PageHeader, Select, StatusText, Textarea, Toggle, useToast } from "@/components/ui";
import { fmtBytes, tryJson } from "@/lib/util";

export default function DynamoPage() {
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
      const names: string[] = [];
      let start: string | undefined;
      do {
        const d = await aws("dynamodb", "ListTables", { ExclusiveStartTableName: start });
        names.push(...(d.TableNames ?? []));
        start = d.LastEvaluatedTableName;
      } while (start);
      const tables = await Promise.all(names.map((n) => aws("dynamodb", "DescribeTable", { TableName: n }).then((d) => d.Table).catch(() => ({ TableName: n }))));
      setRows(tables);
      setError(null);
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);

  const keyOf = (t: any, type: string) => t.KeySchema?.find((k: any) => k.KeyType === type);
  const attrType = (t: any, name?: string) => t.AttributeDefinitions?.find((a: any) => a.AttributeName === name)?.AttributeType;

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "DynamoDB", href: "/dynamodb" }, { label: "Tables" }]} />
      <PageHeader title="Tables" description="Fully managed NoSQL tables, emulated by LocalStack." />
      <DataTable
        title="Tables"
        rows={rows}
        loading={loading}
        error={error}
        onRefresh={load}
        rowKey={(t) => t.TableName}
        selectable="multi"
        selected={sel}
        onSelect={setSel}
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => setCreate(true)}>Create table</Button></>}
        emptyAction={<Button onClick={() => setCreate(true)}>Create table</Button>}
        columns={[
          { key: "TableName", header: "Name", render: (t) => <Link className="text-[#0972d3] hover:underline" href={`/dynamodb/${encodeURIComponent(t.TableName)}`}>{t.TableName}</Link> },
          { key: "TableStatus", header: "Status", render: (t) => <StatusText status={t.TableStatus} /> },
          { key: "pk", header: "Partition key", render: (t) => { const k = keyOf(t, "HASH"); return k ? `${k.AttributeName} (${attrType(t, k.AttributeName)})` : "-"; } },
          { key: "sk", header: "Sort key", render: (t) => { const k = keyOf(t, "RANGE"); return k ? `${k.AttributeName} (${attrType(t, k.AttributeName)})` : "-"; } },
          { key: "idx", header: "Indexes", render: (t) => (t.GlobalSecondaryIndexes?.length ?? 0) + (t.LocalSecondaryIndexes?.length ?? 0) },
          { key: "ItemCount", header: "Items" },
          { key: "TableSizeBytes", header: "Size", render: (t) => fmtBytes(t.TableSizeBytes) },
          { key: "mode", header: "Capacity mode", render: (t) => t.BillingModeSummary?.BillingMode ?? (t.ProvisionedThroughput?.ReadCapacityUnits ? "PROVISIONED" : "PAY_PER_REQUEST") },
        ]}
      />
      <CreateTable open={create} onClose={() => setCreate(false)} onDone={load} />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${sel.length} table(s)`} resource={sel.join(", ")} onConfirm={async () => {
        for (const t of sel) { try { await aws("dynamodb", "DeleteTable", { TableName: t }); } catch (e) { toast.error(e); } }
        toast.success("Tables deleted"); setSel([]); load();
      }} />
    </div>
  );
}

function CreateTable({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [f, setF] = useState({ name: "", pk: "pk", pkType: "S", sk: "", skType: "S", billing: "PAY_PER_REQUEST", rcu: "5", wcu: "5", stream: false, streamView: "NEW_AND_OLD_IMAGES", gsi: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const gsi = f.gsi.trim() ? tryJson(f.gsi) : { ok: true as const, value: null };
  const submit = async () => {
    setBusy(true);
    try {
      const attrs: Record<string, string> = { [f.pk]: f.pkType };
      const keys: any[] = [{ AttributeName: f.pk, KeyType: "HASH" }];
      if (f.sk) { attrs[f.sk] = f.skType; keys.push({ AttributeName: f.sk, KeyType: "RANGE" }); }
      const gsis = gsi.ok && gsi.value ? (gsi.value as any).GlobalSecondaryIndexes ?? gsi.value : undefined;
      for (const a of (gsi.ok && gsi.value as any)?.AttributeDefinitions ?? []) attrs[a.AttributeName] = a.AttributeType;
      const prov = f.billing === "PROVISIONED" ? { ProvisionedThroughput: { ReadCapacityUnits: +f.rcu, WriteCapacityUnits: +f.wcu } } : {};
      await aws("dynamodb", "CreateTable", {
        TableName: f.name,
        AttributeDefinitions: Object.entries(attrs).map(([AttributeName, AttributeType]) => ({ AttributeName, AttributeType })),
        KeySchema: keys,
        BillingMode: f.billing,
        ...prov,
        GlobalSecondaryIndexes: Array.isArray(gsis) && gsis.length ? gsis.map((g: any) => ({ ...g, ...(f.billing === "PROVISIONED" && !g.ProvisionedThroughput ? prov : {}) })) : undefined,
        StreamSpecification: f.stream ? { StreamEnabled: true, StreamViewType: f.streamView } : undefined,
      });
      toast.success(`Table ${f.name} created`);
      onDone(); onClose();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const types = [{ value: "S", label: "String" }, { value: "N", label: "Number" }, { value: "B", label: "Binary" }];
  return (
    <Modal open={open} onClose={onClose} title="Create table" size="lg" footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!f.name || !f.pk || !gsi.ok} onClick={submit}>Create table</Button></>}>
      <Field label="Table name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} autoFocus /></Field>
      <div className="grid grid-cols-[1fr_160px] gap-3">
        <Field label="Partition key"><Input value={f.pk} onChange={(e) => set("pk", e.target.value)} /></Field>
        <Field label="Type"><Select value={f.pkType} onChange={(e) => set("pkType", e.target.value)} options={types} /></Field>
        <Field label="Sort key (optional)"><Input value={f.sk} onChange={(e) => set("sk", e.target.value)} /></Field>
        <Field label="Type"><Select value={f.skType} onChange={(e) => set("skType", e.target.value)} options={types} /></Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Capacity mode"><Select value={f.billing} onChange={(e) => set("billing", e.target.value)} options={[{ value: "PAY_PER_REQUEST", label: "On-demand" }, { value: "PROVISIONED", label: "Provisioned" }]} /></Field>
        {f.billing === "PROVISIONED" && <><Field label="Read capacity"><Input type="number" value={f.rcu} onChange={(e) => set("rcu", e.target.value)} /></Field><Field label="Write capacity"><Input type="number" value={f.wcu} onChange={(e) => set("wcu", e.target.value)} /></Field></>}
      </div>
      <div className="flex items-center gap-4">
        <Toggle checked={f.stream} onChange={(v) => set("stream", v)} label="DynamoDB stream" />
        {f.stream && <Select className="!w-64" value={f.streamView} onChange={(e) => set("streamView", e.target.value)} options={["NEW_AND_OLD_IMAGES", "NEW_IMAGE", "OLD_IMAGE", "KEYS_ONLY"]} />}
      </div>
      <Field label="Global secondary indexes (optional JSON)" hint='{"AttributeDefinitions":[{"AttributeName":"email","AttributeType":"S"}],"GlobalSecondaryIndexes":[{"IndexName":"email-index","KeySchema":[{"AttributeName":"email","KeyType":"HASH"}],"Projection":{"ProjectionType":"ALL"}}]}'>
        <Textarea value={f.gsi} onChange={(e) => set("gsi", e.target.value)} className="!min-h-[100px]" />
      </Field>
    </Modal>
  );
}
