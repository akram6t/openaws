import { Route53ResolverClient, CreateResolverEndpointCommand, GetResolverEndpointCommand, CreateResolverRuleCommand, GetResolverRuleCommand, ListResolverRulesCommand, DeleteResolverRuleCommand, DeleteResolverEndpointCommand } from "@aws-sdk/client-route53resolver";
import { EC2Client, CreateVpcCommand, CreateSubnetCommand, CreateSecurityGroupCommand, DeleteSecurityGroupCommand, DeleteSubnetCommand, DeleteVpcCommand, DescribeAvailabilityZonesCommand } from "@aws-sdk/client-ec2";
import { client, name, assert, eq, suite, waitFor } from "../lib.mjs";

export default async function run() {
  const t = suite("route53resolver", "Route 53 Resolver");
  const rr = client(Route53ResolverClient), ec2 = client(EC2Client);
  let subnets = [], sg, endpointId, ruleId;
  await t.step("VPC with two subnets + security group", async () => {
    const azs = (await ec2.send(new DescribeAvailabilityZonesCommand({}))).AvailabilityZones.map((a) => a.ZoneName);
    const vpc = (await ec2.send(new CreateVpcCommand({ CidrBlock: "10.30.0.0/16" }))).Vpc.VpcId;
    t.cleanup("vpc", () => ec2.send(new DeleteVpcCommand({ VpcId: vpc })));
    for (const [i, cidr] of ["10.30.1.0/24", "10.30.2.0/24"].entries()) {
      const s = (await ec2.send(new CreateSubnetCommand({ VpcId: vpc, CidrBlock: cidr, AvailabilityZone: azs[i % azs.length] }))).Subnet.SubnetId;
      subnets.push(s); t.cleanup(`subnet ${cidr}`, () => ec2.send(new DeleteSubnetCommand({ SubnetId: s })));
    }
    sg = (await ec2.send(new CreateSecurityGroupCommand({ GroupName: name("dns-sg"), Description: "dns", VpcId: vpc }))).GroupId;
    t.cleanup("sg", () => ec2.send(new DeleteSecurityGroupCommand({ GroupId: sg })));
  }, { critical: true });
  await t.step("outbound resolver endpoint", async () => {
    const r = await rr.send(new CreateResolverEndpointCommand({ CreatorRequestId: `${Date.now()}`, Name: name("outbound"), Direction: "OUTBOUND", SecurityGroupIds: [sg], IpAddresses: subnets.map((SubnetId) => ({ SubnetId })) }));
    endpointId = r.ResolverEndpoint.Id;
    t.cleanup("endpoint", () => rr.send(new DeleteResolverEndpointCommand({ ResolverEndpointId: endpointId })));
    await waitFor(async () => (await rr.send(new GetResolverEndpointCommand({ ResolverEndpointId: endpointId }))).ResolverEndpoint.Status === "OPERATIONAL", { what: "endpoint operational" });
  }, { critical: true });
  await t.step("forward rule for corp.internal", async () => {
    const r = await rr.send(new CreateResolverRuleCommand({ CreatorRequestId: `${Date.now()}`, Name: name("corp"), RuleType: "FORWARD", DomainName: "corp.internal", ResolverEndpointId: endpointId, TargetIps: [{ Ip: "10.30.1.53", Port: 53 }] }));
    ruleId = r.ResolverRule.Id;
    t.cleanup("rule", () => rr.send(new DeleteResolverRuleCommand({ ResolverRuleId: ruleId })));
    eq((await rr.send(new GetResolverRuleCommand({ ResolverRuleId: ruleId }))).ResolverRule.DomainName, "corp.internal.", "domain");
    assert((await rr.send(new ListResolverRulesCommand({}))).ResolverRules.some((x) => x.Id === ruleId), "listed");
  });
  await t.finish();
}
