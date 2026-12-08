// ---------------------------------------------------------------------------
// Read side of Smart recurring buy: how a list/detail item of a Recurring Buy strategy
// carries its current mode. The list endpoints (orders-algo-pending / -history)
// return it at data[].bot.recurring.smartBuy (read contract, confirmed against the
// backend code), with the same field names as the create/amend request
// ({basis, params:{period?, aboveList, belowList}}). Standard mode is an explicit
// `null`. Only this path is read (no top-level fallback), so the CLI and the skill agree.
// A missing field or a value that cannot be read is `unknown` (never Standard mode).
// ---------------------------------------------------------------------------

type Rec = Record<string, unknown>;

function asRec(value: unknown): Rec | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : undefined;
}

/** What an item says about its mode. */
export type SmartBuyState =
  | { kind: "standard" } // smartBuy: null
  | { kind: "config"; config: Rec }
  | { kind: "missing" } // the response does not carry the field at all
  | { kind: "unknown" }; // present but unreadable (string, array, {}, no basis, odd containers)

/**
 * Classify the Smart recurring buy value of an item. Only an explicit null is Standard mode and only a config
 * object with a basis is a Smart recurring buy mode. A missing field is `missing` and anything unreadable is
 * `unknown`, so a misread is never shown as Standard mode.
 */
export function readSmartBuyState(item: Rec): SmartBuyState {
  const bot = item["bot"];
  if (bot === undefined || bot === null) return { kind: "missing" };
  const botRec = asRec(bot);
  if (!botRec) return { kind: "unknown" };
  const recurring = botRec["recurring"];
  if (recurring === undefined || recurring === null) return { kind: "missing" };
  const recurringRec = asRec(recurring);
  if (!recurringRec) return { kind: "unknown" };
  const raw = recurringRec["smartBuy"];
  if (raw === undefined) return { kind: "missing" };
  if (raw === null) return { kind: "standard" };
  const cfg = asRec(raw);
  const basis = cfg?.["basis"];
  return cfg && typeof basis === "string" && basis.trim() !== "" ? { kind: "config", config: cfg } : { kind: "unknown" };
}

/** Compact mode label for a table cell: `standard`, `COST_BASIS`, `MOVING_AVERAGE/30`, or `unknown` (missing or unreadable). */
export function smartBuyMode(item: Rec): string {
  const state = readSmartBuyState(item);
  if (state.kind === "standard") return "standard";
  if (state.kind !== "config") return "unknown";
  const basis = String(state.config["basis"]);
  const period = asRec(state.config["params"])?.["period"];
  return period === undefined || period === null || period === "" ? basis : `${basis}/${String(period)}`;
}

/** One-line description of a rule list, e.g. `trigger 1.1 -> x0.5`; several tiers are all listed. */
function describeRules(list: unknown): string {
  if (!Array.isArray(list) || list.length === 0) return "-";
  return list.map((r) => `trigger ${String(asRec(r)?.["trigger"] ?? "?")} -> x${String(asRec(r)?.["multiplier"] ?? "?")}`).join("; ");
}

/**
 * Key/value rows for the detail view. A missing field adds no row (the detail endpoint's shape is
 * not confirmed); an explicit null is the server saying Standard mode.
 */
export function smartBuyRows(item: Rec): Rec {
  const state = readSmartBuyState(item);
  if (state.kind === "missing") return {};
  if (state.kind === "standard") return { smartBuy: "standard" };
  if (state.kind === "unknown") return { smartBuy: "unknown (cannot read the Smart recurring buy config; check with --json)" };
  const params = asRec(state.config["params"]);
  return {
    smartBuy: smartBuyMode(item),
    above: describeRules(params?.["aboveList"]),
    below: describeRules(params?.["belowList"]),
  };
}
