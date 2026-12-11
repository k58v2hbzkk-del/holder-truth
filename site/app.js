/* Solvania · front end. Reads data.json (built hourly by GitHub Actions) and renders the report. */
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

  // share of countries for which a value is below / above Solvania
  const shareBelow = (key) => {
    const me = D.solvania[key]; const list = D.countries.filter((c) => c[key]).map((c) => c[key].v)
    if (me == null || !list.length) return null
    return { below: (list.filter((v) => v < me).length / list.length) * 100, above: (list.filter((v) => v > me).length / list.length) * 100, n: list.length }
  }

  const CH = {
    reserves: {
      id: 'treasury', num: '02', title: 'The Treasury', fmt: (v) => money(v, 1), label: 'in US dollars held on Solana',
      text: () => {
        const s = (D.chain.stables || []).slice().sort((a, b) => b.amount - a.amount)
        return `Countries keep foreign reserves, mostly dollars, to back their money. Solvania's reserves are the dollar stablecoins that live on its chain. Every dollar here is counted straight from the Solana ledger, token by token.`
          + `<div class="pills">${s.map((x) => `<span class="pill">${x.sym}<span>${money(x.amount)}</span></span>`).join('')}</div>`
      },
      src: 'Solana mainnet RPC <code>getTokenSupply</code> for each stablecoin mint · World Bank <code>FI.RES.TOTL.CD</code> (total reserves incl. gold, latest year)',
      fmtCountry: (v) => money(v, 1), ladder: 'Foreign reserves',
    },
    deposit: {
      id: 'centralbank', num: '03', title: 'The Central Bank', fmt: (v) => pct(v, 2), label: 'a year, paid to anyone who stakes SOL',
      text: () => `Solvania has no central bank and no president. ${big(D.chain.validators)} validators keep the books, and the protocol pays interest to everyone who stakes with them. We compare that with what banks pay savers in each country. ${D.chain.inflationPct != null && D.chain.stakingYieldPct != null ? `After Solvania's own inflation, stakers keep about <b>${pct(D.chain.stakingYieldPct - D.chain.inflationPct, 2)}</b> of real growth a year.` : ''}`
        + `<div class="pills"><span class="pill">Staked<span>${pct((D.chain.stakedRatio || 0) * 100, 1)} of all SOL</span></span><span class="pill">Validators<span>${big(D.chain.validators)}</span></span><span class="pill">Epoch<span>${D.chain.epoch?.epoch ?? '—'}</span></span></div>`,
      src: 'Solana mainnet RPC <code>getInflationRate</code> (validator share) ÷ staked share (<code>getVoteAccounts</code> / <code>getSupply</code>), before validator commission · World Bank <code>FR.INR.DPST</code> (deposit interest rate)',
      fmtCountry: (v) => pct(v, 2), ladder: 'Interest paid on savings',
    },
    inflation: {
      id: 'mint', num: '04', title: 'The Mint', fmt: (v) => pct(v, 2), label: 'new SOL created this year',
      text: () => {
        const sb = shareBelow('inflation')
        return `Every country prints money. Solvania prints new SOL on a fixed schedule that shrinks every year, and pays it to stakers. ${sb ? `That's lower than consumer-price inflation in <b>${pct(sb.above, 0)}</b> of the ${sb.n} countries with data.` : ''} One honest caveat: this is new supply, not the price of bread, so read it as "how fast the money printer runs".`
      },
      src: 'Solana mainnet RPC <code>getInflationRate</code> (total) · World Bank <code>FP.CPI.TOTL.ZG</code> (consumer price inflation, latest year)',
      fmtCountry: (v) => pct(v, 1), ladder: 'Inflation, highest first',
    },
    stockcap: {
      id: 'exchange', num: '05', title: 'The Stock Exchange', fmt: (v) => money(v, 1), label: 'the value of every token listed in Solvania',
      text: () => {
        const e = D.market.ecosystem || {}
        const ind = (D.market.industries || []).slice(0, 6)
        return `If Solana's tokens were companies, this is what its stock exchange would be worth: ${big(e.tokens)} listed tokens tracked by CoinGecko. Its biggest industries right now:`
          + `<div class="pills">${ind.map((i) => `<span class="pill">${esc(i.name)}<span>${money(i.mcap)} · <b class="${i.change24h >= 0 ? 'up' : 'down'}">${signed(i.change24h)}</b></span></span>`).join('')}</div>`
      },
      src: 'CoinGecko API <code>/coins/markets?category=solana-ecosystem</code> and <code>/coins/categories</code> · World Bank <code>CM.MKT.LCAP.CD</code> (market cap of listed domestic companies)',
      fmtCountry: (v) => money(v, 1), ladder: 'Stock market value',
    },
    stocktraded: {
      id: 'streets', num: '06', title: 'The Streets', fmt: (v) => money(v, 1), label: 'traded on Solvania’s exchanges in a year, at today’s pace',
      text: () => {
        const t = D.market.trade || {}, b = D.market.births
        return `Busy streets mean a busy economy. In the last 24 hours ${money(t.volume24h)} changed hands across Solana's ${t.pools || ''} busiest trading pools. Compare that pace with how much stock each country's exchanges trade in a whole year.`
          + `<div class="pills"><span class="pill">Transactions a day<span>${big(D.chain.txPerDay)}</span></span><span class="pill">Per second<span>${D.chain.tps ? Math.round(D.chain.tps).toLocaleString() : '—'}</span></span>${b?.perDay ? `<span class="pill">New businesses a day<span>${big(b.perDay)} trading pools</span></span>` : ''}</div>`
      },
      src: 'CoinGecko API <code>/onchain/networks/solana/pools</code> (top pools by 24h volume, × 365) and <code>/onchain/networks/solana/new_pools</code> · Solana RPC <code>getRecentPerformanceSamples</code> (non-vote transactions) · World Bank <code>CM.MKT.TRAD.CD</code>',
      fmtCountry: (v) => money(v, 1), ladder: 'Value traded per year',
    },
  }

  function ladder(key) {
    const r = D.ranks[key]; if (!r) return ''
    const max = Math.max(...r.window.map((x) => x.v))
    const start = r.rank - r.window.findIndex((x) => x.iso3 === 'SOL')
    return `<div class="ladder"><h4>${CH[key].ladder} · where Solvania sits</h4>${r.window.map((x, i) => `
      <div class="rung ${x.iso3 === 'SOL' ? 'me' : ''}"><div class="r">${start + i}</div>
      <div class="bar"><i style="width:${Math.max(4, (x.v / max) * 100)}%"></i><span>${x.iso3 === 'SOL' ? '🏳 Solvania' : esc(x.name)}</span></div>
      <div class="v">${CH[key].fmtCountry(x.v)}</div></div>`).join('')}</div>`
  }

  function chapter(key) {
    const c = CH[key], r = D.ranks[key], v = D.solvania[key]
    const sec = document.getElementById(c.id)
    if (v == null) { sec.innerHTML = ''; return }
    const rankText = r ? (key === 'inflation' ? `Inflation rank <b>${ord(r.rank)}</b> of ${r.of}` : `Ranks <b>${ord(r.rank)}</b> of ${r.of} countries`) : ''
    sec.innerHTML = `<div class="sec-head"><span class="num">${c.num}</span><h2>${c.title}</h2></div>
      <div class="grid reveal"><div>
        <div class="stat">${c.fmt(v)}</div><div class="stat-label">${c.label}</div>
        ${r ? `<div class="rankline">${rankText}</div>` : ''}
        ${r && r.above && r.below ? `<p>Between <b>${esc(r.above.name)}</b> (${c.fmtCountry(r.above.v)}) and <b>${esc(r.below.name)}</b> (${c.fmtCountry(r.below.v)}).</p>` : ''}
        <p>${c.text()}</p>
        <div class="src">Source: ${c.src}</div>
      </div>${ladder(key)}</div>`
  }

  function headlines() {
    const out = []
    const r = D.ranks
    if (r.reserves) out.push({ tag: 'Treasury', big: money(D.solvania.reserves), sub: `rank ${ord(r.reserves.rank)}`, text: `If Solvania were a country, its dollar reserves would rank ${ord(r.reserves.rank)} of ${r.reserves.of}${r.reserves.below ? `, ahead of ${r.reserves.below.name}` : ''}.` })
    const dep = shareBelow('deposit')
    if (dep) out.push({ tag: 'Central bank', big: pct(D.solvania.deposit, 2), sub: 'a year', text: `Solvania pays savers more than banks do in ${pct(dep.below, 0)} of the ${dep.n} countries with data.` })
    if (r.stockcap) out.push({ tag: 'Stock exchange', big: money(D.solvania.stockcap), sub: `rank ${ord(r.stockcap.rank)}`, text: `Solvania's stock market would rank ${ord(r.stockcap.rank)} on earth${r.stockcap.below ? `, bigger than ${r.stockcap.below.name}'s` : ''}.` })
    const inf = shareBelow('inflation')
    if (inf) out.push({ tag: 'The mint', big: pct(D.solvania.inflation, 2), sub: 'new money a year', text: `Solvania's money printer runs slower than inflation in ${pct(inf.above, 0)} of countries.` })
    const box = $('#headlines'); box.innerHTML = ''
    out.forEach((h) => {
      const c = el('div', 'hl reveal', `<div class="tag">${h.tag}</div><div class="big">${h.big} <small>${h.sub}</small></div><p>${esc(h.text)}</p>`)
      const b = el('button', 'btn btn-line share', 'Share card')
      b.onclick = () => shareCard({ tag: h.tag, big: h.big, text: h.text, name: `solvania-${h.tag.toLowerCase().replace(/\s+/g, '-')}` })
      c.appendChild(b); box.appendChild(c)
    })
  }

  function bulletin() {
    const b = D.market.births, t = new Date(D.updatedAt)
    const hh = t.toUTCString().slice(17, 22)
    $('#bulletin').innerHTML = `At ${hh} UTC, Solvania's treasury holds <b>${money(D.solvania.reserves)}</b> in dollars, its validators pay <b>${pct(D.solvania.deposit, 2)}</b> a year to savers, `
      + `its people made <b>${big(D.chain.txPerDay)}</b> transactions in the last day${b?.perDay ? ` and <b>${big(b.perDay)}</b> new trading pools opened for business` : ''}. `
      + `One SOL costs <b>${localPrice(homeCur)}</b>${D.market.solChange24h != null ? `, <span class="${D.market.solChange24h >= 0 ? 'up' : 'down'}">${signed(D.market.solChange24h)}</span> on the day` : ''}.`
  }

  function facts() {
    const c = D.chain
    const rows = [
      ['Founded', '16 March 2020'], ['Currency', `SOL · ${localPrice(homeCur)}`], ['Head of state', 'None'],
      ['Book-keepers', `${big(c.validators)} validators`], ['Central bank rate', pct(c.stakingYieldPct, 2)], ['Money printing', `${pct(c.inflationPct, 2)} a year`],
      ['Dollar reserves', money(c.dollarReserves)], ['Transactions a day', big(c.txPerDay)], ['Share of the crypto world', pct(D.market.solShareOfCrypto, 1)],
    ]
    $('#facts').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('') + `<div class="note">Read live from the Solana chain and the CoinGecko API.</div>`
  }

  // ---------- versus ----------
  const VS = [
    { k: 'reserves', label: 'Dollar reserves', note: 'stablecoins vs foreign reserves', better: 'hi' },
    { k: 'deposit', label: 'Interest for savers', note: 'staking vs bank deposits', better: 'hi' },
    { k: 'inflation', label: 'Inflation', note: 'new SOL vs consumer prices', better: 'lo' },
    { k: 'stockcap', label: 'Stock market', note: 'tokens vs listed companies', better: 'hi' },
    { k: 'stocktraded', label: 'Trading in a year', note: 'on-chain vs stock exchange', better: 'hi' },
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
    if (c.gdp) ctx.push(`${c.name}'s whole economy (GDP) is ${money(c.gdp.v)}; Solvania's dollar reserves equal ${pct((D.solvania.reserves / c.gdp.v) * 100, 1)} of it.`)
    const cur = c.currency && D.currencies?.[c.currency]
    if (cur) ctx.push(`This year a dollar got ${cur.dollarChange1y >= 0 ? `${pct(cur.dollarChange1y)} more expensive` : `${pct(-cur.dollarChange1y)} cheaper`} in ${c.currency.toUpperCase()}, and SOL moved ${signed(cur.solChange1y)} in ${c.currency.toUpperCase()}.`)
    $('#versus-body').innerHTML = `<div class="vs"><div class="vs-head"><div></div><div>🏳 Solvania</div><div>${esc(c.name)}</div></div>${rows.join('')}
      <div class="vs-sum">Solvania beats ${esc(c.name)} on <b>${wins} of ${total}</b>. ${ctx.map(esc).join(' ')}</div></div>`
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
  async function drawCard({ tag, big: bigText, text }) {
    await fontsReady()
    const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 675
    const x = cv.getContext('2d')
    x.fillStyle = '#F5EFE3'; x.fillRect(0, 0, 1200, 675)
    x.fillStyle = '#0F5C45'; x.fillRect(0, 0, 1200, 14); x.fillStyle = '#D9A521'; x.fillRect(0, 661, 1200, 14)
    try { x.drawImage(flagImg, 1010, 60, 120, 80) } catch {}
    x.fillStyle = '#0F5C45'; x.font = '700 22px Inter'; x.fillText(`THE REPUBLIC OF SOLVANIA · ${tag.toUpperCase()}`, 70, 100)
    x.fillStyle = '#15120E'; x.font = '800 150px Fraunces'; x.fillText(bigText, 64, 280)
    x.font = '600 42px Fraunces'; wrapText(x, text, 70, 370, 1060, 56)
    x.fillStyle = '#8C8475'; x.font = '500 22px Inter'; x.fillText('Solana, measured like a nation · Data by CoinGecko API · Solana mainnet · World Bank', 70, 620)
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
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0F5C45'); g.addColorStop(1, '#0A3F30')
    x.fillStyle = g; x.beginPath(); x.roundRect(0, 0, W, H, 36); x.fill()
    x.strokeStyle = 'rgba(217,165,33,.55)'; x.lineWidth = 3; x.beginPath(); x.roundRect(26, 26, W - 52, H - 52, 24); x.stroke()
    for (let i = 0; i < 14; i++) { x.strokeStyle = 'rgba(255,255,255,.04)'; x.beginPath(); x.arc(W - 160, 160, 40 + i * 26, 0, Math.PI * 2); x.stroke() }
    x.fillStyle = '#D9A521'; x.font = '700 24px Inter'; x.fillText('REPUBLIC OF SOLVANIA · PASSPORT', 70, 96)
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
      const msg = `Solvania citizenship\nwallet: ${pk}\nissued: ${new Date().toISOString()}\nThis signature costs nothing and moves no funds.`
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
      ['Why treat Solana like a country?', 'Because it already has the parts: its own money (SOL), dollar reserves (stablecoins), interest (staking), a money printer (inflation), companies (tokens) and markets (DEX pools). Economists have measured countries this way for decades. We use the same yardsticks so the numbers mean something to everyone.'],
      ['Where the Solana numbers come from', 'Treasury, interest, inflation, supply, validators and transactions are read directly from Solana mainnet with RPC calls every hour. Prices, the token stock market, industries, trading volume and new pools come from the CoinGecko API (including its on-chain DEX data for Solana).'],
      ['Where the country numbers come from', 'The World Bank Open Data API: total reserves, deposit interest rates, consumer price inflation, stock market value and stocks traded. For each country we use the most recent year it has published, which is shown next to every comparison.'],
      ['What these comparisons are not', 'A stablecoin is not a central bank reserve, staking is not a bank account and token supply growth is not consumer inflation. They play the same role in Solvania\'s economy, which is why we line them up, but read them as a mirror, not a like-for-like audit. Nothing here is financial advice.'],
      ['Freshness', `This edition was built on ${D ? new Date(D.updatedAt).toUTCString() : '—'} using ${D ? `${D.calls.coingecko} CoinGecko, ${D.calls.solana} Solana and ${D.calls.worldbank} World Bank calls` : '—'}.${D?.errors?.length ? ` ${D.errors.length} source(s) were unavailable this hour; their last good value is shown.` : ''}`],
      ['Open source', 'The full pipeline and site are on GitHub. The CoinGecko key lives only in GitHub Secrets and never reaches your browser.'],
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
    $('#updated').textContent = `Edition of ${t.toUTCString().slice(5, 22)} UTC · refreshed hourly`
    $('#edition').textContent = t.toISOString().slice(0, 13).replace('T', ' · ') + 'h'
    facts(); bulletin(); headlines()
    Object.keys(CH).forEach(chapter)
    const sel = $('#country')
    D.countries.filter((c) => VS.some((r) => c[r.k])).sort((a, b) => a.name.localeCompare(b.name)).forEach((c) => sel.appendChild(new Option(c.name, c.iso3)))
    sel.value = home?.iso3 || 'USA'; sel.onchange = versus; versus()
    $('#share-versus').onclick = () => { const v = versus.last; if (v) shareCard({ tag: 'vs ' + v.c.name, big: `${v.wins}–${v.total - v.wins}`, text: `Solvania vs ${v.c.name}: Solana beats ${v.c.name} on ${v.wins} of ${v.total} national numbers.`, name: 'solvania-vs-' + v.c.iso3.toLowerCase() }) }
    moneyBoard(); method(); reveal()
    $('#connect').onclick = connect
    $('#share-passport').onclick = () => shareCanvas($('#passport-card'), 'solvania-passport', 'I just got my Solvania passport.')
  }
  init()
})()
