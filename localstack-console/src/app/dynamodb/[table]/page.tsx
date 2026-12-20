"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { ActionsMenu, Alert, Badge, Breadcrumbs, Button, ConfirmDelete, Container, DataTable, Field, Input, JsonView, KeyValue, Modal, PageHeader, Select, Spinner, StatusText, Tabs, useToast } from "@/components/ui";
import { Checkbox, RadioGroup, TagEditor } from "@/components/form";
import { Items, PartiQL } from "@/components/dynamo";
import { fmtBytes, fmtDate } from "@/lib/util";

export default function TablePage() {
  return <Suspense><TableDetail /></Suspense>;
}

const keyOf = (d: any, t: string) => d?.KeySchema?.find((k: any) => k.KeyType === t)?.AttributeName;
const typeOf = (d: any, n?: string) => ({ S: "String", N: "Number", B: "Binary" } as Record<string, string>)[d?.AttributeDefinitions?.find((a: any) => a.AttributeName === n)?.AttributeType] ?? "";
const modeOf = (d: any) => d?.BillingModeSummary?.BillingMode ?? (d?.ProvisionedThroughput?.ReadCapacityUnits ? "PROVISIONED" : "PAY_PER_REQUEST");

function TableDetail() {
  const { table: raw } = useParams<{ table: string }>();
  const table = decodeURIComponent(raw);
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const tab = params.get("tab") ?? "overview";
  const setTab = (t: string) => router.replace(`/dynamodb/${encodeURIComponent(table)}?tab=${t}`, { scroll: false });
  const [desc, setDesc] = useState<any>();
  const [error, setError] = useState<any>();
  const [del, setDel] = useState(false);
  const load = useCallback(() => aws("dynamodb", "DescribeTable", { TableName: table }).then((d) => { setDesc(d.Table); setError(null); }).catch(setError), [aws, table]);
  useEffect(() => { load(); }, [load]);
  // Poll while the table or an index is changing.
  useEffect(() => {
    const busy = desc && (desc.TableStatus !== "ACTIVE" || (desc.GlobalSecondaryIndexes ?? []).some((g: any) => g.IndexStatus && g.IndexStatus !== "ACTIVE"));
    if (!busy) return;
    const t = setTimeout(load, 2000);
    return () => clearTimeout(t);
  }, [desc, load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "DynamoDB", href: "/dynamodb/dashboard" }, { label: "Tables", href: "/dynamodb" }, { label: table }]} />
      <PageHeader title={table} info={desc && <StatusText status={desc.TableStatus} />} actions={<>
        <Button onClick={load}>Refresh</Button>
        <ActionsMenu items={[
          { label: "Create item", onClick: () => setTab("items") },
          { label: "Run PartiQL query", onClick: () => setTab("partiql") },
          { label: "Create index", onClick: () => setTab("indexes") },
          { label: "Delete table", danger: true, onClick: () => setDel(true) },
        ]} />
        <Button variant="primary" onClick={() => setTab("items")}>Explore table items</Button>
      </>} />
      {error && <Alert type="error" title={error.name}>{error.message}</Alert>}
      {!desc && !error && <Spinner />}
      <Tabs active={tab} onChange={setTab} tabs={[
        { id: "overview", label: "Overview" }, { id: "indexes", label: "Indexes" }, { id: "items", label: "Explore items" }, { id: "partiql", label: "PartiQL editor" },
        { id: "backups", label: "Backups" }, { id: "streams", label: "Exports and streams" }, { id: "settings", label: "Additional settings" },
      ]} />
      {desc && tab === "overview" && <Overview desc={desc} />}
      {desc && tab === "indexes" && <Indexes desc={desc} onChange={load} />}
      {desc && tab === "items" && <Items table={table} desc={desc} />}
      {tab === "partiql" && <PartiQL table={table} />}
      {desc && tab === "backups" && <Backups desc={desc} />}
      {desc && tab === "streams" && <Streams desc={desc} onChange={load} />}
      {desc && tab === "settings" && <Settings desc={desc} onChange={load} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete table ${table}`} resource={table} word="confirm" onConfirm={async () => {
        try { await aws("dynamodb", "DeleteTable", { TableName: table }); toast.success(`Deleting ${table}`); router.push("/dynamodb"); } catch (e) { toast.error(e); }
      }}>
        {desc?.DeletionProtectionEnabled ? <Alert type="warning" title="Deletion protection is on">Turn it off under Additional settings first, or the delete will be rejected.</Alert> : <p className="text-sm text-slate-600">All items, indexes and streams of this table are deleted permanently.</p>}
      </ConfirmDelete>
    </div>
  );
}

function Overview({ desc }: { desc: any }) {
  const pk = keyOf(desc, "HASH"), sk = keyOf(desc, "RANGE");
  return (
    <div className="space-y-5">
      <Container title="General information">
        <KeyValue cols={3} items={[
          { label: "Partition key", value: `${pk} (${typeOf(desc, pk)})` },
          { label: "Sort key", value: sk ? `${sk} (${typeOf(desc, sk)})` : "-" },
          { label: "Capacity mode", value: modeOf(desc) === "PAY_PER_REQUEST" ? "On-demand" : "Provisioned" },
          { label: "Table status", value: <StatusText status={desc.TableStatus} /> },
          { label: "Table class", value: desc.TableClassSummary?.TableClass === "STANDARD_INFREQUENT_ACCESS" ? "DynamoDB Standard-IA" : "DynamoDB Standard" },
          { label: "Deletion protection", value: desc.DeletionProtectionEnabled ? "On" : "Off" },
          { label: "Point-in-time recovery", value: <PitrStatus table={desc.TableName} /> },
          { label: "Encryption", value: desc.SSEDescription?.SSEType === "KMS" ? `KMS (${desc.SSEDescription.KMSMasterKeyArn?.split("/").pop() ?? "aws/dynamodb"})` : "Owned by Amazon DynamoDB" },
          { label: "Amazon Resource Name (ARN)", value: desc.TableArn, copy: desc.TableArn },
        ]} />
      </Container>
      <Container title="Items summary" description="DynamoDB updates the following information approximately every six hours.">
        <KeyValue cols={3} items={[
          { label: "Item count", value: desc.ItemCount ?? 0 },
          { label: "Table size", value: fmtBytes(desc.TableSizeBytes) },
          { label: "Average item size", value: desc.ItemCount ? fmtBytes(Math.round(desc.TableSizeBytes / desc.ItemCount)) : "-" },
        ]} />
      </Container>
      <Container title="Table capacity metrics">
        <KeyValue cols={3} items={[
          { label: "Read capacity", value: modeOf(desc) === "PAY_PER_REQUEST" ? "On-demand" : `${desc.ProvisionedThroughput?.ReadCapacityUnits} RCU` },
          { label: "Write capacity", value: modeOf(desc) === "PAY_PER_REQUEST" ? "On-demand" : `${desc.ProvisionedThroughput?.WriteCapacityUnits} WCU` },
          { label: "Created", value: fmtDate(desc.CreationDateTime) },
        ]} />
      </Container>
      <details className="rounded-xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer text-sm font-bold">Raw DescribeTable output</summary><div className="mt-3"><JsonView value={desc} /></div></details>
    </div>
  );
}

function PitrStatus({ table }: { table: string }) {
  const aws = useAws();
  const [s, setS] = useState("…");
  useEffect(() => { aws("dynamodb", "DescribeContinuousBackups", { TableName: table }).then((d) => setS(d.ContinuousBackupsDescription?.PointInTimeRecoveryDescription?.PointInTimeRecoveryStatus === "ENABLED" ? "On" : "Off")).catch(() => setS("-")); }, [aws, table]);
  return <>{s}</>;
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


function Backups({ desc }: { desc: any }) {
  const aws = useAws();
  const toast = useToast();
  const [pitr, setPitr] = useState<any>();
  const [backups, setBackups] = useState<any[]>();
  const [unsupported, setUnsupported] = useState(false);
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const load = useCallback(() => {
    aws("dynamodb", "DescribeContinuousBackups", { TableName: desc.TableName }).then((d) => setPitr(d.ContinuousBackupsDescription)).catch(() => setPitr(null));
    aws("dynamodb", "ListBackups", { TableName: desc.TableName }).then((d) => setBackups(d.BackupSummaries ?? [])).catch((e) => { setBackups([]); if (/UnknownOperation|NotImplemented/.test(e.name)) setUnsupported(true); });
  }, [aws, desc.TableName]);
  useEffect(() => { load(); }, [load]);
  const p = pitr?.PointInTimeRecoveryDescription;
  const on = p?.PointInTimeRecoveryStatus === "ENABLED";
  return (
    <div className="space-y-5">
      <Container title="Point-in-time recovery (PITR)" actions={<Button onClick={async () => {
        try { await aws("dynamodb", "UpdateContinuousBackups", { TableName: desc.TableName, PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: !on } }); toast.success(`Point-in-time recovery ${on ? "turned off" : "turned on"}`); load(); } catch (e) { toast.error(e); }
      }}>{on ? "Turn off" : "Turn on"}</Button>}>
        <KeyValue cols={3} items={[{ label: "Status", value: on ? "On" : "Off" }, { label: "Earliest restore time", value: fmtDate(p?.EarliestRestorableDateTime) }, { label: "Latest restore time", value: fmtDate(p?.LatestRestorableDateTime) }]} />
      </Container>
      {unsupported && <Alert type="info" title="On-demand backups need LocalStack Pro">LocalStack Community answers CreateBackup and ListBackups with UnknownOperation.</Alert>}
      <DataTable title="Backups" rows={backups} rowKey={(b) => b.BackupArn} selectable="none" onRefresh={load}
        actions={<Button variant="primary" disabled={unsupported} onClick={() => { setName(`${desc.TableName}-${new Date().toISOString().slice(0, 10)}`); setOpen(true); }}>Create backup</Button>}
        columns={[{ key: "BackupName", header: "Name" }, { key: "BackupStatus", header: "Status", render: (b) => <StatusText status={b.BackupStatus} /> }, { key: "BackupCreationDateTime", header: "Created", render: (b) => fmtDate(b.BackupCreationDateTime) }, { key: "BackupSizeBytes", header: "Size", render: (b) => fmtBytes(b.BackupSizeBytes) }, { key: "BackupType", header: "Type" }]} />
      <Modal open={open} onClose={() => setOpen(false)} title="Create on-demand backup" footer={<><Button variant="link" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!name} onClick={async () => { try { await aws("dynamodb", "CreateBackup", { TableName: desc.TableName, BackupName: name }); toast.success("Backup created"); setOpen(false); load(); } catch (e) { toast.error(e); } }}>Create backup</Button></>}>
        <Field label="Backup name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}

function Streams({ desc, onChange }: { desc: any; onChange: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const on = !!desc.StreamSpecification?.StreamEnabled;
  const [edit, setEdit] = useState(false);
  const [view, setView] = useState(desc.StreamSpecification?.StreamViewType ?? "NEW_AND_OLD_IMAGES");
  const [triggers, setTriggers] = useState<any[]>();
  const [fns, setFns] = useState<any[]>([]);
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ fn: "", batch: "100", pos: "LATEST" });
  const loadTriggers = useCallback(() => {
    if (!desc.LatestStreamArn) { setTriggers([]); return; }
    aws("lambda", "ListEventSourceMappings", { EventSourceArn: desc.LatestStreamArn }).then((d) => setTriggers(d.EventSourceMappings ?? [])).catch(() => setTriggers([]));
  }, [aws, desc.LatestStreamArn]);
  useEffect(() => { loadTriggers(); }, [loadTriggers]);
  useEffect(() => { if (add) aws("lambda", "ListFunctions", {}).then((d) => setFns(d.Functions ?? [])).catch(() => {}); }, [add, aws]);
  return (
    <div className="space-y-5">
      <Container title="DynamoDB stream details" description="Capture item-level changes in your table, and push the changes to a DynamoDB stream." actions={on
        ? <Button onClick={async () => { try { await aws("dynamodb", "UpdateTable", { TableName: desc.TableName, StreamSpecification: { StreamEnabled: false } }); toast.success("Stream turned off"); onChange(); } catch (e) { toast.error(e); } }}>Turn off</Button>
        : <Button onClick={() => setEdit(true)}>Turn on</Button>}>
        <KeyValue cols={2} items={[{ label: "Stream status", value: on ? "On" : "Off" }, { label: "View type", value: on ? desc.StreamSpecification.StreamViewType : "-" }, { label: "Latest stream ARN", value: desc.LatestStreamArn ?? "-", copy: desc.LatestStreamArn }, { label: "Stream label", value: desc.LatestStreamLabel ?? "-" }]} />
      </Container>
      {on && (
        <DataTable title="Trigger" description="Lambda functions that receive this stream's change records." rows={triggers} rowKey={(t) => t.UUID} selectable="none" onRefresh={loadTriggers}
          actions={<Button variant="primary" onClick={() => setAdd(true)}>Create trigger</Button>}
          columns={[
            { key: "FunctionArn", header: "Function", render: (t) => { const n = t.FunctionArn.split(":function:")[1]; return <Link className="text-[#0972d3] underline" href={`/lambda/${encodeURIComponent(n)}`}>{n}</Link>; } },
            { key: "State", header: "State", render: (t) => <StatusText status={t.State} /> },
            { key: "BatchSize", header: "Batch size" },
            { key: "StartingPosition", header: "Starting position" },
            { key: "x", header: "", render: (t) => <Button variant="link" onClick={async () => { try { await aws("lambda", "DeleteEventSourceMapping", { UUID: t.UUID }); loadTriggers(); } catch (e) { toast.error(e); } }}>Delete</Button> },
          ]} />
      )}
      <Modal open={edit} onClose={() => setEdit(false)} title="Turn on DynamoDB stream" footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try { await aws("dynamodb", "UpdateTable", { TableName: desc.TableName, StreamSpecification: { StreamEnabled: true, StreamViewType: view } }); toast.success("Stream turned on"); setEdit(false); onChange(); } catch (e) { toast.error(e); }
      }}>Turn on stream</Button></>}>
        <RadioGroup value={view} onChange={setView} items={[
          { value: "KEYS_ONLY", label: "Key attributes only", description: "Only the key attributes of the modified item." },
          { value: "NEW_IMAGE", label: "New image", description: "The entire item as it appears after it was modified." },
          { value: "OLD_IMAGE", label: "Old image", description: "The entire item as it appeared before it was modified." },
          { value: "NEW_AND_OLD_IMAGES", label: "New and old images", description: "Both the new and the old images of the item." },
        ]} />
      </Modal>
      <Modal open={add} onClose={() => setAdd(false)} title="Create a trigger" footer={<><Button variant="link" onClick={() => setAdd(false)}>Cancel</Button><Button variant="primary" disabled={!f.fn} onClick={async () => {
        try { await aws("lambda", "CreateEventSourceMapping", { FunctionName: f.fn, EventSourceArn: desc.LatestStreamArn, BatchSize: +f.batch, StartingPosition: f.pos }); toast.success("Trigger created"); setAdd(false); loadTriggers(); } catch (e) { toast.error(e); }
      }}>Create trigger</Button></>}>
        <Field label="Lambda function"><Select value={f.fn} onChange={(e) => setF({ ...f, fn: e.target.value })} options={[{ value: "", label: fns.length ? "Choose a function" : "No functions" }, ...fns.map((x) => x.FunctionName)]} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Batch size"><Input type="number" value={f.batch} onChange={(e) => setF({ ...f, batch: e.target.value })} /></Field>
          <Field label="Starting position"><Select value={f.pos} onChange={(e) => setF({ ...f, pos: e.target.value })} options={["LATEST", "TRIM_HORIZON"]} /></Field>
        </div>
      </Modal>
    </div>
  );
}

function Settings({ desc, onChange }: { desc: any; onChange: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [ttl, setTtl] = useState<any>(null);
  const [ttlEdit, setTtlEdit] = useState(false);
  const [ttlAttr, setTtlAttr] = useState("expiresAt");
  const [cap, setCap] = useState(false);
  const [capF, setCapF] = useState({ mode: modeOf(desc), rcu: String(desc.ProvisionedThroughput?.ReadCapacityUnits || 5), wcu: String(desc.ProvisionedThroughput?.WriteCapacityUnits || 5) });
  const [tags, setTags] = useState<{ Key: string; Value: string }[]>();
  const [tagEdit, setTagEdit] = useState(false);
  const [tagDraft, setTagDraft] = useState<{ Key: string; Value: string }[]>([]);
  const loadTtl = useCallback(() => aws("dynamodb", "DescribeTimeToLive", { TableName: desc.TableName }).then((d) => { setTtl(d.TimeToLiveDescription); if (d.TimeToLiveDescription?.AttributeName) setTtlAttr(d.TimeToLiveDescription.AttributeName); }).catch(() => {}), [aws, desc.TableName]);
  const loadTags = useCallback(() => aws("dynamodb", "ListTagsOfResource", { ResourceArn: desc.TableArn }).then((d) => setTags(d.Tags ?? [])).catch(() => setTags([])), [aws, desc.TableArn]);
  useEffect(() => { loadTtl(); loadTags(); }, [loadTtl, loadTags]);
  const ttlOn = ttl?.TimeToLiveStatus === "ENABLED";
  return (
    <div className="space-y-5">
      <Container title="Read/write capacity" actions={<Button onClick={() => setCap(true)}>Edit</Button>}>
        <KeyValue cols={3} items={[{ label: "Capacity mode", value: modeOf(desc) === "PAY_PER_REQUEST" ? "On-demand" : "Provisioned" }, { label: "Read capacity units", value: modeOf(desc) === "PROVISIONED" ? desc.ProvisionedThroughput.ReadCapacityUnits : "-" }, { label: "Write capacity units", value: modeOf(desc) === "PROVISIONED" ? desc.ProvisionedThroughput.WriteCapacityUnits : "-" }]} />
      </Container>
      <Container title="Time to Live (TTL)" actions={ttlOn
        ? <Button onClick={async () => { try { await aws("dynamodb", "UpdateTimeToLive", { TableName: desc.TableName, TimeToLiveSpecification: { AttributeName: ttlAttr, Enabled: false } }); toast.success("TTL turned off"); loadTtl(); } catch (e) { toast.error(e); } }}>Turn off</Button>
        : <Button onClick={() => setTtlEdit(true)}>Turn on</Button>}>
        <KeyValue cols={2} items={[{ label: "TTL status", value: ttl?.TimeToLiveStatus === "ENABLED" ? "On" : "Off" }, { label: "TTL attribute name", value: ttlOn ? ttl.AttributeName : "-" }]} />
      </Container>
      <Container title="Deletion protection" actions={<Button onClick={async () => {
        try { await aws("dynamodb", "UpdateTable", { TableName: desc.TableName, DeletionProtectionEnabled: !desc.DeletionProtectionEnabled }); toast.success(`Deletion protection ${desc.DeletionProtectionEnabled ? "turned off" : "turned on"}`); onChange(); } catch (e) { toast.error(e); }
      }}>{desc.DeletionProtectionEnabled ? "Turn off" : "Turn on"}</Button>}>
        <p className="text-sm">{desc.DeletionProtectionEnabled ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>} <span className="ml-2 text-slate-600">When on, the table can&apos;t be deleted.</span></p>
      </Container>
      <Container title="Encryption">
        <KeyValue cols={2} items={[{ label: "Key management", value: desc.SSEDescription?.SSEType === "KMS" ? "AWS KMS key" : "Owned by Amazon DynamoDB" }, { label: "Key ARN", value: desc.SSEDescription?.KMSMasterKeyArn ?? "-" }]} />
      </Container>
      <DataTable title={`Tags (${tags?.length ?? 0})`} rows={tags} rowKey={(t) => t.Key} selectable="none" actions={<Button onClick={() => { setTagDraft(tags ?? []); setTagEdit(true); }}>Manage tags</Button>}
        columns={[{ key: "Key", header: "Key" }, { key: "Value", header: "Value" }]} />
      <Modal open={cap} onClose={() => setCap(false)} title="Edit read/write capacity" footer={<><Button variant="link" onClick={() => setCap(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try {
          const prov = { ReadCapacityUnits: +capF.rcu, WriteCapacityUnits: +capF.wcu };
          await aws("dynamodb", "UpdateTable", { TableName: desc.TableName, BillingMode: capF.mode, ...(capF.mode === "PROVISIONED" ? { ProvisionedThroughput: prov, ...(modeOf(desc) === "PAY_PER_REQUEST" && desc.GlobalSecondaryIndexes?.length ? { GlobalSecondaryIndexUpdates: desc.GlobalSecondaryIndexes.map((g: any) => ({ Update: { IndexName: g.IndexName, ProvisionedThroughput: prov } })) } : {}) } : {}) });
          toast.success("Capacity updated"); setCap(false); onChange();
        } catch (e) { toast.error(e); }
      }}>Save changes</Button></>}>
        <RadioGroup value={capF.mode} onChange={(m) => setCapF({ ...capF, mode: m })} items={[{ value: "PAY_PER_REQUEST", label: "On-demand" }, { value: "PROVISIONED", label: "Provisioned" }]} />
        {capF.mode === "PROVISIONED" && <div className="grid grid-cols-2 gap-3"><Field label="Read capacity units"><Input type="number" value={capF.rcu} onChange={(e) => setCapF({ ...capF, rcu: e.target.value })} /></Field><Field label="Write capacity units"><Input type="number" value={capF.wcu} onChange={(e) => setCapF({ ...capF, wcu: e.target.value })} /></Field></div>}
      </Modal>
      <Modal open={ttlEdit} onClose={() => setTtlEdit(false)} title="Turn on Time to Live (TTL)" footer={<><Button variant="link" onClick={() => setTtlEdit(false)}>Cancel</Button><Button variant="primary" disabled={!ttlAttr} onClick={async () => {
        try { await aws("dynamodb", "UpdateTimeToLive", { TableName: desc.TableName, TimeToLiveSpecification: { AttributeName: ttlAttr, Enabled: true } }); toast.success("TTL turned on"); setTtlEdit(false); loadTtl(); } catch (e) { toast.error(e); }
      }}>Turn on TTL</Button></>}>
        <Field label="TTL attribute name" hint="Items whose value in this attribute (Unix epoch seconds) is in the past are deleted."><Input value={ttlAttr} onChange={(e) => setTtlAttr(e.target.value)} /></Field>
        <Checkbox checked onChange={() => {}} disabled label="Number type attribute, epoch seconds" />
      </Modal>
      <Modal open={tagEdit} onClose={() => setTagEdit(false)} size="lg" title="Manage tags" footer={<><Button variant="link" onClick={() => setTagEdit(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try {
          const keep = tagDraft.filter((t) => t.Key);
          const removed = (tags ?? []).map((t) => t.Key).filter((k) => !keep.some((t) => t.Key === k));
          if (removed.length) await aws("dynamodb", "UntagResource", { ResourceArn: desc.TableArn, TagKeys: removed });
          if (keep.length) await aws("dynamodb", "TagResource", { ResourceArn: desc.TableArn, Tags: keep });
          toast.success("Tags saved"); setTagEdit(false); loadTags();
        } catch (e) { toast.error(e); }
      }}>Save changes</Button></>}>
        <TagEditor value={tagDraft} onChange={setTagDraft} />
      </Modal>
    </div>
  );
}
