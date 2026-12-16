#!/usr/bin/env python3
"""Seed realistic demo data through the console API, then capture README screenshots.
Usage: python3 work/screenshots.py [base] [outdir]"""
import base64, io, json, sys, time, urllib.request, urllib.parse, zipfile
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/readme-shots"
urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler({})))

def aws(svc, op, inp=None):
    r = urllib.request.Request(BASE + "/api/aws", data=json.dumps({"service": svc, "operation": op, "input": inp or {}}).encode(), headers={"content-type": "application/json"})
    try: return json.loads(urllib.request.urlopen(r).read()).get("data", {})
    except urllib.error.HTTPError as e: print("seed err", svc, op, e.read()[:150]); return {}

def seed():
    for b in ["acme-web-assets", "acme-data-lake", "acme-backups-prod", "invoices-2026", "ml-training-data"]:
        aws("s3", "CreateBucket", {"Bucket": b})
    aws("s3", "PutBucketVersioning", {"Bucket": "acme-backups-prod", "VersioningConfiguration": {"Status": "Enabled"}})
    for k, body in [("index.html", "<h1>Acme</h1>"), ("css/site.css", "body{}"), ("js/app.js", "console.log(1)"), ("images/logo.svg", "<svg/>"), ("images/hero.jpg", "x" * 48000), ("robots.txt", "User-agent: *"), ("favicon.ico", "x" * 1200)]:
        aws("s3", "PutObject", {"Bucket": "acme-web-assets", "Key": k, "Body": body})
    for t, pk, items in [("Users", "userId", [{"userId": {"S": f"u-{i:03}"}, "name": {"S": n}, "email": {"S": f"{n.lower()}@acme.dev"}, "plan": {"S": p}, "credits": {"N": str(c)}} for i, (n, p, c) in enumerate([("Akram", "pro", 120), ("Priya", "free", 10), ("Rahul", "team", 540), ("Sara", "pro", 75), ("Vikram", "free", 0), ("Neha", "team", 300)])]),
                         ("Orders", "orderId", [{"orderId": {"S": f"ord-{1000 + i}"}, "status": {"S": s}, "total": {"N": str(v)}} for i, (s, v) in enumerate([("SHIPPED", 499), ("PENDING", 1299), ("DELIVERED", 89)])]),
                         ("Sessions", "sid", [])]:
        aws("dynamodb", "CreateTable", {"TableName": t, "BillingMode": "PAY_PER_REQUEST", "AttributeDefinitions": [{"AttributeName": pk, "AttributeType": "S"}], "KeySchema": [{"AttributeName": pk, "KeyType": "HASH"}]})
        for it in items: aws("dynamodb", "PutItem", {"TableName": t, "Item": it})
    trust = json.dumps({"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]})
    role = aws("iam", "CreateRole", {"RoleName": "lambda-exec", "AssumeRolePolicyDocument": trust}).get("Role", {}).get("Arn", "arn:aws:iam::000000000000:role/lambda-exec")
    aws("iam", "CreateRole", {"RoleName": "ecs-task-role", "AssumeRolePolicyDocument": trust})
    for u in ["akram", "priya.dev", "ci-deployer", "readonly-auditor"]: aws("iam", "CreateUser", {"UserName": u})
    aws("iam", "CreateGroup", {"GroupName": "developers"})
    for fn, rt in [("orders-api", "nodejs20.x"), ("image-resizer", "python3.12"), ("send-invoice-email", "nodejs20.x"), ("nightly-report", "python3.12")]:
        body = urllib.parse.urlencode({"name": fn, "runtime": rt, "handler": "index.handler", "role": role, "code": "exports.handler = async () => ({ statusCode: 200 })", "filename": "index.js" if rt.startswith("node") else "index.py", "memory": "256", "timeout": "15"}).encode()
        try: urllib.request.urlopen(urllib.request.Request(BASE + "/api/lambda/create", data=body, headers={"content-type": "application/x-www-form-urlencoded"}))
        except Exception as e: print("lambda", fn, e)
    for q in ["orders-queue", "email-jobs", "image-processing", "orders-dlq"]:
        url = aws("sqs", "CreateQueue", {"QueueName": q}).get("QueueUrl")
        for i in range(3 if q != "orders-dlq" else 1): aws("sqs", "SendMessage", {"QueueUrl": url, "MessageBody": json.dumps({"id": i, "queue": q})})
    aws("sqs", "CreateQueue", {"QueueName": "payments.fifo", "Attributes": {"FifoQueue": "true", "ContentBasedDeduplication": "true"}})
    for t in ["order-events", "alerts", "user-signups"]: aws("sns", "CreateTopic", {"Name": t})
    for g in ["/aws/lambda/orders-api", "/aws/lambda/image-resizer", "/ecs/web"]:
        aws("logs", "CreateLogGroup", {"logGroupName": g})
    aws("secretsmanager", "CreateSecret", {"Name": "prod/db/postgres", "SecretString": json.dumps({"username": "app", "password": "s3cr3t"})})
    aws("secretsmanager", "CreateSecret", {"Name": "prod/stripe/api-key", "SecretString": "sk_test_123"})
    for n, v in [("/acme/prod/api-url", "https://api.acme.dev"), ("/acme/prod/feature-flags", '{"newCheckout":true}'), ("/acme/dev/log-level", "debug")]:
        aws("ssm", "PutParameter", {"Name": n, "Value": v, "Type": "String", "Overwrite": True})
    aws("kms", "CreateKey", {"Description": "S3 data lake key"})
    imgs = aws("ec2", "DescribeImages", {}).get("Images", [])
    ami = next((i["ImageId"] for i in imgs if (i.get("Name") or "").startswith("amzn2")), imgs[0]["ImageId"] if imgs else "ami-12c6146b")
    for name, t in [("web-server-1", "t3.micro"), ("web-server-2", "t3.micro"), ("api-backend", "m5.large"), ("bastion", "t2.micro")]:
        aws("ec2", "RunInstances", {"ImageId": ami, "InstanceType": t, "MinCount": 1, "MaxCount": 1, "TagSpecifications": [{"ResourceType": "instance", "Tags": [{"Key": "Name", "Value": name}]}]})
    aws("cloudwatch", "PutMetricData", {"Namespace": "Acme/Orders", "MetricData": [{"MetricName": "OrdersPlaced", "Value": v, "Unit": "Count"} for v in (5, 9, 14)]})
    aws("cloudwatch", "PutMetricAlarm", {"AlarmName": "HighErrorRate", "Namespace": "Acme/Orders", "MetricName": "Errors", "Statistic": "Sum", "Period": 60, "EvaluationPeriods": 1, "Threshold": 10, "ComparisonOperator": "GreaterThanThreshold"})
    aws("events", "PutRule", {"Name": "nightly-report-schedule", "ScheduleExpression": "cron(0 2 * * ? *)"})
    aws("kinesis", "CreateStream", {"StreamName": "clickstream", "ShardCount": 2})

SHOTS = [
    ("home", "/", "Console home"),
    ("s3-buckets", "/s3", "S3 buckets"),
    ("s3-objects", "/s3/acme-web-assets", "S3 object browser"),
    ("s3-create", "/s3/create", "Create bucket"),
    ("ec2-instances", "/ec2", "EC2 instances"),
    ("ec2-launch", "/ec2/launch", "Launch an instance"),
    ("dynamodb-tables", "/dynamodb", "DynamoDB tables"),
    ("dynamodb-items", "/dynamodb/Users", "DynamoDB item explorer"),
    ("lambda-functions", "/lambda", "Lambda functions"),
    ("sqs-queues", "/sqs", "SQS queues"),
    ("iam", "/iam", "IAM"),
    ("explorer", "/explorer?service=s3", "API Explorer"),
    ("resources", "/resources", "Resource Explorer"),
    ("system", "/system", "LocalStack system"),
]

def shoot():
    import os; os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-proxy-server"])
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        pg = ctx.new_page()
        for slug, path, _ in SHOTS:
            pg.goto(BASE + path, wait_until="networkidle", timeout=30000)
            pg.wait_for_timeout(1500)
            pg.screenshot(path=f"{OUT}/{slug}.png")
            print("shot", slug)
        b.close()

if __name__ == "__main__":
    if "--no-seed" not in sys.argv: seed()
    shoot()
