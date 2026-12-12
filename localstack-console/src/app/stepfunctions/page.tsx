"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useAws, useConnection, accountIdOf } from "@/lib/connection";
import { Badge, Breadcrumbs, Button, ConfirmDelete, Container, DataTable, Field, Input, JsonView, Modal, PageHeader, Select, StatusText, Tabs, Textarea, useToast } from "@/components/ui";
import { fmtDate, pretty, tryJson } from "@/lib/util";

const SAMPLE = { Comment: "Hello world", StartAt: "Hello", States: { Hello: { Type: "Pass", Result: { greeting: "Hello from Step Functions" }, Next: "Wait" }, Wait: { Type: "Wait", Seconds: 1, Next: "Done" }, Done: { Type: "Succeed" } } };

export default function SfnPage() {
  const aws = useAws();
  const toast = useToast();
  const { active } = useConnection();
  const [rows, setRows] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", type: "STANDARD", role: "", def: pretty(SAMPLE) });
  const load = useCallback(() => aws("stepfunctions", "ListStateMachines", {}).then((d) => setRows(d.stateMachines ?? [])).catch(toast.error), [aws, toast.error]);
  useEffect(() => { load(); }, [load]);
  const p = tryJson(f.def);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Step Functions", href: "/stepfunctions" }, { label: "State machines" }]} />
      <PageHeader title="State machines" />
      <DataTable title="State machines" rows={rows} rowKey={(s) => s.stateMachineArn} selected={sel} onSelect={setSel} onRefresh={load}
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => setCreate(true)}>Create state machine</Button></>}
        columns={[
          { key: "name", header: "Name", render: (s) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(s.stateMachineArn); }}>{s.name}</button> },
          { key: "type", header: "Type" },
          { key: "creationDate", header: "Created", render: (s) => fmtDate(s.creationDate) },
          { key: "stateMachineArn", header: "ARN" },
        ]} />
      <Modal open={create} onClose={() => setCreate(false)} title="Create state machine" size="lg" footer={<><Button variant="link" onClick={() => setCreate(false)}>Cancel</Button><Button variant="primary" disabled={!f.name || !p.ok} onClick={async () => {
        try { await aws("stepfunctions", "CreateStateMachine", { name: f.name, type: f.type, roleArn: f.role || `arn:aws:iam::${accountIdOf(active)}:role/StepFunctionsRole`, definition: JSON.stringify((p as any).value) }); setCreate(false); load(); } catch (e) { toast.error(e); }
      }}>Create</Button></>}>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={["STANDARD", "EXPRESS"]} /></Field>
        </div>
        <Field label="Role ARN (optional)"><Input value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} /></Field>
        <Field label="Definition (Amazon States Language)"><Textarea value={f.def} onChange={(e) => setF({ ...f, def: e.target.value })} className="min-h-[300px]" />{!p.ok && <span className="text-xs text-red-600">{p.error}</span>}</Field>
      </Modal>
      {detail && <MachineDetail arn={detail} onClose={() => setDetail(null)} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete state machine" resource={sel[0]?.split(":").pop() ?? ""} onConfirm={async () => { try { await aws("stepfunctions", "DeleteStateMachine", { stateMachineArn: sel[0] }); setSel([]); load(); } catch (e) { toast.error(e); } }} />
    </div>
  );
}

function MachineDetail({ arn, onClose }: { arn: string; onClose: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [desc, setDesc] = useState<any>(null);
  const [execs, setExecs] = useState<any[]>();
  const [tab, setTab] = useState("executions");
  const [input, setInput] = useState('{\n  "key": "value"\n}');
  const [exec, setExec] = useState<any>(null);
  const [def, setDef] = useState<string | null>(null);
  const load = useCallback(() => {
    aws("stepfunctions", "DescribeStateMachine", { stateMachineArn: arn }).then(setDesc).catch(toast.error);
    aws("stepfunctions", "ListExecutions", { stateMachineArn: arn }).then((d) => setExecs(d.executions ?? [])).catch(toast.error);
  }, [aws, arn, toast.error]);
  useEffect(() => { load(); }, [load]);
  const openExec = async (e: any) => {
    try {
      const [d, h] = await Promise.all([aws("stepfunctions", "DescribeExecution", { executionArn: e.executionArn }), aws("stepfunctions", "GetExecutionHistory", { executionArn: e.executionArn, maxResults: 200 })]);
      setExec({ ...d, events: h.events ?? [] });
    } catch (er) { toast.error(er); }
  };
  return (
    <Modal open onClose={onClose} title={arn.split(":").pop()!} size="xl">
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "executions", label: "Executions" }, { id: "definition", label: "Definition" }]} />
      {tab === "executions" && <>
        <Container title="Start execution" actions={<Button variant="primary" disabled={!tryJson(input).ok} onClick={async () => { try { const r = await aws("stepfunctions", "StartExecution", { stateMachineArn: arn, input }); toast.success("Execution started"); setTimeout(() => { load(); openExec(r); }, 1500); } catch (e) { toast.error(e); } }}>Start execution</Button>}>
          <Textarea value={input} onChange={(e) => setInput(e.target.value)} className="!min-h-[80px]" />
        </Container>
        <DataTable title="Executions" rows={execs} rowKey={(e) => e.executionArn} selectable="none" onRefresh={load}
          columns={[
            { key: "name", header: "Name", render: (e) => <button className="text-[#0972d3] hover:underline" onClick={() => openExec(e)}>{e.name}</button> },
            { key: "status", header: "Status", render: (e) => <StatusText status={e.status} /> },
            { key: "startDate", header: "Started", render: (e) => fmtDate(e.startDate) },
            { key: "stopDate", header: "Ended", render: (e) => fmtDate(e.stopDate) },
            { key: "_s", header: "", render: (e) => e.status === "RUNNING" ? <Button variant="link" onClick={async () => { await aws("stepfunctions", "StopExecution", { executionArn: e.executionArn }).catch(toast.error); load(); }}>Stop</Button> : null },
          ]} />
        {exec && (
          <Container title={<span className="flex items-center gap-2">Execution {exec.name} <StatusText status={exec.status} /></span>}>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Input"><JsonView value={pretty(exec.input ?? "")} /></Field>
              <Field label="Output"><JsonView value={pretty(exec.output ?? exec.error ?? "")} /></Field>
            </div>
            <div className="mt-4 space-y-1">
              {exec.events.map((ev: any) => (
                <div key={ev.id} className="flex items-center gap-3 border-b py-1 text-xs">
                  <span className="w-8 text-slate-500">{ev.id}</span>
                  <Badge tone={/Failed|Aborted|TimedOut/.test(ev.type) ? "red" : /Succeeded|Exited/.test(ev.type) ? "green" : "gray"}>{ev.type}</Badge>
                  <span className="text-slate-600">{ev.stateEnteredEventDetails?.name ?? ev.stateExitedEventDetails?.name ?? ""}</span>
                  <span className="ml-auto text-slate-500">{fmtDate(ev.timestamp)}</span>
                </div>
              ))}
            </div>
          </Container>
        )}
      </>}
      {tab === "definition" && desc && (
        <Container title="Definition" actions={def == null ? <Button onClick={() => setDef(pretty(desc.definition))}>Edit</Button> : <><Button variant="link" onClick={() => setDef(null)}>Cancel</Button><Button variant="primary" disabled={!tryJson(def).ok} onClick={async () => { try { await aws("stepfunctions", "UpdateStateMachine", { stateMachineArn: arn, definition: JSON.stringify(JSON.parse(def)) }); toast.success("Updated"); setDef(null); load(); } catch (e) { toast.error(e); } }}>Save</Button></>}>
          {def != null ? <Textarea value={def} onChange={(e) => setDef(e.target.value)} className="min-h-[360px]" /> : <><StateGraph def={desc.definition} /><JsonView value={pretty(desc.definition)} /></>}
        </Container>
      )}
    </Modal>
  );
}

/** Simple vertical rendering of the state flow following Next pointers. */
function StateGraph({ def }: { def: string }) {
  let d: any;
  try { d = JSON.parse(def); } catch { return null; }
  const order: string[] = [];
  const seen = new Set<string>();
  const walk = (n?: string) => { if (!n || seen.has(n) || !d.States?.[n]) return; seen.add(n); order.push(n); const s = d.States[n]; walk(s.Next); (s.Choices ?? []).forEach((c: any) => walk(c.Next)); walk(s.Default); };
  walk(d.StartAt);
  Object.keys(d.States ?? {}).forEach((k) => !seen.has(k) && order.push(k));
  return (
    <div className="mb-4 flex flex-col items-center gap-1 rounded-lg bg-slate-50 p-4">
      <div className="rounded-full bg-slate-700 px-3 py-1 text-xs text-white">Start</div>
      {order.map((n) => (
        <div key={n} className="flex flex-col items-center">
          <div className="h-4 w-px bg-slate-400" />
          <div className="min-w-[180px] rounded-md border-2 border-[#0972d3] bg-white px-3 py-1.5 text-center text-sm"><b>{n}</b><div className="text-xs text-slate-500">{d.States[n].Type}</div></div>
        </div>
      ))}
      <div className="h-4 w-px bg-slate-400" />
      <div className="rounded-full bg-slate-700 px-3 py-1 text-xs text-white">End</div>
    </div>
  );
}
