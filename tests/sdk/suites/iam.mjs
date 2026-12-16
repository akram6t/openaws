// IAM bootstrap + deep IAM / STS tests.
// The bootstrap runs with the admin ("root") keys, creates a dedicated IAM user with an admin policy and an access key,
// and from then on every suite signs its requests with that user's keys.
import {
  IAMClient, CreateUserCommand, GetUserCommand, PutUserPolicyCommand, CreateAccessKeyCommand, ListAccessKeysCommand,
  DeleteAccessKeyCommand, DeleteUserPolicyCommand, DeleteUserCommand, CreateRoleCommand, GetRoleCommand,
  PutRolePolicyCommand, GetRolePolicyCommand, CreatePolicyCommand, AttachRolePolicyCommand, ListAttachedRolePoliciesCommand,
  CreatePolicyVersionCommand, ListPolicyVersionsCommand, GetPolicyVersionCommand, DetachRolePolicyCommand, DeletePolicyVersionCommand,
  DeletePolicyCommand, DeleteRolePolicyCommand, DeleteRoleCommand, CreateGroupCommand, AddUserToGroupCommand, GetGroupCommand,
  AttachGroupPolicyCommand, DetachGroupPolicyCommand, RemoveUserFromGroupCommand, DeleteGroupCommand, CreateInstanceProfileCommand,
  AddRoleToInstanceProfileCommand, GetInstanceProfileCommand, RemoveRoleFromInstanceProfileCommand, DeleteInstanceProfileCommand,
  TagUserCommand, ListUserTagsCommand, UpdateAccessKeyCommand, SimulatePrincipalPolicyCommand, ListUsersCommand,
  UpdateAssumeRolePolicyCommand, CreateLoginProfileCommand, DeleteLoginProfileCommand, GetAccountSummaryCommand,
  ListRolesCommand, AttachUserPolicyCommand, DetachUserPolicyCommand,
} from "@aws-sdk/client-iam";
import { STSClient, GetCallerIdentityCommand, AssumeRoleCommand, GetSessionTokenCommand } from "@aws-sdk/client-sts";
import { S3Client, ListBucketsCommand, CreateBucketCommand, DeleteBucketCommand } from "@aws-sdk/client-s3";
import { client, session, ADMIN, name, assert, eq, suite, rejects, sleep, Skip } from "../lib.mjs";

export const ADMIN_POLICY = JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] });
const trust = (principal) => JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: principal, Action: "sts:AssumeRole" }] });

let bootUser;

export async function bootstrap() {
  const t = suite("iam-bootstrap", "IAM bootstrap: create the test user and switch to its keys");
  const iam = client(IAMClient, { credentials: ADMIN });
  const sts = client(STSClient, { credentials: ADMIN });
  bootUser = name("sdk-tester");
  await t.step("admin identity (sts:GetCallerIdentity)", async () => {
    const id = await sts.send(new GetCallerIdentityCommand({}));
    assert(/^\d{12}$/.test(id.Account), "12-digit account");
    session.accountId = id.Account;
  }, { critical: true });
  await t.step(`iam:CreateUser ${bootUser}`, async () => {
    const r = await iam.send(new CreateUserCommand({ UserName: bootUser, Path: "/openaws/", Tags: [{ Key: "purpose", Value: "sdk-tests" }] }));
    eq(r.User.UserName, bootUser, "user name");
    assert(r.User.Arn.endsWith(`user/openaws/${bootUser}`), "user ARN has path");
  }, { critical: true });
  await t.step("iam:PutUserPolicy (admin inline policy)", () =>
    iam.send(new PutUserPolicyCommand({ UserName: bootUser, PolicyName: "openaws-sdk-admin", PolicyDocument: ADMIN_POLICY })), { critical: true });
  await t.step("iam:CreateAccessKey", async () => {
    const { AccessKey } = await iam.send(new CreateAccessKeyCommand({ UserName: bootUser }));
    assert(AccessKey.AccessKeyId && AccessKey.SecretAccessKey, "key pair returned");
    eq(AccessKey.Status, "Active", "key status");
    session.creds = { accessKeyId: AccessKey.AccessKeyId, secretAccessKey: AccessKey.SecretAccessKey };
  }, { critical: true });
  await t.step("signed as the IAM user (sts:GetCallerIdentity with user keys)", async () => {
    const id = await client(STSClient).send(new GetCallerIdentityCommand({}));
    assert(id.Arn.endsWith(`:user/openaws/${bootUser}`), `caller is the IAM user, got ${id.Arn}`);
    eq(id.Account, session.accountId, "same account");
    session.userArn = id.Arn;
  }, { critical: true });
  return !!session.userArn;
}

export async function teardown() {
  if (!bootUser) return;
  const t = suite("iam-bootstrap", "IAM teardown: remove the test user");
  const iam = client(IAMClient, { credentials: ADMIN });
  await t.step("iam:DeleteAccessKey", async () => {
    const { AccessKeyMetadata } = await iam.send(new ListAccessKeysCommand({ UserName: bootUser }));
    for (const k of AccessKeyMetadata) await iam.send(new DeleteAccessKeyCommand({ UserName: bootUser, AccessKeyId: k.AccessKeyId }));
  });
  await t.step("iam:DeleteUserPolicy", () => iam.send(new DeleteUserPolicyCommand({ UserName: bootUser, PolicyName: "openaws-sdk-admin" })));
  await t.step("iam:DeleteUser", () => iam.send(new DeleteUserCommand({ UserName: bootUser })));
  await t.step("user is gone", () => rejects(iam.send(new GetUserCommand({ UserName: bootUser })), "NoSuchEntityException", "GetUser"));
}

export default async function run() {
  const t = suite("iam", "IAM and STS (as the IAM user)");
  const iam = client(IAMClient);
  const sts = client(STSClient);
  const role = name("app-role"), group = name("devs"), profile = name("ec2-profile"), ro = name("readonly");
  let policyArn, roleArn, roKey;

  await t.step("iam:GetUser (self)", async () => {
    const r = await iam.send(new GetUserCommand({}));
    assert(session.userArn.endsWith(r.User.UserName), "GetUser without a name returns the caller");
  });
  await t.step("iam:GetAccountSummary", async () => {
    const r = await iam.send(new GetAccountSummaryCommand({}));
    assert(r.SummaryMap && r.SummaryMap.Users >= 1, "summary counts users");
  });
  await t.step("iam:CreateRole with trust policy", async () => {
    const r = await iam.send(new CreateRoleCommand({
      RoleName: role, AssumeRolePolicyDocument: trust({ AWS: `arn:aws:iam::${session.accountId}:root` }),
      Description: "OpenAWS SDK test role", MaxSessionDuration: 7200, Tags: [{ Key: "team", Value: "qa" }],
    }));
    roleArn = r.Role.Arn;
    eq(r.Role.MaxSessionDuration, 7200, "max session duration");
  }, { critical: true });
  t.cleanup("role", () => iam.send(new DeleteRoleCommand({ RoleName: role })));
  await t.step("iam:GetRole returns decoded trust policy", async () => {
    const r = await iam.send(new GetRoleCommand({ RoleName: role }));
    const doc = JSON.parse(decodeURIComponent(r.Role.AssumeRolePolicyDocument));
    eq(doc.Statement[0].Action, "sts:AssumeRole", "trust action");
  });
  await t.step("iam:UpdateAssumeRolePolicy", () =>
    iam.send(new UpdateAssumeRolePolicyCommand({ RoleName: role, PolicyDocument: trust({ AWS: `arn:aws:iam::${session.accountId}:root`, Service: "ec2.amazonaws.com" }) })));
  await t.step("iam:PutRolePolicy + GetRolePolicy", async () => {
    const doc = { Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: ["s3:ListAllMyBuckets"], Resource: "*" }] };
    t.cleanup("role inline policy", () => iam.send(new DeleteRolePolicyCommand({ RoleName: role, PolicyName: "list-buckets" })));
    await iam.send(new PutRolePolicyCommand({ RoleName: role, PolicyName: "list-buckets", PolicyDocument: JSON.stringify(doc) }));
    const r = await iam.send(new GetRolePolicyCommand({ RoleName: role, PolicyName: "list-buckets" }));
    eq(JSON.parse(decodeURIComponent(r.PolicyDocument)).Statement[0].Action, ["s3:ListAllMyBuckets"], "inline policy round-trips");
  });
  await t.step("iam:CreatePolicy (managed) + AttachRolePolicy", async () => {
    const r = await iam.send(new CreatePolicyCommand({ PolicyName: name("sqs-read"), Path: "/openaws/", PolicyDocument: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "sqs:ReceiveMessage", Resource: "*" }] }) }));
    policyArn = r.Policy.Arn;
    t.cleanup("managed policy", () => iam.send(new DeletePolicyCommand({ PolicyArn: policyArn })));
    await iam.send(new AttachRolePolicyCommand({ RoleName: role, PolicyArn: policyArn }));
    t.cleanup("detach role policy", () => iam.send(new DetachRolePolicyCommand({ RoleName: role, PolicyArn: policyArn })));
    const a = await iam.send(new ListAttachedRolePoliciesCommand({ RoleName: role }));
    assert(a.AttachedPolicies.some((p) => p.PolicyArn === policyArn), "policy attached");
  });
  await t.step("policy versions: create v2 as default, list, get, delete v1", async () => {
    await iam.send(new CreatePolicyVersionCommand({ PolicyArn: policyArn, SetAsDefault: true, PolicyDocument: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: ["sqs:ReceiveMessage", "sqs:GetQueueAttributes"], Resource: "*" }] }) }));
    const v = await iam.send(new ListPolicyVersionsCommand({ PolicyArn: policyArn }));
    eq(v.Versions.length, 2, "two versions");
    const def = v.Versions.find((x) => x.IsDefaultVersion);
    eq(def.VersionId, "v2", "v2 is default");
    const g = await iam.send(new GetPolicyVersionCommand({ PolicyArn: policyArn, VersionId: "v2" }));
    assert(decodeURIComponent(g.PolicyVersion.Document).includes("GetQueueAttributes"), "v2 document");
    await iam.send(new DeletePolicyVersionCommand({ PolicyArn: policyArn, VersionId: "v1" }));
  });
  await t.step("iam:CreateGroup + AddUserToGroup + AttachGroupPolicy", async () => {
    await iam.send(new CreateGroupCommand({ GroupName: group }));
    t.cleanup("group", () => iam.send(new DeleteGroupCommand({ GroupName: group })));
    await iam.send(new CreateUserCommand({ UserName: ro }));
    t.cleanup("readonly user", () => iam.send(new DeleteUserCommand({ UserName: ro })));
    await iam.send(new AddUserToGroupCommand({ GroupName: group, UserName: ro }));
    t.cleanup("remove user from group", () => iam.send(new RemoveUserFromGroupCommand({ GroupName: group, UserName: ro })));
    await iam.send(new AttachGroupPolicyCommand({ GroupName: group, PolicyArn: policyArn }));
    t.cleanup("detach group policy", () => iam.send(new DetachGroupPolicyCommand({ GroupName: group, PolicyArn: policyArn })));
    const g = await iam.send(new GetGroupCommand({ GroupName: group }));
    eq(g.Users.map((u) => u.UserName), [ro], "group members");
  });
  await t.step("iam:TagUser + ListUserTags", async () => {
    await iam.send(new TagUserCommand({ UserName: ro, Tags: [{ Key: "env", Value: "dev" }] }));
    const r = await iam.send(new ListUserTagsCommand({ UserName: ro }));
    assert(r.Tags.some((x) => x.Key === "env" && x.Value === "dev"), "tag present");
  });
  await t.step("iam:CreateLoginProfile (console password)", async () => {
    await iam.send(new CreateLoginProfileCommand({ UserName: ro, Password: "OpenAWS-Test-123!", PasswordResetRequired: true }));
    t.cleanup("login profile", () => iam.send(new DeleteLoginProfileCommand({ UserName: ro })));
  });
  await t.step("access key lifecycle: create, deactivate, list", async () => {
    const { AccessKey } = await iam.send(new CreateAccessKeyCommand({ UserName: ro }));
    roKey = AccessKey;
    t.cleanup("readonly access key", () => iam.send(new DeleteAccessKeyCommand({ UserName: ro, AccessKeyId: AccessKey.AccessKeyId })));
    await iam.send(new UpdateAccessKeyCommand({ UserName: ro, AccessKeyId: AccessKey.AccessKeyId, Status: "Inactive" }));
    const l = await iam.send(new ListAccessKeysCommand({ UserName: ro }));
    eq(l.AccessKeyMetadata.find((k) => k.AccessKeyId === AccessKey.AccessKeyId).Status, "Inactive", "key deactivated");
    await iam.send(new UpdateAccessKeyCommand({ UserName: ro, AccessKeyId: AccessKey.AccessKeyId, Status: "Active" }));
  });
  await t.step("iam:AttachUserPolicy (AWS managed ReadOnlyAccess)", async () => {
    const arn = "arn:aws:iam::aws:policy/ReadOnlyAccess";
    await iam.send(new AttachUserPolicyCommand({ UserName: ro, PolicyArn: arn }));
    t.cleanup("detach ReadOnlyAccess", () => iam.send(new DetachUserPolicyCommand({ UserName: ro, PolicyArn: arn })));
  });
  await t.step("iam:SimulatePrincipalPolicy (allowed vs implicit deny)", async () => {
    const r = await iam.send(new SimulatePrincipalPolicyCommand({ PolicySourceArn: roleArn, ActionNames: ["s3:ListAllMyBuckets", "s3:DeleteBucket"], ResourceArns: ["*"] }));
    const d = Object.fromEntries(r.EvaluationResults.map((x) => [x.EvalActionName, x.EvalDecision]));
    eq(d["s3:ListAllMyBuckets"], "allowed", "ListAllMyBuckets decision");
    assert(d["s3:DeleteBucket"] !== "allowed", "DeleteBucket not allowed");
  });
  await t.step("instance profile with role", async () => {
    await iam.send(new CreateInstanceProfileCommand({ InstanceProfileName: profile }));
    t.cleanup("instance profile", () => iam.send(new DeleteInstanceProfileCommand({ InstanceProfileName: profile })));
    await iam.send(new AddRoleToInstanceProfileCommand({ InstanceProfileName: profile, RoleName: role }));
    t.cleanup("remove role from profile", () => iam.send(new RemoveRoleFromInstanceProfileCommand({ InstanceProfileName: profile, RoleName: role })));
    const r = await iam.send(new GetInstanceProfileCommand({ InstanceProfileName: profile }));
    eq(r.InstanceProfile.Roles[0].RoleName, role, "role in profile");
  });
  await t.step("iam:ListUsers / ListRoles with path prefix", async () => {
    const u = await iam.send(new ListUsersCommand({ PathPrefix: "/openaws/" }));
    assert(u.Users.some((x) => session.userArn.endsWith(x.UserName)), "test user listed under /openaws/");
    const r = await iam.send(new ListRolesCommand({}));
    assert(r.Roles.some((x) => x.RoleName === role), "role listed");
  });
  await t.step("sts:AssumeRole and call S3 with temporary credentials", async () => {
    const r = await sts.send(new AssumeRoleCommand({ RoleArn: roleArn, RoleSessionName: "openaws-sdk", DurationSeconds: 900, Tags: [{ Key: "run", Value: "sdk" }] }));
    const c = r.Credentials;
    assert(c.AccessKeyId && c.SessionToken && c.Expiration, "temporary credentials");
    assert(r.AssumedRoleUser.Arn.includes(`assumed-role/${role}/openaws-sdk`), "assumed-role ARN");
    const temp = { accessKeyId: c.AccessKeyId, secretAccessKey: c.SecretAccessKey, sessionToken: c.SessionToken };
    const who = await client(STSClient, { credentials: temp }).send(new GetCallerIdentityCommand({}));
    assert(who.Arn.includes(`assumed-role/${role}`), `identity with temp creds, got ${who.Arn}`);
    const b = await client(S3Client, { credentials: temp }).send(new ListBucketsCommand({}));
    assert(Array.isArray(b.Buckets), "S3 call with role credentials");
  });
  await t.step("sts:GetSessionToken", async () => {
    const r = await sts.send(new GetSessionTokenCommand({ DurationSeconds: 900 }));
    assert(r.Credentials.SessionToken, "session token");
  });
  await t.step("second IAM user's keys sign requests as that user", async () => {
    await sleep(200);
    const who = await client(STSClient, { credentials: { accessKeyId: roKey.AccessKeyId, secretAccessKey: roKey.SecretAccessKey } }).send(new GetCallerIdentityCommand({}));
    assert(who.Arn.endsWith(`:user/${ro}`), `identity is readonly user, got ${who.Arn}`);
  });
  await t.step("policy enforcement: read-only user cannot create a bucket", async () => {
    const roS3 = client(S3Client, { credentials: { accessKeyId: roKey.AccessKeyId, secretAccessKey: roKey.SecretAccessKey } });
    const b = name("denied");
    await roS3.send(new ListBucketsCommand({}));
    try { await roS3.send(new CreateBucketCommand({ Bucket: b })); }
    catch (e) { if (/AccessDenied/.test(e.name)) return; throw e; }
    await client(S3Client).send(new DeleteBucketCommand({ Bucket: b }));
    throw new Skip("IAM policies are not enforced (LocalStack Pro with ENFORCE_IAM=1 enforces them)");
  });
  await t.finish();
}
