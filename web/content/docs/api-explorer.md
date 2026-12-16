---
title: API Explorer
description: Call any operation of any supported service.
---
# API Explorer

The API Explorer can call **any operation of all 34 SDK clients**. Pick a service and an operation, write the input JSON, and press **Execute** (or `Ctrl` + `Enter`).

![API Explorer](/screenshots/explorer.png)

## What you get

- The full **response**, or a structured error with the AWS status code.
- The equivalent **`awslocal` command**, so you can move a call into a script.
- A **history** of your calls in this session.

## Binary values

Binary inputs accept `{"$text": "..."}` for UTF-8 or `{"$binary": "<base64>"}`. Binary outputs come back as `$text` when they're printable, otherwise as `$binary`.

```json
{
  "Bucket": "demo-bucket",
  "Key": "hello.txt",
  "Body": { "$text": "hi" }
}
```

## Examples

List queues:

```json
// service: sqs   operation: ListQueues
{}
```

Put an item:

```json
// service: dynamodb   operation: PutItem
{ "TableName": "Users", "Item": { "userId": { "S": "u-100" }, "name": { "S": "Test" } } }
```
