import {
  CloudWatchLogsClient, CreateLogGroupCommand, PutRetentionPolicyCommand, DescribeLogGroupsCommand, CreateLogStreamCommand, DescribeLogStreamsCommand,
  PutLogEventsCommand, GetLogEventsCommand, FilterLogEventsCommand, PutMetricFilterCommand, DescribeMetricFiltersCommand, DeleteMetricFilterCommand,
  TagLogGroupCommand, ListTagsLogGroupCommand, DeleteLogStreamCommand, DeleteLogGroupCommand, PutSubscriptionFilterCommand, DescribeSubscriptionFiltersCommand,
  DeleteSubscriptionFilterCommand, StartQueryCommand,
} from "@aws-sdk/client-cloudwatch-logs";
import { KinesisClient, CreateStreamCommand, DescribeStreamSummaryCommand, DeleteStreamCommand } from "@aws-sdk/client-kinesis";
import { client, name, assert, eq, suite, waitFor, Skip } from "../lib.mjs";

export default async function run() {
  const t = suite("logs", "CloudWatch Logs");
  const logs = client(CloudWatchLogsClient);
  const g = `/openaws/${name("app")}`, s = "web-1";

  await t.step(`CreateLogGroup ${g} with tags`, () => logs.send(new CreateLogGroupCommand({ logGroupName: g, tags: { app: "openaws" } })), { critical: true });
  t.cleanup("log group", () => logs.send(new DeleteLogGroupCommand({ logGroupName: g })));
  await t.step("PutRetentionPolicy 7 days", async () => {
    await logs.send(new PutRetentionPolicyCommand({ logGroupName: g, retentionInDays: 7 }));
    const r = await logs.send(new DescribeLogGroupsCommand({ logGroupNamePrefix: g }));
    eq(r.logGroups[0].retentionInDays, 7, "retention");
  });
  await t.step("CreateLogStream + DescribeLogStreams", async () => {
    await logs.send(new CreateLogStreamCommand({ logGroupName: g, logStreamName: s }));
    const r = await logs.send(new DescribeLogStreamsCommand({ logGroupName: g }));
    eq(r.logStreams[0].logStreamName, s, "stream");
  });
  await t.step("PutLogEvents (20 events) + GetLogEvents in order", async () => {
    const now = Date.now();
    const events = Array.from({ length: 20 }, (_, i) => ({ timestamp: now + i, message: i % 5 === 0 ? `ERROR request ${i} failed latency=${i * 10}` : `INFO request ${i} ok latency=${i * 10}` }));
    await logs.send(new PutLogEventsCommand({ logGroupName: g, logStreamName: s, logEvents: events }));
    const r = await logs.send(new GetLogEventsCommand({ logGroupName: g, logStreamName: s, startFromHead: true }));
    eq(r.events.length, 20, "event count");
    eq(r.events[0].message, events[0].message, "first event");
  });
  await t.step("FilterLogEvents with pattern", async () => {
    const r = await logs.send(new FilterLogEventsCommand({ logGroupName: g, filterPattern: "ERROR" }));
    if (r.events.length === 20) throw new Skip("LocalStack Community returned every event: filterPattern is not applied");
    eq(r.events.length, 4, "error events");
    assert(r.events.every((e) => e.message.startsWith("ERROR")), "only ERROR lines");
  });
  await t.step("metric filter put/describe/delete", async () => {
    await logs.send(new PutMetricFilterCommand({ logGroupName: g, filterName: "errors", filterPattern: "ERROR", metricTransformations: [{ metricName: "AppErrors", metricNamespace: "OpenAWS", metricValue: "1" }] }));
    const r = await logs.send(new DescribeMetricFiltersCommand({ logGroupName: g }));
    eq(r.metricFilters[0].metricTransformations[0].metricName, "AppErrors", "metric filter");
    await logs.send(new DeleteMetricFilterCommand({ logGroupName: g, filterName: "errors" }));
  });
  await t.step("subscription filter to Kinesis", async () => {
    const k = client(KinesisClient), sn = name("log-sink");
    await k.send(new CreateStreamCommand({ StreamName: sn, ShardCount: 1 }));
    t.cleanup("kinesis sink", () => k.send(new DeleteStreamCommand({ StreamName: sn })));
    const arn = (await waitFor(async () => { const d = await k.send(new DescribeStreamSummaryCommand({ StreamName: sn })); return d.StreamDescriptionSummary.StreamStatus === "ACTIVE" && d; }, { what: "stream active" })).StreamDescriptionSummary.StreamARN;
    await logs.send(new PutSubscriptionFilterCommand({ logGroupName: g, filterName: "to-kinesis", filterPattern: "", destinationArn: arn }));
    const r = await logs.send(new DescribeSubscriptionFiltersCommand({ logGroupName: g }));
    eq(r.subscriptionFilters[0].destinationArn, arn, "destination");
    await logs.send(new DeleteSubscriptionFilterCommand({ logGroupName: g, filterName: "to-kinesis" }));
  });
  await t.step("Logs Insights StartQuery", async () => {
    try {
      const r = await logs.send(new StartQueryCommand({ logGroupName: g, startTime: Math.floor(Date.now() / 1000) - 3600, endTime: Math.floor(Date.now() / 1000) + 60, queryString: "fields @message | filter @message like /ERROR/" }));
      assert(r.queryId, "query id");
    } catch (e) { if (/NotImplemented|not.*(implemented|supported)|Pro/i.test(`${e.name} ${e.message}`)) throw new Skip("Logs Insights is not in LocalStack Community"); throw e; }
  });
  await t.step("tags", async () => {
    await logs.send(new TagLogGroupCommand({ logGroupName: g, tags: { env: "test" } }));
    const r = await logs.send(new ListTagsLogGroupCommand({ logGroupName: g }));
    eq(r.tags, { app: "openaws", env: "test" }, "tags");
  });
  await t.step("DeleteLogStream", () => logs.send(new DeleteLogStreamCommand({ logGroupName: g, logStreamName: s })));
  await t.finish();
}
