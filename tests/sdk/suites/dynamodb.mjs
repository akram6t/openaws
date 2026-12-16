import {
  DynamoDBClient, CreateTableCommand, DescribeTableCommand, waitUntilTableExists, UpdateTimeToLiveCommand, DescribeTimeToLiveCommand,
  ListTablesCommand, TagResourceCommand, ListTagsOfResourceCommand, DeleteTableCommand, UpdateTableCommand, UpdateContinuousBackupsCommand,
  DescribeContinuousBackupsCommand, CreateBackupCommand, ListBackupsCommand, DeleteBackupCommand, ExecuteStatementCommand,
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient, PutCommand, GetCommand, UpdateCommand, QueryCommand, ScanCommand, BatchWriteCommand, BatchGetCommand,
  TransactWriteCommand, DeleteCommand,
} from "@aws-sdk/lib-dynamodb";
import { DynamoDBStreamsClient, ListStreamsCommand, DescribeStreamCommand, GetShardIteratorCommand, GetRecordsCommand } from "@aws-sdk/client-dynamodb-streams";
import { client, name, assert, eq, suite, rejects, waitFor, Skip } from "../lib.mjs";

export default async function run() {
  const t = suite("dynamodb", "Amazon DynamoDB + Streams");
  const ddb = client(DynamoDBClient);
  const doc = DynamoDBDocumentClient.from(ddb, { marshallOptions: { removeUndefinedValues: true } });
  const streams = client(DynamoDBStreamsClient);
  const table = name("orders");
  let tableArn, streamArn;

  await t.step(`CreateTable ${table} (composite key, GSI, LSI, streams)`, async () => {
    await ddb.send(new CreateTableCommand({
      TableName: table, BillingMode: "PAY_PER_REQUEST",
      AttributeDefinitions: [
        { AttributeName: "pk", AttributeType: "S" }, { AttributeName: "sk", AttributeType: "S" },
        { AttributeName: "status", AttributeType: "S" }, { AttributeName: "amount", AttributeType: "N" },
      ],
      KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }, { AttributeName: "sk", KeyType: "RANGE" }],
      GlobalSecondaryIndexes: [{ IndexName: "by-status", KeySchema: [{ AttributeName: "status", KeyType: "HASH" }, { AttributeName: "amount", KeyType: "RANGE" }], Projection: { ProjectionType: "ALL" } }],
      LocalSecondaryIndexes: [{ IndexName: "by-amount", KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }, { AttributeName: "amount", KeyType: "RANGE" }], Projection: { ProjectionType: "KEYS_ONLY" } }],
      StreamSpecification: { StreamEnabled: true, StreamViewType: "NEW_AND_OLD_IMAGES" },
      Tags: [{ Key: "app", Value: "openaws" }],
    }));
    await waitUntilTableExists({ client: ddb, maxWaitTime: 60, minDelay: 1, maxDelay: 3 }, { TableName: table });
  }, { critical: true });
  t.cleanup("table", () => ddb.send(new DeleteTableCommand({ TableName: table })));
  await t.step("DescribeTable (status, indexes, stream ARN)", async () => {
    const { Table } = await ddb.send(new DescribeTableCommand({ TableName: table }));
    eq(Table.TableStatus, "ACTIVE", "status");
    eq(Table.GlobalSecondaryIndexes[0].IndexName, "by-status", "gsi");
    eq(Table.LocalSecondaryIndexes[0].IndexName, "by-amount", "lsi");
    assert(Table.LatestStreamArn, "stream arn");
    tableArn = Table.TableArn; streamArn = Table.LatestStreamArn;
  });
  await t.step("stream is readable before writing (LocalStack backs streams with Kinesis, created async)", async () => {
    await waitFor(async () => {
      const d = await streams.send(new DescribeStreamCommand({ StreamArn: streamArn }));
      const sh = d.StreamDescription.Shards[0];
      if (!sh) return false;
      await streams.send(new GetShardIteratorCommand({ StreamArn: streamArn, ShardId: sh.ShardId, ShardIteratorType: "LATEST" }));
      return true;
    }, { timeout: 20000, what: "stream shard" });
    await new Promise((r) => setTimeout(r, 1500));
  });
  await t.step("ListTables includes the table", async () => {
    const r = await ddb.send(new ListTablesCommand({}));
    assert(r.TableNames.includes(table), "listed");
  });
  await t.step("PutItem (document client, nested map + list + set)", () =>
    doc.send(new PutCommand({ TableName: table, Item: { pk: "CUST#1", sk: "ORDER#001", status: "NEW", amount: 250, lineItems: [{ sku: "A1", qty: 2 }], tags: new Set(["gift", "prime"]), meta: { source: "web" } } })));
  await t.step("conditional PutItem fails when item exists", () =>
    rejects(doc.send(new PutCommand({ TableName: table, Item: { pk: "CUST#1", sk: "ORDER#001", status: "X", amount: 1 }, ConditionExpression: "attribute_not_exists(pk)" })), "ConditionalCheckFailedException", "condition"));
  await t.step("GetItem with projection", async () => {
    const r = await doc.send(new GetCommand({ TableName: table, Key: { pk: "CUST#1", sk: "ORDER#001" }, ProjectionExpression: "#s, amount, meta.#src", ExpressionAttributeNames: { "#s": "status", "#src": "source" }, ConsistentRead: true }));
    eq(r.Item, { status: "NEW", amount: 250, meta: { source: "web" } }, "projected item");
  });
  await t.step("UpdateItem: SET, ADD, list_append, REMOVE, return values", async () => {
    const r = await doc.send(new UpdateCommand({
      TableName: table, Key: { pk: "CUST#1", sk: "ORDER#001" },
      UpdateExpression: "SET #s = :s, lineItems = list_append(lineItems, :i) ADD amount :inc REMOVE meta",
      ConditionExpression: "#s = :old", ExpressionAttributeNames: { "#s": "status" },
      ExpressionAttributeValues: { ":s": "PAID", ":old": "NEW", ":i": [{ sku: "B2", qty: 1 }], ":inc": 50 }, ReturnValues: "ALL_NEW",
    }));
    eq(r.Attributes.status, "PAID", "status updated");
    eq(r.Attributes.amount, 300, "amount incremented");
    eq(r.Attributes.lineItems.length, 2, "list appended");
    assert(!("meta" in r.Attributes), "meta removed");
  });
  await t.step("BatchWriteItem (24 items)", async () => {
    const lineItems = Array.from({ length: 24 }, (_, i) => ({ PutRequest: { Item: { pk: `CUST#${(i % 3) + 2}`, sk: `ORDER#${String(i).padStart(3, "0")}`, status: i % 2 ? "PAID" : "NEW", amount: i * 10 } } }));
    for (let i = 0; i < lineItems.length; i += 25) await doc.send(new BatchWriteCommand({ RequestItems: { [table]: lineItems.slice(i, i + 25) } }));
  });
  await t.step("Query by partition key + begins_with + filter", async () => {
    const r = await doc.send(new QueryCommand({ TableName: table, KeyConditionExpression: "pk = :p AND begins_with(sk, :o)", FilterExpression: "amount >= :min", ExpressionAttributeValues: { ":p": "CUST#2", ":o": "ORDER#", ":min": 60 } }));
    assert(r.Count > 0 && r.Items.every((i) => i.amount >= 60 && i.pk === "CUST#2"), "filtered query");
  });
  await t.step("Query GSI descending with Limit + pagination", async () => {
    const q = { TableName: table, IndexName: "by-status", KeyConditionExpression: "#s = :s", ExpressionAttributeNames: { "#s": "status" }, ExpressionAttributeValues: { ":s": "PAID" }, ScanIndexForward: false, Limit: 5 };
    const p1 = await doc.send(new QueryCommand(q));
    eq(p1.Items.length, 5, "page size");
    assert(p1.Items[0].amount >= p1.Items[4].amount, "descending");
    assert(p1.LastEvaluatedKey, "has next page");
    const p2 = await doc.send(new QueryCommand({ ...q, ExclusiveStartKey: p1.LastEvaluatedKey }));
    assert(p2.Items.length > 0, "second page");
  });
  await t.step("Query LSI", async () => {
    const r = await doc.send(new QueryCommand({ TableName: table, IndexName: "by-amount", KeyConditionExpression: "pk = :p AND amount BETWEEN :a AND :b", ExpressionAttributeValues: { ":p": "CUST#3", ":a": 0, ":b": 100 } }));
    assert(r.Count > 0, "lsi results");
  });
  await t.step("Scan with Select COUNT", async () => {
    const r = await doc.send(new ScanCommand({ TableName: table, Select: "COUNT" }));
    eq(r.Count, 25, "item count");
  });
  await t.step("BatchGetItem", async () => {
    const r = await doc.send(new BatchGetCommand({ RequestItems: { [table]: { Keys: [{ pk: "CUST#1", sk: "ORDER#001" }, { pk: "CUST#2", sk: "ORDER#000" }] } } }));
    eq(r.Responses[table].length, 2, "batch get count");
  });
  await t.step("TransactWriteItems (all-or-nothing)", async () => {
    await doc.send(new TransactWriteCommand({ TransactItems: [
      { Put: { TableName: table, Item: { pk: "CUST#9", sk: "ORDER#900", status: "NEW", amount: 1 } } },
      { Update: { TableName: table, Key: { pk: "CUST#1", sk: "ORDER#001" }, UpdateExpression: "SET #s = :s", ExpressionAttributeNames: { "#s": "status" }, ExpressionAttributeValues: { ":s": "SHIPPED" } } },
    ] }));
    const err = await rejects(doc.send(new TransactWriteCommand({ TransactItems: [
      { Put: { TableName: table, Item: { pk: "CUST#9", sk: "ORDER#901", status: "NEW", amount: 1 } } },
      { ConditionCheck: { TableName: table, Key: { pk: "CUST#1", sk: "ORDER#001" }, ConditionExpression: "#s = :s", ExpressionAttributeNames: { "#s": "status" }, ExpressionAttributeValues: { ":s": "NEW" } } },
    ] })), "TransactionCanceledException", "cancelled transaction");
    assert(err, "rejected");
    const r = await doc.send(new GetCommand({ TableName: table, Key: { pk: "CUST#9", sk: "ORDER#901" } }));
    assert(!r.Item, "rolled back");
  });
  await t.step("PartiQL ExecuteStatement", async () => {
    const r = await ddb.send(new ExecuteStatementCommand({ Statement: `SELECT * FROM "${table}" WHERE pk = ?`, Parameters: [{ S: "CUST#9" }] }));
    eq(r.Items.length, 1, "partiql row");
  });
  await t.step("DeleteItem with ReturnValues", async () => {
    const r = await doc.send(new DeleteCommand({ TableName: table, Key: { pk: "CUST#9", sk: "ORDER#900" }, ReturnValues: "ALL_OLD" }));
    eq(r.Attributes.sk, "ORDER#900", "old item returned");
  });
  await t.step("TTL enable + describe", async () => {
    await ddb.send(new UpdateTimeToLiveCommand({ TableName: table, TimeToLiveSpecification: { Enabled: true, AttributeName: "expiresAt" } }));
    const r = await ddb.send(new DescribeTimeToLiveCommand({ TableName: table }));
    eq(r.TimeToLiveDescription.AttributeName, "expiresAt", "ttl attribute");
  });
  await t.step("tags", async () => {
    await ddb.send(new TagResourceCommand({ ResourceArn: tableArn, Tags: [{ Key: "env", Value: "test" }] }));
    const r = await ddb.send(new ListTagsOfResourceCommand({ ResourceArn: tableArn }));
    assert(r.Tags.some((x) => x.Key === "env"), "tag present");
  });
  await t.step("point-in-time recovery", async () => {
    await ddb.send(new UpdateContinuousBackupsCommand({ TableName: table, PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true } }));
    const r = await ddb.send(new DescribeContinuousBackupsCommand({ TableName: table }));
    eq(r.ContinuousBackupsDescription.PointInTimeRecoveryDescription.PointInTimeRecoveryStatus, "ENABLED", "pitr");
  });
  await t.step("on-demand backup create/list/delete", async () => {
    let b;
    try { b = await ddb.send(new CreateBackupCommand({ TableName: table, BackupName: "nightly" })); }
    catch (e) { if (/UnknownOperation|NotImplemented/.test(e.name)) throw new Skip("on-demand backups are not in LocalStack Community"); throw e; }
    const l = await ddb.send(new ListBackupsCommand({ TableName: table }));
    assert(l.BackupSummaries.some((x) => x.BackupArn === b.BackupDetails.BackupArn), "backup listed");
    await ddb.send(new DeleteBackupCommand({ BackupArn: b.BackupDetails.BackupArn }));
  });
  await t.step("UpdateTable: switch to provisioned capacity", async () => {
    await ddb.send(new UpdateTableCommand({ TableName: table, BillingMode: "PROVISIONED", ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 },
      GlobalSecondaryIndexUpdates: [{ Update: { IndexName: "by-status", ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 } } }] }));
    const { Table } = await waitFor(async () => { const d = await ddb.send(new DescribeTableCommand({ TableName: table })); return d.Table.TableStatus === "ACTIVE" && d; }, { what: "table active" });
    eq(Table.ProvisionedThroughput.ReadCapacityUnits, 5, "rcu");
  });
  await t.step("DynamoDB Streams: list, describe, read change records", async () => {
    const l = await streams.send(new ListStreamsCommand({ TableName: table }));
    assert(l.Streams.some((s) => s.StreamArn === streamArn), "stream listed");
    const records = await waitFor(async () => {
      const d = await streams.send(new DescribeStreamCommand({ StreamArn: streamArn }));
      const all = [];
      for (const shard of d.StreamDescription.Shards) {
        let it = (await streams.send(new GetShardIteratorCommand({ StreamArn: streamArn, ShardId: shard.ShardId, ShardIteratorType: "TRIM_HORIZON" }))).ShardIterator;
        for (let i = 0; it && i < 5; i++) {
          const r = await streams.send(new GetRecordsCommand({ ShardIterator: it, Limit: 1000 }));
          all.push(...r.Records);
          if (!r.Records.length) break;
          it = r.NextShardIterator;
        }
      }
      return all.some((r) => r.eventName === "MODIFY") && all;
    }, { timeout: 20000, what: "stream records" });
    const recs = { Records: records };
    const names = new Set(recs.Records.map((r) => r.eventName));
    assert(names.has("INSERT") && names.has("MODIFY"), `INSERT and MODIFY records, got ${[...names]}`);
    const mod = recs.Records.find((r) => r.eventName === "MODIFY");
    assert(mod.dynamodb.OldImage && mod.dynamodb.NewImage, "old and new images");
  });
  await t.finish();
}
