import { ConfigServiceClient, PutConfigurationRecorderCommand, DescribeConfigurationRecordersCommand, PutDeliveryChannelCommand, DescribeDeliveryChannelsCommand, StartConfigurationRecorderCommand, DescribeConfigurationRecorderStatusCommand, StopConfigurationRecorderCommand, DeleteDeliveryChannelCommand, DeleteConfigurationRecorderCommand, PutConfigRuleCommand, DescribeConfigRulesCommand, DeleteConfigRuleCommand } from "@aws-sdk/client-config-service";
import { IAMClient, CreateRoleCommand, DeleteRoleCommand } from "@aws-sdk/client-iam";
import { S3Client, CreateBucketCommand, DeleteBucketCommand } from "@aws-sdk/client-s3";
import { client, name, eq, suite, Skip } from "../lib.mjs";

export default async function run() {
  const t = suite("config", "AWS Config");
  const cfg = client(ConfigServiceClient);
  const rec = "default", ch = "default", bucket = name("config-logs");
  let roleArn;
  await t.step("role + delivery bucket", async () => {
    const iam = client(IAMClient), rn = name("config-role");
    roleArn = (await iam.send(new CreateRoleCommand({ RoleName: rn, AssumeRolePolicyDocument: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "config.amazonaws.com" }, Action: "sts:AssumeRole" }] }) }))).Role.Arn;
    t.cleanup("role", () => iam.send(new DeleteRoleCommand({ RoleName: rn })));
    const s3 = client(S3Client);
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    t.cleanup("bucket", () => s3.send(new DeleteBucketCommand({ Bucket: bucket })));
  }, { critical: true });
  await t.step("PutConfigurationRecorder (all supported types)", async () => {
    await cfg.send(new PutConfigurationRecorderCommand({ ConfigurationRecorder: { name: rec, roleARN: roleArn, recordingGroup: { allSupported: true, includeGlobalResourceTypes: true } } }));
    t.cleanup("recorder", () => cfg.send(new DeleteConfigurationRecorderCommand({ ConfigurationRecorderName: rec })));
    eq((await cfg.send(new DescribeConfigurationRecordersCommand({}))).ConfigurationRecorders[0].roleARN, roleArn, "recorder role");
  }, { critical: true });
  await t.step("PutDeliveryChannel to S3", async () => {
    await cfg.send(new PutDeliveryChannelCommand({ DeliveryChannel: { name: ch, s3BucketName: bucket, configSnapshotDeliveryProperties: { deliveryFrequency: "TwentyFour_Hours" } } }));
    t.cleanup("delivery channel", () => cfg.send(new DeleteDeliveryChannelCommand({ DeliveryChannelName: ch })));
    eq((await cfg.send(new DescribeDeliveryChannelsCommand({}))).DeliveryChannels[0].s3BucketName, bucket, "bucket");
  });
  await t.step("start/stop recorder", async () => {
    await cfg.send(new StartConfigurationRecorderCommand({ ConfigurationRecorderName: rec }));
    eq((await cfg.send(new DescribeConfigurationRecorderStatusCommand({}))).ConfigurationRecordersStatus[0].recording, true, "recording");
    await cfg.send(new StopConfigurationRecorderCommand({ ConfigurationRecorderName: rec }));
  });
  await t.step("managed config rule", async () => {
    const rn = name("s3-versioning");
    try { await cfg.send(new PutConfigRuleCommand({ ConfigRule: { ConfigRuleName: rn, Source: { Owner: "AWS", SourceIdentifier: "S3_BUCKET_VERSIONING_ENABLED" }, Scope: { ComplianceResourceTypes: ["AWS::S3::Bucket"] } } })); }
    catch (e) { if (/NotImplemented|UnknownOperation/.test(e.name)) throw new Skip("config rules not in LocalStack Community"); throw e; }
    t.cleanup("rule", () => cfg.send(new DeleteConfigRuleCommand({ ConfigRuleName: rn })));
    eq((await cfg.send(new DescribeConfigRulesCommand({ ConfigRuleNames: [rn] }))).ConfigRules[0].Source.SourceIdentifier, "S3_BUCKET_VERSIONING_ENABLED", "rule");
  });
  await t.finish();
}
