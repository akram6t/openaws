---
title: SQS, SNS and EventBridge
description: Queues, topics, subscriptions, event buses and rules.
---
# SQS, SNS and EventBridge

## Amazon SQS

![SQS queues](/screenshots/sqs-queues.png)

- Create **Standard** or **FIFO** queues (FIFO names end in `.fifo`), with content-based deduplication, visibility timeout, retention and delay settings.
- Configure a **dead-letter queue** with a redrive policy and max receive count.
- **Send** messages, including batches and message attributes. **Poll** to receive, then delete individual messages.
- **Purge** a queue, edit attributes, and edit the access policy.

The queue list shows messages available, in flight and delayed for each queue.

## Amazon SNS

- Create topics and **publish** messages with attributes.
- Add **subscriptions**: SQS, Lambda, HTTP or HTTPS, email and more.
- Turn on **raw message delivery** and set **filter policies** per subscription.

A common local pattern is SNS fan-out to several SQS queues. Subscribe each queue to the topic, publish once, and poll each queue to see the copies arrive.

## Amazon EventBridge

- Manage **event buses**.
- Create **rules** with an event pattern or a schedule (`rate(5 minutes)` or `cron(0 2 * * ? *)`).
- Add **targets** such as Lambda, SQS or SNS.
- Use the **Put events** tester to send a test event and check your patterns.
