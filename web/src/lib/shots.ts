export type Shot = { slug: string; title: string; desc: string; path: string; group: string };
export const SHOTS: Shot[] = [
  { slug: "home", title: "Console home", desc: "Account, region, service health and resource counts at a glance.", path: "/", group: "Overview" },
  { slug: "resources", title: "Resource Explorer", desc: "Every resource across 22 types in the current account and region.", path: "/resources", group: "Overview" },
  { slug: "s3-buckets", title: "S3 buckets", desc: "Account snapshot, bucket list, copy ARN, empty and delete.", path: "/s3", group: "Storage" },
  { slug: "s3-objects", title: "S3 object browser", desc: "Folders, drag-and-drop upload, download, versions and properties.", path: "/s3/acme-web-assets", group: "Storage" },
  { slug: "s3-create", title: "Create bucket", desc: "The full AWS-style create form: ownership, versioning, encryption, tags.", path: "/s3/create", group: "Storage" },
  { slug: "ec2-instances", title: "EC2 instances", desc: "Start, stop, reboot and terminate with IPs, AZs and AMIs.", path: "/ec2", group: "Compute" },
  { slug: "ec2-launch", title: "Launch an instance", desc: "AMI quick start, instance type, key pair, network and storage.", path: "/ec2/launch", group: "Compute" },
  { slug: "lambda-functions", title: "Lambda functions", desc: "Runtime, memory, timeout and code size for every function.", path: "/lambda", group: "Compute" },
  { slug: "dynamodb-tables", title: "DynamoDB tables", desc: "Status, keys, item counts and capacity mode.", path: "/dynamodb", group: "Database" },
  { slug: "dynamodb-items", title: "DynamoDB item explorer", desc: "Scan, query, filter, PartiQL and an inline item editor.", path: "/dynamodb/Users", group: "Database" },
  { slug: "sqs-queues", title: "SQS queues", desc: "Standard and FIFO queues with available, in-flight and delayed counts.", path: "/sqs", group: "Integration" },
  { slug: "iam", title: "IAM", desc: "Users, roles, groups and policies with cascading deletes.", path: "/iam", group: "Security" },
  { slug: "explorer", title: "API Explorer", desc: "Run any operation of 34 services and copy the awslocal command.", path: "/explorer", group: "Tools" },
  { slug: "system", title: "LocalStack system", desc: "Version, edition, per-service state, init hooks, restart and reset.", path: "/system", group: "Tools" },
];
