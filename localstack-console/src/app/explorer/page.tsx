"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Play, Trash2 } from "lucide-react";
import { useAws, useConnection } from "@/lib/connection";
import { SERVICES, SERVICE_MAP } from "@/lib/services";
import { Alert, Badge, Button, Container, CopyButton, Input, JsonView, PageHeader, Select, Textarea } from "@/components/ui";
import { cx, tryJson } from "@/lib/util";

const CLI_NAMES: Record<string, string> = { s3: "s3api", logs: "logs", events: "events", stepfunctions: "stepfunctions", "resource-groups": "resource-groups", config: "configservice" };
const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z])([A-Z][a-z])/g, "$1-$2").toLowerCase();

interface Hist { service: string; op: string; input: string; at: number; ok: boolean }

export default function ExplorerPage() {
  return <Suspense><Explorer /></Suspense>;
}

function Explorer() {
  const params = useSearchParams();
  const aws = useAws();
  const { active } = useConnection();
  const [services, setServices] = useState<string[]>([]);
  const [service, setService] = useState(params.get("service") || "s3");
  const [ops, setOps] = useState<string[]>([]);
  const [opFilter, setOpFilter] = useState("");
  const [op, setOp] = useState(params.get("op") || "");
  const [input, setInput] = useState(params.get("input") || "{}");
  const [result, setResult] = useState<{ ok: boolean; data: unknown; ms: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState<Hist[]>([]);

  useEffect(() => {
    fetch("/api/aws/operations").then((r) => r.json()).then((d) => setServices(d.services));
    setHist(JSON.parse(localStorage.getItem("lsconsole.explorer.hist") || "[]"));
  }, []);
  useEffect(() => {
    fetch(`/api/aws/operations?service=${service}`).then((r) => r.json()).then((d) => {
      setOps(d.operations ?? []);
      setOp((cur) => (d.operations?.includes(cur) ? cur : d.operations?.find((o: string) => /^(List|Describe|Get)/.test(o)) ?? d.operations?.[0] ?? ""));
    });
  }, [service]);

  const parsed = tryJson(input);
  const visibleOps = useMemo(() => ops.filter((o) => o.toLowerCase().includes(opFilter.toLowerCase())), [ops, opFilter]);
  const readOnly = /^(List|Describe|Get|Head|Query|Scan|Search|Lookup|Batch[Gg]et|Receive|Test|Check|Simulate|Estimate|Validate)/.test(op);

  const run = async () => {
    if (!parsed.ok) return;
    setBusy(true);
    const t = performance.now();
    let ok = true;
    try {
      const data = await aws(service, op, parsed.value);
      setResult({ ok: true, data, ms: Math.round(performance.now() - t) });
    } catch (e) {
      ok = false;
      setResult({ ok: false, data: { name: (e as Error).name, message: (e as Error).message }, ms: Math.round(performance.now() - t) });
    } finally {
      setBusy(false);
      const h = [{ service, op, input, at: Date.now(), ok }, ...hist].slice(0, 50);
      setHist(h);
      localStorage.setItem("lsconsole.explorer.hist", JSON.stringify(h));
    }
  };

  const cli = `awslocal ${CLI_NAMES[service] ?? service} ${kebab(op)} --region ${active.region}${parsed.ok && Object.keys(parsed.value).length ? ` --cli-input-json '${JSON.stringify(parsed.value)}'` : ""}`;

  return (
    <div className="space-y-5">
      <PageHeader title="API Explorer" description="Call any operation of any LocalStack service with the AWS SDK v3. Binary inputs accept {&quot;$text&quot;: &quot;...&quot;} or {&quot;$binary&quot;: &quot;base64&quot;}." />
      <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
        <Container title="Operation">
          <div className="space-y-3">
            <Select value={service} onChange={(e) => setService(e.target.value)} options={(services.length ? services : SERVICES.map((s) => s.id)).map((s) => ({ value: s, label: SERVICE_MAP[s] ? `${SERVICE_MAP[s].name} (${s})` : s }))} />
            <Input placeholder={`Filter ${ops.length} operations`} value={opFilter} onChange={(e) => setOpFilter(e.target.value)} />
            <div className="h-[460px] overflow-y-auto rounded-md border border-slate-200">
              {visibleOps.map((o) => (
                <button key={o} onClick={() => setOp(o)} className={cx("block w-full truncate px-3 py-1.5 text-left font-mono text-xs", o === op ? "bg-[#0972d3] text-white" : "hover:bg-slate-100")}>{o}</button>
              ))}
            </div>
          </div>
        </Container>
        <div className="space-y-5">
          <Container
            title={<span className="font-mono">{service}:{op}</span>}
            actions={<>{!readOnly && <Badge tone="amber">mutating</Badge>}<Button variant="primary" onClick={run} loading={busy} disabled={!op || !parsed.ok}><Play className="h-4 w-4" /> Execute</Button></>}
          >
            <Textarea value={input} onChange={(e) => setInput(e.target.value)} className="min-h-[200px]" onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") run(); }} />
            {!parsed.ok && <p className="mt-1 text-xs text-red-600">Invalid JSON: {parsed.error}</p>}
            <div className="mt-3 flex items-start gap-2 rounded-md bg-slate-100 p-2 font-mono text-xs text-slate-700">
              <CopyButton text={cli} /><span className="break-all">{cli}</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">Ctrl/Cmd + Enter to execute. Account <b>{active.name}</b>, region <b>{active.region}</b>.</p>
          </Container>
          {result && (
            <Container title={<span className="flex items-center gap-2">Response <Badge tone={result.ok ? "green" : "red"}>{result.ok ? "200 OK" : "Error"}</Badge><span className="text-sm font-normal text-slate-500">{result.ms} ms</span></span>}>
              {!result.ok && <div className="mb-3"><Alert type="error">{(result.data as { message: string }).message}</Alert></div>}
              <JsonView value={result.data} />
            </Container>
          )}
          <Container title="History" actions={hist.length > 0 && <Button variant="link" onClick={() => { setHist([]); localStorage.removeItem("lsconsole.explorer.hist"); }}><Trash2 className="h-4 w-4" /> Clear</Button>}>
            {hist.length === 0 ? <p className="text-sm text-slate-500">No calls yet.</p> : (
              <div className="divide-y text-sm">
                {hist.map((h, i) => (
                  <button key={i} onClick={() => { setService(h.service); setOp(h.op); setInput(h.input); }} className="flex w-full items-center gap-3 py-1.5 text-left hover:bg-slate-50">
                    <span className={cx("h-2 w-2 rounded-full", h.ok ? "bg-green-600" : "bg-red-600")} />
                    <span className="font-mono text-xs">{h.service}:{h.op}</span>
                    <span className="ml-auto text-xs text-slate-500">{new Date(h.at).toLocaleString()}</span>
                  </button>
                ))}
              </div>
            )}
          </Container>
        </div>
      </div>
    </div>
  );
}
