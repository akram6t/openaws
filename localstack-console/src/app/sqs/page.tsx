"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAws } from "@/lib/connection";
import { ActionsMenu, Badge, Breadcrumbs, Button, ConfirmDelete, DataTable, PageHeader, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

export default function SqsPage() {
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
      const d = await aws("sqs", "ListQueues", { MaxResults: 1000 });
      const urls: string[] = d.QueueUrls ?? [];
      setRows(await Promise.all(urls.map(async (url) => {
        const a = await aws("sqs", "GetQueueAttributes", { QueueUrl: url, AttributeNames: ["All"] }).catch(() => ({ Attributes: {} }));
        return { url, name: url.split("/").pop(), ...a.Attributes };
      })));
      setError(null);
    } catch (e) { setError(e); } finally { setLoading(false); }
  }, [aws]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Amazon SQS", href: "/sqs" }, { label: "Queues" }]} />
      <PageHeader title="Queues" description="Standard and FIFO message queues." />
      <DataTable
        title="Queues" rows={rows} loading={loading} error={error} onRefresh={load} rowKey={(q) => q.url} selectable="multi" selected={sel} onSelect={setSel}
        actions={<>
          <Button disabled={sel.length !== 1} onClick={() => router.push(`/sqs/${encodeURIComponent(sel[0])}/edit`)}>Edit</Button>
          <Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button>
          <ActionsMenu disabled={!sel.length} items={[
            { label: "Send and receive messages", disabled: sel.length !== 1, onClick: () => router.push(`/sqs/${encodeURIComponent(sel[0])}/send-receive`) },
            { label: "View/Delete messages", disabled: sel.length !== 1, onClick: () => router.push(`/sqs/${encodeURIComponent(sel[0])}/send-receive`) },
            { label: "Purge", onClick: async () => { for (const u of sel) { try { await aws("sqs", "PurgeQueue", { QueueUrl: u }); } catch (e) { toast.error(e); } } toast.success("Purged"); load(); } },
            { label: "Subscribe to Amazon SNS topic", disabled: sel.length !== 1, onClick: () => router.push(`/sqs/${encodeURIComponent(sel[0])}?tab=subscriptions&subscribe=1`) },
            { label: "Configure Lambda function trigger", disabled: sel.length !== 1, onClick: () => router.push(`/sqs/${encodeURIComponent(sel[0])}?tab=lambda`) },
          ]} />
          <Button variant="primary" onClick={() => router.push("/sqs/create")}>Create queue</Button>
        </>}
        emptyAction={<Button onClick={() => router.push("/sqs/create")}>Create queue</Button>}
        columns={[
          { key: "name", header: "Name", render: (q) => <Link className="text-[#0972d3] hover:underline" href={`/sqs/${encodeURIComponent(q.url)}`}>{q.name}</Link> },
          { key: "FifoQueue", header: "Type", render: (q) => <Badge tone={q.FifoQueue === "true" ? "blue" : "gray"}>{q.FifoQueue === "true" ? "FIFO" : "Standard"}</Badge> },
          { key: "ApproximateNumberOfMessages", header: "Available", sortValue: (q) => +q.ApproximateNumberOfMessages },
          { key: "ApproximateNumberOfMessagesNotVisible", header: "In flight", sortValue: (q) => +q.ApproximateNumberOfMessagesNotVisible },
          { key: "ApproximateNumberOfMessagesDelayed", header: "Delayed" },
          { key: "RedrivePolicy", header: "DLQ", render: (q) => (q.RedrivePolicy ? JSON.parse(q.RedrivePolicy).deadLetterTargetArn.split(":").pop() : "-") },
          { key: "enc", header: "Encryption", render: (q) => (q.KmsMasterKeyId ? "SSE-KMS" : q.SqsManagedSseEnabled === "true" ? "SSE-SQS" : "-") },
          { key: "CreatedTimestamp", header: "Created", render: (q) => fmtDate(+q.CreatedTimestamp * 1000) },
        ]}
      />
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete queues" resource={sel.map((u) => u.split("/").pop()).join(", ")} onConfirm={async () => {
        for (const u of sel) { try { await aws("sqs", "DeleteQueue", { QueueUrl: u }); } catch (e) { toast.error(e); } }
        setSel([]); load();
      }} />
    </div>
  );
}
