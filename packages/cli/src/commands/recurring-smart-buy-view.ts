// ---------------------------------------------------------------------------
// Read side of Smart Buy: how a list/detail item of a Recurring Buy strategy
// carries its current mode. The list endpoints (orders-algo-pending / -history)
// return the config at data[].bot.recurring.smartBuy, with the same field names
// as the create/amend request ({basis, params:{period?, aboveList, belowList}}).
// The top-level data[].smartBuy is accepted too, so a flatter shape still works.
// An absent / null config means normal mode.
// ---------------------------------------------------------------------------

type Rec = Record<string, unknown>;

function asRec(value: unknown): Rec | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : undefined;
}

/** The Smart Buy config of an item, or null when the item carries none (normal mode). */
export function readSmartBuy(item: Rec): Rec | null {
  const nested = asRec(asRec(asRec(item["bot"])?.["recurring"])?.["smartBuy"]);
  return nested ?? asRec(item["smartBuy"]) ?? null;
}

/** Compact mode label for a table cell: `normal`, `COST_BASIS`, `MOVING_AVERAGE/30`. */
export function smartBuyMode(item: Rec): string {
  const cfg = readSmartBuy(item);
  if (!cfg) return "normal";
  const basis = typeof cfg["basis"] === "string" ? cfg["basis"] : "?";
  const period = asRec(cfg["params"])?.["period"];
  return period === undefined || period === null || period === "" ? basis : `${basis}/${String(period)}`;
}

/** One-line description of a rule list, e.g. `trigger 1.1 -> x0.5`. */
function describeRules(list: unknown): string {
  if (!Array.isArray(list) || list.length === 0) return "-";
  return list.map((r) => `trigger ${String(asRec(r)?.["trigger"] ?? "?")} -> x${String(asRec(r)?.["multiplier"] ?? "?")}`).join("; ");
}

/** Key/value rows for the detail view; empty when the item carries no config. */
export function smartBuyRows(item: Rec): Rec {
  const cfg = readSmartBuy(item);
  if (!cfg) return {};
  const params = asRec(cfg["params"]);
  return {
    smartBuy: smartBuyMode(item),
    above: describeRules(params?.["aboveList"]),
    below: describeRules(params?.["belowList"]),
  };
}
