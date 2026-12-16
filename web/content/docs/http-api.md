---
title: Console HTTP API
description: Script against the same routes the UI uses.
---
# Console HTTP API

The UI talks to these routes, and you can script against them too.

| Route | Method | Purpose |
|---|---|---|
| `/api/aws` | POST | Invoke an operation: `{ service, operation, input }` |
| `/api/aws/operations?service=s3` | GET | List a service's operations |
| `/api/localstack?path=health` | GET, POST | Proxy to `/_localstack/*` (health, info, init, restart) |
| `/api/s3/object` | GET, POST | Download (`?bucket=&key=[&versionId=]`) or upload objects (form data) |
| `/api/lambda/create` | POST | Create or update a Lambda function from inline code, zipped on the server |

## Connection headers

All are optional. Defaults come from the environment.

| Header | Meaning |
|---|---|
| `x-ls-endpoint` | LocalStack endpoint URL |
| `x-ls-region` | AWS region |
| `x-ls-access-key`, `x-ls-secret-key` | Credentials. The access key selects the account |

## Example

```bash
curl -s localhost:3000/api/aws \
  -H 'content-type: application/json' \
  -H 'x-ls-region: eu-west-1' \
  -d '{"service":"sqs","operation":"ListQueues","input":{}}'
```

Responses look like `{ "data": { ... } }`. Errors return `{ "error": { "name", "message", "httpStatusCode" } }` with the AWS status code, for example 404 for a missing bucket.
