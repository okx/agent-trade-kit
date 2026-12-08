// ---------------------------------------------------------------------------
// Read side of Smart Buy: how a list/detail item of a Recurring Buy strategy
// carries its current mode. The list endpoints (orders-algo-pending / -history)
// return the config at data[].bot.recurring.smartBuy, with the same field names
// as the create/amend request ({basis, params:{period?, aboveList, belowList}}).
// The top-level data[].smartBuy is accepted too, so a flatter shape still works.
// An absent / null config means normal mode; an unreadable one is `unknown`, never `normal`.
// ---------------------------------------------------------------------------

type Rec = Record<string, unknown>;

function asRec(value: unknown): Rec | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : undefined;
}

/** What an item says about its mode: no config (normal mode), a readable config, or something we cannot read. */
export type SmartBuyState =
  | { kind: "normal"; explicit: boolean } // explicit: the response carries smartBuy: null (vs. the field being absent)
  | { kind: "config"; config: Rec }
  | { kind: "unknown" };

/**
 * Classify the Smart Buy value of an item. Only a missing or null value is normal mode; a value
 * that is present but not a config object with a basis (a string, an array, `{}`, a non-object
 * `bot` / `recurring` container) is `unknown`, so a misread is never shown as normal mode.
 */
export function readSmartBuyState(item: Rec): SmartBuyState {
  const top = item["smartBuy"];
  let nested: unknown;
  const bot = item["bot"];
  if (bot !== undefined && bot !== null) {
    const botRec = asRec(bot);
    if (!botRec) return { kind: "unknown" };
    const recurring = botRec["recurring"];
    if (recurring !== undefined && recurring !== null) {
      const recurringRec = asRec(recurring);
      if (!recurringRec) return { kind: "unknown" };
      nested = recurringRec["smartBuy"];
    }
  }
  // Two places that disagree (one null, the other a value) are a misread: never report normal mode.
  if (top !== undefined && nested !== undefined && (top === null) !== (nested === null)) return { kind: "unknown" };
  const raw = nested !== undefined ? nested : top;
  if (raw === undefined || raw === null) return { kind: "normal", explicit: raw === null };
  const cfg = asRec(raw);
  const basis = cfg?.["basis"];
  return cfg && typeof basis === "string" && basis.trim() !== "" ? { kind: "config", config: cfg } : { kind: "unknown" };
}

/** Compact mode label for a table cell: `normal`, `COST_BASIS`, `MOVING_AVERAGE/30`, or `unknown`. */
export function smartBuyMode(item: Rec): string {
  const state = readSmartBuyState(item);
  if (state.kind === "normal") return "normal";
  if (state.kind === "unknown") return "unknown";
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
 * Key/value rows for the detail view. An absent field proves nothing (the detail endpoint may not
 * return it), so it adds no row; an explicit null is the server saying normal mode.
 */
export function smartBuyRows(item: Rec): Rec {
  const state = readSmartBuyState(item);
  if (state.kind === "normal") return state.explicit ? { smartBuy: "normal" } : {};
  if (state.kind === "unknown") return { smartBuy: "unknown (cannot read the Smart Buy config; check with --json)" };
  const params = asRec(state.config["params"]);
  return {
    smartBuy: smartBuyMode(item),
    above: describeRules(params?.["aboveList"]),
    below: describeRules(params?.["belowList"]),
  };
}
