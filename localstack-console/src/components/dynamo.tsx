"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
// Shared DynamoDB views: item explorer (scan/query + editor) and the PartiQL editor.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAws } from "@/lib/connection";
import { Alert, Button, ConfirmDelete, Container, DataTable, Field, Input, JsonView, Modal, Select, Textarea, Toggle, useToast } from "@/components/ui";
import { marshall, tryJson, unmarshall } from "@/lib/util";

export function Items({ table, desc }: { table: string; desc: any }) {
  const aws = useAws();
  const toast = useToast();
  const pk = desc.KeySchema.find((k: any) => k.KeyType === "HASH").AttributeName;
  const sk = desc.KeySchema.find((k: any) => k.KeyType === "RANGE")?.AttributeName;
  const indexes = [{ value: "", label: `Table - ${table}` }, ...[...(desc.GlobalSecondaryIndexes ?? []), ...(desc.LocalSecondaryIndexes ?? [])].map((i: any) => ({ value: i.IndexName, label: `Index - ${i.IndexName}` }))];
  const [mode, setMode] = useState<"scan" | "query">("scan");
  const [index, setIndex] = useState("");
  const [pkVal, setPkVal] = useState("");
  const [skOp, setSkOp] = useState("=");
  const [skVal, setSkVal] = useState("");
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState("50");
  const [items, setItems] = useState<any[]>();
  const [lek, setLek] = useState<any>(null);
  const [stack, setStack] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<any>();
  const [sel, setSel] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ item: any; isNew: boolean } | null>(null);
  const [del, setDel] = useState(false);
  const [consumed, setConsumed] = useState<string>("");

  const idxDesc = [...(desc.GlobalSecondaryIndexes ?? []), ...(desc.LocalSecondaryIndexes ?? [])].find((i: any) => i.IndexName === index);
  const qpk = idxDesc ? idxDesc.KeySchema.find((k: any) => k.KeyType === "HASH").AttributeName : pk;
  const qsk = idxDesc ? idxDesc.KeySchema.find((k: any) => k.KeyType === "RANGE")?.AttributeName : sk;
  const typeOf = (a: string) => desc.AttributeDefinitions.find((d: any) => d.AttributeName === a)?.AttributeType ?? "S";
  const val = (a: string, v: string) => (typeOf(a) === "N" ? { N: v } : { S: v });

  const run = useCallback(async (start?: any) => {
    setLoading(true);
    try {
      const base: any = { TableName: table, Limit: +limit || undefined, ExclusiveStartKey: start ?? undefined, IndexName: index || undefined, ReturnConsumedCapacity: "TOTAL" };
      let d;
      const names: Record<string, string> = {};
      const values: Record<string, any> = {};
      if (mode === "query") {
        names["#pk"] = qpk; values[":pk"] = val(qpk, pkVal);
        let cond = "#pk = :pk";
        if (qsk && skVal) {
          names["#sk"] = qsk; values[":sk"] = val(qsk, skVal);
          cond += skOp === "begins_with" ? " AND begins_with(#sk, :sk)" : ` AND #sk ${skOp} :sk`;
        }
        d = await aws("dynamodb", "Query", { ...base, KeyConditionExpression: cond, ExpressionAttributeNames: names, ExpressionAttributeValues: values, ...(filter ? { FilterExpression: filter } : {}) });
      } else {
        d = await aws("dynamodb", "Scan", { ...base, ...(filter ? { FilterExpression: filter } : {}) });
      }
      setItems((d.Items ?? []).map((i: any) => ({ raw: i, plain: unmarshall(i) })));
      setLek(d.LastEvaluatedKey ?? null);
      setConsumed(`${d.Count} returned · ${d.ScannedCount} scanned${d.ConsumedCapacity?.CapacityUnits != null ? ` · ${d.ConsumedCapacity.CapacityUnits} RCU` : ""}`);
      setError(null);
      setSel([]);
    } catch (e) { setError(e); } finally { setLoading(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aws, table, mode, index, pkVal, skOp, skVal, filter, limit]);
  useEffect(() => { run(); /* initial scan */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const keyFor = (plain: any) => JSON.stringify(sk ? [plain[pk], plain[sk]] : [plain[pk]]);
  const columns = useMemo(() => {
    const attrs = new Set<string>([pk, ...(sk ? [sk] : [])]);
    (items ?? []).forEach((i) => Object.keys(i.plain).forEach((k) => attrs.add(k)));
    return Array.from(attrs).slice(0, 14).map((a) => ({
      key: a,
      header: a,
      render: (r: any) => {
        const v = r.plain[a];
        const text = v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
        return a === pk ? <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setEditing({ item: r.raw, isNew: false }); }}>{text}</button> : <span className="font-mono text-xs">{text}</span>;
      },
      sortValue: (r: any) => r.plain[a],
    }));
  }, [items, pk, sk]);

  return (
    <div className="space-y-4">
      <Container title="Scan or query items">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-1.5 text-sm"><input type="radio" checked={mode === "scan"} onChange={() => setMode("scan")} /> Scan</label>
            <label className="flex items-center gap-1.5 text-sm"><input type="radio" checked={mode === "query"} onChange={() => setMode("query")} /> Query</label>
            <Select className="!w-72" value={index} onChange={(e) => setIndex(e.target.value)} options={indexes} />
          </div>
          {mode === "query" && (
            <div className="grid gap-3 md:grid-cols-3">
              <Field label={`${qpk} (partition key)`}><Input value={pkVal} onChange={(e) => setPkVal(e.target.value)} placeholder="Enter partition key value" /></Field>
              {qsk && <>
                <Field label={`${qsk} (sort key)`}><Select value={skOp} onChange={(e) => setSkOp(e.target.value)} options={["=", "<", "<=", ">", ">=", "begins_with"]} /></Field>
                <Field label="Value"><Input value={skVal} onChange={(e) => setSkVal(e.target.value)} placeholder="optional" /></Field>
              </>}
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-[1fr_140px]">
            <Field label="Filter expression (optional)" hint="Uses raw attribute names, e.g. attribute_exists(email)"><Input value={filter} onChange={(e) => setFilter(e.target.value)} /></Field>
            <Field label="Page size"><Input type="number" value={limit} onChange={(e) => setLimit(e.target.value)} /></Field>
          </div>
          <div className="flex gap-2">
            <Button variant="primary" loading={loading} disabled={mode === "query" && !pkVal} onClick={() => { setStack([]); run(); }}>Run</Button>
            <Button variant="link" onClick={() => { setPkVal(""); setSkVal(""); setFilter(""); }}>Reset</Button>
          </div>
        </div>
      </Container>
      {consumed && <div className="text-xs text-slate-500">{consumed}</div>}
      <DataTable
        title="Items returned"
        rows={items}
        loading={loading}
        error={error}
        rowKey={(r) => keyFor(r.plain)}
        selectable="multi"
        selected={sel}
        onSelect={setSel}
        pageSize={100}
        actions={
          <>
            <Button disabled={!stack.length} onClick={() => { const prev = stack.slice(0, -1); setStack(prev); run(prev[prev.length - 1]); }}>Previous page</Button>
            <Button disabled={!lek} onClick={() => { setStack([...stack, lek]); run(lek); }}>Next page</Button>
            <Button disabled={sel.length !== 1} onClick={() => { const it = items!.find((i) => keyFor(i.plain) === sel[0]); setEditing({ item: it.raw, isNew: true }); }}>Duplicate</Button>
            <Button disabled={!sel.length} onClick={() => setDel(true)}>Delete items</Button>
            <Button variant="primary" onClick={() => setEditing({ item: marshall({ [pk]: "", ...(sk ? { [sk]: "" } : {}) }), isNew: true })}>Create item</Button>
          </>
        }
        columns={columns}
      />
      {editing && <ItemEditor table={table} item={editing.item} isNew={editing.isNew} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); run(stack[stack.length - 1]); }} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete items" resource={`${sel.length} item(s)`} onConfirm={async () => {
        const keys = sel.map((s) => { const arr = JSON.parse(s); const plain: any = { [pk]: arr[0] }; if (sk) plain[sk] = arr[1]; return marshall(plain); });
        try {
          for (let i = 0; i < keys.length; i += 25) await aws("dynamodb", "BatchWriteItem", { RequestItems: { [table]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })) } });
          toast.success(`Deleted ${keys.length} item(s)`); run(stack[stack.length - 1]);
        } catch (e) { toast.error(e); }
      }} />
    </div>
  );
}

export function ItemEditor({ table, item, isNew, onClose, onSaved }: { table: string; item: any; isNew: boolean; onClose: () => void; onSaved: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const [ddbJson, setDdbJson] = useState(false);
  const [text, setText] = useState(JSON.stringify(unmarshall(item), null, 2));
  const [busy, setBusy] = useState(false);
  const switchMode = (v: boolean) => {
    const p = tryJson(text);
    if (p.ok) setText(JSON.stringify(v ? marshall(p.value) : unmarshall(p.value), null, 2));
    setDdbJson(v);
  };
  const parsed = tryJson(text);
  return (
    <Modal open onClose={onClose} title={isNew ? "Create item" : "Edit item"} size="lg" footer={<><Button variant="link" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!parsed.ok} onClick={async () => {
      setBusy(true);
      try {
        const v = (parsed as any).value;
        await aws("dynamodb", "PutItem", { TableName: table, Item: ddbJson ? v : marshall(v) });
        toast.success(isNew ? "Item created" : "Item saved");
        onSaved();
      } catch (e) { toast.error(e); } finally { setBusy(false); }
    }}>{isNew ? "Create item" : "Save changes"}</Button></>}>
      <Toggle checked={ddbJson} onChange={switchMode} label="View DynamoDB JSON" />
      <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-[360px]" />
      {!parsed.ok && <p className="text-xs text-red-600">{parsed.error}</p>}
      {!ddbJson && <p className="text-xs text-slate-500">Plain JSON: strings → S, numbers → N, booleans → BOOL, null → NULL, arrays → L, objects → M. Use DynamoDB JSON for sets and binary.</p>}
    </Modal>
  );
}

export function PartiQL({ table }: { table: string }) {
  const aws = useAws();
  const [stmt, setStmt] = useState(`SELECT * FROM "${table}"`);
  const [out, setOut] = useState<any>(null);
  const [err, setErr] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4">
      <Container title="PartiQL editor" actions={<Button variant="primary" loading={busy} onClick={async () => {
        setBusy(true);
        try { const d = await aws("dynamodb", "ExecuteStatement", { Statement: stmt }); setOut((d.Items ?? []).map(unmarshall)); setErr(null); } catch (e) { setErr(e); setOut(null); } finally { setBusy(false); }
      }}>Run</Button>}>
        <Textarea value={stmt} onChange={(e) => setStmt(e.target.value)} />
        <p className="mt-1 text-xs text-slate-500">{`Examples: INSERT INTO "${table}" VALUE {'pk':'a1','name':'x'} · UPDATE "${table}" SET name='y' WHERE pk='a1' · DELETE FROM "${table}" WHERE pk='a1'`}</p>
      </Container>
      {err && <Alert type="error" title={err.name}>{err.message}</Alert>}
      {out && <Container title={`Results (${out.length})`}><JsonView value={out} /></Container>}
    </div>
  );
}

