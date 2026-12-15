// src/lib/pdfImport.js
// PDF → HTML(제목·문단·표·그림 페이지) 변환. PDF를 복사해 붙여넣으면 글만 남고 표·서식이 사라지므로,
// 파일을 직접 읽어 글자 위치(x,y)로 줄·표를 복원한다. (글자가 있는 PDF 대상, 스캔본은 페이지 이미지로 대체)
// - 표: 한 줄 안에서 글자 사이 간격이 큰 곳을 칸으로 보고, 칸이 2개 이상인 줄이 이어지면 표로 만든다.
// - 반복되는 머리글·바닥글, 쪽번호는 제거한다.
// - 그림: 그림이 들어 있는 페이지를 이미지로 함께 넣는다(옵션).
import { loadPdfJs } from './licenseExtract'

const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim()
const START_RE = /^(\d+(\.\d+)*[.)]?\s|[-•·▪○●■□▶]\s?|[가-하][.)]\s|\(\d+\)\s)/
const END_RE = /[.다요음함됨임:;)\]]$/

/** 한 페이지의 글자 조각 → 줄[{y, h, cells:[{x, text}]}] (위→아래 순) */
export function pageToLines(items) {
  const arr = items.filter((it) => it.str && it.str.trim() !== '').map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || it.height || 10 }))
  arr.sort((a, b) => b.y - a.y || a.x - b.x)
  const rows = []
  arr.forEach((it) => {
    const r = rows.find((q) => Math.abs(q.y - it.y) <= Math.max(2, Math.min(q.h, it.h) * 0.45))
    if (r) { r.items.push(it); r.h = Math.max(r.h, it.h) } else rows.push({ y: it.y, h: it.h, items: [it] })
  })
  rows.sort((a, b) => b.y - a.y)
  return rows.map((r) => {
    r.items.sort((a, b) => a.x - b.x)
    const gapMin = Math.max(9, r.h * 1.4)
    const cells = []
    r.items.forEach((it) => {
      const last = cells[cells.length - 1]
      if (last && it.x - last.end <= gapMin) { last.text += (it.x - last.end > r.h * 0.15 ? ' ' : '') + it.str; last.end = it.x + it.w }
      else cells.push({ x: it.x, end: it.x + it.w, text: it.str })
    })
    return { y: r.y, h: r.h, cells: cells.map((c) => ({ x: c.x, text: norm(c.text) })).filter((c) => c.text) }
  }).filter((l) => l.cells.length)
}

/** 줄 목록 → 블록[{type:'p'|'table', ...}] */
const HEADLINE_RE = /^(\d{1,2}\s*[.)]?\s*[가-힣A-Za-z]|제\s*\d{1,2}\s*[장절조항]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]\s*[.)]?\s*\S|[IVX]{1,4}\s*[.)]\s*\S)/
const isHeadLine = (ln, bodyH) => {
  const text = norm(ln.cells.map((c) => c.text).join(' '))
  if (!text || text.length > 46 || ln.cells.length > 3) return false
  if (/[?？.。다까요]$/.test(text.replace(/\s+/g, '')) && !(bodyH && ln.h >= bodyH * 1.12)) return false
  const first = ln.cells[0].text
  if (ln.cells.length > 1 && !/^(\d{1,2}\.?|제\s*\d+\s*[장절]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]\.?)$/.test(first)) return false // "번호 + 제목" 두 칸만 제목으로 합침
  return HEADLINE_RE.test(text) || (bodyH && ln.h >= bodyH * 1.25 && text.length <= 30)
}
export function linesToBlocks(lines, opts = {}) {
  const bodyH = opts.bodyH || 0
  const blocks = []
  let table = null // { anchors:[x], rows:[[text,...]], lastY, lastH }
  let para = null  // { text, lastY, lastH }
  const flushPara = () => { if (para) { blocks.push({ type: 'p', text: para.text }); para = null } }
  const flushHead = (ln) => { flushPara(); flushTable(); blocks.push({ type: 'h', text: norm(ln.cells.map((c) => c.text).join(' ')) }) }
  const flushTable = () => { if (table) { blocks.push({ type: 'table', rows: table.rows, cols: table.anchors.length }); table = null } }
  const colOf = (anchors, x) => { let k = 0; anchors.forEach((a, i) => { if (x >= a - 12) k = i }); return k }
  lines.forEach((ln) => {
    const multi = ln.cells.length >= 2
    if (!(table && multi && ln.cells.every((c) => table.anchors.some((a) => Math.abs(a - c.x) < 14))) && !(table && !multi && table.rows.length && table.lastY - ln.y < ln.h * 2.4 && !(bodyH && ln.h >= bodyH * 1.12)) && isHeadLine(ln, bodyH)) { flushHead(ln); return }
    if (table) {
      const gap = table.lastY - ln.y
      const aligned = ln.cells.every((c) => table.anchors.some((a) => Math.abs(a - c.x) < 14))
      if (multi && aligned) {
        const row = Array(table.anchors.length).fill('')
        ln.cells.forEach((c) => { const k = colOf(table.anchors, c.x); row[k] = row[k] ? row[k] + ' ' + c.text : c.text })
        table.rows.push(row); table.lastY = ln.y; table.lastH = ln.h; return
      }
      if (!multi && gap < ln.h * 2.4 && table.rows.length) {
        const text = ln.cells[0].text
        if (/^\d+\.\s/.test(text) && ln.cells[0].x < table.anchors[0] + 14) {
          // 표 안의 구분 행(번호 질문 등) — 전체 칸을 차지하는 행으로 추가
          table.rows.push({ span: text }); table.lastY = ln.y; return
        }
        // 칸 안에서 줄바꿈된 내용 → 마지막 행의 해당 칸에 이어붙임
        const k = colOf(table.anchors, ln.cells[0].x)
        const row = table.rows[table.rows.length - 1]
        if (!Array.isArray(row)) { row.span += ' ' + text; table.lastY = ln.y; return }
        row[k] = row[k] ? row[k] + '<br>' + ln.cells[0].text : ln.cells[0].text
        table.lastY = ln.y; return
      }
      flushTable()
    }
    if (multi) {
      flushPara()
      table = { anchors: ln.cells.map((c) => c.x), rows: [ln.cells.map((c) => c.text)], lastY: ln.y, lastH: ln.h }
      return
    }
    const text = ln.cells[0].text
    if (para && ln.y < para.lastY && para.lastY - ln.y < ln.h * 1.8 && !START_RE.test(text) && !END_RE.test(para.text)) {
      para.text += (/[가-힣]$/.test(para.text) && /^[가-힣]/.test(text) ? ' ' : ' ') + text; para.lastY = ln.y
    } else { flushPara(); para = { text, lastY: ln.y, lastH: ln.h } }
  })
  flushPara(); flushTable()
  // 1줄×여러 칸이 한 번만 나온 경우는 표가 아니라 띄어쓰기 간격이므로 문단으로 되돌림
  return blocks.map((b) => (b.type === 'table' && b.rows.length < 2 && b.cols < 3 && Array.isArray(b.rows[0]) ? { type: 'p', text: b.rows[0].join('  ') } : b))
}


// ───────── 표 테두리선 추출: PDF 그리기 명령에서 가로·세로선을 모은다 ─────────
const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]]
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

export function extractRules(opList, OPS) {
  const H = [], V = []
  let ctm = [1, 0, 0, 1, 0, 0]
  const stack = []
  let segs = [], rects = []
  const addSeg = (a, b) => {
    const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1])
    if (dy < 1.2 && dx > 6) H.push({ y: (a[1] + b[1]) / 2, x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]) })
    else if (dx < 1.2 && dy > 6) V.push({ x: (a[0] + b[0]) / 2, y1: Math.min(a[1], b[1]), y2: Math.max(a[1], b[1]) })
  }
  const STROKE = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke])
  const FILL = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke])
  const paint = (op) => {
    if (STROKE.has(op)) { segs.forEach(([a, b]) => addSeg(a, b)); rects.forEach((r) => { addSeg([r.x, r.y], [r.x + r.w, r.y]); addSeg([r.x, r.y + r.h], [r.x + r.w, r.y + r.h]); addSeg([r.x, r.y], [r.x, r.y + r.h]); addSeg([r.x + r.w, r.y], [r.x + r.w, r.y + r.h]) }) }
    if (FILL.has(op)) rects.forEach((r) => { // 얇게 채운 사각형 = 선
      if (r.h < 2.5 && r.w > 6) H.push({ y: r.y + r.h / 2, x1: r.x, x2: r.x + r.w })
      else if (r.w < 2.5 && r.h > 6) V.push({ x: r.x + r.w / 2, y1: r.y, y2: r.y + r.h })
    })
    segs = []; rects = []
  }
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i], args = opList.argsArray[i]
    if (fn === OPS.save) stack.push(ctm.slice())
    else if (fn === OPS.restore) ctm = stack.pop() || ctm
    else if (fn === OPS.transform) ctm = mul(args, ctm)
    else if (fn === OPS.constructPath) {
      const ops = args[0], c = args[1]; let k = 0, cur = null, start = null
      ops.forEach((o) => {
        if (o === OPS.moveTo) { cur = apply(ctm, c[k], c[k + 1]); start = cur; k += 2 }
        else if (o === OPS.lineTo) { const q = apply(ctm, c[k], c[k + 1]); if (cur) segs.push([cur, q]); cur = q; k += 2 }
        else if (o === OPS.rectangle) {
          const p1 = apply(ctm, c[k], c[k + 1]), p2 = apply(ctm, c[k] + c[k + 2], c[k + 1] + c[k + 3])
          rects.push({ x: Math.min(p1[0], p2[0]), y: Math.min(p1[1], p2[1]), w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]) }); k += 4
        } else if (o === OPS.curveTo) k += 6
        else if (o === OPS.curveTo2 || o === OPS.curveTo3) k += 4
        else if (o === OPS.closePath) { if (cur && start) segs.push([cur, start]); cur = start }
      })
    } else if (STROKE.has(fn) || FILL.has(fn)) paint(fn)
    else if (fn === OPS.endPath) { segs = []; rects = [] }
  }
  return { H, V }
}

const clusterVals = (vals, tol = 2.5) => { const a = vals.slice().sort((x, y) => x - y), out = []; a.forEach((v) => { const l = out[out.length - 1]; if (l && v - l.s / l.n <= tol) { l.s += v; l.n++ } else out.push({ s: v, n: 1 }) }); return out.map((o) => o.s / o.n) }

/** 선들로 표 영역(바운딩박스+행·열 경계)을 만든다. 서로 닿는 선끼리 한 표로 묶는다. */
export function rulesToTables({ H, V }) {
  const segs = [...H.map((h) => ({ t: 'h', ...h })), ...V.map((v) => ({ t: 'v', ...v }))]
  const parent = segs.map((_, i) => i)
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] } return i }
  const T = 3
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const a = segs[i], b = segs[j]
    let hit = false
    if (a.t === 'h' && b.t === 'v') hit = b.x >= a.x1 - T && b.x <= a.x2 + T && a.y >= b.y1 - T && a.y <= b.y2 + T
    else if (a.t === 'v' && b.t === 'h') hit = a.x >= b.x1 - T && a.x <= b.x2 + T && b.y >= a.y1 - T && b.y <= a.y2 + T
    if (hit) parent[find(i)] = find(j)
  }
  const groups = new Map()
  segs.forEach((sg, i) => { const r = find(i); (groups.get(r) || groups.set(r, []).get(r)).push(sg) })
  const tables = []
  groups.forEach((g) => {
    const hs = g.filter((x) => x.t === 'h'), vs = g.filter((x) => x.t === 'v')
    if (hs.length < 2 || vs.length < 2) return
    const ys = clusterVals(hs.map((h) => h.y)).sort((a, b) => b - a) // 위→아래
    const xs = clusterVals(vs.map((v) => v.x))
    if (ys.length < 2 || xs.length < 2) return
    tables.push({ x1: xs[0], x2: xs[xs.length - 1], yTop: ys[0], yBot: ys[ys.length - 1], ys, xs, hs, vs })
  })
  return tables
}

const near = (a, b, t = 3) => Math.abs(a - b) <= t
/** 표 영역 + 글자 조각 → rows[[{text, colspan, rowspan}|null]] (병합칸 반영) */
export function buildTableRows(tb, items) {
  const nR = tb.ys.length - 1, nC = tb.xs.length - 1
  const vAt = (xi, r) => { const ym = (tb.ys[r] + tb.ys[r + 1]) / 2; return tb.vs.some((v) => near(v.x, tb.xs[xi]) && v.y1 - 2 <= ym && v.y2 + 2 >= ym) }
  const hAt = (yi, c) => { const xm = (tb.xs[c] + tb.xs[c + 1]) / 2; return tb.hs.some((h) => near(h.y, tb.ys[yi]) && h.x1 - 2 <= xm && h.x2 + 2 >= xm) }
  const owner = Array.from({ length: nR }, () => Array(nC).fill(null))
  const cells = []
  for (let r = 0; r < nR; r++) for (let c = 0; c < nC; c++) {
    if (owner[r][c]) continue
    let cs = 1, rs = 1
    while (c + cs < nC && !vAt(c + cs, r)) cs++
    while (r + rs < nR && !hAt(r + rs, c)) rs++
    const cell = { r, c, cs, rs, items: [] }
    for (let rr = r; rr < r + rs; rr++) for (let cc = c; cc < c + cs; cc++) owner[rr][cc] = cell
    cells.push(cell)
  }
  items.forEach((it) => {
    const cx = it.x + (it.w || 0) / 2, cy = it.y + it.h * 0.3
    let r = -1, c = -1
    for (let i = 0; i < nR; i++) if (cy <= tb.ys[i] + 1 && cy >= tb.ys[i + 1] - 1) { r = i; break }
    for (let j = 0; j < nC; j++) if (cx >= tb.xs[j] - 1 && cx <= tb.xs[j + 1] + 1) { c = j; break }
    if (r >= 0 && c >= 0) owner[r][c].items.push(it)
  })
  const textOf = (cell) => {
    const its = cell.items.slice().sort((a, b) => b.y - a.y || a.x - b.x)
    const lines = []
    its.forEach((it) => { const l = lines[lines.length - 1]; if (l && Math.abs(l.y - it.y) <= Math.max(2, it.h * 0.45)) { l.t += (it.x - l.end > it.h * 0.15 ? ' ' : '') + it.str; l.end = it.x + (it.w || 0) } else lines.push({ y: it.y, t: it.str, end: it.x + (it.w || 0) }) })
    return lines.map((l) => norm(l.t)).filter(Boolean).join('\n')
  }
  const rows = Array.from({ length: nR }, () => [])
  cells.forEach((cell) => rows[cell.r].push({ c: cell.c, text: textOf(cell), colspan: cell.cs, rowspan: cell.rs }))
  rows.forEach((r) => r.sort((a, b) => a.c - b.c))
  return rows.filter((r) => r.length)
}

const gridHtml = (rows) => `<table border="1"><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td${c.colspan > 1 ? ` colspan="${c.colspan}"` : ''}${c.rowspan > 1 ? ` rowspan="${c.rowspan}"` : ''}>${esc(c.text).replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</tbody></table>`
const blockHtml = (b) => (b.type === 'h' ? `<h3>${esc(b.text)}</h3>` : b.type === 'grid' ? gridHtml(b.rows) : b.type === 'p'
  ? `<p>${esc(b.text)}</p>`
  : `<table border="1"><tbody>${b.rows.map((r) => (Array.isArray(r) ? `<tr>${r.map((c) => `<td>${esc(c).replace(/&lt;br&gt;/g, '<br>')}</td>`).join('')}</tr>` : `<tr><td colspan="${b.cols}"><b>${esc(r.span)}</b></td></tr>`)).join('')}</tbody></table>`)

/**
 * 변환 본체(테스트 가능하도록 pdf 객체를 받는다).
 * opts.imagePages: 'none' | 'auto'(글이 적은 그림 페이지) | 'all'(그림이 있는 모든 페이지)
 * opts.renderPage(page) → dataURL (브라우저에서 페이지를 이미지로)  opts.onProgress(i, n)
 */
export async function pdfDocToHtml(pdf, opts = {}) {
  const { imagePages = 'auto', renderPage, onProgress, OPS } = opts
  const n = pdf.numPages
  const pages = []
  for (let i = 1; i <= n; i++) {
    onProgress && onProgress(i, n)
    const page = await pdf.getPage(i)
    const tc = await page.getTextContent()
    const vp = page.getViewport({ scale: 1 })
    const raw = tc.items.filter((it) => it.str && it.str.trim() !== '').map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || it.height || 10 }))
    let hasImg = false, tables = []
    if (OPS) {
      try {
        const ol = await page.getOperatorList()
        hasImg = ol.fnArray.some((f) => f === OPS.paintImageXObject || f === OPS.paintInlineImageXObject || f === OPS.paintImageMaskXObject)
        tables = rulesToTables(extractRules(ol, OPS))
      } catch { /* ignore */ }
    }
    // 표 영역 안의 글자는 표로, 나머지는 줄·문단으로
    const inTable = (it, tb) => it.x >= tb.x1 - 2 && it.x <= tb.x2 + 2 && it.y <= tb.yTop + 3 && it.y >= tb.yBot - 3
    const tblItems = tables.map(() => [])
    const rest = []
    raw.forEach((it) => { const k = tables.findIndex((tb) => inTable(it, tb)); if (k >= 0) tblItems[k].push(it); else rest.push(it) })
    const gridTables = tables.map((tb, k) => ({ y: tb.yTop, rows: buildTableRows(tb, tblItems[k]) })).filter((g) => g.rows.length)
    const lines = pageToLines(rest.map((it) => ({ str: it.str, width: it.w, height: it.h, transform: [1, 0, 0, it.h, it.x, it.y] }))).map((l) => ({ ...l, top: (vp.height - l.y) / vp.height }))
    pages.push({ page, lines, hasImg, gridTables, chars: lines.reduce((s, l) => s + l.cells.reduce((m, c) => m + c.text.length, 0), 0) + gridTables.reduce((s, g) => s + g.rows.reduce((m, r) => m + r.reduce((q, c) => q + c.text.length, 0), 0), 0) })
  }
  // 머리글·바닥글·쪽번호 제거: 여러 페이지에서 (숫자 제외) 같은 글이 위/아래 가장자리에 반복되면 제거
  const sig = (l) => norm(l.cells.map((c) => c.text).join(' ')).replace(/\d+/g, '#')
  const freq = new Map()
  pages.forEach((p) => { new Set(p.lines.filter((l) => l.top < 0.09 || l.top > 0.91).map(sig)).forEach((k) => freq.set(k, (freq.get(k) || 0) + 1)) })
  const thresh = Math.max(3, Math.ceil(n * 0.4))
  const isNoise = (l) => (l.top < 0.09 || l.top > 0.91) && (freq.get(sig(l)) >= thresh || /^[-–—]?\s*\d{1,3}\s*[-–—]?$/.test(sig(l).replace(/#/g, '1')) || /^\d+\s*\/\s*\d+$/.test(norm(l.cells[0].text)))
  // 본문 글자 크기(글자 수 가중 중앙값) — 이보다 큰 짧은 줄은 제목으로 본다
  const hs = []
  pages.forEach((p) => p.lines.forEach((l) => { const n = l.cells.reduce((m, c) => m + c.text.length, 0); for (let k = 0; k < Math.min(n, 60); k += 6) hs.push(Math.round(l.h * 2) / 2) }))
  hs.sort((a, b) => a - b)
  const bodyH = hs.length ? hs[Math.floor(hs.length / 2)] : 0
  const out = []
  let imgCount = 0
  const scanned = pages.every((p) => p.chars < 20)
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]
    const lines = p.lines.filter((l) => !isNoise(l)).map((l) => ({ ...l, cells: l.cells.map((c) => ({ ...c, text: c.text.replace(/\s*\.{3,}\s*\d+\s*$/, '') })) })).filter((l) => l.cells.some((c) => c.text))
    // 선 기반 표와 문단을 위→아래 순서로 배치
    const order = []
    let group = []
    const sortedGrid = p.gridTables.slice().sort((a, b) => b.y - a.y)
    let gi = 0
    const flushGroup = () => { if (group.length) { linesToBlocks(group, { bodyH }).forEach((b) => order.push(b)); group = [] } }
    lines.forEach((l) => {
      while (gi < sortedGrid.length && sortedGrid[gi].y >= l.y) { flushGroup(); order.push({ type: 'grid', rows: sortedGrid[gi].rows, cols: Math.max(...sortedGrid[gi].rows.map((r) => r.reduce((m, c) => m + c.colspan, 0))) }); gi++ }
      group.push(l)
    })
    flushGroup()
    while (gi < sortedGrid.length) { order.push({ type: 'grid', rows: sortedGrid[gi].rows, cols: Math.max(...sortedGrid[gi].rows.map((r) => r.reduce((m, c) => m + c.colspan, 0))) }); gi++ }
    order.forEach((b) => {
      const prev = out[out.length - 1]
      // 페이지가 넘어가며 나뉜 표(칸 수 같고 바로 이어짐)는 하나로 합친다
      if ((b.type === 'table' || b.type === 'grid') && prev && prev.type === b.type && prev.cols === b.cols && prev.pageEnd === i - 1) { prev.rows.push(...b.rows); prev.pageEnd = i }
      else if (b.type === 'table' || b.type === 'grid') out.push({ ...b, pageEnd: i })
      else out.push(b)
    })
    const want = scanned || imagePages === 'all' ? (p.hasImg || p.chars < 20) : imagePages === 'auto' ? (p.hasImg && p.chars < 500) : false
    if (want && renderPage && imgCount < 14) {
      try { const url = await renderPage(p.page); if (url) { out.push({ type: 'html', html: `<p><img src="${url}" alt="p${i + 1}"></p>` }); imgCount++ } } catch { /* 이미지 생략 */ }
    }
  }
  return { html: out.map((b) => (b.type === 'html' ? b.html : blockHtml(b))).join('\n'), pages: n, images: imgCount, scanned }
}

export async function pdfFileToHtml(file, opts = {}) {
  const lib = await loadPdfJs()
  const pdf = await lib.getDocument({ data: await file.arrayBuffer(), cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/', cMapPacked: true, standardFontDataUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/standard_fonts/' }).promise
  const renderPage = async (page) => {
    const base = page.getViewport({ scale: 1 })
    const vp = page.getViewport({ scale: Math.min(2, 800 / base.width) })
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height)
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
    await page.render({ canvasContext: ctx, viewport: vp }).promise
    return c.toDataURL('image/jpeg', 0.62)
  }
  return pdfDocToHtml(pdf, { ...opts, renderPage, OPS: lib.OPS })
}
