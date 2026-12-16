// LocalStack Community serves Resource Groups from moto, which looks groups up by the (deprecated) GroupName parameter.
import { ResourceGroupsClient, CreateGroupCommand, GetGroupCommand, GetGroupQueryCommand, ListGroupsCommand, UpdateGroupCommand, ListGroupResourcesCommand, DeleteGroupCommand } from "@aws-sdk/client-resource-groups";
import { SQSClient, CreateQueueCommand, DeleteQueueCommand } from "@aws-sdk/client-sqs";
import { client, name, assert, eq, suite, RUN_ID, Skip } from "../lib.mjs";

export default async function run() {
  const t = suite("resourcegroups", "AWS Resource Groups");
  const rg = client(ResourceGroupsClient);
  const g = name("group");
  const query = { Type: "TAG_FILTERS_1_0", Query: JSON.stringify({ ResourceTypeFilters: ["AWS::AllSupported"], TagFilters: [{ Key: "rg-run", Values: [RUN_ID] }] }) };
  await t.step(`CreateGroup ${g} (tag query)`, async () => {
    const sqs = client(SQSClient);
    const u = (await sqs.send(new CreateQueueCommand({ QueueName: name("rg-member"), tags: { "rg-run": RUN_ID } }))).QueueUrl;
    t.cleanup("member queue", () => sqs.send(new DeleteQueueCommand({ QueueUrl: u })));
    await rg.send(new CreateGroupCommand({ Name: g, Description: "OpenAWS", ResourceQuery: query, Tags: { app: "openaws" } }));
    t.cleanup("group", () => rg.send(new DeleteGroupCommand({ GroupName: g })));
  }, { critical: true });
  await t.step("GetGroup + GetGroupQuery", async () => {
    eq((await rg.send(new GetGroupCommand({ GroupName: g }))).Group.Name, g, "group");
    eq(JSON.parse((await rg.send(new GetGroupQueryCommand({ GroupName: g }))).GroupQuery.ResourceQuery.Query).TagFilters[0].Key, "rg-run", "query");
  });
  await t.step("UpdateGroup description + ListGroups", async () => {
    await rg.send(new UpdateGroupCommand({ GroupName: g, Description: "updated" }));
    eq((await rg.send(new GetGroupCommand({ GroupName: g }))).Group.Description, "updated", "description");
    assert((await rg.send(new ListGroupsCommand({}))).GroupIdentifiers.some((x) => x.GroupName === g), "listed");
  });
  await t.step("ListGroupResources", async () => {
    try { const r = await rg.send(new ListGroupResourcesCommand({ Group: g })); assert(Array.isArray(r.Resources || r.ResourceIdentifiers), "resources list"); }
    catch (e) { if (/NotImplemented|UnknownOperation|InternalFailure/.test(e.name)) throw new Skip("ListGroupResources not in LocalStack Community"); throw e; }
  });
  await t.finish();
}
