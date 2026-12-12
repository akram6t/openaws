"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { SERVICE_MAP, GenericList } from "@/lib/services";
import { useAwsQuery, useLocalStack } from "@/lib/connection";
import { Alert, Badge, Breadcrumbs, Button, Container, DataTable, JsonView, Modal, PageHeader } from "@/components/ui";
import { ServiceIcon } from "@/components/ServiceIcon";
import { get } from "@/lib/util";
import { useState } from "react";

export default function GenericServicePage() {
  const { id } = useParams<{ id: string }>();
  const svc = SERVICE_MAP[id];
  const health = useLocalStack("health");
  if (!svc) return <Alert type="error" title="Unknown service">{id}</Alert>;
  const state = health.data?.services?.[svc.healthKey];
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Console Home", href: "/" }, { label: svc.name }]} />
      <PageHeader
        title={<span className="flex items-center gap-3"><ServiceIcon id={svc.id} size={36} />{svc.name}{state && <Badge tone={state === "running" ? "green" : "blue"}>{state}</Badge>}</span>}
        description={svc.description}
        actions={<Link href={`/explorer?service=${svc.id}`}><Button variant="primary">Open in API Explorer</Button></Link>}
      />
      {(svc.lists ?? []).map((l) => <GenericListView key={l.op} service={svc.id} list={l} />)}
      {!svc.lists?.length && <Alert type="info">This service has no list views. Use the API Explorer to call any of its operations.</Alert>}
    </div>
  );
}

function GenericListView({ service, list }: { service: string; list: GenericList }) {
  const q = useAwsQuery(service, list.op, list.input ?? {});
  const [detail, setDetail] = useState<unknown>(null);
  const rows: unknown[] = q.data ? (list.items === "$root" ? [q.data] : get(q.data, list.items) ?? []) : undefined as never;
  return (
    <>
      <DataTable
        title={list.title}
        description={<span className="font-mono">{service}:{list.op}</span>}
        rows={rows}
        rowKey={(r) => JSON.stringify(r)}
        loading={q.loading}
        error={q.error}
        onRefresh={q.refresh}
        selectable="none"
        columns={[
          ...list.columns.map((c) => ({ key: c.key, header: c.label })),
          { key: "_json", header: "", render: (r: unknown) => <Button variant="link" onClick={() => setDetail(r)}>View JSON</Button> },
        ]}
      />
      <Modal open={detail != null} onClose={() => setDetail(null)} title="Resource details" size="lg"><JsonView value={detail} /></Modal>
      {q.error && <Container title="Hint"><p className="text-sm text-slate-600">Some services are only partially emulated in LocalStack Community, or need LocalStack Pro.</p></Container>}
    </>
  );
}
