"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, ConfirmDelete, Container, DataTable, Field, Input, KeyValue, Modal, PageHeader, Tabs, useToast } from "@/components/ui";
import { PermissionsPanel } from "@/components/iam";
import { deleteGroup } from "@/lib/iam";
import { fmtDate } from "@/lib/util";

export default function GroupPage() {
  return <Suspense><GroupDetail /></Suspense>;
}

function GroupDetail() {
  const { name: raw } = useParams<{ name: string }>();
  const name = decodeURIComponent(raw);
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const tab = params.get("tab") ?? "users";
  const [data, setData] = useState<any>();
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [add, setAdd] = useState(false);
  const [all, setAll] = useState<any[]>([]);
  const [pick, setPick] = useState<string[]>([]);
  const [del, setDel] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const load = useCallback(() => aws("iam", "GetGroup", { GroupName: name }).then((d) => { setData(d); setError(null); }).catch(setError), [aws, name]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (add) aws("iam", "ListUsers", {}).then((d) => setAll(d.Users ?? [])).catch(() => {}); }, [add, aws]);
  const g = data?.Group;
  const members = data?.Users ?? [];
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "User groups", href: "/iam/groups" }, { label: name }]} />
      <PageHeader title={name} actions={<Button onClick={() => setDel(true)}>Delete</Button>} />
      {error && <Alert type="error" title={error.name}>{error.message}</Alert>}
      {g && (
        <Container title="Summary" actions={<Button onClick={() => setRename(name)}>Edit</Button>}>
          <KeyValue cols={3} items={[{ label: "User group name", value: g.GroupName }, { label: "Creation time", value: fmtDate(g.CreateDate) }, { label: "ARN", value: g.Arn, copy: g.Arn }]} />
        </Container>
      )}
      <Tabs active={tab} onChange={(t) => router.replace(`/iam/groups/${encodeURIComponent(name)}?tab=${t}`, { scroll: false })} tabs={[{ id: "users", label: `Users (${members.length})` }, { id: "permissions", label: "Permissions" }]} />
      {tab === "users" && (
        <DataTable title={`Users in this group (${members.length})`} description="An IAM user is an entity that you create in AWS to represent the person or application that uses it to interact with AWS." rows={data ? members : undefined} rowKey={(u) => u.UserName} selectable="multi" selected={sel} onSelect={setSel} onRefresh={load}
          actions={<><Button disabled={!sel.length} onClick={async () => { try { for (const u of sel) await aws("iam", "RemoveUserFromGroup", { GroupName: name, UserName: u }); setSel([]); load(); toast.success("Users removed"); } catch (e) { toast.error(e); } }}>Remove users</Button><Button variant="primary" onClick={() => { setPick([]); setAdd(true); }}>Add users</Button></>}
          columns={[{ key: "UserName", header: "User name", render: (u) => <Link className="text-[#0972d3] hover:underline" href={`/iam/users/${encodeURIComponent(u.UserName)}`}>{u.UserName}</Link> }, { key: "Path", header: "Path" }, { key: "CreateDate", header: "Created", render: (u) => fmtDate(u.CreateDate) }]} />
      )}
      {tab === "permissions" && <PermissionsPanel kind="group" name={name} />}
      <Modal open={add} onClose={() => setAdd(false)} size="lg" title={`Add users to ${name}`} footer={<><Button variant="link" onClick={() => setAdd(false)}>Cancel</Button><Button variant="primary" disabled={!pick.length} onClick={async () => { try { for (const u of pick) await aws("iam", "AddUserToGroup", { GroupName: name, UserName: u }); setAdd(false); load(); toast.success("Users added"); } catch (e) { toast.error(e); } }}>Add users</Button></>}>
        <DataTable rows={all.filter((u) => !members.some((m: any) => m.UserName === u.UserName))} rowKey={(u) => u.UserName} selectable="multi" selected={pick} onSelect={setPick} columns={[{ key: "UserName", header: "User name" }, { key: "Path", header: "Path" }]} />
      </Modal>
      <Modal open={rename !== null} onClose={() => setRename(null)} title="Edit user group" footer={<><Button variant="link" onClick={() => setRename(null)}>Cancel</Button><Button variant="primary" disabled={!rename} onClick={async () => { try { await aws("iam", "UpdateGroup", { GroupName: name, NewGroupName: rename }); toast.success("Group renamed"); router.replace(`/iam/groups/${encodeURIComponent(rename!)}`); setRename(null); } catch (e) { toast.error(e); } }}>Save changes</Button></>}>
        <Field label="User group name"><Input value={rename ?? ""} onChange={(e) => setRename(e.target.value)} /></Field>
      </Modal>
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${name}?`} resource={name} word="confirm" onConfirm={async () => {
        try { await deleteGroup(aws, name); toast.success(`Group ${name} deleted`); router.push("/iam/groups"); } catch (e) { toast.error(e); }
      }} />
    </div>
  );
}
