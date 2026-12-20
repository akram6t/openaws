"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useAws } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, ConfirmDelete, Container, CopyButton, DataTable, Field, Input, KeyValue, Modal, PageHeader, Spinner, StatusText, Tabs, Textarea, useToast } from "@/components/ui";
import { Checkbox, RadioGroup } from "@/components/form";
import { IamTags, PermissionsPanel } from "@/components/iam";
import { ago, deleteUser } from "@/lib/iam";
import { fmtDate } from "@/lib/util";

export default function UserPage() {
  return <Suspense><UserDetail /></Suspense>;
}

function UserDetail() {
  const { name: raw } = useParams<{ name: string }>();
  const name = decodeURIComponent(raw);
  const aws = useAws();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const tab = params.get("tab") ?? "permissions";
  const [user, setUser] = useState<any>();
  const [error, setError] = useState<any>();
  const [del, setDel] = useState(false);
  const load = useCallback(() => aws("iam", "GetUser", { UserName: name }).then((d) => { setUser(d.User); setError(null); }).catch(setError), [aws, name]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "IAM", href: "/iam" }, { label: "Users", href: "/iam/users" }, { label: name }]} />
      <PageHeader title={name} actions={<Button onClick={() => setDel(true)}>Delete</Button>} />
      {error && <Alert type="error" title={error.name}>{error.message}</Alert>}
      {!user && !error && <Spinner />}
      {user && (
        <Container title="Summary">
          <KeyValue cols={3} items={[
            { label: "ARN", value: user.Arn, copy: user.Arn }, { label: "Created", value: fmtDate(user.CreateDate) }, { label: "User ID", value: user.UserId },
            { label: "Path", value: user.Path }, { label: "Last console sign-in", value: user.PasswordLastUsed ? fmtDate(user.PasswordLastUsed) : "Never" }, { label: "Permissions boundary", value: user.PermissionsBoundary?.PermissionsBoundaryArn ?? "Not set" },
          ]} />
        </Container>
      )}
      <Tabs active={tab} onChange={(t) => router.replace(`/iam/users/${encodeURIComponent(name)}?tab=${t}`, { scroll: false })} tabs={[{ id: "permissions", label: "Permissions" }, { id: "groups", label: "Groups" }, { id: "tags", label: "Tags" }, { id: "credentials", label: "Security credentials" }]} />
      {tab === "permissions" && <PermissionsPanel kind="user" name={name} />}
      {tab === "groups" && <UserGroups user={name} />}
      {tab === "tags" && <IamTags kind="User" id={name} />}
      {tab === "credentials" && <Credentials user={name} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title={`Delete ${name}?`} resource={name} word="confirm" onConfirm={async () => {
        try { await deleteUser(aws, name); toast.success(`User ${name} deleted`); router.push("/iam/users"); } catch (e) { toast.error(e); }
      }}><p className="text-sm text-slate-600">Access keys, login profile, group memberships and policies are removed first.</p></ConfirmDelete>
    </div>
  );
}

function UserGroups({ user }: { user: string }) {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [all, setAll] = useState<any[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [add, setAdd] = useState(false);
  const [pick, setPick] = useState<string[]>([]);
  const load = useCallback(() => aws("iam", "ListGroupsForUser", { UserName: user }).then((d) => setRows(d.Groups ?? [])).catch(toast.error), [aws, user, toast.error]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (add) aws("iam", "ListGroups", {}).then((d) => setAll(d.Groups ?? [])).catch(() => {}); }, [add, aws]);
  return (
    <>
      <DataTable title={`User groups membership (${rows?.length ?? 0})`} rows={rows} rowKey={(g) => g.GroupName} selectable="multi" selected={sel} onSelect={setSel} onRefresh={load}
        actions={<><Button disabled={!sel.length} onClick={async () => { try { for (const g of sel) await aws("iam", "RemoveUserFromGroup", { UserName: user, GroupName: g }); setSel([]); load(); toast.success("Removed from group"); } catch (e) { toast.error(e); } }}>Remove</Button><Button variant="primary" onClick={() => { setPick([]); setAdd(true); }}>Add user to groups</Button></>}
        columns={[{ key: "GroupName", header: "Group name", render: (g) => <Link className="text-[#0972d3] hover:underline" href={`/iam/groups/${encodeURIComponent(g.GroupName)}`}>{g.GroupName}</Link> }, { key: "Path", header: "Path" }, { key: "Arn", header: "ARN" }]} />
      <Modal open={add} onClose={() => setAdd(false)} size="lg" title="Add user to groups" footer={<><Button variant="link" onClick={() => setAdd(false)}>Cancel</Button><Button variant="primary" disabled={!pick.length} onClick={async () => { try { for (const g of pick) await aws("iam", "AddUserToGroup", { UserName: user, GroupName: g }); setAdd(false); load(); toast.success("Added to groups"); } catch (e) { toast.error(e); } }}>Add to groups</Button></>}>
        <DataTable rows={all.filter((g) => !(rows ?? []).some((r) => r.GroupName === g.GroupName))} rowKey={(g) => g.GroupName} selectable="multi" selected={pick} onSelect={setPick} columns={[{ key: "GroupName", header: "Group name" }, { key: "Path", header: "Path" }]} />
      </Modal>
    </>
  );
}

function Credentials({ user }: { user: string }) {
  const aws = useAws();
  const toast = useToast();
  const [keys, setKeys] = useState<any[]>();
  const [last, setLast] = useState<Record<string, any>>({});
  const [login, setLogin] = useState<any>(undefined);
  const [newKey, setNewKey] = useState<any>(null);
  const [pwModal, setPwModal] = useState(false);
  const [pwMode, setPwMode] = useState<"auto" | "custom">("auto");
  const [pw, setPw] = useState("");
  const [reset, setReset] = useState(true);
  const [shownPw, setShownPw] = useState("");
  const [ssh, setSsh] = useState<any[]>();
  const [sshOpen, setSshOpen] = useState(false);
  const [sshBody, setSshBody] = useState("");
  const load = useCallback(() => {
    aws("iam", "ListAccessKeys", { UserName: user }).then(async (d) => {
      const k = d.AccessKeyMetadata ?? [];
      setKeys(k);
      const lu: Record<string, any> = {};
      for (const x of k) lu[x.AccessKeyId] = (await aws("iam", "GetAccessKeyLastUsed", { AccessKeyId: x.AccessKeyId }).catch(() => ({}))).AccessKeyLastUsed;
      setLast(lu);
    }).catch(toast.error);
    aws("iam", "GetLoginProfile", { UserName: user }).then((d) => setLogin(d.LoginProfile)).catch(() => setLogin(null));
    aws("iam", "ListSSHPublicKeys", { UserName: user }).then((d) => setSsh(d.SSHPublicKeys ?? [])).catch(() => setSsh([]));
  }, [aws, user, toast.error]);
  useEffect(() => { load(); }, [load]);
  const genPw = () => Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*"[b % 64]).join("");
  return (
    <div className="space-y-5">
      <Container title="Console sign-in" actions={login ? <><Button onClick={() => setPwModal(true)}>Manage console access</Button><Button onClick={async () => { try { await aws("iam", "DeleteLoginProfile", { UserName: user }); toast.success("Console access disabled"); load(); } catch (e) { toast.error(e); } }}>Disable</Button></> : <Button onClick={() => setPwModal(true)}>Enable console access</Button>}>
        <KeyValue cols={3} items={[{ label: "Console access", value: login === undefined ? "…" : login ? "Enabled" : "Disabled" }, { label: "Password created", value: login ? fmtDate(login.CreateDate) : "-" }, { label: "Reset required", value: login ? (login.PasswordResetRequired ? "Yes" : "No") : "-" }]} />
        {shownPw && <div className="mt-3 flex items-center gap-2 text-sm"><b>New password:</b><code>{shownPw}</code><CopyButton text={shownPw} /></div>}
      </Container>
      <DataTable title={`Access keys (${keys?.length ?? 0})`} description="Use access keys to send programmatic calls to LocalStack from the AWS CLI, SDKs or direct API calls. A user can have two access keys at a time." rows={keys} rowKey={(k) => k.AccessKeyId} selectable="none" onRefresh={load}
        actions={<Button variant="primary" disabled={(keys?.length ?? 0) >= 2} onClick={async () => { try { setNewKey((await aws("iam", "CreateAccessKey", { UserName: user })).AccessKey); load(); } catch (e) { toast.error(e); } }}>Create access key</Button>}
        columns={[
          { key: "AccessKeyId", header: "Access key ID" },
          { key: "Status", header: "Status", render: (k) => <StatusText status={k.Status} /> },
          { key: "CreateDate", header: "Created", render: (k) => ago(k.CreateDate) },
          { key: "last", header: "Last used", render: (k) => last[k.AccessKeyId]?.LastUsedDate ? `${ago(last[k.AccessKeyId].LastUsedDate)} (${last[k.AccessKeyId].ServiceName})` : "Never" },
          { key: "x", header: "Actions", render: (k) => <div className="flex gap-3">
            <Button variant="link" onClick={async () => { try { await aws("iam", "UpdateAccessKey", { UserName: user, AccessKeyId: k.AccessKeyId, Status: k.Status === "Active" ? "Inactive" : "Active" }); load(); } catch (e) { toast.error(e); } }}>{k.Status === "Active" ? "Deactivate" : "Activate"}</Button>
            <Button variant="link" disabled={k.Status === "Active"} onClick={async () => { try { await aws("iam", "DeleteAccessKey", { UserName: user, AccessKeyId: k.AccessKeyId }); toast.success("Access key deleted"); load(); } catch (e) { toast.error(e); } }}>Delete</Button>
          </div> },
        ]} />
      <DataTable title={`SSH public keys for AWS CodeCommit (${ssh?.length ?? 0})`} rows={ssh} rowKey={(k) => k.SSHPublicKeyId} selectable="none"
        actions={<Button onClick={() => setSshOpen(true)}>Upload SSH public key</Button>}
        columns={[{ key: "SSHPublicKeyId", header: "SSH key ID" }, { key: "Status", header: "Status" }, { key: "UploadDate", header: "Uploaded", render: (k) => ago(k.UploadDate) }, { key: "x", header: "", render: (k) => <Button variant="link" onClick={async () => { try { await aws("iam", "DeleteSSHPublicKey", { UserName: user, SSHPublicKeyId: k.SSHPublicKeyId }); load(); } catch (e) { toast.error(e); } }}>Delete</Button> }]} />
      <Modal open={!!newKey} onClose={() => setNewKey(null)} title="Retrieve access keys" footer={<Button variant="primary" onClick={() => setNewKey(null)}>Done</Button>}>
        <Alert type="warning">This is the only time the secret access key can be viewed or downloaded.</Alert>
        {newKey && <>
          <div className="flex items-center gap-2 text-sm"><b>Access key:</b><code>{newKey.AccessKeyId}</code><CopyButton text={newKey.AccessKeyId} /></div>
          <div className="flex items-center gap-2 text-sm"><b>Secret access key:</b><code className="break-all">{newKey.SecretAccessKey}</code><CopyButton text={newKey.SecretAccessKey} /></div>
          <Field label="Use it with the AWS CLI"><Textarea readOnly className="!min-h-[80px]" value={`aws configure set aws_access_key_id ${newKey.AccessKeyId} --profile ${user}\naws configure set aws_secret_access_key ${newKey.SecretAccessKey} --profile ${user}\naws --profile ${user} --endpoint-url http://localhost:4566 sts get-caller-identity`} /></Field>
        </>}
      </Modal>
      <Modal open={pwModal} onClose={() => setPwModal(false)} title={login ? "Manage console access" : "Enable console access"} footer={<><Button variant="link" onClick={() => setPwModal(false)}>Cancel</Button><Button variant="primary" disabled={pwMode === "custom" && pw.length < 8} onClick={async () => {
        const password = pwMode === "auto" ? genPw() : pw;
        try { await aws("iam", login ? "UpdateLoginProfile" : "CreateLoginProfile", { UserName: user, Password: password, PasswordResetRequired: reset }); setShownPw(password); setPwModal(false); toast.success("Console password set"); load(); } catch (e) { toast.error(e); }
      }}>Apply</Button></>}>
        <RadioGroup value={pwMode} onChange={setPwMode} items={[{ value: "auto", label: "Autogenerated password" }, { value: "custom", label: "Custom password" }]} />
        {pwMode === "custom" && <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" />}
        <Checkbox checked={reset} onChange={setReset} label="User must create a new password at next sign-in" />
      </Modal>
      <Modal open={sshOpen} onClose={() => setSshOpen(false)} title="Upload SSH public key" footer={<><Button variant="link" onClick={() => setSshOpen(false)}>Cancel</Button><Button variant="primary" disabled={!sshBody} onClick={async () => { try { await aws("iam", "UploadSSHPublicKey", { UserName: user, SSHPublicKeyBody: sshBody.trim() }); setSshOpen(false); setSshBody(""); load(); } catch (e) { toast.error(e); } }}>Upload</Button></>}>
        <Field label="SSH public key" hint="ssh-rsa AAAA... in OpenSSH format"><Textarea value={sshBody} onChange={(e) => setSshBody(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}
