import {
  SQSClient, CreateQueueCommand, GetQueueUrlCommand, GetQueueAttributesCommand, SetQueueAttributesCommand, SendMessageCommand,
  SendMessageBatchCommand, ReceiveMessageCommand, DeleteMessageCommand, DeleteMessageBatchCommand, ChangeMessageVisibilityCommand,
  TagQueueCommand, ListQueueTagsCommand, ListQueuesCommand, PurgeQueueCommand, DeleteQueueCommand, ListDeadLetterSourceQueuesCommand,
} from "@aws-sdk/client-sqs";
import { client, name, assert, eq, suite, rejects, sleep, waitFor } from "../lib.mjs";

export default async function run() {
  const t = suite("sqs", "Amazon SQS");
  const sqs = client(SQSClient);
  const qn = name("jobs"), dlqn = name("jobs-dlq"), fifon = name("orders") + ".fifo";
  let url, dlqUrl, dlqArn, fifoUrl;
  const attr = async (u, n) => (await sqs.send(new GetQueueAttributesCommand({ QueueUrl: u, AttributeNames: [n] }))).Attributes[n];
  const recv = (u, extra = {}) => sqs.send(new ReceiveMessageCommand({ QueueUrl: u, MaxNumberOfMessages: 10, WaitTimeSeconds: 1, MessageAttributeNames: ["All"], MessageSystemAttributeNames: ["All"], ...extra }));

  await t.step("CreateQueue (DLQ) + CreateQueue with redrive policy", async () => {
    dlqUrl = (await sqs.send(new CreateQueueCommand({ QueueName: dlqn }))).QueueUrl;
    t.cleanup("dlq", () => sqs.send(new DeleteQueueCommand({ QueueUrl: dlqUrl })));
    dlqArn = await attr(dlqUrl, "QueueArn");
    url = (await sqs.send(new CreateQueueCommand({ QueueName: qn, Attributes: { VisibilityTimeout: "5", MessageRetentionPeriod: "3600", RedrivePolicy: JSON.stringify({ deadLetterTargetArn: dlqArn, maxReceiveCount: "2" }) }, tags: { team: "core" } }))).QueueUrl;
    t.cleanup("queue", () => sqs.send(new DeleteQueueCommand({ QueueUrl: url })));
  }, { critical: true });
  await t.step("GetQueueUrl + ListQueues with prefix", async () => {
    eq((await sqs.send(new GetQueueUrlCommand({ QueueName: qn }))).QueueUrl, url, "url");
    const l = await sqs.send(new ListQueuesCommand({ QueueNamePrefix: "openaws-jobs" }));
    assert(l.QueueUrls.includes(url), "listed");
  });
  await t.step("GetQueueAttributes (redrive + visibility)", async () => {
    const a = (await sqs.send(new GetQueueAttributesCommand({ QueueUrl: url, AttributeNames: ["All"] }))).Attributes;
    eq(a.VisibilityTimeout, "5", "visibility");
    eq(JSON.parse(a.RedrivePolicy).deadLetterTargetArn, dlqArn, "redrive target");
  });
  await t.step("SetQueueAttributes (long polling)", async () => {
    await sqs.send(new SetQueueAttributesCommand({ QueueUrl: url, Attributes: { ReceiveMessageWaitTimeSeconds: "2" } }));
    eq(await attr(url, "ReceiveMessageWaitTimeSeconds"), "2", "wait time");
  });
  await t.step("SendMessage with attributes, Receive, verify MD5 + attributes, Delete", async () => {
    const s = await sqs.send(new SendMessageCommand({ QueueUrl: url, MessageBody: JSON.stringify({ job: 1 }), MessageAttributes: { kind: { DataType: "String", StringValue: "email" }, priority: { DataType: "Number", StringValue: "5" } } }));
    assert(s.MessageId && s.MD5OfMessageBody, "message id + md5");
    const r = await recv(url);
    const m = r.Messages.find((x) => x.MessageId === s.MessageId);
    eq(m.MD5OfBody, s.MD5OfMessageBody, "body md5");
    eq(m.MessageAttributes.kind.StringValue, "email", "message attribute");
    eq(m.Attributes.ApproximateReceiveCount, "1", "receive count");
    await sqs.send(new DeleteMessageCommand({ QueueUrl: url, ReceiptHandle: m.ReceiptHandle }));
  });
  await t.step("SendMessageBatch (10) + DeleteMessageBatch", async () => {
    const r = await sqs.send(new SendMessageBatchCommand({ QueueUrl: url, Entries: Array.from({ length: 10 }, (_, i) => ({ Id: `m${i}`, MessageBody: `batch ${i}` })) }));
    eq(r.Successful.length, 10, "batch sent");
    let got = [];
    await waitFor(async () => { const x = await recv(url); got.push(...(x.Messages || [])); return got.length >= 10; }, { what: "10 messages" });
    const d = await sqs.send(new DeleteMessageBatchCommand({ QueueUrl: url, Entries: got.map((m, i) => ({ Id: `d${i}`, ReceiptHandle: m.ReceiptHandle })) }));
    eq(d.Successful.length, got.length, "batch deleted");
  });
  await t.step("delayed message is invisible until DelaySeconds pass", async () => {
    await sqs.send(new SendMessageCommand({ QueueUrl: url, MessageBody: "later", DelaySeconds: 2 }));
    const now = await recv(url, { WaitTimeSeconds: 0 });
    assert(!(now.Messages || []).some((m) => m.Body === "later"), "not visible yet");
    const m = await waitFor(async () => (await recv(url)).Messages?.find((x) => x.Body === "later"), { timeout: 10000, what: "delayed message" });
    await sqs.send(new DeleteMessageCommand({ QueueUrl: url, ReceiptHandle: m.ReceiptHandle }));
  });
  await t.step("ChangeMessageVisibility to 0 makes the message visible again", async () => {
    await sqs.send(new SendMessageCommand({ QueueUrl: url, MessageBody: "retry-me" }));
    const m = await waitFor(async () => (await recv(url)).Messages?.find((x) => x.Body === "retry-me"), { what: "message" });
    await sqs.send(new ChangeMessageVisibilityCommand({ QueueUrl: url, ReceiptHandle: m.ReceiptHandle, VisibilityTimeout: 0 }));
    const again = await waitFor(async () => (await recv(url)).Messages?.find((x) => x.Body === "retry-me"), { what: "message again" });
    eq(again.Attributes.ApproximateReceiveCount, "2", "received twice");
  });
  await t.step("message moves to DLQ after maxReceiveCount", async () => {
    // retry-me has been received twice; release it and the next receive moves it to the DLQ
    const m = await waitFor(async () => (await recv(url, { VisibilityTimeout: 0 })).Messages?.length === 0 || null, { timeout: 15000, what: "source queue empty" }).catch(() => null);
    const dl = await waitFor(async () => (await recv(dlqUrl)).Messages?.find((x) => x.Body === "retry-me"), { timeout: 20000, what: "message in DLQ" });
    assert(dl, "in DLQ");
    const src = await sqs.send(new ListDeadLetterSourceQueuesCommand({ QueueUrl: dlqUrl }));
    assert(src.queueUrls.includes(url), "DLQ source listed");
    void m;
  });
  await t.step("FIFO queue: ordering + content-based dedup", async () => {
    fifoUrl = (await sqs.send(new CreateQueueCommand({ QueueName: fifon, Attributes: { FifoQueue: "true", ContentBasedDeduplication: "true" } }))).QueueUrl;
    t.cleanup("fifo queue", () => sqs.send(new DeleteQueueCommand({ QueueUrl: fifoUrl })));
    for (const b of ["first", "second", "second", "third"]) await sqs.send(new SendMessageCommand({ QueueUrl: fifoUrl, MessageBody: b, MessageGroupId: "g1" }));
    const got = [];
    await waitFor(async () => {
      const r = await recv(fifoUrl);
      for (const m of r.Messages || []) { got.push(m.Body); await sqs.send(new DeleteMessageCommand({ QueueUrl: fifoUrl, ReceiptHandle: m.ReceiptHandle })); }
      return got.length >= 3;
    }, { what: "fifo messages" });
    await sleep(300);
    const extra = await recv(fifoUrl, { WaitTimeSeconds: 0 });
    eq([...got, ...(extra.Messages || []).map((m) => m.Body)], ["first", "second", "third"], "in order, duplicate dropped");
  });
  await t.step("FIFO requires MessageGroupId", () => rejects(sqs.send(new SendMessageCommand({ QueueUrl: fifoUrl, MessageBody: "x" })), /MissingParameter|InvalidParameterValue/, "missing group id"));
  await t.step("TagQueue + ListQueueTags", async () => {
    await sqs.send(new TagQueueCommand({ QueueUrl: url, Tags: { env: "test" } }));
    const r = await sqs.send(new ListQueueTagsCommand({ QueueUrl: url }));
    eq(r.Tags, { team: "core", env: "test" }, "tags");
  });
  await t.step("PurgeQueue", async () => {
    await sqs.send(new SendMessageCommand({ QueueUrl: dlqUrl, MessageBody: "junk" }));
    await sqs.send(new PurgeQueueCommand({ QueueUrl: dlqUrl }));
    await sleep(500);
    eq(await attr(dlqUrl, "ApproximateNumberOfMessages"), "0", "empty after purge");
  });
  await t.step("unknown queue -> QueueDoesNotExist", () => rejects(sqs.send(new GetQueueUrlCommand({ QueueName: name("missing") })), /QueueDoesNotExist|NonExistentQueue/, "missing queue"));
  await t.finish();
}
