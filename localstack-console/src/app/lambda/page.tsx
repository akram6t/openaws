"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { paginate, useAws } from "@/lib/connection";
import { ActionsMenu, Breadcrumbs, Button, ConfirmDelete, DataTable, PageHeader, StatusText, useToast } from "@/components/ui";
import { fmtBytes, fmtDate } from "@/lib/util";
import { runtimeLabel } from "@/lib/lambdaTemplates";

export default function LambdaFunctionsPage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [del, setDel] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await paginate(aws, "lambda", "ListFunctions", {}, "Functions", "Marker", "NextMarker")); setError(null); } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  const one = sel.length === 1 ? sel[0] : "";
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Lambda", href: "/lambda/dashboard" }, { label: "Functions" }]} />
      <PageHeader title="Functions" description="LocalStack runs each function in a Docker container built from the real AWS Lambda runtime image." />
      <DataTable
        title="Functions"
        rows={rows}
        loading={loading}
        error={error}
        onRefresh={load}
        rowKey={(f) => f.FunctionName}
        selectable="multi"
        selected={sel}
        onSelect={setSel}
        filterPlaceholder="Filter by tags and attributes or search by keyword"
        actions={<>
          <ActionsMenu disabled={!sel.length} items={[
            { label: "View details", disabled: !one, onClick: () => router.push(`/lambda/${encodeURIComponent(one)}`) },
            { label: "Test", disabled: !one, onClick: () => router.push(`/lambda/${encodeURIComponent(one)}?tab=test`) },
            { label: "Delete", danger: true, onClick: () => setDel(true) },
          ]} />
          <Button variant="primary" onClick={() => router.push("/lambda/create")}>Create function</Button>
        </>}
        emptyTitle="No functions"
        emptyAction={<Button onClick={() => router.push("/lambda/create")}>Create function</Button>}
        columns={[
          { key: "FunctionName", header: "Function name", render: (f) => <Link className="text-[#0972d3] hover:underline" href={`/lambda/${encodeURIComponent(f.FunctionName)}`}>{f.FunctionName}</Link> },
          { key: "Description", header: "Description", render: (f) => f.Description || "-" },
          { key: "PackageType", header: "Package type", render: (f) => f.PackageType === "Image" ? "Image" : "Zip" },
          { key: "Runtime", header: "Runtime", render: (f) => f.PackageType === "Image" ? "-" : runtimeLabel(f.Runtime) },
          { key: "Architectures", header: "Architecture", render: (f) => (f.Architectures ?? ["x86_64"]).join(", ") },
          { key: "State", header: "State", render: (f) => <StatusText status={f.State ?? "Active"} /> },
          { key: "CodeSize", header: "Code size", render: (f) => fmtBytes(f.CodeSize) },
          { key: "LastModified", header: "Last modified", render: (f) => fmtDate(f.LastModified) },
        ]}
      />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${sel.length === 1 ? "function" : `${sel.length} functions`}`} resource={sel.join(", ")}
        onConfirm={async () => {
          for (const f of sel) { try { await aws("lambda", "DeleteFunction", { FunctionName: f }); } catch (e) { toast.error(e); } }
          toast.success(`Deleted ${sel.length} function(s)`); setSel([]); load();
        }}>
        <p className="text-sm text-slate-600">Deleting a function permanently removes the function code. Related logs and roles are kept.</p>
      </ConfirmDelete>
    </div>
  );
}
