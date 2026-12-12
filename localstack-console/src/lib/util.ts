/* eslint-disable @typescript-eslint/no-explicit-any */
export function get(obj: any, path: string): any {
  if (path === "$") return obj;
  return path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
}

export function fmtBytes(n?: number) {
  if (n == null || isNaN(n)) return "-";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i ? 1 : 0)} ${u[i]}`;
}

export function fmtDate(d?: string | number | Date) {
  if (d == null || d === "") return "-";
  const n = typeof d === "number" && d < 1e12 ? d * 1000 : d;
  const date = new Date(n);
  if (isNaN(date.getTime())) return String(d);
  return date.toLocaleString(undefined, { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function fmtCell(v: any): string {
  if (v == null || v === "") return "-";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map((x) => (typeof x === "object" ? (x.Key ? `${x.Key}=${x.Value}` : JSON.stringify(x)) : String(x))).join(", ") || "-";
  if (typeof v === "object") return JSON.stringify(v);
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) return fmtDate(v);
  return String(v);
}

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function lastSegment(arn: string, sep = ":") {
  return arn?.split(sep).pop() ?? arn;
}

export function tryJson(s: string): { ok: true; value: any } | { ok: false; error: string } {
  try {
    return { ok: true, value: s.trim() ? JSON.parse(s) : {} };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export function pretty(v: any) {
  if (typeof v === "string") {
    try {
      return JSON.stringify(JSON.parse(v), null, 2);
    } catch {
      return v;
    }
  }
  return JSON.stringify(v, null, 2);
}

/** DynamoDB AttributeValue <-> plain JSON */
export function unmarshall(item: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(item ?? {})) out[k] = fromAttr(v);
  return out;
}
function fromAttr(v: any): any {
  if (v == null) return v;
  if ("S" in v) return v.S;
  if ("N" in v) return Number(v.N);
  if ("BOOL" in v) return v.BOOL;
  if ("NULL" in v) return null;
  if ("M" in v) return unmarshall(v.M);
  if ("L" in v) return v.L.map(fromAttr);
  if ("SS" in v) return v.SS;
  if ("NS" in v) return v.NS.map(Number);
  if ("B" in v) return v.B;
  if ("BS" in v) return v.BS;
  return v;
}
export function marshall(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj ?? {})) if (v !== undefined) out[k] = toAttr(v);
  return out;
}
function toAttr(v: any): any {
  if (v === null) return { NULL: true };
  if (typeof v === "string") return { S: v };
  if (typeof v === "number") return { N: String(v) };
  if (typeof v === "boolean") return { BOOL: v };
  if (Array.isArray(v)) return { L: v.map(toAttr) };
  if (typeof v === "object") return { M: marshall(v) };
  return { S: String(v) };
}

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}
