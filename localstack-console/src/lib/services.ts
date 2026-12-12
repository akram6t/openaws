// Registry of every LocalStack service the console knows about.
// `console` = dedicated rich console route; otherwise the generic resource console + API explorer is used.

export type Category =
  | "Compute"
  | "Storage"
  | "Database"
  | "Application Integration"
  | "Security, Identity & Compliance"
  | "Management & Governance"
  | "Networking & Content Delivery"
  | "Analytics"
  | "Machine Learning"
  | "Business Applications";

export interface ListColumn {
  key: string; // dotted path inside each item, or "$" for primitive items
  label: string;
}

export interface GenericList {
  op: string;
  input?: Record<string, unknown>;
  items: string; // dotted path to array in response
  columns: ListColumn[];
  title: string;
}

export interface ServiceDef {
  id: string; // stable id used in URLs and API calls
  name: string; // AWS display name
  short: string;
  category: Category;
  description: string;
  healthKey: string; // key in /_localstack/health "services"
  console?: string; // dedicated console route
  lists?: GenericList[]; // for generic resource console
  pro?: boolean;
}

export const SERVICES: ServiceDef[] = [
  { id: "s3", name: "Amazon S3", short: "S3", category: "Storage", healthKey: "s3", console: "/s3", description: "Object storage built to retrieve any amount of data" },
  { id: "dynamodb", name: "Amazon DynamoDB", short: "DynamoDB", category: "Database", healthKey: "dynamodb", console: "/dynamodb", description: "Managed NoSQL key-value and document database" },
  { id: "lambda", name: "AWS Lambda", short: "Lambda", category: "Compute", healthKey: "lambda", console: "/lambda", description: "Run code without thinking about servers" },
  { id: "sqs", name: "Amazon SQS", short: "SQS", category: "Application Integration", healthKey: "sqs", console: "/sqs", description: "Managed message queues" },
  { id: "sns", name: "Amazon SNS", short: "SNS", category: "Application Integration", healthKey: "sns", console: "/sns", description: "Pub/sub messaging and notifications" },
  { id: "iam", name: "AWS IAM", short: "IAM", category: "Security, Identity & Compliance", healthKey: "iam", console: "/iam", description: "Manage users, roles and access policies" },
  { id: "logs", name: "CloudWatch Logs", short: "Logs", category: "Management & Governance", healthKey: "logs", console: "/logs", description: "Collect, store and query log data" },
  { id: "cloudwatch", name: "Amazon CloudWatch", short: "CloudWatch", category: "Management & Governance", healthKey: "cloudwatch", console: "/cloudwatch", description: "Metrics and alarms for your resources" },
  { id: "secretsmanager", name: "Secrets Manager", short: "Secrets", category: "Security, Identity & Compliance", healthKey: "secretsmanager", console: "/secretsmanager", description: "Store, rotate and retrieve secrets" },
  { id: "ssm", name: "Systems Manager", short: "SSM", category: "Management & Governance", healthKey: "ssm", console: "/ssm", description: "Parameter Store for configuration data" },
  { id: "kms", name: "AWS KMS", short: "KMS", category: "Security, Identity & Compliance", healthKey: "kms", console: "/kms", description: "Create and control encryption keys" },
  { id: "events", name: "Amazon EventBridge", short: "EventBridge", category: "Application Integration", healthKey: "events", console: "/events", description: "Serverless event bus" },
  { id: "kinesis", name: "Amazon Kinesis", short: "Kinesis", category: "Analytics", healthKey: "kinesis", console: "/kinesis", description: "Real-time data streams" },
  { id: "stepfunctions", name: "AWS Step Functions", short: "Step Functions", category: "Application Integration", healthKey: "stepfunctions", console: "/stepfunctions", description: "Visual workflows for distributed apps" },
  { id: "cloudformation", name: "AWS CloudFormation", short: "CloudFormation", category: "Management & Governance", healthKey: "cloudformation", console: "/cloudformation", description: "Infrastructure as code" },
  { id: "apigateway", name: "Amazon API Gateway", short: "API Gateway", category: "Networking & Content Delivery", healthKey: "apigateway", console: "/apigateway", description: "Create, publish and secure APIs" },
  { id: "ec2", name: "Amazon EC2", short: "EC2", category: "Compute", healthKey: "ec2", console: "/ec2", description: "Virtual servers, VPCs and networking" },
  { id: "sts", name: "AWS STS", short: "STS", category: "Security, Identity & Compliance", healthKey: "sts", description: "Temporary security credentials",
    lists: [{ title: "Caller identity", op: "GetCallerIdentity", items: "$root", columns: [{ key: "Account", label: "Account" }, { key: "Arn", label: "ARN" }, { key: "UserId", label: "User ID" }] }] },
  { id: "route53", name: "Amazon Route 53", short: "Route 53", category: "Networking & Content Delivery", healthKey: "route53", description: "Scalable DNS and domain management",
    lists: [{ title: "Hosted zones", op: "ListHostedZones", items: "HostedZones", columns: [{ key: "Name", label: "Name" }, { key: "Id", label: "ID" }, { key: "ResourceRecordSetCount", label: "Records" }, { key: "Config.PrivateZone", label: "Private" }] }] },
  { id: "route53resolver", name: "Route 53 Resolver", short: "Resolver", category: "Networking & Content Delivery", healthKey: "route53resolver", description: "DNS resolution between VPCs and networks",
    lists: [{ title: "Resolver endpoints", op: "ListResolverEndpoints", items: "ResolverEndpoints", columns: [{ key: "Name", label: "Name" }, { key: "Id", label: "ID" }, { key: "Direction", label: "Direction" }, { key: "Status", label: "Status" }] },
      { title: "Resolver rules", op: "ListResolverRules", items: "ResolverRules", columns: [{ key: "Name", label: "Name" }, { key: "DomainName", label: "Domain" }, { key: "RuleType", label: "Type" }, { key: "Status", label: "Status" }] }] },
  { id: "acm", name: "Certificate Manager", short: "ACM", category: "Security, Identity & Compliance", healthKey: "acm", description: "Provision and manage SSL/TLS certificates",
    lists: [{ title: "Certificates", op: "ListCertificates", items: "CertificateSummaryList", columns: [{ key: "DomainName", label: "Domain" }, { key: "Status", label: "Status" }, { key: "Type", label: "Type" }, { key: "CertificateArn", label: "ARN" }] }] },
  { id: "ses", name: "Amazon SES", short: "SES", category: "Business Applications", healthKey: "ses", description: "Email sending and receiving",
    lists: [{ title: "Verified identities", op: "ListIdentities", items: "Identities", columns: [{ key: "$", label: "Identity" }] }] },
  { id: "firehose", name: "Kinesis Data Firehose", short: "Firehose", category: "Analytics", healthKey: "firehose", description: "Load streaming data into data stores",
    lists: [{ title: "Delivery streams", op: "ListDeliveryStreams", items: "DeliveryStreamNames", columns: [{ key: "$", label: "Stream name" }] }] },
  { id: "opensearch", name: "Amazon OpenSearch", short: "OpenSearch", category: "Analytics", healthKey: "opensearch", description: "Search and log analytics",
    lists: [{ title: "Domains", op: "ListDomainNames", items: "DomainNames", columns: [{ key: "DomainName", label: "Domain" }, { key: "EngineType", label: "Engine" }] }] },
  { id: "redshift", name: "Amazon Redshift", short: "Redshift", category: "Database", healthKey: "redshift", description: "Cloud data warehouse",
    lists: [{ title: "Clusters", op: "DescribeClusters", items: "Clusters", columns: [{ key: "ClusterIdentifier", label: "Cluster" }, { key: "NodeType", label: "Node type" }, { key: "ClusterStatus", label: "Status" }, { key: "DBName", label: "DB" }] }] },
  { id: "scheduler", name: "EventBridge Scheduler", short: "Scheduler", category: "Application Integration", healthKey: "scheduler", description: "Create, run and manage scheduled tasks",
    lists: [{ title: "Schedules", op: "ListSchedules", items: "Schedules", columns: [{ key: "Name", label: "Name" }, { key: "GroupName", label: "Group" }, { key: "State", label: "State" }, { key: "Target.Arn", label: "Target" }] },
      { title: "Schedule groups", op: "ListScheduleGroups", items: "ScheduleGroups", columns: [{ key: "Name", label: "Name" }, { key: "State", label: "State" }, { key: "Arn", label: "ARN" }] }] },
  { id: "config", name: "AWS Config", short: "Config", category: "Management & Governance", healthKey: "config", description: "Track resource configuration changes",
    lists: [{ title: "Config rules", op: "DescribeConfigRules", items: "ConfigRules", columns: [{ key: "ConfigRuleName", label: "Rule" }, { key: "ConfigRuleState", label: "State" }] },
      { title: "Recorders", op: "DescribeConfigurationRecorders", items: "ConfigurationRecorders", columns: [{ key: "name", label: "Name" }, { key: "roleARN", label: "Role" }] }] },
  { id: "resourcegroupstaggingapi", name: "Resource Groups Tagging", short: "Tagging", category: "Management & Governance", healthKey: "resourcegroupstaggingapi", description: "Find resources across services by tag",
    lists: [{ title: "Tagged resources", op: "GetResources", items: "ResourceTagMappingList", columns: [{ key: "ResourceARN", label: "Resource ARN" }, { key: "Tags", label: "Tags" }] }] },
  { id: "resource-groups", name: "Resource Groups", short: "Resource Groups", category: "Management & Governance", healthKey: "resource-groups", description: "Organize resources into groups",
    lists: [{ title: "Groups", op: "ListGroups", items: "GroupIdentifiers", columns: [{ key: "GroupName", label: "Name" }, { key: "GroupArn", label: "ARN" }] }] },
  { id: "dynamodbstreams", name: "DynamoDB Streams", short: "DDB Streams", category: "Database", healthKey: "dynamodbstreams", description: "Item-level change data capture",
    lists: [{ title: "Streams", op: "ListStreams", items: "Streams", columns: [{ key: "TableName", label: "Table" }, { key: "StreamLabel", label: "Label" }, { key: "StreamArn", label: "ARN" }] }] },
  { id: "s3control", name: "S3 Control", short: "S3 Control", category: "Storage", healthKey: "s3control", description: "Account-level S3 configuration",
    lists: [] },
  { id: "transcribe", name: "Amazon Transcribe", short: "Transcribe", category: "Machine Learning", healthKey: "transcribe", description: "Automatic speech recognition",
    lists: [{ title: "Transcription jobs", op: "ListTranscriptionJobs", items: "TranscriptionJobSummaries", columns: [{ key: "TranscriptionJobName", label: "Job" }, { key: "LanguageCode", label: "Language" }, { key: "TranscriptionJobStatus", label: "Status" }, { key: "CreationTime", label: "Created" }] }] },
  { id: "swf", name: "Simple Workflow", short: "SWF", category: "Application Integration", healthKey: "swf", description: "Coordinate work across distributed components",
    lists: [{ title: "Registered domains", op: "ListDomains", input: { registrationStatus: "REGISTERED" }, items: "domainInfos", columns: [{ key: "name", label: "Domain" }, { key: "status", label: "Status" }, { key: "description", label: "Description" }] }] },
  { id: "support", name: "AWS Support", short: "Support", category: "Management & Governance", healthKey: "support", description: "Support cases API",
    lists: [{ title: "Cases", op: "DescribeCases", items: "cases", columns: [{ key: "caseId", label: "Case" }, { key: "subject", label: "Subject" }, { key: "status", label: "Status" }] }] },
];

export const SERVICE_MAP: Record<string, ServiceDef> = Object.fromEntries(SERVICES.map((s) => [s.id, s]));

export const CATEGORIES: Category[] = Array.from(new Set(SERVICES.map((s) => s.category)));

export function serviceHref(s: ServiceDef) {
  return s.console ?? `/services/${s.id}`;
}

export const REGIONS = [
  "us-east-1", "us-east-2", "us-west-1", "us-west-2", "ca-central-1", "sa-east-1",
  "eu-west-1", "eu-west-2", "eu-west-3", "eu-central-1", "eu-north-1", "eu-south-1",
  "ap-south-1", "ap-southeast-1", "ap-southeast-2", "ap-northeast-1", "ap-northeast-2", "ap-east-1",
  "me-south-1", "af-south-1",
];
