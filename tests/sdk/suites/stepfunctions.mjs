import {
  SFNClient, CreateStateMachineCommand, DescribeStateMachineCommand, StartExecutionCommand, DescribeExecutionCommand, GetExecutionHistoryCommand,
  ListExecutionsCommand, UpdateStateMachineCommand, StopExecutionCommand, StartSyncExecutionCommand, TagResourceCommand, ListTagsForResourceCommand,
  DeleteStateMachineCommand, CreateActivityCommand, DeleteActivityCommand, ListStateMachinesCommand, ValidateStateMachineDefinitionCommand,
} from "@aws-sdk/client-sfn";
import { IAMClient, CreateRoleCommand, DeleteRoleCommand } from "@aws-sdk/client-iam";
import { SQSClient, CreateQueueCommand, GetQueueAttributesCommand, ReceiveMessageCommand, DeleteQueueCommand } from "@aws-sdk/client-sqs";
import { DynamoDBClient, CreateTableCommand, DeleteTableCommand, GetItemCommand, waitUntilTableExists } from "@aws-sdk/client-dynamodb";
import { client, name, assert, eq, suite, waitFor, session, REGION } from "../lib.mjs";

export default async function run() {
  const t = suite("stepfunctions", "AWS Step Functions");
  const sfn = client(SFNClient);
  const smName = name("order-flow");
  let roleArn, smArn, qUrl, table;
  const finished = (arn) => waitFor(async () => { const d = await sfn.send(new DescribeExecutionCommand({ executionArn: arn })); return d.status !== "RUNNING" && d; }, { timeout: 60000, what: "execution to finish" });

  await t.step("role, SQS queue and DynamoDB table for service integrations", async () => {
    const iam = client(IAMClient), rn = name("sfn-role");
    roleArn = (await iam.send(new CreateRoleCommand({ RoleName: rn, AssumeRolePolicyDocument: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "states.amazonaws.com" }, Action: "sts:AssumeRole" }] }) }))).Role.Arn;
    t.cleanup("role", () => iam.send(new DeleteRoleCommand({ RoleName: rn })));
    const sqs = client(SQSClient);
    qUrl = (await sqs.send(new CreateQueueCommand({ QueueName: name("sfn-out") }))).QueueUrl;
    t.cleanup("queue", () => sqs.send(new DeleteQueueCommand({ QueueUrl: qUrl })));
    const ddb = client(DynamoDBClient);
    table = name("sfn-orders");
    await ddb.send(new CreateTableCommand({ TableName: table, BillingMode: "PAY_PER_REQUEST", AttributeDefinitions: [{ AttributeName: "id", AttributeType: "S" }], KeySchema: [{ AttributeName: "id", KeyType: "HASH" }] }));
    await waitUntilTableExists({ client: ddb, maxWaitTime: 60, minDelay: 1, maxDelay: 3 }, { TableName: table });
    t.cleanup("table", () => ddb.send(new DeleteTableCommand({ TableName: table })));
  }, { critical: true });

  const definition = () => ({
    Comment: "OpenAWS order workflow",
    StartAt: "Validate",
    States: {
      Validate: { Type: "Pass", Parameters: { "orderId.$": "$.orderId", "amount.$": "$.amount", "items.$": "$.items" }, Next: "IsBig" },
      IsBig: { Type: "Choice", Choices: [{ Variable: "$.amount", NumericGreaterThan: 1000, Next: "NeedsApproval" }], Default: "ProcessItems" },
      NeedsApproval: { Type: "Fail", Error: "TooBig", Cause: "amount over 1000" },
      ProcessItems: { Type: "Map", ItemsPath: "$.items", ResultPath: "$.processed", Iterator: { StartAt: "Price", States: { Price: { Type: "Pass", Parameters: { "sku.$": "$.sku", ok: true }, End: true } } }, Next: "Fanout" },
      Fanout: { Type: "Parallel", ResultPath: "$.side", Branches: [
        { StartAt: "SaveOrder", States: { SaveOrder: { Type: "Task", Resource: "arn:aws:states:::dynamodb:putItem", Parameters: { TableName: table, Item: { id: { "S.$": "$.orderId" }, amount: { "N.$": "States.Format('{}', $.amount)" } } }, End: true } } },
        { StartAt: "Notify", States: { Notify: { Type: "Task", Resource: "arn:aws:states:::sqs:sendMessage", Parameters: { QueueUrl: qUrl, "MessageBody.$": "$.orderId" }, End: true } } },
      ], Next: "Wait" },
      Wait: { Type: "Wait", Seconds: 1, Next: "Done" },
      Done: { Type: "Succeed" },
    },
  });

  await t.step("ValidateStateMachineDefinition", async () => {
    try { eq((await sfn.send(new ValidateStateMachineDefinitionCommand({ definition: JSON.stringify(definition()) }))).result, "OK", "valid"); }
    catch (e) { if (!/UnknownOperation|NotImplemented/.test(e.name)) throw e; }
  });
  await t.step(`CreateStateMachine ${smName} (Pass, Choice, Map, Parallel, Wait, SDK integrations)`, async () => {
    smArn = (await sfn.send(new CreateStateMachineCommand({ name: smName, roleArn, definition: JSON.stringify(definition()), type: "STANDARD", tags: [{ key: "app", value: "openaws" }] }))).stateMachineArn;
    t.cleanup("state machine", () => sfn.send(new DeleteStateMachineCommand({ stateMachineArn: smArn })));
    eq((await sfn.send(new DescribeStateMachineCommand({ stateMachineArn: smArn }))).status, "ACTIVE", "active");
  }, { critical: true });
  await t.step("execution SUCCEEDS: Map output, DynamoDB putItem and SQS sendMessage ran", async () => {
    const { executionArn } = await sfn.send(new StartExecutionCommand({ stateMachineArn: smArn, name: `ok-${Date.now()}`, input: JSON.stringify({ orderId: "ORD-1", amount: 499, items: [{ sku: "A" }, { sku: "B" }] }) }));
    const d = await finished(executionArn);
    eq(d.status, "SUCCEEDED", `status (${d.error || ""} ${d.cause || ""})`);
    const out = JSON.parse(d.output);
    eq(out.processed, [{ sku: "A", ok: true }, { sku: "B", ok: true }], "map results");
    const item = await client(DynamoDBClient).send(new GetItemCommand({ TableName: table, Key: { id: { S: "ORD-1" } } }));
    eq(item.Item?.amount?.N, "499", "row written by the workflow");
    const m = await waitFor(async () => (await client(SQSClient).send(new ReceiveMessageCommand({ QueueUrl: qUrl, WaitTimeSeconds: 1 }))).Messages?.[0], { what: "workflow SQS message" });
    eq(m.Body, "ORD-1", "message sent by the workflow");
  });
  await t.step("execution FAILS on Choice -> Fail with error and cause", async () => {
    const { executionArn } = await sfn.send(new StartExecutionCommand({ stateMachineArn: smArn, input: JSON.stringify({ orderId: "ORD-2", amount: 5000, items: [] }) }));
    const d = await finished(executionArn);
    eq([d.status, d.error, d.cause], ["FAILED", "TooBig", "amount over 1000"], "failure details");
  });
  await t.step("GetExecutionHistory lists state transitions", async () => {
    const l = await sfn.send(new ListExecutionsCommand({ stateMachineArn: smArn, statusFilter: "SUCCEEDED" }));
    const h = await sfn.send(new GetExecutionHistoryCommand({ executionArn: l.executions[0].executionArn, maxResults: 200 }));
    const types = new Set(h.events.map((e) => e.type));
    for (const ty of ["ExecutionStarted", "ChoiceStateEntered", "MapStateEntered", "ParallelStateEntered", "TaskSucceeded", "ExecutionSucceeded"]) assert(types.has(ty), `history has ${ty}`);
  });
  await t.step("StopExecution on a long Wait", async () => {
    const smWait = name("waiter");
    const arn = (await sfn.send(new CreateStateMachineCommand({ name: smWait, roleArn, definition: JSON.stringify({ StartAt: "W", States: { W: { Type: "Wait", Seconds: 300, End: true } } }) }))).stateMachineArn;
    t.cleanup("waiter machine", () => sfn.send(new DeleteStateMachineCommand({ stateMachineArn: arn })));
    const { executionArn } = await sfn.send(new StartExecutionCommand({ stateMachineArn: arn }));
    await sfn.send(new StopExecutionCommand({ executionArn, error: "Manual", cause: "sdk test" }));
    eq((await finished(executionArn)).status, "ABORTED", "aborted");
  });
  await t.step("EXPRESS machine + StartSyncExecution", async () => {
    const ex = name("express");
    const arn = (await sfn.send(new CreateStateMachineCommand({ name: ex, roleArn, type: "EXPRESS", definition: JSON.stringify({ StartAt: "P", States: { P: { Type: "Pass", Result: { hello: "world" }, End: true } } }) }))).stateMachineArn;
    t.cleanup("express machine", () => sfn.send(new DeleteStateMachineCommand({ stateMachineArn: arn })));
    const r = await sfn.send(new StartSyncExecutionCommand({ stateMachineArn: arn, input: "{}" }));
    eq([r.status, JSON.parse(r.output)], ["SUCCEEDED", { hello: "world" }], "sync result");
  });
  await t.step("UpdateStateMachine definition", async () => {
    const def = definition(); def.Comment = "v2";
    await sfn.send(new UpdateStateMachineCommand({ stateMachineArn: smArn, definition: JSON.stringify(def) }));
    eq(JSON.parse((await sfn.send(new DescribeStateMachineCommand({ stateMachineArn: smArn }))).definition).Comment, "v2", "updated");
  });
  await t.step("activity create/delete + list machines + tags", async () => {
    const a = await sfn.send(new CreateActivityCommand({ name: name("approve") }));
    await sfn.send(new DeleteActivityCommand({ activityArn: a.activityArn }));
    assert((await sfn.send(new ListStateMachinesCommand({}))).stateMachines.some((m) => m.stateMachineArn === smArn), "listed");
    await sfn.send(new TagResourceCommand({ resourceArn: smArn, tags: [{ key: "env", value: "test" }] }));
    eq((await sfn.send(new ListTagsForResourceCommand({ resourceArn: smArn }))).tags.map((x) => x.key).sort(), ["app", "env"], "tags");
    void session; void REGION;
  });
  await t.finish();
}
