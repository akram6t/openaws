// LocalStack Community answers the Tagging API from its moto-backed services (EC2, CloudWatch Logs, SSM, ...).
// Natively implemented services such as SQS and SNS keep their own tags and do not show up here.
import { ResourceGroupsTaggingAPIClient, GetResourcesCommand, TagResourcesCommand, UntagResourcesCommand, GetTagKeysCommand, GetTagValuesCommand } from "@aws-sdk/client-resource-groups-tagging-api";
import { EC2Client, CreateVpcCommand, DeleteVpcCommand } from "@aws-sdk/client-ec2";
import { CloudWatchLogsClient, CreateLogGroupCommand, DeleteLogGroupCommand } from "@aws-sdk/client-cloudwatch-logs";
import { SSMClient, PutParameterCommand, DeleteParameterCommand } from "@aws-sdk/client-ssm";
import { client, name, assert, eq, suite, RUN_ID, session, REGION, Skip } from "../lib.mjs";

export default async function run() {
  const t = suite("tagging", "Resource Groups Tagging API");
  const tag = client(ResourceGroupsTaggingAPIClient);
  const lg = `/openaws/${name("tagged")}`, param = `/openaws/${name("tagged")}`;
  let vpcArn, lgArn, paramArn;
  await t.step("tagged VPC, log group and SSM parameter", async () => {
    const ec2 = client(EC2Client), logs = client(CloudWatchLogsClient), ssm = client(SSMClient);
    const vpc = (await ec2.send(new CreateVpcCommand({ CidrBlock: "10.40.0.0/16", TagSpecifications: [{ ResourceType: "vpc", Tags: [{ Key: "openaws-run", Value: RUN_ID }, { Key: "tier", Value: "gold" }] }] }))).Vpc.VpcId;
    t.cleanup("vpc", () => ec2.send(new DeleteVpcCommand({ VpcId: vpc })));
    await logs.send(new CreateLogGroupCommand({ logGroupName: lg, tags: { "openaws-run": RUN_ID } }));
    t.cleanup("log group", () => logs.send(new DeleteLogGroupCommand({ logGroupName: lg })));
    await ssm.send(new PutParameterCommand({ Name: param, Value: "x", Type: "String", Tags: [{ Key: "openaws-run", Value: RUN_ID }] }));
    t.cleanup("parameter", () => ssm.send(new DeleteParameterCommand({ Name: param })));
    vpcArn = `arn:aws:ec2:${REGION}:${session.accountId}:vpc/${vpc}`;
    lgArn = `arn:aws:logs:${REGION}:${session.accountId}:log-group:${lg}`;
    paramArn = `arn:aws:ssm:${REGION}:${session.accountId}:parameter${param}`;
  }, { critical: true });
  await t.step("GetResources by tag finds all three across services", async () => {
    const arns = (await tag.send(new GetResourcesCommand({ TagFilters: [{ Key: "openaws-run", Values: [RUN_ID] }] }))).ResourceTagMappingList.map((m) => m.ResourceARN);
    eq([vpcArn, lgArn, paramArn].map((a) => arns.includes(a)), [true, true, true], `found ${arns.join(", ")}`);
  });
  await t.step("GetResources with two tag filters (AND) and a type filter", async () => {
    const r = await tag.send(new GetResourcesCommand({ TagFilters: [{ Key: "openaws-run", Values: [RUN_ID] }, { Key: "tier", Values: ["gold"] }] }));
    eq(r.ResourceTagMappingList.map((m) => m.ResourceARN), [vpcArn], "only the gold VPC");
    const s = await tag.send(new GetResourcesCommand({ TagFilters: [{ Key: "openaws-run", Values: [RUN_ID] }], ResourceTypeFilters: ["ssm"] }));
    eq(s.ResourceTagMappingList.map((m) => m.ResourceARN), [paramArn], "only ssm");
  });
  await t.step("GetTagKeys / GetTagValues", async () => {
    const keys = (await tag.send(new GetTagKeysCommand({}))).TagKeys;
    assert(Array.isArray(keys), "keys list");
    if (!keys.includes("openaws-run")) throw new Skip("LocalStack Community's GetTagKeys only scans some resource types (not VPCs, log groups or parameters)");
    assert((await tag.send(new GetTagValuesCommand({ Key: "openaws-run" }))).TagValues.includes(RUN_ID), "value");
  });
  await t.step("TagResources / UntagResources on a log group, found by the new tag", async () => {
    const r = await tag.send(new TagResourcesCommand({ ResourceARNList: [lgArn], Tags: { costcenter: "42" } }));
    eq(Object.keys(r.FailedResourcesMap || {}), [], "no failures");
    const f = (await tag.send(new GetResourcesCommand({ TagFilters: [{ Key: "costcenter", Values: ["42"] }] }))).ResourceTagMappingList.map((m) => m.ResourceARN);
    assert(f.includes(lgArn), "found by new tag");
    await tag.send(new UntagResourcesCommand({ ResourceARNList: [lgArn], TagKeys: ["costcenter"] }));
  });
  await t.finish();
}
