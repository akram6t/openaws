---
title: Resource Explorer and System
description: See every resource, and control LocalStack itself.
---
# Resource Explorer and System

## Resource Explorer

The Resource Explorer lists every resource in the current account and region across **22 resource types**: buckets, tables, functions, queues, topics, roles, users, log groups, secrets, parameters, keys, streams, state machines, stacks, REST APIs, instances and more. Filter by type or search by name or ARN.

![Resource Explorer](/screenshots/resources.png)

## LocalStack System

The System page shows the LocalStack **version**, **edition**, per-service **state**, **init hooks** and raw health information.

![LocalStack system](/screenshots/system.png)

- **Restart LocalStack** restarts the runtime.
- **Reset state** wipes resources (Pro).
- Both are disabled when `LOCALSTACK_LOCK_ENDPOINT` is set.
