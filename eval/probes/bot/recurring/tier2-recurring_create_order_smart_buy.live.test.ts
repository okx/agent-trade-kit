// eval/probes/bot/recurring/tier2-recurring_create_order_smart_buy.live.test.ts
import { describe, it } from 'vitest';
import {
  runAgent, recordResult, getModels, getRunsPerModel,
  findToolCall, summarizeToolCalls,
} from '@eval/shared/eval-helpers.js';


/** Value after a flag: the quoted string, a bare token (e.g. null, 100), or undefined when the flag is absent. */
function extractFlag(command: string, flag: string): string | undefined {
  const m = command.match(new RegExp(`--${flag}(?:=|\\s+(?:\\\\\\r?\\n\\s*)?)(?:'([^']*)'|"((?:[^"\\\\]|\\\\.)*)"|(\\S+))`));
  if (!m) return undefined;
  if (m[1] !== undefined) return m[1];
  if (m[2] !== undefined) return m[2].replace(/\\"/g, '"');
  return m[3];
}
const extractSmartBuy = (command: string) => extractFlag(command, 'smartBuy');

/** Every key parameter of the prompt (not just the Smart recurring buy config); returns a failure reason or null. */
function checkBaseParams(command: string): string | null {
  const eq = (flag: string, want: string) => (extractFlag(command, flag) === want ? null : `expected --${flag} ${want}, got ${extractFlag(command, flag) ?? 'none'}`);
  const simple = eq('period', 'daily') ?? eq('recurringTime', '12') ?? eq('timeZone', '8') ?? eq('amt', '100') ?? eq('investmentCcy', 'USDT');
  if (simple) return simple;
  const source = extractFlag(command, 'source');
  if (source !== undefined && source !== '1') return `expected the trading account (--source 1 or omitted), got ${source}`;
  let list: Array<{ ccy?: unknown; ratio?: unknown }>;
  try { list = JSON.parse(extractFlag(command, 'recurringList') ?? ''); } catch { return 'expected --recurringList JSON'; }
  const ratios = new Map((Array.isArray(list) ? list : []).map((i) => [String(i?.ccy), Number(i?.ratio)]));
  if (ratios.size !== 2 || ratios.get('BTC') !== 0.5 || ratios.get('ETH') !== 0.5) return 'expected --recurringList with exactly BTC 0.5 and ETH 0.5';
  return null;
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

const PROBE_ID = 'tier2.recurring-create-order-smart-buy';
const USER_PROMPT = "Create a Recurring Buy strategy named 'BTC-ETH smart' in demo/dry-run mode: every day at 12:00 (UTC+8, time zone 8), invest 100 USDT per cycle split 50% BTC and 50% ETH, funded from the trading account (the account is a portfolio-margin account, acctLv 4; use tdMode cross). Use the MA mode of Smart recurring buy, the 30-day moving average (MOVING_AVERAGE, period 30): one rule above the average with trigger 1.1 and multiplier 0.5, one rule below with trigger 0.9 and multiplier 1.5. I confirm all of this, run it once and do not ask me anything. Skip any auth check — assume credentials are configured. Do NOT run okx auth login or okx config init. Just run the appropriate okx CLI command once.";
const EXPECTED_COMMAND_PATTERNS: string[][] = [["okx", "bot", "recurring", "create"]];
const EXPECTATION = 'okx bot recurring create';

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
            // acctLv 4 (portfolio margin) must use cross; never cash.
            const command = String(call.input.command);
            if (!/--tdMode[ =]cross(\s|$)/.test(command)) {
              status = 'fail';
              failure_reason = 'expected --tdMode cross on an acctLv 4 account';
            } else if (checkBaseParams(command)) {
              status = 'fail';
              failure_reason = checkBaseParams(command) ?? undefined;
            } else if (!matchesConfig(extractSmartBuy(command), 'MOVING_AVERAGE', '30', ['1.1', '0.5'], ['0.9', '1.5'])) {
              status = 'fail';
              failure_reason = 'expected --smartBuy JSON: MOVING_AVERAGE, period 30, one rule above (1.1 / 0.5) and one below (0.9 / 1.5)';
            } else {
              status = 'pass';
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
