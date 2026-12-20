"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Alert, Badge, Breadcrumbs, Button, ConfirmDelete, Container, DataTable, JsonView, KeyValue, Modal, PageHeader, Spinner, Tabs, useToast } from "@/components/ui";
import { Checkbox } from "@/components/form";
import { IamTags, PolicyEditor } from "@/components/iam";
import { deletePolicy, detach, isAwsManaged, parseDoc } from "@/lib/iam";
import { fmtDate, pretty, tryJson } from "@/lib/util";

export default function PolicyPage() {
  return <Suspense><PolicyDetail /></Suspense>;
}

function PolicyDetail() {
  const { arn: raw } = useParams<{ arn: string }>();
  const arn = decodeURIComponent(raw);
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const tab = params.get("tab") ?? "permissions";
  const managed = isAwsManaged(arn);
  const [policy, setPolicy] = useState<any>();
  const [doc, setDoc] = useState<any>();
  const [error, setError] = useState<any>();
  const [edit, setEdit] = useState<string | null>(null);
  const [setDefault, setSetDefault] = useState(true);
  const [del, setDel] = useState(false);
  const load = useCallback(async () => {
    try {
      const p = (await aws("iam", "GetPolicy", { PolicyArn: arn })).Policy;
      setPolicy(p);
      const v = await aws("iam", "GetPolicyVersion", { PolicyArn: arn, VersionId: p.DefaultVersionId });
      setDoc(parseDoc(v.PolicyVersion.Document)); setError(null);
    } catch (e) { setError(e); }
  }, [aws, arn]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Policies", href: "/iam/policies" }, { label: policy?.PolicyName ?? arn.split("/").pop()! }]} />
      <PageHeader title={policy?.PolicyName ?? arn.split("/").pop()} info={<Badge tone={managed ? "blue" : "gray"}>{managed ? "AWS managed" : "Customer managed"}</Badge>} actions={!managed && <><Button onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => setEdit(pretty(doc))}>Edit</Button></>} />
      {error && <Alert type="error" title={error.name}>{error.message}</Alert>}
      {!policy && !error && <Spinner />}
      {policy && (
        <Container title="Policy details">
          <KeyValue cols={3} items={[
            { label: "Type", value: managed ? "AWS managed" : "Customer managed" }, { label: "Creation time", value: fmtDate(policy.CreateDate) }, { label: "Edited time", value: fmtDate(policy.UpdateDate) },
            { label: "ARN", value: policy.Arn, copy: policy.Arn }, { label: "Description", value: policy.Description || "-" }, { label: "Attached entities", value: policy.AttachmentCount ?? 0 },
          ]} />
        </Container>
      )}
      <Tabs active={tab} onChange={(t) => router.replace(`/iam/policies/${encodeURIComponent(arn)}?tab=${t}`, { scroll: false })} tabs={[{ id: "permissions", label: "Permissions" }, { id: "entities", label: "Entities attached" }, { id: "versions", label: "Policy versions" }, ...(managed ? [] : [{ id: "tags", label: "Tags" }])]} />
      {tab === "permissions" && doc && <Container title="Permissions defined in this policy"><JsonView value={doc} /></Container>}
      {tab === "entities" && <Entities arn={arn} />}
      {tab === "versions" && policy && <Versions arn={arn} managed={managed} onChange={load} />}
      {tab === "tags" && <IamTags kind="Policy" id={arn} />}
      <Modal open={edit !== null} onClose={() => setEdit(null)} size="xl" title={`Modify permissions in ${policy?.PolicyName}`} footer={<><Button variant="link" onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" disabled={!tryJson(edit ?? "").ok} onClick={async () => {
        try {
          const vs = (await aws("iam", "ListPolicyVersions", { PolicyArn: arn })).Versions ?? [];
          if (vs.length >= 5) { const oldest = vs.filter((v: any) => !v.IsDefaultVersion).sort((a: any, b: any) => +new Date(a.CreateDate) - +new Date(b.CreateDate))[0]; if (oldest) await aws("iam", "DeletePolicyVersion", { PolicyArn: arn, VersionId: oldest.VersionId }); }
          await aws("iam", "CreatePolicyVersion", { PolicyArn: arn, PolicyDocument: JSON.stringify(JSON.parse(edit!)), SetAsDefault: setDefault });
          toast.success("Policy updated"); setEdit(null); load();
        } catch (e) { toast.error(e); }
      }}>Save changes</Button></>}>
        {edit !== null && <PolicyEditor value={edit} onChange={setEdit} minHeight={360} />}
        <Checkbox checked={setDefault} onChange={setSetDefault} label="Set this new version as the default" description="A policy keeps up to 5 versions; the oldest non-default one is removed when the limit is reached." />
      </Modal>
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${policy?.PolicyName}?`} resource={policy?.PolicyName ?? ""} word="confirm" onConfirm={async () => {
        try { await deletePolicy(aws, arn); toast.success("Policy deleted"); router.push("/iam/policies"); } catch (e) { toast.error(e); }
      }}><p className="text-sm text-slate-600">It is detached from all users, groups and roles first.</p></ConfirmDelete>
    </div>
  );
}

function Entities({ arn }: { arn: string }) {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const load = useCallback(() => aws("iam", "ListEntitiesForPolicy", { PolicyArn: arn }).then((e) => setRows([
    ...(e.PolicyUsers ?? []).map((u: any) => ({ id: `user:${u.UserName}`, name: u.UserName, type: "User", href: `/iam/users/${encodeURIComponent(u.UserName)}` })),
    ...(e.PolicyGroups ?? []).map((g: any) => ({ id: `group:${g.GroupName}`, name: g.GroupName, type: "Group", href: `/iam/groups/${encodeURIComponent(g.GroupName)}` })),
    ...(e.PolicyRoles ?? []).map((r: any) => ({ id: `role:${r.RoleName}`, name: r.RoleName, type: "Role", href: `/iam/roles/${encodeURIComponent(r.RoleName)}` })),
  ])).catch(toast.error), [aws, arn, toast.error]);
  useEffect(() => { load(); }, [load]);
  return (
    <DataTable title={`Entities attached (${rows?.length ?? 0})`} rows={rows} rowKey={(r) => r.id} selectable="multi" selected={sel} onSelect={setSel} onRefresh={load}
      actions={<Button disabled={!sel.length} onClick={async () => { try { for (const id of sel) { const [k, n] = id.split(/:(.*)/); await detach(aws, k as any, n, arn); } setSel([]); load(); toast.success("Detached"); } catch (e) { toast.error(e); } }}>Detach</Button>}
      columns={[{ key: "name", header: "Entity name", render: (r) => <Link className="text-[#0972d3] hover:underline" href={r.href}>{r.name}</Link> }, { key: "type", header: "Entity type" }]} />
  );
}

function Versions({ arn, managed, onChange }: { arn: string; managed: boolean; onChange: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const [view, setView] = useState<any>(null);
  const load = useCallback(() => aws("iam", "ListPolicyVersions", { PolicyArn: arn }).then((d) => setRows(d.Versions ?? [])).catch(toast.error), [aws, arn, toast.error]);
  useEffect(() => { load(); }, [load]);
  const cur = rows?.find((v) => v.VersionId === sel[0]);
  return (
    <>
      <DataTable title={`Policy versions (${rows?.length ?? 0})`} description="A customer managed policy keeps up to 5 versions." rows={rows} rowKey={(v) => v.VersionId} selected={sel} onSelect={setSel} onRefresh={load}
        actions={!managed && <>
          <Button disabled={!cur || cur.IsDefaultVersion} onClick={async () => { try { await aws("iam", "SetDefaultPolicyVersion", { PolicyArn: arn, VersionId: cur.VersionId }); toast.success(`${cur.VersionId} is now the default`); load(); onChange(); } catch (e) { toast.error(e); } }}>Set as default</Button>
          <Button disabled={!cur || cur.IsDefaultVersion} onClick={async () => { try { await aws("iam", "DeletePolicyVersion", { PolicyArn: arn, VersionId: cur.VersionId }); setSel([]); load(); } catch (e) { toast.error(e); } }}>Delete</Button>
        </>}
        columns={[
          { key: "VersionId", header: "Version", render: (v) => <button className="text-[#0972d3] hover:underline" onClick={async () => setView({ id: v.VersionId, doc: parseDoc((await aws("iam", "GetPolicyVersion", { PolicyArn: arn, VersionId: v.VersionId })).PolicyVersion.Document) })}>{v.VersionId}{v.IsDefaultVersion ? " (Default)" : ""}</button> },
          { key: "CreateDate", header: "Creation time", render: (v) => fmtDate(v.CreateDate) },
        ]} />
      <Modal open={!!view} onClose={() => setView(null)} size="lg" title={`Version ${view?.id}`}><JsonView value={view?.doc} /></Modal>
    </>
  );
}
