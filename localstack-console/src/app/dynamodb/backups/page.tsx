"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, DataTable, PageHeader, StatusText } from "@/components/ui";
import { fmtBytes, fmtDate } from "@/lib/util";

export default function BackupsPage() {
  const aws = useAws();
  const [rows, setRows] = useState<any[]>();
  const [pitr, setPitr] = useState<any[]>();
  const [unsupported, setUnsupported] = useState(false);
  const load = useCallback(async () => {
    aws("dynamodb", "ListBackups", {}).then((d) => setRows(d.BackupSummaries ?? [])).catch((e) => { setRows([]); setUnsupported(/UnknownOperation|NotImplemented/.test(e.name)); });
    const t = await aws("dynamodb", "ListTables", {}).catch(() => ({ TableNames: [] }));
    setPitr(await Promise.all((t.TableNames ?? []).map((n: string) => aws("dynamodb", "DescribeContinuousBackups", { TableName: n }).then((d) => ({ TableName: n, ...d.ContinuousBackupsDescription?.PointInTimeRecoveryDescription })).catch(() => ({ TableName: n })))));
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "DynamoDB", href: "/dynamodb/dashboard" }, { label: "Backups" }]} />
      <PageHeader title="Backups" />
      <DataTable title="Point-in-time recovery" description="Continuous backups per table. Turn PITR on from a table's Backups tab." rows={pitr} rowKey={(r) => r.TableName} selectable="none" onRefresh={load}
        columns={[
          { key: "TableName", header: "Table", render: (r) => <Link className="text-[#0972d3] hover:underline" href={`/dynamodb/${encodeURIComponent(r.TableName)}?tab=backups`}>{r.TableName}</Link> },
          { key: "PointInTimeRecoveryStatus", header: "PITR", render: (r) => r.PointInTimeRecoveryStatus === "ENABLED" ? "On" : "Off" },
          { key: "EarliestRestorableDateTime", header: "Earliest restore", render: (r) => fmtDate(r.EarliestRestorableDateTime) },
          { key: "LatestRestorableDateTime", header: "Latest restore", render: (r) => fmtDate(r.LatestRestorableDateTime) },
        ]} />
      {unsupported && <Alert type="info" title="On-demand backups need LocalStack Pro">LocalStack Community answers CreateBackup and ListBackups with UnknownOperation.</Alert>}
      <DataTable title="On-demand backups" rows={rows} rowKey={(b) => b.BackupArn} selectable="none" onRefresh={load}
        columns={[{ key: "BackupName", header: "Name" }, { key: "TableName", header: "Source table" }, { key: "BackupStatus", header: "Status", render: (b) => <StatusText status={b.BackupStatus} /> }, { key: "BackupCreationDateTime", header: "Created", render: (b) => fmtDate(b.BackupCreationDateTime) }, { key: "BackupSizeBytes", header: "Size", render: (b) => fmtBytes(b.BackupSizeBytes) }]} />
    </div>
  );
}
