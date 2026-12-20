// AWS-style per-service left navigation. When the current route belongs to a service listed here,
// the side panel switches from the global console nav to that service's own navigation, like the AWS console.

export interface NavLink { label: string; href: string; exact?: boolean }
export interface NavSection { title?: string; links: NavLink[] }
export interface ServiceNav { title: string; home: string; prefix: string; sections: NavSection[] }

export const SERVICE_NAVS: ServiceNav[] = [
  {
    title: "Amazon S3", home: "/s3", prefix: "/s3",
    sections: [
      { links: [{ label: "General purpose buckets", href: "/s3", exact: true }, { label: "Access Points", href: "/s3/access-points" }] },
      { links: [{ label: "Block Public Access settings for this account", href: "/s3/settings" }] },
      { title: "Tools", links: [{ label: "S3 API Explorer", href: "/explorer?service=s3" }] },
    ],
  },
  {
    title: "DynamoDB", home: "/dynamodb/dashboard", prefix: "/dynamodb",
    sections: [
      { links: [{ label: "Dashboard", href: "/dynamodb/dashboard" }, { label: "Tables", href: "/dynamodb" }, { label: "Explore items", href: "/dynamodb/explore" }, { label: "PartiQL editor", href: "/dynamodb/partiql" }, { label: "Backups", href: "/dynamodb/backups" }] },
      { title: "DAX & integrations", links: [{ label: "Streams and Lambda triggers", href: "/lambda/event-source-mappings" }] },
      { title: "Tools", links: [{ label: "DynamoDB API Explorer", href: "/explorer?service=dynamodb" }] },
    ],
  },
  {
    title: "AWS Lambda", home: "/lambda/dashboard", prefix: "/lambda",
    sections: [
      { links: [{ label: "Dashboard", href: "/lambda/dashboard" }, { label: "Functions", href: "/lambda" }] },
      { title: "Additional resources", links: [{ label: "Event source mappings", href: "/lambda/event-source-mappings" }, { label: "Layers", href: "/lambda/layers" }] },
      { title: "Related AWS resources", links: [{ label: "Step Functions state machines", href: "/stepfunctions" }, { label: "CloudWatch log groups", href: "/logs" }] },
      { title: "Tools", links: [{ label: "Lambda API Explorer", href: "/explorer?service=lambda" }] },
    ],
  },
  { title: "Amazon SQS", home: "/sqs", prefix: "/sqs", sections: [{ links: [{ label: "Queues", href: "/sqs" }, { label: "Create queue", href: "/sqs/create" }] }, { title: "Related", links: [{ label: "SNS topics", href: "/sns" }, { label: "Lambda event source mappings", href: "/lambda/event-source-mappings" }] }, { title: "Tools", links: [{ label: "SQS API Explorer", href: "/explorer?service=sqs" }] }] },
  { title: "Amazon SNS", home: "/sns", prefix: "/sns", sections: [{ links: [{ label: "Topics", href: "/sns" }] }] },
  {
    title: "Identity and Access Management (IAM)", home: "/iam", prefix: "/iam",
    sections: [
      { links: [{ label: "Dashboard", href: "/iam", exact: true }] },
      { title: "Access management", links: [{ label: "User groups", href: "/iam/groups" }, { label: "Users", href: "/iam/users" }, { label: "Roles", href: "/iam/roles" }, { label: "Policies", href: "/iam/policies" }, { label: "Identity providers", href: "/iam/identity-providers" }] },
      { title: "Tools", links: [{ label: "IAM API Explorer", href: "/explorer?service=iam" }] },
    ],
  },
  { title: "CloudWatch Logs", home: "/logs", prefix: "/logs", sections: [{ links: [{ label: "Log groups", href: "/logs" }] }] },
  { title: "CloudWatch", home: "/cloudwatch", prefix: "/cloudwatch", sections: [{ links: [{ label: "Alarms and metrics", href: "/cloudwatch" }] }, { title: "Logs", links: [{ label: "Log groups", href: "/logs" }] }] },
  { title: "Secrets Manager", home: "/secretsmanager", prefix: "/secretsmanager", sections: [{ links: [{ label: "Secrets", href: "/secretsmanager" }] }] },
  { title: "Systems Manager", home: "/ssm", prefix: "/ssm", sections: [{ title: "Application Management", links: [{ label: "Parameter Store", href: "/ssm" }] }] },
  { title: "Key Management Service", home: "/kms", prefix: "/kms", sections: [{ links: [{ label: "Customer managed keys", href: "/kms" }] }] },
  { title: "Amazon EventBridge", home: "/events", prefix: "/events", sections: [{ title: "Buses", links: [{ label: "Event buses and rules", href: "/events" }] }] },
  { title: "Amazon Kinesis", home: "/kinesis", prefix: "/kinesis", sections: [{ links: [{ label: "Data streams", href: "/kinesis" }] }] },
  { title: "Step Functions", home: "/stepfunctions", prefix: "/stepfunctions", sections: [{ links: [{ label: "State machines", href: "/stepfunctions" }] }] },
  { title: "CloudFormation", home: "/cloudformation", prefix: "/cloudformation", sections: [{ links: [{ label: "Stacks", href: "/cloudformation" }] }] },
  { title: "API Gateway", home: "/apigateway", prefix: "/apigateway", sections: [{ links: [{ label: "APIs", href: "/apigateway" }] }] },
  {
    title: "EC2", home: "/ec2", prefix: "/ec2",
    sections: [
      { title: "Instances", links: [{ label: "Instances", href: "/ec2?tab=instances" }, { label: "Launch instance", href: "/ec2/launch" }] },
      { title: "Images", links: [{ label: "AMIs", href: "/ec2?tab=amis" }] },
      { title: "Elastic Block Store", links: [{ label: "Volumes", href: "/ec2?tab=volumes" }] },
      { title: "Network & Security", links: [{ label: "Security Groups", href: "/ec2?tab=sgs" }, { label: "Key Pairs", href: "/ec2?tab=keys" }] },
      { title: "Virtual private cloud", links: [{ label: "Your VPCs", href: "/ec2?tab=vpcs" }, { label: "Subnets", href: "/ec2?tab=subnets" }] },
    ],
  },
];

export function navFor(pathname: string): ServiceNav | undefined {
  return SERVICE_NAVS.find((n) => pathname === n.prefix || pathname.startsWith(n.prefix + "/"));
}
