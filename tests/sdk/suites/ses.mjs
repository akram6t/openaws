import { SESClient, VerifyEmailIdentityCommand, VerifyDomainIdentityCommand, ListIdentitiesCommand, GetIdentityVerificationAttributesCommand, SendEmailCommand, SendRawEmailCommand, CreateTemplateCommand, SendTemplatedEmailCommand, DeleteTemplateCommand, GetSendQuotaCommand, DeleteIdentityCommand, CreateConfigurationSetCommand, DeleteConfigurationSetCommand } from "@aws-sdk/client-ses";
import { client, name, assert, eq, suite, ENDPOINT } from "../lib.mjs";

export default async function run() {
  const t = suite("ses", "Amazon SES");
  const ses = client(SESClient);
  const from = `noreply@${name("mail")}.example.com`, domain = `${name("dom")}.example.com`;
  const sentTo = (addr) => fetch(`${ENDPOINT}/_aws/ses?email=${encodeURIComponent(from)}`).then((r) => r.json()).then((j) => (j.messages || []).filter((m) => JSON.stringify(m.Destination || m).includes(addr)));

  await t.step("VerifyEmailIdentity + VerifyDomainIdentity", async () => {
    await ses.send(new VerifyEmailIdentityCommand({ EmailAddress: from }));
    t.cleanup("email identity", () => ses.send(new DeleteIdentityCommand({ Identity: from })));
    const d = await ses.send(new VerifyDomainIdentityCommand({ Domain: domain }));
    assert(d.VerificationToken, "domain token");
    t.cleanup("domain identity", () => ses.send(new DeleteIdentityCommand({ Identity: domain })));
  }, { critical: true });
  await t.step("ListIdentities + verification status", async () => {
    const ids = (await ses.send(new ListIdentitiesCommand({}))).Identities;
    assert(ids.includes(from) && ids.includes(domain), "both listed");
    eq((await ses.send(new GetIdentityVerificationAttributesCommand({ Identities: [from] }))).VerificationAttributes[from].VerificationStatus, "Success", "verified");
  });
  await t.step("SendEmail (text + html); LocalStack captured it", async () => {
    const r = await ses.send(new SendEmailCommand({ Source: from, Destination: { ToAddresses: ["akram@example.com"], CcAddresses: ["team@example.com"] }, Message: { Subject: { Data: "Hello from OpenAWS" }, Body: { Text: { Data: "plain" }, Html: { Data: "<b>html</b>" } } } }));
    assert(r.MessageId, "message id");
    const got = await sentTo("akram@example.com");
    assert(got.some((m) => m.Id === r.MessageId || JSON.stringify(m).includes("Hello from OpenAWS")), "message visible at /_aws/ses");
  });
  await t.step("SendRawEmail (MIME)", async () => {
    const raw = `From: ${from}\r\nTo: raw@example.com\r\nSubject: Raw test\r\nMIME-Version: 1.0\r\nContent-Type: text/plain\r\n\r\nraw body`;
    assert((await ses.send(new SendRawEmailCommand({ RawMessage: { Data: Buffer.from(raw) } }))).MessageId, "raw message id");
  });
  await t.step("template + SendTemplatedEmail", async () => {
    const tn = name("welcome");
    await ses.send(new CreateTemplateCommand({ Template: { TemplateName: tn, SubjectPart: "Welcome {{name}}", TextPart: "Hi {{name}}", HtmlPart: "<p>Hi {{name}}</p>" } }));
    t.cleanup("template", () => ses.send(new DeleteTemplateCommand({ TemplateName: tn })));
    assert((await ses.send(new SendTemplatedEmailCommand({ Source: from, Destination: { ToAddresses: ["t@example.com"] }, Template: tn, TemplateData: JSON.stringify({ name: "Akram" }) }))).MessageId, "templated id");
  });
  await t.step("configuration set", async () => {
    const cs = name("cs");
    await ses.send(new CreateConfigurationSetCommand({ ConfigurationSet: { Name: cs } }));
    await ses.send(new DeleteConfigurationSetCommand({ ConfigurationSetName: cs }));
  });
  await t.step("unverified sender is rejected", async () => {
    try { await ses.send(new SendEmailCommand({ Source: "nobody@unverified-openaws.test", Destination: { ToAddresses: ["x@example.com"] }, Message: { Subject: { Data: "x" }, Body: { Text: { Data: "x" } } } })); }
    catch (e) { eq(e.name, "MessageRejected", "error"); return; }
    throw new Error("unverified sender was accepted");
  });
  await t.step("GetSendQuota", async () => assert((await ses.send(new GetSendQuotaCommand({}))).Max24HourSend > 0, "quota"));
  await t.finish();
}
