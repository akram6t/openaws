---
title: AWS Lambda
description: Create, test and configure Lambda functions.
---
# AWS Lambda

![Lambda functions](/screenshots/lambda-functions.png)

The functions table shows each function's runtime, state, memory, timeout, code size and last modified time.

## Create a function

Create a function from a **runtime template** with inline code (Node.js, Python or Ruby), or upload a **.zip**. You set:

- Function name, runtime and handler (for example `index.handler`)
- Execution role ARN
- Memory and timeout
- Environment variables and a description

Inline code is zipped on the server by `/api/lambda/create`, so you can go from an idea to a running function without leaving the browser.

## Test

Save **test events** and invoke the function. The result panel shows the response payload and the decoded **log tail**.

> LocalStack runs each Lambda in a Docker container for its runtime. The first invoke can take several seconds while the image downloads. Keep the Docker socket mounted into LocalStack.

## Configure

| Section | What you can change |
|---|---|
| Code | Edit inline code and deploy |
| Configuration | Memory, timeout, handler, runtime, environment variables |
| Triggers | Event source mappings, for example SQS, Kinesis or DynamoDB Streams |
| Function URL | Create a URL and call the function over HTTP |
| Versions and aliases | Publish versions and point aliases at them |

## Logs

Function logs go to CloudWatch Logs under `/aws/lambda/<function-name>`. Open them from the **Monitor** link or the [Logs console](/docs/observability/).
