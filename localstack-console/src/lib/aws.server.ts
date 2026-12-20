import "server-only";
import { NodeHttpHandler } from "@smithy/node-http-handler";

export interface Connection {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Mod = Record<string, any>;

// Literal imports so the bundler can resolve every SDK package.
const LOADERS: Record<string, { load: () => Promise<Mod>; client: string }> = {
  s3: { load: () => import("@aws-sdk/client-s3"), client: "S3Client" },
  dynamodb: { load: () => import("@aws-sdk/client-dynamodb"), client: "DynamoDBClient" },
  dynamodbstreams: { load: () => import("@aws-sdk/client-dynamodb-streams"), client: "DynamoDBStreamsClient" },
  lambda: { load: () => import("@aws-sdk/client-lambda"), client: "LambdaClient" },
  sqs: { load: () => import("@aws-sdk/client-sqs"), client: "SQSClient" },
  sns: { load: () => import("@aws-sdk/client-sns"), client: "SNSClient" },
  iam: { load: () => import("@aws-sdk/client-iam"), client: "IAMClient" },
  sts: { load: () => import("@aws-sdk/client-sts"), client: "STSClient" },
  logs: { load: () => import("@aws-sdk/client-cloudwatch-logs"), client: "CloudWatchLogsClient" },
  cloudwatch: { load: () => import("@aws-sdk/client-cloudwatch"), client: "CloudWatchClient" },
  secretsmanager: { load: () => import("@aws-sdk/client-secrets-manager"), client: "SecretsManagerClient" },
  ssm: { load: () => import("@aws-sdk/client-ssm"), client: "SSMClient" },
  kms: { load: () => import("@aws-sdk/client-kms"), client: "KMSClient" },
  events: { load: () => import("@aws-sdk/client-eventbridge"), client: "EventBridgeClient" },
  kinesis: { load: () => import("@aws-sdk/client-kinesis"), client: "KinesisClient" },
  stepfunctions: { load: () => import("@aws-sdk/client-sfn"), client: "SFNClient" },
  cloudformation: { load: () => import("@aws-sdk/client-cloudformation"), client: "CloudFormationClient" },
  apigateway: { load: () => import("@aws-sdk/client-api-gateway"), client: "APIGatewayClient" },
  ec2: { load: () => import("@aws-sdk/client-ec2"), client: "EC2Client" },
  route53: { load: () => import("@aws-sdk/client-route-53"), client: "Route53Client" },
  route53resolver: { load: () => import("@aws-sdk/client-route53resolver"), client: "Route53ResolverClient" },
  acm: { load: () => import("@aws-sdk/client-acm"), client: "ACMClient" },
  ses: { load: () => import("@aws-sdk/client-ses"), client: "SESClient" },
  firehose: { load: () => import("@aws-sdk/client-firehose"), client: "FirehoseClient" },
  opensearch: { load: () => import("@aws-sdk/client-opensearch"), client: "OpenSearchClient" },
  redshift: { load: () => import("@aws-sdk/client-redshift"), client: "RedshiftClient" },
  scheduler: { load: () => import("@aws-sdk/client-scheduler"), client: "SchedulerClient" },
  config: { load: () => import("@aws-sdk/client-config-service"), client: "ConfigServiceClient" },
  resourcegroupstaggingapi: { load: () => import("@aws-sdk/client-resource-groups-tagging-api"), client: "ResourceGroupsTaggingAPIClient" },
  "resource-groups": { load: () => import("@aws-sdk/client-resource-groups"), client: "ResourceGroupsClient" },
  s3control: { load: () => import("@aws-sdk/client-s3-control"), client: "S3ControlClient" },
  transcribe: { load: () => import("@aws-sdk/client-transcribe"), client: "TranscribeClient" },
  swf: { load: () => import("@aws-sdk/client-swf"), client: "SWFClient" },
  support: { load: () => import("@aws-sdk/client-support"), client: "SupportClient" },
};

export const SUPPORTED_SERVICES = Object.keys(LOADERS);

const clientCache = new Map<string, any>();

export async function getModule(service: string): Promise<Mod> {
  const l = LOADERS[service];
  if (!l) throw new HttpError(400, `Unknown service '${service}'`);
  return l.load();
}

export async function getClient(service: string, conn: Connection) {
  const key = `${service}|${conn.endpoint}|${conn.region}|${conn.accessKeyId}|${conn.secretAccessKey}`;
  const cached = clientCache.get(key);
  if (cached) return cached;
  const mod = await getModule(service);
  const Ctor = mod[LOADERS[service].client];
  // S3 Control endpoint rules put "{AccountId}." in front of the host, which breaks IP endpoints (127.0.0.1)
  // and can't resolve locally. Give the SDK a placeholder host and put the real one back on the wire.
  const realUrl = new URL(conn.endpoint);
  const sdkEndpoint = service === "s3control" ? `${realUrl.protocol}//s3control.openaws.internal${realUrl.port ? ":" + realUrl.port : ""}${realUrl.pathname.replace(/\/$/, "")}` : conn.endpoint;
  const client = new Ctor({
    endpoint: sdkEndpoint,
    region: conn.region,
    credentials: { accessKeyId: conn.accessKeyId, secretAccessKey: conn.secretAccessKey },
    forcePathStyle: service === "s3" ? true : undefined,
    disableHostPrefix: true, // s3control prefixes {AccountId}. to the host, which local endpoints cannot resolve
    maxAttempts: 2,
    // Force HTTP/1.1 everywhere (Kinesis/Transcribe default to HTTP/2, which LocalStack's gateway doesn't need).
    requestHandler: new NodeHttpHandler({ connectionTimeout: 5000, requestTimeout: 60000 }),
  });
  if (service === "s3control") {
    client.middlewareStack.add(
      (next: any) => async (args: any) => {
        const req = args.request;
        if (req) {
          req.hostname = realUrl.hostname;
          if (req.headers?.host) req.headers.host = realUrl.host;
        }
        return next(args);
      },
      { step: "finalizeRequest", name: "openawsStripAccountHost", priority: "low" },
    );
  }
  clientCache.set(key, client);
  return client;
}

export async function listOperations(service: string): Promise<string[]> {
  const mod = await getModule(service);
  return Object.keys(mod)
    .filter((k) => /^[A-Z][A-Za-z0-9]+Command$/.test(k) && typeof mod[k] === "function")
    .map((k) => k.slice(0, -"Command".length))
    .sort();
}

export async function invoke(service: string, operation: string, input: unknown, conn: Connection) {
  const mod = await getModule(service);
  const Cmd = mod[`${operation}Command`];
  if (!Cmd) throw new HttpError(400, `Operation '${operation}' does not exist on ${service}`);
  const client = await getClient(service, conn);
  const out = await client.send(new Cmd(reviveBinary(input ?? {})));
  return out;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;
const TIME_KEY = /(Time|Date|Timestamp|Before|After|Time[Ss]tamp)$/;

/**
 * Accepts {"$binary":"<base64>"} or {"$text":"..."} markers in input and converts them to Uint8Array.
 * ISO-8601 strings under timestamp-like keys (StartTime, EndTime, Timestamp, ...) become Date objects:
 * JSON has no date type, and binary protocols such as CloudWatch's CBOR need a real timestamp.
 */
function reviveBinary(v: any, key = ""): any {
  if (Array.isArray(v)) return v.map((x) => reviveBinary(x, key));
  if (v && typeof v === "object") {
    if (typeof v.$binary === "string" && Object.keys(v).length === 1) return Buffer.from(v.$binary, "base64");
    if (typeof v.$text === "string" && Object.keys(v).length === 1) return new TextEncoder().encode(v.$text);
    if (typeof v.$date === "string" && Object.keys(v).length === 1) return new Date(v.$date);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, reviveBinary(x, k)]));
  }
  if (typeof v === "string" && TIME_KEY.test(key) && ISO_TIME.test(v)) return new Date(v);
  return v;
}

/** Make SDK output JSON safe: binary -> text (or base64), streams dropped, dates ISO. */
export async function serialize(v: any): Promise<any> {
  if (v == null) return v;
  if (v instanceof Date) return v.toISOString();
  if (v instanceof Uint8Array) {
    const text = Buffer.from(v).toString("utf8");
    const printable = !/[\u0000-\u0008\u000E-\u001F]/.test(text) && !text.includes("\uFFFD");
    return printable ? { $text: text } : { $binary: Buffer.from(v).toString("base64") };
  }
  if (typeof v === "bigint") return v.toString();
  if (Array.isArray(v)) return Promise.all(v.map(serialize));
  if (typeof v === "object") {
    if (typeof v.transformToByteArray === "function") {
      const bytes = await v.transformToByteArray();
      return serialize(bytes);
    }
    if (typeof v.pipe === "function" || typeof v.getReader === "function") return "[stream]";
    const out: Record<string, any> = {};
    for (const [k, x] of Object.entries(v)) out[k] = await serialize(x);
    return out;
  }
  return v;
}

/** When the console runs inside Docker, "localhost" from the browser's point of view is the LocalStack container. */
export function resolveEndpoint(endpoint: string): string {
  const internal = process.env.LOCALSTACK_INTERNAL_ENDPOINT;
  if (!internal) return endpoint;
  try {
    const u = new URL(endpoint);
    if (["localhost", "127.0.0.1", "localhost.localstack.cloud"].includes(u.hostname)) {
      const i = new URL(internal);
      u.hostname = i.hostname;
      if (i.port) u.port = i.port;
      return u.toString().replace(/\/$/, "");
    }
  } catch {}
  return endpoint;
}

export function connectionFromHeaders(h: Headers): Connection {
  // LOCALSTACK_LOCK_ENDPOINT pins every request to one backend (use it whenever the console is reachable publicly).
  const locked = process.env.LOCALSTACK_LOCK_ENDPOINT;
  return {
    endpoint: locked || resolveEndpoint(h.get("x-ls-endpoint") || process.env.LOCALSTACK_ENDPOINT || "http://localhost:4566"),
    region: h.get("x-ls-region") || process.env.AWS_DEFAULT_REGION || "us-east-1",
    accessKeyId: h.get("x-ls-access-key") || "test",
    secretAccessKey: h.get("x-ls-secret-key") || "test",
  };
}

export function errorBody(e: any) {
  return {
    error: {
      name: e?.name ?? "Error",
      message: e?.message ?? String(e),
      code: e?.Code ?? e?.code ?? e?.$metadata?.httpStatusCode,
      requestId: e?.$metadata?.requestId,
    },
  };
}
