"use client";
import { useState } from "react";
import { useConnection, useLocalStack } from "@/lib/connection";
import { SERVICES, serviceHref } from "@/lib/services";
import { Alert, Badge, Button, Container, DataTable, JsonView, KeyValue, PageHeader, Tabs, useToast } from "@/components/ui";
import Link from "next/link";

export default function SystemPage() {
  const { headers } = useConnection();
  const toast = useToast();
  const health = useLocalStack("health", 10000);
  const info = useLocalStack("info");
  const init = useLocalStack("init");
  const [tab, setTab] = useState("services");
  const [busy, setBusy] = useState<string | null>(null);

  const action = async (body: Record<string, string>, label: string) => {
    setBusy(label);
    try {
      const r = await fetch("/api/localstack", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message ?? `HTTP ${r.status}: ${b.data ?? ""}`);
      toast.success(`${label}: done`);
      setTimeout(health.refresh, 2000);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  };

  const rows = Object.entries((health.data?.services ?? {}) as Record<string, string>).map(([name, state]) => ({ name, state, def: SERVICES.find((s) => s.healthKey === name) }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="LocalStack system"
        description="Runtime health, version info, init hooks and lifecycle control."
        actions={
          <>
            <Button onClick={() => action({ action: "reset" }, "Reset all state")} loading={busy === "Reset all state"}>Reset state (Pro)</Button>
            <Button variant="danger" onClick={() => confirm("Restart LocalStack? All in-memory state will be lost unless PERSISTENCE=1.") && action({ action: "restart" }, "Restart")} loading={busy === "Restart"}>Restart LocalStack</Button>
          </>
        }
      />
      {health.error && (
        <Alert type="error" title="Unreachable">
          <div>{health.error}</div>
          <div className="mt-1 text-xs">Run <code>docker compose ps</code> and <code>docker logs localstack</code>. If LocalStack exited with code 55, you are on an image that needs <code>LOCALSTACK_AUTH_TOKEN</code>: use the default <code>localstack/localstack:4.14.0</code> image or set a token.</div>
        </Alert>
      )}
      <Container title="Runtime">
        <KeyValue
          cols={4}
          items={[
            { label: "Version", value: health.data?.version },
            { label: "Edition", value: <Badge tone="blue">{health.data?.edition ?? "community"}</Badge> },
            { label: "Session ID", value: info.data?.session_id },
            { label: "Machine ID", value: info.data?.machine_id },
            { label: "Uptime (s)", value: info.data?.uptime },
            { label: "Docker", value: info.data?.is_docker ? "Yes" : info.data ? "No" : "-" },
            { label: "Server time", value: info.data?.server_time_utc },
            { label: "System", value: info.data?.system },
          ]}
        />
      </Container>
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "services", label: "Services" }, { id: "init", label: "Init hooks" }, { id: "raw", label: "Raw health / info" }]} />
      {tab === "services" && (
        <DataTable
          title="Services"
          rows={rows}
          rowKey={(r) => r.name}
          selectable="none"
          loading={health.loading}
          onRefresh={health.refresh}
          columns={[
            { key: "name", header: "Service", render: (r) => (r.def ? <Link className="text-[#0972d3] hover:underline" href={serviceHref(r.def)}>{r.name}</Link> : r.name) },
            { key: "full", header: "Name", render: (r) => r.def?.name ?? "-" },
            { key: "state", header: "State", render: (r) => <Badge tone={r.state === "running" ? "green" : r.state === "available" ? "blue" : r.state === "error" ? "red" : "gray"}>{r.state}</Badge> },
            { key: "console", header: "Console", render: (r) => (r.def ? (r.def.console ? "Dedicated" : "Generic + Explorer") : "API Explorer") },
          ]}
        />
      )}
      {tab === "init" && <Container title="Init scripts (/etc/localstack/init)"><JsonView value={init.data ?? init.error ?? "Loading…"} /></Container>}
      {tab === "raw" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Container title="/_localstack/health"><JsonView value={health.data ?? {}} /></Container>
          <Container title="/_localstack/info"><JsonView value={info.data ?? {}} /></Container>
        </div>
      )}
    </div>
  );
}
