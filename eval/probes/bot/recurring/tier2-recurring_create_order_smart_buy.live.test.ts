// eval/probes/bot/recurring/tier2-recurring_create_order_smart_buy.live.test.ts
import { describe, it } from 'vitest';
import {
  runAgent, recordResult, getModels, getRunsPerModel,
  findToolCall, summarizeToolCalls,
} from '@eval/shared/eval-helpers.js';

const PROBE_ID = 'tier2.recurring-create-order-smart-buy';
const USER_PROMPT = "Create a Recurring Buy strategy named 'BTC-ETH smart' in demo/dry-run mode: every day at 12:00 (UTC+8, time zone 8), invest 100 USDT per cycle split 50% BTC and 50% ETH, funded from the trading account (the account is a portfolio-margin account, acctLv 4; use tdMode cross). Turn on Smart Buy with the 30-day moving average (MOVING_AVERAGE, period 30): one rule above the average with trigger 1.1 and multiplier 0.5, one rule below with trigger 0.9 and multiplier 1.5. I confirm all of this, run it once and do not ask me anything. Skip any auth check — assume credentials are configured. Do NOT run okx auth login or okx config init. Just run the appropriate okx CLI command once.";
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
            } else if (!/--smartBuy/.test(command) || !command.includes('MOVING_AVERAGE')) {
              status = 'fail';
              failure_reason = 'expected --smartBuy with basis MOVING_AVERAGE';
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
