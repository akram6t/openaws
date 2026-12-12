"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Copy, Info, Loader2, RefreshCw, Search, X, CheckCircle2, XCircle } from "lucide-react";
import { cx, fmtCell, get } from "@/lib/util";

/* ---------------- Buttons & inputs ---------------- */
type BtnVariant = "primary" | "normal" | "link" | "danger" | "icon";
export function Button({ variant = "normal", loading, className, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; loading?: boolean }) {
  const base = "inline-flex items-center justify-center gap-1.5 text-sm font-semibold rounded-full transition disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap";
  const v: Record<BtnVariant, string> = {
    primary: "bg-[#ff9900] hover:bg-[#ec7211] text-[#0f141a] px-4 py-1.5 border border-[#ff9900]",
    normal: "bg-white hover:bg-slate-50 text-[#0972d3] px-4 py-1.5 border border-[#0972d3]",
    danger: "bg-white hover:bg-red-50 text-red-700 px-4 py-1.5 border border-red-600",
    link: "text-[#0972d3] hover:underline px-1",
    icon: "text-slate-600 hover:bg-slate-100 p-1.5 rounded",
  };
  return (
    <button className={cx(base, v[variant], className)} disabled={loading || p.disabled} {...p}>
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export const inputCls = "w-full rounded-md border border-slate-400 bg-white px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0972d3] focus:border-[#0972d3]";

export function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(inputCls, p.className)} />;
}
export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { mono?: boolean }) {
  const { mono = true, ...rest } = p;
  return <textarea spellCheck={false} {...rest} className={cx(inputCls, mono && "font-mono text-xs leading-5", "min-h-[120px]", p.className)} />;
}
export function Select({ options, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: (string | { value: string; label: string })[] }) {
  return (
    <select {...p} className={cx(inputCls, "pr-8", p.className)}>
      {options.map((o) => (typeof o === "string" ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}
export function Field({ label, hint, children, error }: { label: string; hint?: React.ReactNode; children: React.ReactNode; error?: string }) {
  return (
    <label className="block space-y-1">
      <span className="block text-sm font-semibold text-slate-800">{label}</span>
      {hint && <span className="block text-xs text-slate-500 -mt-0.5">{hint}</span>}
      {children}
      {error && <span className="block text-xs text-red-600">{error}</span>}
    </label>
  );
}
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="inline-flex items-center gap-2 text-sm">
      <span className={cx("relative h-5 w-9 rounded-full transition", checked ? "bg-[#0972d3]" : "bg-slate-300")}>
        <span className={cx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition", checked ? "left-[18px]" : "left-0.5")} />
      </span>
      {label}
    </button>
  );
}

/* ---------------- Feedback ---------------- */
export function Badge({ tone = "gray", children }: { tone?: "gray" | "green" | "red" | "blue" | "amber"; children: React.ReactNode }) {
  const t = {
    gray: "bg-slate-100 text-slate-700 border-slate-300",
    green: "bg-green-50 text-green-800 border-green-300",
    red: "bg-red-50 text-red-800 border-red-300",
    blue: "bg-blue-50 text-blue-800 border-blue-300",
    amber: "bg-amber-50 text-amber-800 border-amber-300",
  }[tone];
  return <span className={cx("inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-medium", t)}>{children}</span>;
}

export function StatusText({ status }: { status?: string }) {
  const s = (status ?? "").toLowerCase();
  const good = ["active", "available", "running", "enabled", "create_complete", "update_complete", "succeeded", "issued", "inservice", "ok", "successful", "registered"].some((x) => s.includes(x));
  const bad = ["fail", "error", "deleted", "disabled", "rollback", "stopped", "terminated", "aborted", "timed_out", "alarm"].some((x) => s.includes(x));
  const Icon = good ? CheckCircle2 : bad ? XCircle : Loader2;
  return (
    <span className={cx("inline-flex items-center gap-1 text-sm", good ? "text-green-700" : bad ? "text-red-700" : "text-slate-600")}>
      <Icon className={cx("h-4 w-4", !good && !bad && "animate-spin")} />
      {status ?? "-"}
    </span>
  );
}

export function Alert({ type = "info", title, children, onDismiss }: { type?: "info" | "error" | "success" | "warning"; title?: string; children?: React.ReactNode; onDismiss?: () => void }) {
  const t = {
    info: "border-[#0972d3] bg-[#f2f8fd]",
    error: "border-red-600 bg-red-50",
    success: "border-green-600 bg-green-50",
    warning: "border-amber-500 bg-amber-50",
  }[type];
  const Icon = { info: Info, error: XCircle, success: CheckCircle2, warning: AlertTriangle }[type];
  return (
    <div className={cx("flex gap-3 rounded-lg border-2 px-4 py-3 text-sm", t)}>
      <Icon className="h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold">{title}</div>}
        <div className="break-words">{children}</div>
      </div>
      {onDismiss && <button onClick={onDismiss}><X className="h-4 w-4" /></button>}
    </div>
  );
}

export function ErrorAlert({ error, onRetry }: { error: any; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <Alert type="error" title={error.name ?? "Error"}>
      {error.message ?? String(error)}
      {onRetry && <Button variant="link" onClick={onRetry} className="ml-2">Retry</Button>}
    </Alert>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-slate-500 justify-center">
      <Loader2 className="h-4 w-4 animate-spin" /> {label ?? "Loading"}
    </div>
  );
}

/* ---------------- Toasts ---------------- */
interface Toast { id: number; type: "success" | "error" | "info"; text: string }
const ToastCtx = createContext<(t: Omit<Toast, "id">) => void>(() => {});
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { ...t, id }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), t.type === "error" ? 9000 : 5000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex w-[380px] flex-col gap-2">
        {list.map((t) => (
          <div key={t.id} className={cx("flex items-start gap-2 rounded-lg px-4 py-3 text-sm text-white shadow-lg", t.type === "success" ? "bg-green-700" : t.type === "error" ? "bg-red-700" : "bg-[#0972d3]")}>
            {t.type === "success" ? <Check className="h-4 w-4 mt-0.5" /> : t.type === "error" ? <XCircle className="h-4 w-4 mt-0.5" /> : <Info className="h-4 w-4 mt-0.5" />}
            <span className="flex-1 break-words">{t.text}</span>
            <button onClick={() => setList((l) => l.filter((x) => x.id !== t.id))}><X className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export function useToast() {
  const push = useContext(ToastCtx);
  return useMemo(
    () => ({
      success: (text: string) => push({ type: "success", text }),
      error: (e: any) => push({ type: "error", text: e?.message ?? String(e) }),
      info: (text: string) => push({ type: "info", text }),
    }),
    [push],
  );
}

/* ---------------- Modal ---------------- */
export function Modal({ open, onClose, title, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; size?: "sm" | "md" | "lg" | "xl" }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  const w = { sm: "max-w-md", md: "max-w-2xl", lg: "max-w-4xl", xl: "max-w-6xl" }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-6" onMouseDown={onClose}>
      <div className={cx("mt-12 w-full rounded-xl bg-white shadow-2xl", w)} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-6 py-4">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-900"><X className="h-5 w-5" /></button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-6 py-5 space-y-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t px-6 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/** AWS-style destructive confirmation: the user types a confirmation word. */
export function ConfirmDelete({ open, onClose, onConfirm, title, resource, word = "delete", children }: { open: boolean; onClose: () => void; onConfirm: () => Promise<void> | void; title: string; resource: string; word?: string; children?: React.ReactNode }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setText(""); }, [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="link" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            className="!bg-red-600 !border-red-600 !text-white hover:!bg-red-700"
            disabled={text !== word}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try { await onConfirm(); onClose(); } finally { setBusy(false); }
            }}
          >
            Delete
          </Button>
        </>
      }
    >
      <Alert type="warning">This action cannot be undone. <b className="break-all">{resource}</b> will be permanently deleted.</Alert>
      {children}
      <Field label={`To confirm, type "${word}"`}>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={word} autoFocus />
      </Field>
    </Modal>
  );
}

/* ---------------- Layout bits ---------------- */
export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="mb-2 flex flex-wrap items-center gap-1 text-sm text-slate-600">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
          {it.href ? <Link href={it.href} className="text-[#0972d3] hover:underline">{it.label}</Link> : <span className="text-slate-700">{it.label}</span>}
        </span>
      ))}
    </nav>
  );
}

export function PageHeader({ title, description, actions, info }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; info?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 break-all">{title}{info}</h1>
        {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Container({ title, actions, children, className, description, counter }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; description?: React.ReactNode; counter?: number }) {
  return (
    <section className={cx("rounded-xl border border-slate-200 bg-white shadow-sm", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {title} {counter != null && <span className="font-normal text-slate-500">({counter})</span>}
            </h2>
            {description && <p className="text-xs text-slate-500">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function KeyValue({ items, cols = 3 }: { items: { label: string; value: React.ReactNode; copy?: string }[]; cols?: number }) {
  return (
    <dl className={cx("grid gap-x-8 gap-y-4", cols === 2 ? "md:grid-cols-2" : cols === 4 ? "md:grid-cols-4" : "md:grid-cols-3")}>
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{it.label}</dt>
          <dd className="mt-0.5 flex items-start gap-1 text-sm text-slate-900 break-all">
            {it.copy && <CopyButton text={it.copy} />}
            <span>{it.value ?? "-"}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      title="Copy"
      className="mt-0.5 shrink-0 text-slate-500 hover:text-slate-900"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(text);
        setOk(true);
        setTimeout(() => setOk(false), 1200);
      }}
    >
      {ok ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export function Tabs({ tabs, active, onChange }: { tabs: { id: string; label: string }[]; active: string; onChange: (id: string) => void }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-300">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)} className={cx("whitespace-nowrap px-4 py-2 text-sm font-semibold border-b-[3px] -mb-px", active === t.id ? "border-[#0972d3] text-[#0972d3]" : "border-transparent text-slate-600 hover:text-slate-900")}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function JsonView({ value, className }: { value: any; className?: string }) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return (
    <div className={cx("relative", className)}>
      <div className="absolute right-2 top-2"><CopyButton text={text} /></div>
      <pre className="max-h-[480px] overflow-auto rounded-lg bg-[#0f1b2a] p-4 text-xs leading-5 text-[#d4e2f0]">{text}</pre>
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center py-10 text-center">
      <div className="font-semibold text-slate-800">{title}</div>
      {description && <div className="mt-1 text-sm text-slate-500">{description}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/* ---------------- DataTable ---------------- */
export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => React.ReactNode;
  sortValue?: (row: T) => any;
  width?: string;
}

export function DataTable<T = any>({
  title, description, rows, columns, rowKey, loading, error, onRefresh, actions, selectable = "single", selected, onSelect, emptyTitle = "No resources", emptyAction, pageSize = 25, filterPlaceholder = "Find resources",
}: {
  title?: string;
  description?: React.ReactNode;
  rows: T[] | undefined;
  columns: Column<T>[];
  rowKey: (r: T) => string;
  loading?: boolean;
  error?: any;
  onRefresh?: () => void;
  actions?: React.ReactNode;
  selectable?: "single" | "multi" | "none";
  selected?: string[];
  onSelect?: (keys: string[]) => void;
  emptyTitle?: string;
  emptyAction?: React.ReactNode;
  pageSize?: number;
  filterPlaceholder?: string;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const sel = selected ?? [];

  const filtered = useMemo(() => {
    let r = rows ?? [];
    if (q) {
      const lq = q.toLowerCase();
      r = r.filter((row) => JSON.stringify(row).toLowerCase().includes(lq));
    }
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      const val = (x: T) => (col?.sortValue ? col.sortValue(x) : get(x, sort.key));
      r = [...r].sort((a, b) => {
        const va = val(a), vb = val(b);
        return (va > vb ? 1 : va < vb ? -1 : 0) * sort.dir;
      });
    }
    return r;
  }, [rows, q, sort, columns]);

  useEffect(() => setPage(0), [q, rows]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const view = filtered.slice(page * pageSize, page * pageSize + pageSize);

  const toggle = (k: string) => {
    if (!onSelect) return;
    if (selectable === "single") onSelect(sel[0] === k ? [] : [k]);
    else onSelect(sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k]);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <div>
          {title && (
            <h2 className="text-lg font-bold text-slate-900">
              {title} <span className="font-normal text-slate-500">({selectable !== "none" && sel.length ? `${sel.length}/` : ""}{rows?.length ?? 0})</span>
            </h2>
          )}
          {description && <p className="text-xs text-slate-500">{description}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onRefresh && (
            <Button variant="normal" className="!px-2.5" onClick={onRefresh} title="Refresh">
              <RefreshCw className={cx("h-4 w-4", loading && "animate-spin")} />
            </Button>
          )}
          {actions}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="relative w-full max-w-md">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={filterPlaceholder} className={cx(inputCls, "pl-8")} />
        </div>
        <div className="flex items-center gap-1 text-sm text-slate-600">
          <button disabled={page === 0} onClick={() => setPage(page - 1)} className="p-1 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
          <span>{page + 1} / {pages}</span>
          <button disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="p-1 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      {error && <div className="px-5 pb-3"><ErrorAlert error={error} onRetry={onRefresh} /></div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-slate-200 bg-slate-50 text-left text-slate-700">
              {selectable !== "none" && (
                <th className="w-10 px-3 py-2">
                  {selectable === "multi" && (
                    <input
                      type="checkbox"
                      checked={view.length > 0 && view.every((r) => sel.includes(rowKey(r)))}
                      onChange={(e) => onSelect?.(e.target.checked ? Array.from(new Set([...sel, ...view.map(rowKey)])) : sel.filter((k) => !view.some((r) => rowKey(r) === k)))}
                    />
                  )}
                </th>
              )}
              {columns.map((c) => (
                <th key={c.key} style={{ width: c.width }} className="cursor-pointer select-none px-3 py-2 font-bold whitespace-nowrap" onClick={() => setSort(sort?.key === c.key ? { key: c.key, dir: sort.dir === 1 ? -1 : 1 } : { key: c.key, dir: 1 })}>
                  <span className="inline-flex items-center gap-1">
                    {c.header}
                    {sort?.key === c.key ? (sort.dir === 1 ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />) : null}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && !rows ? (
              <tr><td colSpan={columns.length + 1}><Spinner /></td></tr>
            ) : view.length === 0 ? (
              <tr><td colSpan={columns.length + 1}><EmptyState title={q ? "No matches" : emptyTitle} description={q ? "No resources match the filter." : undefined} action={!q && emptyAction} /></td></tr>
            ) : (
              view.map((r) => {
                const k = rowKey(r);
                const isSel = sel.includes(k);
                return (
                  <tr key={k} className={cx("border-b border-slate-100 hover:bg-slate-50", isSel && "!bg-[#f2f8fd]")} onClick={() => selectable !== "none" && toggle(k)}>
                    {selectable !== "none" && (
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                        <input type={selectable === "multi" ? "checkbox" : "radio"} checked={isSel} onChange={() => toggle(k)} />
                      </td>
                    )}
                    {columns.map((c) => (
                      <td key={c.key} className="max-w-[420px] truncate px-3 py-2 text-slate-800" title={typeof get(r, c.key) === "string" ? get(r, c.key) : undefined}>
                        {c.render ? c.render(r) : fmtCell(get(r, c.key))}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div className="h-2" />
    </section>
  );
}

/** Small actions dropdown like the AWS "Actions" button. */
export function ActionsMenu({ items, label = "Actions", disabled }: { items: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean }[]; label?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const h = () => setOpen(false);
    setTimeout(() => window.addEventListener("click", h), 0);
    return () => window.removeEventListener("click", h);
  }, [open]);
  return (
    <div className="relative">
      <Button disabled={disabled} onClick={() => setOpen((o) => !o)}>
        {label} <ChevronDown className="h-4 w-4" />
      </Button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 min-w-[200px] overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
          {items.map((it) => (
            <button key={it.label} disabled={it.disabled} onClick={() => { setOpen(false); it.onClick(); }} className={cx("block w-full px-4 py-2 text-left text-sm hover:bg-slate-100 disabled:opacity-40", it.danger ? "text-red-700" : "text-slate-800")}>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Editable key/value list (tags, env vars, attributes). */
export function KVEditor({ value, onChange, keyLabel = "Key", valueLabel = "Value" }: { value: { k: string; v: string }[]; onChange: (v: { k: string; v: string }[]) => void; keyLabel?: string; valueLabel?: string }) {
  return (
    <div className="space-y-2">
      {value.map((row, i) => (
        <div key={i} className="flex gap-2">
          <Input placeholder={keyLabel} value={row.k} onChange={(e) => onChange(value.map((r, j) => (j === i ? { ...r, k: e.target.value } : r)))} />
          <Input placeholder={valueLabel} value={row.v} onChange={(e) => onChange(value.map((r, j) => (j === i ? { ...r, v: e.target.value } : r)))} />
          <Button variant="normal" onClick={() => onChange(value.filter((_, j) => j !== i))}>Remove</Button>
        </div>
      ))}
      <Button variant="normal" onClick={() => onChange([...value, { k: "", v: "" }])}>Add new</Button>
    </div>
  );
}
