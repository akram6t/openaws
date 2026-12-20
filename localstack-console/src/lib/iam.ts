/* eslint-disable @typescript-eslint/no-explicit-any */
// Shared IAM helpers used by the IAM console pages.
import { paginate } from "@/lib/connection";

type Aws = <T = any>(service: string, operation: string, input?: Record<string, unknown>) => Promise<T>;
export type Principal = "user" | "role" | "group";

export const policyDoc = (statements: unknown[]) => JSON.stringify({ Version: "2012-10-17", Statement: statements }, null, 2);

export const TRUSTED_SERVICES = [
  { value: "lambda.amazonaws.com", label: "Lambda" }, { value: "ec2.amazonaws.com", label: "EC2" }, { value: "states.amazonaws.com", label: "Step Functions" },
  { value: "ecs-tasks.amazonaws.com", label: "Elastic Container Service Task" }, { value: "apigateway.amazonaws.com", label: "API Gateway" },
  { value: "events.amazonaws.com", label: "EventBridge" }, { value: "scheduler.amazonaws.com", label: "EventBridge Scheduler" },
  { value: "firehose.amazonaws.com", label: "Kinesis Firehose" }, { value: "sns.amazonaws.com", label: "SNS" }, { value: "cloudformation.amazonaws.com", label: "CloudFormation" },
  { value: "glue.amazonaws.com", label: "Glue" }, { value: "sagemaker.amazonaws.com", label: "SageMaker" }, { value: "codebuild.amazonaws.com", label: "CodeBuild" },
];

export function trustPolicy(kind: "service" | "account" | "web" | "custom", opts: { service?: string; account?: string; externalId?: string; mfa?: boolean; provider?: string; audience?: string; custom?: string }) {
  if (kind === "custom") return opts.custom ?? "";
  if (kind === "service") return policyDoc([{ Effect: "Allow", Principal: { Service: opts.service }, Action: "sts:AssumeRole" }]);
  if (kind === "web") return policyDoc([{ Effect: "Allow", Principal: { Federated: opts.provider }, Action: "sts:AssumeRoleWithWebIdentity", Condition: { StringEquals: { [`${(opts.provider ?? "").replace(/^arn:aws:iam::\d+:oidc-provider\//, "")}:aud`]: opts.audience } } }]);
  const cond: Record<string, unknown> = {};
  if (opts.externalId) cond.StringEquals = { "sts:ExternalId": opts.externalId };
  if (opts.mfa) cond.Bool = { "aws:MultiFactorAuthPresent": "true" };
  return policyDoc([{ Effect: "Allow", Principal: { AWS: `arn:aws:iam::${opts.account}:root` }, Action: "sts:AssumeRole", ...(Object.keys(cond).length ? { Condition: cond } : {}) }]);
}

const cap = (p: Principal) => (p === "user" ? "User" : p === "role" ? "Role" : "Group");
const nameKey = (p: Principal) => `${cap(p)}Name`;

export async function attachedPolicies(aws: Aws, p: Principal, name: string) {
  return paginate(aws, "iam", `ListAttached${cap(p)}Policies`, { [nameKey(p)]: name }, "AttachedPolicies", "Marker", "Marker");
}
export async function inlinePolicies(aws: Aws, p: Principal, name: string): Promise<{ PolicyName: string; Document: any }[]> {
  const names: string[] = (await aws("iam", `List${cap(p)}Policies`, { [nameKey(p)]: name })).PolicyNames ?? [];
  return Promise.all(names.map(async (n) => {
    const d = await aws("iam", `Get${cap(p)}Policy`, { [nameKey(p)]: name, PolicyName: n });
    return { PolicyName: n, Document: parseDoc(d.PolicyDocument) };
  }));
}
export const attach = (aws: Aws, p: Principal, name: string, arn: string) => aws("iam", `Attach${cap(p)}Policy`, { [nameKey(p)]: name, PolicyArn: arn });
export const detach = (aws: Aws, p: Principal, name: string, arn: string) => aws("iam", `Detach${cap(p)}Policy`, { [nameKey(p)]: name, PolicyArn: arn });
export const putInline = (aws: Aws, p: Principal, name: string, policyName: string, doc: string) => aws("iam", `Put${cap(p)}Policy`, { [nameKey(p)]: name, PolicyName: policyName, PolicyDocument: doc });
export const deleteInline = (aws: Aws, p: Principal, name: string, policyName: string) => aws("iam", `Delete${cap(p)}Policy`, { [nameKey(p)]: name, PolicyName: policyName });

/** Policy documents come back URL-encoded from some backends. */
export function parseDoc(d: any) {
  if (!d || typeof d !== "string") return d;
  try { return JSON.parse(d); } catch { try { return JSON.parse(decodeURIComponent(d)); } catch { return d; } }
}

export async function deleteUser(aws: Aws, user: string) {
  for (const p of await attachedPolicies(aws, "user", user)) await detach(aws, "user", user, p.PolicyArn);
  for (const p of (await aws("iam", "ListUserPolicies", { UserName: user })).PolicyNames ?? []) await deleteInline(aws, "user", user, p);
  for (const k of (await aws("iam", "ListAccessKeys", { UserName: user })).AccessKeyMetadata ?? []) await aws("iam", "DeleteAccessKey", { UserName: user, AccessKeyId: k.AccessKeyId });
  for (const g of (await aws("iam", "ListGroupsForUser", { UserName: user })).Groups ?? []) await aws("iam", "RemoveUserFromGroup", { UserName: user, GroupName: g.GroupName });
  for (const c of (await aws("iam", "ListSSHPublicKeys", { UserName: user }).catch(() => ({}))).SSHPublicKeys ?? []) await aws("iam", "DeleteSSHPublicKey", { UserName: user, SSHPublicKeyId: c.SSHPublicKeyId });
  for (const c of (await aws("iam", "ListServiceSpecificCredentials", { UserName: user }).catch(() => ({}))).ServiceSpecificCredentials ?? []) await aws("iam", "DeleteServiceSpecificCredential", { UserName: user, ServiceSpecificCredentialId: c.ServiceSpecificCredentialId });
  await aws("iam", "DeleteLoginProfile", { UserName: user }).catch(() => {});
  await aws("iam", "DeleteUser", { UserName: user });
}

export async function deleteRole(aws: Aws, role: string) {
  for (const p of await attachedPolicies(aws, "role", role)) await detach(aws, "role", role, p.PolicyArn);
  for (const p of (await aws("iam", "ListRolePolicies", { RoleName: role })).PolicyNames ?? []) await deleteInline(aws, "role", role, p);
  for (const ip of (await aws("iam", "ListInstanceProfilesForRole", { RoleName: role }).catch(() => ({}))).InstanceProfiles ?? []) await aws("iam", "RemoveRoleFromInstanceProfile", { RoleName: role, InstanceProfileName: ip.InstanceProfileName });
  await aws("iam", "DeleteRolePermissionsBoundary", { RoleName: role }).catch(() => {});
  await aws("iam", "DeleteRole", { RoleName: role });
}

export async function deleteGroup(aws: Aws, group: string) {
  for (const p of await attachedPolicies(aws, "group", group)) await detach(aws, "group", group, p.PolicyArn);
  for (const p of (await aws("iam", "ListGroupPolicies", { GroupName: group })).PolicyNames ?? []) await deleteInline(aws, "group", group, p);
  for (const u of (await aws("iam", "GetGroup", { GroupName: group })).Users ?? []) await aws("iam", "RemoveUserFromGroup", { GroupName: group, UserName: u.UserName });
  await aws("iam", "DeleteGroup", { GroupName: group });
}

export async function deletePolicy(aws: Aws, arn: string) {
  const e = await aws("iam", "ListEntitiesForPolicy", { PolicyArn: arn });
  for (const u of e.PolicyUsers ?? []) await detach(aws, "user", u.UserName, arn);
  for (const r of e.PolicyRoles ?? []) await detach(aws, "role", r.RoleName, arn);
  for (const g of e.PolicyGroups ?? []) await detach(aws, "group", g.GroupName, arn);
  for (const v of (await aws("iam", "ListPolicyVersions", { PolicyArn: arn })).Versions ?? []) if (!v.IsDefaultVersion) await aws("iam", "DeletePolicyVersion", { PolicyArn: arn, VersionId: v.VersionId });
  await aws("iam", "DeletePolicy", { PolicyArn: arn });
}

export const isAwsManaged = (arn: string) => arn.startsWith("arn:aws:iam::aws:policy/");
export const ago = (d?: string | Date) => {
  if (!d) return "-";
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "Now";
  if (s < 3600) return `${Math.floor(s / 60)} minutes ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hours ago`;
  return `${Math.floor(s / 86400)} days ago`;
};
