# CLI Reference

## CLI vs MCP tool names

Subcommands use **spaces** (`okx swap algo place`, `okx bot grid create`), not hyphens. AI agents see the same features under underscored MCP tool names (`swap_place_algo_order`, `bot_grid_create_order`). Do **NOT** convert an MCP tool identifier into a hyphen-joined CLI command — `okx swap place-algo` is not a valid command and will be rejected with `Unknown command`. Per-module mapping tables live in `skills/okx-cex-trade/references/<module>-commands.md`.

## Installation

```bash
npm install -g @okx_ai/okx-trade-cli
```

## Global Options

| Option | Description |
|--------|-------------|
| `--profile <name>` | Choose profile from `~/.okx/config.toml` |
| `--demo` | Use simulated trading (demo) mode |
| `--json` | Raw JSON output (useful for scripting with `jq`) |
| `--help` | Show help |

```bash
# Pipe to jq
okx account balance --json | jq '.[] | {ccy: .ccy, eq: .eq}'
```

## Exit Codes

| Code | Meaning |
|------|---------|
| `0` | Success |
| `1` | Any failure — network error, authentication error, argument validation error, or OKX business rejection (e.g. insufficient balance, invalid instrument) |

Exit code 1 indicates failure.

> **Partial batch failure:** if _any_ item in a batch request has `sCode != "0"`, the command exits with code 1. Agents and scripts should inspect the JSON output to identify which individual items failed.

```bash
# Safe to use in scripts — exit code 1 if order was rejected for any reason
okx spot place --instId BTC-USDT --side buy --ordType market --sz 100 --json
if [ $? -ne 0 ]; then
  echo "Order failed"
fi

# Batch: exit code 1 even if only some orders fail — check each item's sCode
okx spot batch place orders.json --json | jq '.[] | select(.sCode != "0")'
```

---

## market — Market Data (no API key required)

```bash
okx market ticker BTC-USDT
okx market tickers SPOT
okx market orderbook BTC-USDT --sz 5
okx market candles BTC-USDT --bar 1H --limit 10
okx market instruments --instType SWAP
okx market funding-rate BTC-USDT-SWAP
okx market funding-rate BTC-USDT-SWAP --history --limit 10
okx market mark-price --instType SWAP --instId BTC-USDT-SWAP
okx market trades BTC-USDT --limit 20
okx market trades BTC-USDT --history --after <tradeId> --limit 100   # page back through the last 3 months
okx market index-ticker --instId BTC-USD
okx market price-limit BTC-USDT-SWAP
okx market open-interest --instType SWAP

# pair-spread — spread statistics between two instruments
okx market pair-spread BTC-USDT-SWAP ETH-USDT-SWAP
okx market pair-spread BTC-USDT-SWAP ETH-USDT-SWAP --bar 5m --window 4H
okx market pair-spread BTC-USDT-SWAP ETH-USDT-SWAP --backtest-time 1715000000000 --json
```

Supported candle intervals: `1m` `3m` `5m` `15m` `30m` `1H` `2H` `4H` `6H` `12H` `1D` `2D` `3D` `1W` `1M` `3M`

UTC+0 bars supported by `okx market candles` (from 6H up): `6Hutc` `12Hutc` `1Dutc` `2Dutc` `3Dutc` `1Wutc` `1Mutc` `3Mutc`

This full list applies to `candles`.

---

## account

```bash
okx account balance
okx account balance BTC,ETH
okx account asset-balance              # funding account balance
okx account positions
okx account bills
okx account bills --archive            # bills older than 7 days (up to 3 months)
okx account fees --instType SPOT
okx account config
okx account max-size --instId BTC-USDT-SWAP --tdMode cross
okx account max-withdrawal
okx account positions-history
okx account set-position-mode --posMode net_mode
```

---

## spot — Spot Trading

```bash
okx spot orders
okx spot orders --instId BTC-USDT --history
okx spot get --instId BTC-USDT --ordId 123456
okx spot fills --instId BTC-USDT
okx spot place --instId BTC-USDT --side buy --ordType market --sz 100
okx spot place --instId BTC-USDT --side sell --ordType limit --sz 0.001 --px 70000
# With attached TP/SL
okx spot place --instId BTC-USDT --side buy --ordType limit --sz 0.001 --px 60000 \
  --tpTriggerPx 65000 --tpOrdPx 64900 --slTriggerPx 58000 --slOrdPx 57900
okx spot amend --instId BTC-USDT --ordId 123456 --newPx 68000
okx spot cancel BTC-USDT --ordId 123456
```

---

## swap — Perpetual Contracts

```bash
okx swap positions
okx swap orders --history
okx swap get --instId BTC-USDT-SWAP --ordId 123456
okx swap fills --instId BTC-USDT-SWAP
okx swap place --instId BTC-USDT-SWAP --side buy --ordType market --sz 1 --posSide long --tdMode cross
# With attached TP/SL
okx swap place --instId BTC-USDT-SWAP --side buy --ordType market --sz 1 --posSide long --tdMode cross \
  --tpTriggerPx 100000 --tpOrdPx 99900 --slTriggerPx 85000 --slOrdPx 84900
okx swap cancel BTC-USDT-SWAP --ordId 123456
okx swap close --instId BTC-USDT-SWAP --mgnMode cross
okx swap leverage --instId BTC-USDT-SWAP --lever 10 --mgnMode cross
okx swap get-leverage --instId BTC-USDT-SWAP --mgnMode cross
```

---

## futures — Delivery Contracts

```bash
okx futures orders
okx futures orders --history
okx futures positions
okx futures fills
okx futures place --instId BTC-USDT-250328 --side buy --ordType market --sz 1 --tdMode cross
# With attached TP/SL
okx futures place --instId BTC-USDT-250328 --side buy --ordType market --sz 1 --tdMode cross \
  --tpTriggerPx 100000 --tpOrdPx 99900 --slTriggerPx 85000 --slOrdPx 84900
okx futures cancel BTC-USDT-250328 --ordId 123456
okx futures get --instId BTC-USDT-250328 --ordId 123456
```

---

## bot — Trading Bots

```bash
# ── Spot Grid (algoOrdType: grid) ─────────────────────────────────────────────
# List / query
okx bot grid orders --algoOrdType grid
okx bot grid orders --algoOrdType grid --history
okx bot grid orders --algoOrdType grid --instId BTC-USDT
okx bot grid details --algoOrdType grid --algoId <algoId>
okx bot grid sub-orders --algoOrdType grid --algoId <algoId>          # filled trades
okx bot grid sub-orders --algoOrdType grid --algoId <algoId> --pending # open orders (--live: deprecated alias)

# Create spot grid — invest in quote currency (USDT)
okx bot grid create --instId BTC-USDT --algoOrdType grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 --quoteSz 100

# Create spot grid — invest in base currency (BTC)
okx bot grid create --instId BTC-USDT --algoOrdType grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 --baseSz 0.001

# Create spot grid — geometric spacing (runType 2)
okx bot grid create --instId BTC-USDT --algoOrdType grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 --quoteSz 100 --runType 2

# Stop spot grid (stopType: 1=sell all holdings (default), 2=keep holdings)
okx bot grid stop --algoId <algoId> --algoOrdType grid --instId BTC-USDT
okx bot grid stop --algoId <algoId> --algoOrdType grid --instId BTC-USDT --stopType 2

# ── Contract Grid (algoOrdType: contract_grid) ────────────────────────────────
# List / query
okx bot grid orders --algoOrdType contract_grid
okx bot grid orders --algoOrdType contract_grid --history
okx bot grid details --algoOrdType contract_grid --algoId <algoId>
okx bot grid sub-orders --algoOrdType contract_grid --algoId <algoId>

# Create contract grid — neutral direction, 3x leverage, 100 USDT margin
okx bot grid create --instId BTC-USDT-SWAP --algoOrdType contract_grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 \
  --direction neutral --lever 3 --sz 100

# Create contract grid — long direction, 5x leverage, 100 USDT margin
okx bot grid create --instId BTC-USDT-SWAP --algoOrdType contract_grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 \
  --direction long --lever 5 --sz 100

# Create contract grid — short direction, 3x leverage, 100 USDT margin
okx bot grid create --instId BTC-USDT-SWAP --algoOrdType contract_grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 \
  --direction short --lever 3 --sz 100

# Create coin-margined contract grid — sz is in BTC (not USDT)
okx bot grid create --instId BTC-USD-SWAP --algoOrdType contract_grid \
  --maxPx 100000 --minPx 80000 --gridNum 20 \
  --direction long --lever 5 --sz 0.1

# Stop contract grid (stopType: 1=close position+stop (default), 2=keep position+stop)
okx bot grid stop --algoId <algoId> --algoOrdType contract_grid --instId BTC-USDT-SWAP
okx bot grid stop --algoId <algoId> --algoOrdType contract_grid --instId BTC-USDT-SWAP --stopType 2

# Contract grid positions (liquidation price, margin ratio, unrealized PnL) — contract_grid only
okx bot grid positions --algoId <algoId> --algoOrdType contract_grid

# Estimate liquidation price before creating a contract grid (full intended config required)
okx bot grid liquidate-price --instId BTC-USDT-SWAP --sz 100 --lever 3 \
  --maxPx 100000 --minPx 80000 --gridNum 10 --direction neutral

# Close the remaining position after stopping with --stopType 2 (close mode is required)
okx bot grid close-position --algoId <algoId> --mktClose                      # market close
okx bot grid close-position --algoId <algoId> --no-mktClose --sz <size> --px <price> # limit close

# ── Moon Grid (algoOrdType: moon_grid) — list/query only ─────────────────────
okx bot grid orders --algoOrdType moon_grid
okx bot grid details --algoOrdType moon_grid --algoId <algoId>

# ── Contract DCA ──────────────────────────────────────────────────────────────
okx bot dca orders [--algoId <algoId>] [--instId <instId>]
okx bot dca orders --history
okx bot dca positions --algoId <algoId>
okx bot dca details --algoId <algoId>   # deprecated, use `positions`
okx bot dca sub-orders --algoId <algoId>
okx bot dca sub-orders --algoId <algoId> --cycleId <cycleId>
okx bot dca sub-orders --algoId <algoId> [--cycleId <cycleId>] [--after <id>] [--before <id>] [--limit <n>]

okx bot dca create \
  --instId BTC-USDT-SWAP --lever 3 --direction long \
  --initOrdAmt 100 --safetyOrdAmt 50 --maxSafetyOrds 3 \
  --pxSteps 0.03 --pxStepsMult 1 --volMult 1 --tpPct 0.03
# Note: safetyOrdAmt, pxSteps, pxStepsMult, volMult are required when maxSafetyOrds > 0

# With optional params (stop-loss, trigger strategy)
okx bot dca create \
  --instId BTC-USDT-SWAP --lever 3 --direction long \
  --initOrdAmt 100 --safetyOrdAmt 50 --maxSafetyOrds 3 \
  --pxSteps 0.03 --pxStepsMult 1 --volMult 1 \
  --tpPct 0.03 --slPct 0.15 --slMode market

okx bot dca stop --algoId <algoId>
```

### Smart Portfolio

```bash
okx bot smart-portfolio orders [--history] [--algoId <id>]
okx bot smart-portfolio details --algoId <id>
okx bot smart-portfolio create --stgyName <name> --investmentCcy USDT --initCapital <amt> \
  --portfolioList '[{"ccy":"BTC","ratio":"0.6"},{"ccy":"ETH","ratio":"0.4"}]' --interval 20 --deltaRatio 0.05
okx bot smart-portfolio amend-rebalance --algoId <id> --deltaRatio 0.05 --interval 60
okx bot smart-portfolio instant-rebalance --algoId <id>
okx bot smart-portfolio manual-pause|manual-resume --algoId <id>
okx bot smart-portfolio add-investment --algoId <id> --addInvest 100 [--tradeQuoteCcy USDT]
okx bot smart-portfolio edit-portfolio --algoId <id> --portfolioList '[...complete new target...]' [--addInvest 50 [--tradeQuoteCcy USDT]]
```

The four operation commands answer with an empty `data` on success, printed as "request accepted" (accepted ≠ funds arrived ≠ trades filled). `bot smart-portfolio` and `bot recurring` reject options an action does not read (`Unknown option`, exit code 1, no request sent); other commands are unchanged.

### Recurring Buy — CLI only, no MCP tools

```bash
# tdMode is required (no default, always pass it). Accepted values depend on acctLv (see `okx account config`): 1 → cash; 2 → cash or cross (cross opens a real leveraged position); 3 and 4 → cross only
okx bot recurring create --stgyName "BTC-ETH monthly" \
  --recurringList '[{"ccy":"BTC","ratio":"0.2"},{"ccy":"ETH","ratio":"0.8"}]' \
  --period monthly --recurringDay 1 --recurringTime 0 --timeZone 8 \
  --amt 100 --investmentCcy USDT --tdMode cash
# Negative time zone: --timeZone=-5

okx bot recurring orders [--history] [--algoId <id>]   # "mode" column: standard (null) / COST_BASIS / MOVING_AVERAGE/<days> / AHR999_INDEX / unknown (missing or unreadable); --json has bot.recurring.smartBuy
okx bot recurring details --algoId <id>
okx bot recurring sub-orders --algoId <id>
okx bot recurring pause|restart|stop --algoId <id>
okx bot recurring amend-name --algoId <id> --stgyName <name>
okx bot recurring amend-price-range --algoId <id> --recurringList '[{"ccy":"BTC","minPx":"80000","maxPx":"120000"}]'
okx bot recurring amend-amount --algoId <id> --amount 20
okx bot recurring amend-time --algoId <id> --recurringTimeType 1 --period monthly --recurringDay 1 --recurringTime 11 --timeZone 8
okx bot recurring amend-smart-buy --algoId <id> --smartBuy '{"basis":"COST_BASIS","params":{"aboveList":[{"trigger":"1.1","multiplier":"0.5"}],"belowList":[{"trigger":"0.9","multiplier":"1.5"}]}}'
okx bot recurring amend-smart-buy --algoId <id> --smartBuy null   # Standard mode
# Smart recurring buy: basis COST_BASIS | MOVING_AVERAGE (+ "period":"30") | AHR999_INDEX (BTC only); exactly one rule per side.
# amend-smart-buy replaces the WHOLE config; --smartBuy null switches back to Standard mode (omitting it does the same on the wire; always pass null explicitly). An explicit empty --smartBuy "" is rejected.
# create accepts the same --smartBuy JSON; omit it for Standard mode (a plain recurring buy).
okx bot recurring add-investment --algoId <id> --amount 20
```

---

## smartmoney — Smart Money Analytics (read-only)

```bash
# ── Trader family ───────────────────────────────────────────────────────────
# Leaderboard ranking by pool conditions
okx smartmoney traders-by-filter --period 30 --sortBy pnl --limit 10
okx smartmoney traders-by-filter --minWinRate 0.8 --maxDrawdown 0.1 --period 30 --json

# PnL/win-rate profile for one or more authorIds (--sortBy + --period required; defaults pnl + 90)
okx smartmoney performance-by-trader --authorIds <id1>,<id2> --sortBy pnl --period 30

# Current open positions for one trader
okx smartmoney trader-positions --authorId <id>
okx smartmoney trader-positions --authorId <id> --instId BTC-USDT-SWAP

# Closed-position history (paginated by posId)
okx smartmoney trader-positions-history --authorId <id> --limit 50
okx smartmoney trader-positions-history --authorId <id> --after <posId> --limit 50

# Order/fill flow (paginated by ordId)
okx smartmoney trader-orders-history --authorId <id> --limit 50
okx smartmoney trader-orders-history --authorId <id> --instId BTC-USDT-SWAP --limit 50

# ── Signal / coin family ────────────────────────────────────────────────────
# Top-N most-watched-by-smart-money instruments — pool filter mode (current hour)
okx smartmoney signal-overview-by-filter --topInstruments 20
okx smartmoney signal-overview-by-filter --topInstruments 20 --pnlTier PNL_TOP20

# Single-asset signal — pool filter mode (current hour)
okx smartmoney signal-overview-by-filter --instCcyList BTC
okx smartmoney signal-overview-by-filter --instCcyList BTC --pnlTier PNL_TOP20 --winRateTier WR_GE_80

# Multi-asset signal — restricted to specific authorIds (current hour); --sortBy / --period drive capability metrics (defaults pnl / 7)
okx smartmoney signal-overview-by-trader --authorIds <id1>,<id2> --instCcyList BTC,ETH --sortBy pnl --period 7

# Single-asset signal time-series — pool filter, last 30 daily buckets ending at the current UTC hour
okx smartmoney signal-trend-by-filter --instCcy BTC --granularity 1d --limit 30

# Anchor at a specific hour: 10-digit yyyyMMddHH UTC
okx smartmoney signal-trend-by-filter --instCcy BTC --asOfTime 2026050100 --granularity 1d --limit 30

# Restricted to authorIds (authorIds-direct-lookup); --sortBy / --period exposed; capability tier filters not exposed
okx smartmoney signal-trend-by-trader --authorIds <id1>,<id2> --instCcy BTC --granularity 1h --limit 7 --sortBy pnl --period 7
```

Tier enums (signal family):
- `pnlTier`: `PNL_ANY` / `PNL_TOP50` / `PNL_TOP20` / `PNL_TOP5`
- `winRateTier`: `WR_ANY` / `WR_GE_50` / `WR_GE_80`
- `maxDrawdownTier`: `MR_ANY` / `MR_LE_20` / `MR_LE_50`
- `aumTier`: `AUM_ANY` / `AUM_TOP50` / `AUM_TOP20` / `AUM_TOP5`

> Need a trader's full picture? Run `performance-by-trader`, `trader-positions`, and `trader-orders-history` in parallel — the old `smartmoney trader` composite command has been removed.

---

## config

```bash
okx config show
okx config set default_profile live
```

---

## setup — Configure MCP Clients

```bash
# Write MCP server entry into client config file
okx setup --client claude-desktop
okx setup --client cursor
okx setup --client windsurf
okx setup --client vscode          # writes .mcp.json in current directory
okx setup --client claude-code     # runs claude mcp add

# With specific profile and modules
okx setup --client claude-desktop --profile live --modules market,spot,account
```

Supported clients: `claude-desktop` `cursor` `windsurf` `vscode` `claude-code`

Also available directly as `okx-trade-mcp setup --client <client>` without installing the CLI.

---

# CLI 命令参考（中文）

## 安装

```bash
npm install -g @okx_ai/okx-trade-cli
```

## 全局选项

| 选项 | 说明 |
|------|------|
| `--profile <name>` | 指定 `~/.okx/config.toml` 中的 Profile |
| `--demo` | 使用模拟盘模式 |
| `--json` | 原始 JSON 输出（便于配合 `jq` 脚本使用） |
| `--help` | 显示帮助 |

```bash
# 配合 jq 使用
okx account balance --json | jq '.[] | {ccy: .ccy, eq: .eq}'
```

## 退出码

| 退出码 | 含义 |
|--------|------|
| `0` | 成功 |
| `1` | 任何失败——网络错误、鉴权错误、参数校验错误，或 OKX 业务拒绝（如余额不足、合约不存在） |

退出码 1 表示失败。

> **批量部分失败：** 只要批量请求中_任意一笔_的 `sCode != "0"`，命令即以退出码 1 退出。Agent 和脚本应检查 JSON 输出，以确定哪些具体条目失败。

```bash
# 脚本中可安全使用——任何原因导致的下单失败都会返回退出码 1
okx spot place --instId BTC-USDT --side buy --ordType market --sz 100 --json
if [ $? -ne 0 ]; then
  echo "下单失败"
fi

# 批量：即使只有部分订单失败也会返回退出码 1——逐条检查 sCode
okx spot batch place orders.json --json | jq '.[] | select(.sCode != "0")'
```

---

## market — 行情数据（无需 API Key）

```bash
okx market ticker BTC-USDT
okx market tickers SPOT
okx market orderbook BTC-USDT --sz 5
okx market candles BTC-USDT --bar 1H --limit 10
okx market instruments --instType SWAP
okx market funding-rate BTC-USDT-SWAP
okx market funding-rate BTC-USDT-SWAP --history --limit 10
okx market mark-price --instType SWAP --instId BTC-USDT-SWAP
okx market trades BTC-USDT --limit 20
okx market trades BTC-USDT --history --after <tradeId> --limit 100   # page back through the last 3 months
okx market index-ticker --instId BTC-USD
okx market price-limit BTC-USDT-SWAP
okx market open-interest --instType SWAP
```

K线周期：`1m` `3m` `5m` `15m` `30m` `1H` `2H` `4H` `6H` `12H` `1D` `2D` `3D` `1W` `1M` `3M`

`okx market candles` 支持的 UTC+0 周期（6H 及以上）：`6Hutc` `12Hutc` `1Dutc` `2Dutc` `3Dutc` `1Wutc` `1Mutc` `3Mutc`

这份完整列表适用于 `candles`。

---

## account — 账户

```bash
okx account balance
okx account balance BTC,ETH
okx account asset-balance              # 资金账户余额
okx account positions
okx account bills
okx account bills --archive            # 7天前账单（最多3个月）
okx account fees --instType SPOT
okx account config
okx account max-size --instId BTC-USDT-SWAP --tdMode cross
okx account max-withdrawal
okx account positions-history
okx account set-position-mode --posMode net_mode
```

---

## spot — 现货交易

```bash
okx spot orders
okx spot orders --instId BTC-USDT --history
okx spot get --instId BTC-USDT --ordId 123456
okx spot fills --instId BTC-USDT
okx spot place --instId BTC-USDT --side buy --ordType market --sz 100
okx spot place --instId BTC-USDT --side sell --ordType limit --sz 0.001 --px 70000
# 附带止盈止损
okx spot place --instId BTC-USDT --side buy --ordType limit --sz 0.001 --px 60000 \
  --tpTriggerPx 65000 --tpOrdPx 64900 --slTriggerPx 58000 --slOrdPx 57900
okx spot amend --instId BTC-USDT --ordId 123456 --newPx 68000
okx spot cancel BTC-USDT --ordId 123456
```

---

## swap — 永续合约

```bash
okx swap positions
okx swap orders --history
okx swap get --instId BTC-USDT-SWAP --ordId 123456
okx swap fills --instId BTC-USDT-SWAP
okx swap place --instId BTC-USDT-SWAP --side buy --ordType market --sz 1 --posSide long --tdMode cross
# 附带止盈止损
okx swap place --instId BTC-USDT-SWAP --side buy --ordType market --sz 1 --posSide long --tdMode cross \
  --tpTriggerPx 100000 --tpOrdPx 99900 --slTriggerPx 85000 --slOrdPx 84900
okx swap cancel BTC-USDT-SWAP --ordId 123456
okx swap close --instId BTC-USDT-SWAP --mgnMode cross
okx swap leverage --instId BTC-USDT-SWAP --lever 10 --mgnMode cross
okx swap get-leverage --instId BTC-USDT-SWAP --mgnMode cross
```

---

## futures — 交割合约

```bash
okx futures orders
okx futures orders --history
okx futures positions
okx futures fills
okx futures place --instId BTC-USDT-250328 --side buy --ordType market --sz 1 --tdMode cross
# 附带止盈止损
okx futures place --instId BTC-USDT-250328 --side buy --ordType market --sz 1 --tdMode cross \
  --tpTriggerPx 100000 --tpOrdPx 99900 --slTriggerPx 85000 --slOrdPx 84900
okx futures cancel BTC-USDT-250328 --ordId 123456
okx futures get --instId BTC-USDT-250328 --ordId 123456
```

---

## bot — 交易机器人

```bash
# ── 现货网格（algoOrdType: grid）─────────────────────────────────────────────
# 查询
okx bot grid orders --algoOrdType grid
okx bot grid orders --algoOrdType grid --history
okx bot grid orders --algoOrdType grid --instId BTC-USDT
okx bot grid details --algoOrdType grid --algoId <algoId>
okx bot grid sub-orders --algoOrdType grid --algoId <algoId>          # 已成交子订单
okx bot grid sub-orders --algoOrdType grid --algoId <algoId> --pending # 挂单中子订单（--live 为已废弃别名）

# 创建现货网格 — 用计价货币（USDT）投入
okx bot grid create --instId BTC-USDT --algoOrdType grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 --quoteSz 100

# 创建现货网格 — 用基础货币（BTC）投入
okx bot grid create --instId BTC-USDT --algoOrdType grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 --baseSz 0.001

# 创建现货网格 — 等比间距（runType 2）
okx bot grid create --instId BTC-USDT --algoOrdType grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 --quoteSz 100 --runType 2

# 停止现货网格（stopType: 1=卖出全部持仓（默认）, 2=保留持仓）
okx bot grid stop --algoId <algoId> --algoOrdType grid --instId BTC-USDT
okx bot grid stop --algoId <algoId> --algoOrdType grid --instId BTC-USDT --stopType 2

# ── 合约网格（algoOrdType: contract_grid）────────────────────────────────────
# 查询
okx bot grid orders --algoOrdType contract_grid
okx bot grid orders --algoOrdType contract_grid --history
okx bot grid details --algoOrdType contract_grid --algoId <algoId>
okx bot grid sub-orders --algoOrdType contract_grid --algoId <algoId>

# 创建合约网格 — neutral 方向，3倍杠杆，100 USDT 保证金
okx bot grid create --instId BTC-USDT-SWAP --algoOrdType contract_grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 \
  --direction neutral --lever 3 --sz 100

# 创建合约网格 — 做多，5倍杠杆，100 USDT 保证金
okx bot grid create --instId BTC-USDT-SWAP --algoOrdType contract_grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 \
  --direction long --lever 5 --sz 100

# 创建合约网格 — 做空，3倍杠杆，100 USDT 保证金
okx bot grid create --instId BTC-USDT-SWAP --algoOrdType contract_grid \
  --maxPx 100000 --minPx 80000 --gridNum 10 \
  --direction short --lever 3 --sz 100

# 创建币本位合约网格 — sz 单位为 BTC（非 USDT）
okx bot grid create --instId BTC-USD-SWAP --algoOrdType contract_grid \
  --maxPx 100000 --minPx 80000 --gridNum 20 \
  --direction long --lever 5 --sz 0.1

# 停止合约网格（stopType: 1=平仓并停止（默认）, 2=保留仓位并停止）
okx bot grid stop --algoId <algoId> --algoOrdType contract_grid --instId BTC-USDT-SWAP
okx bot grid stop --algoId <algoId> --algoOrdType contract_grid --instId BTC-USDT-SWAP --stopType 2

# 合约网格持仓（强平价、保证金率、未实现盈亏）— 仅 contract_grid
okx bot grid positions --algoId <algoId> --algoOrdType contract_grid

# 建仓前估算强平价（需提供完整的目标配置）
okx bot grid liquidate-price --instId BTC-USDT-SWAP --sz 100 --lever 3 \
  --maxPx 100000 --minPx 80000 --gridNum 10 --direction neutral

# 以 --stopType 2 停止后，关闭剩余持仓（平仓方式必填）
okx bot grid close-position --algoId <algoId> --mktClose                      # 市价平仓
okx bot grid close-position --algoId <algoId> --no-mktClose --sz <size> --px <price> # 限价平仓

# ── 月网格（algoOrdType: moon_grid）— 仅支持查询 ─────────────────────────────
okx bot grid orders --algoOrdType moon_grid
okx bot grid details --algoOrdType moon_grid --algoId <algoId>

# ── 合约 DCA ──────────────────────────────────────────────────────────────────
okx bot dca orders [--algoId <algoId>] [--instId <instId>]
okx bot dca orders --history
okx bot dca positions --algoId <algoId>
okx bot dca details --algoId <algoId>   # deprecated, use `positions`
okx bot dca sub-orders --algoId <algoId>
okx bot dca sub-orders --algoId <algoId> --cycleId <cycleId>
okx bot dca sub-orders --algoId <algoId> [--cycleId <cycleId>] [--after <id>] [--before <id>] [--limit <n>]

okx bot dca create \
  --instId BTC-USDT-SWAP --lever 3 --direction long \
  --initOrdAmt 100 --safetyOrdAmt 50 --maxSafetyOrds 3 \
  --pxSteps 0.03 --pxStepsMult 1 --volMult 1 --tpPct 0.03
# 注意：当 maxSafetyOrds > 0 时，safetyOrdAmt、pxSteps、pxStepsMult、volMult 为必填

# 带可选参数（止损、触发策略）
okx bot dca create \
  --instId BTC-USDT-SWAP --lever 3 --direction long \
  --initOrdAmt 100 --safetyOrdAmt 50 --maxSafetyOrds 3 \
  --pxSteps 0.03 --pxStepsMult 1 --volMult 1 \
  --tpPct 0.03 --slPct 0.15 --slMode market

okx bot dca stop --algoId <algoId>
```

### Smart Portfolio（智能组合）

```bash
okx bot smart-portfolio orders [--history] [--algoId <id>]
okx bot smart-portfolio details --algoId <id>
okx bot smart-portfolio create --stgyName <name> --investmentCcy USDT --initCapital <amt> \
  --portfolioList '[{"ccy":"BTC","ratio":"0.6"},{"ccy":"ETH","ratio":"0.4"}]' --interval 20 --deltaRatio 0.05
okx bot smart-portfolio amend-rebalance --algoId <id> --deltaRatio 0.05 --interval 60
okx bot smart-portfolio instant-rebalance --algoId <id>
okx bot smart-portfolio manual-pause|manual-resume --algoId <id>
okx bot smart-portfolio add-investment --algoId <id> --addInvest 100 [--tradeQuoteCcy USDT]
okx bot smart-portfolio edit-portfolio --algoId <id> --portfolioList '[...完整的新目标...]' [--addInvest 50 [--tradeQuoteCcy USDT]]
```

四个操作类命令成功时返回空 `data`，显示为 "request accepted"（已受理 ≠ 资金到账 ≠ 已成交）。`bot smart-portfolio` 与 `bot recurring` 会拒绝该子命令不读取的选项（`Unknown option`，退出码 1，不发送请求）；其他命令不受影响。

### Recurring Buy（定投）— 仅 CLI，无 MCP 工具

```bash
# tdMode 必填（无默认值，必须显式传入）。可接受的值取决于 acctLv（先运行 `okx account config`）：1 → cash；2 → cash 或 cross（cross 会产生真实杠杆）；3 和 4 → 仅 cross
okx bot recurring create --stgyName "BTC-ETH 每月定投" \
  --recurringList '[{"ccy":"BTC","ratio":"0.2"},{"ccy":"ETH","ratio":"0.8"}]' \
  --period monthly --recurringDay 1 --recurringTime 0 --timeZone 8 \
  --amt 100 --investmentCcy USDT --tdMode cash
# 负数时区：--timeZone=-5

okx bot recurring orders [--history] [--algoId <id>]   # "mode" 列：standard（null，普通模式）/ COST_BASIS / MOVING_AVERAGE/<天数> / AHR999_INDEX / unknown（缺失或无法读取）；--json 含 bot.recurring.smartBuy
okx bot recurring details --algoId <id>
okx bot recurring sub-orders --algoId <id>
okx bot recurring pause|restart|stop --algoId <id>
okx bot recurring amend-name --algoId <id> --stgyName <name>
okx bot recurring amend-price-range --algoId <id> --recurringList '[{"ccy":"BTC","minPx":"80000","maxPx":"120000"}]'
okx bot recurring amend-amount --algoId <id> --amount 20
okx bot recurring amend-time --algoId <id> --recurringTimeType 1 --period monthly --recurringDay 1 --recurringTime 11 --timeZone 8
okx bot recurring amend-smart-buy --algoId <id> --smartBuy '{"basis":"COST_BASIS","params":{"aboveList":[{"trigger":"1.1","multiplier":"0.5"}],"belowList":[{"trigger":"0.9","multiplier":"1.5"}]}}'
okx bot recurring amend-smart-buy --algoId <id> --smartBuy null   # Standard mode
# 智能定投：basis 取 COST_BASIS | MOVING_AVERAGE（需 "period":"30"）| AHR999_INDEX（仅 BTC）；高于/低于阈值两侧各且仅一条规则。
# amend-smart-buy 会整体替换配置；--smartBuy null 即切换回普通模式（省略在接口上效果相同，请始终显式传 null）。显式传空字符串 --smartBuy "" 会被拒绝。
# create 同样支持 --smartBuy；省略则创建为普通模式（普通定投）。
okx bot recurring add-investment --algoId <id> --amount 20
```

---

## smartmoney — 聪明钱分析（只读）

```bash
# ── Trader 家族 ─────────────────────────────────────────────────────────────
# 排行榜（按池筛选）
okx smartmoney traders-by-filter --period 30 --sortBy pnl --limit 10
okx smartmoney traders-by-filter --minWinRate 0.8 --maxDrawdown 0.1 --period 30 --json

# 指定 authorIds 的 PnL / 胜率画像
okx smartmoney performance-by-trader --authorIds <id1>,<id2> --period 30

# 单交易员当前持仓
okx smartmoney trader-positions --authorId <id>
okx smartmoney trader-positions --authorId <id> --instId BTC-USDT-SWAP

# 历史平仓（按 posId 游标分页）
okx smartmoney trader-positions-history --authorId <id> --limit 50
okx smartmoney trader-positions-history --authorId <id> --after <posId> --limit 50

# 订单 / 成交流水（按 ordId 游标分页）
okx smartmoney trader-orders-history --authorId <id> --limit 50
okx smartmoney trader-orders-history --authorId <id> --instId BTC-USDT-SWAP --limit 50

# ── Signal / coin 家族 ─────────────────────────────────────────────────────
# Top-N 聪明钱关注度最高的标的 —— 池过滤模式（当前小时）
okx smartmoney signal-overview-by-filter --topInstruments 20
okx smartmoney signal-overview-by-filter --topInstruments 20 --pnlTier PNL_TOP20

# 多币信号 —— 池过滤模式（当前小时）
okx smartmoney signal-overview-by-filter --instCcyList BTC
okx smartmoney signal-overview-by-filter --instCcyList BTC --pnlTier PNL_TOP20 --winRateTier WR_GE_80

# 多币信号 —— 限定指定 authorIds（当前小时）
okx smartmoney signal-overview-by-trader --authorIds <id1>,<id2> --instCcyList BTC,ETH

# 单币信号时间序列 —— 池过滤，最近 30 个日 K，锚定当前 UTC 整点
okx smartmoney signal-trend-by-filter --instCcy BTC --granularity 1d --limit 30

# 锚定指定整点（10 位 yyyyMMddHH UTC）
okx smartmoney signal-trend-by-filter --instCcy BTC --asOfTime 2026050100 --granularity 1d --limit 30

# 限定 authorIds（authorIds 直查;不暴露池过滤器,后端使用默认池配置）
okx smartmoney signal-trend-by-trader --authorIds <id1>,<id2> --instCcy BTC --limit 7
```

档位枚举（Signal 家族）：
- `pnlTier`：`PNL_ANY` / `PNL_TOP50` / `PNL_TOP20` / `PNL_TOP5`
- `winRateTier`：`WR_ANY` / `WR_GE_50` / `WR_GE_80`
- `maxDrawdownTier`：`MR_ANY` / `MR_LE_20` / `MR_LE_50`
- `aumTier`：`AUM_ANY` / `AUM_TOP50` / `AUM_TOP20` / `AUM_TOP5`

> 需要交易员完整画像？把 `performance-by-trader` / `trader-positions` / `trader-orders-history` 并发调用即可——旧的 `smartmoney trader` 复合命令已删除。

---

## config — 配置

```bash
okx config show
okx config set default_profile live
```

---

## setup — 配置 MCP 客户端

```bash
# 将 MCP Server 配置写入客户端配置文件
okx setup --client claude-desktop
okx setup --client cursor
okx setup --client windsurf
okx setup --client vscode          # 在当前目录写 .mcp.json
okx setup --client claude-code     # 调用 claude mcp add

# 指定 profile 和模块
okx setup --client claude-desktop --profile live --modules market,spot,account
```

支持的客户端：`claude-desktop` `cursor` `windsurf` `vscode` `claude-code`

不安装 CLI 也可以直接用 `okx-trade-mcp setup --client <client>`。
