export const RUNTIMES = ["nodejs22.x", "nodejs20.x", "nodejs18.x", "python3.13", "python3.12", "python3.11", "python3.10", "java21", "java17", "dotnet8", "ruby3.3", "provided.al2023", "go1.x"];

export function templateFor(runtime: string): { filename: string; handler: string; code: string } {
  if (runtime.startsWith("nodejs"))
    return {
      filename: "index.mjs",
      handler: "index.handler",
      code: `export const handler = async (event, context) => {
  console.log("Event:", JSON.stringify(event));
  return {
    statusCode: 200,
    body: JSON.stringify({ message: "Hello from LocalStack Lambda!", input: event }),
  };
};
`,
    };
  if (runtime.startsWith("python"))
    return {
      filename: "lambda_function.py",
      handler: "lambda_function.lambda_handler",
      code: `import json

def lambda_handler(event, context):
    print("Event:", json.dumps(event))
    return {
        "statusCode": 200,
        "body": json.dumps({"message": "Hello from LocalStack Lambda!", "input": event}),
    }
`,
    };
  if (runtime.startsWith("ruby"))
    return { filename: "lambda_function.rb", handler: "lambda_function.lambda_handler", code: `require 'json'\n\ndef lambda_handler(event:, context:)\n  { statusCode: 200, body: JSON.generate({ message: 'Hello from LocalStack Lambda!' }) }\nend\n` };
  return { filename: "bootstrap", handler: "bootstrap", code: "# Upload a .zip package for this runtime\n" };
}

export const RUNTIME_GROUPS: { label: string; runtimes: { value: string; label: string }[] }[] = [
  { label: "Latest supported", runtimes: [
    { value: "nodejs22.x", label: "Node.js 22.x" }, { value: "python3.13", label: "Python 3.13" }, { value: "ruby3.3", label: "Ruby 3.3" },
    { value: "java21", label: "Java 21" }, { value: "dotnet8", label: ".NET 8 (C#/F#/PowerShell)" }, { value: "provided.al2023", label: "Amazon Linux 2023 (custom runtime)" },
  ] },
  { label: "Other supported", runtimes: [
    { value: "nodejs20.x", label: "Node.js 20.x" }, { value: "nodejs18.x", label: "Node.js 18.x" }, { value: "python3.12", label: "Python 3.12" },
    { value: "python3.11", label: "Python 3.11" }, { value: "python3.10", label: "Python 3.10" }, { value: "java17", label: "Java 17" }, { value: "provided.al2", label: "Amazon Linux 2 (custom runtime)" },
  ] },
];

export const runtimeLabel = (r?: string) => RUNTIME_GROUPS.flatMap((g) => g.runtimes).find((x) => x.value === r)?.label ?? r ?? "-";

/** Blueprints: ready-to-run starting points, like the AWS console's "Use a blueprint". */
export interface Blueprint { id: string; title: string; description: string; runtime: string; filename: string; handler: string; code: string; trigger?: "sqs" | "s3" | "apigateway" | "dynamodb" | "kinesis"; timeout?: number }
export const BLUEPRINTS: Blueprint[] = [
  {
    id: "hello-world-nodejs", title: "Hello world function", description: "A starter Node.js function that logs the event and returns it.", runtime: "nodejs22.x", filename: "index.mjs", handler: "index.handler",
    code: `export const handler = async (event) => {\n  console.log("Received event:", JSON.stringify(event, null, 2));\n  return { statusCode: 200, body: JSON.stringify({ message: "Hello from Lambda!", input: event }) };\n};\n`,
  },
  {
    id: "hello-world-python", title: "Hello world function (Python)", description: "A starter Python function that logs the event and returns a greeting.", runtime: "python3.13", filename: "lambda_function.py", handler: "lambda_function.lambda_handler",
    code: `import json\n\n\ndef lambda_handler(event, context):\n    print("Received event: " + json.dumps(event, indent=2))\n    return {"statusCode": 200, "body": json.dumps({"message": "Hello from Lambda!"})}\n`,
  },
  {
    id: "api-gateway-microservice", title: "Simple HTTP microservice", description: "Answers API Gateway or function URL requests with JSON, by HTTP method.", runtime: "nodejs22.x", filename: "index.mjs", handler: "index.handler", trigger: "apigateway",
    code: `export const handler = async (event) => {\n  const method = event.requestContext?.http?.method ?? event.httpMethod ?? "GET";\n  const body = event.body ? JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body) : null;\n  switch (method) {\n    case "GET": return json(200, { items: [], query: event.queryStringParameters ?? {} });\n    case "POST": return json(201, { created: body });\n    default: return json(405, { error: \`Unsupported method \${method}\` });\n  }\n};\n\nconst json = (statusCode, data) => ({ statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(data) });\n`,
  },
  {
    id: "sqs-poller", title: "Process messages in an SQS queue", description: "Reads a batch of SQS messages and reports failed ones individually (partial batch response).", runtime: "nodejs22.x", filename: "index.mjs", handler: "index.handler", trigger: "sqs",
    code: `export const handler = async (event) => {\n  const batchItemFailures = [];\n  for (const record of event.Records ?? []) {\n    try {\n      console.log("Message", record.messageId, record.body);\n    } catch (err) {\n      console.error(err);\n      batchItemFailures.push({ itemIdentifier: record.messageId });\n    }\n  }\n  return { batchItemFailures };\n};\n`,
  },
  {
    id: "s3-get-object", title: "Get S3 object", description: "Runs on an S3 upload and reads the new object's metadata with the AWS SDK.", runtime: "nodejs22.x", filename: "index.mjs", handler: "index.handler", trigger: "s3",
    code: `import { S3Client, HeadObjectCommand } from "@aws-sdk/client-s3";\n\n// Inside LocalStack the SDK reaches S3 through AWS_ENDPOINT_URL, which LocalStack sets for you.\nconst s3 = new S3Client({ forcePathStyle: true });\n\nexport const handler = async (event) => {\n  const rec = event.Records[0].s3;\n  const Key = decodeURIComponent(rec.object.key.replace(/\\+/g, " "));\n  const head = await s3.send(new HeadObjectCommand({ Bucket: rec.bucket.name, Key }));\n  console.log("CONTENT TYPE:", head.ContentType);\n  return head.ContentType;\n};\n`,
  },
  {
    id: "dynamodb-process-stream", title: "Process DynamoDB stream records", description: "Logs INSERT, MODIFY and REMOVE events from a table stream.", runtime: "python3.13", filename: "lambda_function.py", handler: "lambda_function.lambda_handler", trigger: "dynamodb",
    code: `import json\n\n\ndef lambda_handler(event, context):\n    for record in event["Records"]:\n        print(record["eventID"], record["eventName"])\n        print("DynamoDB Record: " + json.dumps(record["dynamodb"], indent=2))\n    return "Successfully processed {} records.".format(len(event["Records"]))\n`,
  },
  {
    id: "kinesis-process-record", title: "Process Kinesis records", description: "Decodes base64 Kinesis payloads and logs them.", runtime: "python3.13", filename: "lambda_function.py", handler: "lambda_function.lambda_handler", trigger: "kinesis",
    code: `import base64\n\n\ndef lambda_handler(event, context):\n    for record in event["Records"]:\n        payload = base64.b64decode(record["kinesis"]["data"]).decode("utf-8")\n        print("Decoded payload: " + payload)\n    return "Successfully processed {} records.".format(len(event["Records"]))\n`,
  },
];

export const BASIC_EXECUTION_POLICY = {
  Version: "2012-10-17",
  Statement: [
    { Effect: "Allow", Action: "logs:CreateLogGroup", Resource: "arn:aws:logs:*:*:*" },
    { Effect: "Allow", Action: ["logs:CreateLogStream", "logs:PutLogEvents"], Resource: "arn:aws:logs:*:*:log-group:/aws/lambda/*:*" },
  ],
};
export const LAMBDA_TRUST_POLICY = { Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" }] };

/** Policy templates offered under "Create a new role from AWS policy templates". */
export const POLICY_TEMPLATES: { id: string; label: string; statement: Record<string, unknown> }[] = [
  { id: "s3-read", label: "Amazon S3 object read-only permissions", statement: { Effect: "Allow", Action: ["s3:GetObject"], Resource: "arn:aws:s3:::*" } },
  { id: "sqs-poller", label: "Amazon SQS poller permissions", statement: { Effect: "Allow", Action: ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"], Resource: "arn:aws:sqs:*" } },
  { id: "ddb-stream", label: "Simple microservice permissions (DynamoDB)", statement: { Effect: "Allow", Action: ["dynamodb:DeleteItem", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:Scan", "dynamodb:UpdateItem"], Resource: "arn:aws:dynamodb:*:*:table/*" } },
  { id: "kinesis", label: "AWS Lambda Kinesis stream poller permissions", statement: { Effect: "Allow", Action: ["kinesis:GetRecords", "kinesis:GetShardIterator", "kinesis:DescribeStream", "kinesis:ListStreams"], Resource: "*" } },
  { id: "sns-publish", label: "Amazon SNS publish policy", statement: { Effect: "Allow", Action: ["sns:Publish"], Resource: "arn:aws:sns:*:*:*" } },
];
