import { asset } from "@/lib/site";
export function BrowserFrame({ src, alt, url = "localhost:3000", className = "" }: { src: string; alt: string; url?: string; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-xl border border-slate-200/70 bg-white ${className}`}>
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-100/90 px-3 py-2">
        <span className="h-3 w-3 rounded-full bg-[#ff5f57]" /><span className="h-3 w-3 rounded-full bg-[#febc2e]" /><span className="h-3 w-3 rounded-full bg-[#28c840]" />
        <div className="mx-auto w-1/2 truncate rounded-md bg-white px-3 py-1 text-center font-mono text-[11px] text-slate-500 ring-1 ring-slate-200">{url}</div>
        <span className="w-12" />
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset(src)} alt={alt} className="block w-full" loading="lazy" />
    </div>
  );
}
