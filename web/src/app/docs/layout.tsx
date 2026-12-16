import { Navbar } from "@/components/Navbar";
import { DocsSidebar } from "@/components/DocsSidebar";
import { NAV } from "@/lib/docs";

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <div className="mx-auto flex max-w-[90rem] gap-10 px-5 pt-16">
        <aside className="sticky top-16 hidden h-[calc(100vh-4rem)] w-64 shrink-0 overflow-y-auto py-10 pr-2 lg:block">
          <DocsSidebar nav={NAV} />
        </aside>
        <main className="min-w-0 flex-1 py-10">{children}</main>
      </div>
    </>
  );
}
