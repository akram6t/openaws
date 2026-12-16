---
title: Kinesis, Step Functions and more
description: Streams, state machines, stacks and REST APIs.
---
# Kinesis, Step Functions and more

## Kinesis Data Streams

Create on-demand or provisioned streams, view shards, **put records**, and **read records** with a shard iterator.

## Step Functions

- Write state machines in the **ASL editor**, with a live **flow diagram** of the definition.
- **Start** and stop executions, and inspect each execution's **event history**.

## CloudFormation

- Create and update stacks from **YAML or JSON** templates, and **validate** templates first.
- View a stack's **resources**, **events**, **outputs** and template. Delete stacks when you're done.

```yaml
Resources:
  AssetsBucket:
    Type: AWS::S3::Bucket
    Properties:
      BucketName: my-assets
```

## API Gateway

- Create **REST APIs**, resources and methods (Lambda proxy or mock integration).
- Deploy to **stages** and copy the LocalStack **invoke URL**:

```text
http://localhost:4566/restapis/<api-id>/<stage>/_user_request_/<path>
```

## Everything else

The remaining services have resource list views on their service page, and every operation is available in the [API Explorer](/docs/api-explorer/).
