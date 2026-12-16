import {
  SchedulerClient, CreateScheduleGroupCommand, GetScheduleGroupCommand, CreateScheduleCommand, GetScheduleCommand, UpdateScheduleCommand,
  ListSchedulesCommand, DeleteScheduleCommand, DeleteScheduleGroupCommand, TagResourceCommand, ListTagsForResourceCommand,
} from "@aws-sdk/client-scheduler";
import { IAMClient, CreateRoleCommand, DeleteRoleCommand } from "@aws-sdk/client-iam";
import { SQSClient, CreateQueueCommand, GetQueueAttributesCommand, DeleteQueueCommand } from "@aws-sdk/client-sqs";
import { client, name, eq, assert, suite } from "../lib.mjs";

export default async function run() {
  const t = suite("scheduler", "EventBridge Scheduler");
  const sch = client(SchedulerClient);
  const group = name("jobs"), sname = name("nightly");
  let groupArn, roleArn, qArn;

  await t.step("schedule group + role + target queue", async () => {
    groupArn = (await sch.send(new CreateScheduleGroupCommand({ Name: group, Tags: [{ Key: "app", Value: "openaws" }] }))).ScheduleGroupArn;
    t.cleanup("group", () => sch.send(new DeleteScheduleGroupCommand({ Name: group })));
    eq((await sch.send(new GetScheduleGroupCommand({ Name: group }))).State, "ACTIVE", "group active");
    const iam = client(IAMClient), rn = name("scheduler-role");
    roleArn = (await iam.send(new CreateRoleCommand({ RoleName: rn, AssumeRolePolicyDocument: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "scheduler.amazonaws.com" }, Action: "sts:AssumeRole" }] }) }))).Role.Arn;
    t.cleanup("role", () => iam.send(new DeleteRoleCommand({ RoleName: rn })));
    const sqs = client(SQSClient);
    const u = (await sqs.send(new CreateQueueCommand({ QueueName: name("sched-target") }))).QueueUrl;
    t.cleanup("queue", () => sqs.send(new DeleteQueueCommand({ QueueUrl: u })));
    qArn = (await sqs.send(new GetQueueAttributesCommand({ QueueUrl: u, AttributeNames: ["QueueArn"] }))).Attributes.QueueArn;
  }, { critical: true });
  await t.step("CreateSchedule (cron, timezone, flexible window)", async () => {
    await sch.send(new CreateScheduleCommand({ Name: sname, GroupName: group, ScheduleExpression: "cron(30 2 * * ? *)", ScheduleExpressionTimezone: "Asia/Kolkata", FlexibleTimeWindow: { Mode: "FLEXIBLE", MaximumWindowInMinutes: 15 }, Target: { Arn: qArn, RoleArn: roleArn, Input: JSON.stringify({ job: "report" }) }, Description: "nightly report" }));
    t.cleanup("schedule", () => sch.send(new DeleteScheduleCommand({ Name: sname, GroupName: group })));
  }, { critical: true });
  await t.step("GetSchedule", async () => {
    const r = await sch.send(new GetScheduleCommand({ Name: sname, GroupName: group }));
    eq(r.ScheduleExpressionTimezone, "Asia/Kolkata", "timezone");
    eq(r.Target.Arn, qArn, "target");
  });
  await t.step("UpdateSchedule (disable, rate)", async () => {
    await sch.send(new UpdateScheduleCommand({ Name: sname, GroupName: group, ScheduleExpression: "rate(5 minutes)", State: "DISABLED", FlexibleTimeWindow: { Mode: "OFF" }, Target: { Arn: qArn, RoleArn: roleArn } }));
    const r = await sch.send(new GetScheduleCommand({ Name: sname, GroupName: group }));
    eq([r.State, r.ScheduleExpression], ["DISABLED", "rate(5 minutes)"], "updated");
  });
  await t.step("ListSchedules by group", async () => {
    assert((await sch.send(new ListSchedulesCommand({ GroupName: group }))).Schedules.some((s) => s.Name === sname), "listed");
  });
  await t.step("group tags", async () => {
    await sch.send(new TagResourceCommand({ ResourceArn: groupArn, Tags: [{ Key: "env", Value: "test" }] }));
    eq((await sch.send(new ListTagsForResourceCommand({ ResourceArn: groupArn }))).Tags.map((x) => x.Key).sort(), ["app", "env"], "tags");
  });
  await t.finish();
}
