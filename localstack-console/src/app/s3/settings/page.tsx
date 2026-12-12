"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { accountIdOf, useAws, useConnection } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, ErrorAlert, Input, Spinner, useToast } from "@/components/ui";
import { Checkbox, Section } from "@/components/form";

const KEYS = ["BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets"] as const;
type Cfg = Record<(typeof KEYS)[number], boolean>;
const LABELS: Record<(typeof KEYS)[number], string> = {
  BlockPublicAcls: "Block public access to buckets and objects granted through new access control lists (ACLs)",
  IgnorePublicAcls: "Block public access to buckets and objects granted through any access control lists (ACLs)",
  BlockPublicPolicy: "Block public access to buckets and objects granted through new public bucket or access point policies",
  RestrictPublicBuckets: "Block public and cross-account access to buckets and objects through any public bucket or access point policies",
};

export default function AccountBpaPage() {
  const aws = useAws();
  const toast = useToast();
  const { active, ready } = useConnection();
  const AccountId = accountIdOf(active);
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [draft, setDraft] = useState<Cfg | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setErr(null);
    try {
      const d = await aws("s3control", "GetPublicAccessBlock", { AccountId });
      setCfg({ ...{ BlockPublicAcls: false, IgnorePublicAcls: false, BlockPublicPolicy: false, RestrictPublicBuckets: false }, ...d.PublicAccessBlockConfiguration });
    } catch (e: any) {
      if (/NoSuchPublicAccessBlockConfiguration|not found/i.test(e?.name + e?.message)) setCfg({ BlockPublicAcls: false, IgnorePublicAcls: false, BlockPublicPolicy: false, RestrictPublicBuckets: false });
      else setErr(e);
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready) load(); }, [ready, AccountId]);

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await aws("s3control", "PutPublicAccessBlock", { AccountId, PublicAccessBlockConfiguration: draft });
      toast.success("Successfully edited Block Public Access settings for this account.");
      setEditing(false); setConfirm(""); await load();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  const view = editing ? draft : cfg;
  const all = view ? KEYS.every((k) => view[k]) : false;
  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <Breadcrumbs items={[{ label: "Amazon S3", href: "/s3" }, { label: "Block Public Access settings for this account" }]} />
      <h1 className="text-[28px] font-bold text-slate-900">{editing ? "Edit Block Public Access settings for this account" : "Block Public Access settings for this account"}</h1>
      {err && <ErrorAlert error={err} onRetry={load} />}
      {!view && !err && <Spinner label="Loading settings" />}
      {view && (
        <Section title="Block Public Access settings for this account" description={<>Account <span className="font-mono">{AccountId}</span>. These settings apply account-wide for all current and future buckets and access points.</>}>
          {!editing && <div className="flex justify-end"><Button onClick={() => { setDraft(cfg); setEditing(true); }}>Edit</Button></div>}
          <Checkbox disabled={!editing} checked={all} indeterminate={!all && KEYS.some((k) => view[k])} onChange={(v) => setDraft(Object.fromEntries(KEYS.map((k) => [k, v])) as Cfg)} label={<b>Block <i>all</i> public access</b>} description={all ? "On" : "Off"} />
          <div className="ml-6 space-y-3 border-l-2 border-slate-200 pl-4">
            {KEYS.map((k) => <Checkbox key={k} disabled={!editing} checked={view[k]} onChange={(v) => setDraft({ ...(draft as Cfg), [k]: v })} label={LABELS[k]} description={view[k] ? "On" : "Off"} />)}
          </div>
          {editing && (
            <>
              <Alert type="warning">Updating the Block Public Access settings for this account affects all buckets in it. To confirm, enter <b>confirm</b>.</Alert>
              <Input className="max-w-xs" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="confirm" />
              <div className="flex justify-end gap-2">
                <Button variant="link" onClick={() => { setEditing(false); setConfirm(""); }}>Cancel</Button>
                <Button variant="primary" disabled={confirm !== "confirm"} loading={busy} onClick={save}>Save changes</Button>
              </div>
            </>
          )}
        </Section>
      )}
    </div>
  );
}
