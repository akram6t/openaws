"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Breadcrumbs, Input, Select, Textarea, useToast } from "@/components/ui";
import { FormField, ReviewList, Section, TagEditor, Wizard } from "@/components/form";
import { POLICY_TEMPLATES, PolicyEditor, policyHref } from "@/components/iam";
import { pretty, tryJson } from "@/lib/util";

export default function CreatePolicyPage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [doc, setDoc] = useState(pretty({ Version: "2012-10-17", Statement: [{ Sid: "Statement1", Effect: "Allow", Action: [], Resource: [] }] }));
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [path, setPath] = useState("/");
  const [tags, setTags] = useState<{ Key: string; Value: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const parsed = tryJson(doc);
  const actions = parsed.ok ? ([] as string[]).concat(...([] as unknown[]).concat((parsed.value as { Statement: unknown }).Statement ?? []).map((s: unknown) => ([] as string[]).concat((s as { Action?: string | string[] }).Action ?? []))) : [];
  const services = Array.from(new Set(actions.map((a) => (a === "*" ? "All services" : a.split(":")[0]))));
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Policies", href: "/iam/policies" }, { label: "Create policy" }]} />
      <Wizard steps={[{ title: "Specify permissions" }, { title: "Review and create" }]} step={step} onStep={setStep} onCancel={() => router.push("/iam/policies")} busy={busy} canNext={parsed.ok} submitLabel="Create policy"
        onSubmit={async () => {
          if (!name) return toast.error(new Error("Enter a policy name."));
          setBusy(true);
          try {
            const r = await aws("iam", "CreatePolicy", { PolicyName: name, Description: desc || undefined, Path: path || "/", PolicyDocument: JSON.stringify(JSON.parse(doc)), Tags: tags.filter((t) => t.Key).length ? tags.filter((t) => t.Key) : undefined });
            toast.success(`Policy ${name} created.`); router.push(policyHref(r.Policy.Arn));
          } catch (e) { toast.error(e); setBusy(false); }
        }}>
        {step === 0 && (
          <Section title="Policy editor" description="Add permissions by writing a JSON policy. Start from a template if it helps.">
            <FormField label="Template" optional><Select value="" onChange={(e) => e.target.value && setDoc(pretty(POLICY_TEMPLATES[e.target.value]))} options={[{ value: "", label: "Choose a template" }, ...Object.keys(POLICY_TEMPLATES)]} /></FormField>
            <PolicyEditor value={doc} onChange={setDoc} minHeight={360} />
          </Section>
        )}
        {step === 1 && (
          <>
            <Section title="Policy details">
              <FormField label="Policy name" constraint="Maximum 128 characters. Use alphanumeric and '+=,.@-_' characters."><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></FormField>
              <FormField label="Description" optional><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} className="!min-h-[60px]" /></FormField>
              <FormField label="Path" optional><Input value={path} onChange={(e) => setPath(e.target.value)} /></FormField>
            </Section>
            <Section title="Permissions defined in this policy"><ReviewList items={[{ label: "Services", value: services.join(", ") || "None" }, { label: "Actions", value: `${actions.length}` }]} /></Section>
            <Section title="Tags" optional><TagEditor value={tags} onChange={setTags} /></Section>
          </>
        )}
      </Wizard>
    </div>
  );
}
