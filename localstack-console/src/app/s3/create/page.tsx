"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAws, useAwsQuery, useConnection } from "@/lib/connection";
import { REGIONS } from "@/lib/services";
import { Alert, Breadcrumbs, Button, Input, Select, useToast } from "@/components/ui";
import { Checkbox, Expandable, FormField, FormPage, RadioGroup, Section, TagEditor, Tiles } from "@/components/form";

type Ownership = "BucketOwnerEnforced" | "BucketOwnerPreferred" | "ObjectWriter";
type Enc = "AES256" | "aws:kms" | "aws:kms:dsse";

const NAME_RE = /^(?!xn--)(?!sthree-)(?!.*-s3alias$)(?!.*--ol-s3$)[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

export default function CreateBucketPage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const { active } = useConnection();
  const buckets = useAwsQuery<any[]>("s3", "ListBuckets", {}, { select: (d) => d.Buckets ?? [] });
  const keys = useAwsQuery<any[]>("kms", "ListAliases", {}, { select: (d) => (d.Aliases ?? []).filter((a: any) => a.TargetKeyId) });

  const [region, setRegion] = useState(active.region);
  const [name, setName] = useState("");
  const [copyFrom, setCopyFrom] = useState("");
  const [aclMode, setAclMode] = useState<"disabled" | "enabled">("disabled");
  const [ownership, setOwnership] = useState<Ownership>("BucketOwnerEnforced");
  const [bpa, setBpa] = useState({ BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true });
  const [ackPublic, setAckPublic] = useState(false);
  const [versioning, setVersioning] = useState<"Suspended" | "Enabled">("Suspended");
  const [tags, setTags] = useState<{ Key: string; Value: string }[]>([]);
  const [enc, setEnc] = useState<Enc>("AES256");
  const [kmsMode, setKmsMode] = useState<"choose" | "arn">("choose");
  const [kmsKey, setKmsKey] = useState("");
  const [bucketKey, setBucketKey] = useState(true);
  const [objectLock, setObjectLock] = useState(false);
  const [ackLock, setAckLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  const allBlocked = Object.values(bpa).every(Boolean);
  const someBlocked = Object.values(bpa).some(Boolean);
  const exists = (buckets.data ?? []).some((b) => b.Name === name);
  const nameErr = !name ? "Bucket name is required." : !NAME_RE.test(name) || name.includes("..") || /^\d+\.\d+\.\d+\.\d+$/.test(name) ? "Bucket name must follow the naming rules." : exists ? "A bucket with the same name already exists." : "";
  const needsAck = !allBlocked && !ackPublic;
  const lockNeedsAck = objectLock && !ackLock;

  const copySettings = async (src: string) => {
    setCopyFrom(src);
    if (!src) return;
    try {
      const [own, pab, ver, encr, tg, lock] = await Promise.all([
        aws("s3", "GetBucketOwnershipControls", { Bucket: src }).catch(() => null),
        aws("s3", "GetPublicAccessBlock", { Bucket: src }).catch(() => null),
        aws("s3", "GetBucketVersioning", { Bucket: src }).catch(() => null),
        aws("s3", "GetBucketEncryption", { Bucket: src }).catch(() => null),
        aws("s3", "GetBucketTagging", { Bucket: src }).catch(() => null),
        aws("s3", "GetObjectLockConfiguration", { Bucket: src }).catch(() => null),
      ]);
      const o = own?.OwnershipControls?.Rules?.[0]?.ObjectOwnership as Ownership | undefined;
      if (o) { setOwnership(o); setAclMode(o === "BucketOwnerEnforced" ? "disabled" : "enabled"); }
      if (pab?.PublicAccessBlockConfiguration) setBpa({ ...bpa, ...pab.PublicAccessBlockConfiguration });
      setVersioning(ver?.Status === "Enabled" ? "Enabled" : "Suspended");
      const rule = encr?.ServerSideEncryptionConfiguration?.Rules?.[0];
      if (rule) {
        setEnc(rule.ApplyServerSideEncryptionByDefault?.SSEAlgorithm ?? "AES256");
        if (rule.ApplyServerSideEncryptionByDefault?.KMSMasterKeyID) { setKmsMode("arn"); setKmsKey(rule.ApplyServerSideEncryptionByDefault.KMSMasterKeyID); }
        setBucketKey(!!rule.BucketKeyEnabled);
      }
      setTags(tg?.TagSet ?? []);
      setObjectLock(lock?.ObjectLockConfiguration?.ObjectLockEnabled === "Enabled");
      toast.success(`Copied settings from ${src}`);
    } catch (e) { toast.error(e); }
  };

  const submit = async () => {
    setTouched(true);
    if (nameErr || needsAck || lockNeedsAck) return;
    setBusy(true);
    const Bucket = name;
    const warn: string[] = [];
    const step = async (label: string, fn: () => Promise<any>) => { try { await fn(); } catch (e: any) { warn.push(`${label}: ${e?.message ?? e}`); } };
    try {
      await aws("s3", "CreateBucket", {
        Bucket,
        ObjectOwnership: ownership,
        ObjectLockEnabledForBucket: objectLock || undefined,
        ...(region !== "us-east-1" ? { CreateBucketConfiguration: { LocationConstraint: region } } : {}),
      }, { region });
      await step("Block Public Access", () => aws("s3", "PutPublicAccessBlock", { Bucket, PublicAccessBlockConfiguration: bpa }, { region }));
      await step("Object Ownership", () => aws("s3", "PutBucketOwnershipControls", { Bucket, OwnershipControls: { Rules: [{ ObjectOwnership: ownership }] } }, { region }));
      if (versioning === "Enabled" && !objectLock) await step("Versioning", () => aws("s3", "PutBucketVersioning", { Bucket, VersioningConfiguration: { Status: "Enabled" } }, { region }));
      const validTags = tags.filter((t) => t.Key.trim());
      if (validTags.length) await step("Tags", () => aws("s3", "PutBucketTagging", { Bucket, Tagging: { TagSet: validTags } }, { region }));
      await step("Default encryption", () => aws("s3", "PutBucketEncryption", {
        Bucket,
        ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: enc, ...(enc !== "AES256" && kmsKey ? { KMSMasterKeyID: kmsKey } : {}) }, BucketKeyEnabled: enc === "aws:kms" ? bucketKey : undefined }] },
      }, { region }));
      if (warn.length) toast.error(`Bucket created, but some settings failed: ${warn.join("; ")}`);
      else toast.success(`Successfully created bucket "${Bucket}"`);
      router.push(`/s3/${encodeURIComponent(Bucket)}`);
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  const setOne = (k: keyof typeof bpa, v: boolean) => setBpa({ ...bpa, [k]: v });

  return (
    <div>
      <Breadcrumbs items={[{ label: "Amazon S3", href: "/s3" }, { label: "Buckets", href: "/s3" }, { label: "Create bucket" }]} />
      <FormPage
        title="Create bucket"
        description="Buckets are containers for data stored in S3."
        actions={<><Button variant="link" onClick={() => router.push("/s3")}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Create bucket</Button></>}
      >
        <Section title="General configuration">
          <FormField label="AWS Region"><Select value={region} onChange={(e) => setRegion(e.target.value)} options={REGIONS} className="max-w-md" /></FormField>
          <FormField label="Bucket type">
            <Tiles value="general" onChange={() => {}} items={[
              { value: "general", label: "General purpose", description: "Recommended for most use cases and access patterns. General purpose buckets are the original S3 bucket type. They allow a mix of storage classes that redundantly store objects across multiple Availability Zones." },
              { value: "directory", label: "Directory", description: "Recommended for low-latency use cases. Not available on LocalStack.", disabled: true },
            ]} />
          </FormField>
          <FormField label="Bucket name" error={touched ? nameErr : undefined}
            constraint={<>Bucket names must be 3 to 63 characters and unique within the global namespace. Bucket names must also begin and end with a letter or number. Valid characters are a-z, 0-9, periods (.), and hyphens (-).</>}>
            <Input value={name} placeholder="myawsbucket" onChange={(e) => setName(e.target.value.trim())} onBlur={() => setTouched(true)} />
          </FormField>
          <FormField label="Copy settings from existing bucket" optional description="Only the bucket settings in the following configuration are copied.">
            <div className="flex max-w-md gap-2">
              <Select value={copyFrom} onChange={(e) => copySettings(e.target.value)} options={[{ value: "", label: "Choose bucket" }, ...(buckets.data ?? []).map((b) => b.Name)]} />
            </div>
            <div className="text-xs text-slate-500">Format: s3://bucket/prefix</div>
          </FormField>
        </Section>

        <Section title="Object Ownership" description="Control ownership of objects written to this bucket from other AWS accounts and the use of access control lists (ACLs). Object ownership determines who can specify access to objects.">
          <Tiles value={aclMode} onChange={(v) => { setAclMode(v); setOwnership(v === "disabled" ? "BucketOwnerEnforced" : "BucketOwnerPreferred"); }} items={[
            { value: "disabled", label: "ACLs disabled (recommended)", description: "All objects in this bucket are owned by this account. Access to this bucket and its objects is specified using only policies." },
            { value: "enabled", label: "ACLs enabled", description: "Objects in this bucket can be owned by other AWS accounts. Access to this bucket and its objects can be specified using ACLs." },
          ]} />
          {aclMode === "enabled" && (
            <>
              <Alert type="warning">We recommend disabling ACLs, unless you need to control access for each object individually or to have the object writer own the data they upload.</Alert>
              <FormField label="Object Ownership">
                <RadioGroup value={ownership} onChange={setOwnership} items={[
                  { value: "BucketOwnerPreferred", label: "Bucket owner preferred", description: "If new objects written to this bucket specify the bucket-owner-full-control canned ACL, they are owned by the bucket owner. Otherwise, they are owned by the object writer." },
                  { value: "ObjectWriter", label: "Object writer", description: "The object writer remains the object owner." },
                ]} />
              </FormField>
            </>
          )}
          {aclMode === "disabled" && <div className="text-sm"><span className="font-bold">Object Ownership</span><div className="text-slate-700">Bucket owner enforced</div></div>}
        </Section>

        <Section title="Block Public Access settings for this bucket" description="Public access is granted to buckets and objects through access control lists (ACLs), bucket policies, access point policies, or all. In order to ensure that public access to this bucket and its objects is blocked, turn on Block all public access. These settings apply only to this bucket and its access points.">
          <Checkbox checked={allBlocked} indeterminate={someBlocked && !allBlocked}
            onChange={(v) => setBpa({ BlockPublicAcls: v, IgnorePublicAcls: v, BlockPublicPolicy: v, RestrictPublicBuckets: v })}
            label={<b>Block <i>all</i> public access</b>} description="Turning this setting on is the same as turning on all four settings below. Each of the following settings are independent of one another." />
          <div className="ml-6 space-y-3 border-l-2 border-slate-200 pl-4">
            <Checkbox checked={bpa.BlockPublicAcls} onChange={(v) => setOne("BlockPublicAcls", v)} label={<>Block public access to buckets and objects granted through <i>new</i> access control lists (ACLs)</>} description="S3 will block public access permissions applied to newly added buckets or objects, and prevent the creation of new public access ACLs for existing buckets and objects." />
            <Checkbox checked={bpa.IgnorePublicAcls} onChange={(v) => setOne("IgnorePublicAcls", v)} label={<>Block public access to buckets and objects granted through <i>any</i> access control lists (ACLs)</>} description="S3 will ignore all ACLs that grant public access to buckets and objects." />
            <Checkbox checked={bpa.BlockPublicPolicy} onChange={(v) => setOne("BlockPublicPolicy", v)} label={<>Block public access to buckets and objects granted through <i>new</i> public bucket or access point policies</>} description="S3 will block new bucket and access point policies that grant public access to buckets and objects." />
            <Checkbox checked={bpa.RestrictPublicBuckets} onChange={(v) => setOne("RestrictPublicBuckets", v)} label={<>Block public and cross-account access to buckets and objects through <i>any</i> public bucket or access point policies</>} description="S3 will ignore public and cross-account access for buckets or access points with policies that grant public access." />
          </div>
          {!allBlocked && (
            <Alert type="warning" title="Turning off block all public access might result in this bucket and the objects within becoming public">
              <div className="mt-2"><Checkbox checked={ackPublic} onChange={setAckPublic} label="I acknowledge that the current settings might result in this bucket and the objects within becoming public." /></div>
              {touched && needsAck && <div className="mt-1 text-xs text-red-600">You must acknowledge to continue.</div>}
            </Alert>
          )}
        </Section>

        <Section title="Bucket Versioning" description="Versioning is a means of keeping multiple variants of an object in the same bucket. You can use versioning to preserve, retrieve, and restore every version of every object stored in your Amazon S3 bucket.">
          <FormField label="Bucket Versioning">
            <RadioGroup value={objectLock ? "Enabled" : versioning} onChange={setVersioning} items={[
              { value: "Suspended", label: "Disable", disabled: objectLock },
              { value: "Enabled", label: "Enable" },
            ]} />
          </FormField>
        </Section>

        <Section title="Tags" optional description="You can use bucket tags to track storage costs and organize buckets.">
          <TagEditor value={tags} onChange={setTags} />
        </Section>

        <Section title="Default encryption" description="Server-side encryption is automatically applied to new objects stored in this bucket.">
          <FormField label="Encryption type">
            <RadioGroup value={enc} onChange={setEnc} items={[
              { value: "AES256", label: "Server-side encryption with Amazon S3 managed keys (SSE-S3)" },
              { value: "aws:kms", label: "Server-side encryption with AWS Key Management Service keys (SSE-KMS)" },
              { value: "aws:kms:dsse", label: "Dual-layer server-side encryption with AWS Key Management Service keys (DSSE-KMS)", description: "Secure your objects with two separate layers of encryption." },
            ]} />
          </FormField>
          {enc !== "AES256" && (
            <FormField label="AWS KMS key">
              <RadioGroup value={kmsMode} onChange={setKmsMode} items={[
                { value: "choose", label: "Choose from your AWS KMS keys" },
                { value: "arn", label: "Enter AWS KMS key ARN" },
              ]} />
              <div className="mt-2 max-w-xl">
                {kmsMode === "choose"
                  ? <Select value={kmsKey} onChange={(e) => setKmsKey(e.target.value)} options={[{ value: "", label: "aws/s3 (default)" }, ...(keys.data ?? []).map((a) => ({ value: a.AliasArn, label: `${a.AliasName} (${a.TargetKeyId})` }))]} />
                  : <Input value={kmsKey} onChange={(e) => setKmsKey(e.target.value)} placeholder="arn:aws:kms:us-east-1:000000000000:key/..." />}
              </div>
            </FormField>
          )}
          {enc === "aws:kms" && (
            <FormField label="Bucket Key" description="Using an S3 Bucket Key for SSE-KMS reduces encryption costs by lowering calls to AWS KMS.">
              <RadioGroup value={bucketKey ? "on" : "off"} onChange={(v) => setBucketKey(v === "on")} items={[{ value: "off", label: "Disable" }, { value: "on", label: "Enable" }]} />
            </FormField>
          )}
        </Section>

        <Expandable title="Advanced settings">
          <FormField label="Object Lock" description="Store objects using a write-once-read-many (WORM) model to help you prevent objects from being deleted or overwritten for a fixed amount of time or indefinitely. Object Lock works only in versioned buckets.">
            <RadioGroup value={objectLock ? "on" : "off"} onChange={(v) => { setObjectLock(v === "on"); if (v === "on") setVersioning("Enabled"); }} items={[
              { value: "off", label: "Disable" },
              { value: "on", label: "Enable", description: "Permanently allows objects in this bucket to be locked. Additional Object Lock configuration is required in bucket details after bucket creation to protect objects in this bucket from being deleted or overwritten." },
            ]} />
          </FormField>
          {objectLock && (
            <Alert type="warning" title="Enabling Object Lock will permanently allow objects in this bucket to be locked">
              <div className="mt-2"><Checkbox checked={ackLock} onChange={setAckLock} label="I acknowledge that enabling Object Lock will permanently allow objects in this bucket to be locked." /></div>
            </Alert>
          )}
        </Expandable>

        <Alert type="info">After creating the bucket, you can upload files and folders to the bucket, and configure additional bucket settings.</Alert>
      </FormPage>
    </div>
  );
}
