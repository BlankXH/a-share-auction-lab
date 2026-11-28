const element = id => document.getElementById(id)
const tiers = ['全部', '一进二', '二进三', '三进四', '四进五', '五板以上']
const kinds = { ranked: '评分榜', sealed: '一字板', excluded: '已排除' }
const dimensions = ['高开幅度', '量比', '成交额', '昨日连板', '昨日封板质量']
const zhNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 })
const perPage = 20
const state = { latest: null, auction: null, mode: 'latest', tier: 0, kind: 'ranked', page: 1, refreshing: false, failed: false }
const snapshot = () => state[state.mode]
const formatDate = day => [day.slice(0, 4), day.slice(4, 6), day.slice(6, 8)].join('-')
const formatTime = stamp => [stamp.slice(8, 10), stamp.slice(10, 12), stamp.slice(12, 14)].join(':')
const timestamp = stamp => formatDate(stamp) + ' ' + formatTime(stamp)
const beijingClock = date => new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 19).replace(/[-T:]/g, '')
const signed = value => (value > 0 ? '+' : '') + value.toFixed(2)
const valueClass = value => value > 0 ? 'up' : value < 0 ? 'down' : ''
const escape = text => String(text ?? '—').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
)

function rating(row) {
  if (row.kind === 'sealed') return '一字板'
  if (row.score >= 80) return '强烈关注'
  if (row.score >= 70) return '重点关注'
  if (row.score >= 60) return '可观察'
  return '低于 60 分'
}

function mood(heat) {
  if (heat == null) return '暂无数据'
  if (heat >= 70) return '普涨'
  if (heat >= 55) return '偏强'
  if (heat > 45) return '均衡'
  if (heat > 30) return '偏弱'
  return '普跌'
}

function tierMatches(row, tier) {
  return tier === 0 || Math.min(5, row.level) === tier
}

function filteredRows() {
  const search = element('search').value.trim().toLowerCase()
  return (snapshot()?.rows ?? []).filter(row => tierMatches(row, state.tier) &&
    row.kind === state.kind && (row.name + ' ' + row.code).toLowerCase().includes(search))
}

function rowMarkup(row, rank) {
  const stock = '<td><button class="stock" data-code="' + escape(row.code) + '">' + escape(row.name) +
    '</button><small>' + escape(row.code) + '</small></td>'
  const base = '<tr><td>' + rank + '</td>' + stock + '<td>' + escape(row.level) + ' 板</td>'
  if (row.kind === 'excluded') {
    return base + '<td>' + escape(row.industry) + '</td><td>' + escape(row.reason) + '</td></tr>'
  }
  return base + '<td class="' + valueClass(row.gap) + '">' + signed(row.gap) + '%</td><td>' +
    row.ratio.toFixed(2) + (row.estimated ? '*' : '') + '</td><td>' + zhNumber.format(row.amount) +
    '</td><td>' + escape(row.industry) + '</td><td><strong>' + row.score +
    '</strong><small>' + rating(row) + '</small></td></tr>'
}

function renderTable() {
  const focused = document.activeElement?.dataset
  const all = snapshot()?.rows ?? []
  const inTier = all.filter(row => tierMatches(row, state.tier))
  element('tiers').innerHTML = tiers.map((name, index) =>
    '<button data-tier="' + index + '" aria-pressed="' + (index === state.tier) + '">' + name +
    '<span>' + (snapshot() ? all.filter(row => tierMatches(row, index)).length : '—') + '</span></button>'
  ).join('')
  element('kinds').innerHTML = Object.entries(kinds).map(([key, name]) =>
    '<button data-kind="' + key + '" aria-pressed="' + (key === state.kind) + '">' + name +
    (snapshot() ? ' ' + inTier.filter(row => row.kind === key).length : '') + '</button>'
  ).join('')
  const rows = filteredRows()
  const pages = Math.max(1, Math.ceil(rows.length / perPage))
  state.page = Math.min(Math.max(1, state.page), pages)
  const columns = state.kind === 'excluded' ? ['序号', '股票', '昨日板数', '行业', '排除原因'] :
    ['排名', '股票', '昨日板数', '高开', '量比', '成交额（万）', '行业', '评分']
  element('columns').innerHTML = '<tr>' + columns.map(column => '<th scope="col">' + column + '</th>').join('') + '</tr>'
  const offset = (state.page - 1) * perPage
  element('results').innerHTML = rows.slice(offset, offset + perPage).map((row, index) =>
    rowMarkup(row, offset + index + 1)).join('') ||
    '<tr><td class="empty" colspan="' + columns.length + '">' +
    (snapshot() ? '当前筛选没有匹配股票' : '暂无可显示的候选快照') + '</td></tr>'
  element('count').textContent = snapshot() ? rows.length + ' 只 · ' + state.page + ' / ' + pages : ''
  element('prev').disabled = state.page === 1
  element('next').disabled = state.page === pages
  element('csv').disabled = rows.length === 0
  if (focused?.tier !== undefined) element('tiers').querySelector('[aria-pressed=true]')?.focus()
  if (focused?.kind !== undefined) element('kinds').querySelector('[aria-pressed=true]')?.focus()
}

function renderChart() {
  const canvas = element('chart')
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return
  const scale = window.devicePixelRatio || 1
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  const trend = snapshot()?.trend ?? []
  if (trend.length < 2) {
    element('trend-caption').textContent = '日线走势'
    return
  }

  const closes = trend.map(([, close]) => close)
  const bottom = Math.min(...closes)
  const spread = Math.max(...closes) - bottom || 1
  for (const y of [height / 3, height * 2 / 3]) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.strokeStyle = '#466558'
    ctx.stroke()
  }
  ctx.beginPath()
  closes.forEach((close, index) => {
    const x = 2 + (width - 4) * index / (closes.length - 1)
    const y = height - 5 - (close - bottom) / spread * (height - 10)
    if (index === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.strokeStyle = '#dfe99c'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.lineTo(width - 2, height)
  ctx.lineTo(2, height)
  ctx.closePath()
  const gradient = ctx.createLinearGradient(0, 0, 0, height)
  gradient.addColorStop(0, '#c9e08755')
  gradient.addColorStop(1, '#c9e08700')
  ctx.fillStyle = gradient
  ctx.fill()
  element('trend-caption').textContent = '最近 ' + trend.length + ' 个交易日日线'
}

function render() {
  const current = snapshot()
  const auctionButton = element('modes').querySelector('[data-mode=auction]')
  auctionButton.disabled = !state.auction
  auctionButton.title = state.auction ? formatDate(state.auction.day) + ' 的撮合留档' : '暂无已采集的撮合快照'
  for (const button of element('modes').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode))
  }
  renderTable()
  if (!current) {
    element('status').textContent = state.failed ? '行情发布源暂时不可用，请稍后刷新。' : '等待第一份行情快照。'
    return
  }
  const { index, market } = current
  element('date-line').textContent = timestamp(current.stamp) + ' · ' + current.stage
  element('pool-date').textContent = formatDate(current.prior) + ' 收盘涨停池'
  const notes = {
    '竞价撮合': '成交额和量比来自 09:25–09:30 撮合窗口。',
    '竞价预览': '开盘前的虚拟匹配价仍在变化。',
    '收盘复盘': '成交额和量比采用当日收盘行情。'
  }
  const messages = []
  if (state.failed) messages.push('暂时无法刷新，显示上次发布的快照。')
  messages.push(notes[current.stage] ?? '成交额和量比取自快照所示时点。')
  if (state.mode === 'latest' && state.auction?.day !== current.day) messages.push('该交易日暂无竞价留档。')
  element('status').textContent = messages.join(' ')
  element('index').textContent = index.price.toFixed(2)
  element('index-change').className = valueClass(index.change)
  element('index-change').textContent = signed(index.change) + ' · ' + signed(index.pct) + '%'
  element('index-time').textContent = timestamp(index.stamp)
  element('mood').textContent = mood(market?.heat)
  element('heat').textContent = market?.heat != null ? '上涨占比 ' + market.heat.toFixed(1) + '%' : ''
  element('breadth-time').textContent = market ? timestamp(market.stamp) : '同日涨跌家数暂缺'
  const segments = ['up', 'down', 'flat']
  for (const key of segments) element(key).textContent = market ? zhNumber.format(market[key]) : '—'
  element('breadth-track').innerHTML = segments.filter(key => market?.[key] > 0)
    .map(key => '<i class="' + key + '" style="flex:' + Number(market[key]) + '"></i>').join('')
  renderChart()
}

function validate(data) {
  return data && /^\d{14}$/.test(data.stamp) && /^\d{8}$/.test(data.prior) &&
    data.day === data.stamp.slice(0, 8) && Array.isArray(data.rows) &&
    data.index && [data.index.price, data.index.change, data.index.pct].every(Number.isFinite)
}

async function readSnapshot(name) {
  const response = await fetch('./' + name + '.json?version=' + Math.floor(Date.now() / 15000), {
    cache: 'no-store', signal: AbortSignal.timeout(9000)
  })
  if (!response.ok) throw new Error('行情快照暂缺')
  return response.json()
}

async function refresh() {
  if (state.refreshing) return
  state.refreshing = true
  element('refresh').disabled = true
  element('refresh').textContent = '正在刷新'
  const [latest, auction] = await Promise.allSettled([readSnapshot('latest'), readSnapshot('auction')])
  const next = latest.value
  const opening = auction.value
  state.failed = !validate(next)
  if (validate(next) && (!state.latest || next.stamp >= state.latest.stamp)) state.latest = next
  if (validate(opening) && opening.stage === '竞价撮合' && (!state.auction || opening.stamp >= state.auction.stamp)) {
    state.auction = opening
  }
  state.refreshing = false
  element('refresh').disabled = false
  element('refresh').textContent = '刷新行情'
  render()
}

function showDetail(body) {
  element('detail').innerHTML = body
  element('dialog').showModal()
}

element('tiers').onclick = event => {
  const button = event.target.closest('button[data-tier]')
  if (!button) return
  state.tier = Number(button.dataset.tier)
  state.page = 1
  renderTable()
}

element('kinds').onclick = event => {
  const button = event.target.closest('button[data-kind]')
  if (!button) return
  state.kind = button.dataset.kind
  state.page = 1
  renderTable()
}

element('modes').onclick = event => {
  const button = event.target.closest('button[data-mode]')
  if (!button || button.disabled) return
  state.mode = button.dataset.mode
  state.page = 1
  render()
}

element('results').onclick = event => {
  const code = event.target.closest('button[data-code]')?.dataset.code
  const row = snapshot()?.rows.find(item => item.code === code)
  if (!row) return
  const title = '<h3 id="dialog-title">' + escape(row.name) + ' · ' + escape(row.code) + '</h3>'
  const summary = '<p>' + escape(row.industry) + ' · 昨日 ' + escape(row.level) + ' 板</p>'
  if (row.kind === 'excluded') {
    showDetail(title + summary + '<p>排除原因 · ' + escape(row.reason) + '</p>')
    return
  }
  const points = '<dl class="rubric">' + dimensions.map((name, index) =>
    '<div><dt>' + name + '</dt><dd>' + escape(row.details[index]) + '</dd></div>'
  ).join('') + '</dl>'
  const firstSeal = formatTime('00000000' + String(row.first).padStart(6, '0'))
  showDetail(title + summary + '<p>昨日首封 ' + firstSeal + ' · 炸板 ' + escape(row.breaks) +
    ' 次 · 流通市值 ' + zhNumber.format(row.cap) + ' 亿</p>' + points +
    '<p>总分 ' + row.score + ' / 100 · ' + rating(row) + '</p><p>行情时间 ' + timestamp(row.stamp) +
    (row.estimated ? ' · 量比按近五日成交量估算' : '') + (row.preview ? ' · 虚拟匹配价' : '') + '</p>')
}

element('rules').onclick = () => showDetail(
  '<h3 id="dialog-title">筛选规则</h3><p>从上一交易日收盘涨停股取样。五板以上包含昨日五板。梯队计数汇总该档的评分、一字板和排除结果。</p>' +
  '<p>剔除 ST、退市风险、流通市值超过 300 亿元及高开低于 1% 的股票。开盘封涨停的股票单列。评分所需字段缺失时显示排除原因。</p>' +
  '<p>竞价留档采用北京时间 09:25 至 09:30 的撮合行情。量比带 * 表示按近五日均量折算。</p>' +
  '<p>市场情绪取沪深上涨 ÷（上涨＋下跌）。上涨占比达到 70% 为普涨，达到 55% 为偏强，超过 45% 为均衡，超过 30% 为偏弱，其余为普跌。</p>'
)
element('search').oninput = () => { state.page = 1; renderTable() }
element('prev').onclick = () => { state.page -= 1; renderTable() }
element('next').onclick = () => { state.page += 1; renderTable() }
element('refresh').onclick = refresh

element('csv').onclick = () => {
  const current = snapshot()
  const rows = [['行情日期', '时段', '代码', '名称', '昨日板数', '结果', '高开%', '量比', '成交额（万）', '评分', '排除原因']]
  for (const row of filteredRows()) {
    rows.push([formatDate(current.day), current.stage, row.code, row.name, row.level, kinds[row.kind],
      row.gap, row.ratio, row.amount, row.score, row.reason])
  }
  const cell = value => {
    const text = typeof value === 'string' ? value.replace(/^[\s]*[=+@\-\t\r]/, match => "'" + match) : String(value ?? '')
    return '"' + text.replaceAll('"', '""') + '"'
  }
  const url = URL.createObjectURL(new Blob(['\uFEFF', rows.map(row => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = '竞价研究室-' + current.day + '-' + tiers[state.tier] + '-' + kinds[state.kind] + '.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

window.addEventListener('resize', renderChart)
render()
void refresh()
window.setInterval(() => {
  if (document.hidden) return
  const now = new Date()
  const weekday = new Date(now.getTime() + 8 * 3600000).getUTCDay()
  const time = beijingClock(now).slice(8, 12)
  if (weekday >= 1 && weekday <= 5 && time >= '0915' && time <= '1530') void refresh()
}, 30000)
