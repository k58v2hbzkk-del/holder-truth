// Holder Truth · data builder.
// Runs every hour on GitHub Actions. For Solana's hottest tokens it lines up two stories from the
// CoinGecko API: what the price did, and what the number of holders did. When they disagree, that's
// the story: a price pumping while holders leave, or holders quietly piling in while the price sleeps.
// Writes site/data.json plus feeds and badges. Every number keeps a note of where it came from.

import { writeFile, readFile, mkdir } from 'node:fs/promises'

const CG_KEY = process.env.COINGECKO_API_KEY || ''
const CG_BASE = process.env.COINGECKO_API_URL || 'https://pro-api.coingecko.com/api/v3'
const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'
const OUT = process.env.OUT || 'site/data.json'
const SITE = process.env.SITE_URL || 'https://k58v2hbzkk-del.github.io/holder-truth/'
const MAX_TOKENS = Number(process.env.MAX_TOKENS || 80)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const errors = []
const calls = { coingecko: 0, solana: 0 }
const safe = async (label, fn, fallback = null) => {
  try { return await fn() } catch (e) { errors.push(`${label}: ${String(e.message || e).slice(0, 180)}`); return fallback }
}

async function getJSON(url, opts = {}, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(30_000) })
      if (r.status === 429) { await sleep(2500 * (i + 1)); continue }
      if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 140)}`)
      return await r.json()
    } catch (e) { if (i === tries - 1) throw e; await sleep(1200 * (i + 1)) }
  }
  throw new Error('rate limited')
}
async function cg(path, params = {}) {
  const q = new URLSearchParams(params)
  calls.coingecko++
  await sleep(130)
  return getJSON(`${CG_BASE}${path}${q.size ? `?${q}` : ''}`, { headers: { accept: 'application/json', 'x-cg-pro-api-key': CG_KEY } })
}
async function rpc(method, params = []) {
  calls.solana++
  await sleep(1500)
  const j = await getJSON(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  if (j.error) throw new Error(`${method}: ${j.error.message}`)
  return j.result
}

// Not "tokens" in the story sense: the money itself, dollar coins, staked/wrapped SOL and bridged majors.
const SKIP = new Set([
  'So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH', 'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA',
  'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', 'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1',
  '7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj', '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs',
  'cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij',
])
const STABLE_SYMBOL = /usd|^(eurc|dai)$/i // any dollar coin (USDC, hyUSD, sUSD…)
const pct = (a, b) => (a != null && b != null && b !== 0 ? ((a - b) / Math.abs(b)) * 100 : null)
const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`
const r1 = (v) => (v == null || !isFinite(v) ? null : Math.round(v * 10) / 10)

function classify(price7, holders7) {
  if (price7 == null || holders7 == null) return 'unknown'
  if (price7 >= 10 && holders7 < 0) return 'leaving' // pumping while people leave
  if (price7 >= 15 && holders7 < 2) return 'flat' // price running, people not coming
  if (price7 <= 5 && holders7 >= 3) return 'quiet' // people piling in while the price sleeps
  if (price7 >= 10 && holders7 >= 2) return 'growth' // price and people both rising
  if (price7 <= -10 && holders7 < 0) return 'fading' // both falling
  return 'steady'
}
const SIGNAL_TEXT = { spike: 'Holder spike', leaving: 'Leaving while it pumps', flat: 'Price up, people flat', quiet: 'Quiet buying', growth: 'Real growth', fading: 'Fading', steady: 'Steady', unknown: 'Not enough data' }

async function main() {
  const t0 = Date.now()
  let prev = null
  try { prev = JSON.parse(await readFile(OUT, 'utf8')) } catch {}
  if (prev && prev.name !== 'Holder Truth') prev = null // ignore editions from the old project
  const prevTokens = Object.fromEntries((prev?.tokens || []).map((t) => [t.address, t]))

  // ---------- 1. the universe: what Solana is trading right now ----------
  const pool = new Map()
  const addPools = (data, src) => {
    for (const p of data || []) {
      const base = p.relationships?.base_token?.data?.id?.replace(/^solana_/, '')
      if (!base || SKIP.has(base)) continue
      const v = Number(p.attributes?.volume_usd?.h24 || 0), liq = Number(p.attributes?.reserve_in_usd || 0)
      const cur = pool.get(base) || { volume: 0, liquidity: 0, sources: new Set(), pool: null, poolVol: -1 }
      cur.volume += v; cur.liquidity = Math.max(cur.liquidity, liq); cur.sources.add(src)
      if (v > cur.poolVol && p.attributes?.address) { cur.pool = p.attributes.address; cur.poolVol = v }
      pool.set(base, cur)
    }
  }
  for (let page = 1; page <= 5; page++) addPools((await safe(`trending_pools p${page}`, () => cg('/onchain/networks/solana/trending_pools', { page, duration: '24h' })))?.data, 'trending')
  for (let page = 1; page <= 4; page++) addPools((await safe(`pools p${page}`, () => cg('/onchain/networks/solana/pools', { page, sort: 'h24_volume_usd_desc' })))?.data, 'volume')
  let universe = [...pool.entries()].filter(([, v]) => v.liquidity >= 50_000).sort((a, b) => b[1].volume - a[1].volume).map(([address, v]) => ({ address, volume24h: v.volume, liquidity: v.liquidity, trending: v.sources.has('trending'), pool: v.pool }))

  // ---------- 2. names, prices and logos, 30 at a time ----------
  const meta = {}
  for (let i = 0; i < Math.min(universe.length, MAX_TOKENS + 20); i += 30) {
    const batch = universe.slice(i, i + 30).map((u) => u.address).join(',')
    const j = await safe(`tokens/multi ${i}`, () => cg(`/onchain/networks/solana/tokens/multi/${batch}`))
    for (const t of j?.data || []) {
      const a = t.attributes || {}
      meta[a.address] = { name: a.name, symbol: a.symbol, image: a.image_url && !/missing/.test(a.image_url) ? a.image_url : null, price: Number(a.price_usd) || null, mcap: Number(a.market_cap_usd) || Number(a.fdv_usd) || null, coingeckoId: a.coingecko_coin_id || null }
    }
  }
  universe = universe.filter((u) => !STABLE_SYMBOL.test(meta[u.address]?.symbol || '')).slice(0, MAX_TOKENS)

  // ---------- 3. per token: holders over time, price over time, who holds it ----------
  const now = Date.now()
  const nowIsoRun = new Date(now).toISOString()
  const tokens = []
  for (const u of universe) {
    const m = meta[u.address] || {}, was = prevTokens[u.address]
    const tok = { address: u.address, name: m.name || was?.name || 'Unknown', symbol: m.symbol || was?.symbol || '?', image: m.image || was?.image || null, price: m.price, mcap: m.mcap, volume24h: u.volume24h, liquidity: u.liquidity, trending: u.trending, coingeckoId: m.coingeckoId }

    const hc = await safe(`holders_chart ${tok.symbol}`, () => cg(`/onchain/networks/solana/tokens/${u.address}/holders_chart`, { days: 30 }))
    const hl = (hc?.data?.attributes?.token_holders_list || []).map(([t, n]) => [Date.parse(t), Number(n)]).filter(([t, n]) => t && isFinite(n) && n > 0).sort((a, b) => a[0] - b[0])
    const oh = await safe(`ohlcv ${tok.symbol}`, () => cg(`/onchain/networks/solana/tokens/${u.address}/ohlcv/day`, { aggregate: 1, limit: 31, currency: 'usd' }))
    const pl = (oh?.data?.attributes?.ohlcv_list || []).map((c) => [c[0] * 1000, Number(c[4])]).filter(([, p]) => p > 0).sort((a, b) => a[0] - b[0])

    const at = (list, msAgo) => { const target = now - msAgo; if (!list.length || list[0][0] > target + 12 * 3600e3) return null; let best = null; for (const p of list) if (p[0] <= target + 12 * 3600e3) best = p; return best ? best[1] : null }
    const lastH = hl.length ? hl[hl.length - 1][1] : null
    const lastP = tok.price ?? (pl.length ? pl[pl.length - 1][1] : null)
    tok.holders = lastH
    tok.holders7 = r1(pct(lastH, at(hl, 7 * 864e5)))
    tok.holders30 = r1(pct(lastH, at(hl, 29 * 864e5)))
    tok.price7 = r1(pct(lastP, at(pl, 7 * 864e5)))
    tok.price30 = r1(pct(lastP, at(pl, 29 * 864e5)))
    tok.gap = tok.holders7 != null && tok.price7 != null ? r1(tok.holders7 - tok.price7) : null
    tok.signal = classify(tok.price7, tok.holders7)
    tok.signalText = SIGNAL_TEXT[tok.signal]
    tok.seriesHolders = hl.slice(-30).map(([t, n]) => [Math.round(t / 1000), n])
    tok.seriesPrice = pl.slice(-31).map(([t, p]) => [Math.round(t / 1000), +p.toPrecision(5)])

    if ((tok.holders ?? 0) < 500 || tok.seriesHolders.length < 8) continue // copycats and brand-new tokens: not enough history to tell a story
    tok.pool = u.pool
    // dust check: did most of the week's new holders arrive in a single day? (airdrops and bot wallets do that)
    const daily = []
    for (let i = 1; i < hl.length; i++) if (hl[i][0] >= now - 7.5 * 864e5) daily.push(hl[i][1] - hl[i - 1][1])
    const added = daily.filter((d) => d > 0).reduce((a, b) => a + b, 0)
    tok.spike = tok.holders7 >= 5 && added > 0 && Math.max(...daily) / added >= 0.6
    if (tok.spike && (tok.signal === 'quiet' || tok.signal === 'growth')) { tok.signal = 'spike'; tok.signalText = SIGNAL_TEXT.spike }

    // token rules + concentration, refreshed every ~3 hours
    if (!was?.infoAt || now - Date.parse(was.infoAt) > 3 * 3600e3) {
      const ia = (await safe(`info ${tok.symbol}`, () => cg(`/onchain/networks/solana/tokens/${u.address}/info`)))?.data?.attributes || {}
      tok.top10 = ia.holders?.distribution_percentage?.top_10 != null ? r1(Number(ia.holders.distribution_percentage.top_10)) : null
      tok.gtScore = ia.gt_score != null ? Math.round(Number(ia.gt_score)) : null
      tok.mintAuthority = ia.mint_authority ?? null
      tok.freezeAuthority = ia.freeze_authority ?? null
      tok.infoAt = new Date().toISOString()
    } else {
      for (const k of ['top10', 'gtScore', 'mintAuthority', 'freezeAuthority', 'infoAt']) tok[k] = was[k]
    }

    // the 40 biggest wallets, every hour. Compared with last hour's list, this is how we see a whale or early buyer leave.
    const hs = (await safe(`top_holders ${tok.symbol}`, () => cg(`/onchain/networks/solana/tokens/${u.address}/top_holders`, { holders: 40, include_pnl_details: 'true' })))?.data?.attributes?.holders
    if (Array.isArray(hs) && hs.length) {
      const prevBag = was?.bag || {}
      tok.bag = {}
      for (const h of hs) {
        if (h.label) continue // exchanges, pools, burn and other labelled accounts are not "people"
        const amount = Number(h.amount) || 0, avg = h.average_buy_price_usd != null ? Number(h.average_buy_price_usd) : null
        tok.bag[h.address] = [amount, r1(Number(h.percentage) || 0), avg ? +avg.toPrecision(4) : null, prevBag[h.address]?.[3] || nowIsoRun]
      }
      tok.topHolders = hs.slice(0, 10).map((h) => {
        const was1 = prevBag[h.address], amount = Number(h.amount) || 0
        return { address: h.address, label: h.label || null, pct: r1(Number(h.percentage) || 0), value: Math.round(Number(h.value) || 0), sells: h.total_sell_count ?? null, buys: h.total_buy_count ?? null, upnl: h.unrealized_pnl_percentage != null ? r1(Number(h.unrealized_pnl_percentage)) : null, avgBuy: h.average_buy_price_usd != null ? +Number(h.average_buy_price_usd).toPrecision(4) : null, change: was1 && was1[0] > 0 ? r1(((amount - was1[0]) / was1[0]) * 100) : null, since: tok.bag[h.address]?.[3] || null }
      })
      tok.topSellers = tok.topHolders.filter((h) => (h.sells || 0) > 0).length
      tok.bagAt = nowIsoRun
      tok._prevBag = was?.bag && Object.keys(was.bag).length >= 15 ? was.bag : null // only diff against a real earlier snapshot
    } else {
      for (const k of ['bag', 'topHolders', 'topSellers', 'bagAt']) tok[k] = was?.[k] ?? null
      tok._prevBag = null
    }
    tok.moves = (was?.moves || []).filter((m) => now - Date.parse(m.t) < 7 * 864e5)
    tok.chainTop10 = was?.chainTop10 ?? null
    tok.chainAt = was?.chainAt ?? null
    tokens.push(tok)
  }

  // ---------- 4. Solana check: top-10 wallets' share read straight from the chain ----------
  const needChain = tokens.filter((t) => !t.chainAt || now - Date.parse(t.chainAt) > 6 * 3600e3).slice(0, 12)
  for (const tok of needChain) {
    await safe(`rpc concentration ${tok.symbol}`, async () => {
      const sup = await rpc('getTokenSupply', [tok.address])
      const big = await rpc('getTokenLargestAccounts', [tok.address])
      const total = Number(sup.value.uiAmountString)
      const top = (big.value || []).slice(0, 10).reduce((a, x) => a + Number(x.uiAmountString || 0), 0)
      if (total > 0) { tok.chainTop10 = r1((top / total) * 100); tok.chainAt = new Date().toISOString() }
    })
  }

  // ---------- 4b. big wallets: who left, who arrived ----------
  // A holder count falling while price rises is often just profit taking. What matters is WHO sells.
  // We compare this hour's 40 biggest wallets with last hour's, confirm balances on Solana, and look for the
  // actual sell (or buy) in the main pool's trades so a wallet shuffle isn't called a sale.
  const walletEvents = []
  let balanceChecks = 0
  const balanceOf = async (owner, mint) => {
    if (balanceChecks++ >= 12) return undefined
    return safe(`rpc balance ${short(owner)}`, async () => {
      const r = await rpc('getTokenAccountsByOwner', [owner, { mint }, { encoding: 'jsonParsed' }])
      return (r.value || []).reduce((a, x) => a + Number(x.account.data.parsed.info.tokenAmount.uiAmountString || 0), 0)
    }, undefined)
  }
  for (const tok of tokens) {
    const pb = tok._prevBag; delete tok._prevBag
    if (!pb || !tok.bag || !tok.price) continue
    const cands = []
    for (const [w, [amt, pctS, avg, since]] of Object.entries(pb)) {
      const big = pctS >= 0.5 || amt * tok.price >= 25_000
      if (!big || amt <= 0) continue
      let cur = tok.bag[w]?.[0]
      if (cur === undefined) cur = await balanceOf(w, tok.address) // dropped out of the top 40: ask the chain
      const sold = cur === undefined ? null : (amt - cur) / amt
      if (sold === null || sold >= 0.25) cands.push({ w, side: 'out', amt, cur, sold, pctS, avg, since })
    }
    for (const [w, [amt, pctS]] of Object.entries(tok.bag)) {
      const before = pb[w]?.[0] || 0
      if (pctS >= 1 && amt * tok.price >= 25_000 && (before === 0 || amt / before >= 1.5)) cands.push({ w, side: 'in', amt, before, pctS })
    }
    if (!cands.length) continue
    // receipts: the main pool's recent big trades, with the wallet that signed them
    const trades = tok.pool ? ((await safe(`trades ${tok.symbol}`, () => cg(`/onchain/networks/solana/pools/${tok.pool}/trades`, { trade_volume_in_usd_greater_than: 500 })))?.data || []) : []
    const byWallet = {}
    for (const t of trades) { const a = t.attributes || {}; if (Date.parse(a.block_timestamp) < now - 2 * 3600e3) continue; (byWallet[a.tx_from_address] ||= []).push({ kind: a.kind, usd: Number(a.volume_in_usd) || 0, tx: a.tx_hash }) }
    for (const c of cands.slice(0, 6)) {
      const mine = (byWallet[c.w] || []).filter((t) => t.kind === (c.side === 'out' ? 'sell' : 'buy'))
      const usd = mine.reduce((a, t) => a + t.usd, 0)
      const ev = { t: nowIsoRun, address: tok.address, symbol: tok.symbol, image: tok.image, wallet: c.w, confirmed: mine.length > 0, tx: mine[0]?.tx || null }
      const money = (v) => v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : `$${Math.round(v)}`
      if (c.side === 'out') {
        const multiple = c.avg ? tok.price / c.avg : null
        const early = multiple != null && multiple >= 3
        const valueOut = c.cur === undefined ? null : (c.amt - c.cur) * tok.price
        const all = c.sold !== null && c.sold >= 0.97
        Object.assign(ev, { kind: !mine.length ? 'moved' : early ? 'early' : 'whale', side: 'out', share: c.pctS, sold: c.sold === null ? null : Math.round(c.sold * 100), usd: mine.length ? Math.round(usd) : valueOut ? Math.round(valueOut) : null, multiple: multiple ? r1(multiple) : null, since: c.since })
        const who = early ? `An early buyer of $${tok.symbol} (in at ${multiple >= 10 ? Math.round(multiple) : r1(multiple)}x lower)` : `A wallet holding ${c.pctS}% of $${tok.symbol}`
        const what = all ? 'sold the whole bag' : c.sold === null ? 'left the top 40 holders' : `sold ${Math.round(c.sold * 100)}% of its bag`
        ev.text = mine.length ? `${who} ${what}${usd ? ` (~${money(usd)})` : ''}.` : `${who} moved ${c.sold === null ? 'out' : c.sold >= 0.97 ? 'all its tokens' : `${Math.round(c.sold * 100)}% of its tokens`}, but we can't see a sale on the main pool. It may be a transfer to another wallet.`
      } else {
        Object.assign(ev, { kind: mine.length ? 'bought' : 'received', side: 'in', share: c.pctS, usd: mine.length ? Math.round(usd) : Math.round((c.amt - c.before) * tok.price) })
        ev.text = mine.length ? (c.before ? `A big $${tok.symbol} holder added ${Math.round((c.amt / c.before - 1) * 100)}% more (~${money(usd)}). Now holds ${c.pctS}%.` : `A new wallet bought into $${tok.symbol} (~${money(usd)}) and now holds ${c.pctS}%.`)
          : `A wallet received $${tok.symbol} worth ~${money(ev.usd)} without buying on the main pool. Now holds ${c.pctS}%.`
      }
      walletEvents.push(ev)
      tok.moves.unshift(ev)
    }
    tok.moves = tok.moves.slice(0, 12)
  }
  for (const tok of tokens) {
    const day = (tok.moves || []).filter((m) => now - Date.parse(m.t) < 864e5)
    tok.moves24 = { sold: day.filter((m) => m.kind === 'whale').length, early: day.filter((m) => m.kind === 'early').length, bought: day.filter((m) => m.kind === 'bought').length, moved: day.filter((m) => m.kind === 'moved' || m.kind === 'received').length }
  }

  // ---------- 5. the market story ----------
  const scored = tokens.filter((t) => t.signal !== 'unknown')
  const count = (s) => scored.filter((t) => t.signal === s).length
  const med = (arr) => { const v = arr.filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null }
  const market = {
    tracked: tokens.length, scored: scored.length,
    leaving: count('leaving'), flat: count('flat'), quiet: count('quiet'), growth: count('growth'), fading: count('fading'), steady: count('steady'),
    pumping: scored.filter((t) => t.price7 >= 10).length,
    pumpingWithoutPeople: scored.filter((t) => t.price7 >= 10 && t.holders7 < 0).length,
    medianHolders7: med(scored.map((t) => t.holders7)), medianPrice7: med(scored.map((t) => t.price7)),
    spike: count('spike'),
    whaleSells24: tokens.reduce((a, t) => a + t.moves24.sold, 0), earlySells24: tokens.reduce((a, t) => a + t.moves24.early, 0), whaleBuys24: tokens.reduce((a, t) => a + t.moves24.bought, 0),
    watching: tokens.filter((t) => t.bag).length, firstSnapshot: tokens.every((t) => !(t.moves || []).length) && !prev?.tokens?.some((t) => t.bag),
  }

  // ---------- 6. alerts: new signals since the last edition ----------
  const nowIso = new Date().toISOString()
  const sg = (v) => `${v > 0 ? '+' : ''}${v}%`
  const events = []
  for (const t of scored) {
    const old = prevTokens[t.address]?.signal
    if ((t.signal === 'leaving' || t.signal === 'quiet') && old !== t.signal) {
      const text = t.signal === 'leaving'
        ? `$${t.symbol} is up ${sg(t.price7)} this week, but holders are ${sg(t.holders7)}. People are leaving while it pumps.`
        : `$${t.symbol} holders are ${sg(t.holders7)} this week while the price moved ${sg(t.price7)}. Quiet buying.`
      events.push({ t: nowIso, kind: 'signal', address: t.address, symbol: t.symbol, image: t.image, signal: t.signal, text })
    }
  }
  const allEvents = [...walletEvents.filter((e) => e.kind !== 'moved' && e.kind !== 'received'), ...walletEvents.filter((e) => e.kind === 'moved' || e.kind === 'received'), ...events, ...(Array.isArray(prev?.events) ? prev.events : [])].slice(0, 300)

  // ---------- 7. weekly report ----------
  const weekAgo = Date.now() - 7 * 864e5
  const pick = (s, dir) => scored.filter((t) => t.signal === s).sort((a, b) => dir * (a.gap - b.gap)).slice(0, 3)
  const fmtT = (t) => `$${t.symbol} (price ${sg(t.price7)}, holders ${sg(t.holders7)})`
  const lv = pick('leaving', 1), qb = pick('quiet', -1)
  const report = {
    title: `Holder Truth · week of ${new Date().toUTCString().slice(5, 16)}`,
    lines: [
      `We watched ${scored.length} of Solana's busiest tokens. ${market.pumping} went up 10% or more this week, and ${market.pumpingWithoutPeople} of them did it while their number of holders went down.`,
      lv.length ? `Leaving while it pumps: ${lv.map(fmtT).join(', ')}.` : 'Nothing pumped while holders left this week.',
      qb.length ? `Quiet buying: ${qb.map(fmtT).join(', ')}.` : 'No quiet buying this week.',
      market.whaleSells24 + market.earlySells24 ? `In the last 24 hours, ${market.whaleSells24} big wallets and ${market.earlySells24} early buyers sold on the tokens we watch, and ${market.whaleBuys24} big wallets bought.` : null,
      market.medianHolders7 != null ? (Math.abs(market.medianHolders7) < 0.5 ? `For the typical token, the number of holders barely moved in 7 days, while its price moved ${sg(market.medianPrice7)}.` : `The typical token ${market.medianHolders7 >= 0 ? 'gained' : 'lost'} ${Math.abs(market.medianHolders7)}% of its holders in 7 days.`) : null,
    ].filter(Boolean),
  }
  report.thread = [`Price shows what happened. Holders show who stayed. This week's Holder Truth on Solana 🧵`, ...report.lines, `Live, updated every hour with CoinGecko API data.`]

  const data = {
    name: 'Holder Truth', updatedAt: nowIso, buildSeconds: Math.round((Date.now() - t0) / 1000), calls, errors,
    sources: { coingecko: 'Data by CoinGecko API (coingecko.com/en/api)', solana: `Solana mainnet RPC (${new URL(RPC).host})` },
    market, tokens, events: allEvents, report,
  }
  const hist = Array.isArray(prev?.history) ? prev.history : []
  hist.push({ t: nowIso, leaving: market.leaving, flat: market.flat, quiet: market.quiet, growth: market.growth, fading: market.fading, scored: market.scored })
  data.history = hist.slice(-24 * 30)

  // ---------- 8. write data, feeds, badges ----------
  const dir = OUT.split('/').slice(0, -1).join('/') || '.'
  await mkdir(`${dir}/badge`, { recursive: true })
  await writeFile(OUT, JSON.stringify(data))
  const x = (t) => String(t).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]))
  await writeFile(`${dir}/alerts.json`, JSON.stringify({ updatedAt: nowIso, source: 'Holder Truth · data by CoinGecko API', alerts: allEvents }, null, 1))
  await writeFile(`${dir}/alerts.xml`, `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Holder Truth · Solana alerts</title><link>${SITE}</link><description>When a Solana token pumps while holders leave, or holders pile in while the price sleeps. Data by CoinGecko API.</description>${allEvents.slice(0, 50).map((e) => `<item><title>${x(e.text)}</title><link>${SITE}?t=${e.address}</link><guid isPermaLink="false">${e.address}-${e.t}</guid><pubDate>${new Date(e.t).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`)
  const COLOR = { spike: '#C9925A', leaving: '#E07A5F', flat: '#C9925A', quiet: '#E8B84A', growth: '#F3ECDF', fading: '#8F8778', steady: '#8F8778', unknown: '#8F8778' }
  for (const t of tokens) {
    const left = `$${t.symbol} · Holder Truth`, right = `${t.signalText}${t.holders7 != null ? ` · holders ${sg(t.holders7)}` : ''}`
    const lw = Math.round(left.length * 6.6 + 22), rw = Math.round(right.length * 6.8 + 22)
    await writeFile(`${dir}/badge/${t.address}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + rw}" height="24" role="img" aria-label="${x(left)}: ${x(right)}"><title>${x(left)}: ${x(right)} · data by CoinGecko API</title><rect rx="5" width="${lw + rw}" height="24" fill="#15120E"/><rect rx="5" x="${lw}" width="${rw}" height="24" fill="${COLOR[t.signal]}"/><rect x="${lw}" width="6" height="24" fill="${COLOR[t.signal]}"/><g font-family="Inter,Verdana,sans-serif" font-size="12" font-weight="700"><text x="11" y="16" fill="#F3ECDF">${x(left)}</text><text x="${lw + 11}" y="16" fill="#0D0C0B">${x(right)}</text></g></svg>`)
  }

  console.log(`wrote ${OUT} in ${data.buildSeconds}s · calls ${JSON.stringify(calls)} · errors ${errors.length}`)
  for (const e of errors.slice(0, 25)) console.log('  -', e)
  console.log('MARKET', JSON.stringify(market))
  for (const e of walletEvents.slice(0, 15)) console.log('WALLET', e.kind, e.symbol, e.confirmed ? 'confirmed' : 'unconfirmed', e.text)
  for (const t of tokens.slice(0, 30)) console.log('TOKEN', t.symbol, `p7=${t.price7} h7=${t.holders7} h=${t.holders} sig=${t.signal} top10=${t.top10} chain10=${t.chainTop10} hpts=${t.seriesHolders.length} ppts=${t.seriesPrice.length} sellers=${t.topSellers} bag=${t.bag ? Object.keys(t.bag).length : 0} pool=${!!t.pool} spike=${t.spike}`)
}

main().catch((e) => { console.error(e); process.exit(1) })
