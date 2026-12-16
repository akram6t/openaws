import {
  CloudFormationClient, ValidateTemplateCommand, CreateStackCommand, DescribeStacksCommand, DescribeStackResourcesCommand, DescribeStackEventsCommand,
  GetTemplateCommand, CreateChangeSetCommand, DescribeChangeSetCommand, ExecuteChangeSetCommand, ListExportsCommand, ListStacksCommand,
  DeleteStackCommand, waitUntilStackCreateComplete, waitUntilStackUpdateComplete, waitUntilChangeSetCreateComplete, waitUntilStackDeleteComplete, UpdateStackCommand,
} from "@aws-sdk/client-cloudformation";
import { S3Client, HeadBucketCommand } from "@aws-sdk/client-s3";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";
import { SQSClient, GetQueueAttributesCommand } from "@aws-sdk/client-sqs";
import { client, name, assert, eq, suite, rejects } from "../lib.mjs";

const template = (versioning, extraParam, visibility = 45) => JSON.stringify({
  AWSTemplateFormatVersion: "2010-09-09",
  Description: "OpenAWS SDK test stack",
  Parameters: { Env: { Type: "String", AllowedValues: ["dev", "prod"], Default: "dev" } },
  Conditions: { IsProd: { "Fn::Equals": [{ Ref: "Env" }, "prod"] } },
  Resources: {
    Bucket: { Type: "AWS::S3::Bucket", Properties: { VersioningConfiguration: { Status: versioning }, Tags: [{ Key: "env", Value: { Ref: "Env" } }] } },
    DLQ: { Type: "AWS::SQS::Queue" },
    Queue: { Type: "AWS::SQS::Queue", Properties: { VisibilityTimeout: visibility, RedrivePolicy: { deadLetterTargetArn: { "Fn::GetAtt": ["DLQ", "Arn"] }, maxReceiveCount: 3 } } },
    Param: { Type: "AWS::SSM::Parameter", Properties: { Type: "String", Name: { "Fn::Sub": "/${AWS::StackName}/bucket" }, Value: { Ref: "Bucket" } } },
    Topic: { Type: "AWS::SNS::Topic", Properties: { Subscription: [{ Protocol: "sqs", Endpoint: { "Fn::GetAtt": ["Queue", "Arn"] } }] } },
    Role: { Type: "AWS::IAM::Role", Properties: { AssumeRolePolicyDocument: { Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" }] } } },
    ...(extraParam ? { Extra: { Type: "AWS::SSM::Parameter", Properties: { Type: "String", Value: "added-by-changeset", Name: { "Fn::Sub": "/${AWS::StackName}/extra" } } } } : {}),
  },
  Outputs: {
    BucketName: { Value: { Ref: "Bucket" }, Export: { Name: { "Fn::Sub": "${AWS::StackName}-bucket" } } },
    QueueUrl: { Value: { Ref: "Queue" } },
    QueueArn: { Value: { "Fn::GetAtt": ["Queue", "Arn"] } },
    Mode: { Value: { "Fn::If": ["IsProd", "production", "development"] } },
  },
});

export default async function run() {
  const t = suite("cloudformation", "AWS CloudFormation");
  const cfn = client(CloudFormationClient);
  const stack = name("stack");
  let outputs = {};
  const outs = async () => Object.fromEntries((await cfn.send(new DescribeStacksCommand({ StackName: stack }))).Stacks[0].Outputs.map((o) => [o.OutputKey, o.OutputValue]));

  await t.step("ValidateTemplate", async () => {
    const r = await cfn.send(new ValidateTemplateCommand({ TemplateBody: template("Suspended") }));
    eq(r.Parameters[0].ParameterKey, "Env", "parameter");
  });
  await t.step("invalid template is rejected", () => rejects(cfn.send(new ValidateTemplateCommand({ TemplateBody: "{ not json" })), /ValidationError/, "bad template"));
  await t.step(`CreateStack ${stack} (S3, SQS+DLQ, SSM, SNS, IAM; GetAtt, Sub, If, Conditions)`, async () => {
    await cfn.send(new CreateStackCommand({ StackName: stack, TemplateBody: template("Suspended"), Parameters: [{ ParameterKey: "Env", ParameterValue: "prod" }], Capabilities: ["CAPABILITY_IAM"], Tags: [{ Key: "app", Value: "openaws" }] }));
    t.cleanup("stack", async () => { await cfn.send(new DeleteStackCommand({ StackName: stack })); await waitUntilStackDeleteComplete({ client: cfn, maxWaitTime: 120, minDelay: 1, maxDelay: 3 }, { StackName: stack }); });
    await waitUntilStackCreateComplete({ client: cfn, maxWaitTime: 120, minDelay: 1, maxDelay: 3 }, { StackName: stack });
  }, { critical: true });
  await t.step("outputs resolved (Ref, GetAtt, Fn::If)", async () => {
    outputs = await outs();
    assert(outputs.BucketName && outputs.QueueUrl && outputs.QueueArn.startsWith("arn:aws:sqs:"), "outputs");
    eq(outputs.Mode, "production", "condition evaluated");
  });
  await t.step("resources really exist (S3, SQS redrive, SSM via Fn::Sub)", async () => {
    await client(S3Client).send(new HeadBucketCommand({ Bucket: outputs.BucketName }));
    const q = await client(SQSClient).send(new GetQueueAttributesCommand({ QueueUrl: outputs.QueueUrl, AttributeNames: ["VisibilityTimeout", "RedrivePolicy"] }));
    eq(q.Attributes.VisibilityTimeout, "45", "queue visibility");
    assert(JSON.parse(q.Attributes.RedrivePolicy).deadLetterTargetArn, "redrive from GetAtt");
    eq((await client(SSMClient).send(new GetParameterCommand({ Name: `/${stack}/bucket` }))).Parameter.Value, outputs.BucketName, "param = bucket name");
  });
  await t.step("DescribeStackResources (6 resources CREATE_COMPLETE)", async () => {
    const r = await cfn.send(new DescribeStackResourcesCommand({ StackName: stack }));
    eq(r.StackResources.length, 6, "resource count");
    assert(r.StackResources.every((x) => x.ResourceStatus === "CREATE_COMPLETE"), "all complete");
  });
  await t.step("stack events + GetTemplate + ListExports", async () => {
    assert((await cfn.send(new DescribeStackEventsCommand({ StackName: stack }))).StackEvents.length > 0, "events");
    assert((await cfn.send(new GetTemplateCommand({ StackName: stack }))).TemplateBody.includes("OpenAWS SDK test stack"), "template");
    assert((await cfn.send(new ListExportsCommand({}))).Exports.some((e) => e.Name === `${stack}-bucket`), "export listed");
  });
  await t.step("UpdateStack: queue visibility 45 -> 90 applied in place", async () => {
    await cfn.send(new UpdateStackCommand({ StackName: stack, TemplateBody: template("Suspended", false, 90), Parameters: [{ ParameterKey: "Env", UsePreviousValue: true }], Capabilities: ["CAPABILITY_IAM"] }));
    await waitUntilStackUpdateComplete({ client: cfn, maxWaitTime: 120, minDelay: 1, maxDelay: 3 }, { StackName: stack });
    const q = await client(SQSClient).send(new GetQueueAttributesCommand({ QueueUrl: outputs.QueueUrl, AttributeNames: ["VisibilityTimeout"] }));
    eq(q.Attributes.VisibilityTimeout, "90", "visibility after update");
    eq((await cfn.send(new DescribeStacksCommand({ StackName: stack }))).Stacks[0].StackStatus, "UPDATE_COMPLETE", "stack status");
  });
  await t.step("change set: create, describe (Add), execute", async () => {
    const cs = "add-extra";
    await cfn.send(new CreateChangeSetCommand({ StackName: stack, ChangeSetName: cs, TemplateBody: template("Suspended", true, 90), Parameters: [{ ParameterKey: "Env", UsePreviousValue: true }], Capabilities: ["CAPABILITY_IAM"] }));
    await waitUntilChangeSetCreateComplete({ client: cfn, maxWaitTime: 60, minDelay: 1, maxDelay: 3 }, { StackName: stack, ChangeSetName: cs });
    const d = await cfn.send(new DescribeChangeSetCommand({ StackName: stack, ChangeSetName: cs }));
    assert(d.Changes.some((c) => c.ResourceChange.LogicalResourceId === "Extra" && c.ResourceChange.Action === "Add"), "Add Extra");
    await cfn.send(new ExecuteChangeSetCommand({ StackName: stack, ChangeSetName: cs }));
    await waitUntilStackUpdateComplete({ client: cfn, maxWaitTime: 120, minDelay: 1, maxDelay: 3 }, { StackName: stack });
    eq((await client(SSMClient).send(new GetParameterCommand({ Name: `/${stack}/extra` }))).Parameter.Value, "added-by-changeset", "new resource");
  });
  await t.step("ListStacks shows the stack", async () => {
    assert((await cfn.send(new ListStacksCommand({ StackStatusFilter: ["CREATE_COMPLETE", "UPDATE_COMPLETE"] }))).StackSummaries.some((s) => s.StackName === stack), "listed");
  });
  await t.finish();
}
