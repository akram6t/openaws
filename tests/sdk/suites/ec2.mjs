import {
  EC2Client, CreateVpcCommand, ModifyVpcAttributeCommand, CreateSubnetCommand, CreateInternetGatewayCommand, AttachInternetGatewayCommand,
  CreateRouteTableCommand, CreateRouteCommand, AssociateRouteTableCommand, CreateSecurityGroupCommand, AuthorizeSecurityGroupIngressCommand,
  DescribeSecurityGroupsCommand, CreateKeyPairCommand, DescribeImagesCommand, RunInstancesCommand, DescribeInstancesCommand, CreateTagsCommand,
  StopInstancesCommand, StartInstancesCommand, TerminateInstancesCommand, CreateVolumeCommand, AttachVolumeCommand, DetachVolumeCommand,
  DeleteVolumeCommand, AllocateAddressCommand, AssociateAddressCommand, ReleaseAddressCommand, DisassociateAddressCommand, DeleteKeyPairCommand,
  DeleteSecurityGroupCommand, DisassociateRouteTableCommand, DeleteRouteTableCommand, DetachInternetGatewayCommand, DeleteInternetGatewayCommand,
  DeleteSubnetCommand, DeleteVpcCommand, DescribeAvailabilityZonesCommand, CreateLaunchTemplateCommand, DeleteLaunchTemplateCommand,
  DescribeVolumesCommand, waitUntilInstanceRunning, waitUntilInstanceStopped, waitUntilInstanceTerminated, CreateSnapshotCommand, DeleteSnapshotCommand,
  DescribeInstanceStatusCommand, ImportKeyPairCommand,
} from "@aws-sdk/client-ec2";
import { client, name, assert, eq, suite, waitFor, REGION } from "../lib.mjs";

export default async function run() {
  const t = suite("ec2", "Amazon EC2 + VPC");
  const ec2 = client(EC2Client);
  const tag = (Name) => [{ Key: "Name", Value: Name }, { Key: "app", Value: "openaws" }];
  let vpc, subnet, igw, rtb, assoc, sg, ami, instanceId, az, vol, alloc, eipAssoc;

  await t.step("availability zones", async () => {
    const r = await ec2.send(new DescribeAvailabilityZonesCommand({}));
    az = r.AvailabilityZones[0].ZoneName;
    assert(az.startsWith(REGION), "az in region");
  });
  await t.step("VPC 10.20.0.0/16 with DNS hostnames", async () => {
    vpc = (await ec2.send(new CreateVpcCommand({ CidrBlock: "10.20.0.0/16", TagSpecifications: [{ ResourceType: "vpc", Tags: tag(name("vpc")) }] }))).Vpc.VpcId;
    t.cleanup("vpc", () => ec2.send(new DeleteVpcCommand({ VpcId: vpc })));
    await ec2.send(new ModifyVpcAttributeCommand({ VpcId: vpc, EnableDnsHostnames: { Value: true } }));
  }, { critical: true });
  await t.step("public subnet + internet gateway + route table 0.0.0.0/0", async () => {
    subnet = (await ec2.send(new CreateSubnetCommand({ VpcId: vpc, CidrBlock: "10.20.1.0/24", AvailabilityZone: az }))).Subnet.SubnetId;
    t.cleanup("subnet", () => ec2.send(new DeleteSubnetCommand({ SubnetId: subnet })));
    igw = (await ec2.send(new CreateInternetGatewayCommand({}))).InternetGateway.InternetGatewayId;
    t.cleanup("igw", () => ec2.send(new DeleteInternetGatewayCommand({ InternetGatewayId: igw })));
    await ec2.send(new AttachInternetGatewayCommand({ InternetGatewayId: igw, VpcId: vpc }));
    t.cleanup("detach igw", () => ec2.send(new DetachInternetGatewayCommand({ InternetGatewayId: igw, VpcId: vpc })));
    rtb = (await ec2.send(new CreateRouteTableCommand({ VpcId: vpc }))).RouteTable.RouteTableId;
    t.cleanup("route table", () => ec2.send(new DeleteRouteTableCommand({ RouteTableId: rtb })));
    await ec2.send(new CreateRouteCommand({ RouteTableId: rtb, DestinationCidrBlock: "0.0.0.0/0", GatewayId: igw }));
    assoc = (await ec2.send(new AssociateRouteTableCommand({ RouteTableId: rtb, SubnetId: subnet }))).AssociationId;
    t.cleanup("route table association", () => ec2.send(new DisassociateRouteTableCommand({ AssociationId: assoc })));
  }, { critical: true });
  await t.step("security group with SSH from one CIDR and HTTPS from anywhere", async () => {
    sg = (await ec2.send(new CreateSecurityGroupCommand({ GroupName: name("web-sg"), Description: "web", VpcId: vpc }))).GroupId;
    t.cleanup("security group", () => ec2.send(new DeleteSecurityGroupCommand({ GroupId: sg })));
    await ec2.send(new AuthorizeSecurityGroupIngressCommand({ GroupId: sg, IpPermissions: [
      { IpProtocol: "tcp", FromPort: 22, ToPort: 22, IpRanges: [{ CidrIp: "203.0.113.10/32", Description: "office" }] },
      { IpProtocol: "tcp", FromPort: 443, ToPort: 443, IpRanges: [{ CidrIp: "0.0.0.0/0" }] },
    ] }));
    const g = (await ec2.send(new DescribeSecurityGroupsCommand({ GroupIds: [sg] }))).SecurityGroups[0];
    eq(g.IpPermissions.map((p) => p.FromPort).sort((a, b) => a - b), [22, 443], "ingress ports");
  }, { critical: true });
  await t.step("key pair (create + import)", async () => {
    const k = await ec2.send(new CreateKeyPairCommand({ KeyName: name("key"), KeyType: "rsa" }));
    assert(k.KeyMaterial.includes("PRIVATE KEY"), "private key returned once");
    t.cleanup("key pair", () => ec2.send(new DeleteKeyPairCommand({ KeyName: name("key") })));
    const pub = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl openaws";
    await ec2.send(new ImportKeyPairCommand({ KeyName: name("imported"), PublicKeyMaterial: Buffer.from(pub) }));
    t.cleanup("imported key", () => ec2.send(new DeleteKeyPairCommand({ KeyName: name("imported") })));
  });
  await t.step("find an AMI", async () => {
    const r = await ec2.send(new DescribeImagesCommand({}));
    ami = r.Images.find((i) => /ubuntu|amzn|amazon/i.test(`${i.Name} ${i.Description}`))?.ImageId || r.Images[0]?.ImageId;
    assert(ami, "an AMI");
  }, { critical: true });
  await t.step("launch template", async () => {
    const lt = await ec2.send(new CreateLaunchTemplateCommand({ LaunchTemplateName: name("lt"), LaunchTemplateData: { ImageId: ami, InstanceType: "t3.micro", SecurityGroupIds: [sg] } }));
    t.cleanup("launch template", () => ec2.send(new DeleteLaunchTemplateCommand({ LaunchTemplateId: lt.LaunchTemplate.LaunchTemplateId })));
  });
  await t.step("RunInstances t3.micro in the subnet with user data + tags", async () => {
    const r = await ec2.send(new RunInstancesCommand({ ImageId: ami, InstanceType: "t3.micro", MinCount: 1, MaxCount: 1, SubnetId: subnet, SecurityGroupIds: [sg], KeyName: name("key"),
      UserData: Buffer.from("#!/bin/bash\necho hello").toString("base64"), TagSpecifications: [{ ResourceType: "instance", Tags: tag(name("web")) }] }));
    instanceId = r.Instances[0].InstanceId;
    t.cleanup("instance", async () => { await ec2.send(new TerminateInstancesCommand({ InstanceIds: [instanceId] })); await waitUntilInstanceTerminated({ client: ec2, maxWaitTime: 60, minDelay: 1, maxDelay: 3 }, { InstanceIds: [instanceId] }); });
    await waitUntilInstanceRunning({ client: ec2, maxWaitTime: 60, minDelay: 1, maxDelay: 3 }, { InstanceIds: [instanceId] });
  }, { critical: true });
  await t.step("DescribeInstances by tag filter shows placement", async () => {
    const r = await ec2.send(new DescribeInstancesCommand({ Filters: [{ Name: "tag:Name", Values: [name("web")] }, { Name: "instance-state-name", Values: ["running"] }] }));
    const i = r.Reservations[0].Instances[0];
    eq([i.InstanceId, i.SubnetId, i.VpcId, i.InstanceType], [instanceId, subnet, vpc, "t3.micro"], "instance placement");
    assert(i.PrivateIpAddress?.startsWith("10.20.1."), "private IP from the subnet");
    const st = await ec2.send(new DescribeInstanceStatusCommand({ InstanceIds: [instanceId] }));
    eq(st.InstanceStatuses[0].InstanceState.Name, "running", "status");
  });
  await t.step("EBS volume create, attach, snapshot, detach", async () => {
    vol = (await ec2.send(new CreateVolumeCommand({ AvailabilityZone: az, Size: 8, VolumeType: "gp3", TagSpecifications: [{ ResourceType: "volume", Tags: tag(name("data")) }] }))).VolumeId;
    t.cleanup("volume", () => ec2.send(new DeleteVolumeCommand({ VolumeId: vol })));
    await waitFor(async () => (await ec2.send(new DescribeVolumesCommand({ VolumeIds: [vol] }))).Volumes[0].State === "available", { what: "volume available" });
    await ec2.send(new AttachVolumeCommand({ VolumeId: vol, InstanceId: instanceId, Device: "/dev/sdf" }));
    await waitFor(async () => (await ec2.send(new DescribeVolumesCommand({ VolumeIds: [vol] }))).Volumes[0].Attachments?.[0]?.State === "attached", { what: "attached" });
    const snap = (await ec2.send(new CreateSnapshotCommand({ VolumeId: vol, Description: "backup" }))).SnapshotId;
    await ec2.send(new DeleteSnapshotCommand({ SnapshotId: snap }));
    await ec2.send(new DetachVolumeCommand({ VolumeId: vol, InstanceId: instanceId, Device: "/dev/sdf" }));
    await waitFor(async () => (await ec2.send(new DescribeVolumesCommand({ VolumeIds: [vol] }))).Volumes[0].State === "available", { what: "detached" });
  });
  await t.step("Elastic IP allocate + associate", async () => {
    alloc = (await ec2.send(new AllocateAddressCommand({ Domain: "vpc" }))).AllocationId;
    t.cleanup("elastic ip", () => ec2.send(new ReleaseAddressCommand({ AllocationId: alloc })));
    eipAssoc = (await ec2.send(new AssociateAddressCommand({ AllocationId: alloc, InstanceId: instanceId }))).AssociationId;
    t.cleanup("eip association", () => ec2.send(new DisassociateAddressCommand({ AssociationId: eipAssoc })));
  });
  await t.step("stop and start the instance", async () => {
    await ec2.send(new StopInstancesCommand({ InstanceIds: [instanceId] }));
    await waitUntilInstanceStopped({ client: ec2, maxWaitTime: 60, minDelay: 1, maxDelay: 3 }, { InstanceIds: [instanceId] });
    await ec2.send(new StartInstancesCommand({ InstanceIds: [instanceId] }));
    await waitUntilInstanceRunning({ client: ec2, maxWaitTime: 60, minDelay: 1, maxDelay: 3 }, { InstanceIds: [instanceId] });
  });
  await t.step("CreateTags on several resources", async () => {
    await ec2.send(new CreateTagsCommand({ Resources: [instanceId, vpc, subnet, sg], Tags: [{ Key: "env", Value: "test" }] }));
    const r = await ec2.send(new DescribeInstancesCommand({ InstanceIds: [instanceId] }));
    assert(r.Reservations[0].Instances[0].Tags.some((x) => x.Key === "env"), "tag on instance");
  });
  await t.finish();
}
