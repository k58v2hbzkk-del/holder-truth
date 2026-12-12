# Holder Truth

**Price shows what happened. Holders show who stayed.**

Live: https://k58v2hbzkk-del.github.io/solvania/

A chart tells you a token went up 40%. It doesn't tell you if more people bought in, or if the same few wallets pushed it while everyone else walked out. Holder Truth puts the two side by side for Solana's busiest tokens, every hour, and flags the ones where they disagree.

- **Leaving while it pumps**: price up 10%+ this week, holder count going down.
- **Price up, people flat**: price up 15%+, holders barely moving.
- **Quiet buying**: holders up 3%+ while the price sleeps.
- **Real growth**: price and people both up.
- **Fading**: both going down.

Built for Long Tail (CoinGecko API × Superteam), Analytics, Data & Media track. Built Dec 11–12, 2026.

## What's on the site

- **Skyline**: each bar in the hero is a real token. Height = price change this week; the light on top = holder change (gold = more people, red = people leaving).
- **Bulletin**: the week in one sentence, e.g. "12 of 29 Solana tokens that pumped this week lost holders while doing it."
- **Board**: every token with its signal, 7-day price vs 7-day holders, and a two-line sparkline. Filter by signal.
- **Token page**: 30-day price and holder lines on one chart, top 10 holders with buys/sells and profit, top-10 concentration from CoinGecko next to the same number read from Solana, and whether the token can still be minted or frozen.
- **Alerts**: a new line every time a token flips into "leaving while it pumps" or "quiet buying". Also as RSS (`alerts.xml`) and JSON (`alerts.json`).
- **Weekly report**: auto-written, with "Copy as X thread".
- **My wallet**: connect Phantom, Solflare or Backpack, sign one message, and see the signal for every board token you hold.
- **Badges**: a live SVG badge per token (`badge/<mint>.svg`) to paste into a README or site.
- **Share card**: a 1200×675 image of any token's signal, made in the browser.

## How CoinGecko API is used

Everything runs on the CoinGecko on-chain (GeckoTerminal) endpoints, Pro API, network `solana`:

| Endpoint | What it gives us |
|---|---|
| `/onchain/networks/solana/trending_pools` (pages 1–5) | The tokens people are trading right now |
| `/onchain/networks/solana/pools?sort=h24_volume_usd_desc` (pages 1–4) | The busiest pools by 24h volume |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Name, symbol, logo, price, market cap, 30 at a time |
| `/onchain/networks/solana/tokens/{address}/holders_chart?days=30` | **Holder count over 30 days**, the core of the product |
| `/onchain/networks/solana/tokens/{address}/ohlcv/day` | 31 daily candles to line price up against holders |
| `/onchain/networks/solana/tokens/{address}/info` | Top-10 holder share, GT score, mint and freeze authority |
| `/onchain/networks/solana/tokens/{address}/top_holders?include_pnl_details=true` | Top 10 wallets: share, value, buy/sell counts, profit |

About 300 calls per hourly run. Token info and top holders refresh every 3 hours. "Data by CoinGecko API" is shown in the header, footer, every token page, the feeds and the badges.

## How Solana is used

- **On-chain check**: for each token, the builder calls Solana mainnet `getTokenSupply` and `getTokenLargestAccounts` and works out what share the 10 largest accounts hold. The token page shows that next to CoinGecko's top-10 number, so you can see both.
- **My wallet**: the browser connects to a Solana wallet, asks for a `signMessage` (free, no transaction), then reads the wallet's token accounts with `getTokenAccountsByOwner` (SPL Token and Token-2022) and matches them to the board.
- Links on every token go to Solscan and GeckoTerminal.

## How it runs

No server. A GitHub Actions workflow (`.github/workflows/publish.yml`) runs every hour:

1. Downloads the previous `data.json` from the live site (for alerts and history).
2. Runs `node scripts/build-data.mjs` with the `COINGECKO_API_KEY` secret.
3. Deploys `site/` (static HTML/CSS/JS + `data.json`, feeds and badges) to GitHub Pages.

## Run it yourself

Needs Node 22+ and a CoinGecko API key with on-chain holder data (Analyst plan or above).

```bash
git clone https://github.com/k58v2hbzkk-del/solvania.git holder-truth
cd holder-truth
cp .env.example .env        # put your COINGECKO_API_KEY in .env
npm run build               # writes site/data.json, alerts, badges (~5–10 min)
npm run serve               # http://localhost:8080
```

To deploy your own copy: fork, add `COINGECKO_API_KEY` under Settings → Secrets and variables → Actions, and set Pages source to GitHub Actions.

## Signal rules

7-day change in price (`p`) and holder count (`h`):

| Signal | Rule |
|---|---|
| Leaving while it pumps | p ≥ 10% and h < 0 |
| Price up, people flat | p ≥ 15% and h < 2% |
| Quiet buying | p ≤ 5% and h ≥ 3% |
| Real growth | p ≥ 10% and h ≥ 2% |
| Fading | p ≤ −10% and h < 0 |
| Steady | anything else |

Tokens with fewer than 500 holders or under 8 days of holder history are left out (copycats and brand-new launches). Dollar coins, wrapped SOL and liquid-staked SOL are skipped.

Not financial advice. A signal is a question to ask, not an answer.

Built by [@Tajudeen](https://x.com/Tajudeen).
