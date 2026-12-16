import {
  S3Client, CreateBucketCommand, HeadBucketCommand, PutObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command,
  CopyObjectCommand, DeleteObjectCommand, DeleteObjectsCommand, DeleteBucketCommand, PutBucketVersioningCommand, GetBucketVersioningCommand,
  ListObjectVersionsCommand, PutObjectTaggingCommand, GetObjectTaggingCommand, PutBucketPolicyCommand, GetBucketPolicyCommand,
  DeleteBucketPolicyCommand, PutBucketCorsCommand, GetBucketCorsCommand, PutBucketLifecycleConfigurationCommand,
  GetBucketLifecycleConfigurationCommand, CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand, ListMultipartUploadsCommand, PutBucketTaggingCommand, GetBucketTaggingCommand,
  PutBucketEncryptionCommand, GetBucketEncryptionCommand, PutBucketWebsiteCommand, GetBucketWebsiteCommand, GetBucketLocationCommand,
  PutPublicAccessBlockCommand, GetPublicAccessBlockCommand, PutBucketNotificationConfigurationCommand, GetBucketNotificationConfigurationCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { SQSClient, CreateQueueCommand, GetQueueAttributesCommand, ReceiveMessageCommand, DeleteQueueCommand, SetQueueAttributesCommand } from "@aws-sdk/client-sqs";
import { client, name, assert, eq, suite, rejects, session, waitFor, ENDPOINT } from "../lib.mjs";

export default async function run() {
  const t = suite("s3", "Amazon S3");
  const s3 = client(S3Client);
  const sqs = client(SQSClient);
  const bucket = name("bucket");
  const euBucket = name("eu-bucket");
  const text = (b) => b.transformToString();

  await t.step(`CreateBucket ${bucket}`, () => s3.send(new CreateBucketCommand({ Bucket: bucket })), { critical: true });
  t.cleanup("bucket", async () => {
    // empty every version, then delete
    const v = await s3.send(new ListObjectVersionsCommand({ Bucket: bucket }));
    const objs = [...(v.Versions || []), ...(v.DeleteMarkers || [])].map((o) => ({ Key: o.Key, VersionId: o.VersionId }));
    if (objs.length) await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objs } }));
    await s3.send(new DeleteBucketCommand({ Bucket: bucket }));
  });
  await t.step("HeadBucket", () => s3.send(new HeadBucketCommand({ Bucket: bucket })));
  await t.step("CreateBucket in eu-west-1 with LocationConstraint", async () => {
    await client(S3Client, { region: "eu-west-1" }).send(new CreateBucketCommand({ Bucket: euBucket, CreateBucketConfiguration: { LocationConstraint: "eu-west-1" } }));
    t.cleanup("eu bucket", () => client(S3Client, { region: "eu-west-1" }).send(new DeleteBucketCommand({ Bucket: euBucket })));
    const l = await s3.send(new GetBucketLocationCommand({ Bucket: euBucket }));
    eq(l.LocationConstraint, "eu-west-1", "bucket location");
  });
  await t.step("duplicate CreateBucket is rejected", () =>
    rejects(client(S3Client, { region: "eu-west-1" }).send(new CreateBucketCommand({ Bucket: euBucket, CreateBucketConfiguration: { LocationConstraint: "eu-west-1" } })), /BucketAlready(OwnedByYou|Exists)/, "duplicate bucket"));
  await t.step("PutObject with metadata, content type and SSE", async () => {
    const r = await s3.send(new PutObjectCommand({ Bucket: bucket, Key: "docs/hello.txt", Body: "Hello OpenAWS", ContentType: "text/plain", Metadata: { author: "akram" }, ServerSideEncryption: "AES256" }));
    assert(r.ETag, "etag returned");
  });
  await t.step("GetObject body + metadata", async () => {
    const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: "docs/hello.txt" }));
    eq(await text(r.Body), "Hello OpenAWS", "body");
    eq(r.Metadata.author, "akram", "user metadata");
    eq(r.ContentType, "text/plain", "content type");
  });
  await t.step("GetObject with Range", async () => {
    const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: "docs/hello.txt", Range: "bytes=0-4" }));
    eq(await text(r.Body), "Hello", "ranged body");
  });
  await t.step("HeadObject", async () => {
    const r = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: "docs/hello.txt" }));
    eq(r.ContentLength, 13, "content length");
  });
  await t.step("GetObject missing key -> NoSuchKey", () => rejects(s3.send(new GetObjectCommand({ Bucket: bucket, Key: "nope" })), "NoSuchKey", "missing key"));
  await t.step("ListObjectsV2 with prefix, delimiter and pagination", async () => {
    for (let i = 0; i < 5; i++) await s3.send(new PutObjectCommand({ Bucket: bucket, Key: `logs/2026/${i}.log`, Body: `line ${i}` }));
    const top = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Delimiter: "/" }));
    eq((top.CommonPrefixes || []).map((p) => p.Prefix).sort(), ["docs/", "logs/"], "common prefixes");
    const p1 = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: "logs/", MaxKeys: 2 }));
    eq(p1.KeyCount, 2, "page size");
    assert(p1.IsTruncated && p1.NextContinuationToken, "truncated with token");
    const p2 = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: "logs/", ContinuationToken: p1.NextContinuationToken }));
    eq(p2.KeyCount, 3, "second page");
  });
  await t.step("CopyObject with metadata replace", async () => {
    await s3.send(new CopyObjectCommand({ Bucket: bucket, Key: "docs/copy.txt", CopySource: `${bucket}/docs/hello.txt`, MetadataDirective: "REPLACE", Metadata: { copied: "yes" }, ContentType: "text/plain" }));
    const h = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: "docs/copy.txt" }));
    eq(h.Metadata.copied, "yes", "replaced metadata");
  });
  await t.step("object tagging", async () => {
    await s3.send(new PutObjectTaggingCommand({ Bucket: bucket, Key: "docs/hello.txt", Tagging: { TagSet: [{ Key: "class", Value: "public" }] } }));
    const r = await s3.send(new GetObjectTaggingCommand({ Bucket: bucket, Key: "docs/hello.txt" }));
    eq(r.TagSet, [{ Key: "class", Value: "public" }], "tags");
  });
  await t.step("multipart upload (2 parts, 5 MiB + tail)", async () => {
    const key = "big/blob.bin";
    const { UploadId } = await s3.send(new CreateMultipartUploadCommand({ Bucket: bucket, Key: key }));
    const part1 = Buffer.alloc(5 * 1024 * 1024, "a"), part2 = Buffer.from("tail");
    const listed = await s3.send(new ListMultipartUploadsCommand({ Bucket: bucket }));
    assert((listed.Uploads || []).some((u) => u.UploadId === UploadId), "upload in progress listed");
    const e1 = await s3.send(new UploadPartCommand({ Bucket: bucket, Key: key, UploadId, PartNumber: 1, Body: part1 }));
    const e2 = await s3.send(new UploadPartCommand({ Bucket: bucket, Key: key, UploadId, PartNumber: 2, Body: part2 }));
    await s3.send(new CompleteMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId, MultipartUpload: { Parts: [{ PartNumber: 1, ETag: e1.ETag }, { PartNumber: 2, ETag: e2.ETag }] } }));
    const h = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    eq(h.ContentLength, part1.length + part2.length, "assembled size");
    assert(/-2"?$/.test(h.ETag), "multipart etag ends in -2");
  });
  await t.step("abort multipart upload", async () => {
    const { UploadId } = await s3.send(new CreateMultipartUploadCommand({ Bucket: bucket, Key: "big/aborted.bin" }));
    await s3.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: "big/aborted.bin", UploadId }));
    const l = await s3.send(new ListMultipartUploadsCommand({ Bucket: bucket }));
    assert(!(l.Uploads || []).some((u) => u.UploadId === UploadId), "aborted upload gone");
  });
  await t.step("presigned GET and PUT URLs work over plain HTTP", async () => {
    const put = await getSignedUrl(s3, new PutObjectCommand({ Bucket: bucket, Key: "presigned.txt", ContentType: "text/plain" }), { expiresIn: 300 });
    const pr = await fetch(put, { method: "PUT", body: "via presigned", headers: { "Content-Type": "text/plain" } });
    eq(pr.status, 200, "presigned PUT status");
    const get = await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: "presigned.txt" }), { expiresIn: 300 });
    const gr = await fetch(get);
    eq(await gr.text(), "via presigned", "presigned GET body");
  });
  await t.step("versioning: enable, overwrite, list versions, delete marker", async () => {
    await s3.send(new PutBucketVersioningCommand({ Bucket: bucket, VersioningConfiguration: { Status: "Enabled" } }));
    eq((await s3.send(new GetBucketVersioningCommand({ Bucket: bucket }))).Status, "Enabled", "versioning status");
    const v1 = await s3.send(new PutObjectCommand({ Bucket: bucket, Key: "v.txt", Body: "one" }));
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: "v.txt", Body: "two" }));
    const old = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: "v.txt", VersionId: v1.VersionId }));
    eq(await old.Body.transformToString(), "one", "old version readable");
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: "v.txt" }));
    const l = await s3.send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: "v.txt" }));
    eq(l.Versions.length, 2, "two versions");
    eq(l.DeleteMarkers.length, 1, "one delete marker");
  });
  await t.step("bucket policy put/get/delete", async () => {
    const policy = { Version: "2012-10-17", Statement: [{ Sid: "PublicRead", Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: `arn:aws:s3:::${bucket}/public/*` }] };
    await s3.send(new PutBucketPolicyCommand({ Bucket: bucket, Policy: JSON.stringify(policy) }));
    const g = await s3.send(new GetBucketPolicyCommand({ Bucket: bucket }));
    eq(JSON.parse(g.Policy).Statement[0].Sid, "PublicRead", "policy sid");
    await s3.send(new DeleteBucketPolicyCommand({ Bucket: bucket }));
  });
  await t.step("CORS configuration", async () => {
    await s3.send(new PutBucketCorsCommand({ Bucket: bucket, CORSConfiguration: { CORSRules: [{ AllowedMethods: ["GET", "PUT"], AllowedOrigins: ["http://localhost:3000"], AllowedHeaders: ["*"], MaxAgeSeconds: 600 }] } }));
    const r = await s3.send(new GetBucketCorsCommand({ Bucket: bucket }));
    eq(r.CORSRules[0].AllowedOrigins, ["http://localhost:3000"], "cors origins");
  });
  await t.step("lifecycle rules", async () => {
    await s3.send(new PutBucketLifecycleConfigurationCommand({ Bucket: bucket, LifecycleConfiguration: { Rules: [{ ID: "expire-logs", Status: "Enabled", Filter: { Prefix: "logs/" }, Expiration: { Days: 30 }, NoncurrentVersionExpiration: { NoncurrentDays: 7 } }] } }));
    const r = await s3.send(new GetBucketLifecycleConfigurationCommand({ Bucket: bucket }));
    eq(r.Rules[0].ID, "expire-logs", "rule id");
  });
  await t.step("bucket tagging", async () => {
    await s3.send(new PutBucketTaggingCommand({ Bucket: bucket, Tagging: { TagSet: [{ Key: "project", Value: "openaws" }] } }));
    eq((await s3.send(new GetBucketTaggingCommand({ Bucket: bucket }))).TagSet, [{ Key: "project", Value: "openaws" }], "bucket tags");
  });
  await t.step("default encryption", async () => {
    await s3.send(new PutBucketEncryptionCommand({ Bucket: bucket, ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: "AES256" } }] } }));
    const r = await s3.send(new GetBucketEncryptionCommand({ Bucket: bucket }));
    eq(r.ServerSideEncryptionConfiguration.Rules[0].ApplyServerSideEncryptionByDefault.SSEAlgorithm, "AES256", "sse");
  });
  await t.step("static website configuration + website endpoint serves index.html", async () => {
    await s3.send(new PutObjectCommand({ Bucket: euBucket, Key: "index.html", Body: "<h1>OpenAWS</h1>", ContentType: "text/html" }));
    t.cleanup("website object", () => s3.send(new DeleteObjectCommand({ Bucket: euBucket, Key: "index.html" })));
    await s3.send(new PutBucketWebsiteCommand({ Bucket: euBucket, WebsiteConfiguration: { IndexDocument: { Suffix: "index.html" }, ErrorDocument: { Key: "error.html" } } }));
    eq((await s3.send(new GetBucketWebsiteCommand({ Bucket: euBucket }))).IndexDocument.Suffix, "index.html", "index suffix");
    // LocalStack serves websites on <bucket>.s3-website.localhost.localstack.cloud (resolves to 127.0.0.1)
    const u = new URL(ENDPOINT);
    const site = u.hostname === "localhost" || u.hostname === "127.0.0.1" ? `${u.protocol}//${euBucket}.s3-website.localhost.localstack.cloud:${u.port || 4566}/` : null;
    if (!site) return; // custom endpoint host: website DNS not predictable
    const body = await (await fetch(site)).text();
    assert(body.includes("OpenAWS"), "website body");
  });
  await t.step("public access block", async () => {
    await s3.send(new PutPublicAccessBlockCommand({ Bucket: bucket, PublicAccessBlockConfiguration: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true } }));
    eq((await s3.send(new GetPublicAccessBlockCommand({ Bucket: bucket }))).PublicAccessBlockConfiguration.BlockPublicAcls, true, "block public acls");
  });
  await t.step("event notification to SQS on ObjectCreated", async () => {
    const q = await sqs.send(new CreateQueueCommand({ QueueName: name("s3-events") }));
    t.cleanup("notification queue", () => sqs.send(new DeleteQueueCommand({ QueueUrl: q.QueueUrl })));
    const arn = (await sqs.send(new GetQueueAttributesCommand({ QueueUrl: q.QueueUrl, AttributeNames: ["QueueArn"] }))).Attributes.QueueArn;
    await sqs.send(new SetQueueAttributesCommand({ QueueUrl: q.QueueUrl, Attributes: { Policy: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "s3.amazonaws.com" }, Action: "sqs:SendMessage", Resource: arn }] }) } }));
    await s3.send(new PutBucketNotificationConfigurationCommand({ Bucket: bucket, NotificationConfiguration: { QueueConfigurations: [{ QueueArn: arn, Events: ["s3:ObjectCreated:*"], Filter: { Key: { FilterRules: [{ Name: "prefix", Value: "uploads/" }] } } }] } }));
    const cfg = await s3.send(new GetBucketNotificationConfigurationCommand({ Bucket: bucket }));
    eq(cfg.QueueConfigurations[0].QueueArn, arn, "notification target");
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: "uploads/photo.jpg", Body: "x" }));
    const msg = await waitFor(async () => {
      const r = await sqs.send(new ReceiveMessageCommand({ QueueUrl: q.QueueUrl, WaitTimeSeconds: 2, MaxNumberOfMessages: 10 }));
      return (r.Messages || []).map((m) => JSON.parse(m.Body)).find((b) => b.Records?.[0]?.s3?.object?.key === "uploads/photo.jpg");
    }, { timeout: 20000, what: "S3 event in SQS" });
    assert(msg.Records[0].eventName.startsWith("ObjectCreated"), "event name");
    await s3.send(new PutBucketNotificationConfigurationCommand({ Bucket: bucket, NotificationConfiguration: {} }));
  });
  await t.step("DeleteObjects batch", async () => {
    const r = await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: [0, 1, 2, 3, 4].map((i) => ({ Key: `logs/2026/${i}.log` })) } }));
    eq(r.Deleted.length, 5, "deleted count");
  });
  await t.finish();
}
