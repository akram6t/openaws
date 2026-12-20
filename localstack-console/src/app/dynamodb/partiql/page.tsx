"use client";
import { useState } from "react";
import { useAwsQuery } from "@/lib/connection";
import { Breadcrumbs, PageHeader, Select } from "@/components/ui";
import { PartiQL } from "@/components/dynamo";

export default function PartiqlPage() {
  const tables = useAwsQuery<string[]>("dynamodb", "ListTables", {}, { select: (d) => d.TableNames ?? [] });
  const [table, setTable] = useState("");
  const t = table || tables.data?.[0] || "my-table";
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "DynamoDB", href: "/dynamodb/dashboard" }, { label: "PartiQL editor" }]} />
      <PageHeader title="PartiQL editor" description="Run SQL-compatible SELECT, INSERT, UPDATE and DELETE statements against any table." actions={<Select className="!w-64" value={t} onChange={(e) => setTable(e.target.value)} options={tables.data?.length ? tables.data : [t]} />} />
      <PartiQL key={t} table={t} />
    </div>
  );
}
