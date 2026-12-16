---
title: Service coverage
description: Which services have dedicated consoles and which use generic views.
---
# Service coverage

OpenAWS supports **34 services**. Seventeen have dedicated, AWS-style consoles. The rest have resource list views, and every operation of every service is reachable through the [API Explorer](/docs/api-explorer/).

## Dedicated consoles

| Service | Highlights |
|---|---|
| S3 | Buckets, folder browser, drag-and-drop and folder upload, preview and in-place edit, versioning, encryption, policy, CORS, lifecycle, notifications, static website hosting, access points |
| EC2 | Launch instance wizard, instances, AMIs, VPCs, subnets, security groups, key pairs, volumes |
| Lambda | Create from inline code or .zip, test events with log tail, env vars, triggers, function URLs, versions and aliases |
| DynamoDB | On-demand or provisioned tables, GSIs, streams, scan and query, item editor, PartiQL, TTL |
| SQS | Standard and FIFO queues, DLQs, send, poll, delete, purge, access and redrive policies |
| SNS | Topics, publish with attributes, subscriptions, raw delivery, filter policies |
| IAM | Users, roles, groups, managed and inline policies, access keys, cascading deletes |
| CloudWatch Logs | Log groups, retention, streams, filter patterns, live tail |
| CloudWatch | Alarms, metrics browser with charts, put metric data |
| Secrets Manager | Key/value or plaintext secrets, reveal, versioned edits, restore, force delete |
| SSM Parameter Store | String, StringList, SecureString, history |
| KMS | Symmetric, RSA, ECC and HMAC keys, aliases, rotation, scheduled deletion, encrypt and decrypt playground |
| EventBridge | Buses, pattern and schedule rules, targets, test events |
| Kinesis | On-demand or provisioned streams, put and read records |
| Step Functions | ASL editor, flow diagram, executions, event history |
| CloudFormation | Create and update stacks from YAML or JSON, validate, events, resources, outputs |
| API Gateway | REST APIs, resources, methods, stages, invoke URLs |

## Resource views

STS, Route 53, Route 53 Resolver, ACM, SES, Firehose, OpenSearch, Elasticsearch, Redshift, EventBridge Scheduler, Config, Resource Groups Tagging, Resource Groups, DynamoDB Streams, S3 Control, Transcribe, SWF and Support.

## Pro services

Services such as RDS, ECS, EKS and Cognito need LocalStack Pro. Set `LOCALSTACK_AUTH_TOKEN` and use the API Explorer for them today. Dedicated consoles are on the [roadmap](/docs/roadmap/).
