import { RedshiftClient, CreateClusterCommand, DescribeClustersCommand, ModifyClusterCommand, CreateClusterSnapshotCommand, DescribeClusterSnapshotsCommand, DeleteClusterSnapshotCommand, CreateTagsCommand, DescribeTagsCommand, DeleteClusterCommand, CreateClusterParameterGroupCommand, DeleteClusterParameterGroupCommand } from "@aws-sdk/client-redshift";
import { client, name, assert, eq, suite, session, REGION } from "../lib.mjs";

export default async function run() {
  const t = suite("redshift", "Amazon Redshift (control plane)");
  const rs = client(RedshiftClient);
  const id = name("wh"), pg = name("pg");
  await t.step(`CreateCluster ${id}`, async () => {
    const c = (await rs.send(new CreateClusterCommand({ ClusterIdentifier: id, NodeType: "dc2.large", ClusterType: "single-node", MasterUsername: "admin", MasterUserPassword: "OpenAws12345", DBName: "analytics" }))).Cluster;
    eq(c.DBName, "analytics", "db name");
    t.cleanup("cluster", () => rs.send(new DeleteClusterCommand({ ClusterIdentifier: id, SkipFinalClusterSnapshot: true })));
  }, { critical: true });
  await t.step("DescribeClusters", async () => {
    const c = (await rs.send(new DescribeClustersCommand({ ClusterIdentifier: id }))).Clusters[0];
    eq([c.NodeType, c.MasterUsername], ["dc2.large", "admin"], "cluster");
    assert(c.Endpoint?.Address, "endpoint");
  });
  await t.step("ModifyCluster (multi-node, 2 nodes)", async () => {
    await rs.send(new ModifyClusterCommand({ ClusterIdentifier: id, ClusterType: "multi-node", NumberOfNodes: 2 }));
    eq((await rs.send(new DescribeClustersCommand({ ClusterIdentifier: id }))).Clusters[0].NumberOfNodes, 2, "nodes");
  });
  await t.step("manual snapshot create/describe/delete", async () => {
    const sid = `${id}-snap`;
    await rs.send(new CreateClusterSnapshotCommand({ ClusterIdentifier: id, SnapshotIdentifier: sid }));
    eq((await rs.send(new DescribeClusterSnapshotsCommand({ SnapshotIdentifier: sid }))).Snapshots[0].ClusterIdentifier, id, "snapshot");
    await rs.send(new DeleteClusterSnapshotCommand({ SnapshotIdentifier: sid }));
  });
  await t.step("parameter group", async () => {
    await rs.send(new CreateClusterParameterGroupCommand({ ParameterGroupName: pg, ParameterGroupFamily: "redshift-1.0", Description: "test" }));
    await rs.send(new DeleteClusterParameterGroupCommand({ ParameterGroupName: pg }));
  });
  await t.step("tags", async () => {
    const arn = `arn:aws:redshift:${REGION}:${session.accountId}:cluster:${id}`;
    await rs.send(new CreateTagsCommand({ ResourceName: arn, Tags: [{ Key: "app", Value: "openaws" }] }));
    assert((await rs.send(new DescribeTagsCommand({ ResourceName: arn }))).TaggedResources.some((x) => x.Tag.Key === "app"), "tag");
  });
  await t.finish();
}
