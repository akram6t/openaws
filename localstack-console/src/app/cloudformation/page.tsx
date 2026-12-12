"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { paginate, useAws } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, Field, Input, JsonView, KVEditor, Modal, PageHeader, StatusText, Tabs, Textarea, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

const TEMPLATE = `AWSTemplateFormatVersion: "2010-09-09"
Description: Sample stack
Parameters:
  BucketName:
    Type: String
    Default: my-cfn-bucket
Resources:
  Bucket:
    Type: AWS::S3::Bucket
    Properties:
      BucketName: !Ref BucketName
  Queue:
    Type: AWS::SQS::Queue
    Properties:
      QueueName: my-cfn-queue
  Table:
    Type: AWS::DynamoDB::Table
    Properties:
      TableName: my-cfn-table
      BillingMode: PAY_PER_REQUEST
      AttributeDefinitions:
        - AttributeName: id
          AttributeType: S
      KeySchema:
        - AttributeName: id
          KeyType: HASH
Outputs:
  BucketArn:
    Value: !GetAtt Bucket.Arn
  QueueUrl:
    Value: !Ref Queue
`;

export default function CfnPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState<null | "create" | "update">(null);
  const [del, setDel] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { setRows((await paginate(aws, "cloudformation", "ListStacks", {}, "StackSummaries")).filter((s: any) => s.StackStatus !== "DELETE_COMPLETE")); } catch (e) { toast.error(e); } finally { setLoading(false); }
  }, [aws, toast.error]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "CloudFormation", href: "/cloudformation" }, { label: "Stacks" }]} />
      <PageHeader title="Stacks" />
      <DataTable title="Stacks" rows={rows} loading={loading} onRefresh={load} rowKey={(s) => s.StackName} selected={sel} onSelect={setSel}
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button disabled={!sel.length} onClick={() => setCreate("update")}>Update</Button><Button variant="primary" onClick={() => setCreate("create")}>Create stack</Button></>}
        columns={[
          { key: "StackName", header: "Stack name", render: (s) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(s.StackName); }}>{s.StackName}</button> },
          { key: "StackStatus", header: "Status", render: (s) => <StatusText status={s.StackStatus} /> },
          { key: "CreationTime", header: "Created", render: (s) => fmtDate(s.CreationTime) },
          { key: "TemplateDescription", header: "Description" },
        ]} />
      {create && <StackForm mode={create} stack={create === "update" ? sel[0] : undefined} onClose={() => setCreate(null)} onDone={() => { load(); setTimeout(load, 3000); }} />}
      {detail && <StackDetail name={detail} onClose={() => setDetail(null)} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete stack" resource={`${sel[0]} and all its resources`} onConfirm={async () => { try { await aws("cloudformation", "DeleteStack", { StackName: sel[0] }); setSel([]); setTimeout(load, 1500); } catch (e) { toast.error(e); } }} />
    </div>
  );
}

function StackForm({ mode, stack, onClose, onDone }: { mode: "create" | "update"; stack?: string; onClose: () => void; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [name, setName] = useState(stack ?? "");
  const [body, setBody] = useState(TEMPLATE);
  const [params, setParams] = useState<{ k: string; v: string }[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (mode === "update" && stack) aws("cloudformation", "GetTemplate", { StackName: stack }).then((d) => setBody(typeof d.TemplateBody === "string" ? d.TemplateBody : JSON.stringify(d.TemplateBody, null, 2))).catch(() => {});
  }, [aws, mode, stack]);
  return (
    <Modal open onClose={onClose} title={mode === "create" ? "Create stack" : `Update ${stack}`} size="xl" footer={<><Button variant="link" onClick={onClose}>Cancel</Button>
      <Button onClick={async () => { try { const d = await aws("cloudformation", "ValidateTemplate", { TemplateBody: body }); setParams(d.Parameters?.map((p: any) => ({ k: p.ParameterKey, v: p.DefaultValue ?? "" })) ?? []); toast.success("Template is valid"); } catch (e) { toast.error(e); } }}>Validate & load parameters</Button>
      <Button variant="primary" loading={busy} disabled={!name} onClick={async () => {
        setBusy(true);
        try {
          await aws("cloudformation", mode === "create" ? "CreateStack" : "UpdateStack", { StackName: name, TemplateBody: body, Parameters: params.filter((p) => p.k).map((p) => ({ ParameterKey: p.k, ParameterValue: p.v })), Capabilities: ["CAPABILITY_IAM", "CAPABILITY_NAMED_IAM", "CAPABILITY_AUTO_EXPAND"] });
          toast.success(`Stack ${mode === "create" ? "creation" : "update"} started`); onDone(); onClose();
        } catch (e) { toast.error(e); } finally { setBusy(false); }
      }}>{mode === "create" ? "Create stack" : "Update stack"}</Button></>}>
      <Field label="Stack name"><Input value={name} disabled={mode === "update"} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Template (YAML or JSON)">
        <div className="mb-2"><input type="file" accept=".yml,.yaml,.json,.template" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setBody(await f.text()); }} /></div>
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} className="min-h-[340px]" />
      </Field>
      <Field label="Parameters"><KVEditor value={params} onChange={setParams} keyLabel="ParameterKey" valueLabel="ParameterValue" /></Field>
    </Modal>
  );
}

function StackDetail({ name, onClose }: { name: string; onClose: () => void }) {
  const aws = useAws();
  const [tab, setTab] = useState("events");
  const [stack, setStack] = useState<any>(null);
  const [events, setEvents] = useState<any[]>();
  const [resources, setResources] = useState<any[]>();
  const [template, setTemplate] = useState("");
  const load = useCallback(() => {
    aws("cloudformation", "DescribeStacks", { StackName: name }).then((d) => setStack(d.Stacks?.[0])).catch(() => {});
    aws("cloudformation", "DescribeStackEvents", { StackName: name }).then((d) => setEvents(d.StackEvents ?? [])).catch(() => {});
    aws("cloudformation", "ListStackResources", { StackName: name }).then((d) => setResources(d.StackResourceSummaries ?? [])).catch(() => {});
    aws("cloudformation", "GetTemplate", { StackName: name }).then((d) => setTemplate(typeof d.TemplateBody === "string" ? d.TemplateBody : JSON.stringify(d.TemplateBody, null, 2))).catch(() => {});
  }, [aws, name]);
  useEffect(() => { load(); }, [load]);
  return (
    <Modal open onClose={onClose} title={name} size="xl">
      {stack && <div className="flex items-center gap-3"><StatusText status={stack.StackStatus} /><span className="text-sm text-slate-500">{stack.StackStatusReason}</span><Button variant="link" onClick={load}>Refresh</Button></div>}
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "events", label: "Events" }, { id: "resources", label: "Resources" }, { id: "outputs", label: "Outputs" }, { id: "parameters", label: "Parameters" }, { id: "template", label: "Template" }]} />
      {tab === "events" && <DataTable rows={events} rowKey={(e) => e.EventId} selectable="none" columns={[{ key: "Timestamp", header: "Time", render: (e) => fmtDate(e.Timestamp) }, { key: "LogicalResourceId", header: "Logical ID" }, { key: "ResourceStatus", header: "Status", render: (e) => <StatusText status={e.ResourceStatus} /> }, { key: "ResourceStatusReason", header: "Reason" }]} />}
      {tab === "resources" && <DataTable rows={resources} rowKey={(r) => r.LogicalResourceId} selectable="none" columns={[{ key: "LogicalResourceId", header: "Logical ID" }, { key: "PhysicalResourceId", header: "Physical ID" }, { key: "ResourceType", header: "Type" }, { key: "ResourceStatus", header: "Status", render: (r) => <StatusText status={r.ResourceStatus} /> }]} />}
      {tab === "outputs" && <DataTable rows={stack?.Outputs ?? []} rowKey={(o) => o.OutputKey} selectable="none" columns={[{ key: "OutputKey", header: "Key" }, { key: "OutputValue", header: "Value" }, { key: "Description", header: "Description" }, { key: "ExportName", header: "Export" }]} />}
      {tab === "parameters" && <DataTable rows={stack?.Parameters ?? []} rowKey={(o) => o.ParameterKey} selectable="none" columns={[{ key: "ParameterKey", header: "Key" }, { key: "ParameterValue", header: "Value" }]} />}
      {tab === "template" && <JsonView value={template} />}
    </Modal>
  );
}
