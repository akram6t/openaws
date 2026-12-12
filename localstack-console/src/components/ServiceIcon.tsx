import React from "react";
import { SERVICE_MAP, Category } from "@/lib/services";

const CAT_COLORS: Record<Category, [string, string]> = {
  Compute: ["#c8511b", "#ff9900"],
  Storage: ["#1b660f", "#6cae3e"],
  Database: ["#2e27ad", "#527fff"],
  "Application Integration": ["#b0084d", "#ff4f8b"],
  "Security, Identity & Compliance": ["#bd0816", "#ff5252"],
  "Management & Governance": ["#b0084d", "#ff4f8b"],
  "Networking & Content Delivery": ["#4d27a8", "#a166ff"],
  Analytics: ["#4d27a8", "#a166ff"],
  "Machine Learning": ["#055f4e", "#56c0a7"],
  "Business Applications": ["#bd0816", "#ff5252"],
};

const ABBR: Record<string, string> = {
  s3: "S3", dynamodb: "DDB", lambda: "λ", sqs: "SQS", sns: "SNS", iam: "IAM", logs: "LOG", cloudwatch: "CW", secretsmanager: "SM", ssm: "SSM", kms: "KMS",
  events: "EB", kinesis: "KIN", stepfunctions: "SFN", cloudformation: "CFN", apigateway: "API", ec2: "EC2", sts: "STS", route53: "R53", route53resolver: "RSV",
  acm: "ACM", ses: "SES", firehose: "FH", opensearch: "OS", redshift: "RS", scheduler: "SCH", config: "CFG", resourcegroupstaggingapi: "TAG", "resource-groups": "RG",
  dynamodbstreams: "DDS", s3control: "S3C", transcribe: "TR", swf: "SWF", support: "SUP", explorer: "</>", accounts: "ACC", resources: "RES", system: "SYS",
};

export function ServiceIcon({ id, size = 32 }: { id: string; size?: number }) {
  const s = SERVICE_MAP[id];
  const [a, b] = s ? CAT_COLORS[s.category] : ["#232f3e", "#5a6b7d"];
  const label = ABBR[id] ?? id.slice(0, 3).toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-[5px] font-bold text-white"
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${a}, ${b})`, fontSize: Math.max(8, size * (label.length > 2 ? 0.3 : 0.4)) }}
    >
      {label}
    </span>
  );
}
