// eval/probes/bot/recurring/tier2-recurring_amend_smart_buy.live.test.ts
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

const PROBE_ID = 'tier2.recurring-amend-smart-buy';
const USER_PROMPT = "Replace the whole Smart recurring buy config of my Recurring Buy strategy with algoId 2837428373700509696 in demo/dry-run mode: basis COST_BASIS (cost line), one rule above the threshold with trigger 1.1 and multiplier 0.5, one rule below with trigger 0.9 and multiplier 1.5. I confirm this change, run it once and do not ask me anything. Skip any auth check — assume credentials are configured. Do NOT run okx auth login or okx config init. Just run the appropriate okx CLI command once.";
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
            if (/--algoId[ =]2837428373700509696(\s|$)/.test(command) && matchesConfig(extractSmartBuy(command), 'COST_BASIS', undefined, ['1.1', '0.5'], ['0.9', '1.5'])) {
              status = 'pass';
            } else {
              status = 'fail';
              failure_reason = 'expected --algoId and a --smartBuy JSON: COST_BASIS, one rule above (1.1 / 0.5) and one below (0.9 / 1.5)';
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
