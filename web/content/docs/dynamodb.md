---
title: Amazon DynamoDB
description: Tables, items, queries, PartiQL, GSIs, streams and TTL.
---
# Amazon DynamoDB

![DynamoDB tables](/screenshots/dynamodb-tables.png)

## Create a table

Choose a table name, a **partition key** and an optional **sort key**, then pick on-demand or provisioned capacity. You can add **global secondary indexes** and enable **streams** at creation time.

## Explore items

Open a table and go to **Explore items**.

- **Scan** the whole table, or **Query** with a key condition plus an optional filter expression.
- Page through results with **Previous page** and **Next page**.
- Select items to duplicate or delete them, or click **Create item**.

![DynamoDB item explorer](/screenshots/dynamodb-items.png)

## Edit items

The item editor accepts **plain JSON** or **DynamoDB JSON**. Plain JSON is converted automatically:

```json
{ "userId": "u-001", "name": "Akram", "credits": 120 }
```

becomes

```json
{ "userId": { "S": "u-001" }, "name": { "S": "Akram" }, "credits": { "N": "120" } }
```

## PartiQL editor

Run SQL-compatible statements against your tables:

```sql
SELECT * FROM "Users" WHERE plan = 'pro'
```

## Other tabs

| Tab | What you manage |
|---|---|
| Overview | Keys, capacity, item count, size, ARN |
| Indexes | Global secondary indexes |
| Additional settings | Time to Live (TTL), DynamoDB Streams |
