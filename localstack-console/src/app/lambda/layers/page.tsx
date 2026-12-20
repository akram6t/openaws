"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useAws, useConnection } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, Field, Input, Modal, PageHeader, Textarea, useToast } from "@/components/ui";
import { Checkbox } from "@/components/form";
import { fmtDate } from "@/lib/util";
import { RUNTIME_GROUPS } from "@/lib/lambdaTemplates";

export default function LayersPage() {
  const aws = useAws();
  const toast = useToast();
  const [layers, setLayers] = useState<any[]>();
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [versions, setVersions] = useState<any[]>();
  const [vsel, setVsel] = useState<string[]>([]);
  const [create, setCreate] = useState<string | null>(null);
  const [del, setDel] = useState(false);
  const load = useCallback(() => aws("lambda", "ListLayers", {}).then((d) => { setLayers(d.Layers ?? []); setError(null); }).catch(setError), [aws]);
  useEffect(() => { load(); }, [load]);
  const layer = sel[0];
  const loadVersions = useCallback(() => { if (layer) aws("lambda", "ListLayerVersions", { LayerName: layer }).then((d) => setVersions(d.LayerVersions ?? [])).catch(toast.error); }, [aws, layer, toast.error]);
  useEffect(() => { setVersions(undefined); setVsel([]); loadVersions(); }, [loadVersions]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Lambda", href: "/lambda/dashboard" }, { label: "Layers" }]} />
      <PageHeader title="Layers" description="A layer is a .zip archive with libraries, a custom runtime, or other dependencies that functions can share." />
      <DataTable title="Layers" rows={layers} error={error} loading={!layers && !error} onRefresh={load} rowKey={(l) => l.LayerName} selected={sel} onSelect={setSel}
        actions={<Button variant="primary" onClick={() => setCreate("")}>Create layer</Button>}
        columns={[
          { key: "LayerName", header: "Name" },
          { key: "v", header: "Latest version", render: (l) => l.LatestMatchingVersion?.Version },
          { key: "d", header: "Description", render: (l) => l.LatestMatchingVersion?.Description || "-" },
          { key: "r", header: "Compatible runtimes", render: (l) => (l.LatestMatchingVersion?.CompatibleRuntimes ?? []).join(", ") || "-" },
          { key: "a", header: "Compatible architectures", render: (l) => (l.LatestMatchingVersion?.CompatibleArchitectures ?? []).join(", ") || "-" },
          { key: "c", header: "Created", render: (l) => fmtDate(l.LatestMatchingVersion?.CreatedDate) },
        ]} />
      {layer && (
        <DataTable title={`Versions of ${layer}`} rows={versions} rowKey={(v) => String(v.Version)} selected={vsel} onSelect={setVsel} onRefresh={loadVersions}
          actions={<><Button disabled={!vsel.length} onClick={() => setDel(true)}>Delete</Button><Button onClick={() => setCreate(layer)}>Create version</Button></>}
          columns={[
            { key: "Version", header: "Version" },
            { key: "LayerVersionArn", header: "Version ARN" },
            { key: "Description", header: "Description", render: (v) => v.Description || "-" },
            { key: "CompatibleRuntimes", header: "Runtimes", render: (v) => (v.CompatibleRuntimes ?? []).join(", ") || "-" },
            { key: "CreatedDate", header: "Created", render: (v) => fmtDate(v.CreatedDate) },
          ]} />
      )}
      <CreateLayer layerName={create} onClose={() => setCreate(null)} onDone={() => { load(); loadVersions(); }} />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${layer} version ${vsel[0]}`} resource={`${layer}:${vsel[0]}`}
        onConfirm={async () => { try { await aws("lambda", "DeleteLayerVersion", { LayerName: layer, VersionNumber: +vsel[0] }); toast.success("Layer version deleted"); setVsel([]); load(); loadVersions(); } catch (e) { toast.error(e); } }}>
        <p className="text-sm text-slate-600">Functions that already use this version keep working.</p>
      </ConfirmDelete>
    </div>
  );
}

function CreateLayer({ layerName, onClose, onDone }: { layerName: string | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const { headers } = useConnection();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [zip, setZip] = useState<File | null>(null);
  const [inline, setInline] = useState("module.exports.greet = (n) => `Hello, ${n}!`;\n");
  const [path, setPath] = useState("nodejs/node_modules/greet/index.js");
  const [runtimes, setRuntimes] = useState<string[]>(["nodejs22.x", "nodejs20.x"]);
  const [archs, setArchs] = useState<string[]>(["x86_64"]);
  const [license, setLicense] = useState("");
  const [busy, setBusy] = useState(false);
  const open = layerName !== null;
  const ln = layerName || name;
  const submit = async () => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("name", ln); fd.set("description", desc); fd.set("runtimes", JSON.stringify(runtimes)); fd.set("architectures", JSON.stringify(archs)); fd.set("license", license);
      if (zip) fd.set("zip", zip); else { fd.set("filename", path); fd.set("code", inline); }
      const r = await fetch("/api/lambda/layer", { method: "POST", headers, body: fd });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message);
      toast.success(`Created ${ln} version ${b.data.Version}`); onDone(); onClose();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} size="lg" title={layerName ? `Create version of ${layerName}` : "Create layer"}
      footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!ln} onClick={submit}>Create</Button></>}>
      {!layerName && <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="my-shared-libs" /></Field>}
      <Field label="Description - optional"><Input value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
      <Field label="Upload a .zip file" hint="Leave empty to build a one-file layer from the editor below. Node.js modules go under nodejs/node_modules, Python under python/."><input type="file" accept=".zip" onChange={(e) => setZip(e.target.files?.[0] ?? null)} /></Field>
      {!zip && <><Field label="File path inside the layer"><Input value={path} onChange={(e) => setPath(e.target.value)} /></Field><Textarea value={inline} onChange={(e) => setInline(e.target.value)} /></>}
      <Field label="Compatible architectures">
        <div className="flex gap-6">{["x86_64", "arm64"].map((a) => <Checkbox key={a} checked={archs.includes(a)} onChange={(v) => setArchs(v ? [...archs, a] : archs.filter((x) => x !== a))} label={a} />)}</div>
      </Field>
      <Field label="Compatible runtimes (up to 15)">
        <div className="grid grid-cols-2 gap-1 md:grid-cols-3">{RUNTIME_GROUPS.flatMap((g) => g.runtimes).map((r) => <Checkbox key={r.value} checked={runtimes.includes(r.value)} onChange={(v) => setRuntimes(v ? [...runtimes, r.value] : runtimes.filter((x) => x !== r.value))} label={r.label} />)}</div>
      </Field>
      <Field label="License - optional"><Input value={license} onChange={(e) => setLicense(e.target.value)} placeholder="MIT" /></Field>
    </Modal>
  );
}
