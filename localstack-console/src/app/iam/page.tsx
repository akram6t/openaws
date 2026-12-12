"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { paginate, useAws, useConnection, accountIdOf } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, ConfirmDelete, Container, CopyButton, DataTable, Field, Input, JsonView, KeyValue, Modal, PageHeader, Select, Tabs, Textarea, useToast } from "@/components/ui";
import { fmtDate, pretty, tryJson } from "@/lib/util";

type Kind = "users" | "roles" | "groups" | "policies";

const TRUST: Record<string, any> = {
  lambda: { Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" }] },
  ec2: { Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "ec2.amazonaws.com" }, Action: "sts:AssumeRole" }] },
  states: { Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "states.amazonaws.com" }, Action: "sts:AssumeRole" }] },
  account: { Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { AWS: "arn:aws:iam::000000000000:root" }, Action: "sts:AssumeRole" }] },
};

export default function IamPage() {
  const aws = useAws();
  const toast = useToast();
  const { active } = useConnection();
  const [tab, setTab] = useState<Kind>("users");
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true); setSel([]);
    try {
      if (tab === "users") setRows(await paginate(aws, "iam", "ListUsers", {}, "Users", "Marker", "Marker"));
      if (tab === "roles") setRows(await paginate(aws, "iam", "ListRoles", {}, "Roles", "Marker", "Marker"));
      if (tab === "groups") setRows(await paginate(aws, "iam", "ListGroups", {}, "Groups", "Marker", "Marker"));
      if (tab === "policies") setRows(await paginate(aws, "iam", "ListPolicies", { Scope: "Local" }, "Policies", "Marker", "Marker"));
      setError(null);
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws, tab]);
  useEffect(() => { setRows(undefined); load(); }, [load]);
  useEffect(() => { aws("iam", "GetAccountSummary").then((d) => setSummary(d.SummaryMap)).catch(() => {}); }, [aws, rows]);

  const nameKey = { users: "UserName", roles: "RoleName", groups: "GroupName", policies: "Arn" }[tab];

  const deleteOne = async (id: string) => {
    if (tab === "users") {
      for (const p of (await aws("iam", "ListAttachedUserPolicies", { UserName: id })).AttachedPolicies ?? []) await aws("iam", "DetachUserPolicy", { UserName: id, PolicyArn: p.PolicyArn });
      for (const p of (await aws("iam", "ListUserPolicies", { UserName: id })).PolicyNames ?? []) await aws("iam", "DeleteUserPolicy", { UserName: id, PolicyName: p });
      for (const k of (await aws("iam", "ListAccessKeys", { UserName: id })).AccessKeyMetadata ?? []) await aws("iam", "DeleteAccessKey", { UserName: id, AccessKeyId: k.AccessKeyId });
      for (const g of (await aws("iam", "ListGroupsForUser", { UserName: id })).Groups ?? []) await aws("iam", "RemoveUserFromGroup", { UserName: id, GroupName: g.GroupName });
      await aws("iam", "DeleteLoginProfile", { UserName: id }).catch(() => {});
      await aws("iam", "DeleteUser", { UserName: id });
    }
    if (tab === "roles") {
      for (const p of (await aws("iam", "ListAttachedRolePolicies", { RoleName: id })).AttachedPolicies ?? []) await aws("iam", "DetachRolePolicy", { RoleName: id, PolicyArn: p.PolicyArn });
      for (const p of (await aws("iam", "ListRolePolicies", { RoleName: id })).PolicyNames ?? []) await aws("iam", "DeleteRolePolicy", { RoleName: id, PolicyName: p });
      for (const ip of (await aws("iam", "ListInstanceProfilesForRole", { RoleName: id }).catch(() => ({}))).InstanceProfiles ?? []) await aws("iam", "RemoveRoleFromInstanceProfile", { RoleName: id, InstanceProfileName: ip.InstanceProfileName });
      await aws("iam", "DeleteRole", { RoleName: id });
    }
    if (tab === "groups") {
      for (const u of (await aws("iam", "GetGroup", { GroupName: id })).Users ?? []) await aws("iam", "RemoveUserFromGroup", { GroupName: id, UserName: u.UserName });
      for (const p of (await aws("iam", "ListAttachedGroupPolicies", { GroupName: id })).AttachedPolicies ?? []) await aws("iam", "DetachGroupPolicy", { GroupName: id, PolicyArn: p.PolicyArn });
      await aws("iam", "DeleteGroup", { GroupName: id });
    }
    if (tab === "policies") {
      for (const v of (await aws("iam", "ListPolicyVersions", { PolicyArn: id })).Versions ?? []) if (!v.IsDefaultVersion) await aws("iam", "DeletePolicyVersion", { PolicyArn: id, VersionId: v.VersionId });
      const ents = await aws("iam", "ListEntitiesForPolicy", { PolicyArn: id });
      for (const u of ents.PolicyUsers ?? []) await aws("iam", "DetachUserPolicy", { UserName: u.UserName, PolicyArn: id });
      for (const r of ents.PolicyRoles ?? []) await aws("iam", "DetachRolePolicy", { RoleName: r.RoleName, PolicyArn: id });
      for (const g of ents.PolicyGroups ?? []) await aws("iam", "DetachGroupPolicy", { GroupName: g.GroupName, PolicyArn: id });
      await aws("iam", "DeletePolicy", { PolicyArn: id });
    }
  };

  const columns: Record<Kind, any[]> = {
    users: [
      { key: "UserName", header: "User name", render: (r: any) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(r); }}>{r.UserName}</button> },
      { key: "Path", header: "Path" },
      { key: "Arn", header: "ARN" },
      { key: "CreateDate", header: "Created", render: (r: any) => fmtDate(r.CreateDate) },
    ],
    roles: [
      { key: "RoleName", header: "Role name", render: (r: any) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(r); }}>{r.RoleName}</button> },
      { key: "trusted", header: "Trusted entities", render: (r: any) => { try { const d = typeof r.AssumeRolePolicyDocument === "string" ? JSON.parse(decodeURIComponent(r.AssumeRolePolicyDocument)) : r.AssumeRolePolicyDocument; return d?.Statement?.map((s: any) => JSON.stringify(s.Principal)).join(", "); } catch { return "-"; } } },
      { key: "Arn", header: "ARN" },
      { key: "CreateDate", header: "Created", render: (r: any) => fmtDate(r.CreateDate) },
    ],
    groups: [
      { key: "GroupName", header: "Group name", render: (r: any) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(r); }}>{r.GroupName}</button> },
      { key: "Arn", header: "ARN" },
      { key: "CreateDate", header: "Created", render: (r: any) => fmtDate(r.CreateDate) },
    ],
    policies: [
      { key: "PolicyName", header: "Policy name", render: (r: any) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(r); }}>{r.PolicyName}</button> },
      { key: "AttachmentCount", header: "Attachments" },
      { key: "DefaultVersionId", header: "Version" },
      { key: "Arn", header: "ARN" },
      { key: "UpdateDate", header: "Updated", render: (r: any) => fmtDate(r.UpdateDate) },
    ],
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: tab[0].toUpperCase() + tab.slice(1) }]} />
      <PageHeader title="Identity and Access Management" description={<>IAM entities in account <b className="font-mono">{accountIdOf(active)}</b>. Set ENFORCE_IAM=1 on LocalStack to evaluate policies.</>} />
      {summary && (
        <Container title="IAM resources">
          <KeyValue cols={4} items={[{ label: "Users", value: summary.Users }, { label: "Roles", value: summary.Roles }, { label: "Groups", value: summary.Groups }, { label: "Customer managed policies", value: summary.Policies }]} />
        </Container>
      )}
      <Tabs active={tab} onChange={(t) => setTab(t as Kind)} tabs={[{ id: "users", label: "Users" }, { id: "roles", label: "Roles" }, { id: "groups", label: "User groups" }, { id: "policies", label: "Policies" }]} />
      <DataTable
        title={{ users: "Users", roles: "Roles", groups: "User groups", policies: "Customer managed policies" }[tab]}
        rows={rows} loading={loading} error={error} onRefresh={load}
        rowKey={(r) => r[nameKey]} selectable="multi" selected={sel} onSelect={setSel}
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => setCreate(true)}>Create {tab === "policies" ? "policy" : tab === "groups" ? "group" : tab.slice(0, -1)}</Button></>}
        columns={columns[tab]}
      />
      {create && <CreateEntity kind={tab} onClose={() => setCreate(false)} onDone={load} />}
      {detail && <EntityDetail kind={tab} entity={detail} onClose={() => setDetail(null)} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${sel.length} ${tab}`} resource={sel.map((s) => s.split("/").pop()).join(", ")} onConfirm={async () => {
        for (const id of sel) { try { await deleteOne(id); } catch (e) { toast.error(e); } }
        toast.success("Deleted"); load();
      }}><p className="text-sm text-slate-600">Attached policies, access keys and memberships are removed first.</p></ConfirmDelete>
    </div>
  );
}

function CreateEntity({ kind, onClose, onDone }: { kind: Kind; onClose: () => void; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [doc, setDoc] = useState(kind === "roles" ? pretty(TRUST.lambda) : pretty({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: ["s3:GetObject", "s3:PutObject"], Resource: "*" }] }));
  const [busy, setBusy] = useState(false);
  const p = tryJson(doc);
  const needsDoc = kind === "roles" || kind === "policies";
  return (
    <Modal open onClose={onClose} title={`Create ${kind === "policies" ? "policy" : kind === "groups" ? "user group" : kind.slice(0, -1)}`} size="lg" footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!name || (needsDoc && !p.ok)} onClick={async () => {
      setBusy(true);
      try {
        if (kind === "users") await aws("iam", "CreateUser", { UserName: name });
        if (kind === "groups") await aws("iam", "CreateGroup", { GroupName: name });
        if (kind === "roles") await aws("iam", "CreateRole", { RoleName: name, Description: desc || undefined, AssumeRolePolicyDocument: JSON.stringify((p as any).value) });
        if (kind === "policies") await aws("iam", "CreatePolicy", { PolicyName: name, Description: desc || undefined, PolicyDocument: JSON.stringify((p as any).value) });
        toast.success(`${name} created`); onDone(); onClose();
      } catch (e) { toast.error(e); } finally { setBusy(false); }
    }}>Create</Button></>}>
      <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      {needsDoc && <Field label="Description"><Input value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>}
      {kind === "roles" && (
        <div className="flex flex-wrap gap-2">{Object.keys(TRUST).map((k) => <Button key={k} variant="normal" onClick={() => setDoc(pretty(TRUST[k]))}>Trust: {k}</Button>)}</div>
      )}
      {needsDoc && <Field label={kind === "roles" ? "Trust policy" : "Policy document"}><Textarea value={doc} onChange={(e) => setDoc(e.target.value)} className="min-h-[260px]" />{!p.ok && <span className="text-xs text-red-600">{p.error}</span>}</Field>}
    </Modal>
  );
}

function EntityDetail({ kind, entity, onClose }: { kind: Kind; entity: any; onClose: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [attached, setAttached] = useState<any[]>([]);
  const [inline, setInline] = useState<string[]>([]);
  const [keys, setKeys] = useState<any[]>([]);
  const [newKey, setNewKey] = useState<any>(null);
  const [allPolicies, setAllPolicies] = useState<any[]>([]);
  const [attach, setAttach] = useState("");
  const [doc, setDoc] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [addUser, setAddUser] = useState("");
  const [inlineDoc, setInlineDoc] = useState<{ name: string; doc: string } | null>(null);
  const S = kind === "users" ? "User" : kind === "roles" ? "Role" : "Group";
  const idParam = kind === "users" ? { UserName: entity.UserName } : kind === "roles" ? { RoleName: entity.RoleName } : { GroupName: entity.GroupName };

  const load = useCallback(async () => {
    try {
      if (kind === "policies") {
        const v = await aws("iam", "GetPolicyVersion", { PolicyArn: entity.Arn, VersionId: entity.DefaultVersionId });
        setDoc(JSON.parse(decodeURIComponent(v.PolicyVersion.Document)));
        const ents = await aws("iam", "ListEntitiesForPolicy", { PolicyArn: entity.Arn });
        setMembers([...(ents.PolicyUsers ?? []).map((u: any) => ({ type: "User", name: u.UserName })), ...(ents.PolicyRoles ?? []).map((u: any) => ({ type: "Role", name: u.RoleName })), ...(ents.PolicyGroups ?? []).map((u: any) => ({ type: "Group", name: u.GroupName }))]);
        return;
      }
      setAttached((await aws("iam", `ListAttached${S}Policies`, idParam)).AttachedPolicies ?? []);
      setInline((await aws("iam", `List${S}Policies`, idParam)).PolicyNames ?? []);
      if (kind === "users") setKeys((await aws("iam", "ListAccessKeys", idParam)).AccessKeyMetadata ?? []);
      if (kind === "groups") setMembers((await aws("iam", "GetGroup", idParam)).Users ?? []);
      if (kind === "roles") { const r = await aws("iam", "GetRole", idParam); setDoc(typeof r.Role.AssumeRolePolicyDocument === "string" ? JSON.parse(decodeURIComponent(r.Role.AssumeRolePolicyDocument)) : r.Role.AssumeRolePolicyDocument); }
    } catch (e) { toast.error(e); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aws, entity, kind]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (kind === "policies") return;
    Promise.all([paginate(aws, "iam", "ListPolicies", { Scope: "Local" }, "Policies", "Marker", "Marker"), paginate(aws, "iam", "ListPolicies", { Scope: "AWS", MaxItems: 1000 }, "Policies", "Marker", "Marker", 3).catch(() => [])])
      .then(([a, b]) => setAllPolicies([...a, ...b])).catch(() => {});
    if (kind === "groups") paginate(aws, "iam", "ListUsers", {}, "Users", "Marker", "Marker").then(setUsers).catch(() => {});
  }, [aws, kind]);

  const title = entity.UserName ?? entity.RoleName ?? entity.GroupName ?? entity.PolicyName;
  return (
    <Modal open onClose={onClose} title={title} size="xl">
      <KeyValue items={[{ label: "ARN", value: entity.Arn, copy: entity.Arn }, { label: "Created", value: fmtDate(entity.CreateDate) }, { label: "Path", value: entity.Path }]} />
      {kind === "policies" ? (
        <>
          <Field label="Policy document (default version)"><JsonView value={doc ?? {}} /></Field>
          <Field label="Attached to"><JsonView value={members} /></Field>
        </>
      ) : (
        <>
          <Container title="Permissions policies" actions={<div className="flex gap-2"><Select className="!w-80" value={attach} onChange={(e) => setAttach(e.target.value)} options={[{ value: "", label: "Choose a policy to attach" }, ...allPolicies.map((p) => ({ value: p.Arn, label: p.PolicyName }))]} /><Button variant="primary" disabled={!attach} onClick={async () => { try { await aws("iam", `Attach${S}Policy`, { ...idParam, PolicyArn: attach }); setAttach(""); load(); } catch (e) { toast.error(e); } }}>Attach</Button></div>}>
            <DataTable rows={[...attached.map((a) => ({ ...a, type: "Managed" })), ...inline.map((n) => ({ PolicyName: n, type: "Inline" }))]} rowKey={(r) => r.type + r.PolicyName} selectable="none"
              columns={[{ key: "PolicyName", header: "Policy" }, { key: "type", header: "Type" }, { key: "PolicyArn", header: "ARN" },
                { key: "_d", header: "", render: (r) => <Button variant="link" onClick={async () => { try { if (r.type === "Managed") await aws("iam", `Detach${S}Policy`, { ...idParam, PolicyArn: r.PolicyArn }); else await aws("iam", `Delete${S}Policy`, { ...idParam, PolicyName: r.PolicyName }); load(); } catch (e) { toast.error(e); } }}>{r.type === "Managed" ? "Detach" : "Delete"}</Button> }]} />
            <Button className="mt-3" onClick={() => setInlineDoc({ name: "", doc: pretty({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] }) })}>Add inline policy</Button>
          </Container>
          {inlineDoc && (
            <Container title="New inline policy" actions={<><Button variant="link" onClick={() => setInlineDoc(null)}>Cancel</Button><Button variant="primary" disabled={!inlineDoc.name || !tryJson(inlineDoc.doc).ok} onClick={async () => { try { await aws("iam", `Put${S}Policy`, { ...idParam, PolicyName: inlineDoc.name, PolicyDocument: JSON.stringify(JSON.parse(inlineDoc.doc)) }); setInlineDoc(null); load(); } catch (e) { toast.error(e); } }}>Save</Button></>}>
              <Field label="Policy name"><Input value={inlineDoc.name} onChange={(e) => setInlineDoc({ ...inlineDoc, name: e.target.value })} /></Field>
              <Textarea className="mt-3" value={inlineDoc.doc} onChange={(e) => setInlineDoc({ ...inlineDoc, doc: e.target.value })} />
            </Container>
          )}
          {kind === "roles" && <Container title="Trust relationships"><JsonView value={doc ?? {}} /></Container>}
          {kind === "users" && (
            <Container title="Access keys" actions={<Button variant="primary" onClick={async () => { try { const k = await aws("iam", "CreateAccessKey", idParam); setNewKey(k.AccessKey); load(); } catch (e) { toast.error(e); } }}>Create access key</Button>}>
              {newKey && <div className="mb-3"><Alert type="success" title="Access key created. This is the only time the secret is shown.">
                <div className="mt-1 space-y-1 font-mono text-xs"><div className="flex gap-2"><CopyButton text={newKey.AccessKeyId} />{newKey.AccessKeyId}</div><div className="flex gap-2"><CopyButton text={newKey.SecretAccessKey} />{newKey.SecretAccessKey}</div></div>
              </Alert></div>}
              <DataTable rows={keys} rowKey={(k) => k.AccessKeyId} selectable="none" columns={[{ key: "AccessKeyId", header: "Access key ID" }, { key: "Status", header: "Status" }, { key: "CreateDate", header: "Created", render: (k) => fmtDate(k.CreateDate) },
                { key: "_a", header: "", render: (k) => <span className="flex gap-2"><Button variant="link" onClick={async () => { await aws("iam", "UpdateAccessKey", { ...idParam, AccessKeyId: k.AccessKeyId, Status: k.Status === "Active" ? "Inactive" : "Active" }).catch(toast.error); load(); }}>{k.Status === "Active" ? "Deactivate" : "Activate"}</Button><Button variant="link" onClick={async () => { await aws("iam", "DeleteAccessKey", { ...idParam, AccessKeyId: k.AccessKeyId }).catch(toast.error); load(); }}>Delete</Button></span> }]} />
            </Container>
          )}
          {kind === "groups" && (
            <Container title="Users in this group" actions={<div className="flex gap-2"><Select className="!w-64" value={addUser} onChange={(e) => setAddUser(e.target.value)} options={[{ value: "", label: "Choose a user" }, ...users.map((u) => u.UserName)]} /><Button variant="primary" disabled={!addUser} onClick={async () => { try { await aws("iam", "AddUserToGroup", { GroupName: entity.GroupName, UserName: addUser }); setAddUser(""); load(); } catch (e) { toast.error(e); } }}>Add user</Button></div>}>
              <DataTable rows={members} rowKey={(u) => u.UserName} selectable="none" columns={[{ key: "UserName", header: "User" }, { key: "Arn", header: "ARN" }, { key: "_r", header: "", render: (u) => <Button variant="link" onClick={async () => { await aws("iam", "RemoveUserFromGroup", { GroupName: entity.GroupName, UserName: u.UserName }).catch(toast.error); load(); }}>Remove</Button> }]} />
            </Container>
          )}
        </>
      )}
    </Modal>
  );
}
