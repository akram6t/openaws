export const SITE = {
  name: "OpenAWS",
  tagline: "The AWS Console experience, for your local cloud.",
  description: "A fast, open-source, AWS-style management console for LocalStack. Manage S3, EC2, DynamoDB, Lambda, SQS, IAM and 34 services across accounts and regions, all on your machine.",
  repo: "https://github.com/akram6t/openaws",
  author: "Akram Khan",
  authorUrl: "https://github.com/akram6t",
};
export const asset = (p: string) => `${process.env.NEXT_PUBLIC_BASE_PATH || ""}${p}`;
