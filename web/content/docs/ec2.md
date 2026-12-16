---
title: Amazon EC2
description: Launch instances with the AWS-style wizard and manage networking.
---
# Amazon EC2

The EC2 console uses the AWS left navigation: **Instances**, **Images** (AMIs), **Elastic Block Store** (Volumes), **Network & Security** (Security Groups, Key Pairs) and **Virtual private cloud** (VPCs, Subnets).

![EC2 instances](/screenshots/ec2-instances.png)

> In LocalStack Community, EC2 is mocked: the API behaves like EC2 and instances get IDs, IPs and states, but no real VMs run.

## Launch an instance

Click **Launch instances** to open the wizard at `/ec2/launch`.

![Launch an instance](/screenshots/ec2-launch.png)

1. **Name and tags**: give the instance a name, and add more tags if you need them.
2. **Application and OS Images (AMI)**: pick a Quick Start tile (Amazon Linux, macOS, Ubuntu, Windows, Red Hat, SUSE, Debian) or search the catalog.
3. **Instance type**: for example `t3.micro` or `m5.large`.
4. **Key pair**: choose an existing key pair or create one inline.
5. **Network settings**: VPC, subnet, auto-assign public IP, and an existing or new security group.
6. **Configure storage**: root volume size and type.
7. **Advanced details**: user data and more.
8. Check the **Summary** panel, set the number of instances, and click **Launch instance**.

## Manage instances

Select instances to **Start**, **Stop**, **Reboot** or **Terminate**. The table shows the instance ID, state, type, AMI, Availability Zone, and public and private IPs. Click an instance ID for details, including its security groups, network interfaces and tags.

## Other tabs

| Tab | What you can do |
|---|---|
| AMIs | Browse images available in the region |
| VPCs and Subnets | Create VPCs and subnets |
| Security groups | Create groups and add inbound rules |
| Key pairs | Create (download the private key once) and delete |
| Volumes | Create EBS volumes and see their state |
