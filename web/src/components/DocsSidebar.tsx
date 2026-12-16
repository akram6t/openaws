"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { NavGroup } from "@/lib/docs";

export function DocsSidebar({ nav }: { nav: NavGroup[] }) {
  const path = usePathname();
  const [q, setQ] = useState("");
  const cur = path.replace(/^.*\/docs\/?/, "").replace(/\/$/, "");
  const filtered = useMemo(() => {
    const lq = q.toLowerCase().trim();
    if (!lq) return nav;
    return nav.map((g) => ({ ...g, items: g.items.filter((i) => (i.title + " " + g.group).toLowerCase().includes(lq)) })).filter((g) => g.items.length);
  }, [q, nav]);
  return (
    <div>
      <div className="relative mb-6">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search docs" className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100" />
      </div>
      <nav className="space-y-7">
        {filtered.map((g) => (
          <div key={g.group}>
            <h5 className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-slate-900">{g.group}</h5>
            <ul className="space-y-0.5 border-l border-slate-200">
              {g.items.map((i) => {
                const active = i.slug === cur;
                return (
                  <li key={i.slug}>
                    <Link href={`/docs/${i.slug ? i.slug + "/" : ""}`} className={`-ml-px block border-l-2 py-1.5 pl-4 text-sm transition ${active ? "border-brand-500 font-semibold text-brand-700" : "border-transparent text-slate-600 hover:border-slate-400 hover:text-slate-900"}`}>{i.title}</Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
