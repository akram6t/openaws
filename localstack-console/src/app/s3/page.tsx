"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAws, useAwsQuery, useConnection } from "@/lib/connection";
import { REGIONS } from "@/lib/services";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, Field, Input, Modal, PageHeader, Select, Toggle, useToast, Alert } from "@/components/ui";
import { fmtDate } from "@/lib/util";

interface Bucket { Name: string; CreationDate?: string; BucketRegion?: string }

export default function S3Page() {
  const aws = useAws();
  const toast = useToast();
  const { active } = useConnection();
  const q = useAwsQuery<Bucket[]>("s3", "ListBuckets", {}, { select: (d) => d.Buckets ?? [] });
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const router = useRouter();
  const [del, setDel] = useState(false);
  const [empty, setEmpty] = useState(false);

  const emptyBucket = async (Bucket: string) => {
    // remove all versions + delete markers, then plain objects
    for (let i = 0; i < 50; i++) {
      const v = await aws("s3", "ListObjectVersions", { Bucket }).catch(() => null);
      const objs = [...(v?.Versions ?? []), ...(v?.DeleteMarkers ?? [])].map((o: { Key: string; VersionId?: string }) => ({ Key: o.Key, VersionId: o.VersionId }));
      if (!objs.length) break;
      await aws("s3", "DeleteObjects", { Bucket, Delete: { Objects: objs.slice(0, 1000), Quiet: true } });
    }
    for (let i = 0; i < 50; i++) {
      const l = await aws("s3", "ListObjectsV2", { Bucket });
      if (!l.Contents?.length) break;
      await aws("s3", "DeleteObjects", { Bucket, Delete: { Objects: l.Contents.map((o: { Key: string }) => ({ Key: o.Key })), Quiet: true } });
    }
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon S3", href: "/s3" }, { label: "Buckets" }]} />
      <PageHeader title="Amazon S3" description="Store and retrieve any amount of data from anywhere." />
      <AccountSnapshot count={q.data?.length} region={active.region} />
      <DataTable
        title="General purpose buckets"
        rows={q.data}
        loading={q.loading}
        error={q.error}
        onRefresh={q.refresh}
        rowKey={(b) => b.Name}
        selected={sel}
        onSelect={setSel}
        actions={
          <>
            <Button disabled={!sel.length} onClick={() => { navigator.clipboard.writeText(`arn:aws:s3:::${sel[0]}`); toast.success("ARN copied"); }}>Copy ARN</Button>
            <Button disabled={!sel.length} onClick={() => setEmpty(true)}>Empty</Button>
            <Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button>
            <Button variant="primary" onClick={() => router.push("/s3/create")}>Create bucket</Button>
          </>
        }
        emptyTitle="No buckets"
        emptyAction={<Button onClick={() => router.push("/s3/create")}>Create bucket</Button>}
        filterPlaceholder="Find buckets by name"
        columns={[
          { key: "Name", header: "Name", render: (b) => <Link className="text-[#0972d3] hover:underline" href={`/s3/${encodeURIComponent(b.Name)}`}>{b.Name}</Link> },
          { key: "BucketRegion", header: "AWS Region", render: (b) => b.BucketRegion ?? active.region },
          { key: "access", header: "IAM Access Analyzer", render: (b) => <Link className="text-[#0972d3] hover:underline" href={`/s3/${encodeURIComponent(b.Name)}?tab=permissions`}>View analyzer for {b.BucketRegion ?? active.region}</Link> },
          { key: "CreationDate", header: "Creation date", render: (b) => fmtDate(b.CreationDate) },
        ]}
      />
      <CreateBucket open={create} onClose={() => setCreate(false)} onDone={q.refresh} />
      <ConfirmDelete open={empty} onClose={() => setEmpty(false)} title="Empty bucket" word="permanently delete" resource={`All objects in ${sel[0]}`} onConfirm={async () => {
        try { await emptyBucket(sel[0]); toast.success(`Emptied ${sel[0]}`); } catch (e) { toast.error(e); }
      }} />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete bucket" word={sel[0]} resource={sel[0] ?? ""} onConfirm={async () => {
        try {
          await emptyBucket(sel[0]);
          await aws("s3", "DeleteBucket", { Bucket: sel[0] });
          toast.success(`Deleted bucket ${sel[0]}`);
          setSel([]);
          q.refresh();
        } catch (e) { toast.error(e); }
      }}>
        <Alert type="info">The bucket will be emptied first (all objects and versions).</Alert>
      </ConfirmDelete>
    </div>
  );
}

function AccountSnapshot({ count, region }: { count?: number; region: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">Account snapshot</h2>
        <Link href="/resources" className="text-sm text-[#0972d3] hover:underline">View Resource Explorer</Link>
      </div>
      <p className="text-xs text-slate-600">Storage usage and activity across the buckets in this account.</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-3">
        <div><div className="text-sm text-slate-600">General purpose buckets</div><div className="text-3xl font-light text-[#0972d3]">{count ?? "-"}</div></div>
        <div><div className="text-sm text-slate-600">Region</div><div className="text-xl font-light text-slate-900">{region}</div></div>
        <div><div className="text-sm text-slate-600">Account Block Public Access</div><Link href="/s3/settings" className="text-sm text-[#0972d3] hover:underline">Edit settings</Link></div>
      </div>
    </div>
  );
}

function CreateBucket({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const { active } = useConnection();
  const [name, setName] = useState("");
  const [region, setRegion] = useState(active.region);
  const [versioning, setVersioning] = useState(false);
  const [lock, setLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const valid = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(name);
  const submit = async () => {
    setBusy(true);
    try {
      await aws("s3", "CreateBucket", {
        Bucket: name,
        ObjectLockEnabledForBucket: lock || undefined,
        ...(region !== "us-east-1" ? { CreateBucketConfiguration: { LocationConstraint: region } } : {}),
      });
      if (versioning) await aws("s3", "PutBucketVersioning", { Bucket: name, VersioningConfiguration: { Status: "Enabled" } });
      toast.success(`Created bucket ${name}`);
      onDone();
      onClose();
      setName("");
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Create bucket" footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit} loading={busy} disabled={!valid}>Create bucket</Button></>}>
      <Field label="Bucket name" hint="3-63 chars: lowercase letters, numbers, dots and hyphens." error={name && !valid ? "Invalid bucket name" : undefined}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="my-bucket" autoFocus />
      </Field>
      <Field label="AWS Region"><Select value={region} onChange={(e) => setRegion(e.target.value)} options={REGIONS} /></Field>
      <Toggle checked={versioning} onChange={setVersioning} label="Enable bucket versioning" />
      <div><Toggle checked={lock} onChange={setLock} label="Enable Object Lock" /></div>
    </Modal>
  );
}

