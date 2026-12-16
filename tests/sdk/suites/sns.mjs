import {
  SNSClient, CreateTopicCommand, GetTopicAttributesCommand, SetTopicAttributesCommand, SubscribeCommand, ListSubscriptionsByTopicCommand,
  SetSubscriptionAttributesCommand, GetSubscriptionAttributesCommand, PublishCommand, PublishBatchCommand, TagResourceCommand,
  ListTagsForResourceCommand, UnsubscribeCommand, DeleteTopicCommand, ListTopicsCommand,
} from "@aws-sdk/client-sns";
import { SQSClient, CreateQueueCommand, GetQueueAttributesCommand, SetQueueAttributesCommand, ReceiveMessageCommand, DeleteQueueCommand, DeleteMessageCommand } from "@aws-sdk/client-sqs";
import { client, name, assert, eq, suite, waitFor, sleep, ENDPOINT } from "../lib.mjs";

export default async function run() {
  const t = suite("sns", "Amazon SNS (fan-out to SQS)");
  const sns = client(SNSClient);
  const sqs = client(SQSClient);
  let topicArn, fifoArn, qUrl, qArn, rawUrl, rawArn, subArn;

  const makeQueue = async (n, extra = {}) => {
    const u = (await sqs.send(new CreateQueueCommand({ QueueName: n, Attributes: extra }))).QueueUrl;
    t.cleanup(`queue ${n}`, () => sqs.send(new DeleteQueueCommand({ QueueUrl: u })));
    const a = (await sqs.send(new GetQueueAttributesCommand({ QueueUrl: u, AttributeNames: ["QueueArn"] }))).Attributes.QueueArn;
    await sqs.send(new SetQueueAttributesCommand({ QueueUrl: u, Attributes: { Policy: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "sns.amazonaws.com" }, Action: "sqs:SendMessage", Resource: a }] }) } }));
    return [u, a];
  };
  const drain = async (u, n, timeout = 15000) => {
    const out = [];
    await waitFor(async () => {
      const r = await sqs.send(new ReceiveMessageCommand({ QueueUrl: u, MaxNumberOfMessages: 10, WaitTimeSeconds: 1 }));
      for (const m of r.Messages || []) { out.push(m); await sqs.send(new DeleteMessageCommand({ QueueUrl: u, ReceiptHandle: m.ReceiptHandle })); }
      return out.length >= n;
    }, { timeout, what: `${n} message(s)` });
    return out;
  };

  await t.step("CreateTopic with tags + attributes", async () => {
    topicArn = (await sns.send(new CreateTopicCommand({ Name: name("events"), Attributes: { DisplayName: "OpenAWS events" }, Tags: [{ Key: "app", Value: "openaws" }] }))).TopicArn;
    t.cleanup("topic", () => sns.send(new DeleteTopicCommand({ TopicArn: topicArn })));
  }, { critical: true });
  await t.step("GetTopicAttributes / SetTopicAttributes", async () => {
    await sns.send(new SetTopicAttributesCommand({ TopicArn: topicArn, AttributeName: "DisplayName", AttributeValue: "Renamed" }));
    eq((await sns.send(new GetTopicAttributesCommand({ TopicArn: topicArn }))).Attributes.DisplayName, "Renamed", "display name");
  });
  await t.step("ListTopics includes the topic", async () => {
    assert((await sns.send(new ListTopicsCommand({}))).Topics.some((x) => x.TopicArn === topicArn), "listed");
  });
  await t.step("Subscribe SQS (enveloped) and SQS (raw delivery + filter policy)", async () => {
    [qUrl, qArn] = await makeQueue(name("sns-all"));
    [rawUrl, rawArn] = await makeQueue(name("sns-raw"));
    subArn = (await sns.send(new SubscribeCommand({ TopicArn: topicArn, Protocol: "sqs", Endpoint: qArn, ReturnSubscriptionArn: true }))).SubscriptionArn;
    const raw = (await sns.send(new SubscribeCommand({ TopicArn: topicArn, Protocol: "sqs", Endpoint: rawArn, ReturnSubscriptionArn: true,
      Attributes: { RawMessageDelivery: "true", FilterPolicy: JSON.stringify({ eventType: ["order.created"], amount: [{ numeric: [">", 100] }] }) } }))).SubscriptionArn;
    t.cleanup("raw subscription", () => sns.send(new UnsubscribeCommand({ SubscriptionArn: raw })));
    const subs = await sns.send(new ListSubscriptionsByTopicCommand({ TopicArn: topicArn }));
    eq(subs.Subscriptions.length, 2, "two subscriptions");
    const a = await sns.send(new GetSubscriptionAttributesCommand({ SubscriptionArn: raw }));
    eq(a.Attributes.RawMessageDelivery, "true", "raw delivery");
  }, { critical: true });
  await t.step("Publish with attributes: envelope to all, filter decides raw queue", async () => {
    await sns.send(new PublishCommand({ TopicArn: topicArn, Subject: "big", Message: JSON.stringify({ id: 1 }), MessageAttributes: { eventType: { DataType: "String", StringValue: "order.created" }, amount: { DataType: "Number", StringValue: "250" } } }));
    await sns.send(new PublishCommand({ TopicArn: topicArn, Message: JSON.stringify({ id: 2 }), MessageAttributes: { eventType: { DataType: "String", StringValue: "order.created" }, amount: { DataType: "Number", StringValue: "5" } } }));
    const all = await drain(qUrl, 2);
    const env = JSON.parse(all[0].Body);
    eq(env.Type, "Notification", "SNS envelope");
    eq(env.TopicArn, topicArn, "envelope topic");
    const raw = await drain(rawUrl, 1);
    eq(JSON.parse(raw[0].Body), { id: 1 }, "raw body, only the matching message");
    await sleep(1000);
    const extra = await sqs.send(new ReceiveMessageCommand({ QueueUrl: rawUrl, WaitTimeSeconds: 1 }));
    eq((extra.Messages || []).length, 0, "filtered message not delivered");
  });
  await t.step("PublishBatch (5)", async () => {
    const r = await sns.send(new PublishBatchCommand({ TopicArn: topicArn, PublishBatchRequestEntries: Array.from({ length: 5 }, (_, i) => ({ Id: `e${i}`, Message: `batch ${i}` })) }));
    eq(r.Successful.length, 5, "batch published");
    await drain(qUrl, 5);
  });
  await t.step("message structure json (per-protocol message)", async () => {
    await sns.send(new PublishCommand({ TopicArn: topicArn, MessageStructure: "json", Message: JSON.stringify({ default: "plain", sqs: "for sqs" }) }));
    const [m] = await drain(qUrl, 1);
    eq(JSON.parse(m.Body).Message, "for sqs", "sqs-specific message");
  });
  await t.step("SetSubscriptionAttributes (filter on message body)", async () => {
    await sns.send(new SetSubscriptionAttributesCommand({ SubscriptionArn: subArn, AttributeName: "FilterPolicyScope", AttributeValue: "MessageBody" }));
    await sns.send(new SetSubscriptionAttributesCommand({ SubscriptionArn: subArn, AttributeName: "FilterPolicy", AttributeValue: JSON.stringify({ level: ["error"] }) }));
    await sns.send(new PublishCommand({ TopicArn: topicArn, Message: JSON.stringify({ level: "info" }) }));
    await sns.send(new PublishCommand({ TopicArn: topicArn, Message: JSON.stringify({ level: "error" }) }));
    const [m] = await drain(qUrl, 1);
    eq(JSON.parse(JSON.parse(m.Body).Message).level, "error", "body filter");
  });
  await t.step("FIFO topic -> FIFO queue keeps order", async () => {
    fifoArn = (await sns.send(new CreateTopicCommand({ Name: name("ledger") + ".fifo", Attributes: { FifoTopic: "true", ContentBasedDeduplication: "true" } }))).TopicArn;
    t.cleanup("fifo topic", () => sns.send(new DeleteTopicCommand({ TopicArn: fifoArn })));
    const [fu, fa] = await makeQueue(name("ledger") + ".fifo", { FifoQueue: "true" });
    await sns.send(new SubscribeCommand({ TopicArn: fifoArn, Protocol: "sqs", Endpoint: fa, Attributes: { RawMessageDelivery: "true" } }));
    for (const b of ["a", "b", "c"]) await sns.send(new PublishCommand({ TopicArn: fifoArn, Message: b, MessageGroupId: "g" }));
    const got = await drain(fu, 3);
    eq(got.map((m) => m.Body), ["a", "b", "c"], "fifo order");
  });
  await t.step("HTTP subscription is recorded (pending confirmation)", async () => {
    const r = await sns.send(new SubscribeCommand({ TopicArn: topicArn, Protocol: "http", Endpoint: `${ENDPOINT}/_openaws_test_sink` }));
    assert(r.SubscriptionArn, "subscription arn or pending");
  });
  await t.step("tags", async () => {
    await sns.send(new TagResourceCommand({ ResourceArn: topicArn, Tags: [{ Key: "env", Value: "test" }] }));
    const r = await sns.send(new ListTagsForResourceCommand({ ResourceArn: topicArn }));
    assert(r.Tags.some((x) => x.Key === "env") && r.Tags.some((x) => x.Key === "app"), "both tags");
  });
  await t.step("Unsubscribe", async () => {
    await sns.send(new UnsubscribeCommand({ SubscriptionArn: subArn }));
    const subs = await sns.send(new ListSubscriptionsByTopicCommand({ TopicArn: topicArn }));
    assert(!subs.Subscriptions.some((s) => s.SubscriptionArn === subArn), "removed");
  });
  await t.finish();
}
