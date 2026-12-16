// Running a transcription job makes LocalStack download a speech model, so only the API surface is tested here.
import { TranscribeClient, ListTranscriptionJobsCommand, StartTranscriptionJobCommand, GetTranscriptionJobCommand, DeleteTranscriptionJobCommand, CreateVocabularyCommand, ListVocabulariesCommand, DeleteVocabularyCommand } from "@aws-sdk/client-transcribe";
import { S3Client, CreateBucketCommand, PutObjectCommand, DeleteObjectCommand, DeleteBucketCommand } from "@aws-sdk/client-s3";
import { client, name, assert, eq, suite, Skip } from "../lib.mjs";

export default async function run() {
  const t = suite("transcribe", "Amazon Transcribe");
  const tr = client(TranscribeClient);
  await t.step("ListTranscriptionJobs", async () => assert(Array.isArray((await tr.send(new ListTranscriptionJobsCommand({}))).TranscriptionJobSummaries), "list"));
  await t.step("StartTranscriptionJob is accepted and can be read back + deleted", async () => {
    const s3 = client(S3Client), b = name("audio");
    await s3.send(new CreateBucketCommand({ Bucket: b }));
    await s3.send(new PutObjectCommand({ Bucket: b, Key: "hello.wav", Body: Buffer.alloc(44) }));
    t.cleanup("audio bucket", async () => { await s3.send(new DeleteObjectCommand({ Bucket: b, Key: "hello.wav" })); await s3.send(new DeleteBucketCommand({ Bucket: b })); });
    const job = name("job");
    await tr.send(new StartTranscriptionJobCommand({ TranscriptionJobName: job, LanguageCode: "en-US", MediaFormat: "wav", Media: { MediaFileUri: `s3://${b}/hello.wav` } }));
    t.cleanup("job", () => tr.send(new DeleteTranscriptionJobCommand({ TranscriptionJobName: job })));
    eq((await tr.send(new GetTranscriptionJobCommand({ TranscriptionJobName: job }))).TranscriptionJob.TranscriptionJobName, job, "job");
  });
  await t.step("custom vocabulary", async () => {
    const v = name("vocab");
    try { await tr.send(new CreateVocabularyCommand({ VocabularyName: v, LanguageCode: "en-US", Phrases: ["OpenAWS", "LocalStack"] })); }
    catch (e) { if (/NotImplemented|UnknownOperation/.test(e.name)) throw new Skip("vocabularies not in LocalStack Community"); throw e; }
    t.cleanup("vocabulary", () => tr.send(new DeleteVocabularyCommand({ VocabularyName: v })));
    assert((await tr.send(new ListVocabulariesCommand({}))).Vocabularies.some((x) => x.VocabularyName === v), "listed");
  });
  await t.finish();
}
