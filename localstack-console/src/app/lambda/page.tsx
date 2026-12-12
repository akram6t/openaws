"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { paginate, useAws, useConnection, accountIdOf } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, Field, Input, KVEditor, Modal, PageHeader, Select, StatusText, Textarea, Tabs, useToast } from "@/components/ui";
import { fmtBytes, fmtDate } from "@/lib/util";
import { RUNTIMES, templateFor } from "@/lib/lambdaTemplates";

export default function LambdaPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState(false);
  const load = async () => {
    setLoading(true);
    try { setRows(await paginate(aws, "lambda", "ListFunctions", {}, "Functions", "Marker", "NextMarker")); setError(null); } catch (e) { setError(e); } finally { setLoading(false); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [aws]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Lambda", href: "/lambda" }, { label: "Functions" }]} />
      <PageHeader title="Functions" description="LocalStack runs Lambda functions in Docker containers using the real AWS runtime images." />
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
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => setCreate(true)}>Create function</Button></>}
        emptyAction={<Button onClick={() => setCreate(true)}>Create function</Button>}
        columns={[
          { key: "FunctionName", header: "Function name", render: (f) => <Link className="text-[#0972d3] hover:underline" href={`/lambda/${encodeURIComponent(f.FunctionName)}`}>{f.FunctionName}</Link> },
          { key: "Runtime", header: "Runtime", render: (f) => f.Runtime ?? f.PackageType },
          { key: "State", header: "State", render: (f) => <StatusText status={f.State ?? "Active"} /> },
          { key: "MemorySize", header: "Memory", render: (f) => `${f.MemorySize} MB` },
          { key: "Timeout", header: "Timeout", render: (f) => `${f.Timeout}s` },
          { key: "CodeSize", header: "Code size", render: (f) => fmtBytes(f.CodeSize) },
          { key: "LastModified", header: "Last modified", render: (f) => fmtDate(f.LastModified) },
        ]}
      />
      <CreateFunction open={create} onClose={() => setCreate(false)} onDone={load} />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${sel.length} function(s)`} resource={sel.join(", ")} onConfirm={async () => {
        for (const f of sel) { try { await aws("lambda", "DeleteFunction", { FunctionName: f }); } catch (e) { toast.error(e); } }
        toast.success("Deleted"); setSel([]); load();
      }} />
    </div>
  );
}

function CreateFunction({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const { headers, active } = useConnection();
  const [roles, setRoles] = useState<string[]>([]);
  const [runtime, setRuntime] = useState("nodejs20.x");
  const tpl = templateFor(runtime);
  const [f, setF] = useState({ name: "", handler: tpl.handler, filename: tpl.filename, code: tpl.code, role: "", memory: "128", timeout: "10", description: "" });
  const [env, setEnv] = useState<{ k: string; v: string }[]>([]);
  const [zip, setZip] = useState<File | null>(null);
  const [src, setSrc] = useState("inline");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    aws("iam", "ListRoles", {}).then((d) => setRoles((d.Roles ?? []).map((r: any) => r.Arn))).catch(() => {});
  }, [open, aws]);
  const changeRuntime = (r: string) => { setRuntime(r); const t = templateFor(r); setF((x) => ({ ...x, handler: t.handler, filename: t.filename, code: t.code })); };
  const defaultRole = `arn:aws:iam::${accountIdOf(active)}:role/lambda-role`;
  const submit = async () => {
    setBusy(true);
    try {
      const fd = new FormData();
      Object.entries({ ...f, role: f.role || defaultRole, runtime }).forEach(([k, v]) => fd.set(k, v));
      fd.set("env", JSON.stringify(Object.fromEntries(env.filter((e) => e.k).map((e) => [e.k, e.v]))));
      if (src === "zip" && zip) fd.set("zip", zip);
      const r = await fetch("/api/lambda/create", { method: "POST", headers, body: fd });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message);
      toast.success(`Function ${f.name} created`);
      onDone(); onClose();
      router.push(`/lambda/${encodeURIComponent(f.name)}`);
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Create function" size="lg" footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!f.name || (src === "zip" && !zip)} onClick={submit}>Create function</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Function name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <Field label="Runtime"><Select value={runtime} onChange={(e) => changeRuntime(e.target.value)} options={RUNTIMES} /></Field>
        <Field label="Handler"><Input value={f.handler} onChange={(e) => setF({ ...f, handler: e.target.value })} /></Field>
        <Field label="Execution role" hint="LocalStack does not enforce IAM by default.">
          <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} options={[{ value: "", label: defaultRole }, ...roles.map((r) => ({ value: r, label: r }))]} />
        </Field>
        <Field label="Memory (MB)"><Input type="number" value={f.memory} onChange={(e) => setF({ ...f, memory: e.target.value })} /></Field>
        <Field label="Timeout (s)"><Input type="number" value={f.timeout} onChange={(e) => setF({ ...f, timeout: e.target.value })} /></Field>
      </div>
      <Field label="Description"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <Tabs active={src} onChange={setSrc} tabs={[{ id: "inline", label: "Inline code" }, { id: "zip", label: "Upload .zip" }]} />
      {src === "inline" ? (
        <>
          <Field label="File name"><Input value={f.filename} onChange={(e) => setF({ ...f, filename: e.target.value })} /></Field>
          <Textarea value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} className="min-h-[220px]" />
        </>
      ) : <input type="file" accept=".zip" onChange={(e) => setZip(e.target.files?.[0] ?? null)} />}
      <Field label="Environment variables"><KVEditor value={env} onChange={setEnv} /></Field>
    </Modal>
  );
}
