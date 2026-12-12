"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAws, useAwsQuery } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, Input, Modal, Select, Textarea, useToast } from "@/components/ui";
import { Checkbox, Expandable, FormField, RadioGroup, Section, TagEditor } from "@/components/form";
import { cx } from "@/lib/util";

const QUICK = [
  { id: "amazon", label: "Amazon Linux", match: /amzn|amazon/i, color: "#232f3e" },
  { id: "macos", label: "macOS", match: /macos|mac-/i, color: "#555" },
  { id: "ubuntu", label: "Ubuntu", match: /ubuntu/i, color: "#e95420" },
  { id: "windows", label: "Windows", match: /windows/i, color: "#0078d4" },
  { id: "redhat", label: "Red Hat", match: /rhel|red ?hat/i, color: "#ee0000" },
  { id: "suse", label: "SUSE Linux", match: /suse|sles/i, color: "#30ba78" },
  { id: "debian", label: "Debian", match: /debian/i, color: "#a80030" },
];
const TYPES: { t: string; vcpu: number; mem: number; family: string; free?: boolean }[] = [
  { t: "t2.nano", vcpu: 1, mem: 0.5, family: "t2" }, { t: "t2.micro", vcpu: 1, mem: 1, family: "t2", free: true }, { t: "t2.small", vcpu: 1, mem: 2, family: "t2" },
  { t: "t3.nano", vcpu: 2, mem: 0.5, family: "t3" }, { t: "t3.micro", vcpu: 2, mem: 1, family: "t3", free: true }, { t: "t3.small", vcpu: 2, mem: 2, family: "t3" }, { t: "t3.medium", vcpu: 2, mem: 4, family: "t3" }, { t: "t3.large", vcpu: 2, mem: 8, family: "t3" },
  { t: "t4g.micro", vcpu: 2, mem: 1, family: "t4g" }, { t: "m5.large", vcpu: 2, mem: 8, family: "m5" }, { t: "m5.xlarge", vcpu: 4, mem: 16, family: "m5" }, { t: "m6i.large", vcpu: 2, mem: 8, family: "m6i" },
  { t: "c5.large", vcpu: 2, mem: 4, family: "c5" }, { t: "c5.xlarge", vcpu: 4, mem: 8, family: "c5" }, { t: "r5.large", vcpu: 2, mem: 16, family: "r5" }, { t: "g4dn.xlarge", vcpu: 4, mem: 16, family: "g4dn" },
];
const VOL_TYPES = ["gp3", "gp2", "io1", "io2", "st1", "sc1", "standard"];

interface Rule { type: "ssh" | "http" | "https" | "custom"; port: string; proto: string; source: string }
const RULE_PRESET: Record<string, { port: string; proto: string }> = { ssh: { port: "22", proto: "tcp" }, http: { port: "80", proto: "tcp" }, https: { port: "443", proto: "tcp" }, custom: { port: "8080", proto: "tcp" } };

export default function LaunchInstancePage() {
  return <Suspense><LaunchInstance /></Suspense>;
}

function LaunchInstance() {
  const params = useSearchParams();
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const images = useAwsQuery<any[]>("ec2", "DescribeImages", {}, { select: (d) => d.Images ?? [] });
  const keyPairs = useAwsQuery<any[]>("ec2", "DescribeKeyPairs", {}, { select: (d) => d.KeyPairs ?? [] });
  const vpcs = useAwsQuery<any[]>("ec2", "DescribeVpcs", {}, { select: (d) => d.Vpcs ?? [] });
  const subnets = useAwsQuery<any[]>("ec2", "DescribeSubnets", {}, { select: (d) => d.Subnets ?? [] });
  const sgs = useAwsQuery<any[]>("ec2", "DescribeSecurityGroups", {}, { select: (d) => d.SecurityGroups ?? [] });
  const profiles = useAwsQuery<any[]>("iam", "ListInstanceProfiles", {}, { select: (d) => d.InstanceProfiles ?? [] });

  const [name, setName] = useState("");
  const [tags, setTags] = useState<{ Key: string; Value: string }[]>([]);
  const [showTags, setShowTags] = useState(false);
  const [quick, setQuick] = useState("amazon");
  const [ami, setAmi] = useState(params.get("ami") ?? "");
  const [pinned, setPinned] = useState(!!params.get("ami"));
  const [amiSearch, setAmiSearch] = useState("");
  const [type, setType] = useState("t2.micro");
  const [keyName, setKeyName] = useState("");
  const [keyModal, setKeyModal] = useState(false);
  const [newKey, setNewKey] = useState({ name: "", type: "rsa", format: "pem" });
  const [vpc, setVpc] = useState("");
  const [subnet, setSubnet] = useState("");
  const [publicIp, setPublicIp] = useState(true);
  const [fwMode, setFwMode] = useState<"create" | "existing">("create");
  const [sgName, setSgName] = useState(`launch-wizard-${Math.floor(Math.random() * 90 + 10)}`);
  const [sgDesc, setSgDesc] = useState("");
  const [rules, setRules] = useState<Rule[]>([{ type: "ssh", ...RULE_PRESET.ssh, source: "0.0.0.0/0" }]);
  const [existingSgs, setExistingSgs] = useState<string[]>([]);
  const [vol, setVol] = useState({ size: "8", type: "gp3", iops: "3000", throughput: "125", encrypted: false, deleteOnTermination: true });
  const [extraVols, setExtraVols] = useState<{ device: string; size: string; type: string }[]>([]);
  const [adv, setAdv] = useState({ profile: "", shutdown: "stop", termProtect: false, stopProtect: false, monitoring: false, tenancy: "default", userData: "", metadataV2: "required", hostname: "ip-name" });
  const [count, setCount] = useState("1");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ids: string[]; sg?: string } | null>(null);

  const vpcList = vpcs.data ?? [];
  const effVpc = vpc || vpcList.find((v) => v.IsDefault)?.VpcId || vpcList[0]?.VpcId || "";
  const subnetList = (subnets.data ?? []).filter((s) => s.VpcId === effVpc);
  const sgList = (sgs.data ?? []).filter((s) => s.VpcId === effVpc);
  useEffect(() => { setSubnet(""); setExistingSgs([]); }, [effVpc]);

  const imgList = useMemo(() => images.data ?? [], [images.data]);
  const quickImages = useMemo(() => {
    const q = QUICK.find((x) => x.id === quick)!;
    const m = imgList.filter((i) => q.match.test(i.Name ?? ""));
    return (m.length ? m.sort((a, b) => String(b.CreationDate ?? b.Name).localeCompare(String(a.CreationDate ?? a.Name))) : imgList).filter((i) => !amiSearch || `${i.ImageId} ${i.Name}`.toLowerCase().includes(amiSearch.toLowerCase())).slice(0, 100);
  }, [imgList, quick, amiSearch]);
  useEffect(() => { if (!pinned && quickImages.length && !quickImages.some((i) => i.ImageId === ami)) setAmi(quickImages[0].ImageId); }, [quickImages, ami, pinned]);
  const img = imgList.find((i) => i.ImageId === ami);
  const typeInfo = TYPES.find((t) => t.t === type);

  const sgNameErr = fwMode === "create" && !/^[a-zA-Z0-9 ._\-:/()#,@[\]+=&;{}!$*]{1,255}$/.test(sgName) ? "Enter a valid security group name." : sgList.some((s) => s.GroupName === sgName) && fwMode === "create" ? "A security group with this name already exists in the VPC." : "";
  const countN = Math.max(1, Math.min(100, Number(count) || 1));
  const anyOpen = rules.some((r) => r.source === "0.0.0.0/0");

  const createKey = async () => {
    try {
      const k = await aws("ec2", "CreateKeyPair", { KeyName: newKey.name, KeyType: newKey.type, KeyFormat: newKey.format });
      const blob = new Blob([k.KeyMaterial ?? ""], { type: "application/x-pem-file" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${newKey.name}.${newKey.format}`; a.click();
      toast.success(`Key pair ${newKey.name} created and downloaded`);
      setKeyName(newKey.name); setKeyModal(false); setNewKey({ name: "", type: "rsa", format: "pem" }); keyPairs.refresh();
    } catch (e) { toast.error(e); }
  };

  const launch = async () => {
    if (sgNameErr || !ami) return;
    setBusy(true);
    try {
      let sgIds = existingSgs;
      let createdSg: string | undefined;
      if (fwMode === "create") {
        const g = await aws("ec2", "CreateSecurityGroup", { GroupName: sgName, Description: sgDesc || `${sgName} created ${new Date().toISOString()}`, VpcId: effVpc || undefined });
        createdSg = g.GroupId; sgIds = [g.GroupId];
        const perms = rules.filter((r) => r.port).map((r) => {
          const [from, to] = r.port.split("-").map((x) => Number(x.trim()));
          return { IpProtocol: r.proto, FromPort: from, ToPort: to ?? from, IpRanges: [{ CidrIp: r.source || "0.0.0.0/0", Description: r.type.toUpperCase() }] };
        });
        if (perms.length) await aws("ec2", "AuthorizeSecurityGroupIngress", { GroupId: g.GroupId, IpPermissions: perms });
      }
      const allTags = [...(name ? [{ Key: "Name", Value: name }] : []), ...tags.filter((t) => t.Key)];
      const root = img?.RootDeviceName || "/dev/xvda";
      const ebs = (size: string, t: string, extra: any = {}) => ({ VolumeSize: Number(size), VolumeType: t, DeleteOnTermination: vol.deleteOnTermination, Encrypted: vol.encrypted || undefined, ...extra });
      const input: any = {
        ImageId: ami, InstanceType: type, MinCount: countN, MaxCount: countN,
        KeyName: keyName || undefined,
        BlockDeviceMappings: [
          { DeviceName: root, Ebs: ebs(vol.size, vol.type, ["io1", "io2", "gp3"].includes(vol.type) ? { Iops: Number(vol.iops) || undefined, ...(vol.type === "gp3" ? { Throughput: Number(vol.throughput) || undefined } : {}) } : {}) },
          ...extraVols.map((v) => ({ DeviceName: v.device, Ebs: ebs(v.size, v.type) })),
        ],
        Monitoring: { Enabled: adv.monitoring },
        InstanceInitiatedShutdownBehavior: adv.shutdown,
        DisableApiTermination: adv.termProtect || undefined,
        DisableApiStop: adv.stopProtect || undefined,
        Placement: adv.tenancy !== "default" ? { Tenancy: adv.tenancy } : undefined,
        IamInstanceProfile: adv.profile ? { Name: adv.profile } : undefined,
        UserData: adv.userData ? btoa(unescape(encodeURIComponent(adv.userData))) : undefined,
        MetadataOptions: { HttpTokens: adv.metadataV2, HttpEndpoint: "enabled" },
        TagSpecifications: allTags.length ? [{ ResourceType: "instance", Tags: allTags }, { ResourceType: "volume", Tags: allTags }] : undefined,
      };
      if (subnet || publicIp) {
        input.NetworkInterfaces = [{ DeviceIndex: 0, SubnetId: subnet || subnetList[0]?.SubnetId, AssociatePublicIpAddress: publicIp, Groups: sgIds }];
      } else if (sgIds.length) input.SecurityGroupIds = sgIds;
      if (!input.NetworkInterfaces?.[0]?.SubnetId && input.NetworkInterfaces) { input.SecurityGroupIds = sgIds; delete input.NetworkInterfaces; }
      const out = await aws("ec2", "RunInstances", input);
      setDone({ ids: (out.Instances ?? []).map((i: any) => i.InstanceId), sg: createdSg });
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  if (done)
    return (
      <div className="mx-auto max-w-[1000px] space-y-5">
        <Breadcrumbs items={[{ label: "EC2", href: "/ec2" }, { label: "Instances", href: "/ec2" }, { label: "Launch an instance" }]} />
        <Alert type="success" title="Success">Successfully initiated launch of instance{done.ids.length > 1 ? "s" : ""} ({done.ids.join(", ")}){done.sg && <> with new security group {done.sg}</>}.</Alert>
        <Section title="Next Steps">
          <div className="grid gap-4 md:grid-cols-3 text-sm">
            <div className="rounded-xl border p-4"><b>Connect to your instance</b><p className="mt-1 text-slate-600">Use the key pair {keyName || "(none)"} with SSH. LocalStack Pro backs instances with Docker containers.</p></div>
            <div className="rounded-xl border p-4"><b>Create billing and free tier usage alerts</b><p className="mt-1 text-slate-600">Create a CloudWatch alarm on the instance metrics.</p><Link className="text-[#0972d3] hover:underline" href="/cloudwatch">Open CloudWatch</Link></div>
            <div className="rounded-xl border p-4"><b>Manage detailed monitoring</b><p className="mt-1 text-slate-600">Monitoring is {adv.monitoring ? "enabled" : "disabled"} for this launch.</p></div>
          </div>
        </Section>
        <div className="flex justify-end gap-2"><Button onClick={() => { setDone(null); }}>Launch another</Button><Button variant="primary" onClick={() => router.push("/ec2")}>View all instances</Button></div>
      </div>
    );

  return (
    <div className="space-y-4 pb-16">
      <Breadcrumbs items={[{ label: "EC2", href: "/ec2" }, { label: "Instances", href: "/ec2" }, { label: "Launch an instance" }]} />
      <div>
        <h1 className="text-[28px] font-bold text-slate-900">Launch an instance</h1>
        <p className="mt-1 text-sm text-slate-600">Amazon EC2 allows you to create virtual machines, or instances, that run on the AWS Cloud. Quickly get started by following the simple steps below.</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          <Section title="Name and tags">
            <FormField label="Name">
              <div className="flex gap-3"><Input placeholder="e.g. My Web Server" value={name} onChange={(e) => setName(e.target.value)} /><Button onClick={() => setShowTags(!showTags)}>Add additional tags</Button></div>
            </FormField>
            {showTags && <TagEditor value={tags} onChange={setTags} />}
          </Section>

          <Section title="Application and OS Images (Amazon Machine Image)" description="An AMI contains the operating system, application server, and applications for your instance.">
            <Input placeholder="Search our full catalog including 1000s of application and OS images" value={amiSearch} onChange={(e) => setAmiSearch(e.target.value)} />
            <div className="text-sm font-bold">Quick Start</div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-7">
              {QUICK.map((q) => (
                <button key={q.id} type="button" onClick={() => { setPinned(false); setQuick(q.id); }} className={cx("flex flex-col items-center gap-2 rounded-xl border-2 p-3 text-xs", quick === q.id ? "border-[#0972d3] bg-[#f2f8fd]" : "border-slate-200 hover:border-slate-400")}>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: q.color }}>{q.label[0]}</span>{q.label}
                </button>
              ))}
            </div>
            {!pinned && imgList.length > 0 && !imgList.some((i) => QUICK.find((x) => x.id === quick)!.match.test(i.Name ?? "")) && <Alert type="info">No {QUICK.find((x) => x.id === quick)!.label} images in this region. Showing every available AMI.</Alert>}
            <FormField label="Amazon Machine Image (AMI)">
              <Select value={ami} onChange={(e) => setAmi(e.target.value)} options={pinned && img ? [{ value: img.ImageId, label: `${img.Name ?? img.ImageId} (${img.ImageId})` }] : quickImages.length ? quickImages.map((i) => ({ value: i.ImageId, label: `${i.Name ?? i.ImageId} (${i.ImageId})` })) : [{ value: "", label: images.loading ? "Loading images..." : "No images found" }]} />
            </FormField>
            {img && (
              <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-xs md:grid-cols-4">
                <div><b>Description</b><div className="text-slate-600">{img.Description || img.Name || "-"}</div></div>
                <div><b>Architecture</b><div>{img.Architecture ?? "x86_64"}</div></div>
                <div><b>AMI ID</b><div className="font-mono">{img.ImageId}</div></div>
                <div><b>Root device</b><div>{img.RootDeviceType ?? "ebs"} {img.RootDeviceName ?? ""}</div></div>
              </div>
            )}
          </Section>

          <Section title="Instance type">
            <FormField label="Instance type">
              <Select value={type} onChange={(e) => setType(e.target.value)} options={TYPES.map((t) => ({ value: t.t, label: `${t.t}  ·  ${t.vcpu} vCPU  ·  ${t.mem} GiB Memory${t.free ? "  ·  Free tier eligible" : ""}` }))} />
            </FormField>
            {typeInfo && <div className="text-xs text-slate-600">Family: {typeInfo.family} · {typeInfo.vcpu} vCPU · {typeInfo.mem} GiB Memory · Current generation: true</div>}
          </Section>

          <Section title="Key pair (login)" description="You can use a key pair to securely connect to your instance. Ensure that you have access to the selected key pair before you launch the instance.">
            <FormField label="Key pair name" constraint="Proceeding without a key pair is not recommended.">
              <div className="flex gap-3">
                <Select value={keyName} onChange={(e) => setKeyName(e.target.value)} options={[{ value: "", label: "Proceed without a key pair (Not recommended)" }, ...(keyPairs.data ?? []).map((k) => ({ value: k.KeyName, label: k.KeyName }))]} />
                <Button onClick={() => keyPairs.refresh()}>↻</Button>
                <Button onClick={() => setKeyModal(true)}>Create new key pair</Button>
              </div>
            </FormField>
          </Section>

          <Section title="Network settings">
            <div className="grid gap-4 md:grid-cols-2">
              <FormField label="VPC"><Select value={effVpc} onChange={(e) => setVpc(e.target.value)} options={vpcList.map((v) => ({ value: v.VpcId, label: `${v.VpcId} (${v.CidrBlock})${v.IsDefault ? " (default)" : ""}` }))} /></FormField>
              <FormField label="Subnet"><Select value={subnet} onChange={(e) => setSubnet(e.target.value)} options={[{ value: "", label: "No preference (Default subnet in any availability zone)" }, ...subnetList.map((s) => ({ value: s.SubnetId, label: `${s.SubnetId} · ${s.AvailabilityZone} · ${s.CidrBlock}` }))]} /></FormField>
            </div>
            <FormField label="Auto-assign public IP"><Select value={publicIp ? "enable" : "disable"} onChange={(e) => setPublicIp(e.target.value === "enable")} options={[{ value: "enable", label: "Enable" }, { value: "disable", label: "Disable" }]} /></FormField>
            <FormField label="Firewall (security groups)" description="A security group is a set of firewall rules that control the traffic for your instance.">
              <RadioGroup value={fwMode} onChange={setFwMode} items={[{ value: "create", label: "Create security group" }, { value: "existing", label: "Select existing security group" }]} />
            </FormField>
            {fwMode === "create" ? (
              <div className="space-y-4 rounded-xl border border-slate-200 p-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <FormField label="Security group name" error={sgNameErr}><Input value={sgName} onChange={(e) => setSgName(e.target.value)} /></FormField>
                  <FormField label="Description"><Input value={sgDesc} placeholder={`${sgName} created by OpenAWS`} onChange={(e) => setSgDesc(e.target.value)} /></FormField>
                </div>
                <div className="text-sm font-bold">Inbound security group rules</div>
                {rules.map((r, i) => (
                  <div key={i} className="grid grid-cols-[1fr_90px_110px_1fr_auto] items-end gap-2">
                    <FormField label={i === 0 ? "Type" : ""}><Select value={r.type} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, type: e.target.value as Rule["type"], ...RULE_PRESET[e.target.value] } : x)))} options={[{ value: "ssh", label: "SSH" }, { value: "http", label: "HTTP" }, { value: "https", label: "HTTPS" }, { value: "custom", label: "Custom TCP/UDP" }]} /></FormField>
                    <FormField label={i === 0 ? "Protocol" : ""}><Select value={r.proto} disabled={r.type !== "custom"} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, proto: e.target.value } : x)))} options={["tcp", "udp"]} /></FormField>
                    <FormField label={i === 0 ? "Port range" : ""}><Input value={r.port} disabled={r.type !== "custom"} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, port: e.target.value } : x)))} /></FormField>
                    <FormField label={i === 0 ? "Source (CIDR)" : ""}><Select value={["0.0.0.0/0", "10.0.0.0/8"].includes(r.source) ? r.source : "custom"} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, source: e.target.value === "custom" ? "203.0.113.0/24" : e.target.value } : x)))} options={[{ value: "0.0.0.0/0", label: "Anywhere 0.0.0.0/0" }, { value: "10.0.0.0/8", label: "Private 10.0.0.0/8" }, { value: "custom", label: "Custom" }]} /></FormField>
                    <Button onClick={() => setRules(rules.filter((_, j) => j !== i))}>Remove</Button>
                    {!["0.0.0.0/0", "10.0.0.0/8"].includes(r.source) && <div className="col-span-5"><Input value={r.source} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, source: e.target.value } : x)))} /></div>}
                  </div>
                ))}
                <Button onClick={() => setRules([...rules, { type: "http", ...RULE_PRESET.http, source: "0.0.0.0/0" }])}>Add security group rule</Button>
                {anyOpen && <Alert type="warning">Rules with source of 0.0.0.0/0 allow all IP addresses to access your instance. We recommend setting security group rules to allow access from known IP addresses only.</Alert>}
              </div>
            ) : (
              <FormField label="Common security groups">
                <div className="space-y-1 rounded-xl border border-slate-200 p-3">
                  {sgList.length === 0 && <div className="text-sm text-slate-500">No security groups in this VPC.</div>}
                  {sgList.map((g) => <Checkbox key={g.GroupId} checked={existingSgs.includes(g.GroupId)} onChange={(v) => setExistingSgs(v ? [...existingSgs, g.GroupId] : existingSgs.filter((x) => x !== g.GroupId))} label={`${g.GroupName} (${g.GroupId})`} description={g.Description} />)}
                </div>
              </FormField>
            )}
          </Section>

          <Section title="Configure storage">
            <div className="grid grid-cols-[110px_auto_1fr] items-center gap-3 text-sm">
              <span>1x</span>
              <Input className="w-24" type="number" min={1} max={16384} value={vol.size} onChange={(e) => setVol({ ...vol, size: e.target.value })} />
              <div className="flex items-center gap-2">GiB <Select value={vol.type} onChange={(e) => setVol({ ...vol, type: e.target.value })} options={VOL_TYPES} /> Root volume</div>
            </div>
            {["gp3", "io1", "io2"].includes(vol.type) && (
              <div className="grid gap-4 md:grid-cols-2">
                <FormField label="IOPS"><Input type="number" value={vol.iops} onChange={(e) => setVol({ ...vol, iops: e.target.value })} /></FormField>
                {vol.type === "gp3" && <FormField label="Throughput (MiB/s)"><Input type="number" value={vol.throughput} onChange={(e) => setVol({ ...vol, throughput: e.target.value })} /></FormField>}
              </div>
            )}
            <div className="flex gap-6"><Checkbox checked={vol.encrypted} onChange={(v) => setVol({ ...vol, encrypted: v })} label="Encrypted" /><Checkbox checked={vol.deleteOnTermination} onChange={(v) => setVol({ ...vol, deleteOnTermination: v })} label="Delete on termination" /></div>
            {extraVols.map((v, i) => (
              <div key={i} className="grid grid-cols-[1fr_100px_1fr_auto] items-end gap-2">
                <FormField label="Device name"><Input value={v.device} onChange={(e) => setExtraVols(extraVols.map((x, j) => (j === i ? { ...x, device: e.target.value } : x)))} /></FormField>
                <FormField label="Size (GiB)"><Input type="number" value={v.size} onChange={(e) => setExtraVols(extraVols.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)))} /></FormField>
                <FormField label="Volume type"><Select value={v.type} onChange={(e) => setExtraVols(extraVols.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)))} options={VOL_TYPES} /></FormField>
                <Button onClick={() => setExtraVols(extraVols.filter((_, j) => j !== i))}>Remove</Button>
              </div>
            ))}
            <Button onClick={() => setExtraVols([...extraVols, { device: `/dev/sd${"fghijklmnop"[extraVols.length]}`, size: "8", type: "gp3" }])}>Add new volume</Button>
          </Section>

          <Expandable title="Advanced details">
            <FormField label="IAM instance profile"><Select value={adv.profile} onChange={(e) => setAdv({ ...adv, profile: e.target.value })} options={[{ value: "", label: "Select" }, ...(profiles.data ?? []).map((p) => ({ value: p.InstanceProfileName, label: p.InstanceProfileName }))]} /></FormField>
            <div className="grid gap-4 md:grid-cols-2">
              <FormField label="Shutdown behavior"><Select value={adv.shutdown} onChange={(e) => setAdv({ ...adv, shutdown: e.target.value })} options={[{ value: "stop", label: "Stop" }, { value: "terminate", label: "Terminate" }]} /></FormField>
              <FormField label="Tenancy"><Select value={adv.tenancy} onChange={(e) => setAdv({ ...adv, tenancy: e.target.value })} options={[{ value: "default", label: "Shared - Run a shared hardware instance" }, { value: "dedicated", label: "Dedicated - Run a dedicated instance" }]} /></FormField>
              <FormField label="Termination protection"><Select value={adv.termProtect ? "on" : "off"} onChange={(e) => setAdv({ ...adv, termProtect: e.target.value === "on" })} options={[{ value: "off", label: "Disable" }, { value: "on", label: "Enable" }]} /></FormField>
              <FormField label="Stop protection"><Select value={adv.stopProtect ? "on" : "off"} onChange={(e) => setAdv({ ...adv, stopProtect: e.target.value === "on" })} options={[{ value: "off", label: "Disable" }, { value: "on", label: "Enable" }]} /></FormField>
              <FormField label="Detailed CloudWatch monitoring"><Select value={adv.monitoring ? "on" : "off"} onChange={(e) => setAdv({ ...adv, monitoring: e.target.value === "on" })} options={[{ value: "off", label: "Disable" }, { value: "on", label: "Enable" }]} /></FormField>
              <FormField label="Metadata version"><Select value={adv.metadataV2} onChange={(e) => setAdv({ ...adv, metadataV2: e.target.value })} options={[{ value: "required", label: "V2 only (token required)" }, { value: "optional", label: "V1 and V2 (token optional)" }]} /></FormField>
            </div>
            <FormField label="User data" optional description="Enter user data in the field. Base64 encoding is applied for you.">
              <Textarea mono rows={6} value={adv.userData} placeholder={"#!/bin/bash\nyum update -y"} onChange={(e) => setAdv({ ...adv, userData: e.target.value })} />
            </FormField>
          </Expandable>
        </div>

        <aside className="lg:sticky lg:top-4 h-fit">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_1px_rgba(0,28,36,.3)] space-y-4">
            <h2 className="text-lg font-bold">Summary</h2>
            <FormField label="Number of instances"><Input type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} /></FormField>
            <dl className="space-y-3 text-sm">
              <div><dt className="font-bold">Software Image (AMI)</dt><dd className="text-[#0972d3] break-words">{img?.Name ?? ami ?? "-"}</dd><dd className="font-mono text-xs text-slate-500">{ami}</dd></div>
              <div><dt className="font-bold">Virtual server type (instance type)</dt><dd>{type}</dd></div>
              <div><dt className="font-bold">Firewall (security group)</dt><dd>{fwMode === "create" ? `New security group (${sgName})` : existingSgs.join(", ") || "Default"}</dd></div>
              <div><dt className="font-bold">Storage (volumes)</dt><dd>{1 + extraVols.length} volume(s) - {Number(vol.size) + extraVols.reduce((a, v) => a + Number(v.size || 0), 0)} GiB</dd></div>
            </dl>
            {typeInfo?.free && <Alert type="info">Free tier: In your first year includes 750 hours of {type} usage.</Alert>}
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button variant="link" onClick={() => router.push("/ec2")}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!ami || !!sgNameErr} onClick={launch}>Launch instance</Button>
            </div>
          </section>
        </aside>
      </div>

      <Modal open={keyModal} onClose={() => setKeyModal(false)} title="Create key pair" footer={<><Button variant="link" onClick={() => setKeyModal(false)}>Cancel</Button><Button variant="primary" disabled={!/^[\x20-\x7E]{1,255}$/.test(newKey.name)} onClick={createKey}>Create key pair</Button></>}>
        <FormField label="Key pair name" constraint="The name can include up to 255 ASCII characters. It can't include leading or trailing spaces."><Input value={newKey.name} placeholder="Enter key pair name" onChange={(e) => setNewKey({ ...newKey, name: e.target.value })} /></FormField>
        <FormField label="Key pair type"><RadioGroup value={newKey.type} onChange={(v) => setNewKey({ ...newKey, type: v })} items={[{ value: "rsa", label: "RSA", description: "RSA encrypted private and public key pair" }, { value: "ed25519", label: "ED25519", description: "ED25519 encrypted private and public key pair" }]} /></FormField>
        <FormField label="Private key file format"><RadioGroup value={newKey.format} onChange={(v) => setNewKey({ ...newKey, format: v })} items={[{ value: "pem", label: ".pem", description: "For use with OpenSSH" }, { value: "ppk", label: ".ppk", description: "For use with PuTTY" }]} /></FormField>
      </Modal>
    </div>
  );
}
