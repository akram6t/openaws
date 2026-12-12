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
