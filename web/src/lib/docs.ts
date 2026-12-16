import fs from "node:fs";
import path from "node:path";
import { Marked } from "marked";

export type NavItem = { slug: string; title: string };
export type NavGroup = { group: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { group: "Getting started", items: [
    { slug: "", title: "Introduction" },
    { slug: "installation", title: "Installation" },
    { slug: "dev-mode", title: "Development mode" },
    { slug: "configuration", title: "Configuration" },
  ] },
  { group: "Using the console", items: [
    { slug: "navigation", title: "Navigation and shortcuts" },
    { slug: "accounts-regions", title: "Accounts and regions" },
    { slug: "services-overview", title: "Service coverage" },
  ] },
  { group: "Service guides", items: [
    { slug: "s3", title: "Amazon S3" },
    { slug: "ec2", title: "Amazon EC2" },
    { slug: "lambda", title: "AWS Lambda" },
    { slug: "dynamodb", title: "Amazon DynamoDB" },
    { slug: "messaging", title: "SQS, SNS and EventBridge" },
    { slug: "security-services", title: "IAM, KMS, Secrets and SSM" },
    { slug: "observability", title: "CloudWatch and Logs" },
    { slug: "more-services", title: "Kinesis, Step Functions and more" },
  ] },
  { group: "Tools", items: [
    { slug: "sdk", title: "AWS SDK and IAM users" },
    { slug: "api-explorer", title: "API Explorer" },
    { slug: "resource-explorer", title: "Resource Explorer and System" },
  ] },
  { group: "Reference", items: [
    { slug: "http-api", title: "Console HTTP API" },
    { slug: "architecture", title: "Architecture" },
    { slug: "public-access", title: "Sharing and security" },
    { slug: "testing", title: "Testing" },
    { slug: "troubleshooting", title: "Troubleshooting" },
    { slug: "contributing", title: "Contributing" },
    { slug: "roadmap", title: "Roadmap" },
  ] },
];

export const FLAT = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })));

const DIR = path.join(process.cwd(), "content", "docs");

export type Heading = { id: string; text: string; level: number };
export type Doc = { slug: string; title: string; description: string; group: string; html: string; headings: Heading[] };

const slugify = (s: string) => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export function getDoc(slug: string): Doc | null {
  const file = path.join(DIR, `${slug || "index"}.md`);
  if (!fs.existsSync(file)) return null;
  let raw = fs.readFileSync(file, "utf8");
  const meta: Record<string, string> = {};
  const fm = raw.match(/^---\n([\s\S]*?)\n---\n/);
  if (fm) {
    fm[1].split("\n").forEach((l) => { const m = l.match(/^(\w+):\s*(.*)$/); if (m) meta[m[1]] = m[2].replace(/^"|"$/g, ""); });
    raw = raw.slice(fm[0].length);
  }
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  const headings: Heading[] = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading(text: string, level: number) {
        const id = slugify(text);
        if (level === 2 || level === 3) headings.push({ id, text: text.replace(/<[^>]+>/g, ""), level });
        return `<h${level} id="${id}"><a href="#${id}" class="no-underline">${text}</a></h${level}>`;
      },
      link(href: string, title: string | null | undefined, text: string) {
        let h = href;
        if (h.startsWith("/")) h = base + h;
        const ext = /^https?:/.test(h);
        return `<a href="${h}"${title ? ` title="${title}"` : ""}${ext ? ' target="_blank" rel="noreferrer"' : ""}>${text}</a>`;
      },
      image(href: string, _title: string | null, text: string) {
        return `<img src="${href.startsWith("/") ? base + href : href}" alt="${text}" loading="lazy" />`;
      },
    },
  });
  const html = marked.parse(raw) as string;
  const nav = FLAT.find((f) => f.slug === slug);
  return { slug, title: meta.title || nav?.title || slug, description: meta.description || "", group: nav?.group || "", html, headings };
}
