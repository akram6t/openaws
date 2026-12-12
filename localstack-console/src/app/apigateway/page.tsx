"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useAws, useConnection } from "@/lib/connection";
import { Alert, Breadcrumbs, Button, ConfirmDelete, Container, CopyButton, DataTable, Field, Input, Modal, PageHeader, Select, Tabs, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

export default function ApiGwPage() {
  const aws = useAws();
  const toast = useToast();
  const [rows, setRows] = useState<any[]>();
  const [sel, setSel] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [name, setName] = useState("");
  const [del, setDel] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const load = useCallback(() => aws("apigateway", "GetRestApis", { limit: 500 }).then((d) => setRows(d.items ?? [])).catch(toast.error), [aws, toast.error]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "API Gateway", href: "/apigateway" }, { label: "APIs" }]} />
      <PageHeader title="REST APIs" />
      <DataTable title="APIs" rows={rows} rowKey={(a) => a.id} selected={sel} onSelect={setSel} onRefresh={load}
        actions={<><Button disabled={!sel.length} onClick={() => setDel(true)}>Delete</Button><Button variant="primary" onClick={() => setCreate(true)}>Create API</Button></>}
        columns={[
          { key: "name", header: "Name", render: (a) => <button className="text-[#0972d3] hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(a); }}>{a.name}</button> },
          { key: "id", header: "ID" },
          { key: "description", header: "Description" },
          { key: "endpointConfiguration.types", header: "Endpoint type" },
          { key: "createdDate", header: "Created", render: (a) => fmtDate(a.createdDate) },
        ]} />
      <Modal open={create} onClose={() => setCreate(false)} title="Create REST API" size="sm" footer={<><Button variant="link" onClick={() => setCreate(false)}>Cancel</Button><Button variant="primary" disabled={!name} onClick={async () => { try { await aws("apigateway", "CreateRestApi", { name, endpointConfiguration: { types: ["REGIONAL"] } }); setCreate(false); setName(""); load(); } catch (e) { toast.error(e); } }}>Create</Button></>}>
        <Field label="API name"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      </Modal>
      {detail && <ApiDetail api={detail} onClose={() => setDetail(null)} />}
      <ConfirmDelete open={del} onClose={() => setDel(false)} title="Delete API" resource={sel[0] ?? ""} onConfirm={async () => { try { await aws("apigateway", "DeleteRestApi", { restApiId: sel[0] }); setSel([]); load(); } catch (e) { toast.error(e); } }} />
    </div>
  );
}

function ApiDetail({ api, onClose }: { api: any; onClose: () => void }) {
  const aws = useAws();
  const toast = useToast();
  const { active } = useConnection();
  const [tab, setTab] = useState("resources");
  const [resources, setResources] = useState<any[]>([]);
  const [stages, setStages] = useState<any[]>([]);
  const [fns, setFns] = useState<any[]>([]);
  const [path, setPath] = useState({ parent: "", part: "" });
  const [method, setMethod] = useState({ resource: "", http: "GET", fn: "", type: "AWS_PROXY", mockBody: '{"ok":true}' });
  const [stage, setStage] = useState("dev");
  const load = useCallback(() => {
    aws("apigateway", "GetResources", { restApiId: api.id, limit: 500, embed: ["methods"] }).then((d) => setResources((d.items ?? []).sort((a: any, b: any) => a.path.localeCompare(b.path)))).catch(toast.error);
    aws("apigateway", "GetStages", { restApiId: api.id }).then((d) => setStages(d.item ?? [])).catch(() => {});
  }, [aws, api.id, toast.error]);
  useEffect(() => { load(); aws("lambda", "ListFunctions", {}).then((d) => setFns(d.Functions ?? [])).catch(() => {}); }, [load, aws]);
  const root = resources.find((r) => r.path === "/");
  const invokeUrl = (s: string) => `${active.endpoint.replace(/\/$/, "")}/restapis/${api.id}/${s}/_user_request_`;
  return (
    <Modal open onClose={onClose} title={`${api.name} (${api.id})`} size="xl">
      <Tabs active={tab} onChange={setTab} tabs={[{ id: "resources", label: "Resources & methods" }, { id: "stages", label: "Stages" }]} />
      {tab === "resources" && <>
        <DataTable rows={resources} rowKey={(r) => r.id} selectable="none" columns={[
          { key: "path", header: "Path", render: (r) => <span className="font-mono">{r.path}</span> },
          { key: "methods", header: "Methods", render: (r) => Object.keys(r.resourceMethods ?? {}).join(", ") || "-" },
          { key: "id", header: "Resource ID" },
          { key: "_d", header: "", render: (r) => r.path !== "/" && <Button variant="link" onClick={async () => { await aws("apigateway", "DeleteResource", { restApiId: api.id, resourceId: r.id }).catch(toast.error); load(); }}>Delete</Button> },
        ]} />
        <div className="grid gap-4 md:grid-cols-2">
          <Container title="Create resource" actions={<Button variant="primary" disabled={!path.part} onClick={async () => { try { await aws("apigateway", "CreateResource", { restApiId: api.id, parentId: path.parent || root?.id, pathPart: path.part }); setPath({ ...path, part: "" }); load(); } catch (e) { toast.error(e); } }}>Create</Button>}>
              <Field label="Parent"><Select value={path.parent || root?.id || ""} onChange={(e) => setPath({ ...path, parent: e.target.value })} options={resources.map((r) => ({ value: r.id, label: r.path }))} /></Field>
              <Field label="Path part" hint="e.g. users or {id} or {proxy+}"><Input value={path.part} onChange={(e) => setPath({ ...path, part: e.target.value })} /></Field>
          </Container>
          <Container title="Create method" actions={<Button variant="primary" disabled={!(method.resource || root) || (method.type === "AWS_PROXY" && !method.fn)} onClick={async () => {
            const resourceId = method.resource || root.id;
            try {
              await aws("apigateway", "PutMethod", { restApiId: api.id, resourceId, httpMethod: method.http, authorizationType: "NONE" });
              if (method.type === "AWS_PROXY") {
                const fn = fns.find((f) => f.FunctionArn === method.fn);
                await aws("apigateway", "PutIntegration", { restApiId: api.id, resourceId, httpMethod: method.http, type: "AWS_PROXY", integrationHttpMethod: "POST", uri: `arn:aws:apigateway:${active.region}:lambda:path/2015-03-31/functions/${fn.FunctionArn}/invocations` });
              } else {
                await aws("apigateway", "PutIntegration", { restApiId: api.id, resourceId, httpMethod: method.http, type: "MOCK", requestTemplates: { "application/json": '{"statusCode": 200}' } });
                await aws("apigateway", "PutMethodResponse", { restApiId: api.id, resourceId, httpMethod: method.http, statusCode: "200" });
                await aws("apigateway", "PutIntegrationResponse", { restApiId: api.id, resourceId, httpMethod: method.http, statusCode: "200", responseTemplates: { "application/json": method.mockBody } });
              }
              toast.success("Method created"); load();
            } catch (e) { toast.error(e); }
          }}>Create</Button>}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Resource"><Select value={method.resource || root?.id || ""} onChange={(e) => setMethod({ ...method, resource: e.target.value })} options={resources.map((r) => ({ value: r.id, label: r.path }))} /></Field>
              <Field label="HTTP method"><Select value={method.http} onChange={(e) => setMethod({ ...method, http: e.target.value })} options={["GET", "POST", "PUT", "PATCH", "DELETE", "ANY", "OPTIONS"]} /></Field>
            </div>
            <Field label="Integration"><Select value={method.type} onChange={(e) => setMethod({ ...method, type: e.target.value })} options={[{ value: "AWS_PROXY", label: "Lambda proxy" }, { value: "MOCK", label: "Mock" }]} /></Field>
            {method.type === "AWS_PROXY" ? <Field label="Lambda function"><Select value={method.fn} onChange={(e) => setMethod({ ...method, fn: e.target.value })} options={[{ value: "", label: "Choose…" }, ...fns.map((f) => ({ value: f.FunctionArn, label: f.FunctionName }))]} /></Field>
              : <Field label="Mock response body"><Input value={method.mockBody} onChange={(e) => setMethod({ ...method, mockBody: e.target.value })} /></Field>}
          </Container>
        </div>
      </>}
      {tab === "stages" && <>
        <Container title="Deploy API" actions={<Button variant="primary" onClick={async () => { try { await aws("apigateway", "CreateDeployment", { restApiId: api.id, stageName: stage }); toast.success(`Deployed to ${stage}`); load(); } catch (e) { toast.error(e); } }}>Deploy</Button>}>
          <Field label="Stage name"><Input value={stage} onChange={(e) => setStage(e.target.value)} /></Field>
        </Container>
        {stages.length === 0 && <Alert type="info">No stages yet. Deploy to create one.</Alert>}
        {stages.map((s) => (
          <Container key={s.stageName} title={`Stage: ${s.stageName}`}>
            <div className="flex items-center gap-2 text-sm"><CopyButton text={invokeUrl(s.stageName)} /><a className="text-[#0972d3] underline" href={invokeUrl(s.stageName)} target="_blank" rel="noreferrer">{invokeUrl(s.stageName)}</a></div>
            <p className="mt-1 text-xs text-slate-500">Also reachable at http://{api.id}.execute-api.localhost.localstack.cloud:4566/{s.stageName}/</p>
          </Container>
        ))}
      </>}
    </Modal>
  );
}
