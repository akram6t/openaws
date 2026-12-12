"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { accountIdOf, useAws, useAwsQuery, useConnection } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, Input, Modal, PageHeader, Select, useToast } from "@/components/ui";
import { Checkbox, FormField, RadioGroup } from "@/components/form";

export default function AccessPointsPage() {
  const aws = useAws();
  const toast = useToast();
  const { active } = useConnection();
  const AccountId = accountIdOf(active);
  const q = useAwsQuery<any[]>("s3control", "ListAccessPoints", { AccountId }, { select: (d) => d.AccessPointList ?? [] });
  const buckets = useAwsQuery<any[]>("s3", "ListBuckets", {}, { select: (d) => d.Buckets ?? [] });
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState(false);
  const [name, setName] = useState("");
  const [bucket, setBucket] = useState("");
  const [origin, setOrigin] = useState<"Internet" | "VPC">("Internet");
  const [vpc, setVpc] = useState("");
  const [blockAll, setBlockAll] = useState(true);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      await aws("s3control", "CreateAccessPoint", {
        AccountId, Name: name, Bucket: bucket,
        ...(origin === "VPC" ? { VpcConfiguration: { VpcId: vpc } } : {}),
        PublicAccessBlockConfiguration: { BlockPublicAcls: blockAll, IgnorePublicAcls: blockAll, BlockPublicPolicy: blockAll, RestrictPublicBuckets: blockAll },
      });
      toast.success(`Created access point ${name}`);
      setOpen(false); setName(""); q.refresh();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon S3", href: "/s3" }, { label: "Access Points" }]} />
      <PageHeader title="Access Points" description="Named network endpoints attached to buckets that you can use to perform S3 object operations." />
      <DataTable title="Access Points" rows={q.data} loading={q.loading} error={q.error} onRefresh={q.refresh} rowKey={(a) => a.Name} selected={sel} onSelect={setSel}
        filterPlaceholder="Find access points by name"
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => setOpen(true)}>Create access point</Button></>}
        columns={[
          { key: "Name", header: "Access point name" },
          { key: "Bucket", header: "Bucket" },
          { key: "NetworkOrigin", header: "Network origin" },
          { key: "AccessPointArn", header: "Access point ARN" },
        ]} />
      <Modal open={open} onClose={() => setOpen(false)} title="Create access point" size="lg"
        footer={<><Button variant="link" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" loading={busy} disabled={!name || !bucket || (origin === "VPC" && !vpc)} onClick={create}>Create access point</Button></>}>
        <div className="space-y-4">
          <FormField label="Access point name" constraint="3-50 characters, lowercase letters, numbers and hyphens."><Input value={name} onChange={(e) => setName(e.target.value)} /></FormField>
          <FormField label="Bucket name"><Select value={bucket} onChange={(e) => setBucket(e.target.value)} options={[{ value: "", label: "Choose a bucket" }, ...(buckets.data ?? []).map((b) => b.Name)]} /></FormField>
          <FormField label="Network origin"><RadioGroup value={origin} onChange={setOrigin} items={[{ value: "Internet", label: "Internet" }, { value: "VPC", label: "Virtual private cloud (VPC)" }]} /></FormField>
          {origin === "VPC" && <FormField label="VPC ID"><Input value={vpc} onChange={(e) => setVpc(e.target.value)} placeholder="vpc-..." /></FormField>}
          <Checkbox checked={blockAll} onChange={setBlockAll} label={<b>Block all public access</b>} />
        </div>
      </Modal>
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete access point" word={sel[0]} resource={sel[0] ?? ""} onConfirm={async () => {
        try { await aws("s3control", "DeleteAccessPoint", { AccountId, Name: sel[0] }); toast.success(`Deleted ${sel[0]}`); setSel([]); q.refresh(); } catch (e) { toast.error(e); }
      }} />
    </div>
  );
}
