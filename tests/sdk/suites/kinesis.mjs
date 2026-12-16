import {
  KinesisClient, CreateStreamCommand, DescribeStreamSummaryCommand, ListShardsCommand, PutRecordCommand, PutRecordsCommand, GetShardIteratorCommand,
  GetRecordsCommand, AddTagsToStreamCommand, ListTagsForStreamCommand, IncreaseStreamRetentionPeriodCommand, UpdateShardCountCommand,
  RegisterStreamConsumerCommand, DescribeStreamConsumerCommand, DeregisterStreamConsumerCommand, StartStreamEncryptionCommand, DeleteStreamCommand, ListStreamsCommand,
} from "@aws-sdk/client-kinesis";
import { client, name, assert, eq, suite, waitFor } from "../lib.mjs";

export default async function run() {
  const t = suite("kinesis", "Amazon Kinesis Data Streams");
  const k = client(KinesisClient);
  const s = name("clicks");
  let arn;
  const active = () => waitFor(async () => { const d = await k.send(new DescribeStreamSummaryCommand({ StreamName: s })); return d.StreamDescriptionSummary.StreamStatus === "ACTIVE" && d.StreamDescriptionSummary; }, { what: "stream ACTIVE" });

  await t.step(`CreateStream ${s} (2 shards) and wait ACTIVE`, async () => {
    await k.send(new CreateStreamCommand({ StreamName: s, ShardCount: 2 }));
    t.cleanup("stream", () => k.send(new DeleteStreamCommand({ StreamName: s, EnforceConsumerDeletion: true })));
    arn = (await active()).StreamARN;
  }, { critical: true });
  await t.step("ListStreams + ListShards", async () => {
    assert((await k.send(new ListStreamsCommand({}))).StreamNames.includes(s), "listed");
    eq((await k.send(new ListShardsCommand({ StreamName: s }))).Shards.length, 2, "two shards");
  });
  const sent = new Map();
  await t.step("PutRecord with explicit partition key", async () => {
    const r = await k.send(new PutRecordCommand({ StreamName: s, PartitionKey: "user-1", Data: Buffer.from(JSON.stringify({ page: "/home" })) }));
    assert(r.ShardId && r.SequenceNumber, "shard + sequence");
    sent.set(r.SequenceNumber, "/home");
  });
  await t.step("PutRecords batch (50) spread across shards", async () => {
    const r = await k.send(new PutRecordsCommand({ StreamName: s, Records: Array.from({ length: 50 }, (_, i) => ({ PartitionKey: `user-${i}`, Data: Buffer.from(JSON.stringify({ page: `/p/${i}` })) })) }));
    eq(r.FailedRecordCount, 0, "no failures");
    eq(new Set(r.Records.map((x) => x.ShardId)).size, 2, "both shards used");
  });
  await t.step("GetRecords from every shard (TRIM_HORIZON) returns all 51", async () => {
    const shards = (await k.send(new ListShardsCommand({ StreamName: s }))).Shards;
    let total = 0;
    for (const sh of shards) {
      let it = (await k.send(new GetShardIteratorCommand({ StreamName: s, ShardId: sh.ShardId, ShardIteratorType: "TRIM_HORIZON" }))).ShardIterator;
      for (let i = 0; i < 5 && it; i++) {
        const r = await k.send(new GetRecordsCommand({ ShardIterator: it, Limit: 1000 }));
        total += r.Records.length;
        for (const rec of r.Records) JSON.parse(Buffer.from(rec.Data).toString());
        if (!r.Records.length) break;
        it = r.NextShardIterator;
      }
    }
    eq(total, 51, "records read back");
  });
  await t.step("AT_SEQUENCE_NUMBER iterator reads the exact record", async () => {
    const [seq, page] = [...sent.entries()][0];
    const shards = (await k.send(new ListShardsCommand({ StreamName: s }))).Shards;
    for (const sh of shards) {
      try {
        const it = (await k.send(new GetShardIteratorCommand({ StreamName: s, ShardId: sh.ShardId, ShardIteratorType: "AT_SEQUENCE_NUMBER", StartingSequenceNumber: seq }))).ShardIterator;
        const r = await k.send(new GetRecordsCommand({ ShardIterator: it, Limit: 1 }));
        if (r.Records[0]?.SequenceNumber === seq) { eq(JSON.parse(Buffer.from(r.Records[0].Data).toString()).page, page, "record body"); return; }
      } catch { /* wrong shard */ }
    }
    throw new Error("record not found by sequence number");
  });
  await t.step("tags + retention", async () => {
    await k.send(new AddTagsToStreamCommand({ StreamName: s, Tags: { app: "openaws" } }));
    eq((await k.send(new ListTagsForStreamCommand({ StreamName: s }))).Tags[0].Key, "app", "tag");
    await k.send(new IncreaseStreamRetentionPeriodCommand({ StreamName: s, RetentionPeriodHours: 48 }));
    eq((await active()).RetentionPeriodHours, 48, "retention");
  });
  await t.step("server-side encryption with KMS", async () => {
    await k.send(new StartStreamEncryptionCommand({ StreamName: s, EncryptionType: "KMS", KeyId: "alias/aws/kinesis" }));
    eq((await active()).EncryptionType, "KMS", "encryption");
  });
  await t.step("enhanced fan-out consumer register/describe/deregister", async () => {
    const c = await k.send(new RegisterStreamConsumerCommand({ StreamARN: arn, ConsumerName: "analytics" }));
    await waitFor(async () => (await k.send(new DescribeStreamConsumerCommand({ ConsumerARN: c.Consumer.ConsumerARN }))).ConsumerDescription.ConsumerStatus === "ACTIVE", { what: "consumer ACTIVE" });
    await k.send(new DeregisterStreamConsumerCommand({ ConsumerARN: c.Consumer.ConsumerARN }));
  });
  await t.step("UpdateShardCount 2 -> 4 (resharding)", async () => {
    await k.send(new UpdateShardCountCommand({ StreamName: s, TargetShardCount: 4, ScalingType: "UNIFORM_SCALING" }));
    eq((await active()).OpenShardCount, 4, "open shards");
  });
  await t.finish();
}
