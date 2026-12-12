"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, ConfirmDelete, Container, DataTable, Field, Input, JsonView, KeyValue, Modal, PageHeader, Select, StatusText, Tabs, Textarea, Toggle, useToast } from "@/components/ui";
import { fmtBytes, fmtDate, marshall, tryJson, unmarshall } from "@/lib/util";

export default function TablePage() {
  const { table: raw } = useParams<{ table: string }>();
  const table = decodeURIComponent(raw);
  const aws = useAws();
  const [desc, setDesc] = useState<any>();
  const [tab, setTab] = useState("items");
  const load = useCallback(() => aws("dynamodb", "DescribeTable", { TableName: table }).then((d) => setDesc(d.Table)).catch(() => {}), [aws, table]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "DynamoDB", href: "/dynamodb" }, { label: "Tables", href: "/dynamodb" }, { label: table }]} />
      <PageHeader title={table} info={desc && <StatusText status={desc.TableStatus} />} />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "items", label: "Explore items" }, { id: "overview", label: "Overview" }, { id: "indexes", label: "Indexes" }, { id: "partiql", label: "PartiQL editor" }, { id: "settings", label: "Additional settings" }]} />
      {tab === "items" && desc && <Items table={table} desc={desc} />}
      {tab === "overview" && desc && <Overview desc={desc} />}
      {tab === "indexes" && desc && <Indexes desc={desc} onChange={load} />}
      {tab === "partiql" && <PartiQL table={table} />}
      {tab === "settings" && desc && <Settings desc={desc} onChange={load} />}
    </div>
  );
}

function Overview({ desc }: { desc: any }) {
  return (
    <div className="space-y-5">
      <Container title="General information">
        <KeyValue items={[
          { label: "Partition key", value: desc.KeySchema?.find((k: any) => k.KeyType === "HASH")?.AttributeName },
          { label: "Sort key", value: desc.KeySchema?.find((k: any) => k.KeyType === "RANGE")?.AttributeName ?? "-" },
          { label: "Capacity mode", value: desc.BillingModeSummary?.BillingMode ?? "PROVISIONED" },
          { label: "Item count", value: desc.ItemCount },
          { label: "Table size", value: fmtBytes(desc.TableSizeBytes) },
          { label: "Created", value: fmtDate(desc.CreationDateTime) },
          { label: "ARN", value: desc.TableArn, copy: desc.TableArn },
          { label: "Stream", value: desc.StreamSpecification?.StreamEnabled ? desc.StreamSpecification.StreamViewType : "Off" },
          { label: "Latest stream ARN", value: desc.LatestStreamArn ?? "-" },
        ]} />
      </Container>
      <Container title="Raw description"><JsonView value={desc} /></Container>
    </div>
  );
}

function Items({ table, desc }: { table: string; desc: any }) {
  const aws = useAws();
  const toast = useToast();
  const pk = desc.KeySchema.find((k: any) => k.KeyType === "HASH").AttributeName;
  const sk = desc.KeySchema.find((k: any) => k.KeyType === "RANGE")?.AttributeName;
  const indexes = [{ value: "", label: `Table - ${table}` }, ...[...(desc.GlobalSecondaryIndexes ?? []), ...(desc.LocalSecondaryIndexes ?? [])].map((i: any) => ({ value: i.IndexName, label: `Index - ${i.IndexName}` }))];
  const [mode, setMode] = useState<"scan" | "query">("scan");
  const [index, setIndex] = useState("");
  const [pkVal, setPkVal] = useState("");
  const [skOp, setSkOp] = useState("=");
  const [skVal, setSkVal] = useState("");
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState("50");
  const [items, setItems] = useState<any[]>();
  const [lek, setLek] = useState<any>(null);
  const [stack, setStack] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ item: any; isNew: boolean } | null>(null);
  const [del, setDel] = useState(false);
  const [consumed, setConsumed] = useState<string>("");

  const idxDesc = [...(desc.GlobalSecondaryIndexes ?? []), ...(desc.LocalSecondaryIndexes ?? [])].find((i: any) => i.IndexName === index);
  const qpk = idxDesc ? idxDesc.KeySchema.find((k: any) => k.KeyType === "HASH").AttributeName : pk;
  const qsk = idxDesc ? idxDesc.KeySchema.find((k: any) => k.KeyType === "RANGE")?.AttributeName : sk;
  const typeOf = (a: string) => desc.AttributeDefinitions.find((d: any) => d.AttributeName === a)?.AttributeType ?? "S";
  const val = (a: string, v: string) => (typeOf(a) === "N" ? { N: v } : { S: v });

  const run = useCallback(async (start?: any) => {
    setLoading(true);
    try {
      const base: any = { TableName: table, Limit: +limit || undefined, ExclusiveStartKey: start ?? undefined, IndexName: index || undefined, ReturnConsumedCapacity: "TOTAL" };
      let d;
      const names: Record<string, string> = {};
      const values: Record<string, any> = {};
      if (mode === "query") {
        names["#pk"] = qpk; values[":pk"] = val(qpk, pkVal);
        let cond = "#pk = :pk";
        if (qsk && skVal) {
          names["#sk"] = qsk; values[":sk"] = val(qsk, skVal);
          cond += skOp === "begins_with" ? " AND begins_with(#sk, :sk)" : ` AND #sk ${skOp} :sk`;
        }
        d = await aws("dynamodb", "Query", { ...base, KeyConditionExpression: cond, ExpressionAttributeNames: names, ExpressionAttributeValues: values, ...(filter ? { FilterExpression: filter } : {}) });
      } else {
        d = await aws("dynamodb", "Scan", { ...base, ...(filter ? { FilterExpression: filter } : {}) });
      }
      setItems((d.Items ?? []).map((i: any) => ({ raw: i, plain: unmarshall(i) })));
      setLek(d.LastEvaluatedKey ?? null);
      setConsumed(`${d.Count} returned · ${d.ScannedCount} scanned${d.ConsumedCapacity?.CapacityUnits != null ? ` · ${d.ConsumedCapacity.CapacityUnits} RCU` : ""}`);
      setError(null);
      setSel([]);
    } catch (e) { setError(e); } finally { setLoading(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aws, table, mode, index, pkVal, skOp, skVal, filter, limit]);
  useEffect(() => { run(); /* initial scan */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const keyFor = (plain: any) => JSON.stringify(sk ? [plain[pk], plain[sk]] : [plain[pk]]);
  const columns = useMemo(() => {
    const attrs = new Set<string>([pk, ...(sk ? [sk] : [])]);
    (items ?? []).forEach((i) => Object.keys(i.plain).forEach((k) => attrs.add(k)));
    return Array.from(attrs).slice(0, 14).map((a) => ({
      key: a,
      header: a,
      render: (r: any) => {
        const v = r.plain[a];
        const text = v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
        return a === pk ? <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setEditing({ item: r.raw, isNew: false }); }}>{text}</button> : <span className="font-mono text-xs">{text}</span>;
      },
      sortValue: (r: any) => r.plain[a],
    }));
  }, [items, pk, sk]);

  return (
    <div className="space-y-4">
      <Container title="Scan or query items">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-1.5 text-sm"><input type="radio" checked={mode === "scan"} onChange={() => setMode("scan")} /> Scan</label>
            <label className="flex items-center gap-1.5 text-sm"><input type="radio" checked={mode === "query"} onChange={() => setMode("query")} /> Query</label>
            <Select className="!w-72" value={index} onChange={(e) => setIndex(e.target.value)} options={indexes} />
          </div>
          {mode === "query" && (
            <div className="grid gap-3 md:grid-cols-3">
              <Field label={`${qpk} (partition key)`}><Input value={pkVal} onChange={(e) => setPkVal(e.target.value)} placeholder="Enter partition key value" /></Field>
              {qsk && <>
                <Field label={`${qsk} (sort key)`}><Select value={skOp} onChange={(e) => setSkOp(e.target.value)} options={["=", "<", "<=", ">", ">=", "begins_with"]} /></Field>
                <Field label="Value"><Input value={skVal} onChange={(e) => setSkVal(e.target.value)} placeholder="optional" /></Field>
              </>}
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-[1fr_140px]">
            <Field label="Filter expression (optional)" hint="Uses raw attribute names, e.g. attribute_exists(email)"><Input value={filter} onChange={(e) => setFilter(e.target.value)} /></Field>
            <Field label="Page size"><Input type="number" value={limit} onChange={(e) => setLimit(e.target.value)} /></Field>
          </div>
          <div className="flex gap-2">
            <Button variant="primary" loading={loading} disabled={mode === "query" && !pkVal} onClick={() => { setStack([]); run(); }}>Run</Button>
            <Button variant="link" onClick={() => { setPkVal(""); setSkVal(""); setFilter(""); }}>Reset</Button>
          </div>
        </div>
      </Container>
      {consumed && <div className="text-xs text-slate-500">{consumed}</div>}
      <DataTable
        title="Items returned"
        rows={items}
        loading={loading}
        error={error}
        rowKey={(r) => keyFor(r.plain)}
        selectable="multi"
        selected={sel}
        onSelect={setSel}
        pageSize={100}
        actions={
          <>
            <Button disabled={!stack.length} onClick={() => { const prev = stack.slice(0, -1); setStack(prev); run(prev[prev.length - 1]); }}>Previous page</Button>
            <Button disabled={!lek} onClick={() => { setStack([...stack, lek]); run(lek); }}>Next page</Button>
            <Button disabled={sel.length !== 1} onClick={() => { const it = items!.find((i) => keyFor(i.plain) === sel[0]); setEditing({ item: it.raw, isNew: true }); }}>Duplicate</Button>
            <Button disabled={!sel.length} onClick={() => setDel(true)}>Delete items</Button>
            <Button variant="primary" onClick={() => setEditing({ item: marshall({ [pk]: "", ...(sk ? { [sk]: "" } : {}) }), isNew: true })}>Create item</Button>
          </>
        }
        columns={columns}
      />
      {editing && <ItemEditor table={table} item={editing.item} isNew={editing.isNew} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); run(stack[stack.length - 1]); }} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete items" resource={`${sel.length} item(s)`} onConfirm={async () => {
        const keys = sel.map((s) => { const arr = JSON.parse(s); const plain: any = { [pk]: arr[0] }; if (sk) plain[sk] = arr[1]; return marshall(plain); });
        try {
          for (let i = 0; i < keys.length; i += 25) await aws("dynamodb", "BatchWriteItem", { RequestItems: { [table]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })) } });
          toast.success(`Deleted ${keys.length} item(s)`); run(stack[stack.length - 1]);
        } catch (e) { toast.error(e); }
      }} />
    </div>
  );
}

function ItemEditor({ table, item, isNew, onClose, onSaved }: { table: string; item: any; isNew: boolean; onClose: () => void; onSaved: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [ddbJson, setDdbJson] = useState(false);
  const [text, setText] = useState(JSON.stringify(unmarshall(item), null, 2));
  const [busy, setBusy] = useState(false);
  const switchMode = (v: boolean) => {
    const p = tryJson(text);
    if (p.ok) setText(JSON.stringify(v ? marshall(p.value) : unmarshall(p.value), null, 2));
    setDdbJson(v);
  };
  const parsed = tryJson(text);
  return (
    <Modal open onClose={onClose} title={isNew ? "Create item" : "Edit item"} size="lg" footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!parsed.ok} onClick={async () => {
      setBusy(true);
      try {
        const v = (parsed as any).value;
        await aws("dynamodb", "PutItem", { TableName: table, Item: ddbJson ? v : marshall(v) });
        toast.success(isNew ? "Item created" : "Item saved");
        onSaved();
      } catch (e) { toast.error(e); } finally { setBusy(false); }
    }}>{isNew ? "Create item" : "Save changes"}</Button></>}>
      <Toggle checked={ddbJson} onChange={switchMode} label="View DynamoDB JSON" />
      <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-[360px]" />
      {!parsed.ok && <p className="text-xs text-red-600">{parsed.error}</p>}
      {!ddbJson && <p className="text-xs text-slate-500">Plain JSON: strings → S, numbers → N, booleans → BOOL, null → NULL, arrays → L, objects → M. Use DynamoDB JSON for sets and binary.</p>}
    </Modal>
  );
}

function Indexes({ desc, onChange }: { desc: any; onChange: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", pk: "", pkType: "S", sk: "", skType: "S", projection: "ALL" });
  const rows = [...(desc.GlobalSecondaryIndexes ?? []).map((i: any) => ({ ...i, kind: "Global" })), ...(desc.LocalSecondaryIndexes ?? []).map((i: any) => ({ ...i, kind: "Local" }))];
  const [sel, setSel] = useState<string[]>([]);
  return (
    <>
      <DataTable
        title="Secondary indexes"
        rows={rows}
        rowKey={(r) => r.IndexName}
        selected={sel}
        onSelect={setSel}
        actions={<>
          <Button disabled={!sel.length || rows.find((r) => r.IndexName === sel[0])?.kind !== "Global"} onClick={async () => {
            try { await aws("dynamodb", "UpdateTable", { TableName: desc.TableName, GlobalSecondaryIndexUpdates: [{ Delete: { IndexName: sel[0] } }] }); toast.success("Index deleted"); onChange(); } catch (e) { toast.error(e); }
          }}>Delete</Button>
          <Button variant="primary" onClick={() => setOpen(true)}>Create index</Button>
        </>}
        columns={[
          { key: "IndexName", header: "Name" },
          { key: "kind", header: "Type" },
          { key: "IndexStatus", header: "Status", render: (r) => <StatusText status={r.IndexStatus ?? "ACTIVE"} /> },
          { key: "pk", header: "Partition key", render: (r) => r.KeySchema.find((k: any) => k.KeyType === "HASH")?.AttributeName },
          { key: "sk", header: "Sort key", render: (r) => r.KeySchema.find((k: any) => k.KeyType === "RANGE")?.AttributeName ?? "-" },
          { key: "Projection.ProjectionType", header: "Projection" },
          { key: "ItemCount", header: "Items" },
        ]}
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Create global secondary index" footer={<><Button variant="link" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!f.pk} onClick={async () => {
        try {
          const attrs = [{ AttributeName: f.pk, AttributeType: f.pkType }, ...(f.sk ? [{ AttributeName: f.sk, AttributeType: f.skType }] : [])];
          const prov = desc.BillingModeSummary?.BillingMode === "PAY_PER_REQUEST" ? {} : { ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 } };
          await aws("dynamodb", "UpdateTable", {
            TableName: desc.TableName,
            AttributeDefinitions: attrs,
            GlobalSecondaryIndexUpdates: [{ Create: { IndexName: f.name || `${f.pk}-index`, KeySchema: [{ AttributeName: f.pk, KeyType: "HASH" }, ...(f.sk ? [{ AttributeName: f.sk, KeyType: "RANGE" }] : [])], Projection: { ProjectionType: f.projection }, ...prov } }],
          });
          toast.success("Index creating"); setOpen(false); onChange();
        } catch (e) { toast.error(e); }
      }}>Create index</Button></>}>
        <Field label="Index name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={`${f.pk || "attr"}-index`} /></Field>
        <div className="grid grid-cols-[1fr_140px] gap-3">
          <Field label="Partition key"><Input value={f.pk} onChange={(e) => setF({ ...f, pk: e.target.value })} /></Field>
          <Field label="Type"><Select value={f.pkType} onChange={(e) => setF({ ...f, pkType: e.target.value })} options={["S", "N", "B"]} /></Field>
          <Field label="Sort key (optional)"><Input value={f.sk} onChange={(e) => setF({ ...f, sk: e.target.value })} /></Field>
          <Field label="Type"><Select value={f.skType} onChange={(e) => setF({ ...f, skType: e.target.value })} options={["S", "N", "B"]} /></Field>
        </div>
        <Field label="Projection"><Select value={f.projection} onChange={(e) => setF({ ...f, projection: e.target.value })} options={["ALL", "KEYS_ONLY"]} /></Field>
      </Modal>
    </>
  );
}

function PartiQL({ table }: { table: string }) {
  const aws = useAws();
  const [stmt, setStmt] = useState(`SELECT * FROM "${table}"`);
  const [out, setOut] = useState<any>(null);
  const [err, setErr] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4">
      <Container title="PartiQL editor" actions={<Button variant="primary" loading={busy} onClick={async () => {
        setBusy(true);
        try { const d = await aws("dynamodb", "ExecuteStatement", { Statement: stmt }); setOut((d.Items ?? []).map(unmarshall)); setErr(null); } catch (e) { setErr(e); setOut(null); } finally { setBusy(false); }
      }}>Run</Button>}>
        <Textarea value={stmt} onChange={(e) => setStmt(e.target.value)} />
        <p className="mt-1 text-xs text-slate-500">{`Examples: INSERT INTO "${table}" VALUE {'pk':'a1','name':'x'} · UPDATE "${table}" SET name='y' WHERE pk='a1' · DELETE FROM "${table}" WHERE pk='a1'`}</p>
      </Container>
      {err && <Alert type="error" title={err.name}>{err.message}</Alert>}
      {out && <Container title={`Results (${out.length})`}><JsonView value={out} /></Container>}
    </div>
  );
}

function Settings({ desc, onChange }: { desc: any; onChange: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [ttl, setTtl] = useState<any>(null);
  const [ttlAttr, setTtlAttr] = useState("ttl");
  useEffect(() => { aws("dynamodb", "DescribeTimeToLive", { TableName: desc.TableName }).then((d) => { setTtl(d.TimeToLiveDescription); if (d.TimeToLiveDescription?.AttributeName) setTtlAttr(d.TimeToLiveDescription.AttributeName); }).catch(() => {}); }, [aws, desc.TableName]);
  const ttlOn = ttl?.TimeToLiveStatus === "ENABLED";
  const streamOn = !!desc.StreamSpecification?.StreamEnabled;
  return (
    <div className="space-y-5">
      <Container title="Time to Live (TTL)">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="TTL attribute name"><Input value={ttlAttr} onChange={(e) => setTtlAttr(e.target.value)} disabled={ttlOn} /></Field>
          <Button onClick={async () => {
            try { await aws("dynamodb", "UpdateTimeToLive", { TableName: desc.TableName, TimeToLiveSpecification: { AttributeName: ttlAttr, Enabled: !ttlOn } }); toast.success(`TTL ${ttlOn ? "disabled" : "enabled"}`); const d = await aws("dynamodb", "DescribeTimeToLive", { TableName: desc.TableName }); setTtl(d.TimeToLiveDescription); } catch (e) { toast.error(e); }
          }}>{ttlOn ? "Turn off TTL" : "Turn on TTL"}</Button>
          <span className="text-sm text-slate-600">Status: <b>{ttl?.TimeToLiveStatus ?? "DISABLED"}</b></span>
        </div>
      </Container>
      <Container title="DynamoDB stream">
        <div className="flex items-center gap-3">
          <span className="text-sm">Status: <b>{streamOn ? `On (${desc.StreamSpecification.StreamViewType})` : "Off"}</b></span>
          <Button onClick={async () => {
            try { await aws("dynamodb", "UpdateTable", { TableName: desc.TableName, StreamSpecification: streamOn ? { StreamEnabled: false } : { StreamEnabled: true, StreamViewType: "NEW_AND_OLD_IMAGES" } }); toast.success("Stream updated"); onChange(); } catch (e) { toast.error(e); }
          }}>{streamOn ? "Turn off" : "Turn on (new and old images)"}</Button>
        </div>
      </Container>
      <Container title="Capacity mode">
        <div className="flex items-center gap-3">
          <span className="text-sm">Current: <b>{desc.BillingModeSummary?.BillingMode ?? "PROVISIONED"}</b></span>
          <Button onClick={async () => {
            const toOnDemand = desc.BillingModeSummary?.BillingMode !== "PAY_PER_REQUEST";
            try { await aws("dynamodb", "UpdateTable", { TableName: desc.TableName, BillingMode: toOnDemand ? "PAY_PER_REQUEST" : "PROVISIONED", ...(toOnDemand ? {} : { ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 } }) }); toast.success("Capacity mode updated"); onChange(); } catch (e) { toast.error(e); }
          }}>Switch to {desc.BillingModeSummary?.BillingMode === "PAY_PER_REQUEST" ? "provisioned" : "on-demand"}</Button>
        </div>
      </Container>
    </div>
  );
}
