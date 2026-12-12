"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, DataTable, Field, Input, JsonView, Modal, PageHeader, Select, StatusText, Tabs, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

const nameTag = (r: any) => r.Tags?.find((t: any) => t.Key === "Name")?.Value ?? "-";

export default function Ec2Page() {
  return <Suspense><Ec2Console /></Suspense>;
}

function Ec2Console() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [tab, setTabState] = useState(params.get("tab") || "instances");
  useEffect(() => { const t = params.get("tab"); if (t && t !== tab) setTabState(t); }, [params]); // eslint-disable-line react-hooks/exhaustive-deps
  const setTab = (t: string) => { setTabState(t); router.replace(`/ec2?tab=${t}`); };
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [launch, setLaunch] = useState(false);
  const [json, setJson] = useState<any>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [images, setImages] = useState<any[]>([]);
  const [vpcs, setVpcs] = useState<any[]>([]);
  const [f, setF] = useState({ name: "", ami: "", type: "t3.micro", count: "1", key: "" });

  const load = useCallback(async () => {
    setLoading(true); setSel([]);
    try {
      if (tab === "instances") { const d = await aws("ec2", "DescribeInstances", {}); setRows((d.Reservations ?? []).flatMap((r: any) => r.Instances ?? [])); }
      if (tab === "vpcs") setRows((await aws("ec2", "DescribeVpcs", {})).Vpcs ?? []);
      if (tab === "subnets") setRows((await aws("ec2", "DescribeSubnets", {})).Subnets ?? []);
      if (tab === "sgs") setRows((await aws("ec2", "DescribeSecurityGroups", {})).SecurityGroups ?? []);
      if (tab === "keys") setRows((await aws("ec2", "DescribeKeyPairs", {})).KeyPairs ?? []);
      if (tab === "amis") setRows(((await aws("ec2", "DescribeImages", {})).Images ?? []).slice(0, 500));
      if (tab === "volumes") setRows((await aws("ec2", "DescribeVolumes", {})).Volumes ?? []);
      setError(null);
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws, tab]);
  useEffect(() => { setRows(undefined); load(); }, [load]);
  useEffect(() => {
    if (!launch) return;
    aws("ec2", "DescribeImages", {}).then((d) => { setImages((d.Images ?? []).slice(0, 200)); if (d.Images?.[0]) setF((x) => ({ ...x, ami: x.ami || d.Images[0].ImageId })); }).catch(() => {});
  }, [launch, aws]);
  useEffect(() => { aws("ec2", "DescribeVpcs", {}).then((d) => setVpcs(d.Vpcs ?? [])).catch(() => {}); }, [aws, rows]);

  const idKey: Record<string, string> = { instances: "InstanceId", vpcs: "VpcId", subnets: "SubnetId", sgs: "GroupId", keys: "KeyName", volumes: "VolumeId", amis: "ImageId" };
  const act = async (op: string, extra: any = {}) => { try { await aws("ec2", op, { InstanceIds: sel, ...extra }); toast.success(`${op} sent`); setTimeout(load, 800); } catch (e) { toast.error(e); } };
  const cols: Record<string, any[]> = {
    instances: [
      { key: "name", header: "Name", render: nameTag },
      { key: "InstanceId", header: "Instance ID", render: (r: any) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setJson(r); }}>{r.InstanceId}</button> },
      { key: "State.Name", header: "State", render: (r: any) => <StatusText status={r.State?.Name} /> },
      { key: "InstanceType", header: "Type" },
      { key: "ImageId", header: "AMI" },
      { key: "Placement.AvailabilityZone", header: "Availability Zone", render: (r: any) => r.Placement?.AvailabilityZone ?? "-" },
      { key: "PublicIpAddress", header: "Public IPv4", render: (r: any) => r.PublicIpAddress ?? "-" },
      { key: "PrivateIpAddress", header: "Private IP" },
      { key: "KeyName", header: "Key name", render: (r: any) => r.KeyName ?? "-" },
      { key: "LaunchTime", header: "Launched", render: (r: any) => fmtDate(r.LaunchTime) },
    ],
    vpcs: [{ key: "name", header: "Name", render: nameTag }, { key: "VpcId", header: "VPC ID" }, { key: "CidrBlock", header: "CIDR" }, { key: "State", header: "State" }, { key: "IsDefault", header: "Default" }],
    subnets: [{ key: "name", header: "Name", render: nameTag }, { key: "SubnetId", header: "Subnet ID" }, { key: "VpcId", header: "VPC" }, { key: "CidrBlock", header: "CIDR" }, { key: "AvailabilityZone", header: "AZ" }, { key: "AvailableIpAddressCount", header: "Free IPs" }],
    sgs: [{ key: "GroupName", header: "Name" }, { key: "GroupId", header: "ID" }, { key: "VpcId", header: "VPC" }, { key: "Description", header: "Description" }, { key: "rules", header: "Inbound rules", render: (r: any) => r.IpPermissions?.length ?? 0 }],
    keys: [{ key: "KeyName", header: "Name" }, { key: "KeyPairId", header: "ID" }, { key: "KeyFingerprint", header: "Fingerprint" }],
    amis: [{ key: "Name", header: "AMI name" }, { key: "ImageId", header: "AMI ID" }, { key: "Architecture", header: "Architecture" }, { key: "PlatformDetails", header: "Platform" }, { key: "RootDeviceType", header: "Root device type" }, { key: "Public", header: "Visibility", render: (r: any) => (r.Public ? "Public" : "Private") }, { key: "OwnerId", header: "Owner" }],
    volumes: [{ key: "VolumeId", header: "Volume ID" }, { key: "Size", header: "Size (GiB)" }, { key: "VolumeType", header: "Type" }, { key: "State", header: "State" }, { key: "AvailabilityZone", header: "AZ" }],
  };
  const actions: Record<string, React.ReactNode> = {
    instances: <>
      <Button disabled={!sel.length} onClick={() => act("StartInstances")}>Start</Button>
      <Button disabled={!sel.length} onClick={() => act("StopInstances")}>Stop</Button>
      <Button disabled={!sel.length} onClick={() => act("RebootInstances")}>Reboot</Button>
      <Button disabled={!sel.length} onClick={() => confirm("Terminate selected instances?") && act("TerminateInstances")}>Terminate</Button>
      <Button variant="primary" onClick={() => router.push("/ec2/launch")}>Launch instances</Button>
    </>,
    vpcs: <>
      <Button disabled={!sel.length} onClick={async () => { try { await aws("ec2", "DeleteVpc", { VpcId: sel[0] }); load(); } catch (e) { toast.error(e); } }}>Delete</Button>
      <Button variant="primary" onClick={async () => { const c = prompt("IPv4 CIDR", "10.0.0.0/16"); if (c) { try { await aws("ec2", "CreateVpc", { CidrBlock: c }); load(); } catch (e) { toast.error(e); } } }}>Create VPC</Button>
    </>,
    subnets: <>
      <Button disabled={!sel.length} onClick={async () => { try { await aws("ec2", "DeleteSubnet", { SubnetId: sel[0] }); load(); } catch (e) { toast.error(e); } }}>Delete</Button>
      <Button variant="primary" onClick={async () => { const v = prompt(`VPC ID (${vpcs.map((x) => x.VpcId).join(", ")})`, vpcs[0]?.VpcId); const c = v && prompt("Subnet CIDR", "10.0.1.0/24"); if (v && c) { try { await aws("ec2", "CreateSubnet", { VpcId: v, CidrBlock: c }); load(); } catch (e) { toast.error(e); } } }}>Create subnet</Button>
    </>,
    sgs: <>
      <Button disabled={!sel.length} onClick={async () => { try { await aws("ec2", "DeleteSecurityGroup", { GroupId: sel[0] }); load(); } catch (e) { toast.error(e); } }}>Delete</Button>
      <Button disabled={!sel.length} onClick={async () => { const p = prompt("Allow inbound TCP port from 0.0.0.0/0", "22"); if (p) { try { await aws("ec2", "AuthorizeSecurityGroupIngress", { GroupId: sel[0], IpPermissions: [{ IpProtocol: "tcp", FromPort: +p, ToPort: +p, IpRanges: [{ CidrIp: "0.0.0.0/0" }] }] }); load(); } catch (e) { toast.error(e); } } }}>Add inbound rule</Button>
      <Button variant="primary" onClick={async () => { const n = prompt("Security group name"); if (n) { try { await aws("ec2", "CreateSecurityGroup", { GroupName: n, Description: n, VpcId: vpcs.find((v) => v.IsDefault)?.VpcId }); load(); } catch (e) { toast.error(e); } } }}>Create security group</Button>
    </>,
    keys: <>
      <Button disabled={!sel.length} onClick={async () => { try { await aws("ec2", "DeleteKeyPair", { KeyName: sel[0] }); load(); } catch (e) { toast.error(e); } }}>Delete</Button>
      <Button variant="primary" onClick={async () => { const n = prompt("Key pair name"); if (n) { try { const k = await aws("ec2", "CreateKeyPair", { KeyName: n }); setNewKey(k.KeyMaterial); load(); } catch (e) { toast.error(e); } } }}>Create key pair</Button>
    </>,
    amis: <Button variant="primary" disabled={!sel.length} onClick={() => router.push(`/ec2/launch?ami=${sel[0]}`)}>Launch instance from AMI</Button>,
    volumes: <Button variant="primary" onClick={async () => { const s = prompt("Size (GiB)", "8"); if (s) { try { await aws("ec2", "CreateVolume", { Size: +s, AvailabilityZone: "us-east-1a", VolumeType: "gp3" }); load(); } catch (e) { toast.error(e); } } }}>Create volume</Button>,
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "EC2", href: "/ec2" }, { label: tab }]} />
      <PageHeader title="Amazon EC2" description="LocalStack Community mocks EC2 control-plane APIs; Pro can back instances with Docker containers." />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "instances", label: "Instances" }, { id: "vpcs", label: "VPCs" }, { id: "subnets", label: "Subnets" }, { id: "sgs", label: "Security groups" }, { id: "keys", label: "Key pairs" }, { id: "volumes", label: "Volumes" }, { id: "amis", label: "AMIs" }]} />
      {newKey && <Alert type="success" title="Private key (shown once)" onDismiss={() => setNewKey(null)}><pre className="mt-2 max-h-40 overflow-auto text-xs">{newKey}</pre></Alert>}
      <DataTable title={tab === "sgs" ? "Security groups" : tab === "amis" ? "AMIs" : tab[0].toUpperCase() + tab.slice(1)} rows={rows} loading={loading} error={error} onRefresh={load} rowKey={(r) => r[idKey[tab]]}
        selectable={tab === "instances" ? "multi" : "single"} selected={sel} onSelect={setSel} actions={actions[tab]} columns={cols[tab]} />
      <Modal open={launch} onClose={() => setLaunch(false)} title="Launch instances" footer={<><Button variant="link" onClick={() => setLaunch(false)}>Cancel</Button><Button variant="primary" disabled={!f.ami} onClick={async () => {
        try {
          await aws("ec2", "RunInstances", { ImageId: f.ami, InstanceType: f.type, MinCount: +f.count, MaxCount: +f.count, KeyName: f.key || undefined, TagSpecifications: f.name ? [{ ResourceType: "instance", Tags: [{ Key: "Name", Value: f.name }] }] : undefined });
          toast.success("Launched"); setLaunch(false); load();
        } catch (e) { toast.error(e); }
      }}>Launch</Button></>}>
        <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="AMI"><Select value={f.ami} onChange={(e) => setF({ ...f, ami: e.target.value })} options={images.length ? images.map((i) => ({ value: i.ImageId, label: `${i.ImageId} ${i.Name ?? ""}` })) : [{ value: "ami-df5de72bdb3b", label: "ami-df5de72bdb3b" }]} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Instance type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={["t2.micro", "t3.micro", "t3.small", "t3.medium", "m5.large", "c5.large"]} /></Field>
          <Field label="Count"><Input type="number" value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} /></Field>
          <Field label="Key pair"><Input value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} /></Field>
        </div>
      </Modal>
      <Modal open={!!json} onClose={() => setJson(null)} title="Details" size="lg"><JsonView value={json} /></Modal>
    </div>
  );
}
