/**
 * Unit tests for Smart recurring buy on the Recurring Buy tools (create + amend-smart-buy).
 *
 * Request/response fixtures are copied from the Smart recurring buy OpenAPI contract
 * ("智能定投 OpenAPI 创建与编辑接口" §2.5, §3.2, §3.3, §4.2, §4.3, §4.5).
 * Scope decision: exactly ONE rule per side for every basis (multi-tier is NOT supported).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { registerRecurringTools } from "../src/tools/bot/recurring.js";
import { SMART_BUY_PROP, parseSmartBuy } from "../src/tools/bot/smart-recurring-buy.js";
import { NetworkError, OkxApiError, ValidationError } from "../src/utils/errors.js";
import { OkxRestClient } from "../src/client/rest-client.js";
import type { OkxConfig } from "../src/config.js";
import type { ToolContext, ToolSpec } from "../src/tools/types.js";

const SPECS = registerRecurringTools();

function tool(name: string): ToolSpec {
  const spec = SPECS.find((s) => s.name === name);
  assert.ok(spec, `tool ${name} not registered`);
  return spec;
}

interface Call {
  endpoint: string;
  payload: unknown;
  rateLimit?: { key: string };
}

function makeClient(data: unknown = [], raw?: { code?: unknown; msg?: unknown }) {
  const calls: Call[] = [];
  const client = {
    privatePost: async (endpoint: string, payload: unknown, rateLimit?: { key: string }) => {
      calls.push({ endpoint, payload, rateLimit });
      return { endpoint, requestTime: "2026-12-07T00:00:00.000Z", data, ...(raw ? { raw } : {}) };
    },
  };
  return { client, calls };
}

function ctx(client: unknown, sourceTag = "MCP"): ToolContext {
  return { config: { sourceTag } as ToolContext["config"], client: client as ToolContext["client"] };
}

const rule = (trigger: string, multiplier: string) => ({ trigger, multiplier });
const COST_BASIS = {
  basis: "COST_BASIS",
  params: { aboveList: [rule("1.1", "0.5")], belowList: [rule("0.9", "1.5")] },
};
const MA30 = {
  basis: "MOVING_AVERAGE",
  params: { period: "30", aboveList: [rule("1.1", "0.5")], belowList: [rule("0.9", "1.5")] },
};
const AHR999 = {
  basis: "AHR999_INDEX",
  params: { aboveList: [rule("1.2", "0.5")], belowList: [rule("0.45", "2")] },
};
const json = (v: unknown) => JSON.stringify(v);

const VALID_CREATE = {
  stgyName: "BTC ETH Smart recurring buy",
  recurringList: '[{"ccy":"BTC","ratio":"0.5"},{"ccy":"ETH","ratio":"0.5"}]',
  period: "daily",
  recurringDay: "1",
  recurringTime: "12",
  timeZone: "8",
  amt: "100",
  investmentCcy: "USDT",
  tdMode: "cash",
};

describe("parseSmartBuy", () => {
  it("returns null for omitted / 'null' and rejects an explicit empty string", () => {
    assert.equal(parseSmartBuy(undefined), null);
    assert.equal(parseSmartBuy("null"), null);
    assert.equal(parseSmartBuy(" null "), null);
    for (const empty of ["", "  ", "\t"]) assert.throws(() => parseSmartBuy(empty), ValidationError);
  });

  it("accepts the three contract examples unchanged", () => {
    assert.deepEqual(parseSmartBuy(json(COST_BASIS)), COST_BASIS);
    assert.deepEqual(parseSmartBuy(json(MA30)), MA30);
    assert.deepEqual(parseSmartBuy(json(AHR999)), AHR999);
  });

  it("coerces JSON numbers to strings and drops a null period", () => {
    const parsed = parseSmartBuy(
      json({ basis: "MOVING_AVERAGE", params: { period: 30, aboveList: [{ trigger: 1.1, multiplier: 0.5 }], belowList: [{ trigger: 0.9, multiplier: 1.5 }] } }),
    );
    assert.deepEqual(parsed, MA30);
    const noPeriod = parseSmartBuy(json({ ...COST_BASIS, params: { ...COST_BASIS.params, period: null } }));
    assert.deepEqual(noPeriod, COST_BASIS);
    assert.ok(!("period" in (noPeriod?.params ?? {})));
  });

  const bad: Array<[string, string, RegExp]> = [
    ["invalid JSON", "{nope", /not valid JSON/],
    ["array root", "[]", /JSON object/],
    ["scalar root", "5", /JSON object/],
    ["missing basis", json({ params: COST_BASIS.params }), /basis/],
    ["unknown basis", json({ ...COST_BASIS, basis: "RSI" }), /basis/],
    ["missing params", json({ basis: "COST_BASIS" }), /params/],
    ["params not object", json({ basis: "COST_BASIS", params: [] }), /params/],
    ["unknown top-level key", json({ ...COST_BASIS, extra: 1 }), /extra/],
    ["unknown params key", json({ ...COST_BASIS, params: { ...COST_BASIS.params, above: [] } }), /above/],
    ["MA without period", json({ basis: "MOVING_AVERAGE", params: COST_BASIS.params }), /period/],
    ["MA non-integer period", json({ ...MA30, params: { ...MA30.params, period: "3.5" } }), /period/],
    ["MA zero period", json({ ...MA30, params: { ...MA30.params, period: "0" } }), /period/],
    ["MA negative period", json({ ...MA30, params: { ...MA30.params, period: "-1" } }), /period/],
    ["COST_BASIS with period", json({ ...COST_BASIS, params: { ...COST_BASIS.params, period: "30" } }), /period/],
    ["AHR999 with period", json({ ...AHR999, params: { ...AHR999.params, period: "30" } }), /period/],
    ["aboveList missing", json({ basis: "COST_BASIS", params: { belowList: COST_BASIS.params.belowList } }), /aboveList/],
    ["belowList missing", json({ basis: "COST_BASIS", params: { aboveList: COST_BASIS.params.aboveList } }), /belowList/],
    ["aboveList not array", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, aboveList: rule("1.1", "0.5") } }), /aboveList/],
    ["aboveList empty", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, aboveList: [] } }), /exactly one/],
    ["belowList empty", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, belowList: [] } }), /exactly one/],
    ["aboveList two rules (COST_BASIS)", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, aboveList: [rule("1.1", "0.5"), rule("1.5", "0.3")] } }), /exactly one/],
    ["belowList two rules (COST_BASIS)", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, belowList: [rule("0.9", "1.5"), rule("0.8", "1.8")] } }), /exactly one/],
    ["aboveList two rules (MA)", json({ ...MA30, params: { ...MA30.params, aboveList: [rule("1.1", "0.5"), rule("1.5", "0.3")] } }), /exactly one/],
    ["belowList two rules (MA)", json({ ...MA30, params: { ...MA30.params, belowList: [rule("0.9", "1.5"), rule("0.8", "1.8")] } }), /exactly one/],
    ["aboveList two rules (AHR999)", json({ ...AHR999, params: { ...AHR999.params, aboveList: [rule("1.2", "0.5"), rule("1.5", "0.3")] } }), /exactly one/],
    ["rule not an object", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, aboveList: ["1.1"] } }), /aboveList/],
    ["rule missing trigger", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, aboveList: [{ multiplier: "0.5" }] } }), /trigger/],
    ["rule missing multiplier", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, belowList: [{ trigger: "0.9" }] } }), /multiplier/],
    ["rule null trigger", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, belowList: [{ trigger: null, multiplier: "1.5" }] } }), /trigger/],
    ["rule empty-string multiplier", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, belowList: [rule("0.9", "")] } }), /multiplier/],
    ["non-numeric trigger", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, aboveList: [rule("abc", "0.5")] } }), /trigger/],
    ["zero multiplier", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, aboveList: [rule("1.1", "0")] } }), /multiplier/],
    ["negative trigger", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, belowList: [rule("-0.9", "1.5")] } }), /trigger/],
    ["rule unknown key", json({ basis: "COST_BASIS", params: { ...COST_BASIS.params, aboveList: [{ trigger: "1.1", multi: "0.5", multiplier: "0.5" }] } }), /multi/],
    ["below.trigger > above.trigger", json({ basis: "COST_BASIS", params: { aboveList: [rule("0.9", "0.5")], belowList: [rule("1.1", "1.5")] } }), /belowList/],
  ];
  for (const [name, raw, pattern] of bad) {
    it(`rejects: ${name}`, () => {
      assert.throws(
        () => parseSmartBuy(raw),
        (err: unknown) => {
          assert.ok(err instanceof ValidationError, String(err));
          assert.match((err as Error).message, pattern);
          return true;
        },
      );
    });
  }

  it("allows below.trigger equal to above.trigger", () => {
    const eq = { basis: "COST_BASIS", params: { aboveList: [rule("1", "0.5")], belowList: [rule("1", "1.5")] } };
    assert.deepEqual(parseSmartBuy(json(eq)), eq);
  });
});

describe("recurring_create_order — smartBuy", () => {
  it("sends smartBuy exactly as assembled per contract, with tag from sourceTag", async () => {
    const { client, calls } = makeClient([{ algoId: "1234567890123456789", sCode: "0", sMsg: "" }], { code: "0", msg: "" });
    await tool("recurring_create_order").handler({ ...VALID_CREATE, smartBuy: json(MA30) }, ctx(client, "MYBOT"));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].endpoint, "/api/v5/tradingBot/recurring/order-algo");
    const body = calls[0].payload as Record<string, unknown>;
    assert.deepEqual(body["smartBuy"], MA30);
    assert.equal(body["tag"], "MYBOT");
    assert.equal(body["stgyName"], "BTC ETH Smart recurring buy");
    assert.equal(body["amt"], "100");
  });

  for (const [label, smartBuy] of [["omitted", undefined], ["'null'", "null"]] as const) {
    it(`creates a plain recurring buy when smartBuy is ${label}`, async () => {
      const { client, calls } = makeClient([{ algoId: "1", sCode: "0", sMsg: "" }]);
      await tool("recurring_create_order").handler({ ...VALID_CREATE, ...(smartBuy === undefined ? {} : { smartBuy }) }, ctx(client));
      assert.ok(!("smartBuy" in (calls[0].payload as object)));
    });
  }

  it("rejects an invalid smartBuy before any HTTP call", async () => {
    const { client, calls } = makeClient();
    const twoRules = { ...COST_BASIS, params: { ...COST_BASIS.params, aboveList: [rule("1.1", "0.5"), rule("1.5", "0.3")] } };
    await assert.rejects(
      () => tool("recurring_create_order").handler({ ...VALID_CREATE, smartBuy: json(twoRules) }, ctx(client)),
      ValidationError,
    );
    assert.equal(calls.length, 0);
  });

  it("surfaces a failed create item (sCode != 0) as an error", async () => {
    const { client } = makeClient([{ algoId: "", sCode: "51000", sMsg: "Parameter smartBuy error" }], { code: "0" });
    await assert.rejects(
      () => tool("recurring_create_order").handler({ ...VALID_CREATE, smartBuy: json(COST_BASIS) }, ctx(client)),
      (err: unknown) => err instanceof OkxApiError && err.code === "51000" && /smartBuy/.test(err.message),
    );
  });

  it("describes smartBuy with the exactly-one-rule wording in the input schema", () => {
    const prop = (tool("recurring_create_order").inputSchema as { properties: Record<string, { description?: string }> }).properties["smartBuy"];
    assert.ok(prop, "smartBuy prop missing");
    assert.match(prop.description ?? "", /exactly one rule/i);
    assert.doesNotMatch(prop.description ?? "", /multi-?tier|multiple (tiers|rules)/i);
    const required = (tool("recurring_create_order").inputSchema as { required: string[] }).required;
    assert.ok(!required.includes("smartBuy"));
  });
});

describe("recurring_amend_smart_buy", () => {
  const spec = () => tool("recurring_amend_smart_buy");
  const ok = { code: "0", msg: "" };

  it("is a write tool with algoId required and smartBuy optional", () => {
    assert.equal(spec().isWrite, true);
    assert.equal(spec().module, "bot.recurring");
    const schema = spec().inputSchema as { properties: Record<string, { type: string; description?: string }>; required: string[] };
    assert.deepEqual(schema.required, ["algoId"]);
    assert.equal(schema.properties["smartBuy"].type, "string");
    assert.match(schema.properties["smartBuy"].description ?? "", /exactly one rule/i);
    // Standard mode is reached with an explicit null, and the texts say to always pass it explicitly
    assert.match(spec().description, /smartBuy null switches .*Standard mode/i);
    assert.match(spec().description, /always pass null explicitly/i);
    assert.match(schema.properties["smartBuy"].description ?? "", /Pass "null" to switch to Standard mode/i);
    assert.match(schema.properties["smartBuy"].description ?? "", /always pass null explicitly/i);
    // the AHR999 restriction is part of the description the agent sees
    assert.match(spec().description, /AHR999 which is BTC only/);
    assert.match(schema.properties["smartBuy"].description ?? "", /AHR999_INDEX \(BTC only/);
    assert.doesNotMatch(`${spec().description} ${schema.properties["smartBuy"].description}`, /multi-?tier|multiple (tiers|rules)/i);
  });

  it("replaces the whole config: body is {algoId, smartBuy} with no tag", async () => {
    const { client, calls } = makeClient([], ok);
    const result = (await spec().handler({ algoId: "1234567890123456789", smartBuy: json(COST_BASIS) }, ctx(client, "MYBOT"))) as { endpoint: string };
    assert.equal(calls[0].endpoint, "/api/v5/tradingBot/recurring/amend-smart-buy");
    assert.deepEqual(calls[0].payload, { algoId: "1234567890123456789", smartBuy: COST_BASIS });
    assert.equal(calls[0].rateLimit?.key, "private:recurring_amend_smart_buy");
    assert.equal(result.endpoint, "/api/v5/tradingBot/recurring/amend-smart-buy");
  });

  for (const [label, args] of [
    ["omitted", { algoId: "1234567890123456789" }],
    ["'null'", { algoId: "1234567890123456789", smartBuy: "null" }],
  ] as const) {
    it(`switches to Standard mode explicitly (smartBuy: null) when smartBuy is ${label}`, async () => {
      const { client, calls } = makeClient([], ok);
      await spec().handler(args, ctx(client));
      const body = calls[0].payload as Record<string, unknown>;
      assert.ok("smartBuy" in body, "smartBuy key must be present");
      assert.deepEqual(body, { algoId: "1234567890123456789", smartBuy: null });
    });
  }

  it("requires algoId", async () => {
    const { client, calls } = makeClient([], ok);
    await assert.rejects(() => spec().handler({ smartBuy: json(COST_BASIS) }, ctx(client)), ValidationError);
    assert.equal(calls.length, 0);
  });

  it("never allows 0 or >1 rules per side (no HTTP call)", async () => {
    const { client, calls } = makeClient([], ok);
    const mk = (above: unknown[], below: unknown[]) => json({ basis: "COST_BASIS", params: { aboveList: above, belowList: below } });
    for (const smartBuy of [
      mk([], [rule("0.9", "1.5")]),
      mk([rule("1.1", "0.5")], []),
      mk([rule("1.1", "0.5"), rule("1.5", "0.3")], [rule("0.9", "1.5")]),
      mk([rule("1.1", "0.5")], [rule("0.9", "1.5"), rule("0.8", "1.8")]),
    ]) {
      await assert.rejects(() => spec().handler({ algoId: "1", smartBuy }, ctx(client)), /exactly one/);
    }
    assert.equal(calls.length, 0);
  });

  it("treats {code:'0', data:[]} as success", async () => {
    const { client } = makeClient([], ok);
    await assert.doesNotReject(() => spec().handler({ algoId: "1", smartBuy: json(AHR999) }, ctx(client)));
  });

  it("raises on a top-level non-zero code and on an item sCode != 0", async () => {
    const top = makeClient([], { code: "51000", msg: "Parameter error" });
    await assert.rejects(
      () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(top.client)),
      (err: unknown) => err instanceof OkxApiError && err.code === "51000",
    );
    const item = makeClient([{ sCode: "51000", sMsg: "Invalid period" }], ok);
    await assert.rejects(
      () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(item.client)),
      (err: unknown) => err instanceof OkxApiError && err.code === "51000" && /Invalid period/.test(err.message),
    );
  });

  for (const code of ["50014", "51000", "51291", "55184", "51059"]) {
    it(`keeps code/message/endpoint/traceId and adds a suggestion for ${code}`, async () => {
      const client = {
        privatePost: async () => {
          throw new OkxApiError("server says no", { code, endpoint: "/api/v5/tradingBot/recurring/amend-smart-buy", traceId: "trace-1", suggestion: "generic" });
        },
      };
      await assert.rejects(
        () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(client)),
        (err: unknown) => {
          assert.ok(err instanceof OkxApiError);
          assert.equal(err.code, code);
          assert.equal(err.message, "server says no");
          assert.equal(err.endpoint, "/api/v5/tradingBot/recurring/amend-smart-buy");
          assert.equal(err.traceId, "trace-1");
          assert.ok(err.suggestion && err.suggestion !== "generic" && err.suggestion.length > 20);
          assert.doesNotMatch(err.suggestion, /\bretry\b/i);
          return true;
        },
      );
    });
  }

  it("passes the server's own message through and does not translate the code into a cause (51000 naming algoId, 51291 for a stopped strategy)", async () => {
    for (const [code, message] of [
      ["51000", "Parameter algoId error"],
      ["51291", "The bot doesn't exist or has already stopped"],
    ] as const) {
      const client = { privatePost: async () => { throw new OkxApiError(message, { code, suggestion: "Retry later or verify endpoint parameters." }); } };
      await assert.rejects(
        () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(client)),
        (err: unknown) => {
          const e = err as OkxApiError;
          const hint = e.suggestion ?? "";
          assert.equal(e.code, code);
          assert.equal(e.message, message); // the reason stays the server's wording
          assert.match(hint, /message above gives the reason/);
          assert.match(hint, /orders --algoId <id> --json/);
          assert.match(hint, /--history/);
          // no cause is asserted from the code
          assert.doesNotMatch(hint, /smartBuy value|trigger|MA period|already stopped|does not exist|not accessible|basis/i);
          // the client's generic retry fallback is replaced, so the write guard does not read it as an uncertain outcome
          assert.doesNotMatch(hint, /\bretry\b/i);
          assert.doesNotMatch(hint, /Do not retry on your own/);
          return true;
        },
      );
    }
  });

  it("55184 is the only code-specific hint: nothing changed, no action needed", async () => {
    const client = { privatePost: async () => { throw new OkxApiError("Parameter not changed", { code: "55184" }); } };
    await assert.rejects(
      () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(client)),
      (err: unknown) => {
        const hint = (err as OkxApiError).suggestion ?? "";
        return /nothing changed/.test(hint) && /message above says so/.test(hint) && /no action is needed/.test(hint)
          && /orders --algoId <id> --json/.test(hint) && !/rejected this request/.test(hint) && !/\bretry\b/i.test(hint);
      },
    );
  });

  it("every rejection code gets the message-referencing hint (55184 its own), also when the client attached the generic retry fallback", async () => {
    for (const suggestion of [undefined, "Retry later or verify endpoint parameters."]) {
      const seen = new Set<string>();
      for (const code of ["50014", "51000", "51291", "51059"]) {
        const client = { privatePost: async () => { throw new OkxApiError("x", { code, suggestion }); } };
        try {
          await spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(client));
        } catch (err) {
          const hint = (err as OkxApiError).suggestion ?? "";
          assert.match(hint, /message above gives the reason/);
          assert.doesNotMatch(hint, /\bretry\b/i);
          seen.add(hint);
        }
      }
      assert.equal(seen.size, 1);
      const unchanged = { privatePost: async () => { throw new OkxApiError("x", { code: "55184", suggestion }); } };
      await assert.rejects(
        () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(unchanged)),
        (err: unknown) => {
          const hint = (err as OkxApiError).suggestion ?? "";
          return /nothing changed/.test(hint) && !/\bretry\b/i.test(hint) && !/rejected this request/.test(hint);
        },
      );
    }
  });

  it("end to end through the real client: an HTTP 400 with a business code is a rejection, not an uncertain write", async () => {
    const config: OkxConfig = {
      hasAuth: true, apiKey: "k", secretKey: "s", passphrase: "p", profile: "default", baseUrl: "https://www.okx.com",
      timeoutMs: 15_000, modules: [], readOnly: false, demo: true, site: "global", sourceTag: "test", verbose: false,
    } as OkxConfig;
    const fetchWith = (code: string, msg: string): typeof globalThis.fetch => async () =>
      new Response(JSON.stringify({ code, msg, data: [] }), { status: 400, headers: { "Content-Type": "application/json" } });
    for (const [code, msg] of [["51291", "The bot doesn't exist or has already stopped"], ["51000", "Parameter algoId error"]] as const) {
      const client = new OkxRestClient(config, fetchWith(code, msg));
      await assert.rejects(
        () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(client)),
        (err: unknown) => {
          const e = err as OkxApiError;
          const hint = e.suggestion ?? "";
          assert.equal(e.code, code);
          assert.equal(e.message, msg);
          assert.match(hint, /message above gives the reason/);
          assert.doesNotMatch(hint, /Do not retry on your own/);
          assert.doesNotMatch(hint, /Retry later or verify endpoint parameters/);
          return true;
        },
      );
    }
  });

  it("leaves unrelated API errors (rate limit / auth) untouched", async () => {
    for (const code of ["50011", "50113"]) {
      const original = new OkxApiError("nope", { code, suggestion: "original hint" });
      const client = { privatePost: async () => { throw original; } };
      await assert.rejects(
        () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(client)),
        (err: unknown) => err === original && (err as OkxApiError).suggestion === "original hint",
      );
    }
  });

  it("still guards an uncertain outcome (network error): do not retry on your own", async () => {
    const client = { privatePost: async () => { throw new NetworkError("timeout", "/api/v5/tradingBot/recurring/amend-smart-buy"); } };
    await assert.rejects(
      () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(client)),
      (err: unknown) => /Do not retry on your own/.test((err as OkxApiError).suggestion ?? "") && /orders --algoId/.test((err as OkxApiError).suggestion ?? ""),
    );
  });

  it("tells the agent to read the config back with `orders --algoId`, and that resending overwrites concurrent changes", async () => {
    const client = { privatePost: async () => { throw new NetworkError("timeout", "/api/v5/tradingBot/recurring/amend-smart-buy"); } };
    await assert.rejects(
      () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(client)),
      (err: unknown) => {
        const hint = (err as OkxApiError).suggestion ?? "";
        return /orders --algoId <id> --json/.test(hint) && /overwrite any change/.test(hint) && !/\bsafe\b/i.test(hint);
      },
    );
  });

  it("rejects an explicit empty smartBuy on create too, without any HTTP call", async () => {
    const { client, calls } = makeClient([{ algoId: "1", sCode: "0", sMsg: "" }]);
    await assert.rejects(() => tool("recurring_create_order").handler({ ...VALID_CREATE, smartBuy: "" }, ctx(client)), ValidationError);
    assert.equal(calls.length, 0);
  });

  it("guards a 5xx business code too, without rewriting it as a Smart recurring buy hint", async () => {
    const client = { privatePost: async () => { throw new OkxApiError("server error", { code: "500" }); } };
    await assert.rejects(
      () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(client)),
      (err: unknown) => (err as OkxApiError).code === "500" && /Do not retry on your own/.test((err as OkxApiError).suggestion ?? ""),
    );
  });

  it("rejects an explicit empty / whitespace smartBuy (an unset variable must not silently switch the strategy to Standard mode) and a non-string smartBuy", async () => {
    for (const smartBuy of ["", "   "]) {
      const { client, calls } = makeClient([], ok);
      await assert.rejects(() => spec().handler({ algoId: "1", smartBuy }, ctx(client)), ValidationError);
      assert.equal(calls.length, 0);
    }
    const { client, calls } = makeClient([], ok);
    await assert.rejects(() => spec().handler({ algoId: "1", smartBuy: { basis: "COST_BASIS" } }, ctx(client)), ValidationError);
    assert.equal(calls.length, 0);
  });

  for (const [label, raw] of [
    ["no envelope", undefined],
    ["empty envelope {}", {}],
    ["empty code", { code: "" }],
    ["null code", { code: null }],
  ] as const) {
    it(`does not report success when the response carries no success code (${label})`, async () => {
      const { client } = makeClient([], raw);
      await assert.rejects(
        () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(client)),
        (err: unknown) => {
          const e = err as OkxApiError;
          return e instanceof OkxApiError && /no success code/.test(e.message)
            && /Do not retry on your own/.test(e.suggestion ?? "") && /orders --algoId <id> --json/.test(e.suggestion ?? "");
        },
      );
    });
  }

  it("keeps real error codes ahead of the missing-code check: code '1' and a failed sCode item still surface as such", async () => {
    const one = makeClient([], { code: "1", msg: "boom" });
    await assert.rejects(
      () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(one.client)),
      (err: unknown) => err instanceof OkxApiError && (err as OkxApiError).code === "1" && /boom/.test((err as OkxApiError).message),
    );
    const item = makeClient([{ sCode: "51000", sMsg: "bad value" }], undefined);
    await assert.rejects(
      () => spec().handler({ algoId: "1", smartBuy: json(COST_BASIS) }, ctx(item.client)),
      (err: unknown) => err instanceof OkxApiError && (err as OkxApiError).code === "51000",
    );
  });

  it("keeps the older recurring writes unchanged: an envelope without a code is still accepted there", async () => {
    const { client } = makeClient([], {});
    await tool("recurring_amend_name").handler({ algoId: "1", stgyName: "x" }, ctx(client));
  });
});

describe("Smart recurring buy examples shown to users", () => {
  const EXAMPLE = /\{"basis":.*?\}\]\}\}/;

  it("the example in the smartBuy schema description parses and passes the local validation", () => {
    const m = SMART_BUY_PROP.description.match(EXAMPLE);
    assert.ok(m, "description must contain a complete JSON example");
    assert.doesNotThrow(() => JSON.parse(m[0]));
    assert.ok(parseSmartBuy(m[0]) !== null);
    assert.doesNotMatch(SMART_BUY_PROP.description, /COST_BASIS\|/);
  });
});
