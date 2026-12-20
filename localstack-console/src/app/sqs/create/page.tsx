"use client";
import { useRouter } from "next/navigation";
import { Breadcrumbs, useToast } from "@/components/ui";
import { QueueForm } from "@/components/sqsForm";

export default function CreateQueuePage() {
  const router = useRouter();
  const toast = useToast();
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Amazon SQS", href: "/sqs" }, { label: "Queues", href: "/sqs" }, { label: "Create queue" }]} />
      <QueueForm onCancel={() => router.push("/sqs")} onDone={(url) => { toast.success(`Queue ${url.split("/").pop()} created successfully.`); router.push(`/sqs/${encodeURIComponent(url)}`); }} />
    </div>
  );
}
