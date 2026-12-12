"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { paginate, useAws } from "@/lib/connection";
import { Breadcrumbs, Button, ConfirmDelete, DataTable, Field, Input, Modal, PageHeader, Select, useToast } from "@/components/ui";
import { fmtBytes, fmtDate } from "@/lib/util";

export default function LogsPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState(false);
  const [name, setName] = useState("");
  const [retention, setRetention] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await paginate(aws, "logs", "DescribeLogGroups", {}, "logGroups", "nextToken", "nextToken")); setError(null); } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "CloudWatch Logs", href: "/logs" }, { label: "Log groups" }]} />
      <PageHeader title="Log groups" />
      <DataTable title="Log groups" rows={rows} loading={loading} error={error} onRefresh={load} rowKey={(g) => g.logGroupName} selectable="multi" selected={sel} onSelect={setSel}
        actions={<>
          <Select className="!w-48" value="" onChange={async (e) => { const days = e.target.value; if (!days) return; for (const g of sel) { try { if (days === "never") await aws("logs", "DeleteRetentionPolicy", { logGroupName: g }); else await aws("logs", "PutRetentionPolicy", { logGroupName: g, retentionInDays: +days }); } catch (er) { toast.error(er); } } load(); }}
            disabled={!sel.length} options={[{ value: "", label: "Set retention…" }, { value: "never", label: "Never expire" }, ...["1", "3", "7", "14", "30", "90", "365"].map((d) => ({ value: d, label: `${d} days` }))]} />
          <Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button>
          <Button variant="primary" onClick={() => setCreate(true)}>Create log group</Button>
        </>}
        columns={[
          { key: "logGroupName", header: "Log group", render: (g) => <Link className="text-[#0972d3] hover:underline" href={`/logs/${encodeURIComponent(g.logGroupName)}`}>{g.logGroupName}</Link> },
          { key: "retentionInDays", header: "Retention", render: (g) => (g.retentionInDays ? `${g.retentionInDays} days` : "Never expire") },
          { key: "storedBytes", header: "Stored bytes", render: (g) => fmtBytes(g.storedBytes) },
          { key: "metricFilterCount", header: "Metric filters" },
          { key: "creationTime", header: "Created", render: (g) => fmtDate(g.creationTime) },
        ]} />
      <Modal open={create} onClose={() => setCreate(false)} title="Create log group" size="sm" footer={<><Button variant="link" onClick={() => setCreate(false)}>Cancel</Button><Button variant="primary" disabled={!name} onClick={async () => {
        try { await aws("logs", "CreateLogGroup", { logGroupName: name }); if (retention) await aws("logs", "PutRetentionPolicy", { logGroupName: name, retentionInDays: +retention }); setCreate(false); setName(""); load(); } catch (e) { toast.error(e); }
      }}>Create</Button></>}>
        <Field label="Log group name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="/my/app" autoFocus /></Field>
        <Field label="Retention (days, optional)"><Input type="number" value={retention} onChange={(e) => setRetention(e.target.value)} /></Field>
      </Modal>
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete log groups" resource={sel.join(", ")} onConfirm={async () => { for (const g of sel) { try { await aws("logs", "DeleteLogGroup", { logGroupName: g }); } catch (e) { toast.error(e); } } setSel([]); load(); }} />
    </div>
  );
}
