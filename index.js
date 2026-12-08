// src/host/index.ts
var inject = ["connection"];
var VERSION = "0.1.0-skeleton";
var API_PREFIX = "/api/motai";
var VERBS = ["GET", "POST"];
var CAPABILITIES = [
  "storageDomain",
  "tools",
  "sessionController",
  "subprocess",
  "workspaceRegistry",
  "actionCards",
  "systemPrompt",
  "workspaceChanges"
];
var SPIKE_STATUS = {
  S1: "unverified",
  S2: "unverified",
  S3: "ok",
  S4: "pending",
  S5: "pending",
  S6: "pending"
};
var DEFAULT_STATE = {
  schemaVersion: VERSION,
  books: [],
  lastBookId: null,
  settings: {
    autosaveMs: 800,
    contextBudgetBytes: 32 * 1024,
    defaultExportFormat: "md"
  }
};
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}
function ok(data) {
  return json({ ok: true, data });
}
function fail(code, message, status) {
  return json({ ok: false, code, message }, status);
}
function hasService(ctx, name) {
  try {
    return typeof ctx.get === "function" ? Boolean(ctx.get(name)) : false;
  } catch {
    return false;
  }
}
function route(path, methods, fetch) {
  return { path, methods, requestBody: "buffered", fetch };
}
function apply(ctx) {
  const health = () => ({
    version: VERSION,
    api: { prefix: API_PREFIX, verbs: VERBS },
    capabilities: Object.fromEntries(
      CAPABILITIES.map((name) => [name, hasService(ctx, name)])
    ),
    spikes: SPIKE_STATUS
  });
  const routes = [
    route(`${API_PREFIX}/health`, ["GET"], async () => ok(health())),
    route(`${API_PREFIX}/state`, ["GET"], async () => ok(DEFAULT_STATE)),
    route(`${API_PREFIX}/ping`, ["POST"], async (request) => {
      const body = await request.text();
      if (body.length > 64 * 1024) {
        return fail("limit_exceeded", "ping body exceeds 64 KiB", 413);
      }
      return ok({ method: request.method, bytes: body.length });
    })
  ];
  ctx.effect(() => {
    const dispose = routes.map((entry) => ctx.connection.fetch.register(entry));
    return () => {
      for (const release of dispose) release();
    };
  });
}
export {
  apply,
  inject
};
