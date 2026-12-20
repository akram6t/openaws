"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, ConfirmDelete, Container, CopyButton, DataTable, Field, Input, JsonView, KeyValue, Modal, PageHeader, Select, Spinner, Tabs, useToast } from "@/components/ui";
import { IamTags, PermissionsPanel, PolicyEditor } from "@/components/iam";
import { deleteRole, parseDoc } from "@/lib/iam";
import { fmtDate, pretty, tryJson } from "@/lib/util";

export default function RolePage() {
  return <Suspense><RoleDetail /></Suspense>;
}

function RoleDetail() {
  const { name: raw } = useParams<{ name: string }>();
  const name = decodeURIComponent(raw);
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const tab = params.get("tab") ?? "permissions";
  const [role, setRole] = useState<any>();
  const [error, setError] = useState<any>();
  const [del, setDel] = useState(false);
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ desc: "", max: "3600" });
  const load = useCallback(() => aws("iam", "GetRole", { RoleName: name }).then((d) => { setRole(d.Role); setF({ desc: d.Role.Description ?? "", max: String(d.Role.MaxSessionDuration ?? 3600) }); setError(null); }).catch(setError), [aws, name]);
  useEffect(() => { load(); }, [load]);
  const switchUrl = role ? `aws sts assume-role --endpoint-url http://localhost:4566 --role-arn ${role.Arn} --role-session-name dev` : "";
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Roles", href: "/iam/roles" }, { label: name }]} />
      <PageHeader title={name} actions={<Button onClick={() => setDel(true)}>Delete</Button>} />
      {error && <Alert type="error" title={error.name}>{error.message}</Alert>}
      {!role && !error && <Spinner />}
      {role && (
        <Container title="Summary" actions={<Button onClick={() => setEdit(true)}>Edit</Button>}>
          <KeyValue cols={3} items={[
            { label: "Creation date", value: fmtDate(role.CreateDate) }, { label: "ARN", value: role.Arn, copy: role.Arn }, { label: "Last activity", value: role.RoleLastUsed?.LastUsedDate ? fmtDate(role.RoleLastUsed.LastUsedDate) : "-" },
            { label: "Maximum session duration", value: `${(role.MaxSessionDuration ?? 3600) / 3600} hour(s)` }, { label: "Description", value: role.Description || "-" }, { label: "Path", value: role.Path },
          ]} />
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-600"><span>Assume it from the CLI:</span><code className="rounded bg-slate-100 px-2 py-1">{switchUrl}</code><CopyButton text={switchUrl} /></div>
        </Container>
      )}
      <Tabs active={tab} onChange={(t) => router.replace(`/iam/roles/${encodeURIComponent(name)}?tab=${t}`, { scroll: false })} tabs={[{ id: "permissions", label: "Permissions" }, { id: "trust", label: "Trust relationships" }, { id: "tags", label: "Tags" }, { id: "profiles", label: "Instance profiles" }, { id: "test", label: "Test assume role" }]} />
      {tab === "permissions" && <PermissionsPanel kind="role" name={name} />}
      {tab === "trust" && role && <Trust role={role} onDone={load} />}
      {tab === "tags" && <IamTags kind="Role" id={name} />}
      {tab === "profiles" && <Profiles role={name} />}
      {tab === "test" && role && <AssumeTest role={role} />}
      <Modal open={edit} onClose={() => setEdit(false)} title="Edit role" footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" onClick={async () => { try { await aws("iam", "UpdateRole", { RoleName: name, Description: f.desc, MaxSessionDuration: +f.max }); toast.success("Role updated"); setEdit(false); load(); } catch (e) { toast.error(e); } }}>Save changes</Button></>}>
        <Field label="Description"><Input value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} /></Field>
        <Field label="Maximum session duration"><Select value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} options={[{ value: "3600", label: "1 hour" }, { value: "7200", label: "2 hours" }, { value: "14400", label: "4 hours" }, { value: "28800", label: "8 hours" }, { value: "43200", label: "12 hours" }]} /></Field>
      </Modal>
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${name}?`} resource={name} word="confirm" onConfirm={async () => {
        try { await deleteRole(aws, name); toast.success(`Role ${name} deleted`); router.push("/iam/roles"); } catch (e) { toast.error(e); }
      }} />
    </div>
  );
}

function Trust({ role, onDone }: { role: any; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const current = pretty(parseDoc(role.AssumeRolePolicyDocument));
  const [edit, setEdit] = useState(false);
  const [doc, setDoc] = useState(current);
  return (
    <Container title="Trusted entities" description="Entities that can assume this role under specified conditions." actions={<Button onClick={() => { setDoc(current); setEdit(true); }}>Edit trust policy</Button>}>
      <JsonView value={current} />
      <Modal open={edit} onClose={() => setEdit(false)} size="xl" title="Edit trust policy" footer={<><Button variant="link" onClick={() => setEdit(false)}>Cancel</Button><Button variant="primary" disabled={!tryJson(doc).ok} onClick={async () => {
        try { await aws("iam", "UpdateAssumeRolePolicy", { RoleName: role.RoleName, PolicyDocument: JSON.stringify(JSON.parse(doc)) }); toast.success("Trust policy updated"); setEdit(false); onDone(); } catch (e) { toast.error(e); }
      }}>Update policy</Button></>}>
        <PolicyEditor value={doc} onChange={setDoc} />
      </Modal>
    </Container>
  );
}

function Profiles({ role }: { role: string }) {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const load = useCallback(() => aws("iam", "ListInstanceProfilesForRole", { RoleName: role }).then((d) => setRows(d.InstanceProfiles ?? [])).catch(toast.error), [aws, role, toast.error]);
  useEffect(() => { load(); }, [load]);
  return (
    <DataTable title="Instance profiles" description="EC2 instances use an instance profile to pass this role to applications." rows={rows} rowKey={(p) => p.InstanceProfileName} selectable="none" onRefresh={load}
      actions={<Button variant="primary" disabled={!!rows?.length} onClick={async () => { try { await aws("iam", "CreateInstanceProfile", { InstanceProfileName: role }); await aws("iam", "AddRoleToInstanceProfile", { InstanceProfileName: role, RoleName: role }); toast.success("Instance profile created"); load(); } catch (e) { toast.error(e); } }}>Create instance profile</Button>}
      columns={[{ key: "InstanceProfileName", header: "Name" }, { key: "Arn", header: "ARN" }, { key: "CreateDate", header: "Created", render: (p) => fmtDate(p.CreateDate) }, { key: "x", header: "", render: (p) => <Button variant="link" onClick={async () => { try { await aws("iam", "RemoveRoleFromInstanceProfile", { InstanceProfileName: p.InstanceProfileName, RoleName: role }); await aws("iam", "DeleteInstanceProfile", { InstanceProfileName: p.InstanceProfileName }); load(); } catch (e) { toast.error(e); } }}>Delete</Button> }]} />
  );
}

function AssumeTest({ role }: { role: any }) {
  const aws = useAws();
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState<any>(null);
  const [session, setSession] = useState("console-test");
  const [duration, setDuration] = useState("3600");
  return (
    <Container title="Test assume role" description="Calls sts:AssumeRole with the current profile's credentials and shows the temporary credentials." actions={<Button variant="primary" onClick={async () => {
      try { setRes(await aws("sts", "AssumeRole", { RoleArn: role.Arn, RoleSessionName: session, DurationSeconds: +duration })); setErr(null); } catch (e) { setErr(e); setRes(null); }
    }}>Assume role</Button>}>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Role session name"><Input value={session} onChange={(e) => setSession(e.target.value)} /></Field>
        <Field label="Duration (seconds)"><Input type="number" value={duration} onChange={(e) => setDuration(e.target.value)} /></Field>
      </div>
      {err && <Alert type="error" title={err.name}>{err.message}</Alert>}
      {res && <div className="mt-3 space-y-2">
        <KeyValue cols={2} items={[{ label: "Assumed role ARN", value: res.AssumedRoleUser?.Arn, copy: res.AssumedRoleUser?.Arn }, { label: "Expires", value: fmtDate(res.Credentials?.Expiration) }, { label: "Access key ID", value: res.Credentials?.AccessKeyId, copy: res.Credentials?.AccessKeyId }, { label: "Secret access key", value: "••••••••", copy: res.Credentials?.SecretAccessKey }]} />
        <p className="text-xs text-slate-500">Session token: <span className="break-all font-mono">{res.Credentials?.SessionToken?.slice(0, 40)}…</span> <CopyButton text={res.Credentials?.SessionToken ?? ""} /></p>
      </div>}
    </Container>
  );
}
