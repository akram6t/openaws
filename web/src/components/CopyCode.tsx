"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
export function CopyCode({ lines, title = "terminal" }: { lines: string[]; title?: string }) {
  const [ok, setOk] = useState(false);
  const text = lines.filter((l) => !l.startsWith("#")).join("\n");
  return (
    <div className="overflow-hidden rounded-xl bg-ink-900 text-left ring-1 ring-white/10 shadow-2xl">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-white/20" /><span className="h-2.5 w-2.5 rounded-full bg-white/20" /><span className="h-2.5 w-2.5 rounded-full bg-white/20" /><span className="ml-2 font-mono text-xs text-slate-400">{title}</span></div>
        <button onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-white/10 hover:text-white">
          {ok ? <><Check className="h-3.5 w-3.5 text-emerald-400" /> Copied</> : <><Copy className="h-3.5 w-3.5" /> Copy</>}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-6">
        {lines.map((l, i) => l.startsWith("#") ? <div key={i} className="text-slate-500">{l}</div> : <div key={i}><span className="select-none text-brand-400">$ </span><span className="text-slate-100">{l}</span></div>)}
      </pre>
    </div>
  );
}
