---
title: CloudWatch and Logs
description: Log groups, live tail, metrics and alarms.
---
# CloudWatch and Logs

## CloudWatch Logs

- Create **log groups** and set **retention**.
- Open a group to see its **log streams** and their events.
- Search across streams with **filter patterns** and a time range.
- **Live tail** streams new events as they arrive, which is great while you invoke a Lambda.

Lambda functions log to `/aws/lambda/<function-name>`.

## CloudWatch metrics and alarms

- Browse metrics by namespace and see them as **charts**.
- **Put metric data** to publish custom metrics, for example `Acme/Orders OrdersPlaced`.
- Create and manage **alarms** with a statistic, period, threshold and comparison operator.

```bash
awslocal cloudwatch put-metric-data --namespace Acme/Orders \
  --metric-name OrdersPlaced --value 5 --unit Count
```
