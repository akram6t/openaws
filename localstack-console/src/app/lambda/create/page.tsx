"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAws, useAwsQuery, useConnection, accountIdOf } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, Input, Select, Textarea, useToast } from "@/components/ui";
import { Checkbox, Expandable, FormField, FormPage, RadioGroup, Section, TagEditor, Tiles } from "@/components/form";
import { BASIC_EXECUTION_POLICY, BLUEPRINTS, LAMBDA_TRUST_POLICY, POLICY_TEMPLATES, RUNTIME_GROUPS, templateFor } from "@/lib/lambdaTemplates";

type Mode = "scratch" | "blueprint" | "image";
type RoleMode = "new" | "existing" | "template";
const NAME_RE = /^[a-zA-Z0-9-_]{1,64}$/;

export default function CreateFunctionPage() {
  return <Suspense><CreateFunction /></Suspense>;
}

function CreateFunction() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const { headers, active } = useConnection();
  const account = accountIdOf(active);
  const functions = useAwsQuery<any[]>("lambda", "ListFunctions", {}, { select: (d) => d.Functions ?? [] });
  const roles = useAwsQuery<any[]>("iam", "ListRoles", {}, { select: (d) => (d.Roles ?? []).filter((r: any) => JSON.stringify(r.AssumeRolePolicyDocument ?? "").includes("lambda")) });
  const layers = useAwsQuery<any[]>("lambda", "ListLayers", {}, { select: (d) => d.Layers ?? [] });

  const [mode, setMode] = useState<Mode>((params.get("mode") as Mode) || "scratch");
  const [bp, setBp] = useState(BLUEPRINTS[0].id);
  const blueprint = BLUEPRINTS.find((b) => b.id === bp)!;
  const [name, setName] = useState("");
  const [runtime, setRuntime] = useState("nodejs22.x");
  const [arch, setArch] = useState<"x86_64" | "arm64">("x86_64");
  const [imageUri, setImageUri] = useState("");
  const [roleMode, setRoleMode] = useState<RoleMode>("new");
  const [roleArn, setRoleArn] = useState("");
  const [newRoleName, setNewRoleName] = useState("");
  const [templates, setTemplates] = useState<string[]>([]);
  const [code, setCode] = useState(blueprint.code);
  const [memory, setMemory] = useState("128");
  const [timeout, setTimeoutS] = useState("3");
  const [ephemeral, setEphemeral] = useState("512");
  const [description, setDescription] = useState("");
  const [fnUrl, setFnUrl] = useState(false);
  const [urlAuth, setUrlAuth] = useState<"NONE" | "AWS_IAM">("NONE");
  const [cors, setCors] = useState(false);
  const [useTags, setUseTags] = useState(false);
  const [tags, setTags] = useState<{ Key: string; Value: string }[]>([]);
  const [layerArns, setLayerArns] = useState<string[]>([]);
  const [env, setEnv] = useState<{ Key: string; Value: string }[]>([]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");

  const exists = (functions.data ?? []).some((f) => f.FunctionName === name);
  const nameErr = !name ? "Function name is required." : !NAME_RE.test(name) ? "Use 1 to 64 letters, numbers, hyphens or underscores." : exists ? "A function with this name already exists." : "";
  const roleErr = roleMode === "existing" && !roleArn ? "Choose an existing role." : roleMode === "template" && !newRoleName ? "Enter a role name." : "";
  const imageErr = mode === "image" && !imageUri ? "Enter a container image URI." : "";
  const effRuntime = mode === "blueprint" ? blueprint.runtime : runtime;
  const autoRoleName = useMemo(() => `${name || "my-function"}-role-${Math.random().toString(36).slice(2, 10)}`, [name]);

  const submit = async () => {
    setTouched(true);
    if (nameErr || roleErr || imageErr) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    setBusy(true);
    try {
      // 1. Execution role
      let role = roleArn;
      if (roleMode !== "existing") {
        const rn = roleMode === "new" ? autoRoleName : newRoleName;
        setProgress(`Creating role ${rn}`);
        const r = await aws("iam", "CreateRole", { RoleName: rn, Path: "/service-role/", AssumeRolePolicyDocument: JSON.stringify(LAMBDA_TRUST_POLICY), Description: `Execution role for Lambda function ${name}` });
        role = r.Role.Arn;
        const statements = [...BASIC_EXECUTION_POLICY.Statement, ...POLICY_TEMPLATES.filter((p) => templates.includes(p.id)).map((p) => p.statement)];
        await aws("iam", "PutRolePolicy", { RoleName: rn, PolicyName: `AWSLambdaBasicExecutionRole-${name}`, PolicyDocument: JSON.stringify({ Version: "2012-10-17", Statement: statements }) });
      }
      // 2. Function
      setProgress("Creating function");
      const fd = new FormData();
      const t = mode === "blueprint" ? blueprint : { ...templateFor(runtime), code };
      fd.set("name", name); fd.set("role", role); fd.set("memory", memory); fd.set("timeout", mode === "blueprint" ? String(blueprint.timeout ?? timeout) : timeout);
      fd.set("architecture", arch); fd.set("description", description); fd.set("ephemeral", ephemeral);
      if (mode === "image") fd.set("imageUri", imageUri);
      else { fd.set("runtime", effRuntime); fd.set("handler", t.handler); fd.set("filename", t.filename); fd.set("code", mode === "blueprint" ? blueprint.code : code); }
      fd.set("env", JSON.stringify(Object.fromEntries(env.filter((e) => e.Key).map((e) => [e.Key, e.Value]))));
      if (useTags) fd.set("tags", JSON.stringify(Object.fromEntries(tags.filter((x) => x.Key).map((x) => [x.Key, x.Value]))));
      if (layerArns.length) fd.set("layers", JSON.stringify(layerArns));
      const res = await fetch("/api/lambda/create", { method: "POST", headers, body: fd });
      const b = await res.json();
      if (!res.ok) throw Object.assign(new Error(b.error?.message), { name: b.error?.name });
      // 3. Function URL
      if (fnUrl) {
        setProgress("Creating function URL");
        await aws("lambda", "CreateFunctionUrlConfig", { FunctionName: name, AuthType: urlAuth, ...(cors ? { Cors: { AllowOrigins: ["*"], AllowMethods: ["*"], AllowHeaders: ["*"] } } : {}) });
        if (urlAuth === "NONE") await aws("lambda", "AddPermission", { FunctionName: name, StatementId: "FunctionURLAllowPublicAccess", Action: "lambda:InvokeFunctionUrl", Principal: "*", FunctionUrlAuthType: "NONE" }).catch(() => {});
      }
      toast.success(`Successfully created the function ${name}. You can now change its code and configuration.`);
      router.push(`/lambda/${encodeURIComponent(name)}${mode === "blueprint" && blueprint.trigger ? "?tab=config&section=triggers" : ""}`);
    } catch (e) { toast.error(e); setBusy(false); setProgress(""); }
  };

  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Lambda", href: "/lambda" }, { label: "Functions", href: "/lambda" }, { label: "Create function" }]} />
      <FormPage title="Create function" description="Choose one of the following options to create your function."
        actions={<><Button variant="link" onClick={() => router.push("/lambda")}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>{busy ? progress || "Creating" : "Create function"}</Button></>}>
        <Tiles<Mode> cols={3} value={mode} onChange={(m) => { setMode(m); if (m === "blueprint") setCode(blueprint.code); }} items={[
          { value: "scratch", label: "Author from scratch", description: "Start with a simple Hello World example." },
          { value: "blueprint", label: "Use a blueprint", description: "Build a Lambda application from sample code and configuration presets for common use cases." },
          { value: "image", label: "Container image", description: "Select a container image to deploy for your function." },
        ]} />

        {mode === "blueprint" && (
          <Section title="Blueprints" description="A blueprint is sample code you can change after the function is created.">
            <div className="grid gap-3 md:grid-cols-2">
              {BLUEPRINTS.map((b) => (
                <button type="button" key={b.id} onClick={() => { setBp(b.id); setCode(b.code); }}
                  className={`rounded-xl border-2 p-3 text-left ${bp === b.id ? "border-[#0972d3] bg-[#f2f8fd]" : "border-slate-300 hover:border-slate-400"}`}>
                  <div className="text-sm font-bold">{b.title}</div>
                  <div className="mt-0.5 text-xs text-slate-600">{b.description}</div>
                  <div className="mt-2 text-xs text-slate-500">{RUNTIME_GROUPS.flatMap((g) => g.runtimes).find((r) => r.value === b.runtime)?.label}{b.trigger && ` · trigger: ${b.trigger}`}</div>
                </button>
              ))}
            </div>
          </Section>
        )}

        <Section title="Basic information">
          <FormField label="Function name" description="Enter a name that describes the purpose of your function." constraint="Function name must be 1 to 64 characters, must be unique to the Region, and can't include spaces. Valid characters are a-z, A-Z, 0-9, hyphens (-), and underscores (_)." error={touched ? nameErr : ""}>
            <Input value={name} placeholder="myFunctionName" onChange={(e) => setName(e.target.value)} autoFocus />
          </FormField>
          {mode === "image" ? (
            <FormField label="Container image URI" description="The location of the container image to use for your function." constraint="Requires a valid image URI, for example 123456789012.dkr.ecr.us-east-1.amazonaws.com/my-repo:latest. LocalStack pulls the image with your Docker daemon." error={touched ? imageErr : ""}>
              <Input value={imageUri} placeholder="public.ecr.aws/lambda/nodejs:22" onChange={(e) => setImageUri(e.target.value)} />
            </FormField>
          ) : mode === "scratch" ? (
            <FormField label="Runtime" description="Choose the language to use to write your function. Note that the console code editor supports only Node.js, Python, and Ruby.">
              <select className="w-full rounded-md border border-slate-400 bg-white px-2.5 py-1.5 text-sm" value={runtime} onChange={(e) => { setRuntime(e.target.value); setCode(templateFor(e.target.value).code); }}>
                {RUNTIME_GROUPS.map((g) => <optgroup key={g.label} label={g.label}>{g.runtimes.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</optgroup>)}
              </select>
            </FormField>
          ) : (
            <FormField label="Runtime"><div className="text-sm">{RUNTIME_GROUPS.flatMap((g) => g.runtimes).find((r) => r.value === blueprint.runtime)?.label}</div></FormField>
          )}
          <FormField label="Architecture" description="Choose the instruction set architecture you want for your function code.">
            <RadioGroup value={arch} onChange={setArch} items={[{ value: "x86_64", label: "x86_64" }, { value: "arm64", label: "arm64" }]} />
          </FormField>
        </Section>

        <Expandable title="Permissions" defaultOpen>
          <p className="text-sm text-slate-600">By default, Lambda will create an execution role with permissions to upload logs to Amazon CloudWatch Logs. You can customize this default role later when adding triggers.</p>
          <FormField label="Execution role" description="Choose a role that defines the permissions of your function.">
            <RadioGroup<RoleMode> value={roleMode} onChange={setRoleMode} items={[
              { value: "new", label: "Create a new role with basic Lambda permissions" },
              { value: "existing", label: "Use an existing role" },
              { value: "template", label: "Create a new role from AWS policy templates" },
            ]} />
          </FormField>
          {roleMode === "new" && <Alert type="info">Lambda will create an execution role named <b>{autoRoleName}</b>, with permission to upload logs to Amazon CloudWatch Logs.</Alert>}
          {roleMode === "existing" && (
            <FormField label="Existing role" description="Roles that Lambda can assume (trust policy names lambda.amazonaws.com)." error={touched ? roleErr : ""}>
              <Select value={roleArn} onChange={(e) => setRoleArn(e.target.value)} options={[{ value: "", label: roles.loading ? "Loading roles" : "Choose an existing role" }, ...(roles.data ?? []).map((r) => ({ value: r.Arn, label: r.RoleName })), { value: `arn:aws:iam::${account}:role/lambda-role`, label: "lambda-role (not created yet; LocalStack doesn't check)" }]} />
            </FormField>
          )}
          {roleMode === "template" && (
            <>
              <FormField label="Role name" constraint="Maximum 64 characters. Use alphanumeric and '+=,.@-_' characters." error={touched ? roleErr : ""}>
                <Input value={newRoleName} placeholder="myRoleName" onChange={(e) => setNewRoleName(e.target.value)} />
              </FormField>
              <FormField label="Policy templates" optional description="Choose one or more policy templates. Basic CloudWatch Logs permissions are always included.">
                <div className="space-y-2">{POLICY_TEMPLATES.map((p) => <Checkbox key={p.id} checked={templates.includes(p.id)} onChange={(v) => setTemplates(v ? [...templates, p.id] : templates.filter((x) => x !== p.id))} label={p.label} />)}</div>
              </FormField>
            </>
          )}
          <p className="text-xs text-slate-500">LocalStack Community records the role but does not enforce its policies.</p>
        </Expandable>

        {mode === "scratch" && /^(nodejs|python|ruby)/.test(runtime) && (
          <Expandable title="Function code">
            <FormField label={templateFor(runtime).filename} description="You can edit and redeploy this code later from the function's Code tab.">
              <Textarea mono value={code} onChange={(e) => setCode(e.target.value)} className="min-h-[220px]" />
            </FormField>
          </Expandable>
        )}
        {mode === "blueprint" && (
          <Expandable title={`Lambda function code (${blueprint.filename})`}>
            <Textarea mono value={code} onChange={(e) => setCode(e.target.value)} className="min-h-[220px]" />
          </Expandable>
        )}

        <Expandable title="Advanced settings">
          <Checkbox checked={fnUrl} onChange={setFnUrl} label="Enable function URL" description="Assign HTTP(S) endpoints to your Lambda function." />
          {fnUrl && (
            <div className="space-y-3 pl-6">
              <FormField label="Auth type">
                <RadioGroup value={urlAuth} onChange={setUrlAuth} items={[
                  { value: "AWS_IAM", label: "AWS_IAM", description: "Only authenticated IAM users and roles can make requests to your function URL." },
                  { value: "NONE", label: "NONE", description: "Lambda won't perform IAM authentication on requests to your function URL. The URL endpoint will be public." },
                ]} />
              </FormField>
              <Checkbox checked={cors} onChange={setCors} label="Configure cross-origin resource sharing (CORS)" description="Allow all origins, methods and headers." />
            </div>
          )}
          <Checkbox checked={useTags} onChange={setUseTags} label="Enable tags" description="A tag is a label that you assign to an AWS resource." />
          {useTags && <div className="pl-6"><TagEditor value={tags} onChange={setTags} /></div>}
          <FormField label="Environment variables" optional description="Key-value pairs available to your code at runtime.">
            <TagEditor value={env} onChange={setEnv} />
          </FormField>
          <div className="grid gap-4 md:grid-cols-3">
            <FormField label="Memory" constraint="128 MB to 10,240 MB"><Input type="number" min={128} max={10240} value={memory} onChange={(e) => setMemory(e.target.value)} /></FormField>
            <FormField label="Timeout (seconds)" constraint="1 to 900"><Input type="number" min={1} max={900} value={timeout} onChange={(e) => setTimeoutS(e.target.value)} /></FormField>
            <FormField label="Ephemeral storage" constraint="512 MB to 10,240 MB"><Input type="number" min={512} max={10240} value={ephemeral} onChange={(e) => setEphemeral(e.target.value)} /></FormField>
          </div>
          <FormField label="Description" optional><Input value={description} onChange={(e) => setDescription(e.target.value)} /></FormField>
          {mode !== "image" && (
            <FormField label="Layers" optional description="Latest version of each layer in this Region.">
              {(layers.data ?? []).length === 0 ? <div className="text-sm text-slate-500">No layers yet.</div> : (
                <div className="space-y-2">{(layers.data ?? []).map((l) => {
                  const arn = l.LatestMatchingVersion?.LayerVersionArn;
                  return <Checkbox key={arn} checked={layerArns.includes(arn)} onChange={(v) => setLayerArns(v ? [...layerArns, arn] : layerArns.filter((x) => x !== arn))} label={`${l.LayerName} (version ${l.LatestMatchingVersion?.Version})`} description={(l.LatestMatchingVersion?.CompatibleRuntimes ?? []).join(", ")} />;
                })}</div>
              )}
            </FormField>
          )}
        </Expandable>
      </FormPage>
    </div>
  );
}
