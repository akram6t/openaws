import {
  APIGatewayClient, CreateRestApiCommand, GetResourcesCommand, CreateResourceCommand, PutMethodCommand, PutIntegrationCommand, PutMethodResponseCommand,
  PutIntegrationResponseCommand, CreateDeploymentCommand, GetStageCommand, UpdateStageCommand, CreateApiKeyCommand, CreateUsagePlanCommand,
  CreateUsagePlanKeyCommand, DeleteUsagePlanCommand, DeleteApiKeyCommand, DeleteRestApiCommand, TestInvokeMethodCommand, GetRestApisCommand,
  CreateRequestValidatorCommand, TagResourceCommand, GetTagsCommand,
} from "@aws-sdk/client-api-gateway";
import { client, name, assert, eq, suite, ENDPOINT, REGION, session } from "../lib.mjs";

export default async function run() {
  const t = suite("apigateway", "Amazon API Gateway (REST)");
  const ag = client(APIGatewayClient);
  let apiId, rootId, petsId, petId;

  await t.step("CreateRestApi (regional)", async () => {
    apiId = (await ag.send(new CreateRestApiCommand({ name: name("pets-api"), description: "OpenAWS", endpointConfiguration: { types: ["REGIONAL"] }, tags: { app: "openaws" } }))).id;
    t.cleanup("rest api", () => ag.send(new DeleteRestApiCommand({ restApiId: apiId })));
    rootId = (await ag.send(new GetResourcesCommand({ restApiId: apiId }))).items.find((r) => r.path === "/").id;
  }, { critical: true });
  await t.step("resources /pets and /pets/{id}", async () => {
    petsId = (await ag.send(new CreateResourceCommand({ restApiId: apiId, parentId: rootId, pathPart: "pets" }))).id;
    petId = (await ag.send(new CreateResourceCommand({ restApiId: apiId, parentId: petsId, pathPart: "{id}" }))).id;
    const paths = (await ag.send(new GetResourcesCommand({ restApiId: apiId }))).items.map((r) => r.path).sort();
    eq(paths, ["/", "/pets", "/pets/{id}"], "paths");
  }, { critical: true });
  const mock = async (resourceId, method, template, status = "200") => {
    await ag.send(new PutMethodCommand({ restApiId: apiId, resourceId, httpMethod: method, authorizationType: "NONE", requestParameters: resourceId === petId ? { "method.request.path.id": true } : undefined }));
    await ag.send(new PutIntegrationCommand({ restApiId: apiId, resourceId, httpMethod: method, type: "MOCK", requestTemplates: { "application/json": '{"statusCode": 200}' } }));
    await ag.send(new PutMethodResponseCommand({ restApiId: apiId, resourceId, httpMethod: method, statusCode: status, responseModels: { "application/json": "Empty" } }));
    await ag.send(new PutIntegrationResponseCommand({ restApiId: apiId, resourceId, httpMethod: method, statusCode: status, responseTemplates: { "application/json": template } }));
  };
  await t.step("GET /pets MOCK integration with response template", () => mock(petsId, "GET", '[{"id": 1, "name": "Bruno"}, {"id": 2, "name": "Kitty"}]'));
  await t.step("GET /pets/{id} uses path parameter in VTL", () => mock(petId, "GET", '{"id": "$input.params(\'id\')", "name": "pet-$input.params(\'id\')"}'));
  await t.step("request validator", async () => {
    const v = await ag.send(new CreateRequestValidatorCommand({ restApiId: apiId, name: "params", validateRequestParameters: true }));
    assert(v.id, "validator id");
  });
  await t.step("TestInvokeMethod (no deployment needed)", async () => {
    const r = await ag.send(new TestInvokeMethodCommand({ restApiId: apiId, resourceId: petsId, httpMethod: "GET" }));
    eq(r.status, 200, "test invoke status");
    eq(JSON.parse(r.body).length, 2, "body");
  });
  await t.step("CreateDeployment to stage 'dev' with variables", async () => {
    await ag.send(new CreateDeploymentCommand({ restApiId: apiId, stageName: "dev", variables: { tier: "free" } }));
    eq((await ag.send(new GetStageCommand({ restApiId: apiId, stageName: "dev" }))).variables.tier, "free", "stage variable");
  });
  await t.step("deployed API answers over HTTP (both routes)", async () => {
    const base = `${ENDPOINT}/restapis/${apiId}/dev/_user_request_`;
    const list = await fetch(`${base}/pets`);
    eq(list.status, 200, "GET /pets status");
    eq((await list.json())[0].name, "Bruno", "GET /pets body");
    const one = await (await fetch(`${base}/pets/42`)).json();
    eq(one, { id: "42", name: "pet-42" }, "path parameter mapped");
  });
  await t.step("UpdateStage (patch operations)", async () => {
    await ag.send(new UpdateStageCommand({ restApiId: apiId, stageName: "dev", patchOperations: [{ op: "replace", path: "/variables/tier", value: "pro" }] }));
    eq((await ag.send(new GetStageCommand({ restApiId: apiId, stageName: "dev" }))).variables.tier, "pro", "patched");
  });
  await t.step("API key + usage plan with throttling and quota", async () => {
    const key = await ag.send(new CreateApiKeyCommand({ name: name("key"), enabled: true }));
    t.cleanup("api key", () => ag.send(new DeleteApiKeyCommand({ apiKey: key.id })));
    const plan = await ag.send(new CreateUsagePlanCommand({ name: name("plan"), apiStages: [{ apiId, stage: "dev" }], throttle: { rateLimit: 10, burstLimit: 20 }, quota: { limit: 1000, period: "DAY" } }));
    t.cleanup("usage plan", () => ag.send(new DeleteUsagePlanCommand({ usagePlanId: plan.id })));
    await ag.send(new CreateUsagePlanKeyCommand({ usagePlanId: plan.id, keyId: key.id, keyType: "API_KEY" }));
    eq(plan.quota.limit, 1000, "quota");
  });
  await t.step("GetRestApis + tags", async () => {
    assert((await ag.send(new GetRestApisCommand({}))).items.some((a) => a.id === apiId), "listed");
    const arn = `arn:aws:apigateway:${REGION}::/restapis/${apiId}`;
    await ag.send(new TagResourceCommand({ resourceArn: arn, tags: { env: "test" } }));
    eq((await ag.send(new GetTagsCommand({ resourceArn: arn }))).tags.env, "test", "tag");
    void session;
  });
  await t.finish();
}
