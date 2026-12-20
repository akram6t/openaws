"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Breadcrumbs, Button, DataTable, Input, useToast } from "@/components/ui";
import { FormField, FormPage, Section } from "@/components/form";
import { PolicyPicker } from "@/components/iam";

export default function CreateGroupPage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState("");
  const [users, setUsers] = useState<any[]>();
  const [userSel, setUserSel] = useState<string[]>([]);
  const [policies, setPolicies] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => { aws("iam", "ListUsers", {}).then((d) => setUsers(d.Users ?? [])).catch(() => setUsers([])); }, [aws]);
  const err = !name ? "Enter a group name." : !/^[\w+=,.@-]{1,128}$/.test(name) ? "Up to 128 characters: letters, numbers and + = , . @ _ -" : "";
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "User groups", href: "/iam/groups" }, { label: "Create user group" }]} />
      <FormPage title="Create user group" actions={<><Button variant="link" onClick={() => router.push("/iam/groups")}>Cancel</Button><Button variant="primary" loading={busy} onClick={async () => {
        setTouched(true); if (err) return;
        setBusy(true);
        try {
          await aws("iam", "CreateGroup", { GroupName: name });
          for (const u of userSel) await aws("iam", "AddUserToGroup", { GroupName: name, UserName: u });
          for (const p of policies) await aws("iam", "AttachGroupPolicy", { GroupName: name, PolicyArn: p });
          toast.success(`${name} user group created.`); router.push(`/iam/groups/${encodeURIComponent(name)}`);
        } catch (e) { toast.error(e); setBusy(false); }
      }}>Create user group</Button></>}>
        <Section title="Name the group">
          <FormField label="User group name" description="Enter a meaningful name to identify this group." constraint="Maximum 128 characters. Use alphanumeric and '+=,.@-_' characters." error={touched ? err : ""}>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </FormField>
        </Section>
        <DataTable title={`Add users to the group - optional (${users?.length ?? 0})`} rows={users} loading={!users} rowKey={(u) => u.UserName} selectable="multi" selected={userSel} onSelect={setUserSel} pageSize={10}
          columns={[{ key: "UserName", header: "User name" }, { key: "Path", header: "Path" }]} />
        <PolicyPicker selected={policies} onChange={setPolicies} />
      </FormPage>
    </div>
  );
}
