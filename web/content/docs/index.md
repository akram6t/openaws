---
title: Introduction
description: What OpenAWS is, what it does, and how it works.
---
# Introduction

**OpenAWS** is a fast, open-source, AWS-style management console for [LocalStack](https://github.com/localstack/localstack), the local AWS cloud emulator. It gives you the familiar AWS Console experience (service navigation, breadcrumbs, tables with bulk actions, and full-page create forms) on top of the cloud running on your own machine.

![OpenAWS console home](/screenshots/home.png)

## Why use it

LocalStack gives you a full AWS cloud on `localhost:4566`, but you normally drive it through the CLI. OpenAWS lets you:

- **See everything at a glance**: health of every service, resource counts, and a cross-service Resource Explorer.
- **Manage resources visually**: the flows you know from the AWS Console, without a real AWS bill.
- **Switch accounts and regions instantly**: LocalStack isolates state per access key and region, and OpenAWS turns that into two dropdowns.
- **Call any API**: the API Explorer runs every operation of all 34 services and shows the matching `awslocal` command.
- **Stay local**: credentials never leave the app's server, and nothing touches real AWS.

## What's included

| Area | What you get |
|---|---|
| Dedicated consoles | S3, EC2, Lambda, DynamoDB, SQS, SNS, IAM, CloudWatch Logs, CloudWatch, Secrets Manager, SSM Parameter Store, KMS, EventBridge, Kinesis, Step Functions, CloudFormation, API Gateway |
| Resource views | 18 more services, including STS, Route 53, ACM, SES, Firehose, OpenSearch and Redshift |
| Tools | API Explorer, Resource Explorer, LocalStack System page, activity log, in-app docs |
| Accounts | Unlimited profiles, each with its own endpoint, region and access key |

## How it works

```text
Browser (React UI)
   │  fetch /api/aws { service, operation, input }
   ▼
Next.js route handlers (server)
   │  AWS SDK v3 client per service, credentials and region from the active profile
   ▼
LocalStack :4566 (one edge endpoint for every service)
```

All AWS calls run server-side, so there are no CORS problems and access keys never reach the browser bundle. Every call is recorded in the **activity log** (the terminal icon in the top bar) with its duration and result.

## Next steps

- [Install OpenAWS with Docker](/docs/installation/) in about a minute.
- Learn how [accounts and regions](/docs/accounts-regions/) work.
- Jump into a service guide, starting with [Amazon S3](/docs/s3/).

> OpenAWS is a community project and is not affiliated with, endorsed by, or sponsored by Amazon Web Services or LocalStack.
