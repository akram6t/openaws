"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { paginate, useAws } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, Field, Input, JsonView, Modal, PageHeader, Select, Textarea, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

export default function SsmPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [edit, setEdit] = useState<any>(null);
  const [del, setDel] = useState(false);
  const [view, setView] = useState<any>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await paginate(aws, "ssm", "DescribeParameters", { MaxResults: 50 }, "Parameters")); setError(null); } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  const open = async (name: string) => {
    try {
      const [p, h] = await Promise.all([aws("ssm", "GetParameter", { Name: name, WithDecryption: true }), aws("ssm", "GetParameterHistory", { Name: name, WithDecryption: true }).catch(() => ({ Parameters: [] }))]);
      setView({ ...p.Parameter, history: h.Parameters });
    } catch (e) { toast.error(e); }
  };
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Systems Manager", href: "/ssm" }, { label: "Parameter Store" }]} />
      <PageHeader title="Parameter Store" description="Hierarchical configuration data and secrets." />
      <DataTable title="My parameters" rows={rows} loading={loading} error={error} onRefresh={load} rowKey={(p) => p.Name} selectable="multi" selected={sel} onSelect={setSel}
        actions={<>
          <Button disabled={sel.length !== 1} onClick={async () => { const p = await aws("ssm", "GetParameter", { Name: sel[0], WithDecryption: true }).catch(toast.error); if (p) setEdit({ name: p.Parameter.Name, type: p.Parameter.Type, value: p.Parameter.Value, desc: rows?.find((r) => r.Name === sel[0])?.Description ?? "", existing: true }); }}>Edit</Button>
          <Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button>
          <Button variant="primary" onClick={() => setEdit({ name: "", type: "String", value: "", desc: "", existing: false })}>Create parameter</Button>
        </>}
        columns={[
          { key: "Name", header: "Name", render: (p) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); open(p.Name); }}>{p.Name}</button> },
          { key: "Type", header: "Type" },
          { key: "Tier", header: "Tier" },
          { key: "Version", header: "Version" },
          { key: "LastModifiedDate", header: "Last modified", render: (p) => fmtDate(p.LastModifiedDate) },
        ]} />
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.existing ? `Edit ${edit.name}` : "Create parameter"} footer={<><Button variant="link" onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" disabled={!edit.name} onClick={async () => {
          try { await aws("ssm", "PutParameter", { Name: edit.name, Type: edit.type, Value: edit.value, Description: edit.desc || undefined, Overwrite: edit.existing || undefined }); toast.success("Saved"); setEdit(null); load(); } catch (e) { toast.error(e); }
        }}>{edit.existing ? "Save changes" : "Create parameter"}</Button></>}>
          <Field label="Name" hint="e.g. /myapp/prod/db-url"><Input value={edit.name} disabled={edit.existing} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="Description"><Input value={edit.desc} onChange={(e) => setEdit({ ...edit, desc: e.target.value })} /></Field>
          <Field label="Type"><Select value={edit.type} disabled={edit.existing} onChange={(e) => setEdit({ ...edit, type: e.target.value })} options={["String", "StringList", "SecureString"]} /></Field>
          <Field label="Value"><Textarea value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} className="!min-h-[100px]" /></Field>
        </Modal>
      )}
      {view && <Modal open onClose={() => setView(null)} title={view.Name} size="lg"><Field label="Value"><JsonView value={view.Value} /></Field><Field label="History"><JsonView value={view.history} /></Field></Modal>}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete parameters" resource={sel.join(", ")} onConfirm={async () => { try { for (let i = 0; i < sel.length; i += 10) await aws("ssm", "DeleteParameters", { Names: sel.slice(i, i + 10) }); setSel([]); load(); } catch (e) { toast.error(e); } }} />
    </div>
  );
}
