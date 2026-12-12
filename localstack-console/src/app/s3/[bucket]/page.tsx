"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { File, Folder, Upload } from "lucide-react";
import { useAws, useConnection } from "@/lib/connection";
import { ActionsMenu, Alert, Breadcrumbs, Button, ConfirmDelete, Container, DataTable, Field, Input, JsonView, KeyValue, KVEditor, Modal, PageHeader, Tabs, Textarea, Toggle, useToast } from "@/components/ui";
import { fmtBytes, fmtDate, pretty, tryJson } from "@/lib/util";

interface Row { key: string; name: string; isFolder: boolean; size?: number; modified?: string; storage?: string; etag?: string }

export default function BucketPage() {
  const { bucket: raw } = useParams<{ bucket: string }>();
  const bucket = decodeURIComponent(raw);
  const [tab, setTab] = useState("objects");
  useEffect(() => { const t = new URLSearchParams(window.location.search).get("tab"); if (t) setTab(t); }, []);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon S3", href: "/s3" }, { label: "Buckets", href: "/s3" }, { label: bucket }]} />
      <PageHeader title={bucket} />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "objects", label: "Objects" }, { id: "properties", label: "Properties" }, { id: "permissions", label: "Permissions" }, { id: "management", label: "Management" }, { id: "versions", label: "Versions" }]} />
      {tab === "objects" && <Objects bucket={bucket} />}
      {tab === "properties" && <Properties bucket={bucket} />}
      {tab === "permissions" && (
        <div className="space-y-5">
          <JsonConfig bucket={bucket} title="Bucket policy" getOp="GetBucketPolicy" putOp="PutBucketPolicy" delOp="DeleteBucketPolicy" read={(d) => d.Policy} write={(v) => ({ Policy: JSON.stringify(v) })} template={{ Version: "2012-10-17", Statement: [{ Sid: "PublicRead", Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: `arn:aws:s3:::${bucket}/*` }] }} />
          <JsonConfig bucket={bucket} title="Cross-origin resource sharing (CORS)" getOp="GetBucketCors" putOp="PutBucketCors" delOp="DeleteBucketCors" read={(d) => d.CORSRules} write={(v) => ({ CORSConfiguration: { CORSRules: v } })} template={[{ AllowedHeaders: ["*"], AllowedMethods: ["GET", "PUT", "POST"], AllowedOrigins: ["*"], ExposeHeaders: ["ETag"], MaxAgeSeconds: 3000 }]} />
          <JsonConfig bucket={bucket} title="Bucket ACL" getOp="GetBucketAcl" read={(d) => ({ Owner: d.Owner, Grants: d.Grants })} />
        </div>
      )}
      {tab === "management" && (
        <div className="space-y-5">
          <JsonConfig bucket={bucket} title="Lifecycle rules" getOp="GetBucketLifecycleConfiguration" putOp="PutBucketLifecycleConfiguration" delOp="DeleteBucketLifecycle" read={(d) => d.Rules} write={(v) => ({ LifecycleConfiguration: { Rules: v } })} template={[{ ID: "expire-tmp", Status: "Enabled", Filter: { Prefix: "tmp/" }, Expiration: { Days: 7 } }]} />
          <JsonConfig bucket={bucket} title="Event notifications" getOp="GetBucketNotificationConfiguration" putOp="PutBucketNotificationConfiguration" read={(d) => d} write={(v) => ({ NotificationConfiguration: v })} template={{ QueueConfigurations: [{ QueueArn: "arn:aws:sqs:us-east-1:000000000000:my-queue", Events: ["s3:ObjectCreated:*"] }] }} />
          <JsonConfig bucket={bucket} title="Website hosting" getOp="GetBucketWebsite" putOp="PutBucketWebsite" delOp="DeleteBucketWebsite" read={(d) => d} write={(v) => ({ WebsiteConfiguration: v })} template={{ IndexDocument: { Suffix: "index.html" }, ErrorDocument: { Key: "error.html" } }} />
        </div>
      )}
      {tab === "versions" && <Versions bucket={bucket} />}
    </div>
  );
}

function useDownloadUrl() {
  const { active } = useConnection();
  return (bucket: string, key: string, inline = false, versionId?: string) => {
    const p = new URLSearchParams({ bucket, key, endpoint: active.endpoint, region: active.region, "access-key": active.accessKeyId, "secret-key": active.secretAccessKey });
    if (inline) p.set("inline", "1");
    if (versionId) p.set("versionId", versionId);
    return `/api/s3/object?${p}`;
  };
}

function Objects({ bucket }: { bucket: string }) {
  const aws = useAws();
  const toast = useToast();
  const { headers } = useConnection();
  const dl = useDownloadUrl();
  const [prefix, setPrefix] = useState("");
  const [rows, setRows] = useState<Row[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [folderModal, setFolderModal] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [del, setDel] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const out: Row[] = [];
      let token: string | undefined;
      for (let i = 0; i < 20; i++) {
        const d = await aws("s3", "ListObjectsV2", { Bucket: bucket, Prefix: prefix, Delimiter: "/", ContinuationToken: token });
        (d.CommonPrefixes ?? []).forEach((p: any) => out.push({ key: p.Prefix, name: p.Prefix.slice(prefix.length), isFolder: true }));
        (d.Contents ?? []).filter((o: any) => o.Key !== prefix).forEach((o: any) => out.push({ key: o.Key, name: o.Key.slice(prefix.length), isFolder: false, size: o.Size, modified: o.LastModified, storage: o.StorageClass, etag: o.ETag }));
        token = d.NextContinuationToken;
        if (!token) break;
      }
      setRows(out);
      setError(null);
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws, bucket, prefix]);
  useEffect(() => { load(); setSel([]); }, [load]);

  const upload = async (files: FileList | File[]) => {
    if (!files.length) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.set("bucket", bucket);
      fd.set("prefix", prefix);
      Array.from(files).forEach((f) => fd.append("files", f));
      const r = await fetch("/api/s3/object", { method: "POST", headers, body: fd });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message);
      toast.success(`Uploaded ${b.uploaded.length} object(s)`);
      load();
    } catch (e) { toast.error(e); } finally { setUploading(false); }
  };

  const deleteSelected = async () => {
    const keys: string[] = [];
    for (const k of sel) {
      if (k.endsWith("/")) {
        let token: string | undefined;
        do {
          const d = await aws("s3", "ListObjectsV2", { Bucket: bucket, Prefix: k, ContinuationToken: token });
          (d.Contents ?? []).forEach((o: any) => keys.push(o.Key));
          token = d.NextContinuationToken;
        } while (token);
        keys.push(k);
      } else keys.push(k);
    }
    for (let i = 0; i < keys.length; i += 1000) await aws("s3", "DeleteObjects", { Bucket: bucket, Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true } });
    toast.success(`Deleted ${keys.length} object(s)`);
    setSel([]);
    load();
  };

  const parts = prefix.split("/").filter(Boolean);
  const single = sel.length === 1 && !sel[0].endsWith("/") ? sel[0] : null;

  return (
    <div className="space-y-3" onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={(e) => { e.preventDefault(); setDragOver(false); upload(e.dataTransfer.files); }}>
      <div className="flex flex-wrap items-center gap-1 text-sm">
        <button className="text-[#0972d3] hover:underline" onClick={() => setPrefix("")}>{bucket}</button>
        {parts.map((p, i) => (
          <span key={i} className="flex items-center gap-1">/<button className="text-[#0972d3] hover:underline" onClick={() => setPrefix(parts.slice(0, i + 1).join("/") + "/")}>{p}</button></span>
        ))}
        <span>/</span>
      </div>
      {dragOver && <Alert type="info">Drop files to upload to <b>{prefix || "/"}</b></Alert>}
      <DataTable
        title="Objects"
        rows={rows}
        loading={loading || uploading}
        error={error}
        onRefresh={load}
        rowKey={(r) => r.key}
        selectable="multi"
        selected={sel}
        onSelect={setSel}
        pageSize={50}
        filterPlaceholder="Find objects by prefix in this folder"
        actions={
          <>
            <Button disabled={!single} onClick={() => single && window.open(dl(bucket, single), "_blank")}>Download</Button>
            <ActionsMenu
              disabled={!sel.length}
              items={[
                { label: "View details", onClick: () => single && setDetail(single), disabled: !single },
                { label: "Open in new tab", onClick: () => single && window.open(dl(bucket, single, true), "_blank"), disabled: !single },
                { label: "Copy S3 URI", onClick: () => navigator.clipboard.writeText(sel.map((k) => `s3://${bucket}/${k}`).join("\n")) },
                { label: "Delete", onClick: () => setDel(true), danger: true },
              ]}
            />
            <Button onClick={() => setFolderModal(true)}>Create folder</Button>
            <Button variant="primary" onClick={() => fileRef.current?.click()} loading={uploading}><Upload className="h-4 w-4" /> Upload</Button>
            <Button onClick={() => dirRef.current?.click()}>Upload folder</Button>
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} />
            <input ref={dirRef} type="file" multiple hidden {...({ webkitdirectory: "" } as any)} onChange={(e) => e.target.files && upload(e.target.files)} />
          </>
        }
        emptyTitle="No objects"
        emptyAction={<p className="text-sm text-slate-500">Drag and drop files here, or choose Upload.</p>}
        columns={[
          { key: "name", header: "Name", render: (r) => r.isFolder ? (
            <button className="flex items-center gap-2 text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setPrefix(r.key); }}><Folder className="h-4 w-4" />{r.name}</button>
          ) : (
            <button className="flex items-center gap-2 text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(r.key); }}><File className="h-4 w-4 text-slate-500" />{r.name}</button>
          ) },
          { key: "type", header: "Type", render: (r) => r.isFolder ? "Folder" : (r.name.includes(".") ? r.name.split(".").pop() : "-") },
          { key: "modified", header: "Last modified", render: (r) => fmtDate(r.modified) },
          { key: "size", header: "Size", render: (r) => r.isFolder ? "-" : fmtBytes(r.size), sortValue: (r) => r.size ?? -1 },
          { key: "storage", header: "Storage class", render: (r) => r.storage ?? "-" },
        ]}
      />
      <Modal open={folderModal} onClose={() => setFolderModal(false)} title="Create folder" size="sm" footer={<><Button variant="link" onClick={() => setFolderModal(false)}>Cancel</Button><Button variant="primary" disabled={!folderName || folderName.includes("/")} onClick={async () => {
        try { await aws("s3", "PutObject", { Bucket: bucket, Key: `${prefix}${folderName}/`, Body: { $text: "" } }); setFolderModal(false); setFolderName(""); load(); } catch (e) { toast.error(e); }
      }}>Create folder</Button></>}>
        <Field label="Folder name"><Input value={folderName} onChange={(e) => setFolderName(e.target.value)} autoFocus /></Field>
      </Modal>
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete objects" word="permanently delete" resource={`${sel.length} item(s), including everything inside selected folders`} onConfirm={async () => { try { await deleteSelected(); } catch (e) { toast.error(e); } }} />
      {detail && <ObjectDetail bucket={bucket} objectKey={detail} onClose={() => setDetail(null)} onChanged={load} />}
    </div>
  );
}

function ObjectDetail({ bucket, objectKey, onClose, onChanged }: { bucket: string; objectKey: string; onClose: () => void; onChanged: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const dl = useDownloadUrl();
  const { active } = useConnection();
  const [head, setHead] = useState<any>();
  const [tags, setTags] = useState<{ k: string; v: string }[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [tab, setTab] = useState("overview");
  const [edited, setEdited] = useState<string | null>(null);

  useEffect(() => {
    aws("s3", "HeadObject", { Bucket: bucket, Key: objectKey }).then((h) => {
      setHead(h);
      const t = (h.ContentType ?? "") as string;
      if ((t.startsWith("text/") || /json|xml|javascript|yaml|csv/.test(t) || /\.(txt|json|md|csv|log|yml|yaml|xml|js|ts|py|html|css|sh|env)$/i.test(objectKey)) && h.ContentLength < 2_000_000)
        aws("s3", "GetObject", { Bucket: bucket, Key: objectKey }).then((o) => setPreview(o.Body?.$text ?? null)).catch(() => {});
    }).catch(toast.error);
    aws("s3", "GetObjectTagging", { Bucket: bucket, Key: objectKey }).then((t) => setTags((t.TagSet ?? []).map((x: any) => ({ k: x.Key, v: x.Value })))).catch(() => {});
  }, [aws, bucket, objectKey, toast.error]);

  const isImage = /^image\//.test(head?.ContentType ?? "");
  return (
    <Modal open onClose={onClose} title={objectKey.split("/").pop() || objectKey} size="xl" footer={<><Button onClick={() => window.open(dl(bucket, objectKey, true), "_blank")}>Open</Button><Button variant="primary" onClick={() => window.open(dl(bucket, objectKey), "_blank")}>Download</Button></>}>
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "overview", label: "Properties" }, { id: "preview", label: "Preview / edit" }, { id: "tags", label: "Tags" }, { id: "raw", label: "Metadata JSON" }]} />
      {tab === "overview" && head && (
        <KeyValue items={[
          { label: "S3 URI", value: `s3://${bucket}/${objectKey}`, copy: `s3://${bucket}/${objectKey}` },
          { label: "Object URL", value: `${active.endpoint}/${bucket}/${objectKey}` },
          { label: "Size", value: fmtBytes(head.ContentLength) },
          { label: "Type", value: head.ContentType },
          { label: "Last modified", value: fmtDate(head.LastModified) },
          { label: "ETag", value: head.ETag },
          { label: "Storage class", value: head.StorageClass ?? "STANDARD" },
          { label: "Version ID", value: head.VersionId ?? "null" },
          { label: "Server-side encryption", value: head.ServerSideEncryption ?? "None" },
        ]} />
      )}
      {tab === "preview" && (
        isImage ? <img alt={objectKey} src={dl(bucket, objectKey, true)} className="max-h-[480px] rounded border" /> :
        preview != null ? (
          <div className="space-y-2">
            <Textarea value={edited ?? preview} onChange={(e) => setEdited(e.target.value)} className="min-h-[360px]" />
            <Button variant="primary" disabled={edited == null} onClick={async () => {
              try { await aws("s3", "PutObject", { Bucket: bucket, Key: objectKey, Body: { $text: edited! }, ContentType: head?.ContentType }); toast.success("Saved new version of object"); setPreview(edited); setEdited(null); onChanged(); } catch (e) { toast.error(e); }
            }}>Save changes</Button>
          </div>
        ) : <p className="text-sm text-slate-500">No inline preview for this content type. Use Open or Download.</p>
      )}
      {tab === "tags" && (
        <div className="space-y-3">
          <KVEditor value={tags} onChange={setTags} />
          <Button variant="primary" onClick={async () => {
            try { await aws("s3", "PutObjectTagging", { Bucket: bucket, Key: objectKey, Tagging: { TagSet: tags.filter((t) => t.k).map((t) => ({ Key: t.k, Value: t.v })) } }); toast.success("Tags saved"); } catch (e) { toast.error(e); }
          }}>Save tags</Button>
        </div>
      )}
      {tab === "raw" && <JsonView value={head ?? {}} />}
    </Modal>
  );
}

function Properties({ bucket }: { bucket: string }) {
  const aws = useAws();
  const toast = useToast();
  const [versioning, setVersioning] = useState<string>("-");
  const [loc, setLoc] = useState<string>("-");
  const [enc, setEnc] = useState<any>(null);
  const [tags, setTags] = useState<{ k: string; v: string }[]>([]);
  const [count, setCount] = useState<{ n: number; size: number } | null>(null);
  const load = useCallback(() => {
    aws("s3", "GetBucketVersioning", { Bucket: bucket }).then((d) => setVersioning(d.Status ?? "Disabled")).catch(() => {});
    aws("s3", "GetBucketLocation", { Bucket: bucket }).then((d) => setLoc(d.LocationConstraint || "us-east-1")).catch(() => {});
    aws("s3", "GetBucketEncryption", { Bucket: bucket }).then((d) => setEnc(d.ServerSideEncryptionConfiguration)).catch(() => setEnc(null));
    aws("s3", "GetBucketTagging", { Bucket: bucket }).then((d) => setTags((d.TagSet ?? []).map((t: any) => ({ k: t.Key, v: t.Value })))).catch(() => setTags([]));
    (async () => {
      let n = 0, size = 0, token: string | undefined;
      for (let i = 0; i < 20; i++) {
        const d = await aws("s3", "ListObjectsV2", { Bucket: bucket, ContinuationToken: token });
        (d.Contents ?? []).forEach((o: any) => { n++; size += o.Size ?? 0; });
        token = d.NextContinuationToken;
        if (!token) break;
      }
      setCount({ n, size });
    })().catch(() => {});
  }, [aws, bucket]);
  useEffect(load, [load]);
  return (
    <div className="space-y-5">
      <Container title="Bucket overview">
        <KeyValue items={[
          { label: "AWS Region", value: loc },
          { label: "ARN", value: `arn:aws:s3:::${bucket}`, copy: `arn:aws:s3:::${bucket}` },
          { label: "Objects / total size", value: count ? `${count.n} / ${fmtBytes(count.size)}` : "…" },
        ]} />
      </Container>
      <Container title="Bucket versioning" actions={<Toggle checked={versioning === "Enabled"} label={versioning} onChange={async (v) => {
        try { await aws("s3", "PutBucketVersioning", { Bucket: bucket, VersioningConfiguration: { Status: v ? "Enabled" : "Suspended" } }); toast.success(`Versioning ${v ? "enabled" : "suspended"}`); load(); } catch (e) { toast.error(e); }
      }} />}>
        <p className="text-sm text-slate-600">Keep multiple variants of an object in the same bucket.</p>
      </Container>
      <Container title="Default encryption" actions={<Button onClick={async () => {
        try { await aws("s3", "PutBucketEncryption", { Bucket: bucket, ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: "AES256" } }] } }); toast.success("SSE-S3 enabled"); load(); } catch (e) { toast.error(e); }
      }}>Enable SSE-S3</Button>}>
        {enc ? <JsonView value={enc} /> : <p className="text-sm text-slate-600">No default encryption configured.</p>}
      </Container>
      <Container title="Tags">
        <KVEditor value={tags} onChange={setTags} />
        <Button className="mt-3" variant="primary" onClick={async () => {
          try {
            const set = tags.filter((t) => t.k);
            if (set.length) await aws("s3", "PutBucketTagging", { Bucket: bucket, Tagging: { TagSet: set.map((t) => ({ Key: t.k, Value: t.v })) } });
            else await aws("s3", "DeleteBucketTagging", { Bucket: bucket });
            toast.success("Tags saved");
          } catch (e) { toast.error(e); }
        }}>Save tags</Button>
      </Container>
    </div>
  );
}

/** Generic "JSON configuration" panel used for policy, CORS, lifecycle, notifications, website. */
function JsonConfig({ bucket, title, getOp, putOp, delOp, read, write, template }: { bucket: string; title: string; getOp: string; putOp?: string; delOp?: string; read: (d: any) => any; write?: (v: any) => any; template?: any }) {
  const aws = useAws();
  const toast = useToast();
  const [value, setValue] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const load = useCallback(() => {
    aws("s3", getOp, { Bucket: bucket }).then((d) => {
      const v = read(d);
      setValue(v == null || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Object.keys(v).length) ? "" : pretty(v));
    }).catch(() => setValue(""));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aws, bucket, getOp]);
  useEffect(load, [load]);
  const parsed = editing != null ? tryJson(editing) : null;
  return (
    <Container title={title} actions={putOp && editing == null && (
      <>
        {delOp && value && <Button onClick={async () => { try { await aws("s3", delOp, { Bucket: bucket }); toast.success(`${title} deleted`); load(); } catch (e) { toast.error(e); } }}>Delete</Button>}
        <Button onClick={() => setEditing(value || pretty(template ?? {}))}>Edit</Button>
      </>
    )}>
      {editing != null ? (
        <div className="space-y-2">
          <Textarea value={editing} onChange={(e) => setEditing(e.target.value)} className="min-h-[240px]" />
          {parsed && !parsed.ok && <p className="text-xs text-red-600">{parsed.error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="link" onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" disabled={!parsed?.ok} onClick={async () => {
              try { await aws("s3", putOp!, { Bucket: bucket, ...write!(parsed!.ok ? (parsed as any).value : {}) }); toast.success(`${title} saved`); setEditing(null); load(); } catch (e) { toast.error(e); }
            }}>Save changes</Button>
          </div>
        </div>
      ) : value === null ? <p className="text-sm text-slate-500">Loading…</p> : value ? <JsonView value={value} /> : <p className="text-sm text-slate-500">Not configured.</p>}
    </Container>
  );
}

function Versions({ bucket }: { bucket: string }) {
  const aws = useAws();
  const toast = useToast();
  const dl = useDownloadUrl();
  const [rows, setRows] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const load = useCallback(() => {
    aws("s3", "ListObjectVersions", { Bucket: bucket }).then((d) => setRows([
      ...(d.Versions ?? []).map((v: any) => ({ ...v, type: "Version" })),
      ...(d.DeleteMarkers ?? []).map((v: any) => ({ ...v, type: "Delete marker" })),
    ])).catch(toast.error);
  }, [aws, bucket, toast.error]);
  useEffect(load, [load]);
  const key = (r: any) => `${r.Key}\u0000${r.VersionId}`;
  return (
    <DataTable
      title="Object versions"
      rows={rows}
      rowKey={key}
      selected={sel}
      onSelect={setSel}
      selectable="multi"
      onRefresh={load}
      actions={<Button disabled={!sel.length} onClick={async () => {
        if (!confirm(`Permanently delete ${sel.length} version(s)?`)) return;
        try {
          await aws("s3", "DeleteObjects", { Bucket: bucket, Delete: { Objects: sel.map((s) => { const [Key, VersionId] = s.split("\u0000"); return { Key, VersionId }; }) } });
          setSel([]); load();
        } catch (e) { toast.error(e); }
      }}>Delete versions</Button>}
      columns={[
        { key: "Key", header: "Key" },
        { key: "VersionId", header: "Version ID", render: (r) => r.type === "Version" ? <a className="text-[#0972d3] hover:underline" href={dl(bucket, r.Key, false, r.VersionId)}>{r.VersionId}</a> : r.VersionId },
        { key: "type", header: "Type" },
        { key: "IsLatest", header: "Latest" },
        { key: "LastModified", header: "Last modified", render: (r) => fmtDate(r.LastModified) },
        { key: "Size", header: "Size", render: (r) => fmtBytes(r.Size) },
      ]}
    />
  );
}

