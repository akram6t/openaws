"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { paginate, useAws } from "@/lib/connection";
import { Breadcrumbs, Button, Container, DataTable, Field, Input, JsonView, KeyValue, Modal, PageHeader, Select, StatusText, Tabs, Textarea, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

export default function KmsPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [f, setF] = useState({ alias: "", desc: "", spec: "SYMMETRIC_DEFAULT", usage: "ENCRYPT_DECRYPT" });
  const [detail, setDetail] = useState<any>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const keys = await paginate(aws, "kms", "ListKeys", {}, "Keys", "Marker", "NextMarker");
      const aliases = await paginate(aws, "kms", "ListAliases", {}, "Aliases", "Marker", "NextMarker");
      setRows(await Promise.all(keys.map(async (k: any) => {
        const d = await aws("kms", "DescribeKey", { KeyId: k.KeyId }).catch(() => ({ KeyMetadata: {} }));
        return { ...d.KeyMetadata, KeyId: k.KeyId, aliases: aliases.filter((a: any) => a.TargetKeyId === k.KeyId).map((a: any) => a.AliasName) };
      })));
      setError(null);
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  const selected = rows?.find((r) => r.KeyId === sel[0]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "KMS", href: "/kms" }, { label: "Customer managed keys" }]} />
      <PageHeader title="Key Management Service" />
      <DataTable title="Keys" rows={rows} loading={loading} error={error} onRefresh={load} rowKey={(k) => k.KeyId} selected={sel} onSelect={setSel}
        actions={<>
          <Button disabled={!selected} onClick={async () => { try { await aws("kms", selected.KeyState === "Enabled" ? "DisableKey" : "EnableKey", { KeyId: sel[0] }); load(); } catch (e) { toast.error(e); } }}>{selected?.KeyState === "Enabled" ? "Disable" : "Enable"}</Button>
          <Button disabled={!selected || selected.KeyState === "PendingDeletion"} onClick={async () => { if (!confirm("Schedule this key for deletion in 7 days?")) return; try { await aws("kms", "ScheduleKeyDeletion", { KeyId: sel[0], PendingWindowInDays: 7 }); load(); } catch (e) { toast.error(e); } }}>Schedule deletion</Button>
          <Button disabled={selected?.KeyState !== "PendingDeletion"} onClick={async () => { try { await aws("kms", "CancelKeyDeletion", { KeyId: sel[0] }); await aws("kms", "EnableKey", { KeyId: sel[0] }); load(); } catch (e) { toast.error(e); } }}>Cancel deletion</Button>
          <Button variant="primary" onClick={() => setCreate(true)}>Create key</Button>
        </>}
        columns={[
          { key: "aliases", header: "Aliases", render: (k) => k.aliases.join(", ") || "-" },
          { key: "KeyId", header: "Key ID", render: (k) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(k); }}>{k.KeyId}</button> },
          { key: "KeyState", header: "Status", render: (k) => <StatusText status={k.KeyState} /> },
          { key: "KeySpec", header: "Key spec" },
          { key: "KeyUsage", header: "Usage" },
          { key: "KeyManager", header: "Managed by" },
          { key: "CreationDate", header: "Created", render: (k) => fmtDate(k.CreationDate) },
        ]} />
      <Modal open={create} onClose={() => setCreate(false)} title="Create key" footer={<><Button variant="link" onClick={() => setCreate(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try {
          const k = await aws("kms", "CreateKey", { Description: f.desc || undefined, KeySpec: f.spec, KeyUsage: f.usage });
          if (f.alias) await aws("kms", "CreateAlias", { AliasName: f.alias.startsWith("alias/") ? f.alias : `alias/${f.alias}`, TargetKeyId: k.KeyMetadata.KeyId });
          toast.success("Key created"); setCreate(false); load();
        } catch (e) { toast.error(e); }
      }}>Create key</Button></>}>
        <Field label="Alias"><Input value={f.alias} onChange={(e) => setF({ ...f, alias: e.target.value })} placeholder="alias/my-key" /></Field>
        <Field label="Description"><Input value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Key spec"><Select value={f.spec} onChange={(e) => setF({ ...f, spec: e.target.value, usage: e.target.value.startsWith("HMAC") ? "GENERATE_VERIFY_MAC" : e.target.value.startsWith("ECC") ? "SIGN_VERIFY" : f.usage })} options={["SYMMETRIC_DEFAULT", "RSA_2048", "RSA_3072", "RSA_4096", "ECC_NIST_P256", "ECC_NIST_P384", "HMAC_256"]} /></Field>
          <Field label="Key usage"><Select value={f.usage} onChange={(e) => setF({ ...f, usage: e.target.value })} options={["ENCRYPT_DECRYPT", "SIGN_VERIFY", "GENERATE_VERIFY_MAC"]} /></Field>
        </div>
      </Modal>
      {detail && <KeyDetail k={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function KeyDetail({ k, onClose }: { k: any; onClose: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [tab, setTab] = useState("crypto");
  const [plain, setPlain] = useState("Hello KMS");
  const [cipher, setCipher] = useState("");
  const [out, setOut] = useState("");
  const [policy, setPolicy] = useState<any>(null);
  const [rot, setRot] = useState<boolean | null>(null);
  useEffect(() => {
    aws("kms", "GetKeyPolicy", { KeyId: k.KeyId, PolicyName: "default" }).then((d) => setPolicy(JSON.parse(d.Policy))).catch(() => {});
    aws("kms", "GetKeyRotationStatus", { KeyId: k.KeyId }).then((d) => setRot(d.KeyRotationEnabled)).catch(() => {});
  }, [aws, k.KeyId]);
  return (
    <Modal open onClose={onClose} title={k.aliases[0] ?? k.KeyId} size="xl">
      <KeyValue items={[{ label: "ARN", value: k.Arn, copy: k.Arn }, { label: "Spec", value: k.KeySpec }, { label: "Usage", value: k.KeyUsage }, { label: "Description", value: k.Description || "-" }, { label: "Automatic rotation", value: rot == null ? "-" : rot ? "Enabled" : "Disabled" }]} />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "crypto", label: "Encrypt / decrypt" }, { id: "policy", label: "Key policy" }, { id: "raw", label: "Metadata" }]} />
      {tab === "crypto" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Container title="Encrypt" actions={<Button variant="primary" onClick={async () => { try { const d = await aws("kms", "Encrypt", { KeyId: k.KeyId, Plaintext: { $text: plain } }); setCipher(d.CiphertextBlob?.$binary ?? btoa(d.CiphertextBlob?.$text ?? "")); } catch (e) { toast.error(e); } }}>Encrypt</Button>}>
            <Textarea value={plain} onChange={(e) => setPlain(e.target.value)} className="!min-h-[100px]" />
            <Field label="Ciphertext (base64)"><Textarea value={cipher} onChange={(e) => setCipher(e.target.value)} className="!min-h-[100px]" /></Field>
          </Container>
          <Container title="Decrypt" actions={<Button variant="primary" disabled={!cipher} onClick={async () => { try { const d = await aws("kms", "Decrypt", { CiphertextBlob: { $binary: cipher } }); setOut(d.Plaintext?.$text ?? JSON.stringify(d.Plaintext)); } catch (e) { toast.error(e); } }}>Decrypt ciphertext</Button>}>
            <p className="text-sm text-slate-600">Decrypts the ciphertext on the left.</p>
            <Field label="Plaintext"><JsonView value={out || "-"} /></Field>
            <Button onClick={async () => { try { await aws("kms", rot ? "DisableKeyRotation" : "EnableKeyRotation", { KeyId: k.KeyId }); setRot(!rot); } catch (e) { toast.error(e); } }}>{rot ? "Disable" : "Enable"} automatic rotation</Button>
          </Container>
        </div>
      )}
      {tab === "policy" && <JsonView value={policy ?? {}} />}
      {tab === "raw" && <JsonView value={k} />}
    </Modal>
  );
}
