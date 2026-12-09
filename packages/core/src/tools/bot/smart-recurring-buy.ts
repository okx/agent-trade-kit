import { OkxApiError, ValidationError } from "../../utils/errors.js";
import type { ToolArgs, ToolContext } from "../types.js";

/**
 * Smart recurring buy configuration of a Recurring Buy strategy (OpenAPI contract
 * "智能定投 OpenAPI 创建与编辑接口", §2). Create and amend-smart-buy share this parser.
 *
 * Scope decision: EXACTLY ONE rule per side (aboveList and belowList) for every basis.
 * The contract allows several tiers for COST_BASIS / MOVING_AVERAGE, but this integration does not.
 * Value ranges (trigger / multiplier / allowed MA periods) are controlled by the server's effective
 * configuration and are deliberately not checked here (contract §2.4).
 */

export const SMART_BUY_BASES = ["COST_BASIS", "MOVING_AVERAGE", "AHR999_INDEX"] as const;
export type SmartBuyBasis = (typeof SMART_BUY_BASES)[number];

export interface SmartBuyRule {
  trigger: string;
  multiplier: string;
}

export interface SmartBuyConfig {
  basis: SmartBuyBasis;
  params: {
    period?: string;
    aboveList: [SmartBuyRule];
    belowList: [SmartBuyRule];
  };
}

const POSITIVE_DECIMAL_RE = /^\d+(\.\d+)?$/;
const POSITIVE_INTEGER_RE = /^[1-9]\d*$/;
const EXAMPLE = '{"basis":"COST_BASIS","params":{"aboveList":[{"trigger":"1.1","multiplier":"0.5"}],"belowList":[{"trigger":"0.9","multiplier":"1.5"}]}}';

type Obj = Record<string, unknown>;

function isObject(value: unknown): value is Obj {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function rejectUnknownKeys(obj: Obj, allowed: readonly string[], where: string): void {
  const unknown = Object.keys(obj).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new ValidationError(`${where} has unknown field(s): ${unknown.join(", ")}. Allowed: ${allowed.join(", ")}.`);
  }
}

function parseJsonObject(raw: string): Obj {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ValidationError(`smartBuy is not valid JSON: ${raw}`, `Provide smartBuy as a JSON object, e.g. ${EXAMPLE}`);
  }
  if (!isObject(parsed)) {
    throw new ValidationError("smartBuy must be a JSON object (or null).", `Example: ${EXAMPLE}`);
  }
  return parsed;
}

/** String or number -> string; anything else (incl. null / "") is rejected. */
function readValue(source: Obj, key: string, where: string, pattern: RegExp, what: string): string {
  const value = source[key];
  if ((typeof value !== "string" && typeof value !== "number") || !pattern.test(String(value)) || Number(value) <= 0) {
    throw new ValidationError(`${where} "${key}" must be ${what}, got: ${JSON.stringify(value)}.`);
  }
  return String(value);
}

function parseRule(raw: unknown, side: "aboveList" | "belowList"): SmartBuyRule {
  const where = `smartBuy.params.${side}[0]`;
  if (!isObject(raw)) {
    throw new ValidationError(`${where} must be an object {trigger, multiplier}.`);
  }
  rejectUnknownKeys(raw, ["trigger", "multiplier"], where);
  return {
    trigger: readValue(raw, "trigger", where, POSITIVE_DECIMAL_RE, "a positive decimal number"),
    multiplier: readValue(raw, "multiplier", where, POSITIVE_DECIMAL_RE, "a positive decimal number"),
  };
}

/** Exactly one rule per side - never 0, never more than one. */
function parseSide(params: Obj, side: "aboveList" | "belowList"): [SmartBuyRule] {
  const list = params[side];
  if (!Array.isArray(list)) {
    throw new ValidationError(`smartBuy.params.${side} is required and must be an array with exactly one rule {trigger, multiplier}.`);
  }
  if (list.length !== 1) {
    throw new ValidationError(`smartBuy.params.${side} must contain exactly one rule, got ${list.length}.`);
  }
  return [parseRule(list[0], side)];
}

/** MA needs a period (days); the other bases must not carry one (null / absent is fine). */
function parsePeriod(params: Obj, basis: SmartBuyBasis): string | undefined {
  const period = params["period"];
  if (basis === "MOVING_AVERAGE") {
    return readValue(params, "period", "smartBuy.params", POSITIVE_INTEGER_RE, "a positive integer (days) when basis is MOVING_AVERAGE");
  }
  if (period !== undefined && period !== null) {
    throw new ValidationError(`smartBuy.params.period is only allowed when basis is MOVING_AVERAGE (basis is ${basis}).`);
  }
  return undefined;
}

function parseBasis(root: Obj): SmartBuyBasis {
  const basis = root["basis"];
  if (typeof basis !== "string" || !(SMART_BUY_BASES as readonly string[]).includes(basis)) {
    throw new ValidationError(`smartBuy.basis must be one of: ${SMART_BUY_BASES.join(", ")}, got: ${JSON.stringify(basis)}.`);
  }
  return basis as SmartBuyBasis;
}

/**
 * Parse the `smartBuy` JSON string. Omitted / the literal "null" means "no Smart recurring buy" and returns null
 * (create: Standard mode; amend: switch to Standard mode). An explicit empty / whitespace string is
 * rejected: an unset shell variable must not silently switch an existing strategy to Standard mode.
 * Anything else is validated and returned in the exact shape the API expects.
 */
export function parseSmartBuy(raw: string | undefined): SmartBuyConfig | null {
  if (raw === undefined) return null;
  if (raw.trim() === "") {
    throw new ValidationError(
      'Parameter "smartBuy" is empty. Omit it or pass the literal null for Standard mode, or pass the complete Smart recurring buy JSON.',
    );
  }
  if (raw.trim() === "null") return null;
  const root = parseJsonObject(raw);
  rejectUnknownKeys(root, ["basis", "params"], "smartBuy");
  const basis = parseBasis(root);
  const params = root["params"];
  if (!isObject(params)) {
    throw new ValidationError("smartBuy.params is required and must be an object.");
  }
  rejectUnknownKeys(params, ["period", "aboveList", "belowList"], "smartBuy.params");
  const period = parsePeriod(params, basis);
  const aboveList = parseSide(params, "aboveList");
  const belowList = parseSide(params, "belowList");
  // Contract §2.4: the highest below-threshold must not exceed the lowest above-threshold.
  if (Number(belowList[0].trigger) > Number(aboveList[0].trigger)) {
    throw new ValidationError(
      `smartBuy.params.belowList trigger (${belowList[0].trigger}) must not be greater than aboveList trigger (${aboveList[0].trigger}).`,
    );
  }
  return { basis, params: { ...(period === undefined ? {} : { period }), aboveList, belowList } };
}

/** A complete, parseable example that passes the local validation. */

/** Shared `smartBuy` input-schema fragment (flat string; the nested object is assembled in the handler). */
export const SMART_BUY_PROP = {
  type: "string",
  description:
    `Smart recurring buy config as a JSON object, e.g. ${EXAMPLE}. ` +
    "basis is COST_BASIS (cost line), MOVING_AVERAGE (also needs params.period in days, e.g. \"30\") or AHR999_INDEX (BTC only: other coins keep the base amount); period is not allowed for the other two. " +
    "Exactly one rule per side (aboveList and belowList) for every basis. " +
    "Values are decimal strings; trigger/multiplier/period ranges are enforced by the server.",
} as const;

/**
 * Business codes of amend-smart-buy that deserve an actionable hint (contract §5). No hint may say "retry": see isUncertainOutcome.
 * Actual server behavior (observed in testing) is authoritative where it differs from the contract: editing a stopped strategy
 * returns 51291 (not 51059), an unknown algoId returns 51000 (not 51291). So no hint may assume a single cause for its code,
 * and none may branch on the localized message text.
 */
const SMART_BUY_ERROR_HINTS: Readonly<Record<string, string>> = {
  "50014": "A required parameter is missing: pass --algoId and, to use a Smart recurring buy mode, a complete --smartBuy object with basis and params.",
  "51000": "A parameter was rejected. Read the error message first: it names the parameter. If it names algoId (an unknown algoId also returns 51000), check the algoId with `okx bot recurring orders` (add --history for a stopped strategy). Otherwise check the smartBuy values: basis, the MA period, the trigger/multiplier ranges and that the belowList trigger is not greater than the aboveList trigger (allowed ranges are set by the server).",
  "51291": "The strategy does not exist, is not accessible or has already stopped (a stopped strategy cannot be edited): check the algoId with `okx bot recurring orders --algoId <id>` and, if it is not listed, with --history (it must be a Recurring Buy strategy of this account).",
  "55184": "Nothing changed: the server reports the strategy already had this exact Smart recurring buy config (or was already in Standard mode) when it handled this request. No action is needed unless the user wants a different config.",
  "51059": "The strategy cannot be edited in its current state (for example an investment is in progress). Check `okx bot recurring details --algoId <id>`, wait a moment, then ask the user.",
};

type Handler = (args: ToolArgs, context: ToolContext) => Promise<unknown>;

/** Re-throw known amend-smart-buy business errors with the same code/message/endpoint/traceId and an actionable suggestion. */
export function withSmartBuyErrorHints(handler: Handler): Handler {
  return async (args, context) => {
    try {
      return await handler(args, context);
    } catch (error) {
      const hint = error instanceof OkxApiError && error.code !== undefined ? SMART_BUY_ERROR_HINTS[error.code] : undefined;
      if (!(error instanceof OkxApiError) || hint === undefined) throw error;
      throw new OkxApiError(error.message, {
        code: error.code,
        endpoint: error.endpoint,
        traceId: error.traceId,
        cause: error.cause,
        suggestion: hint,
      });
    }
  };
}
