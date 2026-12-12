"use client";
import { useState } from "react";
import { accountIdOf, Profile, useConnection } from "@/lib/connection";
import { REGIONS } from "@/lib/services";
import { Alert, Badge, Button, ConfirmDelete, DataTable, Field, Input, Modal, PageHeader, Select, useToast } from "@/components/ui";
import { uid } from "@/lib/util";

const COLORS = ["#ff9900", "#0972d3", "#1d8102", "#d13212", "#8c4fff", "#e07941", "#00a1c9", "#5f6b7a"];

export default function AccountsPage() {
  const { profiles, active, setActive, saveProfile, deleteProfile, headers } = useConnection();
  const toast = useToast();
  const [edit, setEdit] = useState<Profile | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [del, setDel] = useState(false);
  const [testing, setTesting] = useState(false);
  const selected = profiles.find((p) => p.id === sel[0]);

  const test = async (p: Profile) => {
    setTesting(true);
    try {
      const r = await fetch("/api/aws", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers, "x-ls-endpoint": p.endpoint, "x-ls-region": p.region, "x-ls-access-key": p.accessKeyId, "x-ls-secret-key": p.secretAccessKey },
        body: JSON.stringify({ service: "sts", operation: "GetCallerIdentity", input: {} }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message);
      toast.success(`Connected as ${b.data.Arn}`);
    } catch (e) {
      toast.error(e);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Accounts & connections"
        description="LocalStack isolates resources per account: the 12-digit access key ID you sign requests with becomes the account ID. Each profile below is a separate account, endpoint and default region."
      />
      <Alert type="info" title="How multi-account works in LocalStack">
        Use access key <code>test</code> for the default account <code>000000000000</code>, or any 12-digit number (e.g. <code>111111111111</code>) to work in a different, fully isolated account. Regions are isolated too.
      </Alert>
      <DataTable
        title="Profiles"
        rows={profiles}
        rowKey={(p) => p.id}
        selected={sel}
        onSelect={setSel}
        actions={
          <>
            <Button disabled={!selected} onClick={() => selected && setActive(selected.id)}>Switch to</Button>
            <Button disabled={!selected} onClick={() => selected && test(selected)} loading={testing}>Test connection</Button>
            <Button disabled={!selected} onClick={() => setEdit(selected!)}>Edit</Button>
            <Button disabled={!selected || profiles.length < 2} onClick={() => setDel(true)}>Delete</Button>
            <Button variant="primary" onClick={() => setEdit({ id: uid(), name: "", endpoint: active.endpoint, region: "us-east-1", accessKeyId: "", secretAccessKey: "test", color: COLORS[profiles.length % COLORS.length] })}>Add account</Button>
          </>
        }
        columns={[
          { key: "name", header: "Name", render: (p) => <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />{p.name}{p.id === active.id && <Badge tone="green">active</Badge>}</span> },
          { key: "account", header: "Account ID", render: (p) => <span className="font-mono">{accountIdOf(p)}</span> },
          { key: "accessKeyId", header: "Access key" },
          { key: "region", header: "Default region" },
          { key: "endpoint", header: "Endpoint" },
        ]}
      />
      <ProfileModal key={edit?.id ?? "none"} profile={edit} onClose={() => setEdit(null)} onSave={(p) => { saveProfile(p); setEdit(null); toast.success(`Saved ${p.name}`); }} />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete profile" resource={selected?.name ?? ""} onConfirm={() => { deleteProfile(selected!.id); setSel([]); }}>
        <p className="text-sm text-slate-600">This only removes the saved profile from this console. Resources in LocalStack are not touched.</p>
      </ConfirmDelete>
    </div>
  );
}

function ProfileModal({ profile, onClose, onSave }: { profile: Profile | null; onClose: () => void; onSave: (p: Profile) => void }) {
  const [p, setP] = useState<Profile | null>(profile);
  if (!profile || !p) return null;
  const set = (k: keyof Profile, v: string) => setP({ ...p, [k]: v });
  const valid = p.name && p.endpoint && p.accessKeyId && p.secretAccessKey;
  return (
    <Modal open onClose={onClose} title={profile.name ? `Edit ${profile.name}` : "Add account"} footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!valid} onClick={() => onSave(p)}>Save</Button></>}>
      <Field label="Display name"><Input value={p.name} onChange={(e) => set("name", e.target.value)} placeholder="Staging (111111111111)" /></Field>
      <Field label="LocalStack endpoint" hint="URL of the LocalStack gateway as seen from the console server."><Input value={p.endpoint} onChange={(e) => set("endpoint", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Access key ID" hint="'test' or a 12-digit account ID"><Input value={p.accessKeyId} onChange={(e) => set("accessKeyId", e.target.value)} placeholder="111111111111" /></Field>
        <Field label="Secret access key" hint="Any value works in LocalStack"><Input value={p.secretAccessKey} onChange={(e) => set("secretAccessKey", e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Default region"><Select value={p.region} onChange={(e) => set("region", e.target.value)} options={REGIONS} /></Field>
        <Field label="Color">
          <div className="flex gap-2 pt-1">{COLORS.map((c) => <button key={c} onClick={() => set("color", c)} className="h-7 w-7 rounded-full border-2" style={{ background: c, borderColor: p.color === c ? "#0f1b2a" : "transparent" }} />)}</div>
        </Field>
      </div>
      <p className="text-xs text-slate-500">Account ID for this profile: <b className="font-mono">{accountIdOf(p)}</b></p>
    </Modal>
  );
}
