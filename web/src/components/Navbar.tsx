"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Github, Menu, X, Star } from "lucide-react";
import { Logo } from "./Logo";
import { SITE } from "@/lib/site";

const LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#screenshots", label: "Screenshots" },
  { href: "/#quick-start", label: "Quick start" },
  { href: "/docs/", label: "Docs" },
];

export function Navbar({ dark = false }: { dark?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 10);
    on(); window.addEventListener("scroll", on); return () => window.removeEventListener("scroll", on);
  }, []);
  const solid = scrolled || !dark;
  return (
    <header className={`fixed inset-x-0 top-0 z-50 transition-all ${solid ? "border-b border-slate-200/80 bg-white/85 backdrop-blur-xl" : "bg-transparent"}`}>
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5">
        <Logo dark={!solid} />
        <div className="hidden items-center gap-8 md:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={`text-sm font-medium transition ${solid ? "text-slate-600 hover:text-slate-900" : "text-slate-300 hover:text-white"}`}>{l.label}</Link>
          ))}
        </div>
        <div className="hidden items-center gap-3 md:flex">
          <a href={SITE.repo} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${solid ? "border border-slate-200 text-slate-700 hover:bg-slate-50" : "border border-white/15 text-white hover:bg-white/10"}`}>
            <Github className="h-4 w-4" /> Star on GitHub <Star className="h-3.5 w-3.5 fill-brand-500 text-brand-500" />
          </a>
        </div>
        <button className={`md:hidden ${solid ? "text-slate-800" : "text-white"}`} onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</button>
      </nav>
      {open && (
        <div className="border-t border-slate-200 bg-white px-5 py-4 md:hidden">
          {LINKS.map((l) => <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block py-2 text-sm font-medium text-slate-700">{l.label}</Link>)}
          <a href={SITE.repo} className="mt-2 block py-2 text-sm font-semibold text-brand-700">GitHub →</a>
        </div>
      )}
    </header>
  );
}
