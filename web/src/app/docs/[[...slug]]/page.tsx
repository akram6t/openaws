import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, Github } from "lucide-react";
import { FLAT, getDoc } from "@/lib/docs";
import { SITE } from "@/lib/site";

type P = { params: { slug?: string[] } };

export function generateStaticParams() {
  return FLAT.map((f) => ({ slug: f.slug ? [f.slug] : [] }));
}

export function generateMetadata({ params }: P): Metadata {
  const d = getDoc(params.slug?.[0] || "");
  return { title: d ? d.title : "Docs", description: d?.description };
}

export default function DocPage({ params }: P) {
  const slug = params.slug?.[0] || "";
  const doc = getDoc(slug);
  if (!doc) notFound();
  const idx = FLAT.findIndex((f) => f.slug === slug);
  const prev = FLAT[idx - 1];
  const next = FLAT[idx + 1];
  const href = (s: string) => `/docs/${s ? s + "/" : ""}`;
  return (
    <div className="flex gap-10">
      <article className="min-w-0 max-w-3xl flex-1">
        <p className="mb-2 text-sm font-semibold text-brand-600">{doc.group}</p>
        <div className="prose" dangerouslySetInnerHTML={{ __html: doc.html }} />
        <div className="mt-12 flex items-center justify-between border-t border-slate-200 pt-6 text-sm">
          <a href={`${SITE.repo}/edit/main/web/content/docs/${slug || "index"}.md`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-900"><Github className="h-4 w-4" /> Edit this page on GitHub</a>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {prev ? (
            <Link href={href(prev.slug)} className="group rounded-xl border border-slate-200 p-4 transition hover:border-brand-300 hover:shadow-md">
              <div className="flex items-center gap-1 text-xs text-slate-500"><ArrowLeft className="h-3.5 w-3.5" /> Previous</div>
              <div className="mt-1 font-semibold text-slate-900 group-hover:text-brand-700">{prev.title}</div>
            </Link>
          ) : <span />}
          {next && (
            <Link href={href(next.slug)} className="group rounded-xl border border-slate-200 p-4 text-right transition hover:border-brand-300 hover:shadow-md">
              <div className="flex items-center justify-end gap-1 text-xs text-slate-500">Next <ArrowRight className="h-3.5 w-3.5" /></div>
              <div className="mt-1 font-semibold text-slate-900 group-hover:text-brand-700">{next.title}</div>
            </Link>
          )}
        </div>
      </article>
      {doc.headings.length > 0 && (
        <aside className="sticky top-24 hidden h-fit w-56 shrink-0 xl:block">
          <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-900">On this page</h5>
          <ul className="mt-3 space-y-2 text-sm">
            {doc.headings.map((h) => (
              <li key={h.id} className={h.level === 3 ? "pl-3" : ""}><a href={`#${h.id}`} className="text-slate-500 hover:text-brand-700">{h.text}</a></li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}
