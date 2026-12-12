"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAws, useConnection } from "@/lib/connection";
import { Alert, Badge, Breadcrumbs, Button, Container, DataTable, Field, Input, JsonView, KeyValue, KVEditor, Modal, PageHeader, Select, StatusText, Tabs, Textarea, useToast } from "@/components/ui";
import { fmtBytes, fmtDate, pretty, tryJson } from "@/lib/util";
import { templateFor } from "@/lib/lambdaTemplates";

const SAMPLE_EVENTS: Record<string, unknown> = {
  "hello-world": { key1: "value1", key2: "value2", key3: "value3" },
  "apigateway-proxy": { httpMethod: "GET", path: "/hello", headers: { "content-type": "application/json" }, queryStringParameters: { name: "world" }, body: null, isBase64Encoded: false },
  "s3-put": { Records: [{ eventSource: "aws:s3", eventName: "ObjectCreated:Put", s3: { bucket: { name: "my-bucket" }, object: { key: "file.txt", size: 1024 } } }] },
  "sqs-receive": { Records: [{ messageId: "1", eventSource: "aws:sqs", body: "Hello from SQS", attributes: {} }] },
  "dynamodb-update": { Records: [{ eventName: "INSERT", eventSource: "aws:dynamodb", dynamodb: { Keys: { pk: { S: "1" } }, NewImage: { pk: { S: "1" }, name: { S: "x" } } } }] },
  "eventbridge-scheduled": { "detail-type": "Scheduled Event", source: "aws.events", detail: {} },
};

export default function FunctionPage() {
  const { fn: raw } = useParams<{ fn: string }>();
  const fn = decodeURIComponent(raw);
  const aws = useAws();
  const [data, setData] = useState<any>();
  const [error, setError] = useState<any>();
  const [tab, setTab] = useState("test");
  const load = useCallback(() => aws("lambda", "GetFunction", { FunctionName: fn }).then((d) => { setData(d); setError(null); }).catch(setError), [aws, fn]);
  useEffect(() => { load(); }, [load]);
  const c = data?.Configuration;
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Lambda", href: "/lambda" }, { label: "Functions", href: "/lambda" }, { label: fn }]} />
      <PageHeader title={fn} info={c && <StatusText status={c.State ?? "Active"} />} actions={<Button onClick={load}>Refresh</Button>} />
      {error && <Alert type="error" title={error.name}>{error.message}</Alert>}
      {c && (
        <Container title="Function overview">
          <KeyValue cols={4} items={[
            { label: "Runtime", value: c.Runtime },
            { label: "Handler", value: c.Handler },
            { label: "Memory", value: `${c.MemorySize} MB` },
            { label: "Timeout", value: `${c.Timeout} s` },
            { label: "Code size", value: fmtBytes(c.CodeSize) },
            { label: "Last modified", value: fmtDate(c.LastModified) },
            { label: "Function ARN", value: c.FunctionArn, copy: c.FunctionArn },
            { label: "Role", value: c.Role },
          ]} />
        </Container>
      )}
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "test", label: "Test" }, { id: "code", label: "Code" }, { id: "config", label: "Configuration" }, { id: "triggers", label: "Triggers" }, { id: "url", label: "Function URL" }, { id: "versions", label: "Versions & aliases" }, { id: "logs", label: "Monitor" }]} />
      {tab === "test" && <TestTab fn={fn} />}
      {tab === "code" && c && <CodeTab fn={fn} runtime={c.Runtime} handler={c.Handler} location={data.Code?.Location} onDone={load} />}
      {tab === "config" && c && <ConfigTab c={c} onDone={load} />}
      {tab === "triggers" && <TriggersTab fn={fn} />}
      {tab === "url" && <UrlTab fn={fn} />}
      {tab === "versions" && <VersionsTab fn={fn} />}
      {tab === "logs" && <Container title="Logs"><p className="text-sm">Logs are written to CloudWatch Logs. <Link className="text-[#0972d3] underline" href={`/logs/${encodeURIComponent(`/aws/lambda/${fn}`)}`}>Open log group /aws/lambda/{fn}</Link></p><div className="mt-3"><JsonView value={data ?? {}} /></div></Container>}
    </div>
  );
}

function TestTab({ fn }: { fn: string }) {
  const aws = useAws();
  const [payload, setPayload] = useState(pretty(SAMPLE_EVENTS["hello-world"]));
  const [type, setType] = useState("RequestResponse");
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const parsed = tryJson(payload);
  const invoke = async () => {
    setBusy(true);
    const t = performance.now();
    try {
      const d = await aws("lambda", "Invoke", { FunctionName: fn, InvocationType: type, LogType: type === "RequestResponse" ? "Tail" : undefined, Payload: { $text: payload } });
      const logs = d.LogResult ? atob(d.LogResult) : "";
      setRes({ ok: !d.FunctionError, status: d.StatusCode, error: d.FunctionError, payload: d.Payload?.$text ?? d.Payload ?? "", logs, ms: Math.round(performance.now() - t), version: d.ExecutedVersion });
    } catch (e) {
      setRes({ ok: false, error: (e as Error).name, payload: (e as Error).message, logs: "", ms: Math.round(performance.now() - t) });
    } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Container title="Test event" actions={<><Select className="!w-56" onChange={(e) => e.target.value && setPayload(pretty(SAMPLE_EVENTS[e.target.value]))} options={[{ value: "", label: "Template…" }, ...Object.keys(SAMPLE_EVENTS)]} /><Select className="!w-48" value={type} onChange={(e) => setType(e.target.value)} options={["RequestResponse", "Event", "DryRun"]} /><Button variant="primary" loading={busy} disabled={!parsed.ok} onClick={invoke}>Test</Button></>}>
        <Textarea value={payload} onChange={(e) => setPayload(e.target.value)} className="min-h-[200px]" />
        {!parsed.ok && <p className="text-xs text-red-600">{parsed.error}</p>}
      </Container>
      {res && (
        <Container title={<span className="flex items-center gap-2">Execution result <Badge tone={res.ok ? "green" : "red"}>{res.ok ? "Succeeded" : res.error ?? "Failed"}</Badge><span className="text-sm font-normal text-slate-500">{res.ms} ms{res.status ? ` · HTTP ${res.status}` : ""}</span></span>}>
          <div className="space-y-3">
            <div><div className="mb-1 text-sm font-semibold">Response</div><JsonView value={pretty(res.payload)} /></div>
            {res.logs && <div><div className="mb-1 text-sm font-semibold">Log output (last 4 KB)</div><pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{res.logs}</pre></div>}
          </div>
        </Container>
      )}
    </div>
  );
}

function CodeTab({ fn, runtime, handler, location, onDone }: { fn: string; runtime: string; handler: string; location?: string; onDone: () => void }) {
  const toast = useToast();
  const { headers } = useConnection();
  const t = templateFor(runtime ?? "nodejs20.x");
  const [filename, setFilename] = useState(t.filename);
  const [code, setCode] = useState(t.code);
  const [zip, setZip] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const deploy = async (useZip: boolean) => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("mode", "update"); fd.set("name", fn);
      if (useZip && zip) fd.set("zip", zip); else { fd.set("filename", filename); fd.set("code", code); }
      const r = await fetch("/api/lambda/create", { method: "POST", headers, body: fd });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message);
      toast.success("Code deployed"); onDone();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Alert type="info">Handler is <code>{handler}</code>. Deploying replaces the whole package. {location && <>Current package: <a className="underline" href={location} target="_blank" rel="noreferrer">download .zip</a> (opens the LocalStack URL directly).</>}</Alert>
      <Container title="Inline editor" actions={<Button variant="primary" loading={busy} onClick={() => deploy(false)}>Deploy</Button>}>
        <Field label="File name"><Input value={filename} onChange={(e) => setFilename(e.target.value)} /></Field>
        <Textarea value={code} onChange={(e) => setCode(e.target.value)} className="mt-3 min-h-[320px]" />
      </Container>
      <Container title="Upload .zip" actions={<Button loading={busy} disabled={!zip} onClick={() => deploy(true)}>Upload and deploy</Button>}>
        <input type="file" accept=".zip" onChange={(e) => setZip(e.target.files?.[0] ?? null)} />
      </Container>
    </div>
  );
}

function ConfigTab({ c, onDone }: { c: any; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [f, setF] = useState({ memory: String(c.MemorySize), timeout: String(c.Timeout), handler: c.Handler, description: c.Description ?? "", role: c.Role });
  const [env, setEnv] = useState<{ k: string; v: string }[]>(Object.entries(c.Environment?.Variables ?? {}).map(([k, v]) => ({ k, v: String(v) })));
  const [busy, setBusy] = useState(false);
  return (
    <Container title="General configuration & environment" actions={<Button variant="primary" loading={busy} onClick={async () => {
      setBusy(true);
      try {
        await aws("lambda", "UpdateFunctionConfiguration", { FunctionName: c.FunctionName, MemorySize: +f.memory, Timeout: +f.timeout, Handler: f.handler, Description: f.description, Role: f.role, Environment: { Variables: Object.fromEntries(env.filter((e) => e.k).map((e) => [e.k, e.v])) } });
        toast.success("Configuration saved"); onDone();
      } catch (e) { toast.error(e); } finally { setBusy(false); }
    }}>Save</Button>}>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Memory (MB)"><Input type="number" value={f.memory} onChange={(e) => setF({ ...f, memory: e.target.value })} /></Field>
        <Field label="Timeout (s)"><Input type="number" value={f.timeout} onChange={(e) => setF({ ...f, timeout: e.target.value })} /></Field>
        <Field label="Handler"><Input value={f.handler} onChange={(e) => setF({ ...f, handler: e.target.value })} /></Field>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Field label="Description"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Role ARN"><Input value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} /></Field>
      </div>
      <div className="mt-4"><Field label="Environment variables"><KVEditor value={env} onChange={setEnv} /></Field></div>
    </Container>
  );
}

function TriggersTab({ fn }: { fn: string }) {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [arn, setArn] = useState("");
  const [batch, setBatch] = useState("10");
  const [pos, setPos] = useState("LATEST");
  const [sources, setSources] = useState<{ value: string; label: string }[]>([]);
  const load = useCallback(() => aws("lambda", "ListEventSourceMappings", { FunctionName: fn }).then((d) => setRows(d.EventSourceMappings ?? [])).catch(toast.error), [aws, fn, toast.error]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!open) return;
    (async () => {
      const out: { value: string; label: string }[] = [];
      const q = await aws("sqs", "ListQueues", {}).catch(() => ({}));
      for (const u of q.QueueUrls ?? []) {
        const a = await aws("sqs", "GetQueueAttributes", { QueueUrl: u, AttributeNames: ["QueueArn"] }).catch(() => null);
        if (a) out.push({ value: a.Attributes.QueueArn, label: `SQS: ${u.split("/").pop()}` });
      }
      const k = await aws("kinesis", "ListStreams", {}).catch(() => ({}));
      for (const s of k.StreamNames ?? []) {
        const d = await aws("kinesis", "DescribeStreamSummary", { StreamName: s }).catch(() => null);
        if (d) out.push({ value: d.StreamDescriptionSummary.StreamARN, label: `Kinesis: ${s}` });
      }
      const st = await aws("dynamodbstreams", "ListStreams", {}).catch(() => ({}));
      for (const s of st.Streams ?? []) out.push({ value: s.StreamArn, label: `DynamoDB stream: ${s.TableName}` });
      setSources(out);
    })();
  }, [open, aws]);
  const isStream = arn.includes(":kinesis:") || arn.includes(":dynamodb:");
  return (
    <>
      <DataTable
        title="Event source mappings"
        rows={rows}
        rowKey={(r) => r.UUID}
        selected={sel}
        onSelect={setSel}
        onRefresh={load}
        actions={<>
          <Button disabled={!sel.length} onClick={async () => { const r = rows!.find((x) => x.UUID === sel[0]); try { await aws("lambda", "UpdateEventSourceMapping", { UUID: sel[0], Enabled: r.State !== "Enabled" }); load(); } catch (e) { toast.error(e); } }}>Enable / disable</Button>
          <Button disabled={!sel.length} onClick={async () => { try { await aws("lambda", "DeleteEventSourceMapping", { UUID: sel[0] }); setSel([]); load(); } catch (e) { toast.error(e); } }}>Delete</Button>
          <Button variant="primary" onClick={() => setOpen(true)}>Add trigger</Button>
        </>}
        columns={[
          { key: "EventSourceArn", header: "Source" },
          { key: "State", header: "State", render: (r) => <StatusText status={r.State} /> },
          { key: "BatchSize", header: "Batch size" },
          { key: "UUID", header: "UUID" },
          { key: "LastModified", header: "Last modified", render: (r) => fmtDate(r.LastModified) },
        ]}
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Add trigger" footer={<><Button variant="link" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!arn} onClick={async () => {
        try { await aws("lambda", "CreateEventSourceMapping", { FunctionName: fn, EventSourceArn: arn, BatchSize: +batch, ...(isStream ? { StartingPosition: pos } : {}) }); toast.success("Trigger added"); setOpen(false); load(); } catch (e) { toast.error(e); }
      }}>Add</Button></>}>
        <Field label="Source"><Select value={arn} onChange={(e) => setArn(e.target.value)} options={[{ value: "", label: sources.length ? "Choose a source" : "Loading sources…" }, ...sources]} /></Field>
        <Field label="…or source ARN"><Input value={arn} onChange={(e) => setArn(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Batch size"><Input type="number" value={batch} onChange={(e) => setBatch(e.target.value)} /></Field>
          {isStream && <Field label="Starting position"><Select value={pos} onChange={(e) => setPos(e.target.value)} options={["LATEST", "TRIM_HORIZON"]} /></Field>}
        </div>
        <p className="text-xs text-slate-500">S3, SNS and EventBridge triggers are configured on the source service (bucket notifications, subscriptions, rules).</p>
      </Modal>
    </>
  );
}

function UrlTab({ fn }: { fn: string }) {
  const aws = useAws();
  const toast = useToast();
  const [cfg, setCfg] = useState<any>(undefined);
  const load = useCallback(() => aws("lambda", "GetFunctionUrlConfig", { FunctionName: fn }).then(setCfg).catch(() => setCfg(null)), [aws, fn]);
  useEffect(() => { load(); }, [load]);
  return (
    <Container title="Function URL" actions={cfg ? <Button onClick={async () => { try { await aws("lambda", "DeleteFunctionUrlConfig", { FunctionName: fn }); load(); } catch (e) { toast.error(e); } }}>Delete</Button> : <Button variant="primary" onClick={async () => {
      try { await aws("lambda", "CreateFunctionUrlConfig", { FunctionName: fn, AuthType: "NONE", Cors: { AllowOrigins: ["*"] } }); toast.success("Function URL created"); load(); } catch (e) { toast.error(e); }
    }}>Create function URL</Button>}>
      {cfg === undefined ? "Loading…" : cfg ? (
        <KeyValue items={[{ label: "URL", value: <a className="text-[#0972d3] underline" href={cfg.FunctionUrl} target="_blank" rel="noreferrer">{cfg.FunctionUrl}</a>, copy: cfg.FunctionUrl }, { label: "Auth type", value: cfg.AuthType }, { label: "Created", value: fmtDate(cfg.CreationTime) }]} />
      ) : <p className="text-sm text-slate-600">No function URL. Create one to invoke the function over HTTP.</p>}
    </Container>
  );
}

function VersionsTab({ fn }: { fn: string }) {
  const aws = useAws();
  const toast = useToast();
  const [versions, setVersions] = useState<any[]>();
  const [aliases, setAliases] = useState<any[]>();
  const [alias, setAlias] = useState({ name: "", version: "$LATEST" });
  const load = useCallback(() => {
    aws("lambda", "ListVersionsByFunction", { FunctionName: fn }).then((d) => setVersions(d.Versions ?? [])).catch(toast.error);
    aws("lambda", "ListAliases", { FunctionName: fn }).then((d) => setAliases(d.Aliases ?? [])).catch(toast.error);
  }, [aws, fn, toast.error]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <DataTable title="Versions" rows={versions} rowKey={(v) => v.Version} selectable="none" onRefresh={load}
        actions={<Button variant="primary" onClick={async () => { try { const v = await aws("lambda", "PublishVersion", { FunctionName: fn }); toast.success(`Published version ${v.Version}`); load(); } catch (e) { toast.error(e); } }}>Publish new version</Button>}
        columns={[{ key: "Version", header: "Version" }, { key: "Description", header: "Description" }, { key: "LastModified", header: "Last modified", render: (v) => fmtDate(v.LastModified) }, { key: "CodeSha256", header: "Code SHA-256" }]} />
      <DataTable title="Aliases" rows={aliases} rowKey={(a) => a.Name} selectable="none"
        actions={<div className="flex gap-2"><Input placeholder="alias name" value={alias.name} onChange={(e) => setAlias({ ...alias, name: e.target.value })} /><Select value={alias.version} onChange={(e) => setAlias({ ...alias, version: e.target.value })} options={(versions ?? []).map((v) => v.Version)} /><Button variant="primary" disabled={!alias.name} onClick={async () => { try { await aws("lambda", "CreateAlias", { FunctionName: fn, Name: alias.name, FunctionVersion: alias.version }); load(); } catch (e) { toast.error(e); } }}>Create alias</Button></div>}
        columns={[{ key: "Name", header: "Name" }, { key: "FunctionVersion", header: "Version" }, { key: "AliasArn", header: "ARN" }, { key: "_d", header: "", render: (a) => <Button variant="link" onClick={async () => { try { await aws("lambda", "DeleteAlias", { FunctionName: fn, Name: a.Name }); load(); } catch (e) { toast.error(e); } }}>Delete</Button> }]} />
    </div>
  );
}
