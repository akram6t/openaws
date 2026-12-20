"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAws, useConnection, accountIdOf } from "@/lib/connection";
import { Breadcrumbs, Input, Select, Textarea, useToast } from "@/components/ui";
import { Checkbox, FormField, RadioGroup, ReviewList, Section, TagEditor, Tiles, Wizard } from "@/components/form";
import { PolicyEditor, PolicyPicker } from "@/components/iam";
import { TRUSTED_SERVICES, trustPolicy } from "@/lib/iam";
import { tryJson } from "@/lib/util";

type Kind = "service" | "account" | "web" | "custom";

export default function CreateRolePage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const { active } = useConnection();
  const me = accountIdOf(active);
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<Kind>("service");
  const [service, setService] = useState("lambda.amazonaws.com");
  const [acctMode, setAcctMode] = useState<"this" | "other">("this");
  const [account, setAccount] = useState("");
  const [externalId, setExternalId] = useState("");
  const [useExt, setUseExt] = useState(false);
  const [mfa, setMfa] = useState(false);
  const [providers, setProviders] = useState<string[]>([]);
  const [provider, setProvider] = useState("");
  const [audience, setAudience] = useState("sts.amazonaws.com");
  const [custom, setCustom] = useState(JSON.stringify({ Version: "2012-10-17", Statement: [{ Sid: "Statement1", Effect: "Allow", Principal: {}, Action: "sts:AssumeRole" }] }, null, 2));
  const [policies, setPolicies] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [maxSession, setMaxSession] = useState("3600");
  const [tags, setTags] = useState<{ Key: string; Value: string }[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { aws("iam", "ListOpenIDConnectProviders", {}).then((d) => setProviders((d.OpenIDConnectProviderList ?? []).map((p: any) => p.Arn))).catch(() => {}); }, [aws]);
  const trust = trustPolicy(kind, { service, account: acctMode === "this" ? me : account, externalId: useExt ? externalId : "", mfa, provider, audience, custom });
  const step0ok = kind === "custom" ? tryJson(custom).ok : kind === "account" ? acctMode === "this" || /^\d{12}$/.test(account) : kind === "web" ? !!provider : !!service;
  const nameErr = !name ? "Enter a role name." : !/^[\w+=,.@-]{1,64}$/.test(name) ? "Up to 64 characters: letters, numbers and + = , . @ _ -" : "";
  const submit = async () => {
    if (nameErr) return;
    setBusy(true);
    try {
      await aws("iam", "CreateRole", { RoleName: name, Description: desc || undefined, AssumeRolePolicyDocument: JSON.stringify(JSON.parse(trust)), MaxSessionDuration: +maxSession, Tags: tags.filter((t) => t.Key).length ? tags.filter((t) => t.Key) : undefined });
      for (const arn of policies) await aws("iam", "AttachRolePolicy", { RoleName: name, PolicyArn: arn });
      toast.success(`Role ${name} created.`);
      router.push(`/iam/roles/${encodeURIComponent(name)}`);
    } catch (e) { toast.error(e); setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Roles", href: "/iam/roles" }, { label: "Create role" }]} />
      <Wizard steps={[{ title: "Select trusted entity" }, { title: "Add permissions" }, { title: "Name, review, and create" }]} step={step} onStep={setStep} onCancel={() => router.push("/iam/roles")} onSubmit={submit} submitLabel="Create role" busy={busy} canNext={step !== 0 || step0ok}>
        {step === 0 && (
          <>
            <Section title="Trusted entity type">
              <Tiles cols={2} value={kind} onChange={setKind} items={[
                { value: "service", label: "AWS service", description: "Allow AWS services like EC2, Lambda, or others to perform actions in this account." },
                { value: "account", label: "AWS account", description: "Allow entities in other AWS accounts belonging to you or a 3rd party to perform actions in this account." },
                { value: "web", label: "Web identity", description: "Allows users federated by the specified external web identity provider to assume this role." },
                { value: "custom", label: "Custom trust policy", description: "Create a custom trust policy to enable others to perform actions in this account." },
              ]} />
            </Section>
            {kind === "service" && (
              <Section title="Use case" description="Allow an AWS service like EC2, Lambda, or others to perform actions in this account.">
                <FormField label="Service or use case"><Select value={service} onChange={(e) => setService(e.target.value)} options={TRUSTED_SERVICES} /></FormField>
              </Section>
            )}
            {kind === "account" && (
              <Section title="An AWS account">
                <RadioGroup value={acctMode} onChange={setAcctMode} items={[{ value: "this", label: `This account (${me})` }, { value: "other", label: "Another AWS account" }]} />
                {acctMode === "other" && <FormField label="Account ID" constraint="12 digits"><Input value={account} onChange={(e) => setAccount(e.target.value)} /></FormField>}
                <Checkbox checked={useExt} onChange={setUseExt} label="Require external ID" description="Best practice when a third party will assume this role." />
                {useExt && <div className="pl-6"><Input value={externalId} onChange={(e) => setExternalId(e.target.value)} placeholder="External ID" /></div>}
                <Checkbox checked={mfa} onChange={setMfa} label="Require MFA" />
              </Section>
            )}
            {kind === "web" && (
              <Section title="Web identity">
                <FormField label="Identity provider" description={providers.length ? undefined : "No OpenID Connect providers yet. Add one under Identity providers."}>
                  <Select value={provider} onChange={(e) => setProvider(e.target.value)} options={[{ value: "", label: "Choose an identity provider" }, ...providers]} />
                </FormField>
                <FormField label="Audience"><Input value={audience} onChange={(e) => setAudience(e.target.value)} /></FormField>
              </Section>
            )}
            {kind === "custom" ? (
              <Section title="Custom trust policy"><PolicyEditor value={custom} onChange={setCustom} /></Section>
            ) : (
              <Section title="Trust policy preview"><Textarea readOnly value={trust} className="!min-h-[160px]" /></Section>
            )}
          </>
        )}
        {step === 1 && <PolicyPicker selected={policies} onChange={setPolicies} />}
        {step === 2 && (
          <>
            <Section title="Role details">
              <FormField label="Role name" constraint="Maximum 64 characters. Use alphanumeric and '+=,.@-_' characters." error={name ? nameErr : ""}><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></FormField>
              <FormField label="Description" optional><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} className="!min-h-[60px]" /></FormField>
              <FormField label="Maximum session duration"><Select value={maxSession} onChange={(e) => setMaxSession(e.target.value)} options={[{ value: "3600", label: "1 hour" }, { value: "7200", label: "2 hours" }, { value: "14400", label: "4 hours" }, { value: "28800", label: "8 hours" }, { value: "43200", label: "12 hours" }]} /></FormField>
            </Section>
            <Section title="Step 1: Select trusted entities"><Textarea readOnly value={trust} className="!min-h-[140px]" /></Section>
            <Section title="Step 2: Add permissions"><ReviewList items={[{ label: "Policies", value: policies.map((a) => a.split("/").pop()).join(", ") || "None" }]} /></Section>
            <Section title="Step 3: Add tags" optional><TagEditor value={tags} onChange={setTags} /></Section>
          </>
        )}
      </Wizard>
    </div>
  );
}
