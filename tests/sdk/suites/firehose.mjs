import { FirehoseClient, CreateDeliveryStreamCommand, DescribeDeliveryStreamCommand, PutRecordCommand, PutRecordBatchCommand, ListDeliveryStreamsCommand, TagDeliveryStreamCommand, ListTagsForDeliveryStreamCommand, DeleteDeliveryStreamCommand } from "@aws-sdk/client-firehose";
import { S3Client, CreateBucketCommand, ListObjectsV2Command, GetObjectCommand, DeleteObjectsCommand, DeleteBucketCommand } from "@aws-sdk/client-s3";
import { IAMClient, CreateRoleCommand, DeleteRoleCommand } from "@aws-sdk/client-iam";
import { client, name, assert, eq, suite, waitFor } from "../lib.mjs";

export default async function run() {
  const t = suite("firehose", "Amazon Data Firehose -> S3");
  const fh = client(FirehoseClient), s3 = client(S3Client);
  const ds = name("events-to-s3"), bucket = name("firehose-sink");

  await t.step("sink bucket + delivery role", async () => {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    t.cleanup("bucket", async () => {
      const l = await s3.send(new ListObjectsV2Command({ Bucket: bucket }));
      if (l.Contents?.length) await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: l.Contents.map((o) => ({ Key: o.Key })) } }));
      await s3.send(new DeleteBucketCommand({ Bucket: bucket }));
    });
  }, { critical: true });
  await t.step(`CreateDeliveryStream ${ds} (DirectPut -> S3, 1s buffer)`, async () => {
    const iam = client(IAMClient), rn = name("firehose-role");
    const roleArn = (await iam.send(new CreateRoleCommand({ RoleName: rn, AssumeRolePolicyDocument: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "firehose.amazonaws.com" }, Action: "sts:AssumeRole" }] }) }))).Role.Arn;
    t.cleanup("role", () => iam.send(new DeleteRoleCommand({ RoleName: rn })));
    await fh.send(new CreateDeliveryStreamCommand({ DeliveryStreamName: ds, DeliveryStreamType: "DirectPut", ExtendedS3DestinationConfiguration: { BucketARN: `arn:aws:s3:::${bucket}`, RoleARN: roleArn, Prefix: "raw/", BufferingHints: { IntervalInSeconds: 1, SizeInMBs: 1 } } }));
    t.cleanup("delivery stream", () => fh.send(new DeleteDeliveryStreamCommand({ DeliveryStreamName: ds })));
    await waitFor(async () => (await fh.send(new DescribeDeliveryStreamCommand({ DeliveryStreamName: ds }))).DeliveryStreamDescription.DeliveryStreamStatus === "ACTIVE", { what: "ACTIVE" });
  }, { critical: true });
  await t.step("PutRecord + PutRecordBatch", async () => {
    await fh.send(new PutRecordCommand({ DeliveryStreamName: ds, Record: { Data: Buffer.from('{"n":0}\n') } }));
    const r = await fh.send(new PutRecordBatchCommand({ DeliveryStreamName: ds, Records: Array.from({ length: 9 }, (_, i) => ({ Data: Buffer.from(`{"n":${i + 1}}\n`) })) }));
    eq(r.FailedPutCount, 0, "batch accepted");
  });
  await t.step("records are delivered to S3 under the prefix", async () => {
    const body = await waitFor(async () => {
      const l = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: "raw/" }));
      if (!l.Contents?.length) return false;
      let all = "";
      for (const o of l.Contents) all += await (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: o.Key }))).Body.transformToString();
      return (all.match(/"n":/g) || []).length >= 10 && all;
    }, { timeout: 30000, what: "objects in S3" });
    assert(body.includes('{"n":9}'), "last record delivered");
  });
  await t.step("ListDeliveryStreams + tags", async () => {
    assert((await fh.send(new ListDeliveryStreamsCommand({}))).DeliveryStreamNames.includes(ds), "listed");
    await fh.send(new TagDeliveryStreamCommand({ DeliveryStreamName: ds, Tags: [{ Key: "app", Value: "openaws" }] }));
    eq((await fh.send(new ListTagsForDeliveryStreamCommand({ DeliveryStreamName: ds }))).Tags[0].Key, "app", "tag");
  });
  await t.finish();
}
