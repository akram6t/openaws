import { Route53Client, CreateHostedZoneCommand, GetHostedZoneCommand, ChangeResourceRecordSetsCommand, ListResourceRecordSetsCommand, GetChangeCommand, CreateHealthCheckCommand, GetHealthCheckCommand, DeleteHealthCheckCommand, ChangeTagsForResourceCommand, ListTagsForResourceCommand, DeleteHostedZoneCommand, ListHostedZonesByNameCommand } from "@aws-sdk/client-route-53";
import { client, name, assert, eq, suite } from "../lib.mjs";

export default async function run() {
  const t = suite("route53", "Amazon Route 53");
  const r53 = client(Route53Client);
  const domain = `${name("zone")}.example.com`;
  let zoneId;
  const change = (Action, rr) => r53.send(new ChangeResourceRecordSetsCommand({ HostedZoneId: zoneId, ChangeBatch: { Changes: [{ Action, ResourceRecordSet: rr }] } }));
  const A = { Name: `api.${domain}`, Type: "A", TTL: 60, ResourceRecords: [{ Value: "10.0.0.10" }, { Value: "10.0.0.11" }] };

  await t.step(`CreateHostedZone ${domain}`, async () => {
    const r = await r53.send(new CreateHostedZoneCommand({ Name: domain, CallerReference: `${Date.now()}`, HostedZoneConfig: { Comment: "OpenAWS" } }));
    zoneId = r.HostedZone.Id.replace("/hostedzone/", "");
    assert(r.DelegationSet.NameServers.length > 0, "name servers");
    t.cleanup("zone", () => r53.send(new DeleteHostedZoneCommand({ Id: zoneId })));
  }, { critical: true });
  await t.step("GetHostedZone + ListHostedZonesByName", async () => {
    eq((await r53.send(new GetHostedZoneCommand({ Id: zoneId }))).HostedZone.Name, `${domain}.`, "zone name");
    assert((await r53.send(new ListHostedZonesByNameCommand({ DNSName: domain }))).HostedZones.some((z) => z.Name === `${domain}.`), "listed");
  });
  await t.step("CREATE A (2 values), CNAME, TXT, MX records", async () => {
    const r = await change("CREATE", A);
    await r53.send(new GetChangeCommand({ Id: r.ChangeInfo.Id }));
    await change("CREATE", { Name: `www.${domain}`, Type: "CNAME", TTL: 300, ResourceRecords: [{ Value: `api.${domain}` }] });
    await change("CREATE", { Name: domain, Type: "TXT", TTL: 300, ResourceRecords: [{ Value: '"v=spf1 -all"' }] });
    await change("CREATE", { Name: domain, Type: "MX", TTL: 300, ResourceRecords: [{ Value: `10 mail.${domain}` }] });
  });
  await t.step("ListResourceRecordSets shows SOA, NS and our 4 records", async () => {
    const types = (await r53.send(new ListResourceRecordSetsCommand({ HostedZoneId: zoneId }))).ResourceRecordSets.map((r) => r.Type).sort();
    eq(types, ["A", "CNAME", "MX", "NS", "SOA", "TXT"], "record types");
  });
  await t.step("UPSERT changes the A record", async () => {
    await change("UPSERT", { ...A, ResourceRecords: [{ Value: "10.0.0.99" }] });
    const r = (await r53.send(new ListResourceRecordSetsCommand({ HostedZoneId: zoneId }))).ResourceRecordSets.find((x) => x.Type === "A");
    eq(r.ResourceRecords, [{ Value: "10.0.0.99" }], "upserted value");
  });
  await t.step("weighted routing records", async () => {
    for (const [id, w, ip] of [["blue", 90, "10.1.0.1"], ["green", 10, "10.1.0.2"]]) await change("CREATE", { Name: `app.${domain}`, Type: "A", TTL: 60, SetIdentifier: id, Weight: w, ResourceRecords: [{ Value: ip }] });
    const w = (await r53.send(new ListResourceRecordSetsCommand({ HostedZoneId: zoneId }))).ResourceRecordSets.filter((x) => x.Name === `app.${domain}.`);
    eq(w.map((x) => x.Weight).sort((a, b) => a - b), [10, 90], "weights");
  });
  await t.step("health check create/get/delete", async () => {
    const h = await r53.send(new CreateHealthCheckCommand({ CallerReference: `${Date.now()}`, HealthCheckConfig: { Type: "HTTPS", FullyQualifiedDomainName: `api.${domain}`, Port: 443, ResourcePath: "/health", RequestInterval: 30, FailureThreshold: 3 } }));
    eq((await r53.send(new GetHealthCheckCommand({ HealthCheckId: h.HealthCheck.Id }))).HealthCheck.HealthCheckConfig.ResourcePath, "/health", "path");
    await r53.send(new DeleteHealthCheckCommand({ HealthCheckId: h.HealthCheck.Id }));
  });
  await t.step("zone tags", async () => {
    await r53.send(new ChangeTagsForResourceCommand({ ResourceType: "hostedzone", ResourceId: zoneId, AddTags: [{ Key: "app", Value: "openaws" }] }));
    eq((await r53.send(new ListTagsForResourceCommand({ ResourceType: "hostedzone", ResourceId: zoneId }))).ResourceTagSet.Tags, [{ Key: "app", Value: "openaws" }], "tags");
  });
  await t.step("DELETE records so the zone can be removed", async () => {
    const all = (await r53.send(new ListResourceRecordSetsCommand({ HostedZoneId: zoneId }))).ResourceRecordSets.filter((r) => !["SOA", "NS"].includes(r.Type));
    await r53.send(new ChangeResourceRecordSetsCommand({ HostedZoneId: zoneId, ChangeBatch: { Changes: all.map((rr) => ({ Action: "DELETE", ResourceRecordSet: rr })) } }));
    eq((await r53.send(new ListResourceRecordSetsCommand({ HostedZoneId: zoneId }))).ResourceRecordSets.length, 2, "only SOA + NS left");
  });
  await t.finish();
}
