---
title: IAM, KMS, Secrets and SSM
description: Identity, keys, secrets and parameters.
---
# IAM, KMS, Secrets and SSM

## IAM

![IAM](/screenshots/iam.png)

- **Users**, **roles**, **user groups** and **managed policies** each have a tab.
- Attach and detach managed policies, and write inline policies in a JSON editor.
- Create **access keys** for users.
- Deleting a user also removes its dependencies (keys, attached policies, group memberships), so the delete succeeds the first time.

> LocalStack doesn't enforce IAM by default. Set `ENFORCE_IAM=1` on LocalStack to test your policies.

## KMS

- Create **symmetric**, **RSA**, **ECC** and **HMAC** keys.
- Enable and disable keys, manage **aliases**, turn on **rotation**, and **schedule deletion**.
- Use the **encrypt and decrypt playground** to test a key with plain text.

## Secrets Manager

- Create secrets as **key/value pairs** or **plaintext**.
- **Reveal** and edit values. Each edit creates a new version.
- Delete with a recovery window, **restore** within it, or **force delete**.

## SSM Parameter Store

- Browse parameters by **path**, for example `/acme/prod/`.
- Create **String**, **StringList** and **SecureString** parameters.
- View each parameter's **history**.
