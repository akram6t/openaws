"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAws, useAwsQuery } from "@/lib/connection";
import { Breadcrumbs, PageHeader, Spinner } from "@/components/ui";
import { Items } from "@/components/dynamo";
import { cx } from "@/lib/util";

export default function ExplorePage() {
  return <Suspense><Explore /></Suspense>;
}

function Explore() {
  const aws = useAws();
  const router = useRouter();
  const params = useSearchParams();
  const tables = useAwsQuery<string[]>("dynamodb", "ListTables", {}, { select: (d) => d.TableNames ?? [] });
  const [q, setQ] = useState("");
  const table = params.get("table") ?? tables.data?.[0] ?? "";
  const [desc, setDesc] = useState<any>();
  useEffect(() => { setDesc(undefined); if (table) aws("dynamodb", "DescribeTable", { TableName: table }).then((d) => setDesc(d.Table)).catch(() => {}); }, [aws, table]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "DynamoDB", href: "/dynamodb/dashboard" }, { label: "Explore items" }]} />
      <PageHeader title="Explore items" />
      <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="mb-2 text-sm font-bold">Tables ({tables.data?.length ?? 0})</div>
          <input className="mb-2 w-full rounded-md border border-slate-300 px-2 py-1 text-sm" placeholder="Find tables" value={q} onChange={(e) => setQ(e.target.value)} />
          {tables.loading ? <Spinner /> : (
            <div className="max-h-[60vh] space-y-0.5 overflow-auto">
              {(tables.data ?? []).filter((t) => t.toLowerCase().includes(q.toLowerCase())).map((t) => (
                <button key={t} onClick={() => router.replace(`/dynamodb/explore?table=${encodeURIComponent(t)}`)} className={cx("block w-full truncate rounded px-2 py-1 text-left text-sm", t === table ? "bg-[#f2f8fd] font-bold text-[#0972d3]" : "hover:bg-slate-100")}>{t}</button>
              ))}
              {tables.data?.length === 0 && <p className="text-sm text-slate-500">No tables.</p>}
            </div>
          )}
        </div>
        <div>{table && desc ? <Items key={table} table={table} desc={desc} /> : table ? <Spinner /> : null}</div>
      </div>
    </div>
  );
}
