// Creating a domain makes LocalStack download and boot OpenSearch (large, slow), so this suite covers the control-plane calls only
// unless OPENAWS_TEST_OPENSEARCH_DOMAIN=1 is set.
import { OpenSearchClient, ListDomainNamesCommand, GetCompatibleVersionsCommand, ListVersionsCommand, CreateDomainCommand, DescribeDomainCommand, DeleteDomainCommand, AddTagsCommand, ListTagsCommand } from "@aws-sdk/client-opensearch";
import { client, name, assert, eq, suite, Skip, waitFor } from "../lib.mjs";

export default async function run() {
  const t = suite("opensearch", "Amazon OpenSearch Service");
  const os = client(OpenSearchClient);
  await t.step("ListVersions", async () => assert((await os.send(new ListVersionsCommand({}))).Versions.some((v) => v.startsWith("OpenSearch_")), "OpenSearch versions"));
  await t.step("GetCompatibleVersions", async () => assert((await os.send(new GetCompatibleVersionsCommand({}))).CompatibleVersions.length > 0, "upgrade paths"));
  await t.step("ListDomainNames", async () => assert(Array.isArray((await os.send(new ListDomainNamesCommand({}))).DomainNames), "list"));
  await t.step("domain create, wait, tag, delete (opt-in)", async () => {
    if (process.env.OPENAWS_TEST_OPENSEARCH_DOMAIN !== "1") throw new Skip("set OPENAWS_TEST_OPENSEARCH_DOMAIN=1 (downloads OpenSearch)");
    const d = name("search").slice(0, 28);
    const r = await os.send(new CreateDomainCommand({ DomainName: d, EngineVersion: "OpenSearch_2.11" }));
    t.cleanup("domain", () => os.send(new DeleteDomainCommand({ DomainName: d })));
    await waitFor(async () => (await os.send(new DescribeDomainCommand({ DomainName: d }))).DomainStatus.Processing === false, { timeout: 600000, interval: 5000, what: "domain ready" });
    await os.send(new AddTagsCommand({ ARN: r.DomainStatus.ARN, TagList: [{ Key: "app", Value: "openaws" }] }));
    eq((await os.send(new ListTagsCommand({ ARN: r.DomainStatus.ARN }))).TagList[0].Key, "app", "tag");
  });
  await t.finish();
}
