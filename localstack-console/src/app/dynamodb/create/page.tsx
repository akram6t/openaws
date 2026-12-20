"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAws, useAwsQuery } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, Input, Select, useToast } from "@/components/ui";
import { Checkbox, Expandable, FormField, FormPage, RadioGroup, Section, TagEditor, Tiles } from "@/components/form";

type AttrType = "S" | "N" | "B";
interface Gsi { name: string; pk: string; pkType: AttrType; sk: string; skType: AttrType; projection: "ALL" | "KEYS_ONLY" | "INCLUDE"; include: string; kind: "GSI" | "LSI" }
const TYPES = [{ value: "S", label: "String" }, { value: "N", label: "Number" }, { value: "B", label: "Binary" }];
const NAME_RE = /^[a-zA-Z0-9_.-]{3,255}$/;

function KeyInput({ name, type, onName, onType, placeholder }: { name: string; type: AttrType; onName: (v: string) => void; onType: (v: AttrType) => void; placeholder: string }) {
  return (
    <div className="grid grid-cols-[1fr_140px] gap-2">
      <Input value={name} placeholder={placeholder} onChange={(e) => onName(e.target.value)} />
      <Select value={type} onChange={(e) => onType(e.target.value as AttrType)} options={TYPES} />
    </div>
  );
}

export default function CreateTablePage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const tables = useAwsQuery<string[]>("dynamodb", "ListTables", {}, { select: (d) => d.TableNames ?? [] });
  const keys = useAwsQuery<any[]>("kms", "ListAliases", {}, { select: (d) => (d.Aliases ?? []).filter((a: any) => a.TargetKeyId && !a.AliasName.startsWith("alias/aws/")) });

  const [name, setName] = useState("");
  const [pk, setPk] = useState(""); const [pkType, setPkType] = useState<AttrType>("S");
  const [sk, setSk] = useState(""); const [skType, setSkType] = useState<AttrType>("S");
  const [settings, setSettings] = useState<"default" | "custom">("default");
  const [tableClass, setTableClass] = useState<"STANDARD" | "STANDARD_INFREQUENT_ACCESS">("STANDARD");
  const [mode, setMode] = useState<"PAY_PER_REQUEST" | "PROVISIONED">("PAY_PER_REQUEST");
  const [rcu, setRcu] = useState("5"); const [wcu, setWcu] = useState("5");
  const [indexes, setIndexes] = useState<Gsi[]>([]);
  const [enc, setEnc] = useState<"owned" | "managed" | "cmk">("owned");
  const [cmk, setCmk] = useState("");
  const [deletionProtection, setDeletionProtection] = useState(false);
  const [stream, setStream] = useState<"" | "NEW_AND_OLD_IMAGES" | "NEW_IMAGE" | "OLD_IMAGE" | "KEYS_ONLY">("");
  const [ttl, setTtl] = useState("");
  const [pitr, setPitr] = useState(false);
  const [tags, setTags] = useState<{ Key: string; Value: string }[]>([]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  const custom = settings === "custom";
  const nameErr = !name ? "Table name is required." : !NAME_RE.test(name) ? "Use 3 to 255 characters: letters, numbers, underscores, hyphens and periods." : (tables.data ?? []).includes(name) ? "A table with this name already exists." : "";
  const pkErr = !pk ? "Partition key is required." : "";
  const idxErr = indexes.some((i) => !i.name || !i.pk) ? "Each index needs a name and a partition key." : indexes.some((i) => i.kind === "LSI" && !sk) ? "Local secondary indexes need a table sort key." : "";

  const add = (kind: "GSI" | "LSI") => setIndexes([...indexes, { name: "", pk: kind === "LSI" ? pk : "", pkType: kind === "LSI" ? pkType : "S", sk: "", skType: "S", projection: "ALL", include: "", kind }]);
  const upd = (i: number, p: Partial<Gsi>) => setIndexes(indexes.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const submit = async () => {
    setTouched(true);
    if (nameErr || pkErr || idxErr) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    setBusy(true);
    try {
      const attrs: Record<string, AttrType> = { [pk]: pkType };
      if (sk) attrs[sk] = skType;
      const prov = mode === "PROVISIONED" ? { ProvisionedThroughput: { ReadCapacityUnits: +rcu, WriteCapacityUnits: +wcu } } : {};
      const projection = (i: Gsi) => ({ ProjectionType: i.projection, ...(i.projection === "INCLUDE" ? { NonKeyAttributes: i.include.split(",").map((s) => s.trim()).filter(Boolean) } : {}) });
      const schema = (i: Gsi) => [{ AttributeName: i.pk, KeyType: "HASH" }, ...(i.sk ? [{ AttributeName: i.sk, KeyType: "RANGE" }] : [])];
      for (const i of indexes) { attrs[i.pk] = i.pkType; if (i.sk) attrs[i.sk] = i.skType; }
      const gsis = indexes.filter((i) => i.kind === "GSI").map((i) => ({ IndexName: i.name, KeySchema: schema(i), Projection: projection(i), ...prov }));
      const lsis = indexes.filter((i) => i.kind === "LSI").map((i) => ({ IndexName: i.name, KeySchema: [{ AttributeName: pk, KeyType: "HASH" }, { AttributeName: i.sk || sk, KeyType: "RANGE" }], Projection: projection(i) }));
      await aws("dynamodb", "CreateTable", {
        TableName: name,
        AttributeDefinitions: Object.entries(attrs).map(([AttributeName, AttributeType]) => ({ AttributeName, AttributeType })),
        KeySchema: [{ AttributeName: pk, KeyType: "HASH" }, ...(sk ? [{ AttributeName: sk, KeyType: "RANGE" }] : [])],
        BillingMode: mode, ...prov,
        TableClass: custom ? tableClass : undefined,
        GlobalSecondaryIndexes: gsis.length ? gsis : undefined,
        LocalSecondaryIndexes: lsis.length ? lsis : undefined,
        SSESpecification: custom && enc !== "owned" ? { Enabled: true, SSEType: "KMS", ...(enc === "cmk" && cmk ? { KMSMasterKeyId: cmk } : {}) } : undefined,
        DeletionProtectionEnabled: custom ? deletionProtection : undefined,
        StreamSpecification: custom && stream ? { StreamEnabled: true, StreamViewType: stream } : undefined,
        Tags: tags.filter((t) => t.Key).length ? tags.filter((t) => t.Key) : undefined,
      });
      if (custom && (ttl || pitr)) {
        for (let i = 0; i < 30; i++) { const d = await aws("dynamodb", "DescribeTable", { TableName: name }); if (d.Table.TableStatus === "ACTIVE") break; await new Promise((r) => setTimeout(r, 500)); }
        if (ttl) await aws("dynamodb", "UpdateTimeToLive", { TableName: name, TimeToLiveSpecification: { Enabled: true, AttributeName: ttl } });
        if (pitr) await aws("dynamodb", "UpdateContinuousBackups", { TableName: name, PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true } });
      }
      toast.success(`The ${name} table was created successfully.`);
      router.push(`/dynamodb/${encodeURIComponent(name)}`);
    } catch (e) { toast.error(e); setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "DynamoDB", href: "/dynamodb/dashboard" }, { label: "Tables", href: "/dynamodb" }, { label: "Create table" }]} />
      <FormPage title="Create table" actions={<><Button variant="link" onClick={() => router.push("/dynamodb")}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Create table</Button></>}>
        <Section title="Table details" description="DynamoDB is a schemaless database that requires only a table name and a primary key when you create the table.">
          <FormField label="Table name" description="This will be used to identify your table." constraint="Between 3 and 255 characters, containing only letters, numbers, underscores (_), hyphens (-), and periods (.)." error={touched ? nameErr : ""}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter the table name" autoFocus />
          </FormField>
          <FormField label="Partition key" description="The partition key is part of the table's primary key. It is a hash value that is used to retrieve items from your table and allocate data across hosts for scalability and availability." constraint="1 to 255 characters and case sensitive." error={touched ? pkErr : ""}>
            <KeyInput name={pk} type={pkType} onName={setPk} onType={setPkType} placeholder="Enter the partition key name" />
          </FormField>
          <FormField label="Sort key" optional description="You can use a sort key as the second part of a table's primary key. The sort key allows you to sort or search among all items sharing the same partition key.">
            <KeyInput name={sk} type={skType} onName={setSk} onType={setSkType} placeholder="Enter the sort key name" />
          </FormField>
        </Section>

        <Section title="Table settings">
          <Tiles value={settings} onChange={setSettings} items={[
            { value: "default", label: "Default settings", description: "The fastest way to create your table. You can modify most of these settings after your table has been created." },
            { value: "custom", label: "Customize settings", description: "Use these advanced features to make DynamoDB work better for your needs." },
          ]} />
          {!custom && (
            <Alert type="info">Default settings: Standard table class, on-demand capacity, no secondary indexes unless you add them below, encryption with an AWS owned key, deletion protection off.</Alert>
          )}
        </Section>

        {custom && (
          <>
            <Section title="Table class" description="Choose a table class that optimizes for your table's storage and throughput needs.">
              <Tiles value={tableClass} onChange={setTableClass} items={[
                { value: "STANDARD", label: "DynamoDB Standard", description: "The default general-purpose table class. Recommended for the vast majority of tables that store frequently accessed data." },
                { value: "STANDARD_INFREQUENT_ACCESS", label: "DynamoDB Standard-IA", description: "Helps you reduce your DynamoDB total costs for tables that store infrequently accessed data." },
              ]} />
            </Section>
            <Section title="Read/write capacity settings">
              <Tiles value={mode} onChange={setMode} items={[
                { value: "PAY_PER_REQUEST", label: "On-demand", description: "Simplify billing by paying for the actual reads and writes your application performs." },
                { value: "PROVISIONED", label: "Provisioned", description: "Manage and optimize your costs by allocating read/write capacity in advance." },
              ]} />
              {mode === "PROVISIONED" && (
                <div className="grid gap-4 md:grid-cols-2">
                  <FormField label="Read capacity units" constraint="1 to 40,000"><Input type="number" min={1} value={rcu} onChange={(e) => setRcu(e.target.value)} /></FormField>
                  <FormField label="Write capacity units" constraint="1 to 40,000"><Input type="number" min={1} value={wcu} onChange={(e) => setWcu(e.target.value)} /></FormField>
                </div>
              )}
            </Section>
          </>
        )}

        <Section title="Secondary indexes" description="Query the table by other attributes. A global index can use any key; a local index shares the table's partition key and must be created now." optional>
          {indexes.map((i, n) => (
            <div key={n} className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between"><b className="text-sm">{i.kind === "GSI" ? "Global secondary index" : "Local secondary index"}</b><Button onClick={() => setIndexes(indexes.filter((_, j) => j !== n))}>Remove</Button></div>
              <FormField label="Index name"><Input value={i.name} placeholder={i.kind === "GSI" ? "status-index" : "createdAt-index"} onChange={(e) => upd(n, { name: e.target.value })} /></FormField>
              {i.kind === "GSI" ? (
                <>
                  <FormField label="Partition key"><KeyInput name={i.pk} type={i.pkType} onName={(v) => upd(n, { pk: v })} onType={(v) => upd(n, { pkType: v })} placeholder="Attribute name" /></FormField>
                  <FormField label="Sort key" optional><KeyInput name={i.sk} type={i.skType} onName={(v) => upd(n, { sk: v })} onType={(v) => upd(n, { skType: v })} placeholder="Attribute name" /></FormField>
                </>
              ) : (
                <>
                  <FormField label="Partition key"><div className="text-sm">{pk || "(table partition key)"}</div></FormField>
                  <FormField label="Sort key"><KeyInput name={i.sk} type={i.skType} onName={(v) => upd(n, { sk: v, pk: pk })} onType={(v) => upd(n, { skType: v })} placeholder="Attribute name" /></FormField>
                </>
              )}
              <FormField label="Attribute projections">
                <RadioGroup value={i.projection} onChange={(v) => upd(n, { projection: v })} items={[{ value: "ALL", label: "All" }, { value: "KEYS_ONLY", label: "Only keys" }, { value: "INCLUDE", label: "Include", description: "Keys plus the attributes you list" }]} />
              </FormField>
              {i.projection === "INCLUDE" && <FormField label="Projected attributes" constraint="Comma-separated"><Input value={i.include} onChange={(e) => upd(n, { include: e.target.value })} /></FormField>}
            </div>
          ))}
          {touched && idxErr && <div className="text-xs text-red-600">{idxErr}</div>}
          <div className="flex gap-2"><Button onClick={() => add("GSI")}>Create global index</Button><Button disabled={!sk} onClick={() => add("LSI")}>Create local index</Button></div>
        </Section>

        {custom && (
          <>
            <Section title="Encryption at rest" description="All user data stored in DynamoDB is fully encrypted at rest.">
              <Tiles cols={3} value={enc} onChange={setEnc} items={[
                { value: "owned", label: "Owned by Amazon DynamoDB", description: "The AWS KMS key is owned and managed by DynamoDB. No charge." },
                { value: "managed", label: "AWS managed key", description: "Key alias: aws/dynamodb. The key is stored in your account and managed by AWS KMS." },
                { value: "cmk", label: "Stored in your account, and owned and managed by you", description: "A customer managed key in AWS KMS." },
              ]} />
              {enc === "cmk" && <FormField label="KMS key"><Select value={cmk} onChange={(e) => setCmk(e.target.value)} options={[{ value: "", label: "Choose a key" }, ...(keys.data ?? []).map((k) => ({ value: k.TargetKeyId, label: k.AliasName }))]} /></FormField>}
            </Section>
            <Section title="Deletion protection">
              <Checkbox checked={deletionProtection} onChange={setDeletionProtection} label="Turn on deletion protection" description="Protects the table from being deleted unintentionally." />
            </Section>
            <Expandable title="Streams, Time to Live and backups">
              <FormField label="DynamoDB stream" optional description="Capture item-level changes, for example to trigger a Lambda function.">
                <Select value={stream} onChange={(e) => setStream(e.target.value as any)} options={[{ value: "", label: "Off" }, { value: "NEW_AND_OLD_IMAGES", label: "New and old images" }, { value: "NEW_IMAGE", label: "New image" }, { value: "OLD_IMAGE", label: "Old image" }, { value: "KEYS_ONLY", label: "Key attributes only" }]} />
              </FormField>
              <FormField label="Time to Live attribute" optional description="Items expire when this attribute (epoch seconds) is in the past."><Input value={ttl} placeholder="expiresAt" onChange={(e) => setTtl(e.target.value)} /></FormField>
              <Checkbox checked={pitr} onChange={setPitr} label="Turn on point-in-time recovery" />
            </Expandable>
          </>
        )}

        <Section title="Tags" optional description="Tags are pairs of keys and optional values that you can assign to AWS resources.">
          <TagEditor value={tags} onChange={setTags} />
        </Section>
      </FormPage>
    </div>
  );
}
