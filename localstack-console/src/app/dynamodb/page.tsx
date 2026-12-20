"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAws } from "@/lib/connection";
import { ActionsMenu, Breadcrumbs, Button, ConfirmDelete, DataTable, PageHeader, StatusText, useToast } from "@/components/ui";
import { fmtBytes } from "@/lib/util";

export default function DynamoPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const router = useRouter();
  const [del, setDel] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const names: string[] = [];
      let start: string | undefined;
      do {
        const d = await aws("dynamodb", "ListTables", { ExclusiveStartTableName: start });
        names.push(...(d.TableNames ?? []));
        start = d.LastEvaluatedTableName;
      } while (start);
      const tables = await Promise.all(names.map((n) => aws("dynamodb", "DescribeTable", { TableName: n }).then((d) => d.Table).catch(() => ({ TableName: n }))));
      setRows(tables);
      setError(null);
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);

  const keyOf = (t: any, type: string) => t.KeySchema?.find((k: any) => k.KeyType === type);
  const attrType = (t: any, name?: string) => t.AttributeDefinitions?.find((a: any) => a.AttributeName === name)?.AttributeType;

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "DynamoDB", href: "/dynamodb/dashboard" }, { label: "Tables" }]} />
      <PageHeader title="Tables" description="Fully managed NoSQL tables, emulated by LocalStack." />
      <DataTable
        title="Tables"
        rows={rows}
        loading={loading}
        error={error}
        onRefresh={load}
        rowKey={(t) => t.TableName}
        selectable="multi"
        selected={sel}
        onSelect={setSel}
        actions={<>
          <ActionsMenu disabled={!sel.length} items={[
            { label: "Explore items", disabled: sel.length !== 1, onClick: () => router.push(`/dynamodb/${encodeURIComponent(sel[0])}?tab=items`) },
            { label: "Update settings", disabled: sel.length !== 1, onClick: () => router.push(`/dynamodb/${encodeURIComponent(sel[0])}?tab=settings`) },
            { label: "Delete", danger: true, onClick: () => setDel(true) },
          ]} />
          <Button variant="primary" onClick={() => router.push("/dynamodb/create")}>Create table</Button>
        </>}
        emptyAction={<Button onClick={() => router.push("/dynamodb/create")}>Create table</Button>}
        columns={[
          { key: "TableName", header: "Name", render: (t) => <Link className="text-[#0972d3] hover:underline" href={`/dynamodb/${encodeURIComponent(t.TableName)}`}>{t.TableName}</Link> },
          { key: "TableStatus", header: "Status", render: (t) => <StatusText status={t.TableStatus} /> },
          { key: "pk", header: "Partition key", render: (t) => { const k = keyOf(t, "HASH"); return k ? `${k.AttributeName} (${attrType(t, k.AttributeName)})` : "-"; } },
          { key: "sk", header: "Sort key", render: (t) => { const k = keyOf(t, "RANGE"); return k ? `${k.AttributeName} (${attrType(t, k.AttributeName)})` : "-"; } },
          { key: "idx", header: "Indexes", render: (t) => (t.GlobalSecondaryIndexes?.length ?? 0) + (t.LocalSecondaryIndexes?.length ?? 0) },
          { key: "ItemCount", header: "Items" },
          { key: "TableSizeBytes", header: "Size", render: (t) => fmtBytes(t.TableSizeBytes) },
          { key: "mode", header: "Read/write capacity mode", render: (t) => (t.BillingModeSummary?.BillingMode ?? (t.ProvisionedThroughput?.ReadCapacityUnits ? "PROVISIONED" : "PAY_PER_REQUEST")) === "PAY_PER_REQUEST" ? "On-demand" : `Provisioned (${t.ProvisionedThroughput?.ReadCapacityUnits}/${t.ProvisionedThroughput?.WriteCapacityUnits})` },
          { key: "DeletionProtectionEnabled", header: "Deletion protection", render: (t) => (t.DeletionProtectionEnabled ? "On" : "Off") },
          { key: "TableClass", header: "Table class", render: (t) => (t.TableClassSummary?.TableClass === "STANDARD_INFREQUENT_ACCESS" ? "Standard-IA" : "Standard") },
        ]}
      />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${sel.length} table(s)`} resource={sel.join(", ")} word="confirm" onConfirm={async () => {
        for (const t of sel) { try { await aws("dynamodb", "DeleteTable", { TableName: t }); } catch (e) { toast.error(e); } }
        toast.success("Tables deleted"); setSel([]); load();
      }} />
    </div>
  );
}
