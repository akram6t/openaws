import Link from "next/link";
import { Logo } from "./Logo";
import { SITE } from "@/lib/site";

export function Footer() {
  const cols = [
    { title: "Product", links: [["Features", "/#features"], ["Screenshots", "/#screenshots"], ["Quick start", "/#quick-start"], ["Roadmap", "/docs/roadmap/"]] },
    { title: "Docs", links: [["Introduction", "/docs/"], ["Installation", "/docs/installation/"], ["Service guides", "/docs/s3/"], ["Configuration", "/docs/configuration/"]] },
    { title: "Community", links: [["GitHub", SITE.repo], ["Issues", `${SITE.repo}/issues`], ["Contributing", "/docs/contributing/"], ["License (MIT)", `${SITE.repo}/blob/main/LICENSE`]] },
  ];
  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 md:grid-cols-5">
        <div className="md:col-span-2">
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-6 text-slate-600">{SITE.description}</p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-900">{c.title}</h4>
            <ul className="mt-4 space-y-2.5">
              {c.links.map(([l, h]) => (
                <li key={l}>{h.startsWith("http") ? <a href={h} target="_blank" rel="noreferrer" className="text-sm text-slate-600 hover:text-brand-700">{l}</a> : <Link href={h} className="text-sm text-slate-600 hover:text-brand-700">{l}</Link>}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-slate-200">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-5 py-6 text-xs text-slate-500 md:flex-row">
          <p>© {new Date().getFullYear()} OpenAWS · Made with ☕ by <a href={SITE.authorUrl} className="font-medium text-slate-700 hover:text-brand-700">{SITE.author}</a></p>
          <p>Not affiliated with Amazon Web Services or LocalStack. AWS is a trademark of Amazon.com, Inc.</p>
        </div>
      </div>
    </footer>
  );
}
