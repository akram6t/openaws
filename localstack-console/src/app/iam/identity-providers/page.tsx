"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useAws } from "@/lib/connection";
import { Breadcrumbs, Button, DataTable, Field, Input, Modal, PageHeader, Textarea, useToast } from "@/components/ui";
import { RadioGroup } from "@/components/form";
import { fmtDate } from "@/lib/util";

export default function IdentityProvidersPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ type: "OIDC" as "OIDC" | "SAML", url: "https://token.actions.githubusercontent.com", audience: "sts.amazonaws.com", thumb: "6938fd4d98bab03faadb97b34396831e3780aea1", name: "", metadata: "" });
  const load = useCallback(async () => {
    const [o, s] = await Promise.all([aws("iam", "ListOpenIDConnectProviders", {}).catch(() => ({})), aws("iam", "ListSAMLProviders", {}).catch(() => ({}))]);
    const oidc = await Promise.all((o.OpenIDConnectProviderList ?? []).map(async (p: any) => { const d = await aws("iam", "GetOpenIDConnectProvider", { OpenIDConnectProviderArn: p.Arn }).catch(() => ({})); return { Arn: p.Arn, type: "OpenID Connect", name: d.Url ?? p.Arn.split("/").slice(1).join("/"), created: d.CreateDate, audiences: (d.ClientIDList ?? []).join(", ") }; }));
    setRows([...oidc, ...(s.SAMLProviderList ?? []).map((p: any) => ({ Arn: p.Arn, type: "SAML", name: p.Arn.split("/").pop(), created: p.CreateDate, audiences: "-" }))]);
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Identity providers" }]} />
      <PageHeader title="Identity providers" description="Use an identity provider to manage identities outside AWS and give them permissions through a role (Web identity in Create role)." />
      <DataTable title={`Identity providers (${rows?.length ?? 0})`} rows={rows} rowKey={(r) => r.Arn} selected={sel} onSelect={setSel} onRefresh={load}
        actions={<><Button disabled={!sel.length} onClick={async () => { const r = rows!.find((x) => x.Arn === sel[0]); try { await aws("iam", r.type === "SAML" ? "DeleteSAMLProvider" : "DeleteOpenIDConnectProvider", r.type === "SAML" ? { SAMLProviderArn: r.Arn } : { OpenIDConnectProviderArn: r.Arn }); setSel([]); load(); } catch (e) { toast.error(e); } }}>Delete</Button><Button variant="primary" onClick={() => setOpen(true)}>Add provider</Button></>}
        columns={[{ key: "name", header: "Provider" }, { key: "type", header: "Type" }, { key: "audiences", header: "Audiences" }, { key: "created", header: "Creation time", render: (r) => fmtDate(r.created) }, { key: "Arn", header: "ARN" }]} />
      <Modal open={open} onClose={() => setOpen(false)} size="lg" title="Add an identity provider" footer={<><Button variant="link" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" onClick={async () => {
        try {
          if (f.type === "OIDC") await aws("iam", "CreateOpenIDConnectProvider", { Url: f.url, ClientIDList: [f.audience], ThumbprintList: [f.thumb] });
          else await aws("iam", "CreateSAMLProvider", { Name: f.name, SAMLMetadataDocument: f.metadata });
          toast.success("Provider added"); setOpen(false); load();
        } catch (e) { toast.error(e); }
      }}>Add provider</Button></>}>
        <RadioGroup value={f.type} onChange={(type) => setF({ ...f, type })} items={[{ value: "OIDC", label: "OpenID Connect", description: "GitHub Actions, Google, Auth0, Kubernetes service accounts" }, { value: "SAML", label: "SAML", description: "Okta, Entra ID, ADFS" }]} />
        {f.type === "OIDC" ? <>
          <Field label="Provider URL"><Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
          <Field label="Audience"><Input value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })} /></Field>
          <Field label="Thumbprint" hint="40 hex characters"><Input value={f.thumb} onChange={(e) => setF({ ...f, thumb: e.target.value })} /></Field>
        </> : <>
          <Field label="Provider name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Metadata document (XML)"><Textarea value={f.metadata} onChange={(e) => setF({ ...f, metadata: e.target.value })} /></Field>
        </>}
      </Modal>
    </div>
  );
}
