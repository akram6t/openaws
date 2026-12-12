"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Breadcrumbs, Button, Container, DataTable, Field, Input, PageHeader, Select, Toggle, useToast } from "@/components/ui";
import { cx, fmtDate } from "@/lib/util";

export default function LogGroupPage() {
  const { group } = useParams<{ group: string }>();
  const name = decodeURIComponent(group);
  const aws = useAws();
  const toast = useToast();
  const [streams, setStreams] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [pattern, setPattern] = useState("");
  const [range, setRange] = useState("3600000");
  const [loading, setLoading] = useState(false);
  const [tail, setTail] = useState(false);
  const [wrap, setWrap] = useState(true);
  const [put, setPut] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const loadStreams = useCallback(() => aws("logs", "DescribeLogStreams", { logGroupName: name, orderBy: "LastEventTime", descending: true, limit: 50 }).then((d) => setStreams(d.logStreams ?? [])).catch(toast.error), [aws, name, toast.error]);
  useEffect(() => { loadStreams(); }, [loadStreams]);

  const search = useCallback(async () => {
    setLoading(true);
    try {
      const out: any[] = [];
      let token: string | undefined;
      for (let i = 0; i < 10; i++) {
        const d = await aws("logs", "FilterLogEvents", { logGroupName: name, logStreamNames: sel.length ? sel : undefined, filterPattern: pattern || undefined, startTime: range === "all" ? undefined : Date.now() - +range, nextToken: token, limit: 1000 });
        out.push(...(d.events ?? []));
        token = d.nextToken;
        if (!token) break;
      }
      setEvents(out.sort((a, b) => a.timestamp - b.timestamp));
    } catch (e) { toast.error(e); } finally { setLoading(false); }
  }, [aws, name, sel, pattern, range, toast.error]);
  useEffect(() => { search(); }, [search]);
  useEffect(() => { if (!tail) return; const t = setInterval(search, 3000); return () => clearInterval(t); }, [tail, search]);
  useEffect(() => { if (tail) endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [events, tail]);

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "CloudWatch Logs", href: "/logs" }, { label: "Log groups", href: "/logs" }, { label: name }]} />
      <PageHeader title={name} />
      <DataTable title="Log streams" rows={streams} rowKey={(s) => s.logStreamName} selectable="multi" selected={sel} onSelect={setSel} onRefresh={loadStreams} pageSize={10}
        description="Select streams to narrow the events below; none selected = all streams."
        actions={<Button variant="primary" onClick={async () => { const n = prompt("Log stream name"); if (n) { try { await aws("logs", "CreateLogStream", { logGroupName: name, logStreamName: n }); loadStreams(); } catch (e) { toast.error(e); } } }}>Create log stream</Button>}
        columns={[
          { key: "logStreamName", header: "Log stream" },
          { key: "lastEventTimestamp", header: "Last event", render: (s) => fmtDate(s.lastEventTimestamp) },
          { key: "creationTime", header: "Created", render: (s) => fmtDate(s.creationTime) },
        ]} />
      <Container title={`Log events (${events.length})`} actions={<>
        <Toggle checked={wrap} onChange={setWrap} label="Wrap" />
        <Toggle checked={tail} onChange={setTail} label="Live tail" />
        <Button variant="primary" loading={loading} onClick={search}>Search</Button>
      </>}>
        <div className="mb-3 grid gap-3 md:grid-cols-[1fr_200px]">
          <Field label="Filter pattern" hint='e.g. ERROR, "Task timed out", { $.level = "error" }'><Input value={pattern} onChange={(e) => setPattern(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} /></Field>
          <Field label="Time range"><Select value={range} onChange={(e) => setRange(e.target.value)} options={[{ value: "300000", label: "Last 5 minutes" }, { value: "3600000", label: "Last hour" }, { value: "86400000", label: "Last 24 hours" }, { value: "604800000", label: "Last 7 days" }, { value: "all", label: "All time" }]} /></Field>
        </div>
        <div className="max-h-[520px] overflow-auto rounded-lg bg-[#0f1b2a] p-3 font-mono text-xs leading-5 text-slate-200">
          {events.length === 0 && <div className="text-slate-500">No events in this range.</div>}
          {events.map((e) => (
            <div key={e.eventId} className={cx("flex gap-3 border-b border-white/5 py-0.5", /error|exception|fail/i.test(e.message) && "text-red-300")}>
              <span className="shrink-0 text-slate-500">{new Date(e.timestamp).toISOString().replace("T", " ").slice(0, 23)}</span>
              <span className={cx(wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre")}>{e.message}</span>
            </div>
          ))}
          <div ref={endRef} />
        </div>
        {sel.length === 1 && (
          <div className="mt-3 flex gap-2">
            <Input placeholder={`Write a test event to ${sel[0]}`} value={put} onChange={(e) => setPut(e.target.value)} />
            <Button disabled={!put} onClick={async () => { try { await aws("logs", "PutLogEvents", { logGroupName: name, logStreamName: sel[0], logEvents: [{ timestamp: Date.now(), message: put }] }); setPut(""); search(); } catch (e) { toast.error(e); } }}>Put event</Button>
          </div>
        )}
      </Container>
    </div>
  );
}
