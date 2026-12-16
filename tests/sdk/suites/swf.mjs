import { SWFClient, RegisterDomainCommand, DescribeDomainCommand, RegisterWorkflowTypeCommand, RegisterActivityTypeCommand, StartWorkflowExecutionCommand, PollForDecisionTaskCommand, RespondDecisionTaskCompletedCommand, DescribeWorkflowExecutionCommand, ListOpenWorkflowExecutionsCommand, TerminateWorkflowExecutionCommand, DeprecateDomainCommand } from "@aws-sdk/client-swf";
import { client, name, assert, eq, suite } from "../lib.mjs";

export default async function run() {
  const t = suite("swf", "Amazon SWF");
  const swf = client(SWFClient);
  const domain = name("swf"), wf = { name: "OrderWorkflow", version: "1.0" };
  let runId;
  await t.step(`RegisterDomain ${domain}`, async () => {
    await swf.send(new RegisterDomainCommand({ name: domain, workflowExecutionRetentionPeriodInDays: "1" }));
    t.cleanup("domain", () => swf.send(new DeprecateDomainCommand({ name: domain })));
    eq((await swf.send(new DescribeDomainCommand({ name: domain }))).domainInfo.status, "REGISTERED", "registered");
  }, { critical: true });
  await t.step("RegisterWorkflowType + RegisterActivityType", async () => {
    await swf.send(new RegisterWorkflowTypeCommand({ domain, ...wf, defaultTaskList: { name: "main" }, defaultExecutionStartToCloseTimeout: "600", defaultTaskStartToCloseTimeout: "60", defaultChildPolicy: "TERMINATE" }));
    await swf.send(new RegisterActivityTypeCommand({ domain, name: "Charge", version: "1.0", defaultTaskList: { name: "main" } }));
  }, { critical: true });
  await t.step("StartWorkflowExecution", async () => {
    runId = (await swf.send(new StartWorkflowExecutionCommand({ domain, workflowId: "order-1", workflowType: wf, input: '{"order":1}' }))).runId;
    assert(runId, "run id");
  }, { critical: true });
  await t.step("decider polls the decision task and schedules an activity", async () => {
    const d = await swf.send(new PollForDecisionTaskCommand({ domain, taskList: { name: "main" }, identity: "sdk-decider" }));
    assert(d.taskToken && d.events.some((e) => e.eventType === "WorkflowExecutionStarted"), "decision task");
    await swf.send(new RespondDecisionTaskCompletedCommand({ taskToken: d.taskToken, decisions: [{ decisionType: "ScheduleActivityTask", scheduleActivityTaskDecisionAttributes: { activityType: { name: "Charge", version: "1.0" }, activityId: "charge-1", taskList: { name: "main" }, scheduleToCloseTimeout: "60", scheduleToStartTimeout: "60", startToCloseTimeout: "60", heartbeatTimeout: "60" } }] }));
  });
  await t.step("execution is open and listed", async () => {
    eq((await swf.send(new DescribeWorkflowExecutionCommand({ domain, execution: { workflowId: "order-1", runId } }))).executionInfo.executionStatus, "OPEN", "open");
    assert((await swf.send(new ListOpenWorkflowExecutionsCommand({ domain, startTimeFilter: { oldestDate: new Date(Date.now() - 3600000) } }))).executionInfos.some((e) => e.execution.runId === runId), "listed");
  });
  await t.step("TerminateWorkflowExecution", async () => {
    await swf.send(new TerminateWorkflowExecutionCommand({ domain, workflowId: "order-1", runId, reason: "sdk test" }));
    eq((await swf.send(new DescribeWorkflowExecutionCommand({ domain, execution: { workflowId: "order-1", runId } }))).executionInfo.executionStatus, "CLOSED", "closed");
  });
  await t.finish();
}
