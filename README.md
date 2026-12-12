# Sovereign · If Solana were a country

**Live:** https://k58v2hbzkk-del.github.io/solvania/  
**Track:** Long Tail · Analytics, Data & Media (CoinGecko API × Superteam)

Solana already behaves like a country. It has its own currency, a treasury full of dollars, a central bank that pays interest, a money printer, a stock market and new businesses opening every minute.

**Sovereign** is a live country report for Solana. Every hour it measures Solana the way the World Bank measures nations, and ranks it against every country on earth:

| Solana's… | is measured from… | and compared with each country's… |
|---|---|---|
| **Treasury** | dollar stablecoins on Solana (USDC, USDT, PYUSD, USDG), read from the chain | foreign reserves |
| **Central bank rate** | staking yield (validator inflation ÷ staked share), read from the chain | interest banks pay on deposits |
| **Money printing** | SOL inflation rate, read from the chain | consumer price inflation |
| **Stock exchange** | market cap of every token in CoinGecko's Solana Ecosystem category | market cap of listed companies |
| **Trading** | 24h volume of Solana's top DEX pools on CoinGecko, at a yearly pace | value of stocks traded |
| **The streets** | non-vote transactions per day (chain) and new pools per day (CoinGecko) | — |

It turns those numbers into things people **read, watch and share**:

- **Solana right now**: an auto-written bulletin plus headline cards ("If Solana were a country, its digital dollars would rank #N of M…"), each one a shareable image.
- **Rank moves**: every time Solana passes, or is passed by, a country, it lands in a live feed (also as [RSS](site/moves.xml) and JSON). A race board shows how far Solana is from the next country on every table.
- **This week in Solana**: an automatic weekly report, ready to copy as an X thread.
- **Live badges**: embeddable SVG badges ("Solana · Dollar reserves #78 of 183") for newsletters, blogs and READMEs, refreshed hourly.
- **Five coins** (digital dollars, savings interest, money printing, stock market, trading): tap one for Solana's rank and the countries just above and below it.
- **Solana vs your country**: pick any country for a head-to-head scorecard, then share it as an image.
- **Your money, this year**: what twelve months did to 50+ currencies, against the dollar and against SOL.
- **Citizenship**: connect a Solana wallet, sign a free message, and get a passport showing your holdings valued in your home currency.

> Screenshots: see [`docs/`](docs/) (added after the first live edition).

## How CoinGecko API is used

CoinGecko data drives every market number on the page. The data pipeline (`scripts/build-data.mjs`) calls:

- `/simple/supported_vs_currencies` and `/simple/price` for SOL's price and market cap in every supported currency.
- `/coins/{solana,usd-coin}/market_chart` (365 days, per currency) to show what a year did to each currency against the dollar and against SOL.
- `/coins/markets?category=solana-ecosystem` (all pages) to value **Solana's stock exchange**.
- `/coins/categories` for Solana's **industries** (sector market caps and 24h changes).
- `/onchain/networks/solana/pools` (top pools by 24h volume) for **trading**, plus which DEXes carry it.
- `/onchain/networks/solana/new_pools` to estimate **new businesses per day**.
- `/global` for Solana's share of the whole crypto market.

Every CoinGecko figure is attributed on the page ("Data by CoinGecko API", linked), and each chapter names the exact endpoint behind it.

## How Solana is used

1. **On-chain data, read straight from Solana mainnet via RPC** every hour:
   - `getTokenSupply` for each dollar stablecoin mint → the Treasury
   - `getInflationRate`, `getSupply`, `getVoteAccounts` → inflation, staked share, staking yield, validator count
   - `getRecentPerformanceSamples` → non-vote transactions per second and per day
   - `getEpochInfo` → current epoch
2. **Wallets**: the Citizenship section connects Phantom, Solflare or Backpack, asks the wallet to **sign a message** (free, no transaction), then reads the wallet's SOL and stablecoin balances on-chain (`getBalance`, `getTokenAccountsByOwner` for Token and Token-2022) and values them in the visitor's home currency with CoinGecko prices.

## Setup

Needs Node 22+.

```bash
git clone https://github.com/k58v2hbzkk-del/solvania && cd solvania
cp .env.example .env        # add your CoinGecko API key
npm run build               # writes site/data.json
npm run serve               # http://localhost:8080
```

No dependencies to install: it uses Node's built-in `fetch`.

### Deploying (how the live site works)

`.github/workflows/publish.yml` runs every hour on GitHub Actions. It rebuilds `site/data.json` from CoinGecko, Solana and the World Bank, then publishes `site/` to GitHub Pages. To run your own copy:

1. Fork the repo.
2. **Settings → Pages → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions → New secret**: `COINGECKO_API_KEY`. Optionally add `SOLANA_RPC_URL`.
4. Run the **publish** workflow once from the Actions tab.

The key lives only in GitHub Secrets. It never reaches the browser and is never committed.

## Method and honesty

- Country figures come from the **World Bank Open Data API** (`FI.RES.TOTL.CD`, `FR.INR.DPST`, `FP.CPI.TOTL.ZG`, `CM.MKT.LCAP.CD`, `CM.MKT.TRAD.CD`, `NY.GDP.MKTP.CD`). Each country uses its most recent published year, shown next to every comparison.
- These are **mirrors, not audits**. A stablecoin isn't a central-bank reserve, staking isn't a bank deposit, and token supply growth isn't consumer inflation. Each plays the same role in Solana's economy, and the page says so.
- If a source fails in a given hour, the last good value is kept and the page notes it. No numbers are typed in by hand.
- Not financial advice.

## Built during the hackathon

Everything in this repo was built from 11 December 2026 for Long Tail.

Built by [@Tajudeen](https://x.com/Tajudeen).
