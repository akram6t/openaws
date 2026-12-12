"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useAws } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, Container, DataTable, Field, Input, Modal, PageHeader, Select, StatusText, Tabs, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

export default function CloudWatchPage() {
  const aws = useAws();
  const toast = useToast();
  const [tab, setTab] = useState("alarms");
  const [alarms, setAlarms] = useState<any[]>();
  const [metrics, setMetrics] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [put, setPut] = useState(false);
  const [del, setDel] = useState(false);
  const [chart, setChart] = useState<{ m: any; points: any[] } | null>(null);
  const [f, setF] = useState({ name: "", ns: "Custom/App", metric: "Errors", stat: "Sum", period: "60", threshold: "1", op: "GreaterThanOrEqualToThreshold", periods: "1", action: "" });
  const [p, setP] = useState({ ns: "Custom/App", metric: "Errors", value: "1", unit: "Count", dim: "" });
  const load = useCallback(() => {
    aws("cloudwatch", "DescribeAlarms", {}).then((d) => setAlarms(d.MetricAlarms ?? [])).catch(toast.error);
    aws("cloudwatch", "ListMetrics", {}).then((d) => setMetrics((d.Metrics ?? []).map((m: any) => ({ ...m, id: `${m.Namespace}|${m.MetricName}|${JSON.stringify(m.Dimensions)}` })))).catch(toast.error);
  }, [aws, toast.error]);
  useEffect(() => { load(); }, [load]);
  const showChart = async (m: any) => {
    try {
      const d = await aws("cloudwatch", "GetMetricStatistics", { Namespace: m.Namespace, MetricName: m.MetricName, Dimensions: m.Dimensions, StartTime: new Date(Date.now() - 3 * 3600e3).toISOString(), EndTime: new Date().toISOString(), Period: 60, Statistics: ["Sum", "Average", "Maximum"] });
      setChart({ m, points: (d.Datapoints ?? []).sort((a: any, b: any) => +new Date(a.Timestamp) - +new Date(b.Timestamp)) });
    } catch (e) { toast.error(e); }
  };
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "CloudWatch", href: "/cloudwatch" }, { label: tab === "alarms" ? "Alarms" : "Metrics" }]} />
      <PageHeader title="Amazon CloudWatch" actions={<Button onClick={() => setPut(true)}>Put metric data</Button>} />
      <Tabs active={tab} onChange={(t) => { setTab(t); setSel([]); }} tabs={[{ id: "alarms", label: "Alarms" }, { id: "metrics", label: "All metrics" }]} />
      {tab === "alarms" ? (
        <DataTable title="Alarms" rows={alarms} rowKey={(a) => a.AlarmName} selectable="multi" selected={sel} onSelect={setSel} onRefresh={load}
          actions={<>
            <Button disabled={!sel.length} onClick={async () => { for (const a of sel) await aws("cloudwatch", "SetAlarmState", { AlarmName: a, StateValue: "ALARM", StateReason: "Set from console" }).catch(toast.error); load(); }}>Set ALARM</Button>
            <Button disabled={!sel.length} onClick={async () => { for (const a of sel) await aws("cloudwatch", "SetAlarmState", { AlarmName: a, StateValue: "OK", StateReason: "Set from console" }).catch(toast.error); load(); }}>Set OK</Button>
            <Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button>
            <Button variant="primary" onClick={() => setCreate(true)}>Create alarm</Button>
          </>}
          columns={[
            { key: "AlarmName", header: "Name" },
            { key: "StateValue", header: "State", render: (a) => <StatusText status={a.StateValue} /> },
            { key: "cond", header: "Condition", render: (a) => `${a.MetricName} ${a.ComparisonOperator?.replace(/Threshold|Than|To/g, (s: string) => ({ Threshold: "", Than: " ", To: " " }[s] ?? s))} ${a.Threshold} for ${a.EvaluationPeriods}×${a.Period}s` },
            { key: "Namespace", header: "Namespace" },
            { key: "StateUpdatedTimestamp", header: "Last state update", render: (a) => fmtDate(a.StateUpdatedTimestamp) },
          ]} />
      ) : (
        <>
          <DataTable title="Metrics" rows={metrics} rowKey={(m) => m.id} selectable="none" onRefresh={load}
            columns={[
              { key: "Namespace", header: "Namespace" },
              { key: "MetricName", header: "Metric", render: (m) => <button className="text-[#0972d3] hover:underline" onClick={() => showChart(m)}>{m.MetricName}</button> },
              { key: "Dimensions", header: "Dimensions", render: (m) => (m.Dimensions ?? []).map((d: any) => `${d.Name}=${d.Value}`).join(", ") || "-" },
            ]} />
          {chart && (
            <Container title={`${chart.m.Namespace} / ${chart.m.MetricName} (last 3 hours, 1-minute Sum)`} actions={<Button variant="link" onClick={() => setChart(null)}>Close</Button>}>
              <MiniChart points={chart.points} />
            </Container>
          )}
        </>
      )}
      <Modal open={create} onClose={() => setCreate(false)} title="Create alarm" size="lg" footer={<><Button variant="link" onClick={() => setCreate(false)}>Cancel</Button><Button variant="primary" disabled={!f.name} onClick={async () => {
        try {
          await aws("cloudwatch", "PutMetricAlarm", { AlarmName: f.name, Namespace: f.ns, MetricName: f.metric, Statistic: f.stat, Period: +f.period, Threshold: +f.threshold, ComparisonOperator: f.op, EvaluationPeriods: +f.periods, AlarmActions: f.action ? [f.action] : undefined });
          setCreate(false); load();
        } catch (e) { toast.error(e); }
      }}>Create alarm</Button></>}>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Alarm name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Namespace"><Input value={f.ns} onChange={(e) => setF({ ...f, ns: e.target.value })} /></Field>
          <Field label="Metric name"><Input value={f.metric} onChange={(e) => setF({ ...f, metric: e.target.value })} /></Field>
          <Field label="Statistic"><Select value={f.stat} onChange={(e) => setF({ ...f, stat: e.target.value })} options={["Sum", "Average", "Maximum", "Minimum", "SampleCount"]} /></Field>
          <Field label="Period (s)"><Input value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} /></Field>
          <Field label="Evaluation periods"><Input value={f.periods} onChange={(e) => setF({ ...f, periods: e.target.value })} /></Field>
          <Field label="Comparison"><Select value={f.op} onChange={(e) => setF({ ...f, op: e.target.value })} options={["GreaterThanOrEqualToThreshold", "GreaterThanThreshold", "LessThanThreshold", "LessThanOrEqualToThreshold"]} /></Field>
          <Field label="Threshold"><Input value={f.threshold} onChange={(e) => setF({ ...f, threshold: e.target.value })} /></Field>
        </div>
        <Field label="Alarm action ARN (e.g. SNS topic, optional)"><Input value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} /></Field>
      </Modal>
      <Modal open={put} onClose={() => setPut(false)} title="Put metric data" footer={<><Button variant="link" onClick={() => setPut(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try {
          const [dn, dv] = p.dim.split("=");
          await aws("cloudwatch", "PutMetricData", { Namespace: p.ns, MetricData: [{ MetricName: p.metric, Value: +p.value, Unit: p.unit, Timestamp: new Date().toISOString(), Dimensions: dn && dv ? [{ Name: dn, Value: dv }] : undefined }] });
          toast.success("Data point published"); setPut(false); load();
        } catch (e) { toast.error(e); }
      }}>Publish</Button></>}>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Namespace"><Input value={p.ns} onChange={(e) => setP({ ...p, ns: e.target.value })} /></Field>
          <Field label="Metric name"><Input value={p.metric} onChange={(e) => setP({ ...p, metric: e.target.value })} /></Field>
          <Field label="Value"><Input type="number" value={p.value} onChange={(e) => setP({ ...p, value: e.target.value })} /></Field>
          <Field label="Unit"><Select value={p.unit} onChange={(e) => setP({ ...p, unit: e.target.value })} options={["Count", "Seconds", "Milliseconds", "Bytes", "Percent", "None"]} /></Field>
        </div>
        <Field label="Dimension (Name=Value, optional)"><Input value={p.dim} onChange={(e) => setP({ ...p, dim: e.target.value })} /></Field>
      </Modal>
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete alarms" resource={sel.join(", ")} onConfirm={async () => { try { await aws("cloudwatch", "DeleteAlarms", { AlarmNames: sel }); setSel([]); load(); } catch (e) { toast.error(e); } }} />
    </div>
  );
}

function MiniChart({ points }: { points: any[] }) {
  if (!points.length) return <p className="text-sm text-slate-500">No data points in the last 3 hours.</p>;
  const W = 900, H = 220, pad = 30;
  const vals = points.map((p) => p.Sum ?? p.Average ?? 0);
  const max = Math.max(...vals, 1);
  const t0 = +new Date(points[0].Timestamp), t1 = +new Date(points[points.length - 1].Timestamp) || t0 + 1;
  const x = (t: number) => pad + ((t - t0) / Math.max(t1 - t0, 1)) * (W - 2 * pad);
  const y = (v: number) => H - pad - (v / max) * (H - 2 * pad);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(+new Date(p.Timestamp))},${y(vals[i])}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke="#cbd5e1" />
      <line x1={pad} y1={pad} x2={pad} y2={H - pad} stroke="#cbd5e1" />
      <text x={4} y={pad} fontSize="10" fill="#64748b">{max}</text>
      <path d={d} fill="none" stroke="#0972d3" strokeWidth="2" />
      {points.map((p, i) => <circle key={i} cx={x(+new Date(p.Timestamp))} cy={y(vals[i])} r="3" fill="#0972d3"><title>{`${fmtDate(p.Timestamp)}: ${vals[i]}`}</title></circle>)}
    </svg>
  );
}
