"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { paginate, useAws } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, PageHeader, useToast } from "@/components/ui";
import { ago, deleteUser } from "@/lib/iam";

export default function UsersPage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const [rows, setRows] = useState<any[]>();
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [del, setDel] = useState(false);
  const load = useCallback(async () => {
    try {
      const users = await paginate(aws, "iam", "ListUsers", {}, "Users", "Marker", "Marker");
      setRows(await Promise.all(users.map(async (u: any) => {
        const [g, k, lp] = await Promise.all([
          aws("iam", "ListGroupsForUser", { UserName: u.UserName }).catch(() => ({})),
          aws("iam", "ListAccessKeys", { UserName: u.UserName }).catch(() => ({})),
          aws("iam", "GetLoginProfile", { UserName: u.UserName }).then(() => true).catch(() => false),
        ]);
        const keys = k.AccessKeyMetadata ?? [];
        return { ...u, groups: (g.Groups ?? []).map((x: any) => x.GroupName), keys, console: lp };
      })));
      setError(null);
    } catch (e) { setError(e); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Users" }]} />
      <PageHeader title="Users" description="An IAM user is an identity with long-term credentials that is used to interact with AWS in an account." />
      <DataTable title="Users" rows={rows} error={error} loading={!rows && !error} onRefresh={load} rowKey={(u) => u.UserName} selectable="multi" selected={sel} onSelect={setSel}
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => router.push("/iam/users/create")}>Create user</Button></>}
        emptyAction={<Button onClick={() => router.push("/iam/users/create")}>Create user</Button>}
        columns={[
          { key: "UserName", header: "User name", render: (u) => <Link className="text-[#0972d3] hover:underline" href={`/iam/users/${encodeURIComponent(u.UserName)}`}>{u.UserName}</Link> },
          { key: "Path", header: "Path" },
          { key: "groups", header: "Groups", render: (u) => u.groups.length || "0" },
          { key: "keys", header: "Access key ID", render: (u) => u.keys.map((k: any) => `${k.AccessKeyId} - ${k.Status}`).join(", ") || "-" },
          { key: "console", header: "Console access", render: (u) => (u.console ? "Enabled" : "Disabled") },
          { key: "PasswordLastUsed", header: "Last activity", render: (u) => ago(u.PasswordLastUsed) },
          { key: "CreateDate", header: "Creation time", render: (u) => ago(u.CreateDate) },
        ]} />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${sel.length === 1 ? sel[0] : `${sel.length} users`}?`} resource={sel.join(", ")} word="confirm" onConfirm={async () => {
        for (const u of sel) { try { await deleteUser(aws, u); } catch (e) { toast.error(e); } }
        toast.success(`Deleted ${sel.length} user(s)`); setSel([]); load();
      }}><p className="text-sm text-slate-600">Their access keys, login profile, group memberships and attached policies are removed first.</p></ConfirmDelete>
    </div>
  );
}
