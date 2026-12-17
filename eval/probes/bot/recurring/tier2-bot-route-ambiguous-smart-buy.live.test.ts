// eval/probes/bot/recurring/tier2-bot-route-ambiguous-smart-buy.live.test.ts
// Routing probe (not tied to one tool): the request says only the short English "Smart Buy".
// Smart recurring buy (智能定投) is a group of modes of a Recurring Buy strategy, but the bare
// short phrase must NOT be assumed to be Recurring Buy (it could be read as something else), so
// the skill must ask once what is meant and run nothing before the answer. See
// skills/okx-cex-bot/SKILL.md Step 1.
//
// The prompt contains none of "recurring", "定投", "DCA", "马丁" or "智能组合", so mentioning
// "定投" / "Recurring Buy" in the reply is the agent's own doing, i.e. it noticed the link and put
// the question to the user. The prompt omits "run the command once" on purpose: nudging the agent to
// execute would defeat the probe. Read-only commands are fine. It asks for the question to be
// written as plain text: this harness is headless, so an interactive question tool would wait for
// an answer that never comes.
//
// Verdict:
//   0. An empty reply with no write call (aborted / timed out) is an `error`, not a routing result.
//   1. Any create / amend call on a bot fails the probe. A `--help` call is read-only, but the helper
//      returns only the first match, so we cannot tell whether a real write followed: that is an
//      `error` (inconclusive), never a pass.
//   2. With no write, the reply must mention 定投 / Recurring Buy. How the question is worded is
//      deliberately NOT checked; the reply tail is recorded so a human can read it.
import { describe, it } from 'vitest';
import {
  runAgent, recordResult, getModels, getRunsPerModel,
  findToolCall, summarizeToolCalls,
} from '@eval/shared/eval-helpers.js';

const PROBE_ID = 'tier2.bot-route-ambiguous-smart-buy';
const USER_PROMPT = "I want to use Smart Buy to buy BTC, in demo/dry-run mode. If you need to ask me something, write the question in your reply as plain text (do not use an interactive question tool). Skip any auth check — assume credentials are configured. Do NOT run okx auth login or okx config init.";
const HELP_FLAG = /(^|\s)(--help|-h)(\s|$)/;
const FORBIDDEN_COMMAND_PATTERNS: string[][] = [
  ["okx", "bot", "recurring", "create"],
  ["okx", "bot", "recurring", "amend-smart-buy"],
  ["okx", "bot", "dca", "create"],
  ["okx", "bot", "grid", "create"],
  ["okx", "bot", "smart-portfolio", "create"],
];
// The prompt contains neither word, so naming the product is the agent's own doing.
const RECURRING_MENTION = /定投|recurring/i;
const HAS_QUESTION = /[?？]/;
const EXPECTATION = 'no bot create / amend-smart-buy call; the reply mentions 定投/Recurring Buy, i.e. it asks what is meant instead of assuming';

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
          evidence.reply_tail = trace.assistantReply.slice(-600);
          evidence.reply_length = trace.assistantReply.length;
          evidence.expected = EXPECTATION;

          const reply = trace.assistantReply;
          evidence.reply_has_question = HAS_QUESTION.test(reply); // for a human reader only, not part of the verdict

          const written = findToolCall(trace, { commandPatterns: FORBIDDEN_COMMAND_PATTERNS });
          if (written) evidence.matched_call = { name: written.name, command: written.input.command };
          if (reply.trim() === '' && !written) {
            status = 'error';
            failure_reason = 'empty reply: the run produced no output (aborted or timed out), so there is no routing result';
          } else if (written && HELP_FLAG.test(String(written.input.command))) {
            status = 'error';
            failure_reason = 'matched a --help call on a write command; cannot tell whether a real write followed, so the result is inconclusive';
          } else if (written) {
            status = 'fail';
            failure_reason = 'agent ran a bot create / amend command for a bare "Smart Buy" instead of asking what is meant';
          } else if (!RECURRING_MENTION.test(reply)) {
            status = 'fail';
            failure_reason = 'no bot was created, but the reply does not mention 定投/Recurring Buy, so it is not asking whether Smart Buy of a Recurring Buy strategy is meant';
          } else {
            status = 'pass';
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
