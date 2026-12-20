"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { paginate, useAws } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, PageHeader, useToast } from "@/components/ui";
import { ago, deleteRole, parseDoc } from "@/lib/iam";

const trustedEntities = (doc: any) => {
  const d = parseDoc(doc);
  const st = Array.isArray(d?.Statement) ? d.Statement : d?.Statement ? [d.Statement] : [];
  return st.flatMap((s: any) => {
    const p = s.Principal ?? {};
    if (p === "*") return ["Anyone"];
    return [...[].concat(p.Service ?? []).map((x: string) => `AWS Service: ${x.replace(".amazonaws.com", "")}`), ...[].concat(p.AWS ?? []).map((x: string) => `Account: ${x.split(":")[4] ?? x}`), ...[].concat(p.Federated ?? []).map((x: string) => `Identity Provider: ${x.split("/").pop()}`)];
  }).join(", ") || "-";
};

export default function RolesPage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const [rows, setRows] = useState<any[]>();
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [del, setDel] = useState(false);
  const load = useCallback(() => paginate(aws, "iam", "ListRoles", {}, "Roles", "Marker", "Marker").then((r) => { setRows(r); setError(null); }).catch(setError), [aws]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Roles" }]} />
      <PageHeader title="Roles" description="An IAM role is an identity you can create that has specific permissions with credentials that are valid for short durations. Roles can be assumed by entities that you trust." />
      <DataTable title="Roles" rows={rows} error={error} loading={!rows && !error} onRefresh={load} rowKey={(r) => r.RoleName} selectable="multi" selected={sel} onSelect={setSel}
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => router.push("/iam/roles/create")}>Create role</Button></>}
        emptyAction={<Button onClick={() => router.push("/iam/roles/create")}>Create role</Button>}
        columns={[
          { key: "RoleName", header: "Role name", render: (r) => <Link className="text-[#0972d3] hover:underline" href={`/iam/roles/${encodeURIComponent(r.RoleName)}`}>{r.RoleName}</Link> },
          { key: "trusted", header: "Trusted entities", render: (r) => trustedEntities(r.AssumeRolePolicyDocument) },
          { key: "Path", header: "Path" },
          { key: "MaxSessionDuration", header: "Max session", render: (r) => `${(r.MaxSessionDuration ?? 3600) / 3600} hour(s)` },
          { key: "CreateDate", header: "Created", render: (r) => ago(r.CreateDate) },
        ]} />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${sel.length === 1 ? sel[0] : `${sel.length} roles`}?`} resource={sel.join(", ")} word="confirm" onConfirm={async () => {
        for (const r of sel) { try { await deleteRole(aws, r); } catch (e) { toast.error(e); } }
        toast.success(`Deleted ${sel.length} role(s)`); setSel([]); load();
      }}><p className="text-sm text-slate-600">Policies are detached and instance profiles released first. Services using this role lose access.</p></ConfirmDelete>
    </div>
  );
}
