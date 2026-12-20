"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
// AWS-style SQS queue form, shared by "Create queue" and "Edit queue".
import { useEffect, useMemo, useState } from "react";
import { useAws, useConnection, accountIdOf } from "@/lib/connection";
import { Alert, Button, Input, Select, Textarea } from "@/components/ui";
import { Checkbox, Expandable, FormField, FormPage, RadioGroup, Section, TagEditor, Tiles } from "@/components/form";
import { pretty, tryJson } from "@/lib/util";

const UNITS = { seconds: 1, minutes: 60, hours: 3600, days: 86400 } as const;
type Unit = keyof typeof UNITS;
function Duration({ seconds, onChange, units = ["seconds", "minutes", "hours", "days"] }: { seconds: number; onChange: (s: number) => void; units?: Unit[] }) {
  const best = [...units].reverse().find((u) => seconds % UNITS[u] === 0 && seconds >= UNITS[u]) ?? units[0];
  const [unit, setUnit] = useState<Unit>(best);
  return (
    <div className="grid grid-cols-[1fr_140px] gap-2">
      <Input type="number" min={0} value={Math.round((seconds / UNITS[unit]) * 1000) / 1000} onChange={(e) => onChange(Math.round(+e.target.value * UNITS[unit]))} />
      <Select value={unit} onChange={(e) => setUnit(e.target.value as Unit)} options={units.map((u) => ({ value: u, label: u.charAt(0).toUpperCase() + u.slice(1) }))} />
    </div>
  );
}

export interface QueueFormValue { url?: string; attrs?: Record<string, string>; tags?: Record<string, string> }

export function QueueForm({ initial, onCancel, onDone }: { initial?: QueueFormValue; onCancel: () => void; onDone: (url: string) => void }) {
  const aws = useAws();
  const { active } = useConnection();
  const account = accountIdOf(active);
  const editing = !!initial?.url;
  const a = initial?.attrs ?? {};
  const [queues, setQueues] = useState<{ arn: string; name: string; fifo: boolean }[]>([]);
  const [keys, setKeys] = useState<any[]>([]);
  const [fifo, setFifo] = useState(a.FifoQueue === "true");
  const [name, setName] = useState(initial?.url?.split("/").pop() ?? "");
  const [visibility, setVisibility] = useState(+(a.VisibilityTimeout ?? 30));
  const [retention, setRetention] = useState(+(a.MessageRetentionPeriod ?? 345600));
  const [delay, setDelay] = useState(+(a.DelaySeconds ?? 0));
  const [maxSize, setMaxSize] = useState(Math.round(+(a.MaximumMessageSize ?? 262144) / 1024));
  const [wait, setWait] = useState(+(a.ReceiveMessageWaitTimeSeconds ?? 0));
  const [cbd, setCbd] = useState(a.ContentBasedDeduplication === "true");
  const [highTp, setHighTp] = useState(a.FifoThroughputLimit === "perMessageGroupId");
  const [enc, setEnc] = useState<"off" | "sqs" | "kms">(a.KmsMasterKeyId ? "kms" : a.SqsManagedSseEnabled === "false" ? "off" : "sqs");
  const [kmsKey, setKmsKey] = useState(a.KmsMasterKeyId ?? "alias/aws/sqs");
  const [reuse, setReuse] = useState(+(a.KmsDataKeyReusePeriodSeconds ?? 300));
  const [policyMode, setPolicyMode] = useState<"basic" | "advanced">(a.Policy ? "advanced" : "basic");
  const [senders, setSenders] = useState<"owner" | "specified">("owner");
  const [senderIds, setSenderIds] = useState("");
  const [receivers, setReceivers] = useState<"owner" | "specified">("owner");
  const [receiverIds, setReceiverIds] = useState("");
  const [advanced, setAdvanced] = useState(a.Policy ? pretty(JSON.parse(a.Policy)) : "");
  const rp = a.RedrivePolicy ? JSON.parse(a.RedrivePolicy) : null;
  const [dlqOn, setDlqOn] = useState(!!rp);
  const [dlq, setDlq] = useState(rp?.deadLetterTargetArn ?? "");
  const [maxReceives, setMaxReceives] = useState(String(rp?.maxReceiveCount ?? 3));
  const rap = a.RedriveAllowPolicy ? JSON.parse(a.RedriveAllowPolicy) : null;
  const [allowOn, setAllowOn] = useState(!!rap);
  const [allow, setAllow] = useState<"allowAll" | "byQueue" | "denyAll">(rap?.redrivePermission ?? "allowAll");
  const [allowSources, setAllowSources] = useState<string[]>(rap?.sourceQueueArns ?? []);
  const [tags, setTags] = useState(Object.entries(initial?.tags ?? {}).map(([Key, Value]) => ({ Key, Value })));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);

  useEffect(() => {
    (async () => {
      const l = await aws("sqs", "ListQueues", {}).catch(() => ({}));
      setQueues(await Promise.all((l.QueueUrls ?? []).map(async (u: string) => { const x = await aws("sqs", "GetQueueAttributes", { QueueUrl: u, AttributeNames: ["QueueArn", "FifoQueue"] }).catch(() => ({ Attributes: {} })); return { arn: x.Attributes.QueueArn, name: u.split("/").pop()!, fifo: x.Attributes.FifoQueue === "true" }; })));
      aws("kms", "ListAliases", {}).then((d) => setKeys((d.Aliases ?? []).filter((k: any) => k.TargetKeyId || k.AliasName === "alias/aws/sqs"))).catch(() => {});
    })();
  }, [aws]);

  const fullName = fifo && !name.endsWith(".fifo") ? `${name}.fifo` : name;
  const arn = `arn:aws:sqs:${active.region}:${account}:${fullName}`;
  const basicPolicy = useMemo(() => {
    const principal = (mode: string, ids: string) => (mode === "owner" ? { AWS: `arn:aws:iam::${account}:root` } : { AWS: ids.split(/[\s,]+/).filter(Boolean).map((x) => (/^\d{12}$/.test(x) ? `arn:aws:iam::${x}:root` : x)) });
    return pretty({ Version: "2012-10-17", Id: "__default_policy_ID", Statement: [
      { Sid: "__owner_statement", Effect: "Allow", Principal: { AWS: `arn:aws:iam::${account}:root` }, Action: ["SQS:*"], Resource: arn },
      ...(senders === "specified" ? [{ Sid: "__sender_statement", Effect: "Allow", Principal: principal(senders, senderIds), Action: ["SQS:SendMessage"], Resource: arn }] : []),
      ...(receivers === "specified" ? [{ Sid: "__receiver_statement", Effect: "Allow", Principal: principal(receivers, receiverIds), Action: ["SQS:ChangeMessageVisibility", "SQS:DeleteMessage", "SQS:ReceiveMessage"], Resource: arn }] : []),
    ] });
  }, [account, arn, senders, senderIds, receivers, receiverIds]);

  const nameErr = !name ? "Enter a queue name." : !/^[a-zA-Z0-9_-]{1,80}$/.test(name.replace(/\.fifo$/, "")) ? "Up to 80 characters: alphanumeric, hyphens (-) and underscores (_)." : (!editing && queues.some((q) => q.name === fullName)) ? "A queue with this name already exists." : "";
  const rangeErr = visibility > 43200 ? "Visibility timeout must be 0 seconds to 12 hours." : retention < 60 || retention > 1209600 ? "Retention period must be 1 minute to 14 days." : delay > 900 ? "Delivery delay must be 0 seconds to 15 minutes." : maxSize < 1 || maxSize > 256 ? "Maximum message size must be 1 KB to 256 KB." : wait > 20 ? "Receive message wait time must be 0 to 20 seconds." : "";
  const policyText = policyMode === "basic" ? basicPolicy : advanced;
  const policyErr = policyMode === "advanced" && advanced && !tryJson(advanced).ok ? "The access policy must be valid JSON." : "";

  const submit = async () => {
    setTouched(true);
    if (nameErr || rangeErr || policyErr || (dlqOn && !dlq)) return;
    setBusy(true); setErr(null);
    const attrs: Record<string, string> = {
      VisibilityTimeout: String(visibility), MessageRetentionPeriod: String(retention), DelaySeconds: String(delay),
      MaximumMessageSize: String(maxSize * 1024), ReceiveMessageWaitTimeSeconds: String(wait),
      ...(enc === "kms" ? { KmsMasterKeyId: kmsKey, KmsDataKeyReusePeriodSeconds: String(reuse) } : { SqsManagedSseEnabled: String(enc === "sqs") }),
      ...(policyText ? { Policy: JSON.stringify(JSON.parse(policyText)) } : {}),
      RedrivePolicy: dlqOn ? JSON.stringify({ deadLetterTargetArn: dlq, maxReceiveCount: +maxReceives }) : "",
      ...(allowOn ? { RedriveAllowPolicy: JSON.stringify({ redrivePermission: allow, ...(allow === "byQueue" ? { sourceQueueArns: allowSources } : {}) }) } : {}),
    };
    if (fifo) Object.assign(attrs, { ContentBasedDeduplication: String(cbd), ...(highTp ? { DeduplicationScope: "messageGroup", FifoThroughputLimit: "perMessageGroupId" } : { DeduplicationScope: "queue", FifoThroughputLimit: "perQueue" }) });
    try {
      let url = initial?.url;
      if (editing) {
        if (!dlqOn && !a.RedrivePolicy) delete attrs.RedrivePolicy;
        await aws("sqs", "SetQueueAttributes", { QueueUrl: url, Attributes: attrs });
        const removed = Object.keys(initial?.tags ?? {}).filter((k) => !tags.some((t) => t.Key === k));
        if (removed.length) await aws("sqs", "UntagQueue", { QueueUrl: url, TagKeys: removed });
      } else {
        if (!dlqOn) delete attrs.RedrivePolicy;
        if (fifo) attrs.FifoQueue = "true";
        url = (await aws("sqs", "CreateQueue", { QueueName: fullName, Attributes: attrs })).QueueUrl;
      }
      const keep = tags.filter((t) => t.Key);
      if (keep.length) await aws("sqs", "TagQueue", { QueueUrl: url, Tags: Object.fromEntries(keep.map((t) => [t.Key, t.Value])) });
      onDone(url!);
    } catch (e) { setErr(e); setBusy(false); window.scrollTo({ top: 0, behavior: "smooth" }); }
  };

  return (
    <FormPage title={editing ? `Edit ${name}` : "Create queue"} actions={<><Button variant="link" onClick={onCancel}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>{editing ? "Save" : "Create queue"}</Button></>}>
      {err && <Alert type="error" title={err.name}>{err.message}</Alert>}
      <Section title="Details">
        <FormField label="Type" description="Choose the queue type for your application or cloud infrastructure.">
          {editing ? <div className="text-sm">{fifo ? "FIFO" : "Standard"} (can&apos;t be changed after creation)</div> : (
            <Tiles value={fifo ? "fifo" : "standard"} onChange={(v) => setFifo(v === "fifo")} items={[
              { value: "standard", label: "Standard", description: "At-least-once delivery, message ordering isn't preserved. At-least once delivery, best-effort ordering." },
              { value: "fifo", label: "FIFO", description: "First-in-first-out delivery, message ordering is preserved. Exactly-once processing." },
            ]} />
          )}
        </FormField>
        <FormField label="Name" constraint={`A queue name is case-sensitive and can have up to 80 characters. You can use alphanumeric characters, hyphens (-), and underscores (_).${fifo ? " A FIFO queue name must end with the .fifo suffix (added for you)." : ""}`} error={touched ? nameErr : ""}>
          {editing ? <div className="text-sm">{name}</div> : <div className="flex items-center gap-1"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter a name" autoFocus />{fifo && !name.endsWith(".fifo") && <span className="text-sm text-slate-500">.fifo</span>}</div>}
        </FormField>
      </Section>

      <Section title="Configuration" description="Set the maximum message size, visibility to other consumers, and message retention.">
        {touched && rangeErr && <Alert type="error">{rangeErr}</Alert>}
        <div className="grid gap-5 md:grid-cols-2">
          <FormField label="Visibility timeout" constraint="Should be between 0 seconds and 12 hours."><Duration seconds={visibility} onChange={setVisibility} units={["seconds", "minutes", "hours"]} /></FormField>
          <FormField label="Message retention period" constraint="Should be between 1 minute and 14 days."><Duration seconds={retention} onChange={setRetention} units={["minutes", "hours", "days"]} /></FormField>
          <FormField label="Delivery delay" constraint="Should be between 0 seconds and 15 minutes."><Duration seconds={delay} onChange={setDelay} units={["seconds", "minutes"]} /></FormField>
          <FormField label="Maximum message size" constraint="Should be between 1 KB and 256 KB."><div className="flex items-center gap-2"><Input type="number" value={maxSize} onChange={(e) => setMaxSize(+e.target.value)} /><span className="text-sm">KB</span></div></FormField>
          <FormField label="Receive message wait time" constraint="Should be between 0 and 20 seconds. Above 0 turns on long polling."><div className="flex items-center gap-2"><Input type="number" value={wait} onChange={(e) => setWait(+e.target.value)} /><span className="text-sm">Seconds</span></div></FormField>
        </div>
        {fifo && (
          <div className="space-y-3 border-t border-slate-200 pt-4">
            <Checkbox checked={cbd} onChange={setCbd} label="Content-based deduplication" description="Use a SHA-256 hash of the message body as the deduplication ID." />
            <Checkbox checked={highTp} onChange={setHighTp} label="Enable high throughput FIFO" description="Deduplication scope: message group; FIFO throughput limit: per message group ID." />
          </div>
        )}
      </Section>

      <Expandable title="Encryption - optional" defaultOpen={editing}>
        <FormField label="Server-side encryption">
          <RadioGroup value={enc} onChange={setEnc} items={[{ value: "off", label: "Disabled" }, { value: "sqs", label: "Amazon SQS key (SSE-SQS)" }, { value: "kms", label: "AWS Key Management Service key (SSE-KMS)" }]} />
        </FormField>
        {enc === "kms" && (
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Customer master key"><Select value={kmsKey} onChange={(e) => setKmsKey(e.target.value)} options={[{ value: "alias/aws/sqs", label: "(Default) alias/aws/sqs" }, ...keys.filter((k) => k.AliasName !== "alias/aws/sqs").map((k) => ({ value: k.AliasName, label: k.AliasName }))]} /></FormField>
            <FormField label="Data key reuse period" constraint="1 minute to 24 hours"><Duration seconds={reuse} onChange={setReuse} units={["minutes", "hours"]} /></FormField>
          </div>
        )}
      </Expandable>

      <Expandable title="Access policy - optional" defaultOpen={editing}>
        <Tiles value={policyMode} onChange={(m) => { if (m === "advanced" && !advanced) setAdvanced(basicPolicy); setPolicyMode(m); }} items={[
          { value: "basic", label: "Basic", description: "Use simple criteria to define a basic access policy." },
          { value: "advanced", label: "Advanced", description: "Use a JSON object to define an advanced access policy." },
        ]} />
        {policyMode === "basic" ? (
          <>
            <FormField label="Define who can send messages to the queue">
              <RadioGroup value={senders} onChange={setSenders} items={[{ value: "owner", label: "Only the queue owner" }, { value: "specified", label: "Only the specified AWS accounts, IAM users and roles" }]} />
              {senders === "specified" && <Input className="mt-2" value={senderIds} onChange={(e) => setSenderIds(e.target.value)} placeholder="Account IDs or ARNs, separated by commas" />}
            </FormField>
            <FormField label="Define who can receive messages from the queue">
              <RadioGroup value={receivers} onChange={setReceivers} items={[{ value: "owner", label: "Only the queue owner" }, { value: "specified", label: "Only the specified AWS accounts, IAM users and roles" }]} />
              {receivers === "specified" && <Input className="mt-2" value={receiverIds} onChange={(e) => setReceiverIds(e.target.value)} placeholder="Account IDs or ARNs, separated by commas" />}
            </FormField>
            <FormField label="JSON (read-only)"><Textarea readOnly value={basicPolicy} className="!min-h-[180px]" /></FormField>
          </>
        ) : (
          <FormField label="Policy JSON" error={policyErr}><Textarea value={advanced} onChange={(e) => setAdvanced(e.target.value)} className="!min-h-[240px]" /></FormField>
        )}
      </Expandable>

      <Expandable title="Redrive allow policy - optional">
        <Checkbox checked={allowOn} onChange={setAllowOn} label="Enabled" description="Identify which source queues can use this queue as their dead-letter queue." />
        {allowOn && (
          <>
            <RadioGroup value={allow} onChange={setAllow} items={[{ value: "allowAll", label: "Allow all", description: "Allow all source queues" }, { value: "byQueue", label: "By queue", description: "Up to 10 source queues" }, { value: "denyAll", label: "Deny all", description: "No source queues allowed" }]} />
            {allow === "byQueue" && <div className="space-y-1">{queues.filter((q) => q.arn !== arn).map((q) => <Checkbox key={q.arn} checked={allowSources.includes(q.arn)} onChange={(v) => setAllowSources(v ? [...allowSources, q.arn] : allowSources.filter((x) => x !== q.arn))} label={q.name} />)}</div>}
          </>
        )}
      </Expandable>

      <Expandable title="Dead-letter queue - optional" defaultOpen={editing && dlqOn}>
        <p className="text-sm text-slate-600">Send undeliverable messages to a dead-letter queue.</p>
        <RadioGroup value={dlqOn ? "on" : "off"} onChange={(v) => setDlqOn(v === "on")} items={[{ value: "off", label: "Disabled" }, { value: "on", label: "Enabled" }]} />
        {dlqOn && (
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Choose queue" constraint={fifo ? "A FIFO queue needs a FIFO dead-letter queue." : "A standard queue needs a standard dead-letter queue."} error={touched && !dlq ? "Choose a dead-letter queue." : ""}>
              <Select value={dlq} onChange={(e) => setDlq(e.target.value)} options={[{ value: "", label: "Choose a queue" }, ...queues.filter((q) => q.fifo === fifo && q.arn !== arn).map((q) => ({ value: q.arn, label: q.name }))]} />
            </FormField>
            <FormField label="Maximum receives" constraint="Should be between 1 and 1000."><Input type="number" min={1} max={1000} value={maxReceives} onChange={(e) => setMaxReceives(e.target.value)} /></FormField>
          </div>
        )}
      </Expandable>

      <Section title="Tags" optional description="A tag is a label assigned to an AWS resource. Use tags to search and filter your resources or track your AWS costs.">
        <TagEditor value={tags} onChange={setTags} />
      </Section>
    </FormPage>
  );
}
