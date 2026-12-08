<!-- triggers: earn, savings, dcd, onchain, autoearn, auto-earn, flash, flash-earn, bot, grid, dca, recurring, yield, staking, flexible, fixed, subscribe, redeem -->
# Earn & Bot Modules

## Earn Module (`packages/core/src/tools/earn/`)

The earn module is split into five sub-modules, each targeting a different OKX earn product. They share the parent `earn/index.ts` which registers tools with the shorthand `earn.all` (expands to all five sub-modules).

### savings (`earn/savings.ts`)
- Flexible savings: subscribe/redeem at any time, earn lending yield
- `earn_get_savings_balance` — current savings positions
- `earn_savings_purchase` / `earn_savings_redeem` — move funds in/out
- `earn_get_lending_rate_history` — lending rate history + fixed-term offers
- `earn_get_fixed_earn_products` — query fixed-term product pool (APR, term, remaining quota, sold-out status)
- `earn_get_fixed_order_list` — query user's fixed-term orders by state
- `earn_fixed_purchase` / `earn_fixed_redeem` — subscribe/redeem fixed-term products
- `earn_set_lending_rate` / `earn_get_lending_history` — rate management + personal lending records
- APY shown as current lending rate (changes hourly)

### dcd (`earn/dcd.ts`)
- Dual Currency Deposits: structured product — earn premium but may settle in either currency depending on price at expiry
- `earn_get_dcd_products` — list available DCD products by currency pair and tenor
- `earn_subscribe_dcd` — place DCD subscription (write operation)
- Higher yield than savings but with price risk at settlement

### onchain (`earn/onchain.ts`)
- On-chain staking: delegate assets to DeFi protocols or validator nodes
- `earn_get_onchain_offers` — list staking offers by currency
- `earn_subscribe_onchain` / `earn_redeem_onchain`
- Redemption may have a lock-up period (shown in `redemptionPeriod`)

### autoearn (`earn/autoearn.ts`)
- Auto-earn: automatically route idle funds to the best available yield product
- `earn_get_autoearn_config` — current auto-earn settings
- `earn_set_autoearn` — enable/configure auto-earn per currency (write)
- Internally calls savings or on-chain depending on the yield optimization

### flash (`earn/flash-earn.ts`)
- Flash Earn: time-limited, high-yield promotional earn events
- `earn_get_flash_earn_projects` — list flash earn projects, optionally filtered by status (upcoming / in-progress)
- Read-only module — no subscribe/redeem operations currently exposed
- Projects have limited quotas and specific start/end windows

### Sub-module ID Expansion

In config and CLI, `earn.all` is a shorthand that expands to all five earn sub-modules:
```
earn.all → [earn.savings, earn.dcd, earn.onchain, earn.autoearn, earn.flash]
```
This expansion happens in `packages/core/src/constants.ts`.

## Bot Module (`packages/core/src/tools/bot/`)

The bot module exposes two automated strategy types. Like earn, it uses `bot.all` shorthand.

### grid (`bot/grid.ts`)
- Grid trading bots: place buy/sell orders at regular price intervals
- Supports spot grid and contract grid variants
- `grid_create_order` — create a new grid bot (write)
- `grid_list_orders` — list running or historical grid bots with PnL
- `grid_get_order_details` — get detail of a specific grid bot
- `grid_get_sub_orders` — list sub-orders (grid trades) of a bot
- `grid_amend_order` — amend a running grid bot without stopping it (write); supports price-range mode (maxPx/minPx/gridNum), TP/SL mode (instId + tpTriggerPx/slTriggerPx/tpRatio/slRatio), or both combined in one call
- `grid_stop_order` — terminate a grid bot (write); stopType `"1"` closes all positions (default), `"2"` keeps positions open
- `grid_get_positions` — get open contract-grid positions (liqPx, mgnRatio, upl); contract_grid only (read)
- `grid_get_liquidate_price` — estimate liquidation price for a contract-grid bot before creating it; requires the full intended config (instId, sz, lever, maxPx, minPx, gridNum, direction) and fails fast listing any missing params; runType defaults to arithmetic `"1"`, basePos/triggerStrategy optional (read)
- `grid_close_position` — close remaining position after stopType=`"2"` stop (write); mktClose is required with no default (fund-moving): true=market, false=limit (provide sz and px); use `grid_get_positions` first to confirm the position exists

**Bot state field** (returned by `grid_get_order_details` and `dca_get_order_details`):
- `running` — strategy is active
- `no_close_position` — strategy stopped via stopType=`"2"`; remaining position is still open and must be closed explicitly (call stop again with stopType=`"1"`)
- `stopped` — strategy fully terminated

Source: verified via OKX demo API (`/api/v5/tradingBot/grid/orders-algo-details` and `/api/v5/tradingBot/dca/ongoing-list`) — state field is present in both grid and DCA list/detail responses.

### dca (`bot/dca.ts`)
- DCA bots (Martingale-style: staged entries with safety orders); not periodic fixed-amount buying — that is Recurring Buy, see `bot.recurring`
- `dca_create_order` — create a DCA bot (write)
- `dca_get_orders` — list active or historical DCA bots
- `dca_get_order_details` — **[deprecated]** get DCA bot position details; use `dca_get_positions` (same endpoint)
- `dca_get_positions` — get DCA bot position info (read)
- `dca_get_sub_orders` — list DCA cycles or orders within a cycle
- `dca_stop_order` — terminate a DCA bot (write); spot_dca requires stopType; contract_dca supports stopType `"1"` (close, default) or `"2"` (keep position)

### smart-portfolio (`bot/smart-portfolio.ts`)
- Smart Portfolio bots: auto-rebalancing multi-asset portfolio strategy
- Allocate across 2–10 assets; bot rebalances when actual allocation drifts beyond `deltaRatio`
- `smart_portfolio_create_order` — create a Smart Portfolio bot (write); `portfolioList` CCYs normalized to uppercase, dedup-checked, ratio sum must equal exactly 1 (exact decimals, no tolerance); `deltaRatio` truncated toward zero to two decimals from the raw string, result `∈ [0.01, 1)`
- `smart_portfolio_get_orders` — list running Smart Portfolio bots
- `smart_portfolio_get_orders` — list Smart Portfolio bots; `status=active` (default) returns running bots via `/orders-algo-pending`; `status=history` returns stopped bots via `/orders-algo-history` with optional `instType`/`state` filters
- `smart_portfolio_get_order_details` — get details for a specific bot by `algoId`
- `smart_portfolio_stop_order` — stop a running Smart Portfolio bot (write)
- `smart_portfolio_amend_rebalance` — update rebalance parameters of a running bot (write); `data` is always `[]` in response — only outer `code` is checked
- `smart_portfolio_instant_rebalance` — trigger an immediate rebalance (write); returns `triggered: boolean`
- `smart_portfolio_get_recommend_zones` — browse OKX-recommended portfolio configurations; `profitHistory` is stripped from response to limit context size
- `smart_portfolio_get_zones_backtest` — get historical backtest for a recommended zone
- `smart_portfolio_manual_pause` / `smart_portfolio_manual_resume` — pause / resume automatic rebalancing (write); body `{algoId}`; success is `code=0, data=[]` (accepted only)
- `smart_portfolio_add_investment` — add funds without changing the target (write); `addInvest` must be a positive exact decimal, `tradeQuoteCcy` optional (trim, case kept, blank → omitted); no network retry
- `smart_portfolio_edit_portfolio` — replace the complete target coins/weights, optionally with a top-up (write); no top-up → neither `addInvest` nor `tradeQuoteCcy` is sent; edit is not rolled back if the top-up fails
- Implementation split: validation in `bot/smart-portfolio-validation.ts` (+ exact decimals in `bot/smart-portfolio-decimal.ts`), operation tools in `bot/smart-portfolio-operations.ts`; CLI allow-lists for `bot recurring` / `bot smart-portfolio` in `packages/cli/src/command-options.ts`. See [13-smart-portfolio-api.md](13-smart-portfolio-api.md)

### recurring (`bot/recurring.ts`) — CLI-only
- Recurring Buy strategies; module `bot.recurring` is in `CLI_ONLY_MODULE_IDS`, **not** in `MODULES`, so no `recurring_*` tool is ever served over MCP. Reachable only as `okx bot recurring <sub>`. Full endpoint/validation notes: [recurring-api.md](recurring-api.md)
- 13 tools: `recurring_create_order`, `recurring_get_orders` (`status=active|history`), `recurring_get_order_details`, `recurring_get_sub_orders`, `recurring_pause`, `recurring_restart`, `recurring_stop_order`, `recurring_amend_name`, `recurring_amend_price_range`, `recurring_amend_amount`, `recurring_amend_time`, `recurring_amend_smart_buy` (Smart recurring buy, whole-config replace, exactly one rule per side), `recurring_add_investment`

### Sub-module ID Expansion

```
bot.all → [bot.grid, bot.dca, bot.smartportfolio]
```

`bot.recurring` is intentionally absent from the expansion (CLI-only).

## Write Safety

All subscribe/redeem/create/stop operations are `isWrite: true`. The MCP server enforces a confirmation flow for write tools — the agent must not bypass this with silent auto-confirms.

When the agent is managing a bot and encounters a `set-leverage` failure before starting the bot, it should **not** automatically stop the bot. Instead, it should surface the error and ask the user for guidance. (See issue #229 for the leverage-gap incident.)
