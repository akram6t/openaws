"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAws, useConnection, accountIdOf } from "@/lib/connection";
import { Breadcrumbs, Container, KeyValue, PageHeader } from "@/components/ui";
import { LocalNote } from "@/components/iam";

export default function IamDashboard() {
  const aws = useAws();
  const { active } = useConnection();
  const [s, setS] = useState<any>({});
  const [me, setMe] = useState<any>();
  const [alias, setAlias] = useState<string>();
  useEffect(() => {
    aws("iam", "GetAccountSummary").then((d) => setS(d.SummaryMap ?? {})).catch(() => {});
    aws("sts", "GetCallerIdentity").then(setMe).catch(() => {});
    aws("iam", "ListAccountAliases").then((d) => setAlias(d.AccountAliases?.[0])).catch(() => {});
  }, [aws]);
  const card = (label: string, n: any, href: string) => (
    <Link href={href} className="rounded-xl border border-slate-200 p-4 hover:border-[#0972d3]"><div className="text-sm text-slate-600">{label}</div><div className="mt-1 text-3xl font-bold text-[#0972d3]">{n ?? 0}</div></Link>
  );
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Dashboard" }]} />
      <PageHeader title="IAM Dashboard" />
      <LocalNote />
      <Container title="IAM resources" description="Resources in this AWS account">
        <div className="grid gap-3 md:grid-cols-5">
          {card("User groups", s.Groups, "/iam/groups")}
          {card("Users", s.Users, "/iam/users")}
          {card("Roles", s.Roles, "/iam/roles")}
          {card("Policies", s.Policies, "/iam/policies")}
          {card("Identity providers", s.Providers, "/iam/identity-providers")}
        </div>
      </Container>
      <Container title="AWS Account">
        <KeyValue cols={3} items={[
          { label: "Account ID", value: me?.Account ?? accountIdOf(active), copy: me?.Account },
          { label: "Account alias", value: alias ?? "-" },
          { label: "Signed in as", value: me?.Arn ?? "-", copy: me?.Arn },
          { label: "Access key", value: active.accessKeyId },
          { label: "MFA devices", value: s.MFADevices ?? 0 },
          { label: "Server certificates", value: s.ServerCertificates ?? 0 },
        ]} />
      </Container>
      <Container title="Quotas">
        <KeyValue cols={4} items={[
          { label: "Users", value: `${s.Users ?? 0} / ${s.UsersQuota ?? "5000"}` }, { label: "Roles", value: `${s.Roles ?? 0} / ${s.RolesQuota ?? "1000"}` },
          { label: "Groups", value: `${s.Groups ?? 0} / ${s.GroupsQuota ?? "300"}` }, { label: "Policies", value: `${s.Policies ?? 0} / ${s.PoliciesQuota ?? "1500"}` },
        ]} />
      </Container>
    </div>
  );
}
