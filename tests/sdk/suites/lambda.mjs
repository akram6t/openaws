// Lambda executes functions in Docker containers, so LocalStack needs /var/run/docker.sock (docker-compose.yml mounts it).
// Without Docker, the function never leaves Pending; those steps are reported as skipped, not failed.
import JSZip from "jszip";
import {
  LambdaClient, CreateFunctionCommand, GetFunctionCommand, InvokeCommand, UpdateFunctionCodeCommand, UpdateFunctionConfigurationCommand,
  PublishVersionCommand, CreateAliasCommand, GetAliasCommand, ListVersionsByFunctionCommand, PutFunctionConcurrencyCommand,
  GetFunctionConcurrencyCommand, AddPermissionCommand, GetPolicyCommand, CreateFunctionUrlConfigCommand, DeleteFunctionUrlConfigCommand,
  CreateEventSourceMappingCommand, DeleteEventSourceMappingCommand, GetEventSourceMappingCommand, TagResourceCommand, ListTagsCommand,
  ListFunctionsCommand, DeleteFunctionCommand, DeleteAliasCommand, PublishLayerVersionCommand, DeleteLayerVersionCommand, ListLayerVersionsCommand, GetLayerVersionCommand,
  waitUntilFunctionActiveV2, waitUntilFunctionUpdatedV2,
} from "@aws-sdk/client-lambda";
import { IAMClient, CreateRoleCommand, DeleteRoleCommand } from "@aws-sdk/client-iam";
import { SQSClient, CreateQueueCommand, GetQueueAttributesCommand, SendMessageCommand, DeleteQueueCommand } from "@aws-sdk/client-sqs";
import { CloudWatchLogsClient, FilterLogEventsCommand } from "@aws-sdk/client-cloudwatch-logs";
import { client, name, assert, eq, suite, dockerSkip, waitFor, Skip } from "../lib.mjs";

const zip = async (files) => { const z = new JSZip(); for (const [k, v] of Object.entries(files)) z.file(k, v); return z.generateAsync({ type: "uint8array" }); };
const HANDLER_V1 = `export const handler = async (event) => { console.log("EVENT", JSON.stringify(event)); return { statusCode: 200, version: 1, greeting: process.env.GREETING || "hi", echo: event }; };`;
const HANDLER_V2 = `export const handler = async (event) => ({ statusCode: 200, version: 2, records: (event.Records || []).length, greeting: process.env.GREETING || "hi" });`;

export default async function run() {
  const t = suite("lambda", "AWS Lambda");
  const lambda = client(LambdaClient);
  const iam = client(IAMClient);
  const sqs = client(SQSClient);
  const fn = name("hello"), roleName = name("lambda-exec");
  let roleArn, fnArn, version, active = false;
  const dec = (p) => JSON.parse(Buffer.from(p).toString());

  await t.step("execution role", async () => {
    roleArn = (await iam.send(new CreateRoleCommand({ RoleName: roleName, AssumeRolePolicyDocument: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" }] }) }))).Role.Arn;
    t.cleanup("role", () => iam.send(new DeleteRoleCommand({ RoleName: roleName })));
  }, { critical: true });
  await t.step(`CreateFunction ${fn} (nodejs20.x, zip, env, tags)`, async () => {
    const r = await lambda.send(new CreateFunctionCommand({
      FunctionName: fn, Runtime: "nodejs20.x", Role: roleArn, Handler: "index.handler", Code: { ZipFile: await zip({ "index.mjs": HANDLER_V1 }) },
      Description: "OpenAWS SDK test", Timeout: 10, MemorySize: 256, Environment: { Variables: { GREETING: "namaste" } }, Tags: { app: "openaws" }, Architectures: ["x86_64"],
    }));
    fnArn = r.FunctionArn;
    t.cleanup("function", () => lambda.send(new DeleteFunctionCommand({ FunctionName: fn })).catch((e) => { if (active) throw e; }));
  }, { critical: true });
  await t.step("function becomes Active", async () => {
    try { await waitUntilFunctionActiveV2({ client: lambda, maxWaitTime: 90, minDelay: 1, maxDelay: 3 }, { FunctionName: fn }); active = true; }
    catch (e) {
      const c = (await lambda.send(new GetFunctionCommand({ FunctionName: fn }))).Configuration;
      dockerSkip(new Error(`state ${c.State}: ${c.StateReason || e.message}`));
    }
  });
  const needActive = () => { if (!active) throw new Skip("function not Active (Lambda needs Docker)"); };
  await t.step("GetFunction (configuration + code location)", async () => {
    const r = await lambda.send(new GetFunctionCommand({ FunctionName: fn }));
    eq(r.Configuration.Environment.Variables.GREETING, "namaste", "env var");
    eq(r.Configuration.MemorySize, 256, "memory");
    eq(r.Tags.app, "openaws", "tags on GetFunction");
  });
  await t.step("Invoke RequestResponse with payload + tail logs", async () => {
    needActive();
    const r = await lambda.send(new InvokeCommand({ FunctionName: fn, Payload: JSON.stringify({ name: "Akram" }), LogType: "Tail" }));
    eq(r.StatusCode, 200, "status");
    const out = dec(r.Payload);
    eq(out.greeting, "namaste", "env reached the function");
    eq(out.echo, { name: "Akram" }, "payload echoed");
    assert(!r.FunctionError, "no function error");
  });
  await t.step("Invoke Event (async) returns 202", async () => {
    needActive();
    eq((await lambda.send(new InvokeCommand({ FunctionName: fn, InvocationType: "Event", Payload: "{}" }))).StatusCode, 202, "async status");
  });
  await t.step("Invoke DryRun returns 204", async () => {
    needActive();
    eq((await lambda.send(new InvokeCommand({ FunctionName: fn, InvocationType: "DryRun" }))).StatusCode, 204, "dry run");
  });
  await t.step("function logs land in CloudWatch Logs", async () => {
    needActive();
    const logs = client(CloudWatchLogsClient);
    await waitFor(async () => (await logs.send(new FilterLogEventsCommand({ logGroupName: `/aws/lambda/${fn}`, filterPattern: "EVENT" }))).events?.length > 0, { timeout: 30000, what: "lambda log events" });
  });
  await t.step("UpdateFunctionConfiguration (env + timeout)", async () => {
    needActive();
    await lambda.send(new UpdateFunctionConfigurationCommand({ FunctionName: fn, Timeout: 20, Environment: { Variables: { GREETING: "hello" } } }));
    await waitUntilFunctionUpdatedV2({ client: lambda, maxWaitTime: 60, minDelay: 1, maxDelay: 3 }, { FunctionName: fn });
  });
  await t.step("UpdateFunctionCode + publish version", async () => {
    needActive();
    await lambda.send(new UpdateFunctionCodeCommand({ FunctionName: fn, ZipFile: await zip({ "index.mjs": HANDLER_V2 }) }));
    await waitUntilFunctionUpdatedV2({ client: lambda, maxWaitTime: 60, minDelay: 1, maxDelay: 3 }, { FunctionName: fn });
    version = (await lambda.send(new PublishVersionCommand({ FunctionName: fn, Description: "v2" }))).Version;
    assert(version && version !== "$LATEST", "numbered version");
    const out = dec((await lambda.send(new InvokeCommand({ FunctionName: fn, Qualifier: version, Payload: "{}" }))).Payload);
    eq(out.version, 2, "new code runs");
    eq(out.greeting, "hello", "new env");
  });
  await t.step("alias pointing at the version", async () => {
    needActive();
    await lambda.send(new CreateAliasCommand({ FunctionName: fn, Name: "live", FunctionVersion: version }));
    t.cleanup("alias", () => lambda.send(new DeleteAliasCommand({ FunctionName: fn, Name: "live" })));
    eq((await lambda.send(new GetAliasCommand({ FunctionName: fn, Name: "live" }))).FunctionVersion, version, "alias version");
    const vs = await lambda.send(new ListVersionsByFunctionCommand({ FunctionName: fn }));
    assert(vs.Versions.some((v) => v.Version === version), "version listed");
  });
  await t.step("reserved concurrency", async () => {
    await lambda.send(new PutFunctionConcurrencyCommand({ FunctionName: fn, ReservedConcurrentExecutions: 5 }));
    eq((await lambda.send(new GetFunctionConcurrencyCommand({ FunctionName: fn }))).ReservedConcurrentExecutions, 5, "concurrency");
  });
  await t.step("resource policy (AddPermission + GetPolicy)", async () => {
    await lambda.send(new AddPermissionCommand({ FunctionName: fn, StatementId: "allow-sns", Action: "lambda:InvokeFunction", Principal: "sns.amazonaws.com" }));
    const p = JSON.parse((await lambda.send(new GetPolicyCommand({ FunctionName: fn }))).Policy);
    assert(p.Statement.some((s) => s.Sid === "allow-sns"), "statement present");
  });
  await t.step("function URL (auth NONE) answers over HTTP", async () => {
    const r = await lambda.send(new CreateFunctionUrlConfigCommand({ FunctionName: fn, AuthType: "NONE" }));
    t.cleanup("function url", () => lambda.send(new DeleteFunctionUrlConfigCommand({ FunctionName: fn })));
    assert(r.FunctionUrl, "url returned");
    needActive();
    const res = await fetch(r.FunctionUrl, { method: "POST", body: "{}" });
    eq(res.status, 200, "function url status");
  });
  await t.step("SQS event source mapping triggers the function", async () => {
    const q = (await sqs.send(new CreateQueueCommand({ QueueName: name("lambda-src") }))).QueueUrl;
    t.cleanup("source queue", () => sqs.send(new DeleteQueueCommand({ QueueUrl: q })));
    const qArn = (await sqs.send(new GetQueueAttributesCommand({ QueueUrl: q, AttributeNames: ["QueueArn"] }))).Attributes.QueueArn;
    const m = await lambda.send(new CreateEventSourceMappingCommand({ FunctionName: fn, EventSourceArn: qArn, BatchSize: 5 }));
    t.cleanup("event source mapping", () => lambda.send(new DeleteEventSourceMappingCommand({ UUID: m.UUID })));
    assert((await lambda.send(new GetEventSourceMappingCommand({ UUID: m.UUID }))).EventSourceArn === qArn, "mapping source");
    needActive();
    await sqs.send(new SendMessageCommand({ QueueUrl: q, MessageBody: "trigger" }));
    await waitFor(async () => (await sqs.send(new GetQueueAttributesCommand({ QueueUrl: q, AttributeNames: ["ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible"] }))).Attributes.ApproximateNumberOfMessages === "0", { timeout: 30000, what: "queue consumed" });
  });
  await t.step("layer publish/list/delete", async () => {
    const l = await lambda.send(new PublishLayerVersionCommand({ LayerName: name("utils"), Content: { ZipFile: await zip({ "nodejs/util.js": "module.exports = 1" }) }, CompatibleRuntimes: ["nodejs20.x"] }));
    const v = await lambda.send(new ListLayerVersionsCommand({ LayerName: name("utils") }));
    eq(v.LayerVersions[0].Version, l.Version, "layer version listed");
    eq((await lambda.send(new GetLayerVersionCommand({ LayerName: name("utils"), VersionNumber: l.Version }))).CompatibleRuntimes, ["nodejs20.x"], "runtimes");
    await lambda.send(new DeleteLayerVersionCommand({ LayerName: name("utils"), VersionNumber: l.Version }));
  });
  await t.step("tags + ListFunctions", async () => {
    await lambda.send(new TagResourceCommand({ Resource: fnArn, Tags: { env: "test" } }));
    eq((await lambda.send(new ListTagsCommand({ Resource: fnArn }))).Tags.env, "test", "tag");
    assert((await lambda.send(new ListFunctionsCommand({}))).Functions.some((f) => f.FunctionName === fn), "listed");
  });
  await t.finish();
}
