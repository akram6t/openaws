"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
// Shared IAM console building blocks: policy picker, permissions panel, tags panel, policy JSON editor.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { paginate, useAws } from "@/lib/connection";
import { Alert, Badge, Button, DataTable, Field, Input, JsonView, Modal, Select, Textarea, useToast } from "@/components/ui";
import { TagEditor } from "@/components/form";
import { attach, attachedPolicies, deleteInline, detach, inlinePolicies, isAwsManaged, Principal, putInline } from "@/lib/iam";
import { pretty, tryJson } from "@/lib/util";

export const policyHref = (arn: string) => `/iam/policies/${encodeURIComponent(arn)}`;

/** Searchable, filterable list of managed policies with multi-select, like "Permissions policies" in the AWS wizards. */
export function PolicyPicker({ selected, onChange, exclude = [] }: { selected: string[]; onChange: (arns: string[]) => void; exclude?: string[] }) {
  const aws = useAws();
  const [rows, setRows] = useState<any[]>();
  const [type, setType] = useState("All");
  useEffect(() => { paginate(aws, "iam", "ListPolicies", { Scope: "All" }, "Policies", "Marker", "Marker").then(setRows).catch(() => setRows([])); }, [aws]);
  const shown = useMemo(() => (rows ?? []).filter((p) => !exclude.includes(p.Arn) && (type === "All" || (type === "AWS managed" ? isAwsManaged(p.Arn) : !isAwsManaged(p.Arn)))), [rows, type, exclude]);
  return (
    <DataTable title={`Permissions policies (${shown.length})`} description="Choose one or more policies to attach." rows={shown} loading={!rows} rowKey={(p) => p.Arn} selectable="multi" selected={selected} onSelect={onChange} pageSize={10}
      filterPlaceholder="Filter policies by property or policy name"
      actions={<Select className="!w-44" value={type} onChange={(e) => setType(e.target.value)} options={["All", "AWS managed", "Customer managed"]} />}
      columns={[
        { key: "PolicyName", header: "Policy name", render: (p) => <Link className="text-[#0972d3] hover:underline" href={policyHref(p.Arn)} target="_blank">{p.PolicyName}</Link> },
        { key: "type", header: "Type", render: (p) => (isAwsManaged(p.Arn) ? "AWS managed" : "Customer managed") },
        { key: "AttachmentCount", header: "Attached entities" },
        { key: "Description", header: "Description", render: (p) => p.Description || "-" },
      ]} />
  );
}

/** JSON policy editor with live validation and a few starting templates. */
export function PolicyEditor({ value, onChange, minHeight = 280 }: { value: string; onChange: (v: string) => void; minHeight?: number }) {
  const parsed = tryJson(value);
  const problems: string[] = [];
  if (parsed.ok) {
    const d: any = parsed.value;
    if (d.Version !== "2012-10-17") problems.push('Version should be "2012-10-17".');
    const st = Array.isArray(d.Statement) ? d.Statement : d.Statement ? [d.Statement] : [];
    if (!st.length) problems.push("Add at least one Statement.");
    st.forEach((s: any, i: number) => {
      if (!["Allow", "Deny"].includes(s.Effect)) problems.push(`Statement ${i + 1}: Effect must be Allow or Deny.`);
      if (!s.Action && !s.NotAction) problems.push(`Statement ${i + 1}: missing Action.`);
      if (!s.Resource && !s.NotResource && !s.Principal) problems.push(`Statement ${i + 1}: missing Resource.`);
    });
  }
  return (
    <div className="space-y-2">
      <Textarea value={value} onChange={(e) => onChange(e.target.value)} style={{ minHeight }} />
      {!parsed.ok ? <p className="text-xs text-red-600">JSON error: {parsed.error}</p> : problems.length ? <ul className="list-disc pl-5 text-xs text-amber-700">{problems.map((p) => <li key={p}>{p}</li>)}</ul> : <p className="text-xs text-green-700">Policy is valid JSON with the expected structure.</p>}
    </div>
  );
}

export const POLICY_TEMPLATES: Record<string, unknown> = {
  "Allow S3 read on one bucket": { Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: ["s3:GetObject", "s3:ListBucket"], Resource: ["arn:aws:s3:::my-bucket", "arn:aws:s3:::my-bucket/*"] }] },
  "Allow DynamoDB CRUD on one table": { Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:Query", "dynamodb:Scan"], Resource: "arn:aws:dynamodb:*:*:table/my-table" }] },
  "Allow SQS send/receive": { Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: ["sqs:SendMessage", "sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"], Resource: "arn:aws:sqs:*:*:my-queue" }] },
  "Deny everything outside us-east-1": { Version: "2012-10-17", Statement: [{ Effect: "Deny", Action: "*", Resource: "*", Condition: { StringNotEquals: { "aws:RequestedRegion": "us-east-1" } } }] },
  "Administrator access": { Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] },
};

/** "Permissions" tab for a user, role or group: managed policies + inline policies, add and remove. */
export function PermissionsPanel({ kind, name }: { kind: Principal; name: string }) {
  const aws = useAws();
  const toast = useToast();
  const [attached, setAttached] = useState<any[]>();
  const [inline, setInline] = useState<{ PolicyName: string; Document: any }[]>();
  const [sel, setSel] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [editor, setEditor] = useState<null | { name: string; doc: string; isNew: boolean }>(null);
  const [view, setView] = useState<any>(null);
  const load = useCallback(() => {
    attachedPolicies(aws, kind, name).then(setAttached).catch(toast.error);
    inlinePolicies(aws, kind, name).then(setInline).catch(toast.error);
  }, [aws, kind, name, toast.error]);
  useEffect(() => { load(); }, [load]);
  const rows: { id: string; name: string; type: string; arn?: string; doc?: any }[] = [
    ...(attached ?? []).map((p) => ({ id: p.PolicyArn, name: p.PolicyName, type: isAwsManaged(p.PolicyArn) ? "AWS managed" : "Customer managed", arn: p.PolicyArn })),
    ...(inline ?? []).map((p) => ({ id: `inline:${p.PolicyName}`, name: p.PolicyName, type: "Customer inline", doc: p.Document })),
  ];
  const remove = async () => {
    try {
      for (const id of sel) {
        if (id.startsWith("inline:")) await deleteInline(aws, kind, name, id.slice(7));
        else await detach(aws, kind, name, id);
      }
      toast.success(`Removed ${sel.length} polic${sel.length === 1 ? "y" : "ies"}`); setSel([]); load();
    } catch (e) { toast.error(e); }
  };
  return (
    <>
      <DataTable title={`Permissions policies (${rows.length})`} description={kind === "group" ? "Users in this group get these permissions." : "Permissions are defined by policies attached directly or through groups."}
        rows={attached && inline ? rows : undefined} rowKey={(r) => r.id} selectable="multi" selected={sel} onSelect={setSel} onRefresh={load}
        actions={<>
          <Button disabled={!sel.length} onClick={remove}>Remove</Button>
          <Button onClick={() => setEditor({ name: "", doc: pretty({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: [], Resource: "*" }] }), isNew: true })}>Create inline policy</Button>
          <Button variant="primary" onClick={() => { setPicked([]); setAdding(true); }}>Add permissions</Button>
        </>}
        columns={[
          { key: "name", header: "Policy name", render: (r) => r.arn ? <Link className="text-[#0972d3] hover:underline" href={policyHref(r.arn)}>{r.name}</Link> : <button className="text-[#0972d3] hover:underline" onClick={() => setView(r)}>{r.name}</button> },
          { key: "type", header: "Type", render: (r) => <Badge tone={r.type === "Customer inline" ? "amber" : r.type === "AWS managed" ? "blue" : "gray"}>{r.type}</Badge> },
          { key: "x", header: "", render: (r) => r.doc ? <Button variant="link" onClick={() => setEditor({ name: r.name, doc: pretty(r.doc), isNew: false })}>Edit</Button> : null },
        ]} />
      <Modal open={adding} onClose={() => setAdding(false)} size="xl" title="Attach policies" footer={<><Button variant="link" onClick={() => setAdding(false)}>Cancel</Button><Button variant="primary" disabled={!picked.length} onClick={async () => {
        try { for (const arn of picked) await attach(aws, kind, name, arn); toast.success(`Attached ${picked.length} polic${picked.length === 1 ? "y" : "ies"}`); setAdding(false); load(); } catch (e) { toast.error(e); }
      }}>Add permissions</Button></>}>
        <PolicyPicker selected={picked} onChange={setPicked} exclude={(attached ?? []).map((a) => a.PolicyArn)} />
      </Modal>
      <Modal open={!!editor} onClose={() => setEditor(null)} size="xl" title={editor?.isNew ? "Create inline policy" : `Edit ${editor?.name}`} footer={<><Button variant="link" onClick={() => setEditor(null)}>Cancel</Button><Button variant="primary" disabled={!editor?.name || !tryJson(editor?.doc ?? "").ok} onClick={async () => {
        try { await putInline(aws, kind, name, editor!.name, JSON.stringify(JSON.parse(editor!.doc))); toast.success(`Policy ${editor!.name} saved`); setEditor(null); load(); } catch (e) { toast.error(e); }
      }}>{editor?.isNew ? "Create policy" : "Save changes"}</Button></>}>
        {editor && <>
          {editor.isNew && <Field label="Policy name"><Input value={editor.name} onChange={(e) => setEditor({ ...editor, name: e.target.value })} placeholder="AllowS3Read" /></Field>}
          <Field label="Template"><Select value="" onChange={(e) => e.target.value && setEditor({ ...editor, doc: pretty(POLICY_TEMPLATES[e.target.value]) })} options={[{ value: "", label: "Start from a template" }, ...Object.keys(POLICY_TEMPLATES)]} /></Field>
          <PolicyEditor value={editor.doc} onChange={(doc) => setEditor({ ...editor, doc })} />
        </>}
      </Modal>
      <Modal open={!!view} onClose={() => setView(null)} size="lg" title={view?.name ?? ""}><JsonView value={view?.doc} /></Modal>
    </>
  );
}

/** Tags tab for an IAM user, role or managed policy. */
export function IamTags({ kind, id }: { kind: "User" | "Role" | "Policy"; id: string }) {
  const aws = useAws();
  const toast = useToast();
  const key = kind === "Policy" ? "PolicyArn" : `${kind}Name`;
  const [tags, setTags] = useState<{ Key: string; Value: string }[]>();
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<{ Key: string; Value: string }[]>([]);
  const load = useCallback(() => aws("iam", `List${kind}Tags`, { [key]: id }).then((d) => setTags(d.Tags ?? [])).catch(() => setTags([])), [aws, kind, key, id]);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <DataTable title={`Tags (${tags?.length ?? 0})`} rows={tags} rowKey={(t) => t.Key} selectable="none" actions={<Button onClick={() => { setDraft(tags ?? []); setEdit(true); }}>Manage tags</Button>}
        columns={[{ key: "Key", header: "Key" }, { key: "Value", header: "Value", render: (t) => t.Value || "-" }]} />
      <Modal open={edit} onClose={() => setEdit(false)} size="lg" title="Manage tags" footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try {
          const keep = draft.filter((t) => t.Key);
          const removed = (tags ?? []).map((t) => t.Key).filter((k) => !keep.some((t) => t.Key === k));
          if (removed.length) await aws("iam", `Untag${kind}`, { [key]: id, TagKeys: removed });
          if (keep.length) await aws("iam", `Tag${kind}`, { [key]: id, Tags: keep });
          toast.success("Tags saved"); setEdit(false); load();
        } catch (e) { toast.error(e); }
      }}>Save changes</Button></>}>
        <TagEditor value={draft} onChange={setDraft} />
      </Modal>
    </>
  );
}

export function LocalNote() {
  return <Alert type="info">LocalStack Community stores IAM entities and policies and signs requests as the right identity, but it doesn&apos;t enforce permissions. LocalStack Pro enforces them with ENFORCE_IAM=1.</Alert>;
}
