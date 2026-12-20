"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAws } from "@/lib/connection";
import { Breadcrumbs, Button, Container, DataTable, KeyValue, PageHeader, StatusText } from "@/components/ui";
import { fmtBytes } from "@/lib/util";

export default function DynamoDashboard() {
  const aws = useAws();
  const [tables, setTables] = useState<any[]>();
  const [limits, setLimits] = useState<any>();
  useEffect(() => {
    aws("dynamodb", "DescribeLimits", {}).then(setLimits).catch(() => {});
    aws("dynamodb", "ListTables", {}).then((d) => Promise.all((d.TableNames ?? []).map((n: string) => aws("dynamodb", "DescribeTable", { TableName: n }).then((x) => x.Table).catch(() => ({ TableName: n }))))).then(setTables).catch(() => setTables([]));
  }, [aws]);
  const t = tables ?? [];
  const sum = (f: (x: any) => number) => t.reduce((a, x) => a + (f(x) || 0), 0);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "DynamoDB", href: "/dynamodb/dashboard" }, { label: "Dashboard" }]} />
      <PageHeader title="Dashboard" actions={<Link href="/dynamodb/create"><Button variant="primary">Create table</Button></Link>} />
      <Container title="Resources">
        <KeyValue cols={4} items={[
          { label: "Tables", value: <Link className="text-[#0972d3] underline" href="/dynamodb">{t.length}</Link> },
          { label: "Items (approximate)", value: sum((x) => x.ItemCount) },
          { label: "Storage", value: fmtBytes(sum((x) => x.TableSizeBytes)) },
          { label: "Global secondary indexes", value: sum((x) => x.GlobalSecondaryIndexes?.length) },
          { label: "Streams enabled", value: t.filter((x) => x.StreamSpecification?.StreamEnabled).length },
          { label: "On-demand tables", value: t.filter((x) => (x.BillingModeSummary?.BillingMode ?? "PROVISIONED") === "PAY_PER_REQUEST").length },
          { label: "Account max read capacity", value: limits?.AccountMaxReadCapacityUnits ?? "-" },
          { label: "Account max write capacity", value: limits?.AccountMaxWriteCapacityUnits ?? "-" },
        ]} />
      </Container>
      <DataTable title="Tables by size" rows={[...t].sort((a, b) => (b.TableSizeBytes ?? 0) - (a.TableSizeBytes ?? 0)).slice(0, 10)} rowKey={(x) => x.TableName} selectable="none" loading={!tables}
        columns={[
          { key: "TableName", header: "Name", render: (x) => <Link className="text-[#0972d3] hover:underline" href={`/dynamodb/${encodeURIComponent(x.TableName)}`}>{x.TableName}</Link> },
          { key: "TableStatus", header: "Status", render: (x) => <StatusText status={x.TableStatus} /> },
          { key: "ItemCount", header: "Items" },
          { key: "TableSizeBytes", header: "Size", render: (x) => fmtBytes(x.TableSizeBytes) },
        ]} />
    </div>
  );
}
