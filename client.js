window.__ModuleLoader__.load({
  id: '@local/motai',
  factory(require) {
    var module = { exports: {} };
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.tsx
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/client/i18n.ts
var zh = {
  title: "\u58A8\u53F0",
  subtitle: "\u5C0F\u8BF4\u5199\u4F5C\u5DE5\u4F5C\u53F0",
  intro: "\u8FD9\u662F v0.3 \u7684 bundle \u9AA8\u67B6\uFF1A\u9762\u677F\u3001\u4E3B\u9898\u3001\u8BED\u8A00\u4E0E\u5BBF\u4E3B\u8DEF\u7531\u5DF2\u7ECF\u63A5\u4E0A\uFF0C\u4E66\u67B6\u3001\u7AE0\u8282\u7F16\u8F91\u5668\u4E0E\u5199\u4F5C\u5DE5\u5177\u5728\u540E\u7EED\u91CC\u7A0B\u7891\u843D\u5730\u3002",
  skeletonBadge: "\u9AA8\u67B6\u7248\u672C",
  spikesTitle: "M0 \u524D\u7F6E\u9A8C\u8BC1",
  spikesHint: "\u672C\u9762\u677F\u80FD\u6E32\u67D3\u5373\u8BF4\u660E S1\u3001S2 \u901A\u8FC7\uFF1BS3 \u7531\u5BBF\u4E3B\u8DEF\u7531\u81EA\u68C0\u786E\u8BA4\u3002",
  s1: "S1 \u5BA2\u6237\u7AEF\u4EA7\u7269",
  s2: "S2 \u9762\u677F\u8054\u52A8",
  s3: "S3 /api/motai \u8DEF\u7531",
  s4: "S4 \u89E6\u53D1\u5199\u4F5C",
  s5: "S5 \u6587\u4EF6\u94FE\u8DEF",
  s6: "S6 \u4E0A\u4E0B\u6587\u6CE8\u5165",
  statusOk: "\u901A\u8FC7",
  statusPending: "\u5F85\u9A8C\u8BC1",
  statusUnverified: "\u672A\u9A8C\u8BC1",
  capsTitle: "\u5BBF\u4E3B\u80FD\u529B",
  capsHint: "\u8FD9\u4E9B\u670D\u52A1\u51B3\u5B9A M1\u2013M3 \u7684\u5B9E\u73B0\u8DEF\u5F84\uFF1B\u7F3A\u5931\u9879\u4F1A\u5728\u5BF9\u5E94\u91CC\u7A0B\u7891\u524D\u5904\u7406\u3002",
  capsLoading: "\u6B63\u5728\u8BFB\u53D6\u2026",
  bookshelfTitle: "\u4E66\u67B6",
  bookshelfEmpty: "\u4E66\u67B6\u8FD8\u662F\u7A7A\u7684\u3002\u65B0\u5EFA\u4E66\u3001\u5377/\u7AE0\u4E0E\u7F16\u8F91\u5668\u968F M1 \u4E00\u8D77\u5230\u6765\u3002",
  newBook: "\u65B0\u5EFA\u4E66",
  recheck: "\u91CD\u65B0\u81EA\u68C0",
  checking: "\u81EA\u68C0\u4E2D\u2026",
  backToConsole: "\u56DE\u5230\u4F1A\u8BDD",
  healthFailed: "\u5BBF\u4E3B\u8DEF\u7531\u81EA\u68C0\u5931\u8D25",
  versionLabel: "\u7248\u672C",
  apiLabel: "\u63A5\u53E3"
};
var en = {
  title: "MoTai",
  subtitle: "A novel-writing workbench",
  intro: "This is the v0.3 bundle skeleton: panel, theme, locale and host routes are wired. Bookshelf, chapter editor and writing tools arrive in later milestones.",
  skeletonBadge: "Skeleton",
  spikesTitle: "M0 verification spikes",
  spikesHint: "If this panel renders, S1 and S2 pass. S3 is confirmed by the host route self-check.",
  s1: "S1 client artifact",
  s2: "S2 panel wiring",
  s3: "S3 /api/motai routes",
  s4: "S4 prompt delivery",
  s5: "S5 file chain",
  s6: "S6 context injection",
  statusOk: "Pass",
  statusPending: "Pending",
  statusUnverified: "Unverified",
  capsTitle: "Host services",
  capsHint: "These services decide the M1\u2013M3 implementation path; missing ones are handled before their milestone.",
  capsLoading: "Reading\u2026",
  bookshelfTitle: "Bookshelf",
  bookshelfEmpty: "The bookshelf is empty. Books, volumes, chapters and the editor arrive in M1.",
  newBook: "New book",
  recheck: "Run self-check",
  checking: "Checking\u2026",
  backToConsole: "Back to conversation",
  healthFailed: "Host route self-check failed",
  versionLabel: "Version",
  apiLabel: "API"
};
var dict = { zh, en };

// src/client/icon.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function PanelIcon({ size, active }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 36 36",
      fill: "none",
      "aria-hidden": "true",
      style: { display: "block", opacity: active ? 1 : 0.82 },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "path",
          {
            d: "M8 7.5h13.5L26 12v16.5H11.5A3.5 3.5 0 0 1 8 25z",
            stroke: "currentColor",
            strokeWidth: 2,
            strokeLinejoin: "round"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "path",
          {
            d: "M21.5 7.5V12H26",
            stroke: "currentColor",
            strokeWidth: 2,
            strokeLinejoin: "round"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "path",
          {
            d: "M12.5 17h8M12.5 21h5.5",
            stroke: "currentColor",
            strokeWidth: 2,
            strokeLinecap: "round",
            opacity: 0.6
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: 24, cy: 27, r: 3, fill: "var(--dsw-alias-brand-primary, #247bbf)" })
      ]
    }
  );
}

// src/client/panel.tsx
var React2 = __toESM(require("react"), 1);

// src/client/ctx.ts
var React = __toESM(require("react"), 1);
function useTranslate(ctx) {
  const [, force] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => ctx.locale.subscribe(() => force()), [ctx]);
  return ctx.locale.bind("motai");
}

// src/client/panel.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
var SPIKE_ORDER = [
  { id: "S1", labelKey: "s1" },
  { id: "S2", labelKey: "s2" },
  { id: "S3", labelKey: "s3" },
  { id: "S4", labelKey: "s4" },
  { id: "S5", labelKey: "s5" },
  { id: "S6", labelKey: "s6" }
];
var STATUS_KEY = {
  ok: "statusOk",
  pending: "statusPending",
  unverified: "statusUnverified"
};
var STATUS_COLOR = {
  ok: "var(--dsw-alias-state-success)",
  pending: "var(--dsw-alias-state-warn)",
  unverified: "var(--dsw-alias-label-tertiary)"
};
var page = {
  height: "100%",
  overflowY: "auto",
  boxSizing: "border-box",
  padding: "28px 32px 40px",
  background: "var(--dsw-alias-bg-base)",
  color: "var(--dsw-alias-label-primary)",
  display: "flex",
  flexDirection: "column",
  gap: 18,
  font: "inherit"
};
var header = { display: "flex", flexDirection: "column", gap: 4 };
var titleRow = { display: "flex", alignItems: "center", gap: 10 };
var h1 = { margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: 0.2 };
var h2 = { margin: 0, fontSize: 15, fontWeight: 600 };
var badge = {
  padding: "2px 8px",
  borderRadius: 999,
  fontSize: 12,
  color: "var(--dsw-alias-label-secondary)",
  background: "var(--dsw-alias-bg-layer-2)",
  border: "1px solid var(--dsw-alias-border-l1)"
};
var subtitle = {
  margin: 0,
  fontSize: 13,
  color: "var(--dsw-alias-label-secondary)"
};
var intro = {
  margin: 0,
  maxWidth: 720,
  fontSize: 13,
  lineHeight: 1.7,
  color: "var(--dsw-alias-label-secondary)"
};
var card = {
  border: "1px solid var(--dsw-alias-border-l1)",
  borderRadius: 12,
  background: "var(--dsw-alias-bg-layer-1)",
  padding: "16px 18px",
  display: "flex",
  flexDirection: "column",
  gap: 10,
  maxWidth: 860
};
var cardHead = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12
};
var hint = {
  margin: 0,
  fontSize: 12,
  lineHeight: 1.6,
  color: "var(--dsw-alias-label-tertiary)"
};
var list = {
  listStyle: "none",
  margin: 0,
  padding: 0,
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
  gap: 8
};
var row = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  fontSize: 13
};
var dot = (color) => ({
  width: 8,
  height: 8,
  borderRadius: 999,
  background: color,
  flex: "0 0 auto"
});
var chips = {
  listStyle: "none",
  margin: 0,
  padding: 0,
  display: "flex",
  flexWrap: "wrap",
  gap: 6
};
var chip = (present) => ({
  padding: "2px 8px",
  borderRadius: 999,
  fontSize: 12,
  border: "1px solid var(--dsw-alias-border-l1)",
  color: present ? "var(--dsw-alias-label-primary)" : "var(--dsw-alias-label-tertiary)",
  background: present ? "var(--dsw-alias-bg-layer-2)" : "transparent",
  textDecoration: present ? "none" : "line-through"
});
var button = {
  padding: "5px 12px",
  borderRadius: 8,
  border: "1px solid var(--dsw-alias-border-l2)",
  background: "var(--dsw-alias-button-primary-fill)",
  color: "var(--dsw-alias-label-on-color)",
  fontSize: 13,
  cursor: "pointer"
};
var buttonQuiet = {
  ...button,
  background: "transparent",
  color: "var(--dsw-alias-label-primary)"
};
var buttonDisabled = {
  ...buttonQuiet,
  cursor: "not-allowed",
  color: "var(--dsw-alias-label-tertiary)",
  borderColor: "var(--dsw-alias-border-l1)"
};
var errorText = {
  margin: 0,
  fontSize: 12,
  color: "var(--dsw-alias-state-error)"
};
var footer = { display: "flex", gap: 8, maxWidth: 860 };
function MotaiPanel({ ctx }) {
  const t = useTranslate(ctx);
  const [health, setHealth] = React2.useState(null);
  const [error, setError] = React2.useState(null);
  const [busy, setBusy] = React2.useState(false);
  const check = React2.useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/motai/health", {
        headers: { accept: "application/json" }
      });
      const body = await response.json();
      if (!body.ok) throw new Error(`${body.code}: ${body.message}`);
      setHealth(body.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }, []);
  React2.useEffect(() => {
    void check();
  }, [check]);
  const statusOf = (id) => {
    if (id === "S1" || id === "S2") return "ok";
    return health?.spikes[id] ?? "pending";
  };
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: page, children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("header", { style: header, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: titleRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h1", { style: h1, children: t("title") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: badge, children: t("skeletonBadge") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { style: subtitle, children: t("subtitle") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { style: intro, children: t("intro") }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { style: card, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: cardHead, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { style: h2, children: t("spikesTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { style: button, onClick: () => void check(), disabled: busy, children: busy ? t("checking") : t("recheck") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { style: hint, children: t("spikesHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { style: list, children: SPIKE_ORDER.map(({ id, labelKey }) => {
        const status = statusOf(id);
        return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { style: row, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: dot(STATUS_COLOR[status]) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t(labelKey) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { color: "var(--dsw-alias-label-tertiary)", fontSize: 12 }, children: t(STATUS_KEY[status]) })
        ] }, id);
      }) }),
      health ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("p", { style: hint, children: [
        t("versionLabel"),
        ": ",
        health.version,
        " \xB7 ",
        t("apiLabel"),
        ": ",
        health.api.prefix
      ] }) : null,
      error ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("p", { style: errorText, children: [
        t("healthFailed"),
        ": ",
        error
      ] }) : null
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { style: card, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { style: h2, children: t("capsTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { style: hint, children: t("capsHint") }),
      health ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { style: chips, children: Object.entries(health.capabilities).map(([name, present]) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("li", { style: chip(present), children: name }, name)) }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { style: hint, children: t("capsLoading") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { style: card, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: cardHead, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { style: h2, children: t("bookshelfTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { style: buttonDisabled, disabled: true, children: t("newBook") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { style: hint, children: t("bookshelfEmpty") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("footer", { style: footer, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { style: buttonQuiet, onClick: () => ctx.layout.selectPanel(null), children: t("backToConsole") }) })
  ] });
}

// src/client/index.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var inject = ["slots", "locale", "layout"];
function apply(ctx) {
  ctx.effect(() => ctx.locale.register("motai", dict));
  ctx.slots.inject(
    "sidebar.panellist",
    () => ctx.slots.register(
      {
        name: "sidebar.panellist",
        id: "motai",
        order: -10,
        label: () => ctx.locale.bind("motai")("title")
      },
      ({ size, active }) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(PanelIcon, { size, active })
    )
  );
  ctx.slots.inject(
    "main",
    () => ctx.slots.register({ name: "main", key: "motai" }, () => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(MotaiPanel, { ctx }))
  );
}
    return module.exports;
  },
});
