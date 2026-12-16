"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import { SHOTS } from "@/lib/shots";
import { BrowserFrame } from "./BrowserFrame";
import { asset } from "@/lib/site";

export function Gallery() {
  const groups = useMemo(() => ["All", ...Array.from(new Set(SHOTS.map((s) => s.group)))], []);
  const [group, setGroup] = useState("All");
  const list = group === "All" ? SHOTS : SHOTS.filter((s) => s.group === group);
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(false);
  const cur = list[Math.min(i, list.length - 1)];
  const go = (d: number) => setI((x) => (x + d + list.length) % list.length);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "Escape") setZoom(false);
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  return (
    <div>
      <div className="mb-8 flex flex-wrap justify-center gap-2">
        {groups.map((g) => (
          <button key={g} onClick={() => { setGroup(g); setI(0); }} className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${g === group ? "bg-slate-900 text-white shadow" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300"}`}>{g}</button>
        ))}
      </div>
      <div className="relative">
        <button onClick={() => setZoom(true)} className="group relative block w-full text-left" aria-label="Open full size">
          <BrowserFrame src={`/screenshots/${cur.slug}.png`} alt={cur.title} url={`localhost:3000${cur.path}`} className="glow transition group-hover:-translate-y-0.5" />
          <span className="absolute right-4 top-14 inline-flex items-center gap-1.5 rounded-lg bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 backdrop-blur transition group-hover:opacity-100"><Maximize2 className="h-3.5 w-3.5" /> Full size</span>
        </button>
        <button onClick={() => go(-1)} className="absolute -left-4 top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white shadow-lg ring-1 ring-slate-200 hover:bg-slate-50 md:grid" aria-label="Previous"><ChevronLeft /></button>
        <button onClick={() => go(1)} className="absolute -right-4 top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white shadow-lg ring-1 ring-slate-200 hover:bg-slate-50 md:grid" aria-label="Next"><ChevronRight /></button>
      </div>
      <div className="mt-6 text-center">
        <h3 className="text-lg font-semibold text-slate-900">{cur.title}</h3>
        <p className="mt-1 text-sm text-slate-600">{cur.desc}</p>
      </div>
      <div className="mt-8 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {list.map((s, idx) => (
          <button key={s.slug} onClick={() => setI(idx)} className={`overflow-hidden rounded-lg ring-2 transition ${s.slug === cur.slug ? "ring-brand-500" : "ring-transparent opacity-70 hover:opacity-100"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset(`/screenshots/${s.slug}.png`)} alt={s.title} className="aspect-[16/10] w-full object-cover object-top" loading="lazy" />
          </button>
        ))}
      </div>
      {zoom && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur" onClick={() => setZoom(false)}>
          <button className="absolute right-5 top-5 text-white/80 hover:text-white" aria-label="Close"><X className="h-7 w-7" /></button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset(`/screenshots/${cur.slug}.png`)} alt={cur.title} className="max-h-[90vh] max-w-full rounded-lg shadow-2xl" />
        </div>
      )}
    </div>
  );
}
