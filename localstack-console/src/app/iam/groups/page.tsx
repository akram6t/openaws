"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { paginate, useAws } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, PageHeader, useToast } from "@/components/ui";
import { ago, attachedPolicies, deleteGroup } from "@/lib/iam";

export default function GroupsPage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const [rows, setRows] = useState<any[]>();
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [del, setDel] = useState(false);
  const load = useCallback(async () => {
    try {
      const groups = await paginate(aws, "iam", "ListGroups", {}, "Groups", "Marker", "Marker");
      setRows(await Promise.all(groups.map(async (g: any) => {
        const [u, a, i] = await Promise.all([aws("iam", "GetGroup", { GroupName: g.GroupName }).catch(() => ({})), attachedPolicies(aws, "group", g.GroupName).catch(() => []), aws("iam", "ListGroupPolicies", { GroupName: g.GroupName }).catch(() => ({}))]);
        return { ...g, users: (u.Users ?? []).length, perms: a.length + (i.PolicyNames ?? []).length };
      })));
      setError(null);
    } catch (e) { setError(e); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "User groups" }]} />
      <PageHeader title="User groups" description="A user group is a collection of IAM users. Use groups to specify permissions for a collection of users." />
      <DataTable title="User groups" rows={rows} error={error} loading={!rows && !error} onRefresh={load} rowKey={(g) => g.GroupName} selectable="multi" selected={sel} onSelect={setSel}
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => router.push("/iam/groups/create")}>Create group</Button></>}
        emptyAction={<Button onClick={() => router.push("/iam/groups/create")}>Create group</Button>}
        columns={[
          { key: "GroupName", header: "Group name", render: (g) => <Link className="text-[#0972d3] hover:underline" href={`/iam/groups/${encodeURIComponent(g.GroupName)}`}>{g.GroupName}</Link> },
          { key: "users", header: "Users" },
          { key: "perms", header: "Permissions", render: (g) => g.perms ? "Defined" : "Not defined" },
          { key: "CreateDate", header: "Creation time", render: (g) => ago(g.CreateDate) },
        ]} />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${sel.length === 1 ? sel[0] : `${sel.length} groups`}?`} resource={sel.join(", ")} word="confirm" onConfirm={async () => {
        for (const g of sel) { try { await deleteGroup(aws, g); } catch (e) { toast.error(e); } }
        toast.success(`Deleted ${sel.length} group(s)`); setSel([]); load();
      }}><p className="text-sm text-slate-600">Users are removed from the group and its policies are detached. The users themselves are not deleted.</p></ConfirmDelete>
    </div>
  );
}
