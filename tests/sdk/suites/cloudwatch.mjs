import {
  CloudWatchClient, PutMetricDataCommand, GetMetricStatisticsCommand, GetMetricDataCommand, ListMetricsCommand, PutMetricAlarmCommand,
  DescribeAlarmsCommand, SetAlarmStateCommand, DescribeAlarmHistoryCommand, DeleteAlarmsCommand, PutDashboardCommand, GetDashboardCommand,
  ListDashboardsCommand, DeleteDashboardsCommand, TagResourceCommand, ListTagsForResourceCommand, PutCompositeAlarmCommand,
} from "@aws-sdk/client-cloudwatch";
import { SNSClient, CreateTopicCommand, DeleteTopicCommand, SubscribeCommand } from "@aws-sdk/client-sns";
import { SQSClient, CreateQueueCommand, GetQueueAttributesCommand, ReceiveMessageCommand, DeleteQueueCommand } from "@aws-sdk/client-sqs";
import { client, name, assert, eq, suite, waitFor } from "../lib.mjs";

export default async function run() {
  const t = suite("cloudwatch", "CloudWatch metrics, alarms, dashboards");
  const cw = client(CloudWatchClient);
  const ns = `OpenAWS/${name("svc")}`, alarm = name("high-latency"), dash = name("dash");
  const dims = [{ Name: "Service", Value: "checkout" }];

  await t.step("PutMetricData (values, statistic set, dimensions)", async () => {
    const now = new Date();
    await cw.send(new PutMetricDataCommand({ Namespace: ns, MetricData: [
      ...[120, 180, 240, 90].map((v, i) => ({ MetricName: "Latency", Dimensions: dims, Unit: "Milliseconds", Value: v, Timestamp: new Date(now - i * 1000) })),
      { MetricName: "Requests", Dimensions: dims, Unit: "Count", StatisticValues: { SampleCount: 10, Sum: 10, Minimum: 1, Maximum: 1 }, Timestamp: now },
    ] }));
  }, { critical: true });
  await t.step("ListMetrics by namespace", async () => {
    const r = await waitFor(async () => { const x = await cw.send(new ListMetricsCommand({ Namespace: ns })); return x.Metrics.length >= 2 && x; }, { what: "metrics listed" });
    eq(r.Metrics.map((m) => m.MetricName).sort(), ["Latency", "Requests"], "metric names");
  });
  await t.step("GetMetricStatistics (avg/max/sum)", async () => {
    const r = await cw.send(new GetMetricStatisticsCommand({ Namespace: ns, MetricName: "Latency", Dimensions: dims, StartTime: new Date(Date.now() - 600000), EndTime: new Date(Date.now() + 60000), Period: 3600, Statistics: ["Average", "Maximum", "SampleCount"] }));
    const dp = r.Datapoints[0];
    eq(dp.Maximum, 240, "max");
    eq(dp.SampleCount, 4, "count");
    eq(dp.Average, 157.5, "average");
  });
  await t.step("GetMetricData with metric math", async () => {
    const r = await cw.send(new GetMetricDataCommand({ StartTime: new Date(Date.now() - 600000), EndTime: new Date(Date.now() + 60000), MetricDataQueries: [
      { Id: "lat", MetricStat: { Metric: { Namespace: ns, MetricName: "Latency", Dimensions: dims }, Period: 3600, Stat: "Sum" }, ReturnData: true },
    ] }));
    eq(r.MetricDataResults[0].Values[0], 630, "sum via GetMetricData");
  });
  let topicArn, qUrl;
  await t.step("PutMetricAlarm with SNS action", async () => {
    const sns = client(SNSClient), sqs = client(SQSClient);
    topicArn = (await sns.send(new CreateTopicCommand({ Name: name("alarms") }))).TopicArn;
    t.cleanup("alarm topic", () => sns.send(new DeleteTopicCommand({ TopicArn: topicArn })));
    qUrl = (await sqs.send(new CreateQueueCommand({ QueueName: name("alarm-inbox") }))).QueueUrl;
    t.cleanup("alarm queue", () => sqs.send(new DeleteQueueCommand({ QueueUrl: qUrl })));
    const qArn = (await sqs.send(new GetQueueAttributesCommand({ QueueUrl: qUrl, AttributeNames: ["QueueArn"] }))).Attributes.QueueArn;
    await sns.send(new SubscribeCommand({ TopicArn: topicArn, Protocol: "sqs", Endpoint: qArn }));
    await cw.send(new PutMetricAlarmCommand({ AlarmName: alarm, Namespace: ns, MetricName: "Latency", Dimensions: dims, Statistic: "Average", Period: 60, EvaluationPeriods: 1, Threshold: 100, ComparisonOperator: "GreaterThanThreshold", AlarmActions: [topicArn], TreatMissingData: "notBreaching", Tags: [{ Key: "team", Value: "sre" }] }));
    t.cleanup("alarm", () => cw.send(new DeleteAlarmsCommand({ AlarmNames: [alarm] })));
    const r = await cw.send(new DescribeAlarmsCommand({ AlarmNames: [alarm] }));
    eq(r.MetricAlarms[0].Threshold, 100, "threshold");
  });
  await t.step("alarm goes to ALARM, notifies SNS -> SQS, history recorded", async () => {
    // average latency 157.5 > threshold 100: LocalStack evaluates the alarm on real data; SetAlarmState just speeds it up
    await cw.send(new SetAlarmStateCommand({ AlarmName: alarm, StateValue: "ALARM", StateReason: "sdk test" }));
    await waitFor(async () => (await cw.send(new DescribeAlarmsCommand({ AlarmNames: [alarm] }))).MetricAlarms[0].StateValue === "ALARM", { timeout: 75000, what: "alarm state ALARM" });
    const sqs = client(SQSClient);
    const m = await waitFor(async () => (await sqs.send(new ReceiveMessageCommand({ QueueUrl: qUrl, WaitTimeSeconds: 2 }))).Messages?.[0], { timeout: 20000, what: "alarm notification" });
    assert(JSON.parse(JSON.parse(m.Body).Message).AlarmName === alarm, "notification names the alarm");
    const h = await cw.send(new DescribeAlarmHistoryCommand({ AlarmName: alarm }));
    assert(h.AlarmHistoryItems.length > 0, "history");
  });
  await t.step("composite alarm", async () => {
    const c = name("composite");
    await cw.send(new PutCompositeAlarmCommand({ AlarmName: c, AlarmRule: `ALARM("${alarm}")` }));
    t.cleanup("composite alarm", () => cw.send(new DeleteAlarmsCommand({ AlarmNames: [c] })));
    const r = await cw.send(new DescribeAlarmsCommand({ AlarmNames: [c], AlarmTypes: ["CompositeAlarm"] }));
    eq(r.CompositeAlarms[0].AlarmName, c, "composite");
  });
  await t.step("alarm tags", async () => {
    const arn = (await cw.send(new DescribeAlarmsCommand({ AlarmNames: [alarm] }))).MetricAlarms[0].AlarmArn;
    await cw.send(new TagResourceCommand({ ResourceARN: arn, Tags: [{ Key: "env", Value: "test" }] }));
    const r = await cw.send(new ListTagsForResourceCommand({ ResourceARN: arn }));
    assert(r.Tags.some((x) => x.Key === "env"), "tag");
  });
  await t.step("dashboard put/get/list/delete", async () => {
    const body = { widgets: [{ type: "metric", x: 0, y: 0, width: 12, height: 6, properties: { metrics: [[ns, "Latency", "Service", "checkout"]], region: "us-east-1", title: "Latency" } }] };
    await cw.send(new PutDashboardCommand({ DashboardName: dash, DashboardBody: JSON.stringify(body) }));
    eq(JSON.parse((await cw.send(new GetDashboardCommand({ DashboardName: dash }))).DashboardBody).widgets[0].properties.title, "Latency", "dashboard body");
    assert((await cw.send(new ListDashboardsCommand({}))).DashboardEntries.some((d) => d.DashboardName === dash), "listed");
    await cw.send(new DeleteDashboardsCommand({ DashboardNames: [dash] }));
  });
  await t.finish();
}
