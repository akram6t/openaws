import {
  KMSClient, CreateKeyCommand, DescribeKeyCommand, CreateAliasCommand, ListAliasesCommand, EncryptCommand, DecryptCommand, ReEncryptCommand,
  GenerateDataKeyCommand, GenerateDataKeyWithoutPlaintextCommand, GenerateRandomCommand, SignCommand, VerifyCommand, GetPublicKeyCommand,
  EnableKeyRotationCommand, GetKeyRotationStatusCommand, DisableKeyCommand, EnableKeyCommand, TagResourceCommand, ListResourceTagsCommand,
  ScheduleKeyDeletionCommand, CancelKeyDeletionCommand, DeleteAliasCommand, GenerateMacCommand, VerifyMacCommand, PutKeyPolicyCommand, GetKeyPolicyCommand,
  CreateGrantCommand, ListGrantsCommand, RevokeGrantCommand,
} from "@aws-sdk/client-kms";
import { client, name, assert, eq, suite, rejects, session } from "../lib.mjs";

export default async function run() {
  const t = suite("kms", "AWS KMS");
  const kms = client(KMSClient);
  const alias = `alias/${name("app")}`;
  let keyId, signKey, macKey;
  const del = (k) => () => kms.send(new ScheduleKeyDeletionCommand({ KeyId: k, PendingWindowInDays: 7 }));

  await t.step("CreateKey (symmetric, tagged)", async () => {
    keyId = (await kms.send(new CreateKeyCommand({ Description: "OpenAWS data key", Tags: [{ TagKey: "app", TagValue: "openaws" }] }))).KeyMetadata.KeyId;
    t.cleanup("symmetric key", del(keyId));
  }, { critical: true });
  await t.step("DescribeKey", async () => {
    const m = (await kms.send(new DescribeKeyCommand({ KeyId: keyId }))).KeyMetadata;
    eq(m.KeyState, "Enabled", "state");
    eq(m.KeySpec, "SYMMETRIC_DEFAULT", "spec");
    eq(m.AWSAccountId, session.accountId, "owned by our account");
  });
  await t.step("alias create/list and use alias as KeyId", async () => {
    await kms.send(new CreateAliasCommand({ AliasName: alias, TargetKeyId: keyId }));
    t.cleanup("alias", () => kms.send(new DeleteAliasCommand({ AliasName: alias })));
    assert((await kms.send(new ListAliasesCommand({ KeyId: keyId }))).Aliases.some((a) => a.AliasName === alias), "alias listed");
    eq((await kms.send(new DescribeKeyCommand({ KeyId: alias }))).KeyMetadata.KeyId, keyId, "alias resolves");
  });
  let blob;
  await t.step("Encrypt / Decrypt with encryption context", async () => {
    blob = (await kms.send(new EncryptCommand({ KeyId: alias, Plaintext: Buffer.from("top secret"), EncryptionContext: { tenant: "akram" } }))).CiphertextBlob;
    const d = await kms.send(new DecryptCommand({ CiphertextBlob: blob, EncryptionContext: { tenant: "akram" } }));
    eq(Buffer.from(d.Plaintext).toString(), "top secret", "plaintext");
    eq(d.KeyId.endsWith(keyId), true, "decrypting key");
  });
  await t.step("Decrypt with wrong context fails", () => rejects(kms.send(new DecryptCommand({ CiphertextBlob: blob, EncryptionContext: { tenant: "someone-else" } })), "InvalidCiphertextException", "wrong context"));
  await t.step("ReEncrypt to a second key", async () => {
    const k2 = (await kms.send(new CreateKeyCommand({}))).KeyMetadata.KeyId;
    t.cleanup("second key", del(k2));
    const r = await kms.send(new ReEncryptCommand({ CiphertextBlob: blob, SourceEncryptionContext: { tenant: "akram" }, SourceKeyId: keyId, DestinationKeyId: k2 }));
    const d = await kms.send(new DecryptCommand({ CiphertextBlob: r.CiphertextBlob }));
    eq(Buffer.from(d.Plaintext).toString(), "top secret", "re-encrypted plaintext");
  });
  await t.step("GenerateDataKey (envelope encryption)", async () => {
    const r = await kms.send(new GenerateDataKeyCommand({ KeyId: keyId, KeySpec: "AES_256" }));
    eq(r.Plaintext.length, 32, "256-bit key");
    const d = await kms.send(new DecryptCommand({ CiphertextBlob: r.CiphertextBlob }));
    eq(Buffer.from(d.Plaintext).equals(Buffer.from(r.Plaintext)), true, "data key decrypts");
    const w = await kms.send(new GenerateDataKeyWithoutPlaintextCommand({ KeyId: keyId, NumberOfBytes: 16 }));
    assert(w.CiphertextBlob && !w.Plaintext, "no plaintext returned");
  });
  await t.step("GenerateRandom", async () => eq((await kms.send(new GenerateRandomCommand({ NumberOfBytes: 64 }))).Plaintext.length, 64, "random bytes"));
  await t.step("asymmetric RSA key: Sign / Verify / GetPublicKey", async () => {
    signKey = (await kms.send(new CreateKeyCommand({ KeyUsage: "SIGN_VERIFY", KeySpec: "RSA_2048" }))).KeyMetadata.KeyId;
    t.cleanup("signing key", del(signKey));
    const msg = Buffer.from("invoice #42");
    const s = await kms.send(new SignCommand({ KeyId: signKey, Message: msg, SigningAlgorithm: "RSASSA_PKCS1_V1_5_SHA_256" }));
    eq((await kms.send(new VerifyCommand({ KeyId: signKey, Message: msg, Signature: s.Signature, SigningAlgorithm: "RSASSA_PKCS1_V1_5_SHA_256" }))).SignatureValid, true, "valid");
    await rejects(kms.send(new VerifyCommand({ KeyId: signKey, Message: Buffer.from("tampered"), Signature: s.Signature, SigningAlgorithm: "RSASSA_PKCS1_V1_5_SHA_256" })), "KMSInvalidSignatureException", "tampered message");
    const pk = await kms.send(new GetPublicKeyCommand({ KeyId: signKey }));
    assert(pk.PublicKey.length > 200, "DER public key");
  });
  await t.step("HMAC key: GenerateMac / VerifyMac", async () => {
    macKey = (await kms.send(new CreateKeyCommand({ KeyUsage: "GENERATE_VERIFY_MAC", KeySpec: "HMAC_256" }))).KeyMetadata.KeyId;
    t.cleanup("mac key", del(macKey));
    const m = await kms.send(new GenerateMacCommand({ KeyId: macKey, Message: Buffer.from("token"), MacAlgorithm: "HMAC_SHA_256" }));
    eq((await kms.send(new VerifyMacCommand({ KeyId: macKey, Message: Buffer.from("token"), Mac: m.Mac, MacAlgorithm: "HMAC_SHA_256" }))).MacValid, true, "mac valid");
  });
  await t.step("key rotation", async () => {
    await kms.send(new EnableKeyRotationCommand({ KeyId: keyId }));
    eq((await kms.send(new GetKeyRotationStatusCommand({ KeyId: keyId }))).KeyRotationEnabled, true, "rotation");
  });
  await t.step("key policy put/get", async () => {
    const policy = { Version: "2012-10-17", Statement: [{ Sid: "root", Effect: "Allow", Principal: { AWS: `arn:aws:iam::${session.accountId}:root` }, Action: "kms:*", Resource: "*" }, { Sid: "user", Effect: "Allow", Principal: { AWS: session.userArn }, Action: ["kms:Encrypt", "kms:Decrypt"], Resource: "*" }] };
    await kms.send(new PutKeyPolicyCommand({ KeyId: keyId, PolicyName: "default", Policy: JSON.stringify(policy) }));
    eq(JSON.parse((await kms.send(new GetKeyPolicyCommand({ KeyId: keyId, PolicyName: "default" }))).Policy).Statement[1].Sid, "user", "policy");
  });
  await t.step("grant create/list/revoke", async () => {
    const g = await kms.send(new CreateGrantCommand({ KeyId: keyId, GranteePrincipal: session.userArn, Operations: ["Decrypt"] }));
    assert((await kms.send(new ListGrantsCommand({ KeyId: keyId }))).Grants.some((x) => x.GrantId === g.GrantId), "grant listed");
    await kms.send(new RevokeGrantCommand({ KeyId: keyId, GrantId: g.GrantId }));
  });
  await t.step("disabled key cannot encrypt; enable again", async () => {
    await kms.send(new DisableKeyCommand({ KeyId: keyId }));
    await rejects(kms.send(new EncryptCommand({ KeyId: keyId, Plaintext: Buffer.from("x") })), "DisabledException", "disabled");
    await kms.send(new EnableKeyCommand({ KeyId: keyId }));
  });
  await t.step("tags", async () => {
    await kms.send(new TagResourceCommand({ KeyId: keyId, Tags: [{ TagKey: "env", TagValue: "test" }] }));
    eq((await kms.send(new ListResourceTagsCommand({ KeyId: keyId }))).Tags.map((x) => x.TagKey).sort(), ["app", "env"], "tags");
  });
  await t.step("schedule deletion -> PendingDeletion, then cancel", async () => {
    await kms.send(new ScheduleKeyDeletionCommand({ KeyId: keyId, PendingWindowInDays: 7 }));
    eq((await kms.send(new DescribeKeyCommand({ KeyId: keyId }))).KeyMetadata.KeyState, "PendingDeletion", "pending");
    await kms.send(new CancelKeyDeletionCommand({ KeyId: keyId }));
    await kms.send(new EnableKeyCommand({ KeyId: keyId }));
  });
  await t.finish();
}
