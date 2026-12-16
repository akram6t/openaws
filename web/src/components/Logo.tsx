import Link from "next/link";
export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-brand-400 to-orange-600 text-white shadow-md">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.5 19a4.5 4.5 0 1 0-1.3-8.8A6 6 0 1 0 6 17.7" /><path d="M8 19h9.5" /></svg>
      </span>
      <span className={dark ? "text-white" : "text-slate-900"}>Open<span className="text-brand-500">AWS</span></span>
    </Link>
  );
}
