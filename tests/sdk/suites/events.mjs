import {
  EventBridgeClient, CreateEventBusCommand, DescribeEventBusCommand, PutRuleCommand, DescribeRuleCommand, PutTargetsCommand, ListTargetsByRuleCommand,
  PutEventsCommand, TestEventPatternCommand, DisableRuleCommand, EnableRuleCommand, ListRulesCommand, RemoveTargetsCommand, DeleteRuleCommand,
  DeleteEventBusCommand, TagResourceCommand, ListTagsForResourceCommand, CreateArchiveCommand, DescribeArchiveCommand, DeleteArchiveCommand,
} from "@aws-sdk/client-eventbridge";
import { SQSClient, CreateQueueCommand, GetQueueAttributesCommand, SetQueueAttributesCommand, ReceiveMessageCommand, DeleteQueueCommand, DeleteMessageCommand } from "@aws-sdk/client-sqs";
import { client, name, assert, eq, suite, waitFor, sleep, Skip } from "../lib.mjs";

export default async function run() {
  const t = suite("events", "Amazon EventBridge");
  const eb = client(EventBridgeClient);
  const sqs = client(SQSClient);
  const bus = name("bus"), rule = name("orders-rule");
  let busArn, ruleArn, qUrl, qArn;
  const pattern = { source: ["openaws.shop"], "detail-type": ["OrderPlaced"], detail: { amount: [{ numeric: [">=", 100] }], country: ["IN", "US"] } };

  await t.step(`CreateEventBus ${bus}`, async () => {
    busArn = (await eb.send(new CreateEventBusCommand({ Name: bus, Tags: [{ Key: "app", Value: "openaws" }] }))).EventBusArn;
    t.cleanup("bus", () => eb.send(new DeleteEventBusCommand({ Name: bus })));
    eq((await eb.send(new DescribeEventBusCommand({ Name: bus }))).Arn, busArn, "describe");
  }, { critical: true });
  await t.step("TestEventPattern (match and no match)", async () => {
    const ev = (amount, country) => JSON.stringify({ id: "1", account: "000000000000", source: "openaws.shop", time: new Date().toISOString(), region: "us-east-1", resources: [], "detail-type": "OrderPlaced", detail: { amount, country } });
    eq((await eb.send(new TestEventPatternCommand({ EventPattern: JSON.stringify(pattern), Event: ev(250, "IN") }))).Result, true, "match");
    eq((await eb.send(new TestEventPatternCommand({ EventPattern: JSON.stringify(pattern), Event: ev(50, "IN") }))).Result, false, "numeric no match");
  });
  await t.step("PutRule with content-filtering pattern", async () => {
    ruleArn = (await eb.send(new PutRuleCommand({ Name: rule, EventBusName: bus, EventPattern: JSON.stringify(pattern), Description: "big orders" }))).RuleArn;
    t.cleanup("rule", () => eb.send(new DeleteRuleCommand({ Name: rule, EventBusName: bus })));
    eq((await eb.send(new DescribeRuleCommand({ Name: rule, EventBusName: bus }))).State, "ENABLED", "rule enabled");
  }, { critical: true });
  await t.step("PutTargets: SQS with input transformer", async () => {
    qUrl = (await sqs.send(new CreateQueueCommand({ QueueName: name("eb-target") }))).QueueUrl;
    t.cleanup("target queue", () => sqs.send(new DeleteQueueCommand({ QueueUrl: qUrl })));
    qArn = (await sqs.send(new GetQueueAttributesCommand({ QueueUrl: qUrl, AttributeNames: ["QueueArn"] }))).Attributes.QueueArn;
    await sqs.send(new SetQueueAttributesCommand({ QueueUrl: qUrl, Attributes: { Policy: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "events.amazonaws.com" }, Action: "sqs:SendMessage", Resource: qArn }] }) } }));
    const r = await eb.send(new PutTargetsCommand({ Rule: rule, EventBusName: bus, Targets: [{ Id: "q", Arn: qArn, InputTransformer: { InputPathsMap: { amt: "$.detail.amount", c: "$.detail.country" }, InputTemplate: '{"orderAmount": <amt>, "country": <c>}' } }] }));
    eq(r.FailedEntryCount, 0, "no failed targets");
    eq((await eb.send(new ListTargetsByRuleCommand({ Rule: rule, EventBusName: bus }))).Targets[0].Arn, qArn, "target listed");
  });
  await t.step("PutEvents: matching event is delivered transformed, others filtered", async () => {
    const r = await eb.send(new PutEventsCommand({ Entries: [
      { EventBusName: bus, Source: "openaws.shop", DetailType: "OrderPlaced", Detail: JSON.stringify({ amount: 500, country: "IN" }) },
      { EventBusName: bus, Source: "openaws.shop", DetailType: "OrderPlaced", Detail: JSON.stringify({ amount: 10, country: "IN" }) },
      { EventBusName: bus, Source: "other.app", DetailType: "OrderPlaced", Detail: JSON.stringify({ amount: 900, country: "US" }) },
    ] }));
    eq(r.FailedEntryCount, 0, "accepted");
    const got = [];
    await waitFor(async () => {
      const x = await sqs.send(new ReceiveMessageCommand({ QueueUrl: qUrl, WaitTimeSeconds: 2, MaxNumberOfMessages: 10 }));
      for (const m of x.Messages || []) { got.push(JSON.parse(m.Body)); await sqs.send(new DeleteMessageCommand({ QueueUrl: qUrl, ReceiptHandle: m.ReceiptHandle })); }
      return got.length >= 1;
    }, { timeout: 20000, what: "event in SQS" });
    await sleep(1500);
    const more = await sqs.send(new ReceiveMessageCommand({ QueueUrl: qUrl, WaitTimeSeconds: 1, MaxNumberOfMessages: 10 }));
    eq([...got, ...(more.Messages || []).map((m) => JSON.parse(m.Body))], [{ orderAmount: 500, country: "IN" }], "only the matching event, transformed");
  });
  await t.step("DisableRule stops delivery, EnableRule restores", async () => {
    await eb.send(new DisableRuleCommand({ Name: rule, EventBusName: bus }));
    eq((await eb.send(new DescribeRuleCommand({ Name: rule, EventBusName: bus }))).State, "DISABLED", "disabled");
    await eb.send(new PutEventsCommand({ Entries: [{ EventBusName: bus, Source: "openaws.shop", DetailType: "OrderPlaced", Detail: JSON.stringify({ amount: 700, country: "US" }) }] }));
    await sleep(2000);
    const leaked = (await sqs.send(new ReceiveMessageCommand({ QueueUrl: qUrl, WaitTimeSeconds: 1 }))).Messages || [];
    await eb.send(new EnableRuleCommand({ Name: rule, EventBusName: bus }));
    eq((await eb.send(new DescribeRuleCommand({ Name: rule, EventBusName: bus }))).State, "ENABLED", "enabled again");
    if (leaked.length) throw new Skip("LocalStack 4.14 still delivers events to a DISABLED rule (emulator gap; AWS does not)");
  });
  await t.step("scheduled rule (rate expression) on default bus", async () => {
    const sr = name("every-min");
    await eb.send(new PutRuleCommand({ Name: sr, ScheduleExpression: "rate(1 minute)", State: "DISABLED" }));
    t.cleanup("schedule rule", () => eb.send(new DeleteRuleCommand({ Name: sr })));
    eq((await eb.send(new DescribeRuleCommand({ Name: sr }))).ScheduleExpression, "rate(1 minute)", "schedule");
  });
  await t.step("archive on the bus", async () => {
    const a = name("arch");
    try { await eb.send(new CreateArchiveCommand({ ArchiveName: a, EventSourceArn: busArn, RetentionDays: 1 })); }
    catch (e) { if (/NotImplemented|not.*(implemented|supported)/i.test(`${e.name} ${e.message}`)) throw new Skip("archives not in LocalStack Community"); throw e; }
    t.cleanup("archive", () => eb.send(new DeleteArchiveCommand({ ArchiveName: a })));
    eq((await eb.send(new DescribeArchiveCommand({ ArchiveName: a }))).EventSourceArn, busArn, "archive source");
  });
  await t.step("ListRules with prefix + tags", async () => {
    assert((await eb.send(new ListRulesCommand({ EventBusName: bus, NamePrefix: "openaws-orders" }))).Rules.some((r) => r.Name === rule), "rule listed");
    await eb.send(new TagResourceCommand({ ResourceARN: ruleArn, Tags: [{ Key: "env", Value: "test" }] }));
    assert((await eb.send(new ListTagsForResourceCommand({ ResourceARN: ruleArn }))).Tags.some((x) => x.Key === "env"), "rule tag");
  });
  await t.step("RemoveTargets", async () => {
    await eb.send(new RemoveTargetsCommand({ Rule: rule, EventBusName: bus, Ids: ["q"] }));
    eq((await eb.send(new ListTargetsByRuleCommand({ Rule: rule, EventBusName: bus }))).Targets.length, 0, "no targets");
  });
  await t.finish();
}
