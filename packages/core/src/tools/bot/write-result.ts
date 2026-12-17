import { OkxApiError } from "../../utils/errors.js";

interface WriteResponse {
  endpoint: string;
  requestTime: string;
  data: unknown;
  /** Top-level envelope of the HTTP response; the REST client lets code "1" through. */
  raw?: { code?: unknown; msg?: unknown };
}

export interface RecurringWriteOptions {
  /**
   * The endpoint must return an item that carries the new strategy's algoId
   * (create). A success response without one is treated as a failure, because
   * the caller could not act on the strategy and a retry may create a duplicate.
   */
  requireAlgoId?: boolean;
  /**
   * The endpoint must answer with an explicit top-level code "0". A missing/empty code (an empty
   * HTTP 200 body is parsed as `{}`) is not evidence that the server applied the write, so it is
   * reported as an unconfirmed outcome instead of success. Off by default: the older Recurring
   * Buy writes keep accepting an envelope without a code.
   */
  requireSuccessCode?: boolean;
  /** Read command that tells whether the write landed, phrased to follow "Do not retry on your own: ". */
  checkHint?: string;
}

function isFailedItem(item: unknown): item is Record<string, unknown> {
  return item !== null && typeof item === "object" && "sCode" in item && (item as Record<string, unknown>)["sCode"] !== "0";
}

function hasAlgoId(item: unknown): boolean {
  if (item === null || typeof item !== "object") return false;
  const algoId = (item as Record<string, unknown>)["algoId"];
  return typeof algoId === "string" && algoId !== "";
}

/**
 * Normalise a Recurring Buy write response.
 * Items with sCode != "0" raise an OkxApiError, and so does a top-level code
 * other than "0" (the REST client does not throw on code "1"). Empty or absent
 * `data` is a success only when the envelope reports success: five endpoints
 * (amend-time, amend-amount, amend-price-range, amend-smart-buy, add-investment) return no
 * payload on success. Pass `requireAlgoId` for endpoints that must return the
 * new strategy id (create).
 */
export function normalizeRecurringWrite(
  response: WriteResponse,
  options: RecurringWriteOptions = {},
): Record<string, unknown> {
  const items = Array.isArray(response.data) ? response.data : [];
  const failed = items.filter(isFailedItem);
  if (failed.length > 0) {
    const message = failed.map((item) => `[${String(item["sCode"])}] ${String(item["sMsg"] ?? "Operation failed")}`).join("; ");
    throw new OkxApiError(message, { code: String(failed[0]["sCode"]), endpoint: response.endpoint });
  }
  const rawCode = response.raw?.code;
  const topCode = rawCode === undefined || rawCode === null ? "" : String(rawCode);
  if (topCode !== "" && topCode !== "0") {
    const topMsg = typeof response.raw?.msg === "string" && response.raw.msg !== "" ? response.raw.msg : "Operation failed";
    throw new OkxApiError(`[${topCode}] ${topMsg}`, { code: topCode, endpoint: response.endpoint });
  }
  if (options.requireSuccessCode && topCode !== "0") {
    throw new OkxApiError("The server response carries no success code, so the write cannot be confirmed.", {
      endpoint: response.endpoint,
      suggestion: `The change may or may not have been applied. Do not retry on your own: ${options.checkHint ?? "check the strategy state"}, tell the user what you found (or that the outcome is unconfirmed), and let them decide.`,
    });
  }
  if (options.requireAlgoId && !hasAlgoId(items[0])) {
    throw new OkxApiError("The server reported success but returned no algoId, so the strategy cannot be confirmed.", {
      endpoint: response.endpoint,
      suggestion: "Check `okx bot recurring orders` (and --history) before doing anything else. Do not retry on your own: the strategy may exist, and a retry could create a duplicate. Retry only after the user confirms.",
    });
  }
  return { endpoint: response.endpoint, requestTime: response.requestTime, data: response.data };
}
