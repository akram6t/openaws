"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useAwsQuery } from "@/lib/connection";
import { Breadcrumbs, Button, Container, ErrorAlert, KeyValue, PageHeader, Spinner } from "@/components/ui";
import { fmtBytes } from "@/lib/util";
import { runtimeLabel } from "@/lib/lambdaTemplates";

export default function LambdaDashboard() {
  const acct = useAwsQuery<any>("lambda", "GetAccountSettings", {});
  const fns = useAwsQuery<any[]>("lambda", "ListFunctions", {}, { select: (d) => d.Functions ?? [] });
  const esm = useAwsQuery<any[]>("lambda", "ListEventSourceMappings", {}, { select: (d) => d.EventSourceMappings ?? [] });
  const layers = useAwsQuery<any[]>("lambda", "ListLayers", {}, { select: (d) => d.Layers ?? [] });
  const L = acct.data?.AccountLimit, U = acct.data?.AccountUsage;
  const byRuntime = Object.entries((fns.data ?? []).reduce((a: Record<string, number>, f) => { const k = f.PackageType === "Image" ? "Container image" : runtimeLabel(f.Runtime); a[k] = (a[k] ?? 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Lambda", href: "/lambda/dashboard" }, { label: "Dashboard" }]} />
      <PageHeader title="Dashboard" actions={<Link href="/lambda/create"><Button variant="primary">Create function</Button></Link>} />
      {acct.error && <ErrorAlert error={acct.error} onRetry={acct.refresh} />}
      <Container title="Resources for this Region">
        {acct.loading ? <Spinner /> : (
          <KeyValue cols={4} items={[
            { label: "Lambda functions", value: <Link className="text-[#0972d3] underline" href="/lambda">{U?.FunctionCount ?? fns.data?.length ?? 0}</Link> },
            { label: "Code storage", value: `${fmtBytes(U?.TotalCodeSize ?? 0)} of ${fmtBytes(L?.TotalCodeSize ?? 0)}` },
            { label: "Full account concurrency", value: L?.ConcurrentExecutions ?? "-" },
            { label: "Unreserved account concurrency", value: L?.UnreservedConcurrentExecutions ?? "-" },
            { label: "Event source mappings", value: <Link className="text-[#0972d3] underline" href="/lambda/event-source-mappings">{esm.data?.length ?? 0}</Link> },
            { label: "Layers", value: <Link className="text-[#0972d3] underline" href="/lambda/layers">{layers.data?.length ?? 0}</Link> },
            { label: "Max code size (zipped)", value: fmtBytes(L?.CodeSizeZipped ?? 0) },
            { label: "Max code size (unzipped)", value: fmtBytes(L?.CodeSizeUnzipped ?? 0) },
          ]} />
        )}
      </Container>
      <Container title="Functions by runtime">
        {byRuntime.length === 0 ? <p className="text-sm text-slate-500">No functions yet.</p> : (
          <div className="space-y-2">{byRuntime.map(([k, n]) => (
            <div key={k} className="flex items-center gap-3 text-sm">
              <span className="w-56 shrink-0 truncate">{k}</span>
              <span className="h-3 rounded bg-[#0972d3]" style={{ width: `${(n / Math.max(...byRuntime.map((x) => x[1]))) * 60}%` }} />
              <span className="text-slate-600">{n}</span>
            </div>
          ))}</div>
        )}
      </Container>
    </div>
  );
}
