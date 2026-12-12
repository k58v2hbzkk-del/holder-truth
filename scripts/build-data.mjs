// Sovereign data builder.
// Runs on GitHub Actions every hour. Pulls Solana's numbers from the CoinGecko API and
// straight from the Solana chain, pulls real countries' numbers from the World Bank,
// ranks Solana among the countries and writes site/data.json.
// Every number keeps a note of where it came from.

import { writeFile, readFile, mkdir } from 'node:fs/promises'

const CG_KEY = process.env.COINGECKO_API_KEY || ''
const CG_BASE = process.env.COINGECKO_API_URL || (CG_KEY.startsWith('CG-') && process.env.COINGECKO_DEMO === '1' ? 'https://api.coingecko.com/api/v3' : 'https://pro-api.coingecko.com/api/v3')
const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'
const OUT = process.env.OUT || 'site/data.json'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const usd = (v) => { const a = Math.abs(v); return a >= 1e12 ? `$${(v / 1e12).toFixed(2)}T` : a >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : a >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v).toLocaleString('en-US')}` }
const errors = []
const calls = { coingecko: 0, solana: 0, worldbank: 0 }

async function getJSON(url, opts = {}, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(30_000) })
      if (r.status === 429) { await sleep(2000 * (i + 1)); continue }
      if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 160)}`)
      return await r.json()
    } catch (e) {
      if (i === tries - 1) throw e
      await sleep(1200 * (i + 1))
    }
  }
}

// ---------- CoinGecko ----------
async function cg(path, params = {}) {
  const q = new URLSearchParams(params)
  const url = `${CG_BASE}${path}${q.size ? `?${q}` : ''}`
  const headers = { accept: 'application/json' }
  if (CG_KEY) headers[/pro-api/.test(CG_BASE) ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = CG_KEY
  calls.coingecko++
  await sleep(120)
  return getJSON(url, { headers })
}

// ---------- Solana RPC ----------
async function rpc(method, params = []) {
  calls.solana++
  const j = await getJSON(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  if (j.error) throw new Error(`${method}: ${j.error.message}`)
  return j.result
}

// ---------- World Bank ----------
const WB = 'https://api.worldbank.org/v2'
async function wbIndicator(code) {
  calls.worldbank++
  const j = await getJSON(`${WB}/country/all/indicator/${code}?format=json&mrnev=1&per_page=400`)
  const rows = Array.isArray(j) ? j[1] || [] : []
  const out = {}
  for (const r of rows) if (r.value != null && r.countryiso3code) out[r.countryiso3code] = { v: r.value, year: Number(r.date) }
  return out
}

const safe = async (label, fn, fallback = null) => {
  try { return await fn() } catch (e) { errors.push(`${label}: ${String(e.message || e).slice(0, 200)}`); console.error('!', label, e.message); return fallback }
}

// Country → CoinGecko vs-currency
const EURO = 'AUT BEL HRV CYP EST FIN FRA DEU GRC IRL ITA LVA LTU LUX MLT NLD PRT SVK SVN ESP'.split(' ')
const CURRENCY = {
  USA: 'usd', ARE: 'aed', ARG: 'ars', AUS: 'aud', BGD: 'bdt', BHR: 'bhd', BRA: 'brl', CAN: 'cad', CHE: 'chf', CHL: 'clp', CHN: 'cny',
  CZE: 'czk', DNK: 'dkk', GBR: 'gbp', GEO: 'gel', HKG: 'hkd', HUN: 'huf', IDN: 'idr', ISR: 'ils', IND: 'inr', JPN: 'jpy', KOR: 'krw',
  KWT: 'kwd', LKA: 'lkr', MMR: 'mmk', MEX: 'mxn', MYS: 'myr', NGA: 'ngn', NOR: 'nok', NZL: 'nzd', PHL: 'php', PAK: 'pkr', POL: 'pln',
  RUS: 'rub', SAU: 'sar', SWE: 'sek', SGP: 'sgd', THA: 'thb', TUR: 'try', UKR: 'uah', VNM: 'vnd', ZAF: 'zar', COL: 'cop', PER: 'pen',
  EGY: 'egp', KEN: 'kes', GHA: 'ghs', MAR: 'mad', QAT: 'qar', ROU: 'ron', ISL: 'isk', BGR: 'bgn',
}
for (const c of EURO) CURRENCY[c] = 'eur'

// Stablecoin mints on Solana (dollar reserves)
const STABLES = [
  { sym: 'USDC', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' },
  { sym: 'USDT', mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB' },
  { sym: 'PYUSD', mint: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo' },
  { sym: 'USDG', mint: '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH' },
]

async function main() {
  const t0 = Date.now()
  let prev = null
  try { prev = JSON.parse(await readFile(OUT, 'utf8')) } catch {}

  // ---------------- Solana, read from the chain ----------------
  const supply = await safe('rpc getSupply', () => rpc('getSupply', [{ excludeNonCirculatingAccountsList: true }]))
  const infl = await safe('rpc getInflationRate', () => rpc('getInflationRate'))
  const votes = await safe('rpc getVoteAccounts', () => rpc('getVoteAccounts'))
  const perf = await safe('rpc getRecentPerformanceSamples', () => rpc('getRecentPerformanceSamples', [60]))
  const epoch = await safe('rpc getEpochInfo', () => rpc('getEpochInfo'))
  const stables = []
  for (const s of STABLES) {
    const r = await safe(`rpc getTokenSupply ${s.sym}`, () => rpc('getTokenSupply', [s.mint]))
    if (r) stables.push({ ...s, amount: Number(r.value.uiAmountString) })
  }

  const LAMPORTS = 1e9
  const totalSOL = supply ? supply.value.total / LAMPORTS : null
  const circSOL = supply ? supply.value.circulating / LAMPORTS : null
  const stakeLamports = votes ? [...votes.current, ...votes.delinquent].reduce((a, v) => a + v.activatedStake, 0) : null
  const stakedSOL = stakeLamports != null ? stakeLamports / LAMPORTS : null
  const validators = votes ? votes.current.length : null
  const stakedRatio = stakedSOL && totalSOL ? stakedSOL / totalSOL : null
  const inflationPct = infl ? infl.total * 100 : null
  const stakingYieldPct = infl && stakedRatio ? (infl.validator / stakedRatio) * 100 : null
  let txPerDay = null, tps = null
  if (perf && perf.length) {
    const secs = perf.reduce((a, p) => a + p.samplePeriodSecs, 0)
    const nonVote = perf.reduce((a, p) => a + (p.numNonVoteTransactions ?? p.numTransactions), 0)
    tps = nonVote / secs
    txPerDay = tps * 86400
  }
  const dollarReserves = stables.reduce((a, s) => a + s.amount, 0)

  // ---------------- CoinGecko ----------------
  const supported = await safe('cg supported_vs_currencies', () => cg('/simple/supported_vs_currencies'), [])
  const vsList = [...new Set(Object.values(CURRENCY))].filter((c) => supported.includes(c))
  const solPrice = await safe('cg simple/price solana', () => cg('/simple/price', { ids: 'solana,usd-coin', vs_currencies: ['usd', ...vsList].join(','), include_24hr_change: 'true', include_market_cap: 'true' }))
  const solUsd = solPrice?.solana?.usd ?? null
  const solMcap = solPrice?.solana?.usd_market_cap ?? null
  const global = await safe('cg global', () => cg('/global'))

  // Solana ecosystem "stock market": tokens in CoinGecko's Solana Ecosystem category, counted like listed
  // companies. SOL itself (the currency), dollar stablecoins (already in the Treasury), liquid-staked SOL and
  // wrapped/bridged assets from other chains are left out, so nothing is counted twice.
  const exclude = new Set(['solana', 'wrapped-solana'])
  for (const [cat, pages] of [['stablecoins', 2], ['liquid-staking-tokens', 1], ['bridged-tokens', 2], ['wrapped-tokens', 1]]) {
    for (let page = 1; page <= pages; page++) {
      const rows = await safe(`cg exclude ${cat}`, () => cg('/coins/markets', { vs_currency: 'usd', category: cat, per_page: 250, page }), [])
      for (const r of rows || []) exclude.add(r.id)
      if (!rows || rows.length < 250) break
    }
  }
  // Only tokens whose home chain is Solana count as Solana's companies. Tokens issued on another chain
  // first (LINK, tokenised funds, gold tokens…) are foreign listings. Home chain = CoinGecko's
  // asset_platform_id, looked up for the biggest candidates and cached between editions; smaller tokens
  // count when Solana is the only chain CoinGecko lists for them.
  const solanaOnly = new Set()
  await safe('cg coins/list platforms', async () => {
    const list = await cg('/coins/list', { include_platform: 'true' })
    for (const c of list) {
      const chains = Object.entries(c.platforms || {}).filter(([k, v]) => k && v).map(([k]) => k)
      if (chains.length === 1 && chains[0] === 'solana') solanaOnly.add(c.id)
    }
  })
  const homeChain = { ...(prev?.homeChain || {}) }
  const isHome = (r) => (homeChain[r.id] !== undefined ? homeChain[r.id] === 'solana' : solanaOnly.size ? solanaOnly.has(r.id) : true)
  const isListed = (r) => r.market_cap && !exclude.has(r.id) && !/usd/i.test(r.symbol || '') && !/wrapped|bridged|\(wormhole\)|\(portal\)|staked sol/i.test(r.name || '') && isHome(r)
  let ecosystem = null
  const ecoIds = new Map()
  await safe('cg coins/markets solana-ecosystem', async () => {
    let sum = 0, n = 0, vol = 0, skipped = 0
    const top = []
    const all = []
    for (let page = 1; page <= 4; page++) {
      const rows = await cg('/coins/markets', { vs_currency: 'usd', category: 'solana-ecosystem', order: 'market_cap_desc', per_page: 250, page })
      all.push(...rows)
      if (rows.length < 250) break
    }
    const candidates = all.filter((r) => r.market_cap && !exclude.has(r.id)).slice(0, 150)
    for (const r of candidates) {
      if (homeChain[r.id] !== undefined) continue
      const d = await safe(`cg coin ${r.id}`, () => cg(`/coins/${r.id}`, { localization: 'false', tickers: 'false', market_data: 'false', community_data: 'false', developer_data: 'false', sparkline: 'false' }))
      if (d) homeChain[r.id] = d.asset_platform_id || (d.id === 'solana' ? 'solana' : 'native-other')
    }
    {
      const rows = all
      for (const r of rows) {
        if (!isListed(r)) { skipped++; continue }
        sum += r.market_cap; vol += r.total_volume || 0; n++
        ecoIds.set(r.id, { mcap: r.market_cap, chg: r.market_cap_change_24h || 0 })
        if (top.length < 10) top.push({ id: r.id, name: r.name, symbol: r.symbol?.toUpperCase(), image: r.image, mcap: r.market_cap, change24h: r.price_change_percentage_24h })
      }
    }
    ecosystem = { marketCap: sum, volume24h: vol, tokens: n, excluded: skipped, top }
  })

  // Industries: Solana's listed tokens grouped by CoinGecko sector categories
  const SECTORS = [['meme-token', 'Memes'], ['decentralized-finance-defi', 'DeFi'], ['artificial-intelligence', 'AI'], ['depin', 'DePIN'], ['real-world-assets-rwa', 'Real-world assets'], ['gaming', 'Gaming'], ['decentralized-exchange', 'Exchanges']]
  const industries = []
  if (ecoIds.size) {
    for (const [cat, name] of SECTORS) {
      let mcap = 0, chg = 0, count = 0
      for (let page = 1; page <= 2; page++) {
        const rows = await safe(`cg sector ${cat}`, () => cg('/coins/markets', { vs_currency: 'usd', category: cat, per_page: 250, page }), [])
        for (const r of rows || []) { const e = ecoIds.get(r.id); if (e) { mcap += e.mcap; chg += e.chg; count++ } }
        if (!rows || rows.length < 250) break
      }
      if (mcap > 0) industries.push({ id: cat, name, mcap, tokens: count, change24h: mcap - chg > 0 ? (chg / (mcap - chg)) * 100 : null })
    }
    industries.sort((a, b) => b.mcap - a.mcap)
  }

  // On-chain trade: 24h volume across Solana's busiest DEX pools
  let trade = null
  await safe('cg onchain pools', async () => {
    let vol = 0, pools = 0
    const dexes = {}
    for (let page = 1; page <= 10; page++) {
      const j = await cg('/onchain/networks/solana/pools', { page, sort: 'h24_volume_usd_desc' })
      const data = j.data || []
      if (!data.length) break
      for (const p of data) {
        const v = Number(p.attributes?.volume_usd?.h24 || 0)
        vol += v; pools++
        const d = p.relationships?.dex?.data?.id || 'other'
        dexes[d] = (dexes[d] || 0) + v
      }
    }
    trade = { volume24h: vol, pools, dexes: Object.entries(dexes).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, v]) => ({ id, volume24h: v })) }
  })

  // Business births: how fast new pools (new "companies") open on Solana
  let births = null
  await safe('cg onchain new_pools', async () => {
    const times = []
    for (let page = 1; page <= 10; page++) {
      const j = await cg('/onchain/networks/solana/new_pools', { page })
      for (const p of j.data || []) { const t = Date.parse(p.attributes?.pool_created_at); if (t) times.push(t) }
    }
    if (times.length > 5) {
      times.sort((a, b) => a - b)
      const spanMin = (times[times.length - 1] - times[0]) / 60000
      const perDay = spanMin > 0 ? (times.length / spanMin) * 1440 : null
      births = { sample: times.length, spanMinutes: spanMin, perDay }
    }
  })

  // Currencies: what a year did to each currency against SOL and against the dollar
  const currencies = {}
  for (const vs of vsList) {
    await safe(`cg market_chart ${vs}`, async () => {
      const usdc = await cg('/coins/usd-coin/market_chart', { vs_currency: vs, days: 365, interval: 'daily' })
      const sol = await cg('/coins/solana/market_chart', { vs_currency: vs, days: 365, interval: 'daily' })
      const first = (a) => a?.[0]?.[1], last = (a) => a?.[a.length - 1]?.[1]
      const u0 = first(usdc.prices), u1 = last(usdc.prices), s0 = first(sol.prices), s1 = last(sol.prices)
      currencies[vs] = {
        dollarChange1y: u0 && u1 ? (u1 / u0 - 1) * 100 : null, // how many more local units a dollar costs now
        solChange1y: s0 && s1 ? (s1 / s0 - 1) * 100 : null,
        solNow: solPrice?.solana?.[vs] ?? s1 ?? null,
        spark: (sol.prices || []).filter((_, i, a) => i % 7 === 0 || i === a.length - 1).map((p) => +p[1].toPrecision(5)),
      }
    })
  }

  // ---------------- World Bank: the real countries ----------------
  const wbCountries = await safe('worldbank countries', async () => {
    calls.worldbank++
    const j = await getJSON(`${WB}/country?format=json&per_page=400`)
    return (j[1] || []).filter((c) => c.region?.id !== 'NA').map((c) => ({ iso3: c.id, iso2: c.iso2Code, name: c.name, region: c.region?.value, income: c.incomeLevel?.value }))
  }, [])
  const IND = {
    reserves: 'FI.RES.TOTL.CD', // total reserves incl. gold, current US$
    inflation: 'FP.CPI.TOTL.ZG', // consumer price inflation, annual %
    deposit: 'FR.INR.DPST', // deposit interest rate, %
    stockcap: 'CM.MKT.LCAP.CD', // market cap of listed domestic companies, US$
    stocktraded: 'CM.MKT.TRAD.CD', // stocks traded, total value, US$
    gdp: 'NY.GDP.MKTP.CD', // GDP, current US$
    population: 'SP.POP.TOTL',
  }
  const wb = {}
  for (const [k, code] of Object.entries(IND)) {
    wb[k] = await safe(`worldbank ${code}`, () => wbIndicator(code), {})
    // a World Bank hiccup shouldn't wipe a whole comparison: fall back to the last published values
    if (!Object.keys(wb[k]).length && prev?.countries) {
      wb[k] = {}
      for (const c of prev.countries) if (c[k]) wb[k][c.iso3] = c[k]
    }
  }

  const countries = wbCountries.map((c) => {
    const row = { ...c, currency: CURRENCY[c.iso3] || null }
    for (const k of Object.keys(IND)) if (wb[k]?.[c.iso3]) row[k] = wb[k][c.iso3]
    return row
  }).filter((c) => Object.keys(IND).some((k) => c[k]))

  // ---------------- Solana's numbers & ranks ----------------
  const solvania = {
    reserves: dollarReserves || null,
    inflation: inflationPct,
    deposit: stakingYieldPct,
    stockcap: ecosystem ? ecosystem.marketCap : null,
    stocktraded: trade ? trade.volume24h * 365 : null, // annualised on-chain trading
  }
  const higherIsBigger = { reserves: true, inflation: true, deposit: true, stockcap: true, stocktraded: true }
  const ranks = {}
  for (const k of Object.keys(solvania)) {
    const me = solvania[k]
    if (me == null) continue
    const list = countries.filter((c) => c[k]).map((c) => ({ iso3: c.iso3, name: c.name, v: c[k].v, year: c[k].year }))
    list.push({ iso3: 'SOL', name: 'Solana', v: me, year: new Date().getUTCFullYear() })
    list.sort((a, b) => (higherIsBigger[k] ? b.v - a.v : a.v - b.v))
    const pos = list.findIndex((x) => x.iso3 === 'SOL')
    ranks[k] = { rank: pos + 1, of: list.length, above: list[pos - 1] || null, below: list[pos + 1] || null, window: list.slice(Math.max(0, pos - 6), pos + 7) }
  }

  // ---------------- rank moves, race board ----------------
  const LABEL = { reserves: 'dollar reserves', deposit: 'interest paid to savers', inflation: 'money printing', stockcap: 'stock market value', stocktraded: 'trading volume' }
  const FMT = { reserves: (v) => usd(v), deposit: (v) => `${v.toFixed(2)}%`, inflation: (v) => `${v.toFixed(2)}%`, stockcap: (v) => usd(v), stocktraded: (v) => usd(v) }
  const race = {}
  for (const [k, r] of Object.entries(ranks)) {
    const me = solvania[k]
    race[k] = {
      label: LABEL[k], rank: r.rank, of: r.of,
      next: r.above ? { name: r.above.name, v: r.above.v, gap: r.above.v - me, gapPct: ((r.above.v - me) / Math.abs(me)) * 100 } : null,
      behind: r.below ? { name: r.below.name, v: r.below.v, gap: me - r.below.v, gapPct: ((me - r.below.v) / Math.abs(me)) * 100 } : null,
    }
  }
  const nowIso = new Date().toISOString()
  const prevSnap = prev?.rankSnap || {}
  const events = []
  for (const [k, r] of Object.entries(ranks)) {
    const was = prevSnap[k]
    if (!was || was.rank === r.rank) continue
    const up = r.rank < was.rank
    const country = up ? r.below?.name : r.above?.name
    const jump = Math.abs(was.rank - r.rank)
    let text
    if (k === 'inflation') text = up ? `Solana's money printing is now faster than ${country}'s inflation (#${was.rank} → #${r.rank})` : `Solana's money printing is now slower than ${country}'s inflation (#${was.rank} → #${r.rank})`
    else text = up ? `Solana overtook ${country}${jump > 1 ? ` and ${jump - 1} more` : ''} in ${LABEL[k]} (#${was.rank} → #${r.rank})` : `${country}${jump > 1 ? ` and ${jump - 1} more` : ''} overtook Solana in ${LABEL[k]} (#${was.rank} → #${r.rank})`
    events.push({ t: nowIso, k, from: was.rank, to: r.rank, up, country, text, value: FMT[k](solvania[k]) })
  }
  const allEvents = [...events, ...(Array.isArray(prev?.events) ? prev.events : [])].slice(0, 80)
  const rankSnap = Object.fromEntries(Object.entries(ranks).map(([k, r]) => [k, { rank: r.rank, of: r.of }]))

  const data = {
    name: 'Sovereign',
    updatedAt: new Date().toISOString(),
    buildSeconds: Math.round((Date.now() - t0) / 1000),
    calls,
    errors,
    sources: {
      coingecko: 'Data by CoinGecko API (coingecko.com/en/api)',
      solana: `Solana mainnet RPC (${new URL(RPC).host})`,
      worldbank: 'World Bank Open Data (data.worldbank.org), most recent year available per country',
    },
    chain: {
      totalSOL, circSOL, stakedSOL, stakedRatio, validators, delinquent: votes ? votes.delinquent.length : null,
      inflation: infl, inflationPct, stakingYieldPct, tps, txPerDay, epoch: epoch ? { epoch: epoch.epoch, slot: epoch.absoluteSlot, progress: epoch.slotIndex / epoch.slotsInEpoch } : null,
      stables, dollarReserves,
    },
    market: {
      solUsd, solMcap, solChange24h: solPrice?.solana?.usd_24h_change ?? null,
      solShareOfCrypto: global && solMcap ? (solMcap / global.data.total_market_cap.usd) * 100 : null,
      cryptoMarketCap: global?.data?.total_market_cap?.usd ?? null,
      ecosystem, industries, trade, births,
    },
    currencies,
    solvania,
    ranks,
    countries,
    homeChain,
    race,
    events: allEvents,
    rankSnap,
  }

  // keep last good values if this run lost a source
  if (prev) {
    for (const k of Object.keys(data.solvania)) if (data.solvania[k] == null && prev.solvania?.[k] != null) { data.solvania[k] = prev.solvania[k]; data.ranks[k] = prev.ranks?.[k] }
    if (!Object.keys(data.currencies).length && prev.currencies) data.currencies = prev.currencies
    if (!data.countries.length && prev.countries) data.countries = prev.countries
  }

  // a small history of the headline numbers, for trend lines
  const hist = Array.isArray(prev?.history) ? prev.history : []
  hist.push({ t: data.updatedAt, sol: solUsd, reserves: data.solvania.reserves, yield: stakingYieldPct, inflation: inflationPct, txPerDay })
  data.history = hist.slice(-24 * 30)

  // ---------------- weekly report ----------------
  const weekAgo = Date.now() - 7 * 864e5
  const base = data.history.find((h) => Date.parse(h.t) >= weekAgo) || data.history[0]
  const cur = data.history[data.history.length - 1]
  const ch = (a, b) => (a != null && b != null && b !== 0 ? ((a - b) / Math.abs(b)) * 100 : null)
  const sgn = (v) => (v == null ? 'n/a' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`)
  const weekEvents = allEvents.filter((e) => Date.parse(e.t) >= weekAgo)
  const sinceLabel = base ? new Date(base.t).toUTCString().slice(5, 16) : ''
  const lead = Object.entries(race).filter(([, r]) => r.next).sort((a, b) => a[1].next.gapPct - b[1].next.gapPct)[0]
  const report = {
    title: `The State of Solana · ${new Date().toUTCString().slice(5, 16)}`,
    since: base?.t || null,
    lines: [
      `Since ${sinceLabel}, SOL moved ${sgn(ch(cur.sol, base?.sol))} and the dollars held on Solana moved ${sgn(ch(cur.reserves, base?.reserves))}, to ${usd(solvania.reserves)}.`,
      ranks.reserves ? `If Solana were a country, its dollar reserves would rank #${ranks.reserves.rank} of ${ranks.reserves.of}, between ${ranks.reserves.above?.name} and ${ranks.reserves.below?.name}.` : null,
      stakingYieldPct != null ? `Its "central bank" pays ${stakingYieldPct.toFixed(2)}% a year to stakers, while new SOL is printed at ${inflationPct.toFixed(2)}% a year.` : null,
      weekEvents.length ? `${weekEvents.length} rank move${weekEvents.length > 1 ? 's' : ''} this week. Latest: ${weekEvents[0].text}.` : 'No rank changes this week: Solana held its place on every table.',
      lead ? `Closest race: Solana needs ${FMT[lead[0]](Math.abs(lead[1].next.gap))} more ${LABEL[lead[0]]} (${lead[1].next.gapPct.toFixed(1)}%) to pass ${lead[1].next.name}.` : null,
      txPerDay ? `Its people made ${Math.round(txPerDay / 1e6)} million transactions a day${births?.perDay ? `, and about ${Math.round(births.perDay / 1000)}K new trading pools opened every day` : ''}.` : null,
    ].filter(Boolean),
  }
  report.thread = [
    `If Solana were a country, how would it rank? This week's State of Solana 🧵`,
    ...report.lines,
    `Live country report, refreshed hourly from CoinGecko API, the Solana chain and the World Bank.`,
  ]
  data.report = report

  // ---------------- feeds and badges ----------------
  const SITE = process.env.SITE_URL || 'https://k58v2hbzkk-del.github.io/solvania/'
  const dir = OUT.split('/').slice(0, -1).join('/') || '.'
  await mkdir(`${dir}/badge`, { recursive: true })
  const xmlEsc = (t) => String(t).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]))
  await writeFile(`${dir}/moves.json`, JSON.stringify({ updatedAt: data.updatedAt, source: 'Sovereign · data by CoinGecko API, Solana mainnet, World Bank', moves: allEvents }, null, 1))
  const items = allEvents.slice(0, 40).map((e) => `<item><title>${xmlEsc(e.text)}</title><link>${SITE}#moves</link><guid isPermaLink="false">${e.k}-${e.t}-${e.to}</guid><pubDate>${new Date(e.t).toUTCString()}</pubDate></item>`).join('')
  await writeFile(`${dir}/moves.xml`, `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Sovereign · Solana's rank moves</title><link>${SITE}</link><description>Every time Solana passes, or is passed by, a country. Data by CoinGecko API, Solana mainnet and the World Bank.</description>${items}</channel></rss>`)
  const BADGE = { reserves: 'Dollar reserves', deposit: 'Interest to savers', inflation: 'Money printing', stockcap: 'Stock market', stocktraded: 'Trading volume' }
  const COLR = { reserves: '#D9A521', deposit: '#2F9D73', inflation: '#C8673A', stockcap: '#9A4FB8', stocktraded: '#E07B2E' }
  for (const [k, r] of Object.entries(ranks)) {
    const left = `Solana · ${BADGE[k]}`, right = `#${r.rank} of ${r.of} · ${FMT[k](solvania[k])}`
    const lw = Math.round(left.length * 6.6 + 22), rw = Math.round(right.length * 6.9 + 22), w = lw + rw
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="24" role="img" aria-label="${xmlEsc(left)}: ${xmlEsc(right)}"><title>${xmlEsc(left)}: ${xmlEsc(right)} (Sovereign, data by CoinGecko API)</title><rect rx="5" width="${w}" height="24" fill="#15120E"/><rect rx="5" x="${lw}" width="${rw}" height="24" fill="${COLR[k]}"/><rect x="${lw}" width="6" height="24" fill="${COLR[k]}"/><g font-family="Inter,Verdana,sans-serif" font-size="12" font-weight="700"><text x="11" y="16" fill="#F3ECDF">${xmlEsc(left)}</text><text x="${lw + 11}" y="16" fill="#0D0C0B">${xmlEsc(right)}</text></g></svg>`
    await writeFile(`${dir}/badge/${k}.svg`, svg)
  }

  await mkdir(OUT.split('/').slice(0, -1).join('/') || '.', { recursive: true })
  await writeFile(OUT, JSON.stringify(data))
  console.log(`wrote ${OUT} in ${data.buildSeconds}s · calls ${JSON.stringify(calls)} · errors ${errors.length}`)
  for (const e of errors) console.log('  -', e)
  // readable summary in the Actions log, so every edition can be checked without opening the site
  const r = (k) => (data.ranks[k] ? `#${data.ranks[k].rank}/${data.ranks[k].of} (above ${data.ranks[k].below?.name}, below ${data.ranks[k].above?.name})` : '-')
  console.log('SUMMARY', JSON.stringify({
    sol: solUsd, share: data.market.solShareOfCrypto, validators, stakedRatio, inflationPct, stakingYieldPct, tps, txPerDay,
    stables: stables.map((s) => `${s.sym}:${Math.round(s.amount)}`), ecosystem: ecosystem && { mcap: ecosystem.marketCap, tokens: ecosystem.tokens, top: ecosystem.top.slice(0, 5).map((t) => t.symbol) },
    industries: industries.map((i) => `${i.name}:${Math.round(i.mcap / 1e6)}M/${i.tokens}`), trade: trade && { vol: trade.volume24h, pools: trade.pools }, births,
    currencies: Object.keys(currencies).length, countries: countries.length, solvania: data.solvania,
  }))
  for (const k of Object.keys(data.ranks)) console.log('RANK', k, r(k))
  const ngn = currencies.ngn; if (ngn) console.log('NGN', JSON.stringify({ d: ngn.dollarChange1y, s: ngn.solChange1y, now: ngn.solNow }))
}

main().catch((e) => { console.error(e); process.exit(1) })
