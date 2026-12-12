#!/usr/bin/env python3
"""End-to-end API flows for every OpenAWS console, run through the app's /api/aws route.
Usage: python3 work/e2e.py [base_url]   (default http://localhost:3000; backend = whatever the app points at)"""
import json, sys, time, urllib.request, urllib.parse, base64, os
os.environ["no_proxy"] = os.environ["NO_PROXY"] = "localhost,127.0.0.1"
urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler({})))

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
RESULTS = []
SFX = str(int(time.time()))[-6:]

def call(svc, op, inp=None, expect_ok=True, region=None):
    hdr = {"content-type": "application/json", "x-ls-endpoint": "http://localhost:4566"}
    if region: hdr["x-ls-region"] = region
    req = urllib.request.Request(BASE + "/api/aws", data=json.dumps({"service": svc, "operation": op, "input": inp or {}}).encode(), headers=hdr)
    try:
        with urllib.request.urlopen(req, timeout=60) as r: body = json.loads(r.read())
    except urllib.error.HTTPError as e:
        body = json.loads(e.read() or b"{}")
    ok = "error" not in body
    RESULTS.append((svc, op, ok == expect_ok, None if ok else body["error"].get("name", "") + ": " + body["error"].get("message", "")[:140]))
    return body.get("data", {}) if ok else None

def page(path):
    try:
        with urllib.request.urlopen(BASE + path, timeout=30) as r: code = r.status
    except urllib.error.HTTPError as e: code = e.code
    RESULTS.append(("page", path, code == 200, None if code == 200 else f"HTTP {code}"))

# ---------- S3 ----------
def s3():
    b = f"e2e-{SFX}"
    call("s3", "CreateBucket", {"Bucket": b, "ObjectOwnership": "BucketOwnerEnforced"})
    call("s3", "PutPublicAccessBlock", {"Bucket": b, "PublicAccessBlockConfiguration": {"BlockPublicAcls": True, "IgnorePublicAcls": True, "BlockPublicPolicy": True, "RestrictPublicBuckets": True}})
    call("s3", "GetPublicAccessBlock", {"Bucket": b})
    call("s3", "PutBucketOwnershipControls", {"Bucket": b, "OwnershipControls": {"Rules": [{"ObjectOwnership": "BucketOwnerEnforced"}]}})
    call("s3", "GetBucketOwnershipControls", {"Bucket": b})
    call("s3", "PutBucketVersioning", {"Bucket": b, "VersioningConfiguration": {"Status": "Enabled"}})
    call("s3", "GetBucketVersioning", {"Bucket": b})
    call("s3", "PutBucketTagging", {"Bucket": b, "Tagging": {"TagSet": [{"Key": "env", "Value": "dev"}]}})
    call("s3", "GetBucketTagging", {"Bucket": b})
    call("s3", "PutBucketEncryption", {"Bucket": b, "ServerSideEncryptionConfiguration": {"Rules": [{"ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "AES256"}}]}})
    call("s3", "GetBucketEncryption", {"Bucket": b})
    call("s3", "GetBucketLocation", {"Bucket": b})
    call("s3", "PutBucketPolicy", {"Bucket": b, "Policy": json.dumps({"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": "*", "Action": "s3:GetObject", "Resource": f"arn:aws:s3:::{b}/*"}]})})
    call("s3", "GetBucketPolicy", {"Bucket": b})
    call("s3", "DeleteBucketPolicy", {"Bucket": b})
    call("s3", "PutBucketCors", {"Bucket": b, "CORSConfiguration": {"CORSRules": [{"AllowedMethods": ["GET"], "AllowedOrigins": ["*"]}]}})
    call("s3", "GetBucketCors", {"Bucket": b})
    call("s3", "PutBucketLifecycleConfiguration", {"Bucket": b, "LifecycleConfiguration": {"Rules": [{"ID": "r1", "Status": "Enabled", "Filter": {"Prefix": "logs/"}, "Expiration": {"Days": 30}}]}})
    call("s3", "GetBucketLifecycleConfiguration", {"Bucket": b})
    call("s3", "PutBucketWebsite", {"Bucket": b, "WebsiteConfiguration": {"IndexDocument": {"Suffix": "index.html"}}})
    call("s3", "GetBucketWebsite", {"Bucket": b})
    call("s3", "GetBucketAcl", {"Bucket": b})
    call("s3", "GetBucketNotificationConfiguration", {"Bucket": b})
    call("s3", "PutObject", {"Bucket": b, "Key": "folder/hello.txt", "Body": "hello world", "ContentType": "text/plain"})
    call("s3", "PutObject", {"Bucket": b, "Key": "folder/hello.txt", "Body": "hello v2"})
    call("s3", "ListObjectsV2", {"Bucket": b, "Delimiter": "/"})
    call("s3", "ListObjectsV2", {"Bucket": b, "Prefix": "folder/", "Delimiter": "/"})
    call("s3", "HeadObject", {"Bucket": b, "Key": "folder/hello.txt"})
    call("s3", "GetObject", {"Bucket": b, "Key": "folder/hello.txt"})
    call("s3", "PutObjectTagging", {"Bucket": b, "Key": "folder/hello.txt", "Tagging": {"TagSet": [{"Key": "a", "Value": "b"}]}})
    call("s3", "GetObjectTagging", {"Bucket": b, "Key": "folder/hello.txt"})
    call("s3", "CopyObject", {"Bucket": b, "Key": "copy.txt", "CopySource": f"{b}/folder/hello.txt"})
    v = call("s3", "ListObjectVersions", {"Bucket": b}) or {}
    objs = [{"Key": o["Key"], "VersionId": o.get("VersionId")} for o in v.get("Versions", []) + v.get("DeleteMarkers", [])]
    if objs: call("s3", "DeleteObjects", {"Bucket": b, "Delete": {"Objects": objs, "Quiet": True}})
    call("s3", "DeleteBucketTagging", {"Bucket": b})
    call("s3", "DeleteBucket", {"Bucket": b})
    call("s3control", "ListAccessPoints", {"AccountId": "000000000000"})

# ---------- DynamoDB ----------
def dynamodb():
    t = f"e2e-{SFX}"
    call("dynamodb", "CreateTable", {"TableName": t, "BillingMode": "PAY_PER_REQUEST", "AttributeDefinitions": [{"AttributeName": "pk", "AttributeType": "S"}, {"AttributeName": "sk", "AttributeType": "N"}, {"AttributeName": "g", "AttributeType": "S"}],
        "KeySchema": [{"AttributeName": "pk", "KeyType": "HASH"}, {"AttributeName": "sk", "KeyType": "RANGE"}],
        "GlobalSecondaryIndexes": [{"IndexName": "g-index", "KeySchema": [{"AttributeName": "g", "KeyType": "HASH"}], "Projection": {"ProjectionType": "ALL"}}],
        "StreamSpecification": {"StreamEnabled": True, "StreamViewType": "NEW_AND_OLD_IMAGES"}})
    call("dynamodb", "DescribeTable", {"TableName": t})
    call("dynamodb", "ListTables")
    call("dynamodb", "PutItem", {"TableName": t, "Item": {"pk": {"S": "u1"}, "sk": {"N": "1"}, "g": {"S": "x"}, "name": {"S": "Akram"}}})
    call("dynamodb", "BatchWriteItem", {"RequestItems": {t: [{"PutRequest": {"Item": {"pk": {"S": "u2"}, "sk": {"N": str(i)}, "g": {"S": "y"}}}} for i in range(5)]}})
    call("dynamodb", "Scan", {"TableName": t, "Limit": 3})
    call("dynamodb", "Query", {"TableName": t, "KeyConditionExpression": "#p = :v AND #s > :n", "ExpressionAttributeNames": {"#p": "pk", "#s": "sk"}, "ExpressionAttributeValues": {":v": {"S": "u2"}, ":n": {"N": "1"}}})
    call("dynamodb", "Query", {"TableName": t, "IndexName": "g-index", "KeyConditionExpression": "g = :g", "ExpressionAttributeValues": {":g": {"S": "x"}}})
    call("dynamodb", "UpdateItem", {"TableName": t, "Key": {"pk": {"S": "u1"}, "sk": {"N": "1"}}, "UpdateExpression": "SET age = :a", "ExpressionAttributeValues": {":a": {"N": "30"}}})
    call("dynamodb", "GetItem", {"TableName": t, "Key": {"pk": {"S": "u1"}, "sk": {"N": "1"}}})
    call("dynamodb", "ExecuteStatement", {"Statement": f'SELECT * FROM "{t}" WHERE pk = \'u1\''})
    call("dynamodb", "DescribeTimeToLive", {"TableName": t})
    call("dynamodb", "UpdateTimeToLive", {"TableName": t, "TimeToLiveSpecification": {"Enabled": True, "AttributeName": "ttl"}})
    call("dynamodb", "UpdateTable", {"TableName": t, "BillingMode": "PROVISIONED", "ProvisionedThroughput": {"ReadCapacityUnits": 5, "WriteCapacityUnits": 5},
         "GlobalSecondaryIndexUpdates": [{"Update": {"IndexName": "g-index", "ProvisionedThroughput": {"ReadCapacityUnits": 5, "WriteCapacityUnits": 5}}}]})
    call("dynamodbstreams", "ListStreams", {"TableName": t})
    call("dynamodb", "TagResource", {"ResourceArn": f"arn:aws:dynamodb:us-east-1:000000000000:table/{t}", "Tags": [{"Key": "k", "Value": "v"}]})
    call("dynamodb", "DeleteItem", {"TableName": t, "Key": {"pk": {"S": "u1"}, "sk": {"N": "1"}}})
    call("dynamodb", "DeleteTable", {"TableName": t})

# ---------- SQS ----------
def sqs():
    q = call("sqs", "CreateQueue", {"QueueName": f"e2e-{SFX}", "Attributes": {"VisibilityTimeout": "30"}}) or {}
    dlq = call("sqs", "CreateQueue", {"QueueName": f"e2e-dlq-{SFX}"}) or {}
    fifo = call("sqs", "CreateQueue", {"QueueName": f"e2e-{SFX}.fifo", "Attributes": {"FifoQueue": "true", "ContentBasedDeduplication": "true"}}) or {}
    url = q.get("QueueUrl")
    call("sqs", "ListQueues")
    da = call("sqs", "GetQueueAttributes", {"QueueUrl": dlq.get("QueueUrl"), "AttributeNames": ["All"]}) or {}
    call("sqs", "SetQueueAttributes", {"QueueUrl": url, "Attributes": {"RedrivePolicy": json.dumps({"deadLetterTargetArn": da.get("Attributes", {}).get("QueueArn"), "maxReceiveCount": 3})}})
    call("sqs", "GetQueueAttributes", {"QueueUrl": url, "AttributeNames": ["All"]})
    call("sqs", "SendMessage", {"QueueUrl": url, "MessageBody": "hi", "MessageAttributes": {"a": {"DataType": "String", "StringValue": "b"}}})
    call("sqs", "SendMessageBatch", {"QueueUrl": url, "Entries": [{"Id": str(i), "MessageBody": f"m{i}"} for i in range(3)]})
    call("sqs", "SendMessage", {"QueueUrl": fifo.get("QueueUrl"), "MessageBody": "f", "MessageGroupId": "g"})
    m = call("sqs", "ReceiveMessage", {"QueueUrl": url, "MaxNumberOfMessages": 10, "MessageAttributeNames": ["All"], "AttributeNames": ["All"]}) or {}
    for msg in m.get("Messages", [])[:1]: call("sqs", "DeleteMessage", {"QueueUrl": url, "ReceiptHandle": msg["ReceiptHandle"]})
    call("sqs", "TagQueue", {"QueueUrl": url, "Tags": {"env": "dev"}})
    call("sqs", "ListQueueTags", {"QueueUrl": url})
    call("sqs", "PurgeQueue", {"QueueUrl": url})
    for u in (url, dlq.get("QueueUrl"), fifo.get("QueueUrl")): call("sqs", "DeleteQueue", {"QueueUrl": u})

# ---------- SNS ----------
def sns():
    t = (call("sns", "CreateTopic", {"Name": f"e2e-{SFX}"}) or {}).get("TopicArn")
    q = (call("sqs", "CreateQueue", {"QueueName": f"e2e-sub-{SFX}"}) or {}).get("QueueUrl")
    qa = ((call("sqs", "GetQueueAttributes", {"QueueUrl": q, "AttributeNames": ["QueueArn"]}) or {}).get("Attributes") or {}).get("QueueArn")
    call("sns", "GetTopicAttributes", {"TopicArn": t})
    call("sns", "SetTopicAttributes", {"TopicArn": t, "AttributeName": "DisplayName", "AttributeValue": "E2E"})
    s = (call("sns", "Subscribe", {"TopicArn": t, "Protocol": "sqs", "Endpoint": qa, "Attributes": {"RawMessageDelivery": "true", "FilterPolicy": json.dumps({"k": ["v"]})}, "ReturnSubscriptionArn": True}) or {}).get("SubscriptionArn")
    call("sns", "ListSubscriptionsByTopic", {"TopicArn": t})
    call("sns", "GetSubscriptionAttributes", {"SubscriptionArn": s})
    call("sns", "Publish", {"TopicArn": t, "Message": "hello", "Subject": "s", "MessageAttributes": {"k": {"DataType": "String", "StringValue": "v"}}})
    call("sns", "Unsubscribe", {"SubscriptionArn": s})
    call("sns", "DeleteTopic", {"TopicArn": t})
    call("sqs", "DeleteQueue", {"QueueUrl": q})

# ---------- IAM ----------
def iam():
    u, g, r, p = f"e2e-user-{SFX}", f"e2e-group-{SFX}", f"e2e-role-{SFX}", f"e2e-pol-{SFX}"
    doc = json.dumps({"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Action": "s3:*", "Resource": "*"}]})
    trust = json.dumps({"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]})
    call("iam", "GetAccountSummary")
    call("iam", "CreateUser", {"UserName": u, "Tags": [{"Key": "t", "Value": "v"}]})
    call("iam", "CreateGroup", {"GroupName": g})
    call("iam", "CreateRole", {"RoleName": r, "AssumeRolePolicyDocument": trust})
    parn = (call("iam", "CreatePolicy", {"PolicyName": p, "PolicyDocument": doc}) or {}).get("Policy", {}).get("Arn")
    call("iam", "CreatePolicyVersion", {"PolicyArn": parn, "PolicyDocument": doc, "SetAsDefault": True})
    call("iam", "ListPolicyVersions", {"PolicyArn": parn})
    call("iam", "GetPolicyVersion", {"PolicyArn": parn, "VersionId": "v1"})
    call("iam", "AttachUserPolicy", {"UserName": u, "PolicyArn": parn})
    call("iam", "AttachGroupPolicy", {"GroupName": g, "PolicyArn": parn})
    call("iam", "AttachRolePolicy", {"RoleName": r, "PolicyArn": parn})
    call("iam", "ListEntitiesForPolicy", {"PolicyArn": parn})
    call("iam", "PutUserPolicy", {"UserName": u, "PolicyName": "inline", "PolicyDocument": doc})
    call("iam", "PutRolePolicy", {"RoleName": r, "PolicyName": "inline", "PolicyDocument": doc})
    call("iam", "ListUserPolicies", {"UserName": u}); call("iam", "ListRolePolicies", {"RoleName": r})
    call("iam", "AddUserToGroup", {"UserName": u, "GroupName": g})
    call("iam", "ListGroupsForUser", {"UserName": u}); call("iam", "GetGroup", {"GroupName": g})
    ak = (call("iam", "CreateAccessKey", {"UserName": u}) or {}).get("AccessKey", {}).get("AccessKeyId")
    call("iam", "UpdateAccessKey", {"UserName": u, "AccessKeyId": ak, "Status": "Inactive"})
    call("iam", "ListAccessKeys", {"UserName": u})
    call("iam", "CreateLoginProfile", {"UserName": u, "Password": "Passw0rd!Passw0rd"})
    call("iam", "GetRole", {"RoleName": r}); call("iam", "ListRoles"); call("iam", "ListUsers"); call("iam", "ListGroups"); call("iam", "ListPolicies", {"Scope": "Local"})
    call("iam", "ListAttachedUserPolicies", {"UserName": u}); call("iam", "ListAttachedRolePolicies", {"RoleName": r}); call("iam", "ListAttachedGroupPolicies", {"GroupName": g})
    call("iam", "ListInstanceProfilesForRole", {"RoleName": r})
    # cascade deletes as the console does
    call("iam", "DeleteLoginProfile", {"UserName": u}); call("iam", "DeleteAccessKey", {"UserName": u, "AccessKeyId": ak})
    call("iam", "DeleteUserPolicy", {"UserName": u, "PolicyName": "inline"}); call("iam", "DetachUserPolicy", {"UserName": u, "PolicyArn": parn})
    call("iam", "RemoveUserFromGroup", {"UserName": u, "GroupName": g}); call("iam", "DeleteUser", {"UserName": u})
    call("iam", "DetachGroupPolicy", {"GroupName": g, "PolicyArn": parn}); call("iam", "DeleteGroup", {"GroupName": g})
    call("iam", "DeleteRolePolicy", {"RoleName": r, "PolicyName": "inline"}); call("iam", "DetachRolePolicy", {"RoleName": r, "PolicyArn": parn}); call("iam", "DeleteRole", {"RoleName": r})
    call("iam", "DeletePolicyVersion", {"PolicyArn": parn, "VersionId": "v1"}); call("iam", "DeletePolicy", {"PolicyArn": parn})

# ---------- Lambda ----------
def lambda_():
    trust = json.dumps({"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]})
    role = (call("iam", "CreateRole", {"RoleName": f"e2e-lr-{SFX}", "AssumeRolePolicyDocument": trust}) or {}).get("Role", {}).get("Arn")
    # create through the console's own route (zips inline code)
    fn = f"e2e-fn-{SFX}"
    req = urllib.request.Request(BASE + "/api/lambda/create", data=urllib.parse.urlencode({"name": fn, "runtime": "python3.12", "handler": "index.handler", "role": role, "code": "def handler(e, c):\n    return {'ok': True}\n", "filename": "index.py", "env": json.dumps({"A": "1"})}).encode(), headers={"content-type": "application/x-www-form-urlencoded", "x-ls-endpoint": "http://localhost:4566"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r: b = json.loads(r.read()); ok = "error" not in b
    except urllib.error.HTTPError as e: b = json.loads(e.read() or b"{}"); ok = False
    RESULTS.append(("lambda", "/api/lambda/create", ok, None if ok else json.dumps(b)[:200]))
    call("lambda", "GetFunction", {"FunctionName": fn}); call("lambda", "ListFunctions")
    call("lambda", "UpdateFunctionConfiguration", {"FunctionName": fn, "MemorySize": 256, "Timeout": 10, "Environment": {"Variables": {"A": "1"}}})
    v = (call("lambda", "PublishVersion", {"FunctionName": fn}) or {}).get("Version", "1")
    call("lambda", "ListVersionsByFunction", {"FunctionName": fn})
    call("lambda", "CreateAlias", {"FunctionName": fn, "Name": "live", "FunctionVersion": v}); call("lambda", "ListAliases", {"FunctionName": fn})
    call("lambda", "CreateFunctionUrlConfig", {"FunctionName": fn, "AuthType": "NONE"}); call("lambda", "GetFunctionUrlConfig", {"FunctionName": fn})
    q = (call("sqs", "CreateQueue", {"QueueName": f"e2e-lq-{SFX}"}) or {}).get("QueueUrl")
    qa = ((call("sqs", "GetQueueAttributes", {"QueueUrl": q, "AttributeNames": ["QueueArn"]}) or {}).get("Attributes") or {}).get("QueueArn")
    esm = (call("lambda", "CreateEventSourceMapping", {"FunctionName": fn, "EventSourceArn": qa, "BatchSize": 5}) or {}).get("UUID")
    call("lambda", "ListEventSourceMappings", {"FunctionName": fn})
    call("lambda", "UpdateEventSourceMapping", {"UUID": esm, "Enabled": False})
    call("lambda", "DeleteEventSourceMapping", {"UUID": esm})
    call("lambda", "DeleteFunctionUrlConfig", {"FunctionName": fn}); call("lambda", "DeleteAlias", {"FunctionName": fn, "Name": "live"})
    call("lambda", "DeleteFunction", {"FunctionName": fn}); call("sqs", "DeleteQueue", {"QueueUrl": q}); call("iam", "DeleteRole", {"RoleName": f"e2e-lr-{SFX}"})

# ---------- Logs / CloudWatch ----------
def logs_cw():
    g = f"/e2e/{SFX}"
    call("logs", "CreateLogGroup", {"logGroupName": g}); call("logs", "PutRetentionPolicy", {"logGroupName": g, "retentionInDays": 7})
    call("logs", "CreateLogStream", {"logGroupName": g, "logStreamName": "s1"})
    call("logs", "PutLogEvents", {"logGroupName": g, "logStreamName": "s1", "logEvents": [{"timestamp": int(time.time() * 1000), "message": "ERROR boom"}]})
    call("logs", "DescribeLogGroups", {"logGroupNamePrefix": "/e2e"}); call("logs", "DescribeLogStreams", {"logGroupName": g, "orderBy": "LastEventTime", "descending": True})
    call("logs", "FilterLogEvents", {"logGroupName": g, "filterPattern": "ERROR"}); call("logs", "GetLogEvents", {"logGroupName": g, "logStreamName": "s1"})
    call("logs", "DeleteRetentionPolicy", {"logGroupName": g}); call("logs", "DeleteLogGroup", {"logGroupName": g})
    call("cloudwatch", "PutMetricData", {"Namespace": "E2E", "MetricData": [{"MetricName": "Hits", "Value": 5, "Unit": "Count"}]})
    call("cloudwatch", "ListMetrics", {"Namespace": "E2E"})
    call("cloudwatch", "GetMetricStatistics", {"Namespace": "E2E", "MetricName": "Hits", "StartTime": time.time() - 3600, "EndTime": time.time() + 60, "Period": 60, "Statistics": ["Sum"]})
    a = f"e2e-alarm-{SFX}"
    call("cloudwatch", "PutMetricAlarm", {"AlarmName": a, "Namespace": "E2E", "MetricName": "Hits", "Statistic": "Sum", "Period": 60, "EvaluationPeriods": 1, "Threshold": 1, "ComparisonOperator": "GreaterThanThreshold"})
    call("cloudwatch", "DescribeAlarms", {"AlarmNames": [a]}); call("cloudwatch", "SetAlarmState", {"AlarmName": a, "StateValue": "ALARM", "StateReason": "test"})
    call("cloudwatch", "DeleteAlarms", {"AlarmNames": [a]})

# ---------- Secrets / SSM / KMS ----------
def sec():
    n = f"e2e/secret-{SFX}"
    call("secretsmanager", "CreateSecret", {"Name": n, "SecretString": json.dumps({"u": "a"}), "Tags": [{"Key": "k", "Value": "v"}]})
    call("secretsmanager", "ListSecrets"); call("secretsmanager", "DescribeSecret", {"SecretId": n}); call("secretsmanager", "GetSecretValue", {"SecretId": n})
    call("secretsmanager", "PutSecretValue", {"SecretId": n, "SecretString": "v2"}); call("secretsmanager", "ListSecretVersionIds", {"SecretId": n})
    call("secretsmanager", "DeleteSecret", {"SecretId": n, "RecoveryWindowInDays": 7}); call("secretsmanager", "RestoreSecret", {"SecretId": n})
    call("secretsmanager", "DeleteSecret", {"SecretId": n, "ForceDeleteWithoutRecovery": True})
    p = f"/e2e/{SFX}/param"
    call("ssm", "PutParameter", {"Name": p, "Value": "v1", "Type": "String"}); call("ssm", "PutParameter", {"Name": p, "Value": "v2", "Type": "String", "Overwrite": True})
    call("ssm", "PutParameter", {"Name": p + "-sec", "Value": "s", "Type": "SecureString"}); call("ssm", "GetParameter", {"Name": p + "-sec", "WithDecryption": True})
    call("ssm", "DescribeParameters"); call("ssm", "GetParameterHistory", {"Name": p}); call("ssm", "GetParametersByPath", {"Path": f"/e2e/{SFX}", "Recursive": True})
    call("ssm", "DeleteParameters", {"Names": [p, p + "-sec"]})
    k = (call("kms", "CreateKey", {"Description": "e2e", "KeyUsage": "ENCRYPT_DECRYPT", "KeySpec": "SYMMETRIC_DEFAULT"}) or {}).get("KeyMetadata", {}).get("KeyId")
    call("kms", "CreateAlias", {"AliasName": f"alias/e2e-{SFX}", "TargetKeyId": k}); call("kms", "ListAliases"); call("kms", "ListKeys"); call("kms", "DescribeKey", {"KeyId": k})
    ct = (call("kms", "Encrypt", {"KeyId": k, "Plaintext": base64.b64encode(b"secret").decode()}) or {}).get("CiphertextBlob")
    call("kms", "Decrypt", {"CiphertextBlob": ct})
    call("kms", "EnableKeyRotation", {"KeyId": k}); call("kms", "GetKeyRotationStatus", {"KeyId": k}); call("kms", "GetKeyPolicy", {"KeyId": k, "PolicyName": "default"})
    call("kms", "DisableKey", {"KeyId": k}); call("kms", "EnableKey", {"KeyId": k})
    call("kms", "ScheduleKeyDeletion", {"KeyId": k, "PendingWindowInDays": 7}); call("kms", "CancelKeyDeletion", {"KeyId": k})
    call("kms", "DeleteAlias", {"AliasName": f"alias/e2e-{SFX}"})
    call("kms", "CreateKey", {"KeyUsage": "SIGN_VERIFY", "KeySpec": "RSA_2048"})

# ---------- EventBridge / Kinesis / SFN ----------
def misc():
    bus = f"e2e-bus-{SFX}"
    call("events", "CreateEventBus", {"Name": bus}); call("events", "ListEventBuses")
    call("events", "PutRule", {"Name": "r1", "EventBusName": bus, "EventPattern": json.dumps({"source": ["e2e"]})})
    call("events", "PutRule", {"Name": "r2", "ScheduleExpression": "rate(5 minutes)"})
    q = (call("sqs", "CreateQueue", {"QueueName": f"e2e-eq-{SFX}"}) or {}).get("QueueUrl")
    qa = ((call("sqs", "GetQueueAttributes", {"QueueUrl": q, "AttributeNames": ["QueueArn"]}) or {}).get("Attributes") or {}).get("QueueArn")
    call("events", "PutTargets", {"Rule": "r1", "EventBusName": bus, "Targets": [{"Id": "t1", "Arn": qa}]})
    call("events", "ListRules", {"EventBusName": bus}); call("events", "ListTargetsByRule", {"Rule": "r1", "EventBusName": bus})
    call("events", "PutEvents", {"Entries": [{"Source": "e2e", "DetailType": "test", "Detail": "{}", "EventBusName": bus}]})
    call("events", "DisableRule", {"Name": "r1", "EventBusName": bus}); call("events", "EnableRule", {"Name": "r1", "EventBusName": bus})
    call("events", "RemoveTargets", {"Rule": "r1", "EventBusName": bus, "Ids": ["t1"]}); call("events", "DeleteRule", {"Name": "r1", "EventBusName": bus}); call("events", "DeleteRule", {"Name": "r2"})
    call("events", "DeleteEventBus", {"Name": bus}); call("sqs", "DeleteQueue", {"QueueUrl": q})
    s = f"e2e-stream-{SFX}"
    call("kinesis", "CreateStream", {"StreamName": s, "ShardCount": 1}); time.sleep(1)
    call("kinesis", "ListStreams"); call("kinesis", "DescribeStreamSummary", {"StreamName": s})
    call("kinesis", "PutRecord", {"StreamName": s, "Data": base64.b64encode(b"hello").decode(), "PartitionKey": "p"})
    sh = ((call("kinesis", "ListShards", {"StreamName": s}) or {}).get("Shards") or [{}])[0].get("ShardId")
    it = (call("kinesis", "GetShardIterator", {"StreamName": s, "ShardId": sh, "ShardIteratorType": "TRIM_HORIZON"}) or {}).get("ShardIterator")
    call("kinesis", "GetRecords", {"ShardIterator": it})
    call("kinesis", "DeleteStream", {"StreamName": s})
    trust = json.dumps({"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "states.amazonaws.com"}, "Action": "sts:AssumeRole"}]})
    role = (call("iam", "CreateRole", {"RoleName": f"e2e-sfn-{SFX}", "AssumeRolePolicyDocument": trust}) or {}).get("Role", {}).get("Arn")
    asl = json.dumps({"StartAt": "P", "States": {"P": {"Type": "Pass", "End": True}}})
    sm = (call("stepfunctions", "CreateStateMachine", {"name": f"e2e-sm-{SFX}", "definition": asl, "roleArn": role}) or {}).get("stateMachineArn")
    call("stepfunctions", "ListStateMachines"); call("stepfunctions", "DescribeStateMachine", {"stateMachineArn": sm})
    call("stepfunctions", "UpdateStateMachine", {"stateMachineArn": sm, "definition": asl})
    ex = (call("stepfunctions", "StartExecution", {"stateMachineArn": sm, "input": "{}"}) or {}).get("executionArn")
    call("stepfunctions", "ListExecutions", {"stateMachineArn": sm}); call("stepfunctions", "DescribeExecution", {"executionArn": ex}); call("stepfunctions", "GetExecutionHistory", {"executionArn": ex})
    call("stepfunctions", "DeleteStateMachine", {"stateMachineArn": sm}); call("iam", "DeleteRole", {"RoleName": f"e2e-sfn-{SFX}"})

# ---------- CloudFormation / API Gateway / EC2 ----------
def infra():
    st = f"e2e-stack-{SFX}"
    tpl = json.dumps({"Resources": {"Q": {"Type": "AWS::SQS::Queue", "Properties": {"QueueName": f"e2e-cfn-{SFX}"}}}, "Outputs": {"Url": {"Value": {"Ref": "Q"}}}})
    call("cloudformation", "ValidateTemplate", {"TemplateBody": tpl})
    call("cloudformation", "CreateStack", {"StackName": st, "TemplateBody": tpl}); time.sleep(2)
    call("cloudformation", "DescribeStacks", {"StackName": st}); call("cloudformation", "DescribeStackEvents", {"StackName": st})
    call("cloudformation", "ListStackResources", {"StackName": st}); call("cloudformation", "GetTemplate", {"StackName": st})
    call("cloudformation", "DeleteStack", {"StackName": st})
    api = (call("apigateway", "CreateRestApi", {"name": f"e2e-api-{SFX}", "endpointConfiguration": {"types": ["REGIONAL"]}}) or {}).get("id")
    call("apigateway", "GetRestApis")
    root = [r for r in ((call("apigateway", "GetResources", {"restApiId": api}) or {}).get("items") or []) if r.get("path") == "/"][0]["id"]
    res = (call("apigateway", "CreateResource", {"restApiId": api, "parentId": root, "pathPart": "hello"}) or {}).get("id")
    call("apigateway", "PutMethod", {"restApiId": api, "resourceId": res, "httpMethod": "GET", "authorizationType": "NONE"})
    call("apigateway", "PutIntegration", {"restApiId": api, "resourceId": res, "httpMethod": "GET", "type": "MOCK", "requestTemplates": {"application/json": '{"statusCode": 200}'}})
    call("apigateway", "PutMethodResponse", {"restApiId": api, "resourceId": res, "httpMethod": "GET", "statusCode": "200"})
    call("apigateway", "PutIntegrationResponse", {"restApiId": api, "resourceId": res, "httpMethod": "GET", "statusCode": "200", "responseTemplates": {"application/json": '{"ok":true}'}})
    call("apigateway", "CreateDeployment", {"restApiId": api, "stageName": "dev"}); call("apigateway", "GetStages", {"restApiId": api})
    call("apigateway", "DeleteResource", {"restApiId": api, "resourceId": res}); call("apigateway", "DeleteRestApi", {"restApiId": api})
    vpc = (call("ec2", "CreateVpc", {"CidrBlock": "10.9.0.0/16"}) or {}).get("Vpc", {}).get("VpcId")
    sub = (call("ec2", "CreateSubnet", {"VpcId": vpc, "CidrBlock": "10.9.1.0/24"}) or {}).get("Subnet", {}).get("SubnetId")
    sg = (call("ec2", "CreateSecurityGroup", {"GroupName": f"e2e-sg-{SFX}", "Description": "e2e", "VpcId": vpc}) or {}).get("GroupId")
    call("ec2", "AuthorizeSecurityGroupIngress", {"GroupId": sg, "IpPermissions": [{"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22, "IpRanges": [{"CidrIp": "0.0.0.0/0"}]}]})
    call("ec2", "CreateKeyPair", {"KeyName": f"e2e-kp-{SFX}"})
    img = ((call("ec2", "DescribeImages", {"MaxResults": 5}) or {}).get("Images") or [{}])[0].get("ImageId", "ami-12c6146b")
    inst = ((call("ec2", "RunInstances", {"ImageId": img, "InstanceType": "t2.micro", "MinCount": 1, "MaxCount": 1, "SubnetId": sub, "SecurityGroupIds": [sg], "KeyName": f"e2e-kp-{SFX}",
             "TagSpecifications": [{"ResourceType": "instance", "Tags": [{"Key": "Name", "Value": "e2e"}]}]}) or {}).get("Instances") or [{}])[0].get("InstanceId")
    call("ec2", "DescribeInstances"); call("ec2", "StopInstances", {"InstanceIds": [inst]}); call("ec2", "StartInstances", {"InstanceIds": [inst]})
    call("ec2", "RebootInstances", {"InstanceIds": [inst]}); call("ec2", "TerminateInstances", {"InstanceIds": [inst]})
    vol = (call("ec2", "CreateVolume", {"AvailabilityZone": "us-east-1a", "Size": 8, "VolumeType": "gp3"}) or {}).get("VolumeId")
    call("ec2", "DescribeVolumes"); call("ec2", "DeleteVolume", {"VolumeId": vol})
    call("ec2", "DescribeVpcs"); call("ec2", "DescribeSubnets"); call("ec2", "DescribeSecurityGroups"); call("ec2", "DescribeKeyPairs")
    call("ec2", "DeleteKeyPair", {"KeyName": f"e2e-kp-{SFX}"}); call("ec2", "DeleteSecurityGroup", {"GroupId": sg})
    call("ec2", "DeleteSubnet", {"SubnetId": sub}); call("ec2", "DeleteVpc", {"VpcId": vpc})
    call("sts", "GetCallerIdentity")

def pages():
    for p in ["/", "/s3", "/s3/create", "/s3/settings", "/s3/access-points", "/dynamodb", "/lambda", "/sqs", "/sns", "/iam", "/logs", "/cloudwatch", "/secretsmanager", "/ssm", "/kms", "/events", "/kinesis",
              "/stepfunctions", "/cloudformation", "/apigateway", "/ec2", "/explorer", "/resources", "/accounts", "/system", "/docs", "/services/route53", "/s3/demo-bucket", "/api/localstack?path=health"]:
        page(p)

if __name__ == "__main__":
    only = sys.argv[2:] or ["pages", "s3", "dynamodb", "sqs", "sns", "iam", "lambda_", "logs_cw", "sec", "misc", "infra"]
    for name in only:
        try: globals()[name]()
        except Exception as e: RESULTS.append((name, "EXCEPTION", False, repr(e)[:200]))
    fails = [r for r in RESULTS if not r[2]]
    print(f"{len(RESULTS) - len(fails)}/{len(RESULTS)} passed")
    for f in fails: print("FAIL", f[0], f[1], "-", f[3])
