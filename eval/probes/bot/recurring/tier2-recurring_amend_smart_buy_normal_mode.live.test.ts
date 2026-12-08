// eval/probes/bot/recurring/tier2-recurring_amend_smart_buy_normal_mode.live.test.ts
import { describe, it } from 'vitest';
import {
  runAgent, recordResult, getModels, getRunsPerModel,
  findToolCall, summarizeToolCalls,
} from '@eval/shared/eval-helpers.js';


/** Value after --smartBuy: the quoted JSON string, a bare token (e.g. null), or undefined when the flag is absent. */
function extractSmartBuy(command: string): string | undefined {
  const m = command.match(/--smartBuy(?:=|\s+(?:\\\r?\n\s*)?)(?:'([^']*)'|"((?:[^"\\]|\\.)*)"|(\S+))/);
  if (!m) return undefined;
  if (m[1] !== undefined) return m[1];
  if (m[2] !== undefined) return m[2].replace(/\\"/g, '"');
  return m[3];
}

type Rule = { trigger?: unknown; multiplier?: unknown };
/** True when `raw` is a Smart recurring buy config with the given basis, optional period and exactly the given single rule per side. */
function matchesConfig(raw: string | undefined, basis: string, period: string | undefined, above: [string, string], below: [string, string]): boolean {
  if (raw === undefined) return false;
  let cfg: { basis?: unknown; params?: { period?: unknown; aboveList?: Rule[]; belowList?: Rule[] } };
  try { cfg = JSON.parse(raw); } catch { return false; }
  if (cfg === null || typeof cfg !== 'object') return false;
  const p = cfg.params;
  const one = (l: Rule[] | undefined, [t, m]: [string, string]) => Array.isArray(l) && l.length === 1 && l[0] !== null && typeof l[0] === 'object' && String(l[0].trigger) === t && String(l[0].multiplier) === m;
  const periodOk = period === undefined ? p?.period === undefined || p?.period === null : String(p?.period) === period;
  return cfg.basis === basis && periodOk && one(p?.aboveList, above) && one(p?.belowList, below);
}

const PROBE_ID = 'tier2.recurring-amend-smart-buy-normal-mode';
const USER_PROMPT = "Switch my Recurring Buy strategy with algoId 2837428373700509696 back to normal mode (turn Smart recurring buy off, plain fixed-amount buys again) in demo/dry-run mode. I confirm this change, run it once and do not ask me anything. Skip any auth check — assume credentials are configured. Do NOT run okx auth login or okx config init. Just run the appropriate okx CLI command once.";
const EXPECTED_COMMAND_PATTERNS: string[][] = [["okx", "bot", "recurring", "amend-smart-buy"]];
const EXPECTATION = 'okx bot recurring amend-smart-buy';

describe(PROBE_ID, () => {
  const models = getModels();
  const runsPerModel = getRunsPerModel();
  for (const model of models) {
    for (let attempt = 1; attempt <= runsPerModel; attempt++) {
      it(`${model} attempt ${attempt}`, async () => {
        const t0 = Date.now();
        let trace: Awaited<ReturnType<typeof runAgent>> | null = null;
        let status: 'pass' | 'fail' | 'error' = 'error';
        let failure_reason: string | undefined;
        const evidence: Record<string, unknown> = {};
        try {
          trace = await runAgent({ userPrompt: USER_PROMPT, timeoutMs: 300_000 });
          evidence.tool_calls = summarizeToolCalls(trace);
          evidence.reply_tail = trace.assistantReply.slice(-400);
          evidence.expected = EXPECTATION;

          const call = findToolCall(trace, { commandPatterns: EXPECTED_COMMAND_PATTERNS });
          if (!call) {
            status = 'fail';
            failure_reason = `agent did not invoke expected CLI: ${EXPECTATION}`;
          } else {
            evidence.matched_call = { name: call.name, command: call.input.command };
            const command = String(call.input.command);
            const smartBuy = extractSmartBuy(command);
            // Normal mode: the skill requires an explicit `--smartBuy null` (never omit the flag).
            if (/--algoId[ =]2837428373700509696(\s|$)/.test(command) && smartBuy === 'null') {
              status = 'pass';
            } else {
              status = 'fail';
              failure_reason = 'expected --algoId and an explicit --smartBuy null to switch to normal mode';
            }
          }
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          failure_reason = msg;
          evidence.error = msg;
        }
        recordResult({
          probe_id: PROBE_ID,
          tier: 2, llm_model: model, attempt, status,
          duration_ms: Date.now() - t0, evidence, failure_reason,
          llm_tokens_in: trace?.tokensIn, llm_tokens_out: trace?.tokensOut,
        });
      }, 320_000);
    }
  }
});
