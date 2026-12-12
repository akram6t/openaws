"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { paginate, useAws } from "@/lib/connection";
import { Badge, Breadcrumbs, Button, ConfirmDelete, DataTable, Field, Input, Modal, PageHeader, Tabs, Toggle, useToast } from "@/components/ui";

export default function SnsPage() {
  const aws = useAws();
  const toast = useToast();
  const [tab, setTab] = useState("topics");
  const [topics, setTopics] = useState<any[]>();
  const [subs, setSubs] = useState<any[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState(false);
  const [f, setF] = useState({ name: "", fifo: false, display: "" });
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const t = await paginate(aws, "sns", "ListTopics", {}, "Topics");
      setTopics(await Promise.all(t.map(async (x: any) => {
        const a = await aws("sns", "GetTopicAttributes", { TopicArn: x.TopicArn }).catch(() => ({ Attributes: {} }));
        return { arn: x.TopicArn, name: x.TopicArn.split(":").pop(), ...a.Attributes };
      })));
      setSubs(await paginate(aws, "sns", "ListSubscriptions", {}, "Subscriptions"));
      setError(null);
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon SNS", href: "/sns" }, { label: tab === "topics" ? "Topics" : "Subscriptions" }]} />
      <PageHeader title="Amazon SNS" description="Pub/sub topics and their subscriptions." />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "topics", label: "Topics" }, { id: "subs", label: "Subscriptions" }]} />
      {tab === "topics" ? (
        <DataTable title="Topics" rows={topics} loading={loading} error={error} onRefresh={load} rowKey={(t) => t.arn} selectable="multi" selected={sel} onSelect={setSel}
          actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => setCreate(true)}>Create topic</Button></>}
          columns={[
            { key: "name", header: "Name", render: (t) => <Link className="text-[#0972d3] hover:underline" href={`/sns/${encodeURIComponent(t.arn)}`}>{t.name}</Link> },
            { key: "FifoTopic", header: "Type", render: (t) => <Badge tone={t.FifoTopic === "true" ? "blue" : "gray"}>{t.FifoTopic === "true" ? "FIFO" : "Standard"}</Badge> },
            { key: "SubscriptionsConfirmed", header: "Subscriptions" },
            { key: "DisplayName", header: "Display name" },
            { key: "arn", header: "ARN" },
          ]} />
      ) : (
        <DataTable title="Subscriptions" rows={subs} loading={loading} error={error} onRefresh={load} rowKey={(s) => s.SubscriptionArn} selectable="multi" selected={sel} onSelect={setSel}
          actions={<Button disabled={!sel.length} onClick={async () => { for (const s of sel) { try { await aws("sns", "Unsubscribe", { SubscriptionArn: s }); } catch (e) { toast.error(e); } } setSel([]); load(); }}>Delete</Button>}
          columns={[
            { key: "SubscriptionArn", header: "ID", render: (s) => s.SubscriptionArn.split(":").pop() },
            { key: "Protocol", header: "Protocol" },
            { key: "Endpoint", header: "Endpoint" },
            { key: "TopicArn", header: "Topic", render: (s) => s.TopicArn.split(":").pop() },
          ]} />
      )}
      <Modal open={create} onClose={() => setCreate(false)} title="Create topic" footer={<><Button variant="link" onClick={() => setCreate(false)}>Cancel</Button><Button variant="primary" disabled={!f.name} onClick={async () => {
        try {
          const name = f.fifo && !f.name.endsWith(".fifo") ? `${f.name}.fifo` : f.name;
          await aws("sns", "CreateTopic", { Name: name, Attributes: { ...(f.fifo ? { FifoTopic: "true" } : {}), ...(f.display ? { DisplayName: f.display } : {}) } });
          toast.success(`Topic ${name} created`); setCreate(false); load();
        } catch (e) { toast.error(e); }
      }}>Create topic</Button></>}>
        <Toggle checked={f.fifo} onChange={(v) => setF({ ...f, fifo: v })} label="FIFO topic" />
        <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <Field label="Display name (optional)"><Input value={f.display} onChange={(e) => setF({ ...f, display: e.target.value })} /></Field>
      </Modal>
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete topics" resource={sel.map((s) => s.split(":").pop()).join(", ")} onConfirm={async () => {
        for (const t of sel) { try { await aws("sns", "DeleteTopic", { TopicArn: t }); } catch (e) { toast.error(e); } }
        setSel([]); load();
      }} />
    </div>
  );
}
