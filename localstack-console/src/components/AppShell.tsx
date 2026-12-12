"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Boxes, ChevronDown, Globe, LayoutGrid, Menu, Search, Settings, Star, Terminal, User, Activity, X, Code2, Wrench, BookOpen } from "lucide-react";
import { CATEGORIES, REGIONS, SERVICES, serviceHref } from "@/lib/services";
import { accountIdOf, CallLogEntry, onCall, useConnection, useLocalStack } from "@/lib/connection";
import { cx } from "@/lib/util";
import { navFor } from "@/lib/serviceNav";
import { ServiceIcon } from "./ServiceIcon";

const FAV_KEY = "lsconsole.favs.v1";

function useFavorites() {
  const [favs, setFavs] = useState<string[]>(["s3", "dynamodb", "lambda", "sqs", "iam"]);
  useEffect(() => {
    const raw = localStorage.getItem(FAV_KEY);
    if (raw) setFavs(JSON.parse(raw));
    const h = () => { const r = localStorage.getItem(FAV_KEY); if (r) setFavs(JSON.parse(r)); };
    window.addEventListener("openaws-favs", h);
    return () => window.removeEventListener("openaws-favs", h);
  }, []);
  const toggle = (id: string) => {
    const next = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
    setFavs(next);
    localStorage.setItem(FAV_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("openaws-favs"));
  };
  return { favs, toggle };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [sideOpen, setSideOpen] = useState(true);
  const [logOpen, setLogOpen] = useState(false);
  return (
    <div className="flex min-h-screen flex-col bg-[#f2f3f3]">
      <TopNav onToggleSide={() => setSideOpen((s) => !s)} onToggleLog={() => setLogOpen((s) => !s)} />
      <FavoritesBar />
      <div className="flex flex-1">
        {sideOpen && <SideNav onClose={() => setSideOpen(false)} />}
        <main className={cx("min-w-0 flex-1 px-6 py-5 md:px-8", logOpen && "pb-72")}>{children}</main>
      </div>
      <ActivityDrawer open={logOpen} onClose={() => setLogOpen(false)} />
    </div>
  );
}

function TopNav({ onToggleSide, onToggleLog }: { onToggleSide: () => void; onToggleLog: () => void }) {
  const { active, profiles, setActive, setRegion } = useConnection();
  const health = useLocalStack("health", 15000);
  const [menu, setMenu] = useState<null | "services" | "region" | "account">(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(null);
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, []);
  const up = !health.error && !!health.data;

  return (
    <header ref={ref} className="sticky top-0 z-40 flex h-12 items-center gap-2 bg-[#0f1b2a] px-3 text-white shadow">
      <button onClick={onToggleSide} className="rounded p-1.5 hover:bg-white/10"><Menu className="h-5 w-5" /></button>
      <Link href="/" className="flex items-center gap-2 pr-2">
        <span className="flex h-7 w-7 items-center justify-center rounded bg-gradient-to-br from-[#ff9900] to-[#ec7211] text-[#0f1b2a]"><Boxes className="h-4 w-4" /></span>
        <span className="hidden text-[15px] font-bold tracking-tight sm:block">Open<span className="text-[#ff9900]">AWS</span></span>
      </Link>
      <div className="relative">
        <button onClick={() => setMenu(menu === "services" ? null : "services")} className="flex items-center gap-1 rounded px-2 py-1.5 text-sm font-semibold hover:bg-white/10">
          <LayoutGrid className="h-4 w-4" /> Services
        </button>
        {menu === "services" && <ServicesMenu onClose={() => setMenu(null)} />}
      </div>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-1">
        <Link href="/docs" title="Documentation" className="hidden items-center gap-1 rounded px-2 py-1.5 text-sm hover:bg-white/10 md:flex"><BookOpen className="h-4 w-4" /> Docs</Link>
        <Link href="/explorer" title="API Explorer" className="hidden items-center gap-1 rounded px-2 py-1.5 text-sm hover:bg-white/10 md:flex"><Code2 className="h-4 w-4" /> API Explorer</Link>
        <button onClick={onToggleLog} title="API activity" className="rounded p-1.5 hover:bg-white/10"><Terminal className="h-4 w-4" /></button>
        <Link href="/system" title="LocalStack system" className="flex items-center gap-1.5 rounded px-2 py-1.5 text-xs hover:bg-white/10">
          <span className={cx("h-2 w-2 rounded-full", health.loading && !health.data ? "bg-slate-400" : up ? "bg-green-400" : "bg-red-500")} />
          <span className="hidden lg:inline">{up ? `LocalStack ${health.data?.version ?? ""}` : "Disconnected"}</span>
        </Link>
        <div className="relative">
          <button onClick={() => setMenu(menu === "region" ? null : "region")} className="flex items-center gap-1 rounded px-2 py-1.5 text-sm hover:bg-white/10">
            <Globe className="h-4 w-4" /> {active.region} <ChevronDown className="h-3.5 w-3.5" />
          </button>
          {menu === "region" && (
            <div className="absolute right-0 mt-1 max-h-96 w-56 overflow-y-auto rounded-lg bg-white py-1 text-slate-800 shadow-xl">
              {REGIONS.map((r) => (
                <button key={r} onClick={() => { setRegion(r); setMenu(null); }} className={cx("block w-full px-4 py-1.5 text-left text-sm hover:bg-slate-100", r === active.region && "font-bold text-[#0972d3]")}>{r}</button>
              ))}
            </div>
          )}
        </div>
        <div className="relative">
          <button onClick={() => setMenu(menu === "account" ? null : "account")} className="flex items-center gap-1.5 rounded px-2 py-1.5 text-sm hover:bg-white/10">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: active.color }} />
            <User className="h-4 w-4" />
            <span className="hidden max-w-[160px] truncate md:inline">{active.name}</span>
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          {menu === "account" && (
            <div className="absolute right-0 mt-1 w-80 rounded-lg bg-white py-2 text-slate-800 shadow-xl">
              <div className="px-4 pb-2 text-xs font-semibold uppercase text-slate-500">Switch account</div>
              {profiles.map((p) => (
                <button key={p.id} onClick={() => { setActive(p.id); setMenu(null); }} className={cx("flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-slate-100", p.id === active.id && "bg-[#f2f8fd]")}>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
                  <span className="flex-1 truncate">{p.name}</span>
                  <span className="font-mono text-xs text-slate-500">{accountIdOf(p)}</span>
                </button>
              ))}
              <div className="mt-2 border-t pt-2">
                <Link href="/accounts" onClick={() => setMenu(null)} className="flex items-center gap-2 px-4 py-2 text-sm text-[#0972d3] hover:bg-slate-100"><Settings className="h-4 w-4" /> Manage accounts & connections</Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

function ServicesMenu({ onClose }: { onClose: () => void }) {
  const { favs, toggle } = useFavorites();
  const [q, setQ] = useState("");
  const list = SERVICES.filter((s) => (s.name + s.short + s.description).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="absolute left-0 mt-1 w-[880px] max-w-[95vw] rounded-lg bg-white p-4 text-slate-800 shadow-2xl">
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search services" className="mb-3 w-full rounded border border-slate-300 px-3 py-1.5 text-sm" />
      <div className="grid max-h-[65vh] grid-cols-1 gap-x-6 gap-y-4 overflow-y-auto md:grid-cols-3">
        {CATEGORIES.map((c) => {
          const items = list.filter((s) => s.category === c);
          if (!items.length) return null;
          return (
            <div key={c}>
              <div className="mb-1 text-xs font-bold uppercase text-slate-500">{c}</div>
              {items.map((s) => (
                <div key={s.id} className="group flex items-center gap-2 rounded px-1 py-1 hover:bg-slate-100">
                  <ServiceIcon id={s.id} size={22} />
                  <Link href={serviceHref(s)} onClick={onClose} className="flex-1 text-sm">{s.name}</Link>
                  <button onClick={() => toggle(s.id)} className={cx(favs.includes(s.id) ? "text-[#ff9900]" : "text-slate-300 opacity-0 group-hover:opacity-100")}><Star className="h-3.5 w-3.5" fill={favs.includes(s.id) ? "currentColor" : "none"} /></button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const results = useMemo(() => {
    if (!q) return [];
    const lq = q.toLowerCase();
    const svc = SERVICES.filter((s) => (s.name + " " + s.short + " " + s.id).toLowerCase().includes(lq)).map((s) => ({ label: s.name, sub: s.description, href: serviceHref(s), id: s.id }));
    const extra = [
      { label: "API Explorer", sub: "Call any operation of any service", href: "/explorer", id: "explorer" },
      { label: "Accounts", sub: "Manage accounts and connections", href: "/accounts", id: "accounts" },
      { label: "Resource Explorer", sub: "All resources across services", href: "/resources", id: "resources" },
      { label: "System", sub: "LocalStack health, info and control", href: "/system", id: "system" },
      { label: "Documentation", sub: "Setup, guides and reference", href: "/docs", id: "docs" },
    ].filter((x) => x.label.toLowerCase().includes(lq));
    return [...svc, ...extra].slice(0, 8);
  }, [q]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.altKey && e.key === "s") || (e.key === "/" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement))) {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  return (
    <div className="relative mx-2 hidden max-w-xl flex-1 md:block">
      <Search className="absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
      <input
        id="global-search"
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setIdx(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setIdx((i) => Math.min(i + 1, results.length - 1));
          if (e.key === "ArrowUp") setIdx((i) => Math.max(i - 1, 0));
          if (e.key === "Enter" && results[idx]) { router.push(results[idx].href); setQ(""); setOpen(false); }
        }}
        placeholder="Search services, features  [Alt+S]"
        className="w-full rounded-md border border-slate-500 bg-[#16222f] py-1.5 pl-8 pr-3 text-sm text-white placeholder:text-slate-400 focus:border-[#ff9900] focus:outline-none"
      />
      {open && results.length > 0 && (
        <div className="absolute mt-1 w-full overflow-hidden rounded-lg bg-white text-slate-800 shadow-2xl">
          {results.map((r, i) => (
            <Link key={r.id} href={r.href} onClick={() => { setQ(""); setOpen(false); }} className={cx("flex items-center gap-3 px-3 py-2", i === idx ? "bg-[#f2f8fd]" : "hover:bg-slate-50")}>
              <ServiceIcon id={r.id} size={24} />
              <div><div className="text-sm font-semibold">{r.label}</div><div className="text-xs text-slate-500">{r.sub}</div></div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function SideNav({ onClose }: { onClose: () => void }) {
  const pathname = usePathname();
  const svcNav = navFor(pathname);
  if (svcNav) return <ServiceSideNav nav={svcNav} pathname={pathname} onClose={onClose} />;
  return <GlobalSideNav pathname={pathname} />;
}

function ServiceSideNav({ nav, pathname, onClose }: { nav: NonNullable<ReturnType<typeof navFor>>; pathname: string; onClose: () => void }) {
  const search = typeof window !== "undefined" ? window.location.search : "";
  const isActive = (href: string, exact?: boolean) => {
    const [path, qs] = href.split("?");
    if (qs) return pathname === path && search.includes(qs);
    return exact ? pathname === path : pathname === path || pathname.startsWith(path + "/");
  };
  // pick the most specific active link so parents don't highlight too
  const all = nav.sections.flatMap((s) => s.links);
  const best = all.filter((l) => isActive(l.href, l.exact)).sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <aside className="sticky top-[5.25rem] hidden h-[calc(100vh-5.25rem)] w-[270px] shrink-0 overflow-y-auto border-r border-slate-200 bg-white md:block">
      <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
        <Link href={nav.home} className="text-lg font-bold leading-tight text-slate-900 hover:text-[#0972d3]">{nav.title}</Link>
        <button onClick={onClose} title="Close navigation" className="mt-0.5 rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
      </div>
      <nav className="py-3">
        {nav.sections.map((sec, i) => (
          <div key={i} className={cx(i > 0 && "mt-3 border-t border-slate-200 pt-3")}>
            {sec.title && <div className="px-6 pb-1 text-sm font-bold text-slate-900">{sec.title}</div>}
            {sec.links.map((l) => (
              <Link key={l.href} href={l.href} className={cx("block py-1 pr-4 text-sm", sec.title ? "pl-9" : "pl-6", l === best ? "font-bold text-[#0972d3]" : "text-slate-700 hover:text-[#0972d3]")}>{l.label}</Link>
            ))}
          </div>
        ))}
        <div className="mt-3 border-t border-slate-200 px-6 pt-3">
          <Link href="/" className="block py-1 text-sm text-slate-700 hover:text-[#0972d3]">Console Home</Link>
          <Link href="/docs" className="block py-1 text-sm text-slate-700 hover:text-[#0972d3]">Documentation</Link>
        </div>
      </nav>
    </aside>
  );
}

function FavoritesBar() {
  const { favs } = useFavorites();
  const favServices = SERVICES.filter((s) => favs.includes(s.id));
  return (
    <div className="sticky top-12 z-30 flex h-9 items-center gap-1 overflow-x-auto border-t border-white/10 bg-[#192534] px-3 text-[13px] text-slate-200">
      {favServices.length === 0 && <span className="text-slate-400">Star services in the Services menu to pin them here.</span>}
      {favServices.map((s) => (
        <Link key={s.id} href={serviceHref(s)} className="flex shrink-0 items-center gap-1.5 rounded px-2 py-1 hover:bg-white/10">
          <ServiceIcon id={s.id} size={16} /> {s.short}
        </Link>
      ))}
    </div>
  );
}

function GlobalSideNav({ pathname }: { pathname: string }) {
  const { favs } = useFavorites();
  const [showAll, setShowAll] = useState(false);
  const link = (href: string, label: React.ReactNode, key: string) => {
    const act = href === "/" ? pathname === "/" : pathname.startsWith(href);
    return (
      <Link key={key} href={href} className={cx("flex items-center gap-2 rounded-md px-3 py-1.5 text-sm", act ? "bg-[#f2f8fd] font-bold text-[#0972d3]" : "text-slate-700 hover:bg-slate-100")}>
        {label}
      </Link>
    );
  };
  const favServices = SERVICES.filter((s) => favs.includes(s.id));
  return (
    <aside className="sticky top-[5.25rem] hidden h-[calc(100vh-5.25rem)] w-60 shrink-0 overflow-y-auto border-r border-slate-200 bg-white py-4 md:block">
      <div className="space-y-0.5 px-2">
        {link("/", <><Activity className="h-4 w-4" /> Console Home</>, "home")}
        {link("/resources", <><Boxes className="h-4 w-4" /> Resource Explorer</>, "res")}
        {link("/explorer", <><Code2 className="h-4 w-4" /> API Explorer</>, "exp")}
        {link("/accounts", <><User className="h-4 w-4" /> Accounts</>, "acc")}
        {link("/system", <><Wrench className="h-4 w-4" /> LocalStack System</>, "sys")}
        {link("/docs", <><BookOpen className="h-4 w-4" /> Documentation</>, "docs")}
      </div>
      <div className="mt-5 px-5 text-xs font-bold uppercase text-slate-500">Favorites</div>
      <div className="mt-1 space-y-0.5 px-2">
        {favServices.map((s) => link(serviceHref(s), <><ServiceIcon id={s.id} size={18} /> {s.short}</>, s.id))}
      </div>
      <button onClick={() => setShowAll((x) => !x)} className="mt-5 flex w-full items-center justify-between px-5 text-xs font-bold uppercase text-slate-500">
        All services <ChevronDown className={cx("h-3.5 w-3.5 transition", showAll && "rotate-180")} />
      </button>
      {showAll && (
        <div className="mt-1 space-y-0.5 px-2">
          {SERVICES.map((s) => link(serviceHref(s), <><ServiceIcon id={s.id} size={18} /> {s.short}</>, "all-" + s.id))}
        </div>
      )}
    </aside>
  );
}

function ActivityDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [log, setLog] = useState<CallLogEntry[]>([]);
  useEffect(() => onCall((e) => setLog((l) => [e, ...l].slice(0, 300))), []);
  if (!open) return null;
  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 h-64 border-t-4 border-[#ff9900] bg-[#0f1b2a] text-slate-200 shadow-2xl">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-sm">
        <span className="flex items-center gap-2 font-semibold"><Terminal className="h-4 w-4" /> API activity <span className="text-slate-400">({log.length})</span></span>
        <div className="flex gap-3">
          <button onClick={() => setLog([])} className="text-xs text-slate-400 hover:text-white">Clear</button>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
      </div>
      <div className="h-[calc(100%-37px)] overflow-y-auto px-4 py-2 font-mono text-xs leading-6">
        {log.length === 0 && <div className="text-slate-500">No API calls yet. Every SDK call made by the console shows up here.</div>}
        {log.map((e) => (
          <div key={e.id} className="flex gap-3">
            <span className="text-slate-500">{new Date(e.at).toLocaleTimeString()}</span>
            <span className={e.ok ? "text-green-400" : "text-red-400"}>{e.ok ? "OK " : "ERR"}</span>
            <span className="w-28 text-[#ff9900]">{e.service}</span>
            <span className="w-72 truncate">{e.operation}</span>
            <span className="w-16 text-right text-slate-400">{e.ms}ms</span>
            {e.error && <span className="truncate text-red-300">{e.error}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
