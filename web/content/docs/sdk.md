---
title: Using the AWS SDK with an IAM user
description: Point the AWS SDK at LocalStack, sign requests as a real IAM user, and run the deep SDK test suite.
---
# Using the AWS SDK with an IAM user

Everything the console does, your own code can do with the official AWS SDK. Point the client at LocalStack, sign the requests with an IAM user's access key instead of the `test` root keys, and your app behaves as it will on AWS.

The repo ships a test suite in `tests/sdk` that does exactly this for every service OpenAWS supports: it creates an IAM user, switches to that user's keys, and runs **430+ steps across 32 suites**.

## Create an IAM user and access key

Use the bootstrap keys (`test` / `test`, account `000000000000`) once, to create the user your app will run as. In the console go to **IAM → Users → Create user**, or with the CLI:

```bash
export AWS_ENDPOINT_URL=http://localhost:4566 AWS_REGION=us-east-1
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test

aws iam create-user --user-name app-dev
aws iam put-user-policy --user-name app-dev --policy-name dev-admin \
  --policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"*","Resource":"*"}]}'
aws iam create-access-key --user-name app-dev     # note AccessKeyId + SecretAccessKey
```

Then switch to the new keys and check who you are:

```bash
export AWS_ACCESS_KEY_ID=LKIA... AWS_SECRET_ACCESS_KEY=...
aws sts get-caller-identity
# "Arn": "arn:aws:iam::000000000000:user/app-dev"
```

Resources you create with these keys live in the account that owns the user, so they show up in the console under the `000000000000` profile.

## Configure the SDK (JavaScript v3)

```js
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { NodeHttpHandler } from "@smithy/node-http-handler";

const config = {
  endpoint: process.env.AWS_ENDPOINT_URL ?? "http://localhost:4566",
  region: "us-east-1",
  credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY },
  forcePathStyle: true,      // S3: http://localhost:4566/bucket/key
  disableHostPrefix: true,   // stops sync-localhost, data-localhost, ... host prefixes
  requestHandler: new NodeHttpHandler(), // HTTP/1.1 for every client
};

const s3 = new S3Client(config);
await s3.send(new PutObjectCommand({ Bucket: "my-bucket", Key: "hello.txt", Body: "hi" }));
```

| Option | Why |
|---|---|
| `endpoint` | Every service is on one port, `4566`. SDK v3 also reads `AWS_ENDPOINT_URL` on its own |
| `forcePathStyle` | Virtual-host S3 URLs (`bucket.localhost`) don't resolve everywhere |
| `disableHostPrefix` | Some operations prepend a host (`sync-` for Step Functions `StartSyncExecution`) |
| `requestHandler` | Kinesis and Transcribe default to HTTP/2 for streaming calls |
| S3 Control | Its endpoint rules put `{AccountId}.` in front of the host. Use `http://localhost.localstack.cloud:4566` (resolves to 127.0.0.1) |

Python (boto3) needs only `endpoint_url` and the keys:

```python
import boto3
s3 = boto3.client("s3", endpoint_url="http://localhost:4566", region_name="us-east-1",
                  aws_access_key_id="LKIA...", aws_secret_access_key="...")
```

## Temporary credentials from a role

Production code usually runs as a role. That works the same way:

```js
import { STSClient, AssumeRoleCommand } from "@aws-sdk/client-sts";
const { Credentials: c } = await new STSClient(config).send(new AssumeRoleCommand({
  RoleArn: "arn:aws:iam::000000000000:role/app-role", RoleSessionName: "dev",
}));
const s3AsRole = new S3Client({ ...config, credentials: { accessKeyId: c.AccessKeyId, secretAccessKey: c.SecretAccessKey, sessionToken: c.SessionToken } });
```

## Are IAM policies enforced?

Not in LocalStack Community. Requests are signed and attributed to the right user or role (`GetCallerIdentity` returns the user's ARN), and `SimulatePrincipalPolicy` evaluates policies, but a missing permission does not block a call. LocalStack Pro enforces policies when started with `ENFORCE_IAM=1`. The test suite checks this and reports the step as skipped on Community.

## Run the deep SDK test suite

With LocalStack running on port 4566:

```bash
cd tests/sdk
npm install
npm test                         # every suite
node run.mjs s3 dynamodb sqs     # only some suites
node run.mjs --list              # suite names
node run.mjs --json report.json  # also write a JSON report
```

| Variable | Default | Meaning |
|---|---|---|
| `AWS_ENDPOINT_URL` | `http://localhost:4566` | LocalStack gateway |
| `AWS_REGION` | `us-east-1` | Region for every client |
| `ADMIN_ACCESS_KEY_ID` / `ADMIN_SECRET_ACCESS_KEY` | `test` / `test` | Keys used only to create the test user |
| `OPENAWS_TEST_OPENSEARCH_DOMAIN` | unset | `1` also creates a real OpenSearch domain (large download) |

How a run works:

1. **Bootstrap.** With the admin keys it creates the user `openaws-sdk-tester-<run>` under path `/openaws/`, gives it an admin inline policy and an access key, and confirms with `sts:GetCallerIdentity` that requests are signed as that user.
2. **Suites.** Every suite runs with the user's keys. Resource names carry a per-run suffix, so runs never collide.
3. **Cleanup.** Each suite deletes what it created, then the bootstrap deletes the user and its key.

The exit code is `1` when any step fails, so it drops straight into CI.

## What each suite covers

| Suite | Highlights |
|---|---|
| `iam` | Roles and trust policies, inline and managed policies, policy versions, groups, login profiles, access key lifecycle, instance profiles, `SimulatePrincipalPolicy`, `AssumeRole` and S3 calls with the temporary keys, a second user's keys |
| `s3` | Regions, metadata, ranges, pagination, copy, tagging, multipart upload and abort, presigned GET and PUT, versioning and delete markers, bucket policy, CORS, lifecycle, encryption, static website, public access block, ObjectCreated events to SQS |
| `s3control` | Account public access block, access points |
| `dynamodb` | GSI and LSI, document client, conditional writes, update expressions, paginated queries, batch and transactional writes with rollback, PartiQL, TTL, PITR, capacity changes, Streams with old and new images |
| `sqs` | Redrive to a DLQ after `maxReceiveCount`, batches, delay, visibility, FIFO ordering and content-based dedup, tags, purge |
| `sns` | Fan-out to SQS, raw delivery, attribute and body filter policies, `PublishBatch`, per-protocol messages, FIFO topics |
| `lambda` | Zip deploy, invoke (sync, async, dry run), logs in CloudWatch, config and code updates, versions, aliases, concurrency, resource policy, function URLs, SQS event source mapping, layers |
| `logs`, `cloudwatch` | Retention, events, filters, metric and subscription filters; metric data and statistics, metric math, alarms firing SNS, composite alarms, dashboards |
| `secretsmanager`, `ssm`, `kms` | Versions and staging labels, binary secrets, soft delete and restore; SecureString, history, labels, paths; encryption context, re-encrypt, data keys, RSA sign and verify, HMAC, rotation, grants |
| `events`, `scheduler` | Content filtering, input transformers, delivery to SQS, rule state, archives; schedule groups, cron with time zones |
| `kinesis`, `firehose` | Two-shard streams, batch puts, reading every shard, sequence-number iterators, KMS encryption, fan-out consumers, resharding; Firehose delivery into S3 |
| `stepfunctions` | Pass, Choice, Map, Parallel, Wait, DynamoDB and SQS integrations, failure with error and cause, history, stop, EXPRESS sync executions |
| `cloudformation` | Parameters, conditions, `GetAtt`, `Sub`, `If`, exports, in-place updates, change sets |
| `apigateway` | Resources, MOCK integrations with VTL and path parameters, `TestInvokeMethod`, stages and variables, real HTTP calls, API keys and usage plans |
| `ec2` | VPC, subnet, internet gateway, routes, security groups, key pairs, launch templates, instances (run, stop, start, terminate), EBS volumes and snapshots, Elastic IPs |
| `route53`, `route53resolver`, `acm`, `ses` | Records (A, CNAME, TXT, MX, weighted), health checks; resolver endpoints and forward rules; certificate request and import; email identities, raw and templated mail read back from `/_aws/ses` |
| `redshift`, `opensearch`, `config`, `tagging`, `resourcegroups`, `transcribe`, `swf`, `support` | Control-plane flows for each |

## Results on LocalStack 4.14.0 (Community)

A full run on December 17, 2026: **414 passed, 0 failed, 18 skipped** (432 steps), in about a minute. Skips are reported with a reason, never hidden:

| Skipped step | Reason |
|---|---|
| 10 Lambda steps | No Docker in that environment. With the bundled `docker-compose.yml`, which mounts `/var/run/docker.sock`, they run |
| IAM policy enforcement | Pro only (`ENFORCE_IAM=1`) |
| DynamoDB on-demand backups, Resource Groups `ListGroupResources` | Not in Community |
| Logs `filterPattern`, SSM `AllowedPattern`, events on a disabled rule, Tagging `GetTagKeys` | Emulator gaps in 4.14.0: the call works, but the result differs from AWS |
| OpenSearch domain | Opt-in, it downloads OpenSearch |

LocalStack backs DynamoDB Streams with Kinesis, and the stream is created a moment after the table. Writes made in that gap don't reach the stream, so wait for the stream's shard (the suite does) before you depend on change records.
