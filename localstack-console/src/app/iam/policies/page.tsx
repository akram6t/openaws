"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { paginate, useAws } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, PageHeader, Select, useToast } from "@/components/ui";
import { policyHref } from "@/components/iam";
import { deletePolicy, isAwsManaged } from "@/lib/iam";

export default function PoliciesPage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const [rows, setRows] = useState<any[]>();
  const [error, setError] = useState<any>();
  const [type, setType] = useState("All types");
  const [usage, setUsage] = useState("All");
  const [sel, setSel] = useState<string[]>([]);
  const [del, setDel] = useState(false);
  const load = useCallback(() => paginate(aws, "iam", "ListPolicies", { Scope: "All" }, "Policies", "Marker", "Marker").then((r) => { setRows(r); setError(null); }).catch(setError), [aws]);
  useEffect(() => { load(); }, [load]);
  const shown = useMemo(() => (rows ?? []).filter((p) => (type === "All types" || (type === "AWS managed" ? isAwsManaged(p.Arn) : !isAwsManaged(p.Arn))) && (usage === "All" || (usage === "Attached" ? p.AttachmentCount > 0 : !p.AttachmentCount))), [rows, type, usage]);
  const deletable = sel.every((a) => !isAwsManaged(a));
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Policies" }]} />
      <PageHeader title="Policies" description="A policy is an object in AWS that defines permissions." />
      <DataTable title={`Policies (${shown.length})`} rows={rows ? shown : undefined} error={error} loading={!rows && !error} onRefresh={load} rowKey={(p) => p.Arn} selectable="multi" selected={sel} onSelect={setSel}
        filterPlaceholder="Filter by policy name or description"
        actions={<>
          <Select className="!w-44" value={type} onChange={(e) => setType(e.target.value)} options={["All types", "AWS managed", "Customer managed"]} />
          <Select className="!w-36" value={usage} onChange={(e) => setUsage(e.target.value)} options={["All", "Attached", "Not attached"]} />
          <Button disabled={!sel.length || !deletable} onClick={() => setDel(true)}>Delete</Button>
          <Button variant="primary" onClick={() => router.push("/iam/policies/create")}>Create policy</Button>
        </>}
        columns={[
          { key: "PolicyName", header: "Policy name", render: (p) => <Link className="text-[#0972d3] hover:underline" href={policyHref(p.Arn)}>{p.PolicyName}</Link> },
          { key: "type", header: "Type", render: (p) => (isAwsManaged(p.Arn) ? "AWS managed" : "Customer managed") },
          { key: "AttachmentCount", header: "Used as", render: (p) => (p.AttachmentCount ? `Permissions policy (${p.AttachmentCount})` : "-") },
          { key: "Description", header: "Description", render: (p) => p.Description || "-" },
          { key: "DefaultVersionId", header: "Version" },
        ]} />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${sel.length} polic${sel.length === 1 ? "y" : "ies"}?`} resource={sel.map((a) => a.split("/").pop()).join(", ")} word="confirm" onConfirm={async () => {
        for (const a of sel) { try { await deletePolicy(aws, a); } catch (e) { toast.error(e); } }
        toast.success("Policies deleted"); setSel([]); load();
      }}><p className="text-sm text-slate-600">The policy is detached from every user, group and role, and its older versions are deleted.</p></ConfirmDelete>
    </div>
  );
}
