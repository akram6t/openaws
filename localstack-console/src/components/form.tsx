"use client";
// AWS Cloudscape-style form primitives for full-page "Create ..." wizards.
import React, { useState } from "react";
import { ChevronDown, ChevronRight, Info, Plus, X } from "lucide-react";
import { cx } from "@/lib/util";
import { Button, Input } from "./ui";

export function FormPage({ title, description, children, actions }: { title: string; description?: React.ReactNode; children: React.ReactNode; actions: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[1000px] space-y-5 pb-16">
      <div>
        <h1 className="flex items-center gap-2 text-[28px] font-bold leading-tight text-slate-900">{title} <InfoLink /></h1>
        {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      </div>
      {children}
      <div className="flex justify-end gap-2 pt-2">{actions}</div>
    </div>
  );
}

export function InfoLink() {
  return <span className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0972d3]"><Info className="h-3.5 w-3.5" />Info</span>;
}

export function Section({ title, description, children, optional }: { title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; optional?: boolean }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-[0_1px_1px_rgba(0,28,36,.3),1px_1px_1px_rgba(0,28,36,.15)]">
      <div className="px-5 pb-1 pt-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">{title}{optional && <i className="text-sm font-normal text-slate-500">- optional</i>} <InfoLink /></h2>
        {description && <p className="mt-0.5 text-sm text-slate-600">{description}</p>}
      </div>
      <div className="space-y-5 px-5 pb-5 pt-3">{children}</div>
    </section>
  );
}

export function FormField({ label, description, constraint, error, children, optional }: { label: React.ReactNode; description?: React.ReactNode; constraint?: React.ReactNode; error?: string; children: React.ReactNode; optional?: boolean }) {
  return (
    <div className="space-y-1">
      <div className="text-sm font-bold text-slate-900">{label}{optional && <i className="ml-1 font-normal text-slate-500">- optional</i>}</div>
      {description && <div className="text-xs text-slate-600">{description}</div>}
      {children}
      {error ? <div className="text-xs text-red-600">{error}</div> : constraint && <div className="text-xs text-slate-500">{constraint}</div>}
    </div>
  );
}

export interface Choice<T extends string> { value: T; label: React.ReactNode; description?: React.ReactNode; disabled?: boolean }

export function RadioGroup<T extends string>({ value, onChange, items, name }: { value: T; onChange: (v: T) => void; items: Choice<T>[]; name?: string }) {
  return (
    <div className="space-y-2">
      {items.map((it) => (
        <label key={it.value} className={cx("flex cursor-pointer items-start gap-2", it.disabled && "cursor-not-allowed opacity-50")}>
          <input type="radio" name={name} className="mt-1 accent-[#0972d3]" checked={value === it.value} disabled={it.disabled} onChange={() => onChange(it.value)} />
          <span>
            <span className="block text-sm text-slate-900">{it.label}</span>
            {it.description && <span className="block text-xs text-slate-600">{it.description}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Large selectable cards, like AWS "Tiles" (e.g. ACLs disabled / ACLs enabled). */
export function Tiles<T extends string>({ value, onChange, items, cols = 2 }: { value: T; onChange: (v: T) => void; items: Choice<T>[]; cols?: number }) {
  return (
    <div className={cx("grid gap-3", cols === 3 ? "md:grid-cols-3" : cols === 4 ? "md:grid-cols-4" : "md:grid-cols-2")}>
      {items.map((it) => (
        <button type="button" key={it.value} disabled={it.disabled} onClick={() => onChange(it.value)}
          className={cx("flex items-start gap-2 rounded-xl border-2 p-3 text-left transition disabled:opacity-50",
            value === it.value ? "border-[#0972d3] bg-[#f2f8fd]" : "border-slate-300 hover:border-slate-400")}>
          <span className={cx("mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2", value === it.value ? "border-[#0972d3]" : "border-slate-500")}>
            {value === it.value && <span className="h-2 w-2 rounded-full bg-[#0972d3]" />}
          </span>
          <span>
            <span className="block text-sm font-bold text-slate-900">{it.label}</span>
            {it.description && <span className="mt-0.5 block text-xs text-slate-600">{it.description}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, description, disabled, indeterminate }: { checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode; description?: React.ReactNode; disabled?: boolean; indeterminate?: boolean }) {
  return (
    <label className={cx("flex cursor-pointer items-start gap-2", disabled && "cursor-not-allowed opacity-50")}>
      <input type="checkbox" className="mt-1 h-4 w-4 accent-[#0972d3]" checked={checked} disabled={disabled}
        ref={(el) => { if (el) el.indeterminate = !!indeterminate; }} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm text-slate-900">{label}</span>
        {description && <span className="block text-xs text-slate-600">{description}</span>}
      </span>
    </label>
  );
}

export function Expandable({ title, children, defaultOpen = false, variant = "container" }: { title: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; variant?: "container" | "inline" }) {
  const [open, setOpen] = useState(defaultOpen);
  const Icon = open ? ChevronDown : ChevronRight;
  if (variant === "inline")
    return (
      <div>
        <button type="button" onClick={() => setOpen(!open)} className="flex items-center gap-1 text-sm font-bold text-slate-900"><Icon className="h-4 w-4" />{title}</button>
        {open && <div className="mt-3 space-y-4 pl-5">{children}</div>}
      </div>
    );
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-[0_1px_1px_rgba(0,28,36,.3)]">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-5 py-4 text-left text-lg font-bold text-slate-900"><Icon className="h-5 w-5" />{title}</button>
      {open && <div className="space-y-5 border-t border-slate-200 px-5 py-5">{children}</div>}
    </section>
  );
}

/** AWS "Tags" editor: add up to `max` key/value rows. */
export function TagEditor({ value, onChange, max = 50 }: { value: { Key: string; Value: string }[]; onChange: (v: { Key: string; Value: string }[]) => void; max?: number }) {
  return (
    <div className="space-y-2">
      {value.length === 0 && <div className="text-sm text-slate-500">No tags associated with the resource.</div>}
      {value.map((t, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
          <div>{i === 0 && <div className="mb-1 text-sm font-bold">Key</div>}<Input value={t.Key} placeholder="Enter key" onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, Key: e.target.value } : x)))} /></div>
          <div>{i === 0 && <div className="mb-1 text-sm font-bold">Value <i className="font-normal text-slate-500">- optional</i></div>}<Input value={t.Value} placeholder="Enter value" onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, Value: e.target.value } : x)))} /></div>
          <Button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))}>Remove</Button>
        </div>
      ))}
      <div className="flex items-center gap-3">
        <Button type="button" disabled={value.length >= max} onClick={() => onChange([...value, { Key: "", Value: "" }])}><Plus className="h-4 w-4" />Add new tag</Button>
        <span className="text-xs text-slate-500">You can add {max - value.length} more tags.</span>
      </div>
    </div>
  );
}

export function TokenList({ items, onRemove }: { items: string[]; onRemove: (i: number) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((t, i) => (
        <span key={t + i} className="flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs">{t}<button type="button" onClick={() => onRemove(i)}><X className="h-3 w-3" /></button></span>
      ))}
    </div>
  );
}

/** Two-up key/value summary, used on review steps. */
export function ReviewList({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 md:grid-cols-3">
      {items.map((i) => (
        <div key={i.label}><dt className="text-sm font-bold text-slate-700">{i.label}</dt><dd className="text-sm text-slate-900 break-words">{i.value || "-"}</dd></div>
      ))}
    </dl>
  );
}

/** Multi-step wizard with an AWS-style left step list. */
export function Wizard({ steps, step, onStep, onCancel, onSubmit, submitLabel, busy, canNext = true, children }: {
  steps: { title: string; optional?: boolean }[]; step: number; onStep: (i: number) => void; onCancel: () => void; onSubmit: () => void; submitLabel: string; busy?: boolean; canNext?: boolean; children: React.ReactNode;
}) {
  const last = step === steps.length - 1;
  return (
    <div className="grid gap-8 pb-16 md:grid-cols-[220px_1fr]">
      <ol className="space-y-4">
        {steps.map((s, i) => (
          <li key={s.title}>
            <div className="text-xs text-slate-500">Step {i + 1}{s.optional && " - optional"}</div>
            <button type="button" disabled={i > step} onClick={() => onStep(i)} className={cx("text-left text-sm", i === step ? "font-bold text-slate-900" : i < step ? "text-[#0972d3] hover:underline" : "text-slate-400")}>{s.title}</button>
          </li>
        ))}
      </ol>
      <div className="space-y-5">
        <h1 className="text-[28px] font-bold text-slate-900">{steps[step].title}</h1>
        {children}
        <div className="flex justify-end gap-2">
          <Button variant="link" onClick={onCancel}>Cancel</Button>
          {step > 0 && <Button onClick={() => onStep(step - 1)}>Previous</Button>}
          {!last && steps[step].optional && <Button onClick={() => onStep(steps.length - 1)}>Skip to review</Button>}
          {last ? <Button variant="primary" loading={busy} onClick={onSubmit}>{submitLabel}</Button> : <Button variant="primary" disabled={!canNext} onClick={() => onStep(step + 1)}>Next</Button>}
        </div>
      </div>
    </div>
  );
}
