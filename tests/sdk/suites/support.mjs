import { SupportClient, CreateCaseCommand, DescribeCasesCommand, ResolveCaseCommand, DescribeTrustedAdvisorChecksCommand } from "@aws-sdk/client-support";
import { client, assert, eq, suite } from "../lib.mjs";

export default async function run() {
  const t = suite("support", "AWS Support");
  const sup = client(SupportClient);
  let caseId;
  await t.step("CreateCase", async () => {
    caseId = (await sup.send(new CreateCaseCommand({ subject: "OpenAWS SDK test", communicationBody: "please ignore", serviceCode: "general-info", categoryCode: "using-aws", severityCode: "low", language: "en" }))).caseId;
    assert(caseId, "case id");
  }, { critical: true });
  await t.step("DescribeCases", async () => assert((await sup.send(new DescribeCasesCommand({ caseIdList: [caseId] }))).cases.some((c) => c.caseId === caseId), "case"));
  await t.step("ResolveCase", async () => eq((await sup.send(new ResolveCaseCommand({ caseId }))).finalCaseStatus, "resolved", "resolved"));
  await t.step("DescribeTrustedAdvisorChecks", async () => assert((await sup.send(new DescribeTrustedAdvisorChecksCommand({ language: "en" }))).checks.length > 0, "checks"));
  await t.finish();
}
