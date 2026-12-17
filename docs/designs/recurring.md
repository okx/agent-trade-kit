# Design: Recurring Buy — CLI-only module `bot.recurring`

Issue #223 · Jira ALGO-47987 · Status: approved (module-registry row `bot.recurring`).

## Goal

Expose the OKX Recurring Buy lifecycle (create, list, details, sub-orders, pause/restart/stop, four amends, add-investment) as `okx bot recurring <sub>` CLI commands. Per TL decision there are **no MCP tools** for this module, so the MCP tool list, `system_get_capabilities` and `--modules` are unchanged (179 tools, 18 modules).

## Design

- `packages/core/src/tools/bot/recurring.ts` — 13 `ToolSpec`s in module `bot.recurring`, plus `recurring-validation.ts` (table-driven schedule/list validation), `smart-recurring-buy.ts` (Smart recurring buy parser + amend error hints) and `write-result.ts` (sCode handling that treats empty `data` as success).
- **CLI-only mechanism (option A′)**: `CLI_ONLY_MODULE_IDS = ["bot.recurring"]` in `constants.ts`; the id is *not* in `MODULES` / `BOT_SUB_MODULE_IDS` / defaults. `config.modules` is validated against `MODULES`, so it can never contain the id, and the existing `buildTools` filter (`config.modules ∩ spec.module`) excludes the specs from MCP with zero new filter code. `ToolSpec.module` widens to `ModuleId | CliOnlyModuleId`. The CLI runner ignores module gating, so the specs stay reachable (and keep write audit logging, `--aiBuilderCode` handling and the CLI↔ToolSpec drift guard).
- CLI: `commands/bot-recurring.ts` (separate file to keep `bot.ts` focused), `handleBotRecurringCommand` in `index.ts`, `cli-registry.ts` subgroup, new parser flags, and `parseCli` pre-processing so `--timeZone -5` works.

### Smart recurring buy (`smartBuy` on create, `recurring_amend_smart_buy`) — issue #226

- Naming: the feature is called "Smart recurring buy" (智能定投, modes as in the app: Standard / Cost basis / MA / AHR999 mode); the API and CLI identifiers keep the short form (`smartBuy`, `amend-smart-buy`, `recurring_amend_smart_buy`).
- Contract: "智能定投 OpenAPI 创建与编辑接口". Create gains an optional `smartBuy` object; the new `POST /api/v5/tradingBot/recurring/amend-smart-buy` takes `{algoId, smartBuy}`. Both share one parser, `parseSmartBuy` (`smart-recurring-buy.ts`), so create and amend can never validate differently.
- CLI shape: one flat string flag `--smartBuy '<json>'` (same convention as `--recurringList`); the nested object is assembled in the handler. `smartBuy` is a strict-only option (`STRICT_ONLY_OPTIONS`) allow-listed on `bot recurring create` and `bot recurring amend-smart-buy` only.
- **Scope decision: exactly ONE rule per side (`aboveList` and `belowList`) for all three bases.** The contract allows several tiers for COST_BASIS / MOVING_AVERAGE; this integration deliberately does not. 0 or ≥2 rules are rejected locally on create and amend, and no description, usage or skill text advertises multi-tier.
- Client-side checks are limited to the contract's invariants: basis enum, `params` object, `period` required for MOVING_AVERAGE only, exactly-one-rule lists, positive decimal `trigger`/`multiplier`, `belowList.trigger <= aboveList.trigger`, unknown keys rejected. Trigger/multiplier ranges and allowed MA periods are server-owned (contract §2.4) and are not copied here.
- Amend replaces the whole config. Omitted / `null` switches the strategy to Standard mode, so the handler always sends `smartBuy: null` in that case (never compacted away). Descriptions and the skill require an explicit "current mode → Standard mode" confirmation.
- `amend-smart-buy` is replace-by-value, hence idempotent: wrapped with `idempotentWrite`. Business codes 50014 / 51000 / 51291 / 55184 / 51059 keep their code, message, endpoint and traceId (`withSmartBuyErrorHints`). The server uses these codes loosely (observed in testing: editing a stopped strategy returns 51291, the contract says 51059; an invalid algoId gave 51000 with "Parameter algoId error"), so the tool does not translate a code into a cause: the server's message is the reason. The only things added are a read-only next step (`orders --algoId <id> --json`, `--history` for a stopped strategy) and, for 55184, "nothing changed". The suggestion also replaces the client's generic "Retry later ..." fallback (an HTTP 4xx with a business code), which the uncertain-outcome guard would otherwise read as an unconfirmed write. Hints avoid the word "retry".
- `amend-smart-buy` requires an explicit top-level code `"0"` (`requireSuccessCode`): an empty HTTP 200 body / `{}` is reported as an unconfirmed outcome with the "do not retry on your own" guard, not as success. The older recurring writes keep accepting an envelope without a code (backward compatible).
- `--aiBuilderCode` stays on `create` (becomes `tag`, also with `smartBuy`); it is not offered on `amend-smart-buy` because the contract defines no `tag` there.
- Rate limit: inherits the module's `RPS = 10`; the contract is silent on this endpoint's own quota.
- Read side: the list endpoints (`orders-algo-pending` / `-history`) return the current config at `data[].bot.recurring.smartBuy` (same field names as the request; read contract, confirmed against the backend code): a config object, or an explicit `null` for Standard mode. `orders` prints a `mode` column and `--json` the full item (`commands/smart-recurring-buy-view.ts`; only this path is read). A missing field or an unreadable value is `unknown`, never Standard mode. `details` prints the config only if its endpoint returns it (not confirmed). The skill reads the current mode with `orders --algoId <id>` (the target record must be present) and reads an amend back the same way; a match only means the list returned that config (the list can lag) and does not show that this request ran.

### Alternatives rejected

- `cliOnly` flag on `ToolSpec` + `buildTools` filter: new shared field and leaks in capability snapshot / `--modules` hints.
- Handlers inside `packages/cli` bypassing `ToolSpec`: loses audit logging, builder-code tagging and the drift guard.
- Defaulting/auto-detecting `tdMode` in code: rejected by the TL; the skill guides the choice by `acctLv` instead (the code neither defaults nor checks it against the account).

## Risks

- Widening `ToolSpec.module` touches shared types → regression tests (`recurring.test.ts`, `packages/mcp/test/server.test.ts`) assert no `recurring_*` tool is ever listed or callable over MCP.
- `allToolSpecs()` is a public export and now includes CLI-only specs; custom servers must go through `buildTools(config)`.
- Real-API behaviour (empty-data endpoints, array stop body) is covered by unit tests on the request/response shape; live verification is a manual smoke on a demo account.
