import { S3ControlClient, PutPublicAccessBlockCommand, GetPublicAccessBlockCommand, DeletePublicAccessBlockCommand, ListAccessPointsCommand } from "@aws-sdk/client-s3-control";
import { client, session, eq, assert, suite, ENDPOINT } from "../lib.mjs";

export default async function run() {
  const t = suite("s3control", "S3 Control (account-level)");
  // S3 Control prefixes the host with "{AccountId}." -- point the SDK at a host that resolves locally.
  const u = new URL(ENDPOINT);
  const host = u.hostname === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) ? "localhost.localstack.cloud" : u.hostname;
  const s3c = client(S3ControlClient, { extra: { endpoint: `${u.protocol}//${host}:${u.port || 4566}` } });
  const AccountId = session.accountId;
  await t.step("PutPublicAccessBlock (account)", () => s3c.send(new PutPublicAccessBlockCommand({ AccountId, PublicAccessBlockConfiguration: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: false, RestrictPublicBuckets: false } })));
  await t.step("GetPublicAccessBlock (account)", async () => {
    const r = await s3c.send(new GetPublicAccessBlockCommand({ AccountId }));
    eq(r.PublicAccessBlockConfiguration.BlockPublicAcls, true, "BlockPublicAcls");
    eq(r.PublicAccessBlockConfiguration.BlockPublicPolicy, false, "BlockPublicPolicy");
  });
  await t.step("DeletePublicAccessBlock (account)", () => s3c.send(new DeletePublicAccessBlockCommand({ AccountId })));
  await t.step("ListAccessPoints", async () => {
    const r = await s3c.send(new ListAccessPointsCommand({ AccountId }));
    assert(Array.isArray(r.AccessPointList ?? []), "list");
  });
  await t.finish();
}
