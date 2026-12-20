"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Zap, Layers as LayersIcon, Plus, ArrowRight } from "lucide-react";
import { useAws, useConnection } from "@/lib/connection";
import { ActionsMenu, Alert, Badge, Breadcrumbs, Button, ConfirmDelete, Container, DataTable, Field, Input, JsonView, KeyValue, Modal, PageHeader, Select, Spinner, StatusText, Tabs, Textarea, useToast } from "@/components/ui";
import { Checkbox, RadioGroup, TagEditor } from "@/components/form";
import { cx, fmtBytes, fmtDate, pretty, tryJson } from "@/lib/util";
import { RUNTIME_GROUPS, runtimeLabel, templateFor } from "@/lib/lambdaTemplates";

const SAMPLE_EVENTS: Record<string, unknown> = {
  "hello-world": { key1: "value1", key2: "value2", key3: "value3" },
  "apigateway-aws-proxy": { resource: "/hello", path: "/hello", httpMethod: "GET", headers: { "content-type": "application/json" }, queryStringParameters: { name: "world" }, requestContext: { stage: "dev" }, body: null, isBase64Encoded: false },
  "apigateway-http-api (v2)": { version: "2.0", routeKey: "GET /hello", rawPath: "/hello", rawQueryString: "name=world", headers: { "content-type": "application/json" }, requestContext: { http: { method: "GET", path: "/hello" } }, isBase64Encoded: false },
  "s3-put": { Records: [{ eventVersion: "2.1", eventSource: "aws:s3", awsRegion: "us-east-1", eventName: "ObjectCreated:Put", s3: { bucket: { name: "my-bucket", arn: "arn:aws:s3:::my-bucket" }, object: { key: "file.txt", size: 1024 } } }] },
  "sqs-receive-message": { Records: [{ messageId: "19dd0b57-b21e-4ac1-bd88-01bbb068cb78", receiptHandle: "MessageReceiptHandle", body: "Hello from SQS!", attributes: { ApproximateReceiveCount: "1" }, eventSource: "aws:sqs", eventSourceARN: "arn:aws:sqs:us-east-1:000000000000:my-queue", awsRegion: "us-east-1" }] },
  "sns-notification": { Records: [{ EventSource: "aws:sns", Sns: { Type: "Notification", TopicArn: "arn:aws:sns:us-east-1:000000000000:my-topic", Subject: "example", Message: "Hello from SNS!" } }] },
  "dynamodb-update": { Records: [{ eventID: "1", eventName: "INSERT", eventSource: "aws:dynamodb", dynamodb: { Keys: { Id: { N: "101" } }, NewImage: { Id: { N: "101" }, Message: { S: "New item!" } }, StreamViewType: "NEW_AND_OLD_IMAGES" } }] },
  "kinesis-get-records": { Records: [{ kinesis: { partitionKey: "1", data: "SGVsbG8sIHRoaXMgaXMgYSB0ZXN0IDEyMy4=", sequenceNumber: "1" }, eventSource: "aws:kinesis" }] },
  "cloudwatch-scheduled-event": { version: "0", id: "1", "detail-type": "Scheduled Event", source: "aws.events", time: "2026-01-01T00:00:00Z", region: "us-east-1", resources: ["arn:aws:events:us-east-1:000000000000:rule/my-schedule"], detail: {} },
};

export default function FunctionPage() {
  return <Suspense><FunctionDetail /></Suspense>;
}

function FunctionDetail() {
  const { fn: raw } = useParams<{ fn: string }>();
  const fn = decodeURIComponent(raw);
  const params = useSearchParams();
  const router = useRouter();
  const aws = useAws();
  const toast = useToast();
  const [data, setData] = useState<any>();
  const [error, setError] = useState<any>();
  const [esm, setEsm] = useState<any[]>([]);
  const [policy, setPolicy] = useState<any[]>([]);
  const [url, setUrl] = useState<any>(null);
  const [invokeCfg, setInvokeCfg] = useState<any>(null);
  const [del, setDel] = useState(false);
  const tab = params.get("tab") ?? "code";
  const setTab = (t: string, extra = "") => router.replace(`/lambda/${encodeURIComponent(fn)}?tab=${t}${extra}`, { scroll: false });
  const load = useCallback(async () => {
    try {
      setData(await aws("lambda", "GetFunction", { FunctionName: fn })); setError(null);
      aws("lambda", "ListEventSourceMappings", { FunctionName: fn }).then((d) => setEsm(d.EventSourceMappings ?? [])).catch(() => setEsm([]));
      aws("lambda", "GetPolicy", { FunctionName: fn }).then((d) => setPolicy(JSON.parse(d.Policy).Statement ?? [])).catch(() => setPolicy([]));
      aws("lambda", "GetFunctionUrlConfig", { FunctionName: fn }).then(setUrl).catch(() => setUrl(null));
      aws("lambda", "GetFunctionEventInvokeConfig", { FunctionName: fn }).then(setInvokeCfg).catch(() => setInvokeCfg(null));
    } catch (e) { setError(e); }
  }, [aws, fn]);
  useEffect(() => { load(); }, [load]);
  const c = data?.Configuration;
  const publish = async () => { try { const v = await aws("lambda", "PublishVersion", { FunctionName: fn }); toast.success(`Successfully published version ${v.Version}`); setTab("versions"); } catch (e) { toast.error(e); } };
  const triggers = [
    ...esm.map((m) => ({ id: m.UUID, label: serviceOfArn(m.EventSourceArn), detail: lastArnPart(m.EventSourceArn), state: m.State })),
    ...policy.filter((s) => s.Principal?.Service).map((s) => ({ id: s.Sid, label: serviceOfPrincipal(s.Principal.Service), detail: arnFromCondition(s) ?? s.Sid, state: "" })),
    ...(url ? [{ id: "url", label: "Function URL", detail: url.AuthType, state: "" }] : []),
  ];
  const destinations = [invokeCfg?.DestinationConfig?.OnSuccess?.Destination && { k: "On success", v: invokeCfg.DestinationConfig.OnSuccess.Destination }, invokeCfg?.DestinationConfig?.OnFailure?.Destination && { k: "On failure", v: invokeCfg.DestinationConfig.OnFailure.Destination }].filter(Boolean) as { k: string; v: string }[];

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Lambda", href: "/lambda/dashboard" }, { label: "Functions", href: "/lambda" }, { label: fn }]} />
      <PageHeader title={fn} info={c && <StatusText status={c.State ?? "Active"} />} actions={<>
        <Button onClick={load}>Refresh</Button>
        <Button onClick={publish}>Publish new version</Button>
        <ActionsMenu items={[
          { label: "Create alias", onClick: () => setTab("aliases") },
          { label: "Download function code .zip", disabled: !data?.Code?.Location, onClick: () => window.open(data.Code.Location, "_blank") },
          { label: "Open log group", onClick: () => router.push(`/logs/${encodeURIComponent(`/aws/lambda/${fn}`)}`) },
          { label: "Delete function", danger: true, onClick: () => setDel(true) },
        ]} />
      </>} />
      {error && <Alert type="error" title={error.name}>{error.message}</Alert>}
      {c?.State === "Failed" && <Alert type="error" title="Function state: Failed">{c.StateReason || "LocalStack could not create the function."} {/docker/i.test(c.StateReason ?? "") || !c.StateReason ? "Lambda needs Docker: check that docker-compose.yml mounts /var/run/docker.sock into the localstack container." : ""}</Alert>}
      {c?.State === "Pending" && <Alert type="info" title="Function is being created">LocalStack is preparing the runtime container. Refresh in a few seconds.</Alert>}
      {c && (
        <Container title="Function overview">
          <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5">
              <div className="space-y-2">
                {triggers.length === 0 && <span className="text-sm text-slate-500">No triggers</span>}
                {triggers.map((t) => <div key={t.id} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><b>{t.label}</b><div className="max-w-[220px] truncate text-xs text-slate-600">{t.detail}</div></div>)}
                <Button onClick={() => setTab("config", "&section=triggers")}><Plus className="h-4 w-4" />Add trigger</Button>
              </div>
              <ArrowRight className="h-5 w-5 text-slate-400" />
              <div className="rounded-xl border-2 border-[#0972d3] bg-white px-5 py-4 shadow-sm">
                <div className="flex items-center gap-2 font-bold"><Zap className="h-5 w-5 text-[#ec7211]" />{fn}</div>
                <button className="mt-2 flex items-center gap-1 text-sm text-[#0972d3]" onClick={() => setTab("code")}><LayersIcon className="h-4 w-4" />Layers ({c.Layers?.length ?? 0})</button>
              </div>
              <ArrowRight className="h-5 w-5 text-slate-400" />
              <div className="space-y-2">
                {destinations.map((d) => <div key={d.k} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><b>{d.k}</b><div className="max-w-[220px] truncate text-xs text-slate-600">{lastArnPart(d.v)}</div></div>)}
                <Button onClick={() => setTab("config", "&section=destinations")}><Plus className="h-4 w-4" />Add destination</Button>
              </div>
            </div>
            <KeyValue cols={1} items={[
              { label: "Description", value: c.Description || "-" },
              { label: "Last modified", value: fmtDate(c.LastModified) },
              { label: "Function ARN", value: c.FunctionArn, copy: c.FunctionArn },
              { label: "Function URL", value: url ? <a className="break-all text-[#0972d3] underline" href={url.FunctionUrl} target="_blank" rel="noreferrer">{url.FunctionUrl}</a> : "-", copy: url?.FunctionUrl },
            ]} />
          </div>
        </Container>
      )}
      <Tabs active={tab} onChange={(t) => setTab(t)} tabs={[{ id: "code", label: "Code" }, { id: "test", label: "Test" }, { id: "monitor", label: "Monitor" }, { id: "config", label: "Configuration" }, { id: "aliases", label: "Aliases" }, { id: "versions", label: "Versions" }]} />
      {!c && !error && <Spinner />}
      {tab === "code" && c && <CodeTab c={c} location={data.Code?.Location} imageUri={data.Code?.ImageUri} onDone={load} />}
      {tab === "test" && <TestTab fn={fn} />}
      {tab === "monitor" && <MonitorTab fn={fn} />}
      {tab === "config" && c && <ConfigTab c={c} tags={data.Tags ?? {}} section={params.get("section") ?? "general"} onSection={(s) => setTab("config", `&section=${s}`)} onDone={load} />}
      {tab === "aliases" && <AliasesTab fn={fn} />}
      {tab === "versions" && <VersionsTab fn={fn} onPublish={publish} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete function ${fn}`} resource={fn} onConfirm={async () => {
        try { await aws("lambda", "DeleteFunction", { FunctionName: fn }); toast.success(`Deleted ${fn}`); router.push("/lambda"); } catch (e) { toast.error(e); }
      }}><p className="text-sm text-slate-600">Deleting a function permanently removes the function code. The execution role and CloudWatch log group are kept.</p></ConfirmDelete>
    </div>
  );
}

const lastArnPart = (arn = "") => arn.split(/[:/]/).filter(Boolean).pop() ?? arn;
const serviceOfArn = (arn = "") => ({ sqs: "SQS", kinesis: "Kinesis", dynamodb: "DynamoDB", kafka: "MSK", mq: "Amazon MQ" } as Record<string, string>)[arn.split(":")[2]] ?? arn.split(":")[2];
const serviceOfPrincipal = (p: string) => ({ "s3.amazonaws.com": "S3", "sns.amazonaws.com": "SNS", "events.amazonaws.com": "EventBridge", "apigateway.amazonaws.com": "API Gateway", "logs.amazonaws.com": "CloudWatch Logs", "scheduler.amazonaws.com": "EventBridge Scheduler" } as Record<string, string>)[p] ?? p;
const arnFromCondition = (s: any) => s.Condition?.ArnLike?.["AWS:SourceArn"] ? lastArnPart(s.Condition.ArnLike["AWS:SourceArn"]) : undefined;

// ---------------------------------------------------------------- Code
function CodeTab({ c, location, imageUri, onDone }: { c: any; location?: string; imageUri?: string; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const { headers } = useConnection();
  const fn = c.FunctionName;
  const isImage = c.PackageType === "Image";
  const t = templateFor(c.Runtime ?? "nodejs22.x");
  const [filename, setFilename] = useState(t.filename);
  const [code, setCode] = useState(t.code);
  const [zip, setZip] = useState<File | null>(null);
  const [img, setImg] = useState(imageUri ?? "");
  const [busy, setBusy] = useState(false);
  const [rt, setRt] = useState<null | { runtime: string; handler: string }>(null);
  const [addLayer, setAddLayer] = useState(false);
  const [layerArn, setLayerArn] = useState("");
  const [available, setAvailable] = useState<any[]>([]);
  const editable = /^(nodejs|python|ruby)/.test(c.Runtime ?? "");

  // Load the deployed source for the handler file, so the editor starts from what is running.
  useEffect(() => {
    if (!location || isImage) return;
    fetch(`/api/lambda/code?name=${encodeURIComponent(fn)}`, { headers }).then((r) => r.json()).then((b) => {
      if (b.data?.filename) { setFilename(b.data.filename); setCode(b.data.code); }
    }).catch(() => {});
  }, [location, fn, c.CodeSha256, isImage, headers]);
  useEffect(() => { if (addLayer) aws("lambda", "ListLayers", {}).then((d) => setAvailable(d.Layers ?? [])).catch(() => {}); }, [addLayer, aws]);

  const deploy = async (useZip: boolean) => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("mode", "update"); fd.set("name", fn);
      if (isImage) fd.set("imageUri", img);
      else if (useZip && zip) fd.set("zip", zip);
      else { fd.set("filename", filename); fd.set("code", code); }
      const r = await fetch("/api/lambda/create", { method: "POST", headers, body: fd });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message);
      toast.success(`Successfully updated the function ${fn}.`); onDone();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const setLayers = async (arns: string[]) => {
    try { await aws("lambda", "UpdateFunctionConfiguration", { FunctionName: fn, Layers: arns }); toast.success("Layers updated"); onDone(); } catch (e) { toast.error(e); }
  };
  return (
    <div className="space-y-5">
      {isImage ? (
        <Container title="Image" actions={<Button variant="primary" loading={busy} onClick={() => deploy(false)}>Deploy new image</Button>}>
          <Field label="Image URI"><Input value={img} onChange={(e) => setImg(e.target.value)} /></Field>
        </Container>
      ) : (
        <Container title="Code source" description={editable ? "Deploy replaces the whole package with this single file. Upload a .zip for multi-file code." : "The console editor supports Node.js, Python and Ruby. Upload a .zip for this runtime."}
          actions={<>{location && <a href={location} target="_blank" rel="noreferrer"><Button>Download .zip</Button></a>}{editable && <Button variant="primary" loading={busy} onClick={() => deploy(false)}>Deploy</Button>}</>}>
          {editable && (
            <div className="overflow-hidden rounded-lg border border-slate-300">
              <div className="flex items-center gap-2 border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-xs"><span className="text-slate-500">File</span><input className="flex-1 bg-transparent font-mono focus:outline-none" value={filename} onChange={(e) => setFilename(e.target.value)} /></div>
              <Textarea value={code} onChange={(e) => setCode(e.target.value)} className="min-h-[360px] !rounded-none !border-0" />
            </div>
          )}
          <div className="mt-4 flex items-center gap-3">
            <input type="file" accept=".zip" onChange={(e) => setZip(e.target.files?.[0] ?? null)} />
            <Button loading={busy} disabled={!zip} onClick={() => deploy(true)}>Upload from .zip file</Button>
          </div>
          <div className="mt-2 text-xs text-slate-500">Code SHA-256: <span className="font-mono">{c.CodeSha256}</span> · Package size {fmtBytes(c.CodeSize)}</div>
        </Container>
      )}
      {!isImage && (
        <Container title="Runtime settings" actions={<Button onClick={() => setRt({ runtime: c.Runtime, handler: c.Handler })}>Edit</Button>}>
          <KeyValue cols={3} items={[{ label: "Runtime", value: runtimeLabel(c.Runtime) }, { label: "Handler", value: c.Handler }, { label: "Architecture", value: (c.Architectures ?? ["x86_64"]).join(", ") }]} />
        </Container>
      )}
      {!isImage && (
        <DataTable title={`Layers (${c.Layers?.length ?? 0})`} rows={c.Layers ?? []} rowKey={(l) => l.Arn} selectable="none"
          actions={<Button onClick={() => setAddLayer(true)}>Add a layer</Button>}
          columns={[
            { key: "order", header: "Merge order", render: (l) => (c.Layers ?? []).indexOf(l) + 1 },
            { key: "name", header: "Name", render: (l) => l.Arn.split(":layer:")[1]?.split(":")[0] },
            { key: "ver", header: "Layer version", render: (l) => l.Arn.split(":").pop() },
            { key: "CodeSize", header: "Size", render: (l) => fmtBytes(l.CodeSize) },
            { key: "Arn", header: "Version ARN" },
            { key: "rm", header: "", render: (l) => <Button variant="link" onClick={() => setLayers((c.Layers ?? []).filter((x: any) => x.Arn !== l.Arn).map((x: any) => x.Arn))}>Remove</Button> },
          ]} />
      )}
      <Modal open={!!rt} onClose={() => setRt(null)} title="Edit runtime settings" footer={<><Button variant="link" onClick={() => setRt(null)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try { await aws("lambda", "UpdateFunctionConfiguration", { FunctionName: fn, Runtime: rt!.runtime, Handler: rt!.handler }); toast.success("Runtime settings saved"); setRt(null); onDone(); } catch (e) { toast.error(e); }
      }}>Save</Button></>}>
        {rt && <>
          <Field label="Runtime"><select className="w-full rounded-md border border-slate-400 px-2.5 py-1.5 text-sm" value={rt.runtime} onChange={(e) => setRt({ ...rt, runtime: e.target.value })}>{RUNTIME_GROUPS.map((g) => <optgroup key={g.label} label={g.label}>{g.runtimes.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</optgroup>)}</select></Field>
          <Field label="Handler" hint="file.function, for example index.handler or lambda_function.lambda_handler"><Input value={rt.handler} onChange={(e) => setRt({ ...rt, handler: e.target.value })} /></Field>
        </>}
      </Modal>
      <Modal open={addLayer} onClose={() => setAddLayer(false)} title="Add layer" footer={<><Button variant="link" onClick={() => setAddLayer(false)}>Cancel</Button><Button variant="primary" disabled={!layerArn} onClick={async () => { await setLayers([...(c.Layers ?? []).map((x: any) => x.Arn), layerArn]); setAddLayer(false); setLayerArn(""); }}>Add</Button></>}>
        <Field label="Layer"><Select value={layerArn} onChange={(e) => setLayerArn(e.target.value)} options={[{ value: "", label: available.length ? "Choose a layer" : "No layers in this Region" }, ...available.map((l) => ({ value: l.LatestMatchingVersion.LayerVersionArn, label: `${l.LayerName} (version ${l.LatestMatchingVersion.Version})` }))]} /></Field>
        <Field label="…or specify a layer version ARN"><Input value={layerArn} onChange={(e) => setLayerArn(e.target.value)} placeholder="arn:aws:lambda:us-east-1:000000000000:layer:name:1" /></Field>
        <p className="text-xs text-slate-500">Manage layers on the <Link className="text-[#0972d3] underline" href="/lambda/layers">Layers</Link> page.</p>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------- Test
function TestTab({ fn }: { fn: string }) {
  const aws = useAws();
  const toast = useToast();
  const storeKey = `openaws.lambda.events.${fn}`;
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<"new" | "saved">("new");
  const [eventName, setEventName] = useState("MyEventName");
  const [pick, setPick] = useState("");
  const [payload, setPayload] = useState(pretty(SAMPLE_EVENTS["hello-world"]));
  const [type, setType] = useState("RequestResponse");
  const [qualifier, setQualifier] = useState("");
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(true);
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(storeKey) ?? "{}"); setSaved(s); if (Object.keys(s).length) { setMode("saved"); setPick(Object.keys(s)[0]); setPayload(Object.values(s)[0] as string); } } catch { /* ignore */ } }, [storeKey]);
  const parsed = tryJson(payload);
  const persist = (next: Record<string, string>) => { setSaved(next); localStorage.setItem(storeKey, JSON.stringify(next)); };
  const invoke = async () => {
    setBusy(true);
    const t = performance.now();
    try {
      const d = await aws("lambda", "Invoke", { FunctionName: fn, InvocationType: type, LogType: type === "RequestResponse" ? "Tail" : undefined, Qualifier: qualifier || undefined, Payload: { $text: payload } });
      const logs = d.LogResult ? atob(d.LogResult) : "";
      const report = logs.match(/REPORT RequestId: (\S+)\s+Duration: ([\d.]+) ms\s+Billed Duration: (\d+) ms\s+Memory Size: (\d+) MB\s+Max Memory Used: (\d+) MB/);
      setRes({ ok: !d.FunctionError, status: d.StatusCode, error: d.FunctionError, payload: d.Payload?.$text ?? d.Payload ?? "", logs, ms: Math.round(performance.now() - t), version: d.ExecutedVersion, report });
    } catch (e) {
      setRes({ ok: false, error: (e as Error).name, payload: (e as Error).message, logs: "", ms: Math.round(performance.now() - t) });
    } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {res && (
        <Alert type={res.ok ? "success" : "error"} title={`Executing function: ${res.ok ? "succeeded" : `failed${res.error ? ` (${res.error})` : ""}`}`}>
          <div className="space-y-3">
            {res.status === 202 ? <p>The event was queued for asynchronous invocation (HTTP 202).</p> : res.status === 204 ? <p>Dry run: the request is valid and you have permission (HTTP 204).</p> : <JsonView value={pretty(res.payload)} />}
            {res.report && (
              <KeyValue cols={4} items={[{ label: "Request ID", value: res.report[1] }, { label: "Duration", value: `${res.report[2]} ms` }, { label: "Billed duration", value: `${res.report[3]} ms` }, { label: "Max memory used", value: `${res.report[5]} of ${res.report[4]} MB` }]} />
            )}
            {res.logs && <div><button className="text-sm font-bold" onClick={() => setShowLog(!showLog)}>{showLog ? "▾" : "▸"} Log output</button>{showLog && <pre className="mt-1 max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{res.logs}</pre>}</div>}
            <p className="text-xs text-slate-500">Round trip {res.ms} ms{res.version ? ` · executed version ${res.version}` : ""}</p>
          </div>
        </Alert>
      )}
      <Container title="Test event" description="To invoke your function without saving an event, configure the JSON event, then choose Test."
        actions={<>
          <Button disabled={!parsed.ok || (mode === "new" && !eventName)} onClick={() => { const k = mode === "new" ? eventName : pick; persist({ ...saved, [k]: payload }); setMode("saved"); setPick(k); toast.success(`Saved event ${k}`); }}>Save</Button>
          <Button variant="primary" loading={busy} disabled={!parsed.ok} onClick={invoke}>Test</Button>
        </>}>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Test event action">
            <RadioGroup value={mode} onChange={(m) => setMode(m)} items={[{ value: "new", label: "Create new event" }, { value: "saved", label: "Edit saved event", disabled: !Object.keys(saved).length }]} />
          </Field>
          {mode === "new" ? (
            <Field label="Event name"><Input value={eventName} onChange={(e) => setEventName(e.target.value)} /></Field>
          ) : (
            <Field label="Saved event"><div className="flex gap-2"><Select value={pick} onChange={(e) => { setPick(e.target.value); setPayload(saved[e.target.value]); }} options={Object.keys(saved)} /><Button onClick={() => { const n = { ...saved }; delete n[pick]; persist(n); setPick(Object.keys(n)[0] ?? ""); if (!Object.keys(n).length) setMode("new"); }}>Delete</Button></div></Field>
          )}
          <Field label="Template"><Select value="" onChange={(e) => e.target.value && setPayload(pretty(SAMPLE_EVENTS[e.target.value]))} options={[{ value: "", label: "Choose a template" }, ...Object.keys(SAMPLE_EVENTS)]} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Invocation type"><Select value={type} onChange={(e) => setType(e.target.value)} options={[{ value: "RequestResponse", label: "Synchronous" }, { value: "Event", label: "Asynchronous" }, { value: "DryRun", label: "Dry run" }]} /></Field>
            <Field label="Version or alias"><Input value={qualifier} placeholder="$LATEST" onChange={(e) => setQualifier(e.target.value)} /></Field>
          </div>
        </div>
        <div className="mt-3"><Field label="Event JSON"><Textarea value={payload} onChange={(e) => setPayload(e.target.value)} className="min-h-[220px]" /></Field></div>
        {!parsed.ok && <p className="text-xs text-red-600">{parsed.error}</p>}
        <p className="mt-2 text-xs text-slate-500">Saved events are kept in this browser.</p>
      </Container>
    </div>
  );
}

// ---------------------------------------------------------------- Monitor
function MonitorTab({ fn }: { fn: string }) {
  const aws = useAws();
  const group = `/aws/lambda/${fn}`;
  const [range, setRange] = useState("3600");
  const [metrics, setMetrics] = useState<Record<string, number | null>>({});
  const [streams, setStreams] = useState<any[]>();
  const [events, setEvents] = useState<any[]>();
  const [err, setErr] = useState<string>("");
  const load = useCallback(async () => {
    const end = new Date(), start = new Date(Date.now() - +range * 1000);
    const stat = async (name: string, s: string) => {
      const d = await aws("cloudwatch", "GetMetricStatistics", { Namespace: "AWS/Lambda", MetricName: name, Dimensions: [{ Name: "FunctionName", Value: fn }], StartTime: start, EndTime: end, Period: +range, Statistics: [s] }).catch(() => null);
      const dp = d?.Datapoints ?? [];
      if (!dp.length) return null;
      return s === "Sum" ? dp.reduce((a: number, x: any) => a + (x.Sum ?? 0), 0) : Math.max(...dp.map((x: any) => x[s] ?? 0));
    };
    const [inv, errs, dur, thr] = await Promise.all([stat("Invocations", "Sum"), stat("Errors", "Sum"), stat("Duration", "Maximum"), stat("Throttles", "Sum")]);
    setMetrics({ Invocations: inv, Errors: errs, "Max duration (ms)": dur, Throttles: thr });
    try {
      const s = await aws("logs", "DescribeLogStreams", { logGroupName: group, orderBy: "LastEventTime", descending: true, limit: 10 });
      setStreams(s.logStreams ?? []);
      const e = await aws("logs", "FilterLogEvents", { logGroupName: group, startTime: start.getTime(), limit: 200 });
      setEvents((e.events ?? []).slice(-200).reverse());
      setErr("");
    } catch (e) { setStreams([]); setEvents([]); setErr((e as Error).name === "ResourceNotFoundException" ? "No log group yet. It appears after the first invocation." : (e as Error).message); }
  }, [aws, fn, group, range]);
  useEffect(() => { load(); }, [load]);
  const requests = useMemo(() => (events ?? []).filter((e) => e.message.startsWith("REPORT")).map((e) => {
    const m = e.message.match(/RequestId: (\S+)\s+Duration: ([\d.]+) ms\s+Billed Duration: (\d+) ms\s+Memory Size: (\d+) MB\s+Max Memory Used: (\d+) MB/);
    return { t: e.timestamp, id: m?.[1] ?? "-", dur: m?.[2], billed: m?.[3], mem: m ? `${m[5]} / ${m[4]} MB` : "-", stream: e.logStreamName };
  }), [events]);
  return (
    <div className="space-y-5">
      <Container title="Metrics" actions={<><Select className="!w-40" value={range} onChange={(e) => setRange(e.target.value)} options={[{ value: "3600", label: "Last 1 hour" }, { value: "10800", label: "Last 3 hours" }, { value: "43200", label: "Last 12 hours" }, { value: "86400", label: "Last 1 day" }, { value: "604800", label: "Last 1 week" }]} /><Button onClick={load}>Refresh</Button></>}>
        <div className="grid gap-3 md:grid-cols-4">
          {Object.entries(metrics).map(([k, v]) => (
            <div key={k} className="rounded-xl border border-slate-200 p-4"><div className="text-xs font-bold text-slate-600">{k}</div><div className="mt-1 text-2xl font-bold">{v === null || v === undefined ? "-" : Math.round(v * 100) / 100}</div></div>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">From CloudWatch namespace AWS/Lambda. A dash means LocalStack has recorded no datapoints for that metric in the range.</p>
      </Container>
      <DataTable title="Recent invocations" description="Parsed from the REPORT lines in CloudWatch Logs." rows={requests} rowKey={(r) => r.id + r.t} selectable="none" onRefresh={load}
        columns={[{ key: "t", header: "Timestamp", render: (r) => fmtDate(r.t) }, { key: "id", header: "Request ID" }, { key: "dur", header: "Duration", render: (r) => r.dur ? `${r.dur} ms` : "-" }, { key: "billed", header: "Billed", render: (r) => r.billed ? `${r.billed} ms` : "-" }, { key: "mem", header: "Memory used" }]} />
      <Container title="Logs" description={err || undefined} actions={<Link href={`/logs/${encodeURIComponent(group)}`}><Button>View CloudWatch logs</Button></Link>}>
        {events === undefined ? <Spinner /> : events.length === 0 ? <p className="text-sm text-slate-500">No log events in this range.</p> : (
          <pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 text-xs leading-5 text-slate-100">{events.map((e) => `${new Date(e.timestamp).toISOString()}  ${e.message.trimEnd()}`).join("\n")}</pre>
        )}
        {streams && streams.length > 0 && <p className="mt-2 text-xs text-slate-500">{streams.length} recent log streams, newest {fmtDate(streams[0].lastEventTimestamp)}</p>}
      </Container>
    </div>
  );
}

// ---------------------------------------------------------------- Configuration
const SECTIONS = [
  ["general", "General configuration"], ["triggers", "Triggers"], ["permissions", "Permissions"], ["destinations", "Destinations"], ["url", "Function URL"],
  ["env", "Environment variables"], ["tags", "Tags"], ["concurrency", "Concurrency"], ["async", "Asynchronous invocation"],
] as const;

function ConfigTab({ c, tags, section, onSection, onDone }: { c: any; tags: Record<string, string>; section: string; onSection: (s: string) => void; onDone: () => void }) {
  return (
    <div className="grid gap-5 md:grid-cols-[220px_1fr]">
      <nav className="space-y-1">
        {SECTIONS.map(([id, label]) => (
          <button key={id} onClick={() => onSection(id)} className={cx("block w-full rounded-md px-3 py-1.5 text-left text-sm", section === id ? "bg-[#f2f8fd] font-bold text-[#0972d3]" : "text-slate-700 hover:bg-slate-100")}>{label}</button>
        ))}
      </nav>
      <div>
        {section === "general" && <GeneralConfig c={c} onDone={onDone} />}
        {section === "triggers" && <TriggersSection fn={c.FunctionName} />}
        {section === "permissions" && <PermissionsSection c={c} />}
        {section === "destinations" && <AsyncSection fn={c.FunctionName} mode="destinations" />}
        {section === "url" && <UrlSection fn={c.FunctionName} />}
        {section === "env" && <EnvSection c={c} onDone={onDone} />}
        {section === "tags" && <TagsSection arn={c.FunctionArn} tags={tags} onDone={onDone} />}
        {section === "concurrency" && <ConcurrencySection fn={c.FunctionName} />}
        {section === "async" && <AsyncSection fn={c.FunctionName} mode="async" />}
      </div>
    </div>
  );
}

function GeneralConfig({ c, onDone }: { c: any; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ description: c.Description ?? "", memory: String(c.MemorySize), ephemeral: String(c.EphemeralStorage?.Size ?? 512), timeout: String(c.Timeout), role: c.Role });
  const mins = Math.floor(c.Timeout / 60), secs = c.Timeout % 60;
  return (
    <Container title="General configuration" actions={<Button onClick={() => setEdit(true)}>Edit</Button>}>
      <KeyValue cols={3} items={[
        { label: "Description", value: c.Description || "-" }, { label: "Memory", value: `${c.MemorySize} MB` }, { label: "Ephemeral storage", value: `${c.EphemeralStorage?.Size ?? 512} MB` },
        { label: "Timeout", value: `${mins} min ${secs} sec` }, { label: "SnapStart", value: c.SnapStart?.ApplyOn ?? "None" }, { label: "Package type", value: c.PackageType ?? "Zip" },
      ]} />
      <Modal open={edit} onClose={() => setEdit(false)} title="Edit basic settings" footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try { await aws("lambda", "UpdateFunctionConfiguration", { FunctionName: c.FunctionName, Description: f.description, MemorySize: +f.memory, EphemeralStorage: { Size: +f.ephemeral }, Timeout: +f.timeout, Role: f.role }); toast.success("Successfully updated the function configuration."); setEdit(false); onDone(); } catch (e) { toast.error(e); }
      }}>Save</Button></>}>
        <Field label="Description - optional"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Memory" hint="Set memory to between 128 MB and 10240 MB"><Input type="number" value={f.memory} onChange={(e) => setF({ ...f, memory: e.target.value })} /></Field>
        <Field label="Ephemeral storage" hint="Set ephemeral storage (/tmp) to between 512 MB and 10240 MB"><Input type="number" value={f.ephemeral} onChange={(e) => setF({ ...f, ephemeral: e.target.value })} /></Field>
        <Field label="Timeout (seconds)" hint="1 to 900"><Input type="number" value={f.timeout} onChange={(e) => setF({ ...f, timeout: e.target.value })} /></Field>
        <Field label="Execution role ARN"><Input value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} /></Field>
      </Modal>
    </Container>
  );
}

function TriggersSection({ fn }: { fn: string }) {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [arn, setArn] = useState("");
  const [batch, setBatch] = useState("10");
  const [windowS, setWindowS] = useState("0");
  const [pos, setPos] = useState("LATEST");
  const [filter, setFilter] = useState("");
  const [partial, setPartial] = useState(false);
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
  const filterOk = !filter || tryJson(filter).ok;
  const cur = rows?.find((r) => r.UUID === sel[0]);
  return (
    <>
      <DataTable title="Triggers" description="Queues and streams Lambda polls for this function. S3, SNS, EventBridge and API Gateway triggers are set up on the source and appear under Permissions." rows={rows} rowKey={(r) => r.UUID} selected={sel} onSelect={setSel} onRefresh={load}
        actions={<>
          <Button disabled={!cur} onClick={async () => { try { await aws("lambda", "UpdateEventSourceMapping", { UUID: cur.UUID, Enabled: cur.State !== "Enabled" }); load(); } catch (e) { toast.error(e); } }}>{cur?.State === "Enabled" ? "Disable" : "Enable"}</Button>
          <Button disabled={!cur} onClick={async () => { try { await aws("lambda", "DeleteEventSourceMapping", { UUID: cur.UUID }); setSel([]); load(); } catch (e) { toast.error(e); } }}>Delete</Button>
          <Button variant="primary" onClick={() => setOpen(true)}>Add trigger</Button>
        </>}
        columns={[
          { key: "EventSourceArn", header: "Source", render: (r) => `${serviceOfArn(r.EventSourceArn)}: ${lastArnPart(r.EventSourceArn)}` },
          { key: "State", header: "State", render: (r) => <StatusText status={r.State} /> },
          { key: "BatchSize", header: "Batch size" },
          { key: "MaximumBatchingWindowInSeconds", header: "Batch window", render: (r) => `${r.MaximumBatchingWindowInSeconds ?? 0}s` },
          { key: "f", header: "Filters", render: (r) => r.FilterCriteria?.Filters?.length ? <Badge tone="blue">{r.FilterCriteria.Filters.length}</Badge> : "-" },
          { key: "LastModified", header: "Last modified", render: (r) => fmtDate(r.LastModified) },
        ]} />
      <Modal open={open} onClose={() => setOpen(false)} size="lg" title="Add trigger" footer={<><Button variant="link" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!arn || !filterOk} onClick={async () => {
        try {
          await aws("lambda", "CreateEventSourceMapping", {
            FunctionName: fn, EventSourceArn: arn, BatchSize: +batch, MaximumBatchingWindowInSeconds: +windowS || undefined,
            ...(isStream ? { StartingPosition: pos } : {}),
            ...(filter ? { FilterCriteria: { Filters: [{ Pattern: filter }] } } : {}),
            ...(partial ? { FunctionResponseTypes: ["ReportBatchItemFailures"] } : {}),
          });
          toast.success("The trigger was successfully added."); setOpen(false); load();
        } catch (e) { toast.error(e); }
      }}>Add</Button></>}>
        <Field label="Source"><Select value={arn} onChange={(e) => setArn(e.target.value)} options={[{ value: "", label: sources.length ? "Choose a queue or stream" : "Loading sources" }, ...sources]} /></Field>
        <Field label="…or event source ARN"><Input value={arn} onChange={(e) => setArn(e.target.value)} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Batch size"><Input type="number" value={batch} onChange={(e) => setBatch(e.target.value)} /></Field>
          <Field label="Batch window (s)"><Input type="number" value={windowS} onChange={(e) => setWindowS(e.target.value)} /></Field>
          {isStream && <Field label="Starting position"><Select value={pos} onChange={(e) => setPos(e.target.value)} options={["LATEST", "TRIM_HORIZON"]} /></Field>}
        </div>
        <Field label="Filter criteria - optional" hint='Event pattern, for example {"body": {"type": ["order"]}}'><Textarea value={filter} onChange={(e) => setFilter(e.target.value)} className="!min-h-[80px]" /></Field>
        {!filterOk && <p className="text-xs text-red-600">Filter must be valid JSON.</p>}
        <Checkbox checked={partial} onChange={setPartial} label="Report batch item failures" description="Let the function return the IDs of failed messages so only those are retried." />
      </Modal>
    </>
  );
}

function PermissionsSection({ c }: { c: any }) {
  const aws = useAws();
  const toast = useToast();
  const roleName = c.Role?.split("/").pop();
  const [role, setRole] = useState<any>();
  const [inline, setInline] = useState<string[]>([]);
  const [attached, setAttached] = useState<any[]>([]);
  const [stmts, setStmts] = useState<any[]>();
  const [add, setAdd] = useState(false);
  const [p, setP] = useState({ sid: "", principal: "s3.amazonaws.com", action: "lambda:InvokeFunction", source: "" });
  const load = useCallback(() => {
    aws("iam", "GetRole", { RoleName: roleName }).then((d) => setRole(d.Role)).catch(() => setRole(null));
    aws("iam", "ListRolePolicies", { RoleName: roleName }).then((d) => setInline(d.PolicyNames ?? [])).catch(() => setInline([]));
    aws("iam", "ListAttachedRolePolicies", { RoleName: roleName }).then((d) => setAttached(d.AttachedPolicies ?? [])).catch(() => setAttached([]));
    aws("lambda", "GetPolicy", { FunctionName: c.FunctionName }).then((d) => setStmts(JSON.parse(d.Policy).Statement ?? [])).catch(() => setStmts([]));
  }, [aws, roleName, c.FunctionName]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Container title="Execution role">
        <KeyValue cols={2} items={[
          { label: "Role name", value: role ? <Link className="text-[#0972d3] underline" href={`/iam?tab=roles&q=${encodeURIComponent(roleName)}`}>{roleName}</Link> : <span>{roleName} <Badge tone="amber">role not found in IAM</Badge></span> },
          { label: "Role ARN", value: c.Role, copy: c.Role },
          { label: "Inline policies", value: inline.join(", ") || "-" },
          { label: "Managed policies", value: attached.map((a) => a.PolicyName).join(", ") || "-" },
        ]} />
        <p className="mt-2 text-xs text-slate-500">Change the role under General configuration. LocalStack Community doesn&apos;t enforce these permissions.</p>
      </Container>
      <DataTable title="Resource-based policy statements" description="Which AWS services and accounts may invoke this function." rows={stmts} rowKey={(s) => s.Sid} selectable="none" onRefresh={load}
        actions={<Button variant="primary" onClick={() => setAdd(true)}>Add permissions</Button>}
        columns={[
          { key: "Sid", header: "Statement ID" },
          { key: "Principal", header: "Principal", render: (s) => s.Principal?.Service ?? s.Principal?.AWS ?? JSON.stringify(s.Principal) },
          { key: "Action", header: "Action", render: (s) => [].concat(s.Action).join(", ") },
          { key: "Condition", header: "Conditions", render: (s) => s.Condition ? <code className="text-xs">{JSON.stringify(s.Condition)}</code> : "-" },
          { key: "x", header: "", render: (s) => <Button variant="link" onClick={async () => { try { await aws("lambda", "RemovePermission", { FunctionName: c.FunctionName, StatementId: s.Sid }); toast.success("Statement removed"); load(); } catch (e) { toast.error(e); } }}>Delete</Button> },
        ]} />
      <Modal open={add} onClose={() => setAdd(false)} title="Add permissions" footer={<><Button variant="link" onClick={() => setAdd(false)}>Cancel</Button><Button variant="primary" disabled={!p.sid} onClick={async () => {
        try { await aws("lambda", "AddPermission", { FunctionName: c.FunctionName, StatementId: p.sid, Principal: p.principal, Action: p.action, SourceArn: p.source || undefined }); toast.success("Permission added"); setAdd(false); load(); } catch (e) { toast.error(e); }
      }}>Save</Button></>}>
        <Field label="Statement ID"><Input value={p.sid} onChange={(e) => setP({ ...p, sid: e.target.value })} placeholder="s3-invoke" /></Field>
        <Field label="Principal" hint="A service (s3.amazonaws.com), an account ID, or *"><Select value={p.principal} onChange={(e) => setP({ ...p, principal: e.target.value })} options={["s3.amazonaws.com", "sns.amazonaws.com", "events.amazonaws.com", "apigateway.amazonaws.com", "scheduler.amazonaws.com", "logs.amazonaws.com", "*"]} /></Field>
        <Field label="Source ARN - optional"><Input value={p.source} onChange={(e) => setP({ ...p, source: e.target.value })} placeholder="arn:aws:s3:::my-bucket" /></Field>
        <Field label="Action"><Select value={p.action} onChange={(e) => setP({ ...p, action: e.target.value })} options={["lambda:InvokeFunction", "lambda:InvokeFunctionUrl", "lambda:GetFunction"]} /></Field>
      </Modal>
    </div>
  );
}

function AsyncSection({ fn, mode }: { fn: string; mode: "async" | "destinations" }) {
  const aws = useAws();
  const toast = useToast();
  const [cfg, setCfg] = useState<any>(undefined);
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ age: "21600", retries: "2", onSuccess: "", onFailure: "" });
  const [targets, setTargets] = useState<{ value: string; label: string }[]>([]);
  const load = useCallback(() => aws("lambda", "GetFunctionEventInvokeConfig", { FunctionName: fn }).then((d) => { setCfg(d); setF({ age: String(d.MaximumEventAgeInSeconds ?? 21600), retries: String(d.MaximumRetryAttempts ?? 2), onSuccess: d.DestinationConfig?.OnSuccess?.Destination ?? "", onFailure: d.DestinationConfig?.OnFailure?.Destination ?? "" }); }).catch(() => setCfg(null)), [aws, fn]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!edit) return;
    (async () => {
      const out: { value: string; label: string }[] = [];
      const q = await aws("sqs", "ListQueues", {}).catch(() => ({}));
      for (const u of q.QueueUrls ?? []) { const a = await aws("sqs", "GetQueueAttributes", { QueueUrl: u, AttributeNames: ["QueueArn"] }).catch(() => null); if (a) out.push({ value: a.Attributes.QueueArn, label: `SQS queue: ${u.split("/").pop()}` }); }
      const t = await aws("sns", "ListTopics", {}).catch(() => ({}));
      for (const x of t.Topics ?? []) out.push({ value: x.TopicArn, label: `SNS topic: ${lastArnPart(x.TopicArn)}` });
      const l = await aws("lambda", "ListFunctions", {}).catch(() => ({}));
      for (const x of l.Functions ?? []) if (x.FunctionName !== fn) out.push({ value: x.FunctionArn, label: `Lambda function: ${x.FunctionName}` });
      const b = await aws("events", "ListEventBuses", {}).catch(() => ({}));
      for (const x of b.EventBuses ?? []) out.push({ value: x.Arn, label: `EventBridge bus: ${x.Name}` });
      setTargets(out);
    })();
  }, [edit, aws, fn]);
  const save = async () => {
    try {
      await aws("lambda", "PutFunctionEventInvokeConfig", { FunctionName: fn, MaximumEventAgeInSeconds: +f.age, MaximumRetryAttempts: +f.retries,
        DestinationConfig: { OnSuccess: f.onSuccess ? { Destination: f.onSuccess } : {}, OnFailure: f.onFailure ? { Destination: f.onFailure } : {} } });
      toast.success("Saved"); setEdit(false); load();
    } catch (e) { toast.error(e); }
  };
  const age = +(cfg?.MaximumEventAgeInSeconds ?? 21600);
  return (
    <Container title={mode === "async" ? "Asynchronous invocation" : "Destinations"} description={mode === "destinations" ? "Send a record of each asynchronous invocation to another service when it succeeds or fails." : undefined}
      actions={<><Button onClick={() => setEdit(true)}>Edit</Button>{cfg && <Button onClick={async () => { try { await aws("lambda", "DeleteFunctionEventInvokeConfig", { FunctionName: fn }); toast.success("Reset to defaults"); load(); } catch (e) { toast.error(e); } }}>Remove</Button>}</>}>
      {cfg === undefined ? <Spinner /> : mode === "async" ? (
        <KeyValue cols={3} items={[{ label: "Maximum age of event", value: `${Math.floor(age / 3600)} h ${Math.floor((age % 3600) / 60)} min ${age % 60} sec` }, { label: "Retry attempts", value: cfg?.MaximumRetryAttempts ?? 2 }, { label: "Dead-letter queue", value: "-" }]} />
      ) : (
        <KeyValue cols={2} items={[{ label: "On success", value: cfg?.DestinationConfig?.OnSuccess?.Destination || "-" }, { label: "On failure", value: cfg?.DestinationConfig?.OnFailure?.Destination || "-" }]} />
      )}
      <Modal open={edit} onClose={() => setEdit(false)} title={mode === "async" ? "Edit asynchronous configuration" : "Edit destinations"} footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Maximum age of event (seconds)" hint="60 to 21600"><Input type="number" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value })} /></Field>
          <Field label="Retry attempts" hint="0 to 2"><Select value={f.retries} onChange={(e) => setF({ ...f, retries: e.target.value })} options={["0", "1", "2"]} /></Field>
        </div>
        <Field label="On success destination"><Select value={f.onSuccess} onChange={(e) => setF({ ...f, onSuccess: e.target.value })} options={[{ value: "", label: "None" }, ...targets]} /></Field>
        <Field label="On failure destination"><Select value={f.onFailure} onChange={(e) => setF({ ...f, onFailure: e.target.value })} options={[{ value: "", label: "None" }, ...targets]} /></Field>
      </Modal>
    </Container>
  );
}

function UrlSection({ fn }: { fn: string }) {
  const aws = useAws();
  const toast = useToast();
  const [cfg, setCfg] = useState<any>(undefined);
  const [edit, setEdit] = useState(false);
  const [auth, setAuth] = useState<"NONE" | "AWS_IAM">("NONE");
  const [cors, setCors] = useState({ on: false, origins: "*", methods: "*", headers: "*", maxAge: "0", creds: false });
  const [stream, setStream] = useState(false);
  const load = useCallback(() => aws("lambda", "GetFunctionUrlConfig", { FunctionName: fn }).then((d) => {
    setCfg(d); setAuth(d.AuthType); setStream(d.InvokeMode === "RESPONSE_STREAM");
    setCors({ on: !!d.Cors, origins: (d.Cors?.AllowOrigins ?? ["*"]).join(","), methods: (d.Cors?.AllowMethods ?? ["*"]).join(","), headers: (d.Cors?.AllowHeaders ?? ["*"]).join(","), maxAge: String(d.Cors?.MaxAge ?? 0), creds: !!d.Cors?.AllowCredentials });
  }).catch(() => setCfg(null)), [aws, fn]);
  useEffect(() => { load(); }, [load]);
  const save = async () => {
    const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
    const input = { FunctionName: fn, AuthType: auth, InvokeMode: stream ? "RESPONSE_STREAM" : "BUFFERED", Cors: cors.on ? { AllowOrigins: split(cors.origins), AllowMethods: split(cors.methods), AllowHeaders: split(cors.headers), MaxAge: +cors.maxAge, AllowCredentials: cors.creds } : {} };
    try {
      await aws("lambda", cfg ? "UpdateFunctionUrlConfig" : "CreateFunctionUrlConfig", input);
      if (auth === "NONE") await aws("lambda", "AddPermission", { FunctionName: fn, StatementId: "FunctionURLAllowPublicAccess", Action: "lambda:InvokeFunctionUrl", Principal: "*", FunctionUrlAuthType: "NONE" }).catch(() => {});
      toast.success(cfg ? "Function URL updated" : "Function URL created"); setEdit(false); load();
    } catch (e) { toast.error(e); }
  };
  return (
    <Container title="Function URL" actions={cfg ? <><Button onClick={() => setEdit(true)}>Edit</Button><Button onClick={async () => { try { await aws("lambda", "DeleteFunctionUrlConfig", { FunctionName: fn }); toast.success("Function URL deleted"); load(); } catch (e) { toast.error(e); } }}>Delete</Button></> : <Button variant="primary" onClick={() => setEdit(true)}>Create function URL</Button>}>
      {cfg === undefined ? <Spinner /> : cfg ? (
        <KeyValue cols={2} items={[
          { label: "Function URL", value: <a className="break-all text-[#0972d3] underline" href={cfg.FunctionUrl} target="_blank" rel="noreferrer">{cfg.FunctionUrl}</a>, copy: cfg.FunctionUrl },
          { label: "Auth type", value: cfg.AuthType }, { label: "Invoke mode", value: cfg.InvokeMode ?? "BUFFERED" },
          { label: "CORS", value: cfg.Cors ? `Origins ${(cfg.Cors.AllowOrigins ?? []).join(", ")}` : "Not configured" },
          { label: "Created", value: fmtDate(cfg.CreationTime) }, { label: "Last modified", value: fmtDate(cfg.LastModifiedTime) },
        ]} />
      ) : <p className="text-sm text-slate-600">No function URL is configured. Create one to call the function with plain HTTP.</p>}
      <Modal open={edit} onClose={() => setEdit(false)} size="lg" title={cfg ? "Edit function URL" : "Create function URL"} footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
        <Field label="Auth type"><RadioGroup value={auth} onChange={setAuth} items={[{ value: "AWS_IAM", label: "AWS_IAM", description: "Only authenticated IAM users and roles can call the URL." }, { value: "NONE", label: "NONE", description: "Public URL; Lambda adds a resource-based policy allowing lambda:InvokeFunctionUrl for everyone." }]} /></Field>
        <Checkbox checked={stream} onChange={setStream} label="Response streaming (RESPONSE_STREAM invoke mode)" />
        <Checkbox checked={cors.on} onChange={(v) => setCors({ ...cors, on: v })} label="Configure cross-origin resource sharing (CORS)" />
        {cors.on && (
          <div className="grid grid-cols-2 gap-3 pl-6">
            <Field label="Allow origin"><Input value={cors.origins} onChange={(e) => setCors({ ...cors, origins: e.target.value })} /></Field>
            <Field label="Allow methods"><Input value={cors.methods} onChange={(e) => setCors({ ...cors, methods: e.target.value })} /></Field>
            <Field label="Allow headers"><Input value={cors.headers} onChange={(e) => setCors({ ...cors, headers: e.target.value })} /></Field>
            <Field label="Max age (seconds)"><Input type="number" value={cors.maxAge} onChange={(e) => setCors({ ...cors, maxAge: e.target.value })} /></Field>
            <Checkbox checked={cors.creds} onChange={(v) => setCors({ ...cors, creds: v })} label="Allow credentials" />
          </div>
        )}
      </Modal>
    </Container>
  );
}

function EnvSection({ c, onDone }: { c: any; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const vars = Object.entries(c.Environment?.Variables ?? {}).map(([Key, Value]) => ({ Key, Value: String(Value) }));
  const [edit, setEdit] = useState(false);
  const [env, setEnv] = useState(vars);
  return (
    <>
      <DataTable title={`Environment variables (${vars.length})`} description="Key-value pairs your function code reads at runtime." rows={vars} rowKey={(v) => v.Key} selectable="none"
        actions={<Button onClick={() => { setEnv(vars); setEdit(true); }}>Edit</Button>}
        columns={[{ key: "Key", header: "Key" }, { key: "Value", header: "Value" }]} />
      <Modal open={edit} onClose={() => setEdit(false)} size="lg" title="Edit environment variables" footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try { await aws("lambda", "UpdateFunctionConfiguration", { FunctionName: c.FunctionName, Environment: { Variables: Object.fromEntries(env.filter((e) => e.Key).map((e) => [e.Key, e.Value])) } }); toast.success("Environment variables saved"); setEdit(false); onDone(); } catch (e) { toast.error(e); }
      }}>Save</Button></>}>
        <TagEditor value={env} onChange={setEnv} />
      </Modal>
    </>
  );
}

function TagsSection({ arn, tags, onDone }: { arn: string; tags: Record<string, string>; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const rows = Object.entries(tags).map(([Key, Value]) => ({ Key, Value }));
  const [edit, setEdit] = useState(false);
  const [t, setT] = useState(rows);
  return (
    <>
      <DataTable title={`Tags (${rows.length})`} rows={rows} rowKey={(r) => r.Key} selectable="none" actions={<Button onClick={() => { setT(rows); setEdit(true); }}>Manage tags</Button>}
        columns={[{ key: "Key", header: "Key" }, { key: "Value", header: "Value" }]} />
      <Modal open={edit} onClose={() => setEdit(false)} size="lg" title="Manage tags" footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try {
          const keep = t.filter((x) => x.Key);
          const removed = rows.map((r) => r.Key).filter((k) => !keep.some((x) => x.Key === k));
          if (removed.length) await aws("lambda", "UntagResource", { Resource: arn, TagKeys: removed });
          if (keep.length) await aws("lambda", "TagResource", { Resource: arn, Tags: Object.fromEntries(keep.map((x) => [x.Key, x.Value])) });
          toast.success("Tags saved"); setEdit(false); onDone();
        } catch (e) { toast.error(e); }
      }}>Save</Button></>}>
        <TagEditor value={t} onChange={setT} />
      </Modal>
    </>
  );
}

function ConcurrencySection({ fn }: { fn: string }) {
  const aws = useAws();
  const toast = useToast();
  const [cur, setCur] = useState<number | null | undefined>(undefined);
  const [acct, setAcct] = useState<any>();
  const [edit, setEdit] = useState(false);
  const [mode, setMode] = useState<"unreserved" | "reserve">("unreserved");
  const [n, setN] = useState("10");
  const load = useCallback(() => {
    aws("lambda", "GetFunctionConcurrency", { FunctionName: fn }).then((d) => setCur(d.ReservedConcurrentExecutions ?? null)).catch(() => setCur(null));
    aws("lambda", "GetAccountSettings", {}).then((d) => setAcct(d.AccountLimit)).catch(() => {});
  }, [aws, fn]);
  useEffect(() => { load(); }, [load]);
  return (
    <Container title="Concurrency" actions={<Button onClick={() => { setMode(cur == null ? "unreserved" : "reserve"); setN(String(cur ?? 10)); setEdit(true); }}>Edit</Button>}>
      <KeyValue cols={2} items={[{ label: "Function concurrency", value: cur === undefined ? "…" : cur === null ? "Use unreserved account concurrency" : `${cur} reserved` }, { label: "Unreserved account concurrency", value: acct?.UnreservedConcurrentExecutions ?? "-" }]} />
      <Modal open={edit} onClose={() => setEdit(false)} title="Edit concurrency" footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try {
          if (mode === "reserve") await aws("lambda", "PutFunctionConcurrency", { FunctionName: fn, ReservedConcurrentExecutions: +n });
          else await aws("lambda", "DeleteFunctionConcurrency", { FunctionName: fn });
          toast.success("Concurrency saved"); setEdit(false); load();
        } catch (e) { toast.error(e); }
      }}>Save</Button></>}>
        <RadioGroup value={mode} onChange={setMode} items={[{ value: "unreserved", label: "Use unreserved account concurrency" }, { value: "reserve", label: "Reserve concurrency", description: "0 throttles every invocation." }]} />
        {mode === "reserve" && <Field label="Reserved concurrency"><Input type="number" min={0} value={n} onChange={(e) => setN(e.target.value)} /></Field>}
      </Modal>
    </Container>
  );
}

// ---------------------------------------------------------------- Aliases & versions
function AliasesTab({ fn }: { fn: string }) {
  const aws = useAws();
  const toast = useToast();
  const [aliases, setAliases] = useState<any[]>();
  const [versions, setVersions] = useState<string[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [form, setForm] = useState<null | { name: string; desc: string; version: string; weighted: boolean; v2: string; w: string; editing: boolean }>(null);
  const load = useCallback(() => {
    aws("lambda", "ListAliases", { FunctionName: fn }).then((d) => setAliases(d.Aliases ?? [])).catch(toast.error);
    aws("lambda", "ListVersionsByFunction", { FunctionName: fn }).then((d) => setVersions((d.Versions ?? []).map((v: any) => v.Version))).catch(() => {});
  }, [aws, fn, toast.error]);
  useEffect(() => { load(); }, [load]);
  const cur = aliases?.find((a) => a.Name === sel[0]);
  const openEdit = (a?: any) => {
    const extra = a?.RoutingConfig?.AdditionalVersionWeights ?? {};
    const [v2, w] = Object.entries(extra)[0] ?? ["", 0];
    setForm({ name: a?.Name ?? "", desc: a?.Description ?? "", version: a?.FunctionVersion ?? versions[versions.length - 1] ?? "$LATEST", weighted: !!v2, v2: String(v2), w: String(Math.round(Number(w) * 100)), editing: !!a });
  };
  const save = async () => {
    if (!form) return;
    const input = { FunctionName: fn, Name: form.name, Description: form.desc, FunctionVersion: form.version, RoutingConfig: form.weighted && form.v2 ? { AdditionalVersionWeights: { [form.v2]: +form.w / 100 } } : { AdditionalVersionWeights: {} } };
    try { await aws("lambda", form.editing ? "UpdateAlias" : "CreateAlias", input); toast.success(`Alias ${form.name} saved`); setForm(null); load(); } catch (e) { toast.error(e); }
  };
  return (
    <>
      <DataTable title="Aliases" description="An alias is a named pointer to a version, optionally splitting traffic between two versions." rows={aliases} rowKey={(a) => a.Name} selected={sel} onSelect={setSel} onRefresh={load}
        actions={<><Button disabled={!cur} onClick={() => openEdit(cur)}>Edit</Button><Button disabled={!cur} onClick={async () => { try { await aws("lambda", "DeleteAlias", { FunctionName: fn, Name: cur.Name }); setSel([]); load(); } catch (e) { toast.error(e); } }}>Delete</Button><Button variant="primary" onClick={() => openEdit()}>Create alias</Button></>}
        columns={[
          { key: "Name", header: "Name" },
          { key: "FunctionVersion", header: "Version" },
          { key: "w", header: "Weighted routing", render: (a) => Object.entries(a.RoutingConfig?.AdditionalVersionWeights ?? {}).map(([v, w]) => `${Math.round((1 - Number(w)) * 100)}% v${a.FunctionVersion} / ${Math.round(Number(w) * 100)}% v${v}`).join(", ") || "-" },
          { key: "Description", header: "Description", render: (a) => a.Description || "-" },
          { key: "AliasArn", header: "ARN" },
        ]} />
      <Modal open={!!form} onClose={() => setForm(null)} title={form?.editing ? `Edit alias ${form.name}` : "Create alias"} footer={<><Button variant="link" onClick={() => setForm(null)}>Cancel</Button><Button variant="primary" disabled={!form?.name} onClick={save}>Save</Button></>}>
        {form && <>
          {!form.editing && <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="live" /></Field>}
          <Field label="Description - optional"><Input value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} /></Field>
          <Field label="Version"><Select value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} options={versions} /></Field>
          <Checkbox checked={form.weighted} onChange={(v) => setForm({ ...form, weighted: v })} label="Weighted alias" description="Send part of the traffic to a second version (published versions only)." />
          {form.weighted && <div className="grid grid-cols-2 gap-3 pl-6">
            <Field label="Additional version"><Select value={form.v2} onChange={(e) => setForm({ ...form, v2: e.target.value })} options={[{ value: "", label: "Choose a version" }, ...versions.filter((v) => v !== "$LATEST" && v !== form.version)]} /></Field>
            <Field label="Weight (%)"><Input type="number" min={0} max={100} value={form.w} onChange={(e) => setForm({ ...form, w: e.target.value })} /></Field>
          </div>}
        </>}
      </Modal>
    </>
  );
}

function VersionsTab({ fn, onPublish }: { fn: string; onPublish: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [versions, setVersions] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const load = useCallback(() => aws("lambda", "ListVersionsByFunction", { FunctionName: fn }).then((d) => setVersions((d.Versions ?? []).reverse())).catch(toast.error), [aws, fn, toast.error]);
  useEffect(() => { load(); }, [load]);
  return (
    <DataTable title="Versions" description="A version is an immutable snapshot of the code and configuration." rows={versions} rowKey={(v) => v.Version} selected={sel} onSelect={setSel} onRefresh={load}
      actions={<><Button disabled={!sel.length || sel[0] === "$LATEST"} onClick={async () => { try { await aws("lambda", "DeleteFunction", { FunctionName: fn, Qualifier: sel[0] }); toast.success(`Deleted version ${sel[0]}`); setSel([]); load(); } catch (e) { toast.error(e); } }}>Delete</Button><Button variant="primary" onClick={async () => { await onPublish(); }}>Publish new version</Button></>}
      columns={[
        { key: "Version", header: "Version" },
        { key: "Description", header: "Description", render: (v) => v.Description || "-" },
        { key: "Runtime", header: "Runtime", render: (v) => runtimeLabel(v.Runtime) },
        { key: "LastModified", header: "Last modified", render: (v) => fmtDate(v.LastModified) },
        { key: "CodeSha256", header: "Code SHA-256", render: (v) => <span className="font-mono text-xs">{v.CodeSha256?.slice(0, 16)}…</span> },
        { key: "FunctionArn", header: "ARN" },
      ]} />
  );
}
