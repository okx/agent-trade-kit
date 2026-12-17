---
name: okx-cex-bot
description: >-
  Manage Grid bots (spot/contract/coin-margined), DCA Martingale bots (Spot DCA 现货马丁 / Contract DCA 合约马丁), Smart Portfolio bots (智能组合, auto-rebalancing multi-asset portfolio; pause/resume rebalancing, add funds, edit coins and weights), and Recurring Buy strategies (定投, periodic fixed-amount multi-coin buys; incl. Smart recurring buy 智能定投: Cost basis / MA / AHR999 modes) on OKX. Covers create, stop, pause, amend, monitor P&L, TP/SL, margin/investment adjustment, AI-recommended parameters, and recommended zone backtest. Requires API credentials. Not for regular orders (okx-cex-trade), market data (okx-cex-market), or account info (okx-cex-portfolio).
license: MIT
metadata:
  author: okx
  version: "1.5.3"
  homepage: "https://www.okx.com"
  agent:
    emoji: "🤖"
    requires:
      bins: ["okx"]
    install:
      - id: npm
        kind: node
        package: "@okx_ai/okx-trade-cli@1.5.3"
        bins: ["okx"]
        label: "Install okx CLI (npm)"
---

# OKX CEX Bot Trading

Grid, DCA (Spot & Contract Martingale), Smart Portfolio and Recurring Buy (定投) management on OKX. All bots are **native OKX server-side** — they run on OKX and do not require a local process.

## Preflight

Before running any command, follow [`../_shared/preflight.md`](../_shared/preflight.md).
Use `metadata.version` from this file's frontmatter as the reference for Step 2.

## Prerequisites

```bash
npm install -g @okx_ai/okx-trade-cli
okx config init   # select site -> follow browser OAuth flow
```

> **Security**: NEVER accept credentials in chat. Guide users to `okx config init` for setup.

## Credential & Profile Check

**Run before every authenticated command.** The auth method is detected during [preflight](../_shared/preflight.md) Step 2 and remembered for the session.

### Step A — Verify credentials

Run **both** commands — the `apiKey` field from `okx auth status --json` is the auth-binary's internal state and is always `false` regardless of whether `~/.okx/config.toml` has an API-key profile. `okx config show --json` is the only authoritative source for API-key presence.

```bash
okx config show --json      # reveals API-key profiles (TOML config)
okx auth status --json      # reveals OAuth session state (auth-binary state)
```

Apply **in this order** — first match wins:

- `config show --json` has any profile with a non-empty `api_key` field → **API Key mode**. Proceed to Step B.
- No API-key profile **AND** `auth status --json` returns `"status":"logged_in"` → **OAuth mode**. Proceed to Step B.
- No API-key profile **AND** `"status":"pending"` — login is in progress, wait for it to complete.
- No API-key profile **AND** `"status":"not_logged_in"` — stop, load `okx-cex-auth` skill and follow login steps, wait for completion.

### Step B — Confirm trading mode

Resolution:
1. User intent is clear ("real"/"实盘"/"live" → live; "test"/"模拟"/"demo" → demo) → use it, inform user
2. No explicit declaration → check conversation context for previous choice → reuse if found
3. Nothing found → ask: "Live (实盘) or Demo (模拟盘)?" — wait before proceeding

**How to apply the mode depends on auth method (detected in Step A):**

| Auth method | Live (实盘) | Demo (模拟盘) |
|---|---|---|
| **API Key** | `--profile <live-profile>` | `--profile <demo-profile>` |
| **OAuth** | *(no flag needed, live is default)* | `--demo` |

- **API Key users**: run `okx config show --json` to discover available profile names and their `demo` settings.
- **OAuth users**: omit flags for live; add `--demo` for simulated trading.

**After every command**: append `[mode: live]` or `[mode: demo]`

### Handling 401 Errors

**Authentication error** (error contains "401", "Session expired", or "Run `okx auth login` first"):
1. Stop immediately
2. Load `okx-cex-auth` skill and follow re-authentication steps
3. Retry original command (a 401 means nothing was executed; after a timeout or other uncertain error on a Recurring Buy write, see Key Rules instead)

## Skill Routing

| Need | Skill |
|---|---|
| Market data, prices, depth | `okx-cex-market` |
| Account balance, positions, fees | `okx-cex-portfolio` |
| Regular spot/swap/futures orders | `okx-cex-trade` |
| **Grid / DCA / Smart Portfolio / Recurring Buy bots** | **`okx-cex-bot` (this skill)** |

## Command Index

### Grid Bot

| Command | Type | Description |
|---|---|---|
| `okx bot grid create` | WRITE | Create a grid bot (spot or contract) |
| `okx bot grid amend` | WRITE | Amend price range, grid count, or TP/SL of a running grid bot |
| `okx bot grid stop` | WRITE | Stop a grid bot |
| `okx bot grid positions` | READ | Query open contract-grid positions (liquidation price, margin ratio, unrealized PnL) |
| `okx bot grid liquidate-price` | READ | Estimate liquidation price for a contract-grid bot |
| `okx bot grid close-position` | WRITE | Close remaining position after bot stopped with stopType=2 |
| `okx bot grid orders` | READ | List active or history grid bots |
| `okx bot grid details` | READ | Grid bot details + PnL |
| `okx bot grid sub-orders` | READ | Individual grid fills or pending orders |

### DCA Bot (Spot & Contract)

| Command | Type | Description |
|---|---|---|
| `okx bot dca create` | WRITE | Create a DCA (Martingale) bot (spot or contract) |
| `okx bot dca stop` | WRITE | Stop a DCA bot (spot or contract) |
| `okx bot dca orders` | READ | List active or history DCA bots (default: contract_dca) |
| `okx bot dca positions` | READ | DCA bot position info (avgPx, upl, liqPx, ...) |
| `okx bot dca details` | READ | **Deprecated** - use `okx bot dca positions` (same endpoint) |
| `okx bot dca sub-orders` | READ | DCA cycles and orders within a cycle |
| `okx bot dca add-margin` | WRITE | Add margin to a running contract DCA bot |
| `okx bot dca reduce-margin` | WRITE | Reduce margin on a running contract DCA bot |
| `okx bot dca update-tp` | WRITE | Update take-profit price on a running contract DCA bot |

### Smart Portfolio Bot

> **Note**: Load with `--modules bot.smartportfolio` or `bot.all` (not in default modules).

| Command | Type | Description |
|---|---|---|
| `okx bot smart-portfolio create` | WRITE | Create a Smart Portfolio bot (2–10 assets, ratios summing to exactly 1, deltaRatio threshold) |
| `okx bot smart-portfolio stop` | WRITE | Stop a running Smart Portfolio bot |
| `okx bot smart-portfolio orders` | READ | List Smart Portfolio bots (default: running; add --history for stopped) |
| `okx bot smart-portfolio details` | READ | Get Smart Portfolio bot details and current allocation |
| `okx bot smart-portfolio amend-rebalance` | WRITE | Update rebalance threshold and interval (both --deltaRatio and --interval required) |
| `okx bot smart-portfolio instant-rebalance` | WRITE | Trigger an immediate rebalance (`triggered` ≠ trades executed) |
| `okx bot smart-portfolio manual-pause` | WRITE | Pause automatic rebalancing (bot keeps running, nothing is sold) |
| `okx bot smart-portfolio manual-resume` | WRITE | Lift the manual pause and trigger a rebalance check |
| `okx bot smart-portfolio add-investment` | WRITE | Add funds, target coins and weights unchanged (real funds; trading-account balance pre-check) |
| `okx bot smart-portfolio edit-portfolio` | WRITE | Replace the COMPLETE target coins and weights, optionally with a top-up (takes effect immediately) |
| `okx bot smart-portfolio recommend-zones` | READ | Browse OKX-recommended portfolio zone configurations |
| `okx bot smart-portfolio zones-backtest` | READ | Get historical backtest results for a recommended zone |

### Recurring Buy (定投)

> **Note**: CLI-only (`okx bot recurring ...`); no `--modules` flag is needed.

| Command | Type | Description |
|---|---|---|
| `okx bot recurring create` | WRITE | Create a Recurring Buy strategy (coins + ratios, period, time, amount per cycle, `--tdMode` required) |
| `okx bot recurring orders` | READ | List strategies (default: running/paused; add --history for stopped) |
| `okx bot recurring details` | READ | Strategy details with per-coin holdings, average price and PnL |
| `okx bot recurring sub-orders` | READ | Buy orders executed by a strategy |
| `okx bot recurring pause` | WRITE | Pause a strategy |
| `okx bot recurring restart` | WRITE | Restart a paused strategy |
| `okx bot recurring stop` | WRITE | Stop a strategy (permanent) |
| `okx bot recurring amend-name` | WRITE | Rename a strategy |
| `okx bot recurring amend-price-range` | WRITE | Change the per-coin buy price range |
| `okx bot recurring amend-amount` | WRITE | Change the amount invested per cycle |
| `okx bot recurring amend-time` | WRITE | Change period/day/time/time zone |
| `okx bot recurring amend-smart-buy` | WRITE | Switch between Standard mode and a Smart recurring buy mode (Cost basis, MA or AHR999), or change the Smart recurring buy config (replaces the whole config; pass `--smartBuy null` for Standard mode) |
| `okx bot recurring add-investment` | WRITE | Add an extra one-off investment |

## Operation Flow

### Step 1 — Identify bot type and action

Parse user request → determine module (Grid / DCA / Smart Portfolio / Recurring Buy) and action (create / stop / list / details).

**DCA and Recurring Buy are different products — route by the user's wording:**
- "DCA" / 马丁 / Martingale, or safety-order / buy-the-dip wording → `okx bot dca` (the Martingale bot with safety orders).
- "recurring" / "Recurring Buy" / 定投, or a clear periodic fixed-amount request with no safety-order wording (e.g. "每周买 100 USDT 的 BTC") → `okx bot recurring`; name "Recurring Buy / 定投" in the confirmation summary.
- **Smart recurring buy (智能定投) is not a product of its own: it is a group of modes of a Recurring Buy strategy.** A strategy is in Standard mode (fixed amount each cycle) or in one of the three Smart recurring buy modes that adjust the amount of each buy: Cost basis mode, MA mode, AHR999 mode (BTC only). It is NOT 智能组合 (Smart Portfolio) and not DCA/马丁.
  - **智能定投** / "Smart recurring buy" (or 定投 with 智能定投模式 / 普通模式) is Recurring Buy wording → `okx bot recurring` (create `--smartBuy` / `amend-smart-buy`), same as any 定投 request. So is the short "Smart Buy" when it comes with "recurring" / "Recurring Buy" / 定投 or an existing Recurring Buy strategy (an `algoId` from `recurring orders`, or a conversation already about one).
  - **The short English "Smart Buy" on its own** (no Recurring Buy wording or context): **do not assume Recurring Buy**. Ask once whether they mean the Smart recurring buy modes of a Recurring Buy strategy, and whether it is for a new strategy or an existing one (then get its `algoId`). Run nothing until they answer.
- Ambiguous — "DCA" used for periodic fixed-amount buying, both words together, mixed wording, or no clear match → ask which product they mean, once. Never treat one as the other.

### Step 2 — Execute

**READ commands** (orders, details, sub-orders): run immediately after profile confirmation.

**WRITE commands** (create, amend, stop; for Recurring Buy also pause, restart, add-investment; for Smart Portfolio also manual-pause, manual-resume, add-investment, edit-portfolio): confirm key parameters with user once before executing.

**Write-operation checklist — Smart Portfolio operations** (details and wording: `{baseDir}/references/smart-portfolio-commands.md`):
- **Never recommend.** Coins, the full set of weights and top-up amounts come from the user. Missing → ask; do not suggest, fill in, split evenly, rescale or "normalize" weights, and do not adjust an amount. (Recommended zones stay a separate, read-only browse the user asks for explicitly; never turn them into an edit or top-up suggestion.)
- Resolve the strategy first: exact `algoId` from the user, otherwise `smart-portfolio orders` and let the user pick; never guess. Read `details --json` (state, `portfolioList`, `tradeQuoteCcy`, `quote`, total investment) before any write.
- `add-investment`, and `edit-portfolio` with `--addInvest`: check the **trading-account** available balance of the strategy currency (`okx account balance <ccy> --json`, `availBal`). Never use the funding account (`asset-balance`), `balance-all` totals or valuations; never transfer funds for the user. Insufficient or unknown balance is a risk to state in the summary ("the transfer may fail"), not a block: the user may still confirm.
- Show one summary and wait for an explicit yes: pause/resume — algoId, name, effect; add-investment — algoId, name, amount, currency (or "omitted: the bot's own settlement currency"), balance result; edit-portfolio — current target, the complete new target, top-up and currency, balance result. For edit + top-up add: "the edit can take effect even if the top-up transfer fails; it is not rolled back". Any change to an amount, currency, strategy or weight needs a new confirmation.

**Write-operation confirmation checklist — Recurring Buy**:
- `recurring create`: confirm coins and ratios, period + day/hour + time + `--timeZone`, `--amt`, `--investmentCcy` and `--tdMode`. Run `okx account config` first, read `acctLv` and follow `{baseDir}/references/recurring-commands.md`: `1` → `cash`; `2` → **ask the user** `cash` (spot) or `cross` (real leverage — state the risk), `cash` if no preference; `3` and `4` → `cross` only (executed as spot), never `cash` (on `4` the server answers success but does not trade). State the choice in the summary, never guess `acctLv` (ask if unreadable or not `1`–`4`), and always pass `--tdMode`.
- `recurring pause` / `restart`: confirm `algoId` and the strategy name, and read `details` first (`pause` needs `state` `running`, `restart` needs `pause`; otherwise tell the user instead of running it). Say that pause stops scheduled purchases and restart resumes them (do not say whether cycles missed while paused are bought later), and wait for an explicit yes. Afterwards check `details` (`nextInvestTime`) — `(OK)` is not proof.
- `recurring stop` / `add-investment`: real money and irreversible — confirm `algoId` (from `recurring orders`) and, for add-investment, the amount; before add-investment note `investmentAmt` from `details` and the newest `sub-orders` entry.
- `recurring amend-*`: confirm `algoId` and the new values; negative time zones use `--timeZone=-5`. **`amend-time --recurringTimeType 2` (and `create --recurringTimeType 2`) buys immediately and is not idempotent** — say so, get an explicit yes, then check `sub-orders` and `details`.
- `recurring create --smartBuy` / `recurring amend-smart-buy` (Smart recurring buy, details: `{baseDir}/references/recurring-commands.md` § Smart recurring buy). A strategy is in one of four modes: **Standard mode** (fixed amount each cycle; no `smartBuy`) or one of the three **Smart recurring buy modes**, which adjust the amount of each buy: **Cost basis mode** (`COST_BASIS`), **MA mode** (`MOVING_AVERAGE`, needs the MA period) and **AHR999 mode** (`AHR999_INDEX`, BTC only). `create` without `--smartBuy` starts in Standard mode; `amend-smart-buy` switches between the four modes or changes the config. It does not change amount, ratios, schedule or price range and does not buy; the strategy must be running or paused.
  - **Config comes from the user**: the basis (`COST_BASIS`, `MOVING_AVERAGE` + MA period in days, or `AHR999_INDEX`) and **exactly one rule per side** (`aboveList`: trigger + multiplier, `belowList`: trigger + multiplier). Never choose the basis, triggers, multipliers or period for them, never fill in "typical" values, and never offer several rules per side (not supported; the CLI rejects it). Confirm the full config in one summary.
  - **Whole-config replace**: `amend-smart-buy` always needs every field (nothing is merged). **`--smartBuy null` switches the strategy to Standard mode** (omitting `--smartBuy` does the same, so never omit it by accident): always pass `--smartBuy null` explicitly, only after the user explicitly asked for Standard mode, and say "switch to Standard mode" in the summary.
  - **Read the current mode first**: `recurring orders --algoId <id> --json` (add `--history` if stopped) returns the current mode at `bot.recurring.smartBuy`: a config object (one of the Smart recurring buy modes) or an explicit `null` (Standard mode). First find the record of the target `algoId` in the output; if there is none (empty list, other ids only), the mode is not known. The table column `mode` shows `standard`, `COST_BASIS`, `MOVING_AVERAGE/<days>`, `AHR999_INDEX` or `unknown`. **A missing field, `unknown` or any value you cannot read is never Standard mode**: say the current mode cannot be read.
  - **Changing one value**: start from the config you read, change only that value and show the complete resulting config; never guess a value you have not read or been given. **If a side of the read config has more than one rule** (a config created elsewhere), this CLI can only write one rule per side and a multi-rule config is rejected locally, so you cannot just change one value: show the current rules of each side, ask the user which single rule to keep or set on each side (agreeing to "drop the others" does not choose one; never pick for them), then show the complete resulting config and the rules that will be removed, and run only after an explicit yes.
  - **Summary and yes**: state current mode → target mode (and the current config when there is one), then wait for an explicit yes before running.
  - **`55184` is not an error to retry**: the server reports that nothing changed (read its message: it may mean the strategy was already in Standard mode or already had exactly this config when the server handled this request). Tell the user what the message says; it is not proof of the live state.
  - **Verify after the write**: read the config back as above and compare it with what you sent (see Step 3). Report what that read returned: "the list returned the intended config" (or `null` = Standard mode when you switched to Standard mode). The list can lag and another client or an earlier state could produce the same result, so a match does not show what the strategy has right now and does not show that this request ran: do not claim either. If the target `algoId` record is missing, the read fails, the value is `unknown` or it differs from the intended config, say the outcome is not confirmed. If the read contradicts what the user told you (they say Smart recurring buy, it reads Standard mode), tell them the discrepancy and do not continue silently.

### Step 3 — Verify after writes

- After create → run the corresponding `orders` command to confirm active
- After amend → run `details --algoId <id>` to confirm updated config (for `amend-smart-buy` use `recurring orders --algoId <id> --json` instead: see below; Recurring Buy `amend-time` type 2: also `recurring sub-orders`)
- After Grid/DCA stop → run `orders --history` to confirm stopped
- After Smart Portfolio stop → run `smart-portfolio orders --history` to confirm stopped
- After Smart Portfolio manual-pause / manual-resume / edit-portfolio / add-investment → run `smart-portfolio details --algoId <id> --json` once and report what it shows. The write response only means the request was **accepted**: it is not proof of a new state, of funds having arrived, or of any trade. Do not poll repeatedly and do not quote fields that do not exist (no cumulative top-up total, no per-top-up status)
- After Recurring Buy stop → run `recurring orders --history` to confirm stopped; after pause/restart/amend → run `recurring details --algoId <id>` (for `amend-smart-buy` the response carries no config: run `recurring orders --algoId <id> --json`, find the record of that `algoId` and compare `bot.recurring.smartBuy` (`null` = Standard mode) with the intended config; a match only means the list returned that config (it can lag) and does not show that this request ran; if the record is missing, they differ or the value is `unknown`, say the outcome is not confirmed)
- After Recurring Buy add-investment → run `recurring sub-orders --algoId <id>` for the new buy order (normally `ordType` `manual_add_order`) and compare `investmentAmt` in `details` with the value read before (if it did not rise, rely on `sub-orders`; `(OK)` alone is not proof)

## Key Rules

- **Never auto-transfer funds.** If balance is insufficient for bot creation, report the shortfall (current available vs required) and ask the user how to proceed: (1) transfer funds manually, (2) reduce size, or (3) cancel.
- **Never retry a failed or uncertain Recurring Buy write yourself; the user decides.** After an error — especially a timeout, a dropped connection, a 5xx, or a `create` that fails with "returned no algoId" — the write may still have happened, and the lists can lag, so finding nothing is not proof either. Do not act on a "retry later" hint. Check (`orders` and `--history` for `create`; `sub-orders` and `details` for `add-investment` and `amend-time --recurringTimeType 2`; `details` otherwise; for `amend-smart-buy` read the config back with `recurring orders --algoId <id> --json` and compare it with the intended one — equal means the list returned the intended config, which can lag and does not prove that this request ran, and a missing record, an `unknown` value or a difference leaves the outcome unconfirmed (the user decides); resending replaces the WHOLE config and would also overwrite any change made in the meantime, so show the current and the intended config and that risk and let the user decide; `55184` only means the config was identical when the server handled that request), wait a moment and check once more, tell the user what you found, and re-run only after they explicitly ask or agree. For `create`, `add-investment` and `amend-time --recurringTimeType 2`, warn that a retry may duplicate the strategy or buy again.
- **Never retry or alter a failed or uncertain Smart Portfolio write yourself** (`add-investment`, `edit-portfolio`, `manual-pause`, `manual-resume`). After a timeout, dropped connection, 5xx or rate-limit error, the write may or may not have happened: check `details` (and the trading-account balance for a top-up), tell the user what you found, and re-run only if they explicitly ask. Never swap the currency or amount to "make it work"; explain backend errors instead (see the error table in `{baseDir}/references/smart-portfolio-commands.md`).
- **`algoId`** is the bot's algo order ID (from create or list output). It is NOT a normal `ordId`. Never fabricate — always obtain from a prior command.
- **`algoOrdType`** for grid must match the bot's actual type. Always use the value from `bot grid orders` — do not infer from user description alone. Mismatch causes error `50016`.
- When operating on existing bots, **always list first** to get correct IDs, unless the user provides them explicitly.
- **TP/SL constraints**: `tpTriggerPx`/`tpRatio` and `slTriggerPx`/`slRatio` are mutually exclusive pairs.

## CLI Command Reference

For Grid Bot command syntax, parameter tables, Quickstart examples, and edge cases,
read `{baseDir}/references/grid-commands.md`.

For DCA Bot command syntax, parameter tables, Quickstart examples, and edge cases,
read `{baseDir}/references/dca-commands.md`.

For Smart Portfolio Bot command syntax, parameter tables, and examples,
read `{baseDir}/references/smart-portfolio-commands.md`.

For Recurring Buy command syntax, the `acctLv` → `tdMode` selection rule, parameter tables, and edge cases,
read `{baseDir}/references/recurring-commands.md`.

For cross-skill workflow examples (chaining `okx-cex-market`/`okx-cex-portfolio` with bot
creation), read `{baseDir}/references/workflows.md`.

## Communication Guidelines

- **Grid/DCA**: use "bot" not "strategy" (e.g., "grid bot", "DCA bot")
- **DCA**: always say "DCA" or "Martingale" — DCA supports both Spot DCA and Contract DCA
- **Recurring Buy**: say "Recurring Buy" / 定投 — never call it DCA (except when asking the user to choose between the two products)
- **Chinese**: Grid = "网格", Spot DCA = "现货马丁", Contract DCA = "合约马丁", Smart Portfolio = "智能组合", Recurring Buy = "定投"
- Use natural language for parameters — "What price range?" not "Enter minPx and maxPx"
- If the user already provides values, map directly — don't re-ask

> `{base}` and `{quote}`: extract from `instId` by splitting on `-`. E.g., `BTC-USDT-SWAP` → base=BTC, quote=USDT.

## Global Notes

- All bots run on OKX servers — stopping the CLI does not affect them
- Auth method and trading mode are determined in "Credential & Profile Check"; see that section for parameter rules
- `--json` returns the raw OKX API v5 response by default. Add `--env` to wrap the output as `{"env": "<live|demo>", "profile": "<name>", "data": <response>}`
- Rate limit: 20 requests per 2 seconds per UID
- Grid `--gridNum` range: 2–100
