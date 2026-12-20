"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, Spinner, useToast } from "@/components/ui";
import { QueueForm, QueueFormValue } from "@/components/sqsForm";

export default function EditQueuePage() {
  const { queue } = useParams<{ queue: string }>();
  const url = decodeURIComponent(queue);
  const aws = useAws();
  const router = useRouter();
  const toast = useToast();
  const [v, setV] = useState<QueueFormValue>();
  const [err, setErr] = useState<any>();
  useEffect(() => {
    Promise.all([aws("sqs", "GetQueueAttributes", { QueueUrl: url, AttributeNames: ["All"] }), aws("sqs", "ListQueueTags", { QueueUrl: url }).catch(() => ({}))])
      .then(([a, t]) => setV({ url, attrs: a.Attributes ?? {}, tags: t.Tags ?? {} })).catch(setErr);
  }, [aws, url]);
  const back = `/sqs/${encodeURIComponent(url)}`;
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Amazon SQS", href: "/sqs" }, { label: "Queues", href: "/sqs" }, { label: url.split("/").pop()!, href: back }, { label: "Edit" }]} />
      {err && <Alert type="error" title={err.name}>{err.message}</Alert>}
      {!v && !err ? <Spinner /> : v && <QueueForm initial={v} onCancel={() => router.push(back)} onDone={() => { toast.success("Queue updated successfully."); router.push(back); }} />}
    </div>
  );
}
