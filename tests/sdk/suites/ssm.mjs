import {
  SSMClient, PutParameterCommand, GetParameterCommand, GetParametersCommand, GetParametersByPathCommand, GetParameterHistoryCommand,
  LabelParameterVersionCommand, DescribeParametersCommand, AddTagsToResourceCommand, ListTagsForResourceCommand, DeleteParameterCommand,
  DeleteParametersCommand, CreateDocumentCommand, DescribeDocumentCommand, DeleteDocumentCommand,
} from "@aws-sdk/client-ssm";
import { client, name, assert, eq, suite, rejects, Skip } from "../lib.mjs";

export default async function run() {
  const t = suite("ssm", "SSM Parameter Store + Documents");
  const ssm = client(SSMClient);
  const base = `/openaws/${name("app")}`;
  const all = [`${base}/db/host`, `${base}/db/password`, `${base}/features`, `${base}/db/port`];
  t.cleanup("parameters", () => ssm.send(new DeleteParametersCommand({ Names: all })));

  await t.step("PutParameter String / SecureString / StringList", async () => {
    await ssm.send(new PutParameterCommand({ Name: all[0], Value: "db.internal", Type: "String", Description: "DB host", Tags: [{ Key: "app", Value: "openaws" }] }));
    await ssm.send(new PutParameterCommand({ Name: all[1], Value: "s3cr3t", Type: "SecureString" }));
    await ssm.send(new PutParameterCommand({ Name: all[2], Value: "search,chat,dark-mode", Type: "StringList" }));
    await ssm.send(new PutParameterCommand({ Name: all[3], Value: "5432", Type: "String", AllowedPattern: "^\\d+$" }));
  }, { critical: true });
  await t.step("SecureString is encrypted unless WithDecryption", async () => {
    const enc = (await ssm.send(new GetParameterCommand({ Name: all[1] }))).Parameter.Value;
    assert(enc !== "s3cr3t", "value hidden without decryption");
    eq((await ssm.send(new GetParameterCommand({ Name: all[1], WithDecryption: true }))).Parameter.Value, "s3cr3t", "decrypted");
  });
  await t.step("AllowedPattern rejects bad value", async () => {
    try { await ssm.send(new PutParameterCommand({ Name: all[3], Value: "abc", Type: "String", Overwrite: true, AllowedPattern: "^\\d+$" })); }
    catch (e) { if (/ParameterPatternMismatch|ValidationException/.test(e.name)) return; throw e; }
    await ssm.send(new PutParameterCommand({ Name: all[3], Value: "5432", Type: "String", Overwrite: true }));
    throw new Skip("LocalStack Community does not validate AllowedPattern");
  });
  await t.step("overwrite bumps version, history keeps old values", async () => {
    const r = await ssm.send(new PutParameterCommand({ Name: all[0], Value: "db2.internal", Type: "String", Overwrite: true }));
    eq(r.Version, 2, "version 2");
    const h = await ssm.send(new GetParameterHistoryCommand({ Name: all[0] }));
    eq(h.Parameters.map((p) => p.Value), ["db.internal", "db2.internal"], "history");
  });
  await t.step("overwrite without flag -> ParameterAlreadyExists", () => rejects(ssm.send(new PutParameterCommand({ Name: all[0], Value: "x", Type: "String" })), "ParameterAlreadyExists", "no overwrite"));
  await t.step("label version + get by label and by version selector", async () => {
    await ssm.send(new LabelParameterVersionCommand({ Name: all[0], ParameterVersion: 1, Labels: ["stable"] }));
    eq((await ssm.send(new GetParameterCommand({ Name: `${all[0]}:stable` }))).Parameter.Value, "db.internal", "by label");
    eq((await ssm.send(new GetParameterCommand({ Name: `${all[0]}:2` }))).Parameter.Value, "db2.internal", "by version");
  });
  await t.step("GetParameters with invalid names reported", async () => {
    const r = await ssm.send(new GetParametersCommand({ Names: [all[0], `${base}/nope`] }));
    eq(r.Parameters.length, 1, "found one");
    eq(r.InvalidParameters, [`${base}/nope`], "invalid listed");
  });
  await t.step("GetParametersByPath recursive + decryption", async () => {
    const r = await ssm.send(new GetParametersByPathCommand({ Path: base, Recursive: true, WithDecryption: true }));
    eq(r.Parameters.length, 4, "all four");
    const flat = await ssm.send(new GetParametersByPathCommand({ Path: base, Recursive: false }));
    eq(flat.Parameters.map((p) => p.Name), [all[2]], "non-recursive level");
  });
  await t.step("DescribeParameters with filter", async () => {
    const r = await ssm.send(new DescribeParametersCommand({ ParameterFilters: [{ Key: "Type", Values: ["SecureString"] }, { Key: "Name", Option: "BeginsWith", Values: [base] }] }));
    eq(r.Parameters.map((p) => p.Name), [all[1]], "only the secure one");
  });
  await t.step("tags", async () => {
    await ssm.send(new AddTagsToResourceCommand({ ResourceType: "Parameter", ResourceId: all[0], Tags: [{ Key: "env", Value: "test" }] }));
    const r = await ssm.send(new ListTagsForResourceCommand({ ResourceType: "Parameter", ResourceId: all[0] }));
    eq(r.TagList.map((x) => x.Key).sort(), ["app", "env"], "tags");
  });
  await t.step("SSM document create/describe/delete", async () => {
    const dn = name("runbook");
    await ssm.send(new CreateDocumentCommand({ Name: dn, DocumentType: "Command", DocumentFormat: "JSON", Content: JSON.stringify({ schemaVersion: "2.2", description: "echo", mainSteps: [{ action: "aws:runShellScript", name: "echo", inputs: { runCommand: ["echo hi"] } }] }) }));
    eq((await ssm.send(new DescribeDocumentCommand({ Name: dn }))).Document.Name, dn, "document");
    await ssm.send(new DeleteDocumentCommand({ Name: dn }));
  });
  await t.step("DeleteParameter + ParameterNotFound", async () => {
    await ssm.send(new DeleteParameterCommand({ Name: all[3] }));
    await rejects(ssm.send(new GetParameterCommand({ Name: all[3] })), "ParameterNotFound", "deleted");
    all.pop();
  });
  await t.finish();
}
