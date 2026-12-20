"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, CopyButton, DataTable, Input, Modal, useToast } from "@/components/ui";
import { Checkbox, FormField, RadioGroup, ReviewList, Section, TagEditor, Tiles, Wizard } from "@/components/form";
import { PolicyPicker } from "@/components/iam";
import { attachedPolicies } from "@/lib/iam";

type PermMode = "group" | "copy" | "attach";

export default function CreateUserPage() {
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [path, setPath] = useState("/");
  const [consoleAccess, setConsoleAccess] = useState(false);
  const [pwMode, setPwMode] = useState<"auto" | "custom">("auto");
  const [pw, setPw] = useState("");
  const [reset, setReset] = useState(true);
  const [mode, setMode] = useState<PermMode>("group");
  const [groups, setGroups] = useState<any[]>();
  const [users, setUsers] = useState<any[]>();
  const [groupSel, setGroupSel] = useState<string[]>([]);
  const [copyFrom, setCopyFrom] = useState<string[]>([]);
  const [policies, setPolicies] = useState<string[]>([]);
  const [tags, setTags] = useState<{ Key: string; Value: string }[]>([]);
  const [makeKey, setMakeKey] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { password?: string; key?: any }>(null);
  useEffect(() => {
    aws("iam", "ListGroups", {}).then((d) => setGroups(d.Groups ?? [])).catch(() => setGroups([]));
    aws("iam", "ListUsers", {}).then((d) => setUsers(d.Users ?? [])).catch(() => setUsers([]));
  }, [aws]);
  const nameErr = !name ? "Enter a user name." : !/^[\w+=,.@-]{1,64}$/.test(name) ? "Up to 64 characters: A-Z, a-z, 0-9 and + = , . @ _ -" : (users ?? []).some((u) => u.UserName === name) ? "A user with this name already exists." : "";
  const genPw = () => Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*"[b % 64]).join("");

  const submit = async () => {
    setBusy(true);
    try {
      await aws("iam", "CreateUser", { UserName: name, Path: path || "/", Tags: tags.filter((t) => t.Key).length ? tags.filter((t) => t.Key) : undefined });
      const out: { password?: string; key?: any } = {};
      if (consoleAccess) {
        const password = pwMode === "auto" ? genPw() : pw;
        await aws("iam", "CreateLoginProfile", { UserName: name, Password: password, PasswordResetRequired: reset });
        out.password = password;
      }
      if (mode === "group") for (const g of groupSel) await aws("iam", "AddUserToGroup", { UserName: name, GroupName: g });
      if (mode === "copy" && copyFrom[0]) {
        const src = copyFrom[0];
        for (const g of (await aws("iam", "ListGroupsForUser", { UserName: src })).Groups ?? []) await aws("iam", "AddUserToGroup", { UserName: name, GroupName: g.GroupName });
        for (const p of await attachedPolicies(aws, "user", src)) await aws("iam", "AttachUserPolicy", { UserName: name, PolicyArn: p.PolicyArn });
      }
      if (mode === "attach") for (const arn of policies) await aws("iam", "AttachUserPolicy", { UserName: name, PolicyArn: arn });
      if (makeKey) out.key = (await aws("iam", "CreateAccessKey", { UserName: name })).AccessKey;
      toast.success(`User ${name} created successfully`);
      setDone(out);
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Users", href: "/iam/users" }, { label: "Create user" }]} />
      <Wizard steps={[{ title: "Specify user details" }, { title: "Set permissions" }, { title: "Review and create" }]} step={step} onStep={setStep} onCancel={() => router.push("/iam/users")} onSubmit={submit} submitLabel="Create user" busy={busy} canNext={step !== 0 || !nameErr}>
        {step === 0 && (
          <Section title="User details">
            <FormField label="User name" constraint="The user name can have up to 64 characters. Valid characters: A-Z, a-z, 0-9, and + = , . @ _ - (hyphen)" error={name ? nameErr : ""}>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </FormField>
            <FormField label="Path" optional constraint="Starts and ends with /, for example /developers/"><Input value={path} onChange={(e) => setPath(e.target.value)} /></FormField>
            <Checkbox checked={consoleAccess} onChange={setConsoleAccess} label="Provide user access to the AWS Management Console" description="Creates a login profile (password) for the user." />
            {consoleAccess && (
              <div className="space-y-3 pl-6">
                <FormField label="Console password">
                  <RadioGroup value={pwMode} onChange={setPwMode} items={[{ value: "auto", label: "Autogenerated password", description: "You can view the password after you create the user." }, { value: "custom", label: "Custom password", description: "At least 8 characters." }]} />
                </FormField>
                {pwMode === "custom" && <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} />}
                <Checkbox checked={reset} onChange={setReset} label="Users must create a new password at next sign-in" />
              </div>
            )}
            <Checkbox checked={makeKey} onChange={setMakeKey} label="Create an access key for programmatic access" description="Use it with the AWS CLI or SDK against LocalStack. The secret is shown once." />
          </Section>
        )}
        {step === 1 && (
          <>
            <Section title="Permissions options">
              <Tiles cols={3} value={mode} onChange={setMode} items={[
                { value: "group", label: "Add user to group", description: "Add user to an existing group, or create a new group. We recommend using groups to manage user permissions by job function." },
                { value: "copy", label: "Copy permissions", description: "Copy all group memberships and attached managed policies from an existing user." },
                { value: "attach", label: "Attach policies directly", description: "Attach a managed policy directly to a user. As a best practice, we recommend attaching policies to a group instead." },
              ]} />
            </Section>
            {mode === "group" && (
              <DataTable title={`User groups (${groups?.length ?? 0})`} rows={groups} loading={!groups} rowKey={(g) => g.GroupName} selectable="multi" selected={groupSel} onSelect={setGroupSel}
                actions={<Button onClick={() => window.open("/iam/groups/create", "_blank")}>Create group</Button>}
                emptyTitle="No groups" columns={[{ key: "GroupName", header: "Group name" }, { key: "Path", header: "Path" }, { key: "CreateDate", header: "Created", render: (g) => new Date(g.CreateDate).toLocaleString() }]} />
            )}
            {mode === "copy" && (
              <DataTable title="Users" rows={(users ?? []).filter((u) => u.UserName !== name)} loading={!users} rowKey={(u) => u.UserName} selectable="single" selected={copyFrom} onSelect={setCopyFrom}
                columns={[{ key: "UserName", header: "User name" }, { key: "Path", header: "Path" }]} />
            )}
            {mode === "attach" && <PolicyPicker selected={policies} onChange={setPolicies} />}
          </>
        )}
        {step === 2 && (
          <>
            <Section title="User details">
              <ReviewList items={[{ label: "User name", value: name }, { label: "Path", value: path }, { label: "Console access", value: consoleAccess ? `Enabled${reset ? ", reset required" : ""}` : "Disabled" }, { label: "Access key", value: makeKey ? "Create one" : "None" }]} />
            </Section>
            <Section title="Permissions summary">
              <ReviewList items={[
                { label: "Option", value: { group: "Add user to group", copy: "Copy permissions", attach: "Attach policies directly" }[mode] },
                { label: mode === "group" ? "Groups" : mode === "copy" ? "Copy from" : "Policies", value: (mode === "group" ? groupSel : mode === "copy" ? copyFrom : policies.map((a) => a.split("/").pop()!)).join(", ") || "None" },
              ]} />
            </Section>
            <Section title="Tags" optional><TagEditor value={tags} onChange={setTags} /></Section>
          </>
        )}
      </Wizard>
      <Modal open={!!done} onClose={() => router.push(`/iam/users/${encodeURIComponent(name)}`)} size="lg" title="Retrieve credentials" footer={<Button variant="primary" onClick={() => router.push(`/iam/users/${encodeURIComponent(name)}`)}>View user</Button>}>
        <Alert type="warning">This is the only time the password and secret access key can be viewed. Save them now.</Alert>
        {done?.password && <div className="flex items-center gap-2 text-sm"><b>Console password:</b><code>{done.password}</code><CopyButton text={done.password} /></div>}
        {done?.key && <>
          <div className="flex items-center gap-2 text-sm"><b>Access key ID:</b><code>{done.key.AccessKeyId}</code><CopyButton text={done.key.AccessKeyId} /></div>
          <div className="flex items-center gap-2 text-sm"><b>Secret access key:</b><code className="break-all">{done.key.SecretAccessKey}</code><CopyButton text={done.key.SecretAccessKey} /></div>
          <div className="flex items-center gap-2 text-sm"><Button onClick={() => {
            const blob = new Blob([`User name,Access key ID,Secret access key\n${name},${done.key.AccessKeyId},${done.key.SecretAccessKey}\n`], { type: "text/csv" });
            const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${name}_accessKeys.csv`; a.click();
          }}>Download .csv file</Button></div>
        </>}
      </Modal>
    </div>
  );
}
