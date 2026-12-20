"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { paginate, useAws } from "@/lib/connection";
import { Breadcrumbs, Button, DataTable, PageHeader, StatusText, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

const fnName = (arn: string) => arn?.split(":function:")[1]?.split(":")[0] ?? arn;
const sourceLabel = (arn: string) => {
  const [, , svc, , , rest] = (arn ?? "").split(":");
  return `${svc === "sqs" ? "SQS" : svc === "kinesis" ? "Kinesis" : svc === "dynamodb" ? "DynamoDB" : svc}: ${rest?.split("/").slice(-3).join("/") ?? arn}`;
};

export default function EventSourceMappingsPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const load = useCallback(() => paginate(aws, "lambda", "ListEventSourceMappings", {}, "EventSourceMappings", "Marker", "NextMarker").then((r) => { setRows(r); setError(null); }).catch(setError), [aws]);
  useEffect(() => { load(); }, [load]);
  const cur = rows?.find((r) => r.UUID === sel[0]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Lambda", href: "/lambda/dashboard" }, { label: "Event source mappings" }]} />
      <PageHeader title="Event source mappings" description="Lambda reads from these queues and streams and invokes the function with batches of records." />
      <DataTable title="Event source mappings" rows={rows} error={error} loading={!rows && !error} onRefresh={load} rowKey={(r) => r.UUID} selected={sel} onSelect={setSel}
        actions={<>
          <Button disabled={!cur} onClick={async () => { try { await aws("lambda", "UpdateEventSourceMapping", { UUID: cur.UUID, Enabled: cur.State !== "Enabled" }); toast.success(cur.State === "Enabled" ? "Disabling" : "Enabling"); load(); } catch (e) { toast.error(e); } }}>{cur?.State === "Enabled" ? "Disable" : "Enable"}</Button>
          <Button disabled={!cur} onClick={async () => { try { await aws("lambda", "DeleteEventSourceMapping", { UUID: cur.UUID }); toast.success("Deleted"); setSel([]); load(); } catch (e) { toast.error(e); } }}>Delete</Button>
        </>}
        columns={[
          { key: "FunctionArn", header: "Function", render: (r) => <Link className="text-[#0972d3] hover:underline" href={`/lambda/${encodeURIComponent(fnName(r.FunctionArn))}?tab=config&section=triggers`}>{fnName(r.FunctionArn)}</Link> },
          { key: "EventSourceArn", header: "Event source", render: (r) => sourceLabel(r.EventSourceArn) },
          { key: "State", header: "State", render: (r) => <StatusText status={r.State} /> },
          { key: "BatchSize", header: "Batch size" },
          { key: "StartingPosition", header: "Starting position", render: (r) => r.StartingPosition ?? "-" },
          { key: "LastModified", header: "Last modified", render: (r) => fmtDate(r.LastModified) },
          { key: "UUID", header: "UUID" },
        ]} />
    </div>
  );
}
