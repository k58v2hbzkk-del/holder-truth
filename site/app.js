/* Sovereign · front end. Reads data.json (built hourly by GitHub Actions) and renders the report. */
(() => {
  const $ = (s) => document.querySelector(s)
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

  const money = (v, d = 1) => {
    if (v == null || !isFinite(v)) return '—'
    const a = Math.abs(v)
    if (a >= 1e12) return `$${(v / 1e12).toFixed(d)}T`
    if (a >= 1e9) return `$${(v / 1e9).toFixed(d)}B`
    if (a >= 1e6) return `$${(v / 1e6).toFixed(d)}M`
    if (a >= 1e3) return `$${(v / 1e3).toFixed(d)}K`
    return `$${v.toFixed(2)}`
  }
  const big = (v) => {
    if (v == null || !isFinite(v)) return '—'
    const a = Math.abs(v)
    if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`
    if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`
    if (a >= 1e3) return `${(v / 1e3).toFixed(1)}K`
    return `${Math.round(v)}`
  }
  const pct = (v, d = 1) => (v == null || !isFinite(v) ? '—' : `${v.toFixed(d)}%`)
  const signed = (v, d = 1) => (v == null || !isFinite(v) ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`)
  const ord = (n) => `#${n}`
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2400) }

  let D = null
  let homeCur = 'usd'
  const curName = { usd: 'US dollar', eur: 'euro', gbp: 'pound', ngn: 'naira', inr: 'rupee', jpy: 'yen', try: 'lira', ars: 'peso', brl: 'real', kes: 'shilling', ghs: 'cedi', egp: 'Egyptian pound', zar: 'rand', pkr: 'Pakistani rupee', idr: 'rupiah', php: 'peso', vnd: 'dong', uah: 'hryvnia', rub: 'ruble', mxn: 'peso', cny: 'yuan', krw: 'won' }

  const localPrice = (vs) => {
    const c = D.currencies?.[vs]
    const p = vs === 'usd' ? D.market.solUsd : c?.solNow
    if (p == null) return money(D.market.solUsd, 2)
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: vs.toUpperCase(), maximumFractionDigits: p > 1000 ? 0 : 2 }).format(p) } catch { return `${p.toFixed(2)} ${vs.toUpperCase()}` }
  }
  const fxRate = (vs) => (vs === 'usd' ? 1 : D.currencies?.[vs]?.solNow && D.market.solUsd ? D.currencies[vs].solNow / D.market.solUsd : null)
  const fmtLocal = (usdValue, vs) => {
    const r = fxRate(vs)
    if (r == null) return money(usdValue, 2)
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: vs.toUpperCase(), maximumFractionDigits: 2 }).format(usdValue * r) } catch { return `${(usdValue * r).toFixed(2)} ${vs.toUpperCase()}` }
  }

  // share of countries for which a value is below / above Solana
  const shareBelow = (key) => {
    const me = D.solvania[key]; const list = D.countries.filter((c) => c[key]).map((c) => c[key].v)
    if (me == null || !list.length) return null
    return { below: (list.filter((v) => v < me).length / list.length) * 100, above: (list.filter((v) => v > me).length / list.length) * 100, n: list.length }
  }

  // one theme: dark + gold. Coins are all gold, from bright to deep, never a rainbow.
  const GOLD = { metal: '#D9A521', flood: '#6E4A06', hi: '#C99A2E', lo: '#2A1C03', accent: '#E8B84A' }
  const COL = {
    reserves: { ...GOLD, metal: '#E2B33A', short: 'digital dollars' },
    deposit: { ...GOLD, metal: '#CFA233', short: 'savings interest' },
    inflation: { ...GOLD, metal: '#C4913A', short: 'money printing' },
    stockcap: { ...GOLD, metal: '#D8B65A', short: 'stock market' },
    stocktraded: { ...GOLD, metal: '#B98A2E', short: 'trading' },
  }
  const ORDER = ['reserves', 'deposit', 'inflation', 'stockcap', 'stocktraded']
  const CH = {
    reserves: {
      id: 'treasury', num: '01', title: 'Digital dollars', fmt: (v) => money(v, 1), label: 'in digital dollars kept on Solana',
      text: () => {
        const s = (D.chain.stables || []).slice().sort((a, b) => b.amount - a.amount)
        return `Countries keep dollars in the bank for hard times. Solana's version is the digital dollars people hold on it, like USDC and USDT. We count every single one straight from the blockchain.`
          + `<div class="pills">${s.map((x) => `<span class="pill">${x.sym}<span>${money(x.amount)}</span></span>`).join('')}</div>`
      },
      src: 'Solana blockchain (<code>getTokenSupply</code> for each dollar coin) · World Bank, total reserves (<code>FI.RES.TOTL.CD</code>)',
      fmtCountry: (v) => money(v, 1), ladder: 'Dollar savings, countries vs Solana',
    },
    deposit: {
      id: 'centralbank', num: '02', title: 'Savings interest', fmt: (v) => pct(v, 2), label: 'a year, paid to people who stake SOL',
      text: () => `Solana has no central bank and no president. ${big(D.chain.validators)} validators keep the records, and anyone who stakes SOL with them earns interest. Here's how that compares with what banks pay on savings around the world.${D.chain.inflationPct != null && D.chain.stakingYieldPct != null ? ` Take away Solana's own money printing and stakers still grow about <b>${pct(D.chain.stakingYieldPct - D.chain.inflationPct, 2)}</b> a year.` : ''}`
        + `<div class="pills"><span class="pill">Staked<span>${pct((D.chain.stakedRatio || 0) * 100, 1)} of all SOL</span></span><span class="pill">Validators<span>${big(D.chain.validators)}</span></span></div>`,
      src: 'Solana blockchain (<code>getInflationRate</code>, <code>getVoteAccounts</code>, <code>getSupply</code>), before validator fees · World Bank, bank deposit rates (<code>FR.INR.DPST</code>)',
      fmtCountry: (v) => pct(v, 2), ladder: 'Interest on savings',
    },
    inflation: {
      id: 'mint', num: '03', title: 'Money printing', fmt: (v) => pct(v, 2), label: 'new SOL created each year',
      text: () => {
        const sb = shareBelow('inflation')
        return `Every country prints money. Solana prints new SOL on a fixed plan that gets smaller every year.${sb ? ` That's slower than prices are rising in <b>${pct(sb.above, 0)}</b> of countries.` : ''} One thing to know: this counts new coins, not the price of bread.`
      },
      src: 'Solana blockchain (<code>getInflationRate</code>) · World Bank, consumer price inflation (<code>FP.CPI.TOTL.ZG</code>)',
      fmtCountry: (v) => pct(v, 1), ladder: 'Inflation, highest first',
    },
    stockcap: {
      id: 'exchange', num: '04', title: 'Stock market', fmt: (v) => money(v, 1), label: 'the value of every project born on Solana',
      text: () => {
        const e = D.market.ecosystem || {}
        const ind = (D.market.industries || []).slice(0, 6)
        return `Think of Solana's projects as its companies. Together, the ${big(e.tokens)} tokens that started on Solana are worth this much. SOL itself, digital dollars and tokens that started on other chains aren't counted. Biggest industries:`
          + `<div class="pills">${ind.map((i) => `<span class="pill">${esc(i.name)}<span>${money(i.mcap)}</span></span>`).join('')}</div>`
      },
      src: 'CoinGecko API (<code>/coins/markets</code> Solana ecosystem, <code>/coins/{id}</code> home chain, sector categories) · World Bank, listed companies (<code>CM.MKT.LCAP.CD</code>)',
      fmtCountry: (v) => money(v, 1), ladder: 'Stock market size',
    },
    stocktraded: {
      id: 'streets', num: '05', title: 'Trading', fmt: (v) => money(v, 1), label: 'traded on Solana in a year, at today’s pace',
      text: () => {
        const t = D.market.trade || {}, b = D.market.births
        return `Busy streets mean a busy country. In the last day, ${money(t.volume24h)} changed hands on Solana's ${t.pools || 200} busiest markets. Here's that pace next to how much stock each country trades in a full year.`
          + `<div class="pills"><span class="pill">Transactions a day<span>${big(D.chain.txPerDay)}</span></span>${b?.perDay ? `<span class="pill">New markets a day<span>${big(b.perDay)}</span></span>` : ''}</div>`
      },
      src: 'CoinGecko API (<code>/onchain/networks/solana/pools</code>, <code>/new_pools</code>) · Solana blockchain (<code>getRecentPerformanceSamples</code>) · World Bank, stocks traded (<code>CM.MKT.TRAD.CD</code>)',
      fmtCountry: (v) => money(v, 1), ladder: 'Trading in a year',
    },
  }

  function ladder(key) {
    const r = D.ranks[key]; if (!r) return ''
    const max = Math.max(...r.window.map((x) => x.v))
    const start = r.rank - r.window.findIndex((x) => x.iso3 === 'SOL')
    return `<div class="ladder"><h4>${CH[key].ladder}</h4>${r.window.map((x, i) => `
      <div class="rung ${x.iso3 === 'SOL' ? 'me' : ''}"><div class="r">${start + i}</div>
      <div class="bar"><i style="width:${Math.max(4, (x.v / max) * 100)}%"></i><span>${x.iso3 === 'SOL' ? 'Solana' : esc(x.name)}</span></div>
      <div class="v">${CH[key].fmtCountry(x.v)}</div></div>`).join('')}</div>`
  }

  // ---------- the mint: coin carousel + detail ----------
  const S = (window.SOLV = window.SOLV || {})
  S.index = 0; S.detail = false
  const mintEl = () => $('#mint')
  function applyColours(key) {
    const c = COL[key], m = mintEl()
    m.style.setProperty('--accent', c.accent); m.style.setProperty('--flood', c.flood)
    m.style.setProperty('--flood-hi', c.hi); m.style.setProperty('--flood-lo', c.lo)
  }
  function plaque() {
    const key = ORDER[S.index], c = CH[key]
    $('#p-num').textContent = `COIN ${c.num} OF 05`
    $('#p-title').textContent = c.title
    const r = D?.ranks?.[key]
    $('#p-stat').textContent = D ? `${c.fmt(D.solvania[key])}${r ? ` · rank #${r.rank} of ${r.of}` : ''}` : '—'
    applyColours(key)
    document.querySelectorAll('#dots button').forEach((b, i) => b.classList.toggle('on', i === S.index))
  }
  function renderDetail() {
    const key = ORDER[S.index], c = CH[key], r = D.ranks[key], v = D.solvania[key]
    $('#d-kicker').textContent = `Coin ${c.num} of 05 · If Solana were a country`
    $('#d-title').textContent = c.title
    $('#d-stat').textContent = c.fmt(v)
    $('#d-label').textContent = c.label
    $('#d-rank').innerHTML = r ? (key === 'inflation' ? `Inflation rank <b>#${r.rank}</b> of ${r.of} countries` : `Ranks <b>#${r.rank}</b> of ${r.of} countries`) : ''
    $('#d-between').innerHTML = r && r.above && r.below ? `Between <b>${esc(r.above.name)}</b> (${c.fmtCountry(r.above.v)}) and <b>${esc(r.below.name)}</b> (${c.fmtCountry(r.below.v)}).` : ''
    $('#d-text').innerHTML = c.text()
    $('#d-ladder').innerHTML = ladder(key)
    $('#d-src').innerHTML = `Source: ${c.src}`
    $('.d-scroll').scrollTop = 0
  }
  S.go = (i) => { S.index = (i + ORDER.length) % ORDER.length; plaque(); if (S.detail && D) renderDetail() }
  S.open = (i) => { if (!D) return; if (i != null) S.index = i; S.detail = true; plaque(); renderDetail(); mintEl().classList.add('is-detail'); $('#detail').setAttribute('aria-hidden', 'false') }
  S.close = () => { S.detail = false; mintEl().classList.remove('is-detail'); $('#detail').setAttribute('aria-hidden', 'true') }
  function mintControls() {
    const dots = $('#dots')
    ORDER.forEach((k, i) => { const b = el('button', '', CH[k].num); b.title = CH[k].title; b.onclick = () => S.open(i); dots.appendChild(b) })
    $('#prev').onclick = () => S.go(S.index - 1)
    $('#next').onclick = () => S.go(S.index + 1)
    $('#open').onclick = () => S.open()
    $('#back').onclick = () => S.close()
    $('#d-share').onclick = () => { const key = ORDER[S.index], c = CH[key], r = D.ranks[key]; shareCard({ tag: c.title, big: c.fmt(D.solvania[key]), text: r ? `If Solana were a country, its ${COL[key].short} would rank #${r.rank} of ${r.of}${r.below ? `, just above ${r.below.name}` : ''}.` : c.label, name: `sovereign-${c.id}`, key }) }
    addEventListener('keydown', (e) => { if (e.target.tagName === 'SELECT') return; if (e.key === 'ArrowRight') S.go(S.index + 1); if (e.key === 'ArrowLeft') S.go(S.index - 1); if (e.key === 'Escape') S.close(); if (e.key === 'Enter' && !S.detail && document.activeElement === document.body) S.open() })
    plaque()
  }
  mintControls()

  function headlines() {
    const out = []
    const r = D.ranks
    if (r.reserves) out.push({ key: 'reserves', tag: 'Digital dollars', big: money(D.solvania.reserves), sub: `#${r.reserves.rank} in the world`, text: `Solana's digital dollars would rank #${r.reserves.rank} of ${r.reserves.of} countries.${r.reserves.below ? ` That's more than ${r.reserves.below.name}.` : ''}` })
    const dep = shareBelow('deposit')
    if (dep) out.push({ key: 'deposit', tag: 'Savings interest', big: pct(D.solvania.deposit, 2), sub: 'a year', text: `Solana pays savers more than banks do in ${pct(dep.below, 0)} of countries.` })
    if (r.stockcap) out.push({ key: 'stockcap', tag: 'Stock market', big: money(D.solvania.stockcap), sub: `#${r.stockcap.rank} in the world`, text: `Solana's stock market would rank #${r.stockcap.rank} of ${r.stockcap.of}.${r.stockcap.below ? ` Bigger than ${r.stockcap.below.name}'s.` : ''}` })
    const inf = shareBelow('inflation')
    if (inf) out.push({ key: 'inflation', tag: 'Money printing', big: pct(D.solvania.inflation, 2), sub: 'a year', text: `Solana prints money slower than prices rise in ${pct(inf.above, 0)} of countries.` })
    const box = $('#headlines'); box.innerHTML = ''
    for (const h of out) {
      const c = el('div', 'hl reveal', `<div class="tag">${h.tag}</div><div class="big">${h.big} <small>${h.sub}</small></div><p>${esc(h.text)}</p>`)
      c.style.setProperty('--c', COL[h.key].accent); c.style.setProperty('--c2', COL[h.key].flood)
      const b = el('button', 'share-btn', 'Share card')
      b.onclick = () => shareCard({ tag: h.tag, big: h.big, text: h.text, key: h.key, name: `sovereign-${h.tag.toLowerCase().replace(/\s+/g, '-')}` })
      const o = el('button', 'share-btn', 'See the coin'); o.style.background = 'transparent'; o.style.color = 'var(--cream)'; o.style.boxShadow = 'inset 0 0 0 1px var(--line)'
      o.onclick = () => { scrollTo({ top: 0, behavior: 'smooth' }); S.open(ORDER.indexOf(h.key)) }
      const row = el('div', ''); row.style.cssText = 'display:flex;gap:8px;margin-top:auto;flex-wrap:wrap'; row.append(b, o); c.appendChild(row); box.appendChild(c)
    }
  }

  function bulletin() {
    const b = D.market.births, t = new Date(D.updatedAt)
    const hh = t.toUTCString().slice(17, 22)
    $('#bulletin').innerHTML = `Right now Solana holds <b>${money(D.solvania.reserves)}</b> in digital dollars, pays <b>${pct(D.solvania.deposit, 2)}</b> a year to savers, and handled <b>${big(D.chain.txPerDay)}</b> transactions in the last day.${b?.perDay ? ` About <b>${big(b.perDay)}</b> new markets opened today.` : ''} One SOL costs <b>${localPrice(homeCur)}</b>${D.market.solChange24h != null ? ` (<span class="${D.market.solChange24h >= 0 ? 'up' : 'down'}">${signed(D.market.solChange24h)}</span> today)` : ''}. Updated ${hh} UTC.`
  }

  function facts() {
    const c = D.chain
    const rows = [
      ['Founded', '16 March 2020'], ['Money', `SOL · ${localPrice(homeCur)}`], ['Leader', 'Nobody'],
      ['Record keepers', `${big(c.validators)} validators`], ['Interest on savings', pct(c.stakingYieldPct, 2)], ['Money printing', `${pct(c.inflationPct, 2)} a year`],
      ['Digital dollars', money(c.dollarReserves)], ['Transactions a day', big(c.txPerDay)], ['Share of all crypto', pct(D.market.solShareOfCrypto, 1)],
    ]
    $('#facts').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('') 
  }

  // ---------- rank moves + race ----------
  const ago = (t) => { const m = Math.round((Date.now() - Date.parse(t)) / 60000); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago` }
  function moves() {
    const ev = (D.events || []).slice(0, 8)
    $('#moves-body').innerHTML = ev.length
      ? ev.map((e) => `<div class="move ${e.up ? 'up' : 'down'}"><div class="arrow">${e.up ? '↑' : '↓'}</div><div class="txt">${esc(e.text)}</div><div class="when">${ago(e.t)}</div></div>`).join('')
      : `<div class="empty">No rank changes yet. Solana is holding its place on every table. The race below shows how close the next move is.</div>`
    const R = D.race || {}
    $('#race-body').innerHTML = ORDER.filter((k) => R[k]).map((k) => {
      const r = R[k], f = CH[k].fmtCountry
      const nxt = r.next, bh = r.behind
      const close = nxt && bh ? Math.max(4, Math.min(96, (bh.gap / (bh.gap + nxt.gap)) * 100)) : 50
      const up = k === 'inflation' ? (nxt ? `<div class="ln">Faster printer next: <b>${esc(nxt.name)}</b> at ${f(nxt.v)}</div>` : '') : (nxt ? `<div class="ln">To pass <b>${esc(nxt.name)}</b>: ${f(Math.abs(nxt.gap))} more</div>` : '<div class="ln"><b>Top of the table</b></div>')
      const dn = k === 'inflation' ? (bh ? `<div class="ln">Slower printer behind: <b>${esc(bh.name)}</b> at ${f(bh.v)}</div>` : '') : (bh ? `<div class="ln"><b>${esc(bh.name)}</b> is ${f(Math.abs(bh.gap))} behind</div>` : '')
      return `<div class="rc reveal"><div class="t">${CH[k].title}</div><div class="rk">#${r.rank} <small>of ${r.of}</small></div>${up}<div class="bar"><i style="width:${close}%"></i></div>${dn}</div>`
    }).join('')
  }

  // ---------- weekly report ----------
  function weekly() {
    const r = D.report
    if (!r) { $('#weekly-body').innerHTML = '<p>The first weekly report is being written.</p>'; return }
    $('#weekly-body').innerHTML = `<h3>${esc(r.title)}</h3>${r.lines.map((l) => `<p>${esc(l)}</p>`).join('')}<div class="actions"><button class="share-btn" id="copy-thread">Copy as an X thread</button><button class="share-btn" id="post-x" style="background:transparent;color:var(--cream);box-shadow:inset 0 0 0 1px var(--line)">Post the first line on X</button></div>`
    const thread = r.thread.map((t, i) => `${i + 1}/${r.thread.length} ${t}`).join('\n\n') + `\n\n${location.href.split('#')[0]}`
    $('#copy-thread').onclick = async () => { try { await navigator.clipboard.writeText(thread); toast('Thread copied') } catch { toast('Could not copy') } }
    $('#post-x').onclick = () => open(`https://x.com/intent/post?text=${encodeURIComponent(r.thread[0] + ' ' + location.href.split('#')[0])}`, '_blank')
  }

  // ---------- embeds ----------
  function embeds() {
    const base = location.href.split('#')[0].replace(/index\.html$/, '')
    $('#embed-body').innerHTML = ORDER.filter((k) => D.ranks[k]).map((k) => `<div class="emb"><img src="badge/${k}.svg?t=${Date.parse(D.updatedAt)}" alt="Solana ${CH[k].title} rank" /><button class="share-btn" data-k="${k}">Copy embed code</button></div>`).join('')
    $('#embed-body').querySelectorAll('button').forEach((b) => b.onclick = async () => {
      const k = b.dataset.k
      const code = `<a href="${base}" title="If Solana were a country · data by CoinGecko API"><img src="${base}badge/${k}.svg" alt="Solana ${CH[k].title} rank, live" /></a>`
      try { await navigator.clipboard.writeText(code); toast('Embed code copied') } catch { toast('Could not copy') }
    })
  }

  // ---------- versus ----------
  const VS = [
    { k: 'reserves', label: 'Dollar savings', note: 'digital dollars vs reserves', better: 'hi' },
    { k: 'deposit', label: 'Interest on savings', note: 'staking vs bank savings', better: 'hi' },
    { k: 'inflation', label: 'Money printing', note: 'new SOL vs rising prices', better: 'lo' },
    { k: 'stockcap', label: 'Stock market', note: 'projects vs companies', better: 'hi' },
    { k: 'stocktraded', label: 'Trading in a year', note: 'Solana vs stock exchange', better: 'hi' },
  ]
  function versus() {
    const iso = $('#country').value
    const c = D.countries.find((x) => x.iso3 === iso)
    if (!c) return
    let wins = 0, total = 0
    const rows = VS.map((r) => {
      const me = D.solvania[r.k], them = c[r.k]?.v
      const f = CH[r.k].fmtCountry
      let w = ''
      if (me != null && them != null) { total++; const meWins = r.better === 'hi' ? me > them : me < them; if (meWins) { wins++; w = 'a' } else w = 'b' }
      return `<div class="vs-row"><div class="k">${r.label}<small>${r.note}${c[r.k] ? ` · ${c.name} ${c[r.k].year}` : ''}</small></div>
        <div class="a ${w === 'a' ? 'win' : ''}">${f(me)}</div><div class="b ${w === 'b' ? 'win' : ''}">${them != null ? f(them) : '<span style="color:var(--muted);font-size:15px">no data</span>'}</div></div>`
    })
    const ctx = []
    if (c.gdp) ctx.push(`${c.name}'s whole economy is worth ${money(c.gdp.v)} a year.`)
    const cur = c.currency && D.currencies?.[c.currency]
    if (cur) ctx.push(`This year a dollar got ${cur.dollarChange1y >= 0 ? `${pct(cur.dollarChange1y)} more expensive` : `${pct(-cur.dollarChange1y)} cheaper`} in ${c.currency.toUpperCase()}.`)
    $('#versus-body').innerHTML = `<div class="vs"><div class="vs-head"><div></div><div>Solana</div><div>${esc(c.name)}</div></div>${rows.join('')}
      <div class="vs-sum">Solana wins <b>${wins} of ${total}</b> against ${esc(c.name)}. ${ctx.map(esc).join(' ')}</div></div>`
    versus.last = { c, wins, total }
  }

  // ---------- money ----------
  function moneyBoard() {
    const names = {}
    for (const c of D.countries) if (c.currency) (names[c.currency] ||= []).push(c.name)
    const list = Object.entries(D.currencies || {}).filter(([, v]) => v.dollarChange1y != null).sort((a, b) => b[1].dollarChange1y - a[1].dollarChange1y)
    $('#money-body').innerHTML = list.map(([vs, v]) => {
      const who = vs === 'eur' ? 'Euro area' : (names[vs] || []).slice(0, 2).join(', ')
      const sp = v.spark || []
      let path = ''
      if (sp.length > 1) { const mn = Math.min(...sp), mx = Math.max(...sp); path = sp.map((p, i) => `${i ? 'L' : 'M'}${(i / (sp.length - 1)) * 200},${30 - ((p - mn) / (mx - mn || 1)) * 26}`).join(' ') }
      return `<div class="cur reveal"><div class="c">${vs.toUpperCase()} <span>${esc(who)}</span></div>
        <div class="row">A dollar now costs <b class="${v.dollarChange1y > 0.5 ? 'down' : 'up'}">${signed(v.dollarChange1y)}</b></div>
        <div class="row">SOL in ${vs.toUpperCase()} this year <b class="${v.solChange1y >= 0 ? 'up' : 'down'}">${signed(v.solChange1y)}</b></div>
        ${path ? `<svg viewBox="0 0 200 32" preserveAspectRatio="none"><path d="${path}" fill="none" stroke="${v.solChange1y >= 0 ? '#0F5C45' : '#C2452D'}" stroke-width="2"/></svg>` : ''}</div>`
    }).join('') || '<p class="sub">Currency data is on its way.</p>'
  }

  // ---------- cards (canvas) ----------
  async function fontsReady() { try { await document.fonts.ready } catch {} }
  const flagImg = new Image(); flagImg.src = 'flag.svg'
  const pfp = null
  function wrapText(ctx, text, x, y, maxW, lh) {
    const words = text.split(' '); let line = ''
    for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = w } else line = t }
    if (line) ctx.fillText(line, x, y); return y
  }
  async function drawCard({ tag, big: bigText, text, key }) {
    const col = COL[key] || COL.reserves
    await fontsReady()
    const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 675
    const x = cv.getContext('2d')
    const g = x.createRadialGradient(820, 300, 40, 820, 300, 900); g.addColorStop(0, col.hi); g.addColorStop(.45, col.flood); g.addColorStop(1, '#070606')
    x.fillStyle = g; x.fillRect(0, 0, 1200, 675)
    // a minted coin on the right
    x.save(); x.translate(930, 330); x.rotate(-0.35)
    const cg = x.createLinearGradient(-190, -190, 190, 190); cg.addColorStop(0, '#fff'); cg.addColorStop(.25, col.metal); cg.addColorStop(.7, col.lo); cg.addColorStop(1, col.metal)
    x.fillStyle = cg; x.beginPath(); x.arc(0, 0, 190, 0, Math.PI * 2); x.fill()
    x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 6; x.beginPath(); x.arc(0, 0, 160, 0, Math.PI * 2); x.stroke()
    x.fillStyle = 'rgba(0,0,0,.55)'
    for (const yy of [-44, 0, 44]) { x.beginPath(); x.moveTo(-70 + (yy === 0 ? -14 : 0), yy - 14); x.lineTo(60, yy - 14); x.lineTo(40 + (yy === 0 ? 30 : 0), yy + 14); x.lineTo(-90, yy + 14); x.fill() }
    x.restore()
    try { x.drawImage(flagImg, 1010, 60, 120, 80) } catch {}
    x.fillStyle = '#fff'; x.font = '800 22px Inter'; x.fillText(`SOVEREIGN · IF SOLANA WERE A COUNTRY · ${tag.toUpperCase()}`, 70, 100)
    x.fillStyle = '#fff'; x.font = '150px Anton'; x.fillText(bigText, 64, 280)
    x.font = 'italic 600 38px Fraunces'; wrapText(x, text, 70, 370, 620, 52)
    x.fillStyle = 'rgba(255,255,255,.75)'; x.font = '500 21px Inter'; x.fillText('Sovereign · Data by CoinGecko API · Solana blockchain · World Bank', 70, 625)
    return cv
  }
  async function shareCanvas(cv, name, text) {
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'))
    const file = new File([blob], `${name}.png`, { type: 'image/png' })
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: `${text} ${location.href}` }); return } catch (e) { if (e.name === 'AbortError') return }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.png`; a.click()
    toast('Card saved. Post it with the link!')
  }
  async function shareCard(h) { shareCanvas(await drawCard(h), h.name, h.text) }

  // ---------- passport ----------
  const RPCS = ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com']
  const STABLE_MINTS = { EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC', Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT', '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': 'PYUSD', '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH': 'USDG' }
  async function rpc(method, params) {
    for (const u of RPCS) {
      try {
        const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
        const j = await r.json(); if (j.result !== undefined) return j.result
      } catch {}
    }
    throw new Error('Solana RPC unavailable')
  }
  async function holdings(owner) {
    const lamports = await rpc('getBalance', [owner]).then((r) => r.value).catch(() => 0)
    let stable = 0, tokens = 0
    for (const pid of ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']) {
      const res = await rpc('getTokenAccountsByOwner', [owner, { programId: pid }, { encoding: 'jsonParsed' }]).catch(() => null)
      for (const a of res?.value || []) {
        const info = a.account.data.parsed.info; const amt = Number(info.tokenAmount.uiAmountString || 0)
        if (amt > 0) tokens++
        if (STABLE_MINTS[info.mint]) stable += amt
      }
    }
    return { sol: lamports / 1e9, stable, tokens }
  }
  async function drawPassport(p) {
    await fontsReady()
    const cv = $('#passport-card'), x = cv.getContext('2d'), W = 1200, H = 760
    x.clearRect(0, 0, W, H)
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#2A2117'); g.addColorStop(1, '#0D0B08')
    x.fillStyle = g; x.beginPath(); x.roundRect(0, 0, W, H, 36); x.fill()
    x.strokeStyle = 'rgba(217,165,33,.55)'; x.lineWidth = 3; x.beginPath(); x.roundRect(26, 26, W - 52, H - 52, 24); x.stroke()
    for (let i = 0; i < 14; i++) { x.strokeStyle = 'rgba(255,255,255,.04)'; x.beginPath(); x.arc(W - 160, 160, 40 + i * 26, 0, Math.PI * 2); x.stroke() }
    x.fillStyle = '#D9A521'; x.font = '700 24px Inter'; x.fillText('SOVEREIGN · PASSPORT OF SOLANA', 70, 96)
    x.fillStyle = '#F5EFE3'; x.font = 'italic 600 74px Fraunces'; x.fillText(p ? 'Citizen' : 'Specimen', 70, 190)
    try { x.drawImage(flagImg, W - 250, 120, 180, 120) } catch {}
    const rows = p ? [
      ['Wallet', `${p.owner.slice(0, 6)}…${p.owner.slice(-6)}`],
      ['Holdings', `${p.sol.toFixed(3)} SOL · ${p.stable.toFixed(2)} in dollar coins`],
      [`Worth in ${p.cur.toUpperCase()}`, p.worth],
      ['Tokens held', String(p.tokens)],
      ['Issued', new Date().toUTCString().slice(5, 22) + ' UTC'],
    ] : [['Wallet', '— connect to issue —'], ['Holdings', '—'], ['Worth', '—'], ['Tokens held', '—'], ['Issued', '—']]
    let y = 290
    for (const [k, v] of rows) {
      x.fillStyle = 'rgba(245,239,227,.6)'; x.font = '600 22px Inter'; x.fillText(k.toUpperCase(), 70, y)
      x.fillStyle = '#F5EFE3'; x.font = '700 36px Inter'; x.fillText(v, 70, y + 42); y += 92
    }
    x.fillStyle = 'rgba(245,239,227,.5)'; x.font = '500 20px Inter'
    x.fillText(p ? `Signed by wallet · ${p.sig.slice(0, 28)}…` : 'Free · sign a message, no transaction', 70, H - 60)
    x.textAlign = 'right'; x.fillText('Data by CoinGecko API · Solana mainnet', W - 70, H - 60); x.textAlign = 'left'
  }
  function provider() { return window.phantom?.solana || window.solflare || window.backpack || window.solana || null }
  async function connect() {
    const w = provider()
    if (!w) {
      const url = encodeURIComponent(location.href.split('#')[0] + '#passport')
      if (/Android|iPhone|iPad/i.test(navigator.userAgent)) { location.href = `https://phantom.app/ul/browse/${url}?ref=${encodeURIComponent(location.origin)}`; return }
      toast('Install Phantom, Solflare or Backpack to get a passport'); return
    }
    const btn = $('#connect'); btn.disabled = true; btn.textContent = 'Waiting for your wallet…'
    try {
      const res = await w.connect(); const pk = (res?.publicKey || w.publicKey).toString()
      const msg = `Sovereign: citizen of Solana\nwallet: ${pk}\nissued: ${new Date().toISOString()}\nThis signature costs nothing and moves no funds.`
      const signed = await w.signMessage(new TextEncoder().encode(msg), 'utf8')
      const sigBytes = signed?.signature || signed
      const sig = Array.from(sigBytes instanceof Uint8Array ? sigBytes : new Uint8Array(sigBytes)).map((b) => b.toString(16).padStart(2, '0')).join('')
      btn.textContent = 'Reading your wallet…'
      const h = await holdings(pk)
      const usd = h.sol * (D.market.solUsd || 0) + h.stable
      await drawPassport({ owner: pk, sig, ...h, cur: homeCur, worth: fmtLocal(usd, homeCur) })
      $('#passport-actions').hidden = false
      btn.textContent = 'Passport issued ✓'
    } catch (e) { btn.disabled = false; btn.textContent = 'Connect wallet & sign'; toast(e?.message?.slice(0, 80) || 'Cancelled') }
  }

  // ---------- method ----------
  function method() {
    const items = [
      ['Why a country?', 'Countries and Solana share the same basics: money, savings, interest, money printing, companies and trade. Putting Solana next to real countries makes its numbers easy to understand, even if you have never used crypto.'],
      ['Where Solana\'s numbers come from', 'Digital dollars, interest, money printing and transactions come straight from the Solana blockchain. Prices, projects, trading and new markets come from the CoinGecko API. Everything updates every hour.'],
      ['Where country numbers come from', 'The World Bank. For each country we use the latest year it has published, and show that year next to every comparison.'],
      ['Keep in mind', 'These are side-by-side comparisons, not exact matches. Digital dollars are not a central bank\'s reserves, and staking is not a bank account. They do the same job, so we put them together. Not financial advice.'],
      ['Freshness', `This edition was built on ${D ? new Date(D.updatedAt).toUTCString() : '—'} using ${D ? `${D.calls.coingecko} CoinGecko, ${D.calls.solana} Solana and ${D.calls.worldbank} World Bank calls` : '—'}.${D?.errors?.length ? ` ${D.errors.length} source(s) were unavailable this hour; their last good value is shown.` : ''}`],
      ['Open source', 'All the code is on GitHub. The CoinGecko key stays in GitHub Secrets and never reaches your browser.'],
    ]
    $('#method-body').innerHTML = items.map(([t, b]) => `<div class="m reveal"><b>${t}</b>${b}</div>`).join('')
  }

  function reveal() {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: 0.12 })
    document.querySelectorAll('.reveal').forEach((n) => io.observe(n))
  }

  function pickHome() {
    const region = (navigator.language || 'en-US').split('-')[1]?.toUpperCase()
    const c = D.countries.find((x) => x.iso2 === region)
    return c || D.countries.find((x) => x.iso3 === 'USA')
  }

  async function init() {
    drawPassport(null)
    try { D = await (await fetch(`data.json?t=${Date.now()}`)).json() } catch { $('#updated').textContent = 'The first edition is being printed. Check back in a minute.'; return }
    const home = pickHome()
    homeCur = (home?.currency && (home.currency === 'usd' || D.currencies?.[home.currency])) ? home.currency : 'usd'
    const t = new Date(D.updatedAt)
    $('#updated').textContent = `Live · edition of ${t.toUTCString().slice(5, 22)} UTC`
    facts(); bulletin(); headlines()
    plaque()
    S.data = D; S.faces = ORDER.map((k) => ({ key: k, title: CH[k].title, value: CH[k].fmt(D.solvania[k]), metal: COL[k].metal, num: CH[k].num }))
    dispatchEvent(new Event('solv:data'))
    const sel = $('#country')
    D.countries.filter((c) => VS.some((r) => c[r.k])).sort((a, b) => a.name.localeCompare(b.name)).forEach((c) => sel.appendChild(new Option(c.name, c.iso3)))
    sel.value = home?.iso3 || 'USA'; sel.onchange = versus; versus()
    $('#share-versus').onclick = () => { const v = versus.last; if (v) shareCard({ tag: 'vs ' + v.c.name, big: `${v.wins}–${v.total - v.wins}`, text: `If Solana were a country, it would beat ${v.c.name} on ${v.wins} of ${v.total} national numbers.`, name: 'sovereign-vs-' + v.c.iso3.toLowerCase() }) }
    moves(); weekly(); embeds(); moneyBoard(); method(); reveal()
    $('#connect').onclick = connect
    $('#share-passport').onclick = () => shareCanvas($('#passport-card'), 'sovereign-passport', 'I just got my Solana passport.')
  }
  init()
})()
