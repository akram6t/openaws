"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { paginate, useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, ConfirmDelete, DataTable, Field, Input, JsonView, KeyValue, KVEditor, Modal, PageHeader, Tabs, Textarea, Toggle, useToast } from "@/components/ui";
import { fmtDate, pretty } from "@/lib/util";

export default function SecretsPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState(false);
  const [force, setForce] = useState(true);
  const [view, setView] = useState<any>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await paginate(aws, "secretsmanager", "ListSecrets", { IncludePlannedDeletion: true }, "SecretList")); setError(null); } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Secrets Manager", href: "/secretsmanager" }, { label: "Secrets" }]} />
      <PageHeader title="Secrets" />
      <DataTable title="Secrets" rows={rows} loading={loading} error={error} onRefresh={load} rowKey={(s) => s.ARN} selectable="multi" selected={sel} onSelect={setSel}
        actions={<>
          <Button disabled={sel.length !== 1 || !rows?.find((r) => r.ARN === sel[0])?.DeletedDate} onClick={async () => { try { await aws("secretsmanager", "RestoreSecret", { SecretId: sel[0] }); load(); } catch (e) { toast.error(e); } }}>Restore</Button>
          <Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button>
          <Button variant="primary" onClick={() => setCreate(true)}>Store a new secret</Button>
        </>}
        columns={[
          { key: "Name", header: "Secret name", render: (s) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setView(s); }}>{s.Name}</button> },
          { key: "Description", header: "Description" },
          { key: "status", header: "Status", render: (s) => s.DeletedDate ? <span className="text-red-700">Scheduled for deletion {fmtDate(s.DeletedDate)}</span> : "Active" },
          { key: "RotationEnabled", header: "Rotation" },
          { key: "LastChangedDate", header: "Last changed", render: (s) => fmtDate(s.LastChangedDate) },
        ]} />
      {create && <CreateSecret onClose={() => setCreate(false)} onDone={load} />}
      {view && <SecretDetail secret={view} onClose={() => setView(null)} onChange={load} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete secrets" resource={sel.map((a) => a.split(":").pop()).join(", ")} onConfirm={async () => {
        for (const s of sel) { try { await aws("secretsmanager", "DeleteSecret", { SecretId: s, ...(force ? { ForceDeleteWithoutRecovery: true } : { RecoveryWindowInDays: 7 }) }); } catch (e) { toast.error(e); } }
        setSel([]); load();
      }}><Toggle checked={force} onChange={setForce} label="Delete immediately (no 7-day recovery window)" /></ConfirmDelete>
    </div>
  );
}

function CreateSecret({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [mode, setMode] = useState("kv");
  const [kv, setKv] = useState([{ k: "username", v: "" }, { k: "password", v: "" }]);
  const [text, setText] = useState("");
  const [tags, setTags] = useState<{ k: string; v: string }[]>([]);
  return (
    <Modal open onClose={onClose} title="Store a new secret" size="lg" footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!name} onClick={async () => {
      try {
        await aws("secretsmanager", "CreateSecret", { Name: name, Description: desc || undefined, SecretString: mode === "kv" ? JSON.stringify(Object.fromEntries(kv.filter((x) => x.k).map((x) => [x.k, x.v]))) : text, Tags: tags.filter((t) => t.k).map((t) => ({ Key: t.k, Value: t.v })) });
        toast.success(`Secret ${name} stored`); onDone(); onClose();
      } catch (e) { toast.error(e); }
    }}>Store</Button></>}>
      <Field label="Secret name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="prod/app/db" autoFocus /></Field>
      <Field label="Description"><Input value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
      <Tabs active={mode} onChange={setMode} tabs={[{ id: "kv", label: "Key/value" }, { id: "text", label: "Plaintext" }]} />
      {mode === "kv" ? <KVEditor value={kv} onChange={setKv} /> : <Textarea value={text} onChange={(e) => setText(e.target.value)} />}
      <Field label="Tags"><KVEditor value={tags} onChange={setTags} /></Field>
    </Modal>
  );
}

function SecretDetail({ secret, onClose, onChange }: { secret: any; onClose: () => void; onChange: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [value, setValue] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [desc, setDesc] = useState<any>(null);
  const [tab, setTab] = useState("overview");
  const load = useCallback(() => aws("secretsmanager", "DescribeSecret", { SecretId: secret.ARN }).then(setDesc).catch(toast.error), [aws, secret.ARN, toast.error]);
  useEffect(() => { load(); }, [load]);
  return (
    <Modal open onClose={onClose} title={secret.Name} size="xl">
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "overview", label: "Overview" }, { id: "versions", label: "Versions" }, { id: "raw", label: "Raw" }]} />
      {tab === "overview" && <>
        <KeyValue items={[{ label: "ARN", value: secret.ARN, copy: secret.ARN }, { label: "KMS key", value: desc?.KmsKeyId ?? "aws/secretsmanager" }, { label: "Created", value: fmtDate(desc?.CreatedDate) }, { label: "Last accessed", value: fmtDate(desc?.LastAccessedDate) }]} />
        <div className="rounded-lg border p-4">
          <div className="mb-2 flex items-center justify-between">
            <b className="text-sm">Secret value</b>
            <div className="flex gap-2">
              {value == null ? <Button onClick={async () => { try { const d = await aws("secretsmanager", "GetSecretValue", { SecretId: secret.ARN }); setValue(d.SecretString ?? JSON.stringify(d.SecretBinary)); } catch (e) { toast.error(e); } }}>Retrieve secret value</Button>
                : edit == null ? <Button onClick={() => setEdit(pretty(value))}>Edit</Button>
                : <><Button variant="link" onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={async () => {
                  try { let v = edit; try { v = JSON.stringify(JSON.parse(edit)); } catch {} await aws("secretsmanager", "PutSecretValue", { SecretId: secret.ARN, SecretString: v }); setValue(v); setEdit(null); toast.success("New version stored"); load(); onChange(); } catch (e) { toast.error(e); }
                }}>Save</Button></>}
            </div>
          </div>
          {edit != null ? <Textarea value={edit} onChange={(e) => setEdit(e.target.value)} /> : value != null ? <JsonView value={pretty(value)} /> : <Alert type="info">Value hidden.</Alert>}
        </div>
      </>}
      {tab === "versions" && <JsonView value={desc?.VersionIdsToStages ?? {}} />}
      {tab === "raw" && <JsonView value={desc ?? {}} />}
    </Modal>
  );
}
