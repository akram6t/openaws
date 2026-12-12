"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useAws } from "@/lib/connection";
import { Breadcrumbs, Button, Container, ConfirmDelete, DataTable, Field, Input, JsonView, Modal, PageHeader, Select, StatusText, Tabs, Textarea, useToast } from "@/components/ui";
import { pretty, tryJson } from "@/lib/util";

export default function EventsPage() {
  const aws = useAws();
  const toast = useToast();
  const [tab, setTab] = useState("rules");
  const [buses, setBuses] = useState<any[]>();
  const [bus, setBus] = useState("default");
  const [rules, setRules] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState(false);
  const [targetsFor, setTargetsFor] = useState<string | null>(null);
  const [send, setSend] = useState({ source: "my.app", detailType: "OrderPlaced", detail: '{\n  "orderId": "123"\n}' });
  const [sent, setSent] = useState<any>(null);
  const load = useCallback(() => {
    aws("events", "ListEventBuses", {}).then((d) => setBuses(d.EventBuses ?? [])).catch(toast.error);
    aws("events", "ListRules", { EventBusName: bus }).then((d) => setRules(d.Rules ?? [])).catch(toast.error);
  }, [aws, bus, toast.error]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon EventBridge", href: "/events" }, { label: tab }]} />
      <PageHeader title="Amazon EventBridge" />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "rules", label: "Rules" }, { id: "buses", label: "Event buses" }, { id: "send", label: "Send events" }]} />
      {tab === "rules" && (
        <DataTable title="Rules" rows={rules} rowKey={(r) => r.Name} selected={sel} onSelect={setSel} onRefresh={load}
          actions={<>
            <Select className="!w-56" value={bus} onChange={(e) => setBus(e.target.value)} options={(buses ?? [{ Name: "default" }]).map((b) => b.Name)} />
            <Button disabled={!sel.length} onClick={() => setTargetsFor(sel[0])}>Targets</Button>
            <Button disabled={!sel.length} onClick={async () => { const r = rules!.find((x) => x.Name === sel[0]); try { await aws("events", r.State === "ENABLED" ? "DisableRule" : "EnableRule", { Name: sel[0], EventBusName: bus }); load(); } catch (e) { toast.error(e); } }}>Enable / disable</Button>
            <Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button>
            <Button variant="primary" onClick={() => setCreate(true)}>Create rule</Button>
          </>}
          columns={[
            { key: "Name", header: "Name" },
            { key: "State", header: "Status", render: (r) => <StatusText status={r.State} /> },
            { key: "type", header: "Type", render: (r) => (r.ScheduleExpression ? `Schedule: ${r.ScheduleExpression}` : "Event pattern") },
            { key: "EventPattern", header: "Pattern" },
            { key: "Description", header: "Description" },
          ]} />
      )}
      {tab === "buses" && (
        <DataTable title="Event buses" rows={buses} rowKey={(b) => b.Name} selected={sel} onSelect={setSel} onRefresh={load}
          actions={<>
            <Button disabled={!sel.length || sel[0] === "default"} onClick={async () => { try { await aws("events", "DeleteEventBus", { Name: sel[0] }); setSel([]); load(); } catch (e) { toast.error(e); } }}>Delete</Button>
            <Button variant="primary" onClick={async () => { const n = prompt("Event bus name"); if (n) { try { await aws("events", "CreateEventBus", { Name: n }); load(); } catch (e) { toast.error(e); } } }}>Create event bus</Button>
          </>}
          columns={[{ key: "Name", header: "Name" }, { key: "Arn", header: "ARN" }]} />
      )}
      {tab === "send" && (
        <Container title="Send events" actions={<Button variant="primary" onClick={async () => {
          try { const d = await aws("events", "PutEvents", { Entries: [{ EventBusName: bus, Source: send.source, DetailType: send.detailType, Detail: JSON.stringify(JSON.parse(send.detail)) }] }); setSent(d); toast.success(d.FailedEntryCount ? "Some entries failed" : "Event sent"); } catch (e) { toast.error(e); }
        }}>Send</Button>}>
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Event bus"><Select value={bus} onChange={(e) => setBus(e.target.value)} options={(buses ?? [{ Name: "default" }]).map((b) => b.Name)} /></Field>
            <Field label="Source"><Input value={send.source} onChange={(e) => setSend({ ...send, source: e.target.value })} /></Field>
            <Field label="Detail type"><Input value={send.detailType} onChange={(e) => setSend({ ...send, detailType: e.target.value })} /></Field>
          </div>
          <div className="mt-3"><Field label="Event detail (JSON)"><Textarea value={send.detail} onChange={(e) => setSend({ ...send, detail: e.target.value })} /></Field></div>
          {sent && <div className="mt-3"><JsonView value={sent} /></div>}
        </Container>
      )}
      {create && <CreateRule bus={bus} onClose={() => setCreate(false)} onDone={load} />}
      {targetsFor && <Targets rule={targetsFor} bus={bus} onClose={() => setTargetsFor(null)} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete rule" resource={sel[0] ?? ""} onConfirm={async () => {
        try {
          const t = await aws("events", "ListTargetsByRule", { Rule: sel[0], EventBusName: bus });
          if (t.Targets?.length) await aws("events", "RemoveTargets", { Rule: sel[0], EventBusName: bus, Ids: t.Targets.map((x: any) => x.Id) });
          await aws("events", "DeleteRule", { Name: sel[0], EventBusName: bus });
          setSel([]); load();
        } catch (e) { toast.error(e); }
      }} />
    </div>
  );
}

function CreateRule({ bus, onClose, onDone }: { bus: string; onClose: () => void; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [f, setF] = useState({ name: "", desc: "", kind: "pattern", schedule: "rate(5 minutes)", pattern: pretty({ source: ["my.app"], "detail-type": ["OrderPlaced"] }) });
  const p = tryJson(f.pattern);
  return (
    <Modal open onClose={onClose} title={`Create rule on ${bus}`} size="lg" footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.name || (f.kind === "pattern" && !p.ok)} onClick={async () => {
      try {
        await aws("events", "PutRule", { Name: f.name, Description: f.desc || undefined, EventBusName: bus, State: "ENABLED", ...(f.kind === "pattern" ? { EventPattern: JSON.stringify((p as any).value) } : { ScheduleExpression: f.schedule }) });
        toast.success("Rule created"); onDone(); onClose();
      } catch (e) { toast.error(e); }
    }}>Create</Button></>}>
      <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Description"><Input value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} /></Field>
      <div className="flex gap-6 text-sm">
        <label className="flex gap-1.5"><input type="radio" checked={f.kind === "pattern"} onChange={() => setF({ ...f, kind: "pattern" })} /> Event pattern</label>
        <label className="flex gap-1.5"><input type="radio" checked={f.kind === "schedule"} onChange={() => setF({ ...f, kind: "schedule" })} /> Schedule</label>
      </div>
      {f.kind === "pattern" ? <Textarea value={f.pattern} onChange={(e) => setF({ ...f, pattern: e.target.value })} /> : <Field label="Schedule expression" hint="rate(1 minute) or cron(0 12 * * ? *)"><Input value={f.schedule} onChange={(e) => setF({ ...f, schedule: e.target.value })} /></Field>}
    </Modal>
  );
}

function Targets({ rule, bus, onClose }: { rule: string; bus: string; onClose: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [arn, setArn] = useState("");
  const [input, setInput] = useState("");
  const load = useCallback(() => aws("events", "ListTargetsByRule", { Rule: rule, EventBusName: bus }).then((d) => setRows(d.Targets ?? [])).catch(toast.error), [aws, rule, bus, toast.error]);
  useEffect(() => { load(); }, [load]);
  return (
    <Modal open onClose={onClose} title={`Targets for ${rule}`} size="lg">
      <DataTable rows={rows} rowKey={(t) => t.Id} selectable="none" columns={[{ key: "Id", header: "ID" }, { key: "Arn", header: "ARN" }, { key: "Input", header: "Input" }, { key: "_d", header: "", render: (t) => <Button variant="link" onClick={async () => { await aws("events", "RemoveTargets", { Rule: rule, EventBusName: bus, Ids: [t.Id] }).catch(toast.error); load(); }}>Remove</Button> }]} />
      <Field label="Target ARN" hint="Lambda function, SQS queue, SNS topic, Kinesis stream, Step Functions state machine, another bus…"><Input value={arn} onChange={(e) => setArn(e.target.value)} /></Field>
      <Field label="Constant input (optional JSON)"><Input value={input} onChange={(e) => setInput(e.target.value)} /></Field>
      <Button variant="primary" disabled={!arn} onClick={async () => { try { await aws("events", "PutTargets", { Rule: rule, EventBusName: bus, Targets: [{ Id: `t${Date.now()}`, Arn: arn, Input: input || undefined }] }); setArn(""); load(); } catch (e) { toast.error(e); } }}>Add target</Button>
    </Modal>
  );
}
