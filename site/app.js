// Holder Truth · front end. Reads data.json (built hourly from the CoinGecko API) and draws the page.
(() => {
  const $ = (s, r = document) => r.querySelector(s)
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const sg = (v, d = 1) => (v == null ? '—' : v >= 1000 ? `${Math.round(v / 100 + 1)}x` : `${v > 0 ? '+' : ''}${Number(v).toFixed(Math.abs(v) >= 100 ? 0 : d)}%`)
  const cls = (v) => (v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : 'flatc')
  const big = (n) => n == null ? '—' : n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n))
  const money = (n) => n == null ? '—' : n >= 1 ? `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : `$${Number(n).toPrecision(3)}`
  const ago = (t) => { const m = Math.round((Date.now() - Date.parse(t)) / 60000); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago` }
  const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`
  const toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2200) }
  const copy = async (t, msg) => { try { await navigator.clipboard.writeText(t); toast(msg) } catch { toast('Copy failed') } }
  const logo = (t) => `<span class="logo">${t.image ? `<img src="${esc(t.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${esc((t.symbol || '?').slice(0, 2))}</span>`

  const SIG = {
    spike: { name: 'Holder spike', say: (t) => `Holders are ${sg(t.holders7)} this week, but most of them arrived on a single day. That often means an airdrop or bot wallets, not real buyers.` },
    leaving: { name: 'Leaving while it pumps', say: (t) => `Price is ${sg(t.price7)} this week, but holders are ${sg(t.holders7)}. People are walking out while it goes up.` },
    flat: { name: 'Price up, people flat', say: (t) => `Price ran ${sg(t.price7)} this week. Holders only moved ${sg(t.holders7)}. The price is moving without new people.` },
    quiet: { name: 'Quiet buying', say: (t) => `Holders are ${sg(t.holders7)} this week while the price moved ${sg(t.price7)}. People are coming in before the chart shows it.` },
    growth: { name: 'Real growth', say: (t) => `Price ${sg(t.price7)} and holders ${sg(t.holders7)}. More people are actually showing up.` },
    fading: { name: 'Fading', say: (t) => `Price ${sg(t.price7)} and holders ${sg(t.holders7)}. Both going down.` },
    steady: { name: 'Steady', say: (t) => `Price ${sg(t.price7)}, holders ${sg(t.holders7)}. Nothing unusual this week.` },
    unknown: { name: 'Not enough data', say: () => 'Not enough history yet to tell a story.' },
  }
  const ORDER = ['leaving', 'flat', 'quiet', 'growth', 'spike', 'fading', 'steady']
  const KIND = { whale: 'Whale sold', early: 'Early buyer sold', bought: 'Whale bought', moved: 'Moved, not sold', received: 'Received, not bought' }
  const isWallet = (e) => !!KIND[e.kind]
  let wfilter = 'out'
  let D = null, filter = 'all'

  // ---------- sparkline / chart ----------
  function path(series, w, h, pad) {
    if (!series || series.length < 2) return ''
    const xs = series.map((p) => p[0]), ys = series.map((p) => p[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    const sx = (x) => pad + ((x - x0) / (x1 - x0 || 1)) * (w - pad * 2), sy = (y) => h - pad - ((y - y0) / (y1 - y0 || 1)) * (h - pad * 2)
    return series.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join('')
  }
  const spark = (t, h = 46) => `<svg class="spark" viewBox="0 0 240 ${h}" preserveAspectRatio="none"><path d="${path(t.seriesPrice, 240, h, 3)}" fill="none" stroke="#F3ECDF" stroke-opacity=".55" stroke-width="1.6" vector-effect="non-scaling-stroke"/><path d="${path(t.seriesHolders, 240, h, 3)}" fill="none" stroke="#E8B84A" stroke-width="2.2" vector-effect="non-scaling-stroke"/></svg>`

  function chart(t) {
    const W = 900, H = 340, P = 46
    const P1 = t.seriesPrice || [], H1 = t.seriesHolders || []
    const all = [...P1, ...H1].map((p) => p[0]); if (all.length < 2) return '<p class="fine">No chart history yet.</p>'
    const x0 = Math.min(...all), x1 = Math.max(...all)
    const sx = (x) => P + ((x - x0) / (x1 - x0 || 1)) * (W - P * 2)
    const line = (s) => { const ys = s.map((p) => p[1]), a = Math.min(...ys), b = Math.max(...ys); return { a, b, d: s.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${(H - P - ((p[1] - a) / (b - a || 1)) * (H - P * 2)).toFixed(1)}`).join('') } }
    const lp = line(P1), lh = line(H1)
    const wk = sx(Date.now() / 1000 - 7 * 86400)
    const grid = [0, 1, 2, 3].map((i) => { const y = P + (i * (H - P * 2)) / 3; return `<line x1="${P}" x2="${W - P}" y1="${y}" y2="${y}" stroke="rgba(243,236,223,.07)"/>` }).join('')
    const d0 = new Date(x0 * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Price and holders over 30 days">${grid}
      <rect x="${wk}" y="${P - 10}" width="${W - P - wk}" height="${H - P * 2 + 20}" fill="rgba(232,184,74,.06)" rx="10"/>
      <text x="${wk + 10}" y="${P + 4}" fill="#9A9183" font-size="12" font-family="Inter">last 7 days</text>
      <path d="${lp.d}" fill="none" stroke="#F3ECDF" stroke-opacity=".7" stroke-width="2"/>
      <path d="${lh.d}" fill="none" stroke="#E8B84A" stroke-width="3"/>
      <text x="${P}" y="${H - 14}" fill="#9A9183" font-size="12" font-family="Inter">${d0}</text><text x="${W - P}" y="${H - 14}" fill="#9A9183" font-size="12" font-family="Inter" text-anchor="end">now</text>
      <text x="${P}" y="24" fill="#F3ECDF" fill-opacity=".8" font-size="13" font-family="Inter">— price ${money(lp.b)} high · ${money(lp.a)} low</text>
      <text x="${W - P}" y="24" fill="#E8B84A" font-size="13" font-family="Inter" text-anchor="end">— holders ${big(lh.b)} high · ${big(lh.a)} low</text></svg>`
  }

  // ---------- hero skyline ----------
  function skyline() {
    const el = $('#skyline'), tip = $('#tip')
    const ts = D.tokens.filter((t) => t.price7 != null && t.holders7 != null)
    const n = Math.min(ts.length, innerWidth < 700 ? 24 : 48)
    const pick = [...ts].sort((a, b) => Math.abs(b.gap ?? 0) - Math.abs(a.gap ?? 0)).slice(0, n).sort((a, b) => b.price7 - a.price7)
    // valley shape: biggest movers at the edges, quiet ones in the middle under the title
    const row = new Array(pick.length); let l = 0, r = pick.length - 1
    pick.forEach((t, i) => { if (i % 2 === 0) row[l++] = t; else row[r--] = t })
    const hgt = (p) => Math.max(6, Math.min(100, 18 + Math.sign(p) * Math.log10(1 + Math.abs(p)) * 30))
    el.innerHTML = row.map((t, i) => {
      const up = t.holders7 >= 0, g = Math.min(1, Math.abs(t.holders7) / 8)
      return `<div class="bar" data-a="${t.address}" style="--h:${hgt(t.price7)}%;--d:${(Math.abs(i - row.length / 2) * 22)}ms;--glow:${up ? '#E8B84A' : '#E07A5F'};--g:${g.toFixed(2)}"></div>`
    }).join('')
    const show = (bar, x) => {
      const t = D.tokens.find((k) => k.address === bar.dataset.a); if (!t) return
      el.querySelectorAll('.bar.on').forEach((b) => b.classList.remove('on')); bar.classList.add('on')
      const hb = $('#hero').getBoundingClientRect(), bb = bar.getBoundingClientRect()
      tip.innerHTML = `<b>$${esc(t.symbol)}</b>price <span class="${cls(t.price7)}">${sg(t.price7)}</span> · holders <span class="${cls(t.holders7)}">${sg(t.holders7)}</span><br><span class="flatc">${SIG[t.signal].name}</span>`
      tip.hidden = false
      tip.style.left = `${Math.min(Math.max(bb.left + bb.width / 2 - hb.left, 110), hb.width - 110)}px`; tip.style.top = `${bb.top - hb.top - 8}px`
    }
    el.onpointermove = (e) => { const b = e.target.closest('.bar'); if (b) show(b) }
    el.onpointerleave = () => { tip.hidden = true; el.querySelectorAll('.bar.on').forEach((b) => b.classList.remove('on')) }
    el.onclick = (e) => { const b = e.target.closest('.bar'); if (b) open(b.dataset.a) }
  }

  // ---------- bulletin ----------
  function bulletin() {
    const m = D.market
    const stale = Date.now() - Date.parse(D.updatedAt) > 3 * 3600e3
    $('#updated').textContent = stale ? `Last update ${ago(D.updatedAt)} · next one is late` : `Live · updated ${ago(D.updatedAt)} · ${m.scored} tokens`
    $('#headline').innerHTML = m.pumping
      ? `<b>${m.pumpingWithoutPeople} of ${m.pumping}</b> Solana tokens that pumped this week lost holders while doing it.`
      : `No token pumped 10% this week. Here's where people moved instead.`
    $('#stats').innerHTML = `
      <div class="cell stat wide bite"><span class="chip"><i>↗</i></span><div class="n">${m.pumping}<small>of ${m.scored}</small></div><div class="l">tokens went up 10% or more in 7 days</div></div>
      <div class="cell stat"><div class="n down">${m.leaving}</div><div class="l">pumping while people leave</div></div>
      <div class="cell stat"><div class="n up">${m.quiet}</div><div class="l">quiet buying: people in, price asleep</div></div>
      <div class="cell stat"><div class="n">${m.growth}</div><div class="l">real growth: price and people both up</div></div>
      <div class="cell stat"><div class="n down">${m.whaleSells24 ?? 0}</div><div class="l">big wallets sold in the last 24h${m.earlySells24 ? `, plus ${m.earlySells24} early buyers` : ''}</div></div>
      <div class="cell stat wide"><div class="n ${cls(m.medianHolders7)}">${sg(m.medianHolders7)}</div><div class="l">holders for the typical token this week, while its price moved ${sg(m.medianPrice7)}</div></div>`
  }

  // ---------- board ----------
  function board() {
    const counts = Object.fromEntries(ORDER.map((s) => [s, D.tokens.filter((t) => t.signal === s).length]))
    $('#filters').innerHTML = [['all', 'All', D.tokens.length], ...ORDER.filter((s) => counts[s]).map((s) => [s, SIG[s].name, counts[s]])]
      .map(([k, n, c]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${n}<span class="c">${c}</span></button>`).join('')
    $('#filters').onclick = (e) => { const b = e.target.closest('button'); if (b) { filter = b.dataset.f; board() } }
    const rank = (t) => (ORDER.indexOf(t.signal) + 1 || 9) * 1e4 - Math.abs(t.gap ?? 0)
    const list = D.tokens.filter((t) => filter === 'all' || t.signal === filter).sort((a, b) => rank(a) - rank(b))
    $('#cards').innerHTML = list.map((t, i) => {
      const feature = i === 0 && t.signal !== 'steady' && t.signal !== 'unknown'
      return `<div class="cell tok bite ${feature ? 'feature' : ''}" data-a="${t.address}"><span class="chip"><i>↗</i></span>
        <div class="t-top">${logo(t)}<div><div class="t-sym">$${esc(t.symbol)}</div><div class="t-name">${esc(t.name)}</div></div></div>
        <span class="tag ${t.signal}">${SIG[t.signal].name}</span>
        ${feature ? `<p class="say">${esc(SIG[t.signal].say(t))}</p>` : ''}
        <div class="nums"><div>Price 7d<b class="${cls(t.price7)}">${sg(t.price7)}</b></div><div>Holders 7d<b class="${cls(t.holders7)}">${sg(t.holders7)}</b></div></div>
        ${wl(t)}
        ${spark(t, feature ? 150 : 46)}
        ${feature ? '<div class="legend"><span><i></i>price</span><span><i class="h"></i>holders</span></div>' : ''}
      </div>`
    }).join('') || '<p class="note">Nothing here this hour.</p>'
    $('#cards').onclick = (e) => { const c = e.target.closest('.tok'); if (c) open(c.dataset.a) }
  }

  function wl(t) {
    const m = t.moves24 || {}, parts = []
    if (m.sold) parts.push(`<b>${m.sold} whale${m.sold > 1 ? 's' : ''} sold</b>`)
    if (m.early) parts.push(`<b>${m.early} early buyer${m.early > 1 ? 's' : ''} out</b>`)
    if (m.bought) parts.push(`<b class="g">${m.bought} whale${m.bought > 1 ? 's' : ''} bought</b>`)
    return parts.length ? `<p class="wl">Last 24h: ${parts.join(' · ')}</p>` : ''
  }
  const fmtUsd = (v) => v == null ? '' : `$${big(v)}`
  function moveCard(e, compact) {
    const t = D.tokens.find((k) => k.address === e.address) || e
    return `<div class="cell mv ${e.kind}" data-a="${e.address}">
      <div class="t-top">${logo(t)}<div><div class="t-sym">$${esc(e.symbol)}</div><span class="tag ${e.kind}">${KIND[e.kind]}</span></div>${e.usd ? `<span class="amt ${e.side === 'out' ? 'down' : 'up'}">${e.side === 'out' ? '−' : '+'}${fmtUsd(e.usd)}</span>` : ''}</div>
      <p class="txt">${esc(e.text)}</p>
      <div class="meta"><span>${ago(e.t)}</span><a href="https://solscan.io/account/${esc(e.wallet)}" target="_blank" rel="noopener">wallet ${short(e.wallet)}</a>${e.tx ? `<a href="https://solscan.io/tx/${esc(e.tx)}" target="_blank" rel="noopener">see the trade ↗</a>` : '<span>no trade found on the main pool</span>'}${e.since && !compact ? `<span>in the top 40 since ${new Date(e.since).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>` : ''}</div>
    </div>`
  }
  function whales() {
    const ev = (D.events || []).filter(isWallet)
    const F = [['out', 'Selling', (e) => e.kind === 'whale' || e.kind === 'early'], ['early', 'Early buyers', (e) => e.kind === 'early'], ['bought', 'Buying', (e) => e.kind === 'bought'], ['moved', 'Transfers', (e) => e.kind === 'moved' || e.kind === 'received']]
    $('#w-filters').innerHTML = F.map(([k, n, f]) => `<button data-f="${k}" class="${wfilter === k ? 'on' : ''}">${n}<span class="c">${ev.filter(f).length}</span></button>`).join('')
    $('#w-filters').onclick = (e) => { const b = e.target.closest('button'); if (b) { wfilter = b.dataset.f; whales() } }
    const list = ev.filter(F.find((f) => f[0] === wfilter)[2]).slice(0, 24)
    $('#moves').innerHTML = list.length ? list.map((e) => moveCard(e)).join('')
      : `<div class="waiting">${D.market.firstSnapshot ? `<b>Watching started.</b> We just took the first snapshot of the ${D.market.watching} tokens' biggest wallets. Moves show up here from the next hourly update.` : `<b>Nothing here in the last updates.</b> Big wallets on these tokens held still. That's a signal too.`}</div>`
    $('#moves').onclick = (e) => { if (e.target.closest('a')) return; const c = e.target.closest('.mv'); if (c) open(c.dataset.a) }
  }

  // ---------- detail sheet ----------
  function open(address) {
    const t = D.tokens.find((k) => k.address === address); if (!t) return
    const auth = [t.mintAuthority && t.mintAuthority !== 'no' ? 'can still mint more' : null, t.freezeAuthority && t.freezeAuthority !== 'no' ? 'can freeze wallets' : null].filter(Boolean)
    $('#s-body').innerHTML = `
      <div class="s-head">${logo(t)}<div><h3>$${esc(t.symbol)}</h3><div class="t-name" style="max-width:none">${esc(t.name)} · ${money(t.price)}</div></div></div>
      <span class="tag ${t.signal}">${SIG[t.signal].name}</span>
      <p class="s-say">${esc(SIG[t.signal].say(t))}</p>
      ${t.signal === 'leaving' ? '<p class="flag">Some holders always take profit when the price runs. Check the big wallets below: if whales and early buyers are the ones leaving, that matters more than the count.</p>' : ''}
      ${t.top10 >= 70 ? `<p class="flag">The 10 biggest wallets own ${t.top10}% of this token. A few people can move the price.</p>` : ''}
      ${chart(t)}
      <div class="s-grid">
        <div class="cell"><span>Price 7d</span><b class="${cls(t.price7)}">${sg(t.price7)}</b></div>
        <div class="cell"><span>Holders 7d</span><b class="${cls(t.holders7)}">${sg(t.holders7)}</b></div>
        <div class="cell"><span>Holders now</span><b>${big(t.holders)}</b></div>
        <div class="cell"><span>Price 30d</span><b class="${cls(t.price30)}">${sg(t.price30)}</b></div>
      </div>
      <h4 class="s-sub">Who holds it</h4>
      <div class="s-grid" style="margin-top:0">
        <div class="cell"><span>Top 10 wallets · CoinGecko</span><b>${t.top10 != null ? t.top10 + '%' : '—'}</b></div>
        <div class="cell"><span>Top 10 accounts · Solana</span><b>${t.chainTop10 != null ? t.chainTop10 + '%' : 'checking'}</b></div>
        <div class="cell"><span>Big holders selling</span><b>${t.topSellers != null ? `${t.topSellers} of ${t.topHolders?.length || 10}` : '—'}</b></div>
        <div class="cell"><span>Token rules</span><b style="font-size:15px">${auth.length ? `<span class="down">${auth.join(', ')}</span>` : 'Locked'}</b></div>
      </div>
      <h4 class="s-sub">Big wallet moves</h4>
      ${(t.moves || []).length ? `<div class="moves">${t.moves.slice(0, 6).map((e) => moveCard(e, true)).join('')}</div>` : '<p class="fine">No big wallet moves on this token in the last 7 days.</p>'}
      ${t.topHolders?.length ? `<h4 class="s-sub">Top 10 wallets</h4><table class="holders"><tr><th>#</th><th>Wallet</th><th class="r">Owns</th><th class="r">Last hour</th><th class="r hide-m">Bought at</th><th class="r hide-m">Buys / sells</th><th class="r hide-m">In profit</th></tr>
        ${t.topHolders.map((h, i) => `<tr><td>${i + 1}</td><td class="mono"><a href="https://solscan.io/account/${esc(h.address)}" target="_blank" rel="noopener">${esc(h.label || short(h.address))}</a></td><td class="r">${h.pct}%</td><td class="r ${cls(h.change)}">${h.change == null ? (h.label ? '—' : 'new') : h.change === 0 ? 'held' : sg(h.change, 0)}</td><td class="r hide-m">${h.avgBuy ? money(h.avgBuy) : '—'}${h.avgBuy && t.price ? ` <span class="flatc">(${(t.price / h.avgBuy).toFixed(1)}x)</span>` : ''}</td><td class="r hide-m">${h.buys ?? '—'} / <span class="${h.sells ? 'down' : ''}">${h.sells ?? '—'}</span></td><td class="r hide-m ${cls(h.upnl)}">${sg(h.upnl, 0)}</td></tr>`).join('')}</table>` : ''}
      <div class="row">
        <button class="btn small gold" id="s-share">Share this</button>
        <button class="btn small" id="s-badge">Copy badge</button>
        <a class="btn small ghost" href="https://www.geckoterminal.com/solana/tokens/${t.address}" target="_blank" rel="noopener">GeckoTerminal</a>
        <a class="btn small ghost" href="https://solscan.io/token/${t.address}" target="_blank" rel="noopener">Solscan</a>
      </div>
      <p class="src">Holder history, price history, top 40 holders, trades and token rules: CoinGecko API (onchain holders_chart, ohlcv, top_holders, pool trades, info). Labelled wallets (exchanges, pools) are not counted as people. Top 10 accounts and balances of wallets that left the top 40: read from Solana mainnet. Updated ${ago(D.updatedAt)}.</p>`
    $('#sheet').hidden = false; document.body.style.overflow = 'hidden'
    history.replaceState(null, '', `?t=${t.address}`)
    $('#s-share').onclick = () => share(t)
    $('#s-badge').onclick = () => copy(badgeCode(t), 'Badge code copied')
  }
  function close() { $('#sheet').hidden = true; document.body.style.overflow = ''; history.replaceState(null, '', location.pathname) }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close() })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() })

  // ---------- share card ----------
  async function share(t) {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 675; const x = c.getContext('2d')
    x.fillStyle = '#0D0C0B'; x.fillRect(0, 0, 1200, 675)
    const g = x.createRadialGradient(600, 820, 120, 600, 820, 620); g.addColorStop(0, 'rgba(232,184,74,.45)'); g.addColorStop(1, 'rgba(13,12,11,0)'); x.fillStyle = g; x.fillRect(0, 0, 1200, 675)
    x.strokeStyle = '#E8B84A'; x.lineWidth = 4; x.beginPath(); x.arc(600, 860, 560, Math.PI * 1.08, Math.PI * 1.92); x.stroke()
    x.fillStyle = '#9A9183'; x.font = '600 22px Unbounded, sans-serif'; x.letterSpacing = '8px'; x.fillText('HOLDER TRUTH', 70, 90); x.letterSpacing = '0px'
    x.fillStyle = '#F3ECDF'; x.font = '800 92px Unbounded, sans-serif'; x.fillText(`$${t.symbol}`.slice(0, 12), 70, 215)
    x.fillStyle = t.signal === 'leaving' ? '#E07A5F' : '#E8B84A'; x.font = '600 34px Unbounded, sans-serif'; x.fillText(SIG[t.signal].name, 70, 280)
    const col = (lab, v, X) => { x.fillStyle = '#9A9183'; x.font = '500 24px Inter, sans-serif'; x.fillText(lab, X, 390); x.fillStyle = v >= 0 ? '#E8B84A' : '#E07A5F'; x.font = '800 76px Unbounded, sans-serif'; x.fillText(sg(v), X, 470) }
    col('Price this week', t.price7, 70); col('Holders this week', t.holders7, 620)
    x.fillStyle = '#9A9183'; x.font = '500 22px Inter, sans-serif'; x.fillText('Data by CoinGecko API · Solana · @Tajudeen', 70, 620)
    c.toBlob(async (b) => {
      const f = new File([b], `holder-truth-${t.symbol}.png`, { type: 'image/png' })
      const text = `$${t.symbol}: price ${sg(t.price7)} this week, holders ${sg(t.holders7)}. ${SIG[t.signal].name}.`
      if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], text, url: `${location.origin}${location.pathname}?t=${t.address}` }) } catch {} return }
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); toast('Image saved')
    })
  }

  // ---------- alerts + weekly ----------
  function alerts() {
    const ev = D.events || []
    $('#feed').innerHTML = ev.length ? ev.slice(0, 30).map((e) => `<li data-a="${e.address}">${logo(e)}<div>${esc(e.text)}<time>${ago(e.t)}</time></div></li>`).join('')
      : '<li>No new alerts yet. The first ones land within a few hours.</li>'
    $('#feed').onclick = (e) => { const li = e.target.closest('li[data-a]'); if (li) open(li.dataset.a) }
    const r = D.report
    $('#w-title').textContent = r.title.replace('Holder Truth · ', '')
    $('#w-lines').innerHTML = r.lines.map((l) => `<p>${esc(l)}</p>`).join('')
    const thread = r.thread.map((l, i) => `${i + 1}/ ${l}`).join('\n\n') + `\n\n${location.origin}${location.pathname}`
    $('#copy-thread').onclick = () => copy(thread, 'Thread copied')
    $('#post-x').href = `https://x.com/intent/post?text=${encodeURIComponent(`${r.thread[0]}\n\n${r.lines[0]}\n\n${location.origin}${location.pathname}`)}`
  }

  // ---------- badges ----------
  const badgeCode = (t) => { const base = `${location.origin}${location.pathname}`; return `<a href="${base}?t=${t.address}"><img src="${base}badge/${t.address}.svg" alt="$${t.symbol} on Holder Truth"></a>` }
  function embeds() {
    const top = [...D.tokens].filter((t) => t.signal !== 'unknown').sort((a, b) => b.volume24h - a.volume24h).slice(0, 3)
    $('#emb').innerHTML = top.map((t) => `<div class="cell"><img src="badge/${t.address}.svg" alt="$${esc(t.symbol)} badge"><code>${esc(badgeCode(t))}</code><button class="btn small" data-a="${t.address}">Copy code</button></div>`).join('')
    $('#emb').onclick = (e) => { const b = e.target.closest('button[data-a]'); if (b) copy(badgeCode(D.tokens.find((t) => t.address === b.dataset.a)), 'Badge code copied') }
  }

  // ---------- my wallet ----------
  const RPC = 'https://api.mainnet-beta.solana.com'
  const provider = () => window.phantom?.solana || window.solflare || window.backpack || window.solana
  async function connect() {
    const p = provider(), st = $('#w-status')
    if (!p) { st.textContent = 'No Solana wallet found. Open this page inside Phantom, Solflare or Backpack.'; return }
    try {
      st.textContent = 'Connecting…'
      const res = await p.connect(); const pk = (res?.publicKey || p.publicKey).toString()
      st.textContent = 'Sign the message to prove it is your wallet (free, no transaction).'
      await p.signMessage(new TextEncoder().encode(`Holder Truth: show my coins.\nWallet: ${pk}\nTime: ${new Date().toISOString()}`), 'utf8')
      st.textContent = `Reading ${short(pk)} from Solana…`
      const body = (prog) => JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [pk, { programId: prog }, { encoding: 'jsonParsed' }] })
      const progs = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']
      const res2 = await Promise.all(progs.map((pg) => fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body(pg) }).then((r) => r.json())))
      const held = {}
      for (const j of res2) for (const a of j.result?.value || []) { const i = a.account.data.parsed.info; const amt = Number(i.tokenAmount.uiAmount); if (amt > 0) held[i.mint] = (held[i.mint] || 0) + amt }
      const mine = D.tokens.filter((t) => held[t.address]).sort((a, b) => ORDER.indexOf(a.signal) - ORDER.indexOf(b.signal))
      st.textContent = `${Object.keys(held).length} tokens in this wallet · ${mine.length} on today's board.`
      $('#mine').innerHTML = mine.length ? mine.map((t) => `<div class="mrow" data-a="${t.address}">${logo(t)}<div class="grow"><b>$${esc(t.symbol)}</b> <span class="tag ${t.signal}">${SIG[t.signal].name}</span><small>price ${sg(t.price7)} · holders ${sg(t.holders7)} · you hold ${big(held[t.address])}</small>${wl(t)}</div></div>`).join('')
        : '<p class="empty">None of your tokens are on today\'s board. The board follows Solana\'s ~80 busiest tokens.</p>'
      $('#mine').onclick = (e) => { const r = e.target.closest('.mrow'); if (r) open(r.dataset.a) }
    } catch (e) { st.textContent = `Stopped: ${e.message || e}` }
  }
  $('#connect').onclick = connect

  // ---------- go ----------
  fetch('data.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => {
    D = d; skyline(); bulletin(); whales(); board(); alerts(); embeds()
    const q = new URLSearchParams(location.search).get('t'); if (q) open(q)
    let w = innerWidth; addEventListener('resize', () => { if (Math.abs(innerWidth - w) > 120) { w = innerWidth; skyline() } })
  }).catch(() => { $('#headline').textContent = 'Could not load this hour\'s data. Try again in a minute.' })
})()
