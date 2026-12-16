---
title: Accounts and regions
description: How LocalStack isolates accounts and regions, and how profiles work.
---
# Accounts and regions

## Profiles

A **profile** is an endpoint, a region, and an access key and secret. Profiles are stored in your browser (`localStorage`), and you manage them on the **Accounts** page. The active profile is shown at the top right.

## How LocalStack picks the account

LocalStack derives the account ID from the **access key ID**:

| Access key | Account ID |
|---|---|
| `test` | `000000000000` (the default) |
| `111111111111` | `111111111111` |
| any 12-digit numeric key | that number, as its own isolated account |
| any other key | `000000000000` |

Each account's resources are fully isolated, so you can model a multi-account setup (dev, staging, prod) on one machine.

## Regions

Resources are also isolated **per region**. If a resource seems to be missing, check the region dropdown in the top bar first. Some create forms, like **Create bucket**, also let you pick a region for that one resource.

## Typical setup

1. Open **Accounts** and add profiles named `dev` (key `111111111111`) and `prod` (key `222222222222`).
2. Switch between them from the account menu.
3. Use the **Resource Explorer** to confirm what exists in each account and region.

## Multiple LocalStack instances

A profile can point at any endpoint, so you can manage several LocalStack containers from one console. Unless `LOCALSTACK_LOCK_ENDPOINT` is set, in which case every profile uses the locked endpoint.
