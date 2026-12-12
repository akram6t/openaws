"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

/** A connection profile = one LocalStack "account". In LocalStack the 12-digit access key id IS the account id. */
export interface Profile {
  id: string;
  name: string;
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  color: string;
}

export const DEFAULT_PROFILE: Profile = {
  id: "default",
  name: "Default (000000000000)",
  endpoint: "http://localhost:4566",
  region: "us-east-1",
  accessKeyId: "test",
  secretAccessKey: "test",
  color: "#ff9900",
};

export function accountIdOf(p: Pick<Profile, "accessKeyId">) {
  return /^\d{12}$/.test(p.accessKeyId) ? p.accessKeyId : "000000000000";
}

interface Ctx {
  profiles: Profile[];
  active: Profile;
  setActive: (id: string) => void;
  setRegion: (region: string) => void;
  saveProfile: (p: Profile) => void;
  deleteProfile: (id: string) => void;
  headers: Record<string, string>;
  ready: boolean;
}

const ConnectionContext = createContext<Ctx | null>(null);
const LS_KEY = "lsconsole.profiles.v1";
const LS_ACTIVE = "lsconsole.active.v1";

export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [profiles, setProfiles] = useState<Profile[]>([DEFAULT_PROFILE]);
  const [activeId, setActiveId] = useState("default");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Profile[];
        if (parsed.length) setProfiles(parsed);
      }
      const a = localStorage.getItem(LS_ACTIVE);
      if (a) setActiveId(a);
    } catch {}
    setReady(true);
  }, []);

  const persist = (list: Profile[], act = activeId) => {
    localStorage.setItem(LS_KEY, JSON.stringify(list));
    localStorage.setItem(LS_ACTIVE, act);
  };

  const active = profiles.find((p) => p.id === activeId) ?? profiles[0] ?? DEFAULT_PROFILE;

  const value = useMemo<Ctx>(
    () => ({
      profiles,
      active,
      ready,
      setActive: (id) => {
        setActiveId(id);
        persist(profiles, id);
      },
      setRegion: (region) => {
        const list = profiles.map((p) => (p.id === active.id ? { ...p, region } : p));
        setProfiles(list);
        persist(list, active.id);
      },
      saveProfile: (p) => {
        const exists = profiles.some((x) => x.id === p.id);
        const list = exists ? profiles.map((x) => (x.id === p.id ? p : x)) : [...profiles, p];
        setProfiles(list);
        persist(list);
      },
      deleteProfile: (id) => {
        const list = profiles.filter((x) => x.id !== id);
        const safe = list.length ? list : [DEFAULT_PROFILE];
        const act = id === activeId ? safe[0].id : activeId;
        setProfiles(safe);
        setActiveId(act);
        persist(safe, act);
      },
      headers: {
        "x-ls-endpoint": active.endpoint,
        "x-ls-region": active.region,
        "x-ls-access-key": active.accessKeyId,
        "x-ls-secret-key": active.secretAccessKey,
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profiles, active, ready],
  );

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export function useConnection() {
  const c = useContext(ConnectionContext);
  if (!c) throw new Error("useConnection outside provider");
  return c;
}

export class AwsError extends Error {
  constructor(public name: string, message: string, public status?: number) {
    super(message);
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface CallLogEntry {
  id: number;
  at: number;
  service: string;
  operation: string;
  ok: boolean;
  ms: number;
  error?: string;
}

const listeners = new Set<(e: CallLogEntry) => void>();
let seq = 0;
export function onCall(fn: (e: CallLogEntry) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function useAws() {
  const { headers } = useConnection();
  return useCallback(
    async <T = any,>(service: string, operation: string, input: Record<string, unknown> = {}, opts: { region?: string } = {}): Promise<T> => {
      const t = performance.now();
      const r = await fetch("/api/aws", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers, ...(opts.region ? { "x-ls-region": opts.region } : {}) },
        body: JSON.stringify({ service, operation, input }),
      });
      const body = await r.json().catch(() => ({ error: { name: "BadResponse", message: `HTTP ${r.status}` } }));
      const entry: CallLogEntry = { id: ++seq, at: Date.now(), service, operation, ok: r.ok, ms: Math.round(performance.now() - t), error: body?.error?.message };
      listeners.forEach((l) => l(entry));
      if (!r.ok || body.error) throw new AwsError(body.error?.name ?? "Error", body.error?.message ?? "Request failed", r.status);
      return body.data as T;
    },
    [headers],
  );
}

/** Minimal data-fetching hook bound to the active connection. */
export function useAwsQuery<T = any>(
  service: string | null,
  operation: string,
  input: Record<string, unknown> = {},
  opts: { refreshMs?: number; select?: (d: any) => T } = {},
) {
  const aws = useAws();
  const { headers, ready } = useConnection();
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState<AwsError | null>(null);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify([service, operation, input, headers]);
  const selectRef = useRef(opts.select);
  selectRef.current = opts.select;

  const run = useCallback(async () => {
    if (!service || !ready) return;
    setLoading(true);
    try {
      const d = await aws(service, operation, input);
      setData(selectRef.current ? selectRef.current(d) : d);
      setError(null);
    } catch (e) {
      setError(e as AwsError);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  useEffect(() => {
    run();
    if (opts.refreshMs) {
      const t = setInterval(run, opts.refreshMs);
      return () => clearInterval(t);
    }
  }, [run, opts.refreshMs]);

  return { data, error, loading, refresh: run, setData };
}

/** Fetch every page of a paginated list operation. */
export async function paginate(
  aws: ReturnType<typeof useAws>,
  service: string,
  op: string,
  input: Record<string, unknown>,
  itemsKey: string,
  tokenIn = "NextToken",
  tokenOut = "NextToken",
  max = 20,
) {
  const all: any[] = [];
  let token: string | undefined;
  for (let i = 0; i < max; i++) {
    const d = await aws(service, op, { ...input, ...(token ? { [tokenIn]: token } : {}) });
    all.push(...(d[itemsKey] ?? []));
    token = d[tokenOut];
    if (!token) break;
  }
  return all;
}

export function useLocalStack(path = "health", refreshMs?: number) {
  const { headers, ready } = useConnection();
  const [data, setData] = useState<any>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const run = useCallback(async () => {
    if (!ready) return;
    setLoading(true);
    try {
      const r = await fetch(`/api/localstack?path=${encodeURIComponent(path)}`, { headers });
      const b = await r.json();
      if (!r.ok) throw new Error(b?.error?.message ?? `HTTP ${r.status}`);
      setData(b.data);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, JSON.stringify(headers), ready]);
  useEffect(() => {
    run();
    if (refreshMs) {
      const t = setInterval(run, refreshMs);
      return () => clearInterval(t);
    }
  }, [run, refreshMs]);
  return { data, error, loading, refresh: run };
}
