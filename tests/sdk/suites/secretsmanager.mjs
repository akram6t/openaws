import {
  SecretsManagerClient, CreateSecretCommand, GetSecretValueCommand, PutSecretValueCommand, DescribeSecretCommand, ListSecretsCommand,
  UpdateSecretCommand, TagResourceCommand, UntagResourceCommand, ListSecretVersionIdsCommand, DeleteSecretCommand, RestoreSecretCommand,
  UpdateSecretVersionStageCommand, PutResourcePolicyCommand, GetResourcePolicyCommand, GetRandomPasswordCommand, BatchGetSecretValueCommand,
} from "@aws-sdk/client-secrets-manager";
import { KMSClient, CreateKeyCommand, ScheduleKeyDeletionCommand } from "@aws-sdk/client-kms";
import { client, name, assert, eq, suite, rejects, session } from "../lib.mjs";

export default async function run() {
  const t = suite("secretsmanager", "Secrets Manager");
  const sm = client(SecretsManagerClient);
  const sname = `openaws/${name("db")}`, bin = `openaws/${name("cert")}`;
  let arn, v2;

  await t.step(`CreateSecret ${sname} (JSON string, customer KMS key, tags)`, async () => {
    const kms = client(KMSClient);
    const keyId = (await kms.send(new CreateKeyCommand({ Description: "secrets key" }))).KeyMetadata.KeyId;
    t.cleanup("kms key", () => kms.send(new ScheduleKeyDeletionCommand({ KeyId: keyId, PendingWindowInDays: 7 })));
    const r = await sm.send(new CreateSecretCommand({ Name: sname, Description: "DB creds", KmsKeyId: keyId, SecretString: JSON.stringify({ user: "admin", password: "p1" }), Tags: [{ Key: "app", Value: "openaws" }] }));
    arn = r.ARN;
    t.cleanup("secret", () => sm.send(new DeleteSecretCommand({ SecretId: sname, ForceDeleteWithoutRecovery: true })));
  }, { critical: true });
  await t.step("GetSecretValue by name and by ARN", async () => {
    eq(JSON.parse((await sm.send(new GetSecretValueCommand({ SecretId: sname }))).SecretString).password, "p1", "by name");
    eq((await sm.send(new GetSecretValueCommand({ SecretId: arn }))).Name, sname, "by arn");
  });
  await t.step("PutSecretValue creates AWSCURRENT, old becomes AWSPREVIOUS", async () => {
    v2 = (await sm.send(new PutSecretValueCommand({ SecretId: sname, SecretString: JSON.stringify({ user: "admin", password: "p2" }) }))).VersionId;
    eq(JSON.parse((await sm.send(new GetSecretValueCommand({ SecretId: sname }))).SecretString).password, "p2", "current");
    eq(JSON.parse((await sm.send(new GetSecretValueCommand({ SecretId: sname, VersionStage: "AWSPREVIOUS" }))).SecretString).password, "p1", "previous");
  });
  await t.step("ListSecretVersionIds", async () => {
    const r = await sm.send(new ListSecretVersionIdsCommand({ SecretId: sname }));
    assert(r.Versions.length >= 2, "two versions");
    assert(r.Versions.find((v) => v.VersionId === v2).VersionStages.includes("AWSCURRENT"), "v2 is current");
  });
  await t.step("custom staging label", async () => {
    await sm.send(new UpdateSecretVersionStageCommand({ SecretId: sname, VersionStage: "BLUE", MoveToVersionId: v2 }));
    eq((await sm.send(new GetSecretValueCommand({ SecretId: sname, VersionStage: "BLUE" }))).VersionId, v2, "BLUE stage");
  });
  await t.step("UpdateSecret description + DescribeSecret", async () => {
    await sm.send(new UpdateSecretCommand({ SecretId: sname, Description: "Primary DB" }));
    const d = await sm.send(new DescribeSecretCommand({ SecretId: sname }));
    eq(d.Description, "Primary DB", "description");
    assert(d.Tags.some((x) => x.Key === "app"), "tags in describe");
  });
  await t.step("binary secret", async () => {
    await sm.send(new CreateSecretCommand({ Name: bin, SecretBinary: Buffer.from([1, 2, 3, 250]) }));
    t.cleanup("binary secret", () => sm.send(new DeleteSecretCommand({ SecretId: bin, ForceDeleteWithoutRecovery: true })));
    eq([...(await sm.send(new GetSecretValueCommand({ SecretId: bin }))).SecretBinary], [1, 2, 3, 250], "binary round-trip");
  });
  await t.step("BatchGetSecretValue", async () => {
    const r = await sm.send(new BatchGetSecretValueCommand({ SecretIdList: [sname, bin] }));
    eq(r.SecretValues.length, 2, "batch count");
  });
  await t.step("ListSecrets with name filter", async () => {
    const r = await sm.send(new ListSecretsCommand({ Filters: [{ Key: "name", Values: ["openaws/"] }] }));
    assert(r.SecretList.some((s) => s.Name === sname), "filtered list");
  });
  await t.step("tag / untag", async () => {
    await sm.send(new TagResourceCommand({ SecretId: sname, Tags: [{ Key: "env", Value: "test" }] }));
    await sm.send(new UntagResourceCommand({ SecretId: sname, TagKeys: ["app"] }));
    const tags = (await sm.send(new DescribeSecretCommand({ SecretId: sname }))).Tags.map((x) => x.Key);
    eq(tags, ["env"], "tags after untag");
  });
  await t.step("resource policy", async () => {
    await sm.send(new PutResourcePolicyCommand({ SecretId: sname, ResourcePolicy: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { AWS: session.userArn }, Action: "secretsmanager:GetSecretValue", Resource: "*" }] }) }));
    assert(JSON.parse((await sm.send(new GetResourcePolicyCommand({ SecretId: sname }))).ResourcePolicy).Statement, "policy stored");
  });
  await t.step("GetRandomPassword", async () => {
    const p = (await sm.send(new GetRandomPasswordCommand({ PasswordLength: 24, ExcludePunctuation: true }))).RandomPassword;
    eq(p.length, 24, "length");
    assert(/^[A-Za-z0-9]+$/.test(p), "no punctuation");
  });
  await t.step("soft delete blocks reads, RestoreSecret brings it back", async () => {
    await sm.send(new DeleteSecretCommand({ SecretId: sname, RecoveryWindowInDays: 7 }));
    await rejects(sm.send(new GetSecretValueCommand({ SecretId: sname })), "InvalidRequestException", "read while deleted");
    await sm.send(new RestoreSecretCommand({ SecretId: sname }));
    assert((await sm.send(new GetSecretValueCommand({ SecretId: sname }))).SecretString, "readable after restore");
  });
  await t.step("missing secret -> ResourceNotFoundException", () => rejects(sm.send(new GetSecretValueCommand({ SecretId: "openaws/none-" + Date.now() })), "ResourceNotFoundException", "missing"));
  await t.finish();
}
