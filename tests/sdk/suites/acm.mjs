import { ACMClient, RequestCertificateCommand, DescribeCertificateCommand, ListCertificatesCommand, AddTagsToCertificateCommand, ListTagsForCertificateCommand, ImportCertificateCommand, GetCertificateCommand, DeleteCertificateCommand } from "@aws-sdk/client-acm";
import { generateKeyPairSync, X509Certificate } from "node:crypto";
import { execFileSync } from "node:child_process";
import { client, name, assert, eq, suite, Skip } from "../lib.mjs";

export default async function run() {
  const t = suite("acm", "AWS Certificate Manager");
  const acm = client(ACMClient);
  const domain = `${name("site")}.example.com`;
  let arn;
  await t.step("RequestCertificate (DNS validation, SANs)", async () => {
    arn = (await acm.send(new RequestCertificateCommand({ DomainName: domain, SubjectAlternativeNames: [`www.${domain}`], ValidationMethod: "DNS", Tags: [{ Key: "app", Value: "openaws" }] }))).CertificateArn;
    t.cleanup("requested cert", () => acm.send(new DeleteCertificateCommand({ CertificateArn: arn })));
  }, { critical: true });
  await t.step("DescribeCertificate shows domain, SANs and DNS validation record", async () => {
    const c = (await acm.send(new DescribeCertificateCommand({ CertificateArn: arn }))).Certificate;
    eq(c.DomainName, domain, "domain");
    assert(c.SubjectAlternativeNames.includes(`www.${domain}`), "san");
    assert(c.DomainValidationOptions[0].ResourceRecord?.Type === "CNAME", "CNAME validation record");
  });
  await t.step("ListCertificates + tags", async () => {
    assert((await acm.send(new ListCertificatesCommand({}))).CertificateSummaryList.some((c) => c.CertificateArn === arn), "listed");
    await acm.send(new AddTagsToCertificateCommand({ CertificateArn: arn, Tags: [{ Key: "env", Value: "test" }] }));
    eq((await acm.send(new ListTagsForCertificateCommand({ CertificateArn: arn }))).Tags.map((x) => x.Key).sort(), ["app", "env"], "tags");
  });
  await t.step("ImportCertificate (self-signed) + GetCertificate", async () => {
    let cert, key;
    try {
      execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "/tmp/openaws-acm.key", "-out", "/tmp/openaws-acm.crt", "-days", "1", "-subj", `/CN=import.${domain}`], { stdio: "ignore" });
      cert = (await import("node:fs")).readFileSync("/tmp/openaws-acm.crt"); key = (await import("node:fs")).readFileSync("/tmp/openaws-acm.key");
    } catch { throw new Skip("openssl not available to make a test certificate"); }
    const a = (await acm.send(new ImportCertificateCommand({ Certificate: cert, PrivateKey: key }))).CertificateArn;
    t.cleanup("imported cert", () => acm.send(new DeleteCertificateCommand({ CertificateArn: a })));
    const g = await acm.send(new GetCertificateCommand({ CertificateArn: a }));
    eq(new X509Certificate(g.Certificate).subject, `CN=import.${domain}`, "subject");
    void generateKeyPairSync;
  });
  await t.finish();
}
