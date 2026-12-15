// src/lib/hwpImport.js
// 한글 파일(.hwp / .hwpx) → HTML(문단·표·그림). 서버 없이 브라우저에서 처리한다.
// - .hwp(5.x, OLE 복합 문서): FileHeader → BodyText/SectionN(압축 해제) → 레코드 트리에서 문단·표·그림을 읽는다.
// - .hwpx(ZIP+XML): Contents/section*.xml 의 hp:p / hp:tbl / hp:pic 을 읽는다.
// 암호가 걸린 문서·배포용 문서는 읽을 수 없다(오류 안내).

const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// 순수 JS inflate(raw deflate) — 브라우저 DecompressionStream은 오류 시 "Failed to fetch"처럼 불명확한 메시지를 내고
// 끝부분 여분 데이터에도 민감하므로, 직접 구현한 것을 기본으로 쓴다.
const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258]
const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0]
const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577]
const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13]
const CLORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]
function mkTree(lens) {
  const count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(lens.length)
  lens.forEach((l) => count[l]++); count[0] = 0
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1]
  lens.forEach((l, i) => { if (l) sym[offs[l]++] = i })
  return { count, sym }
}
let FIXED = null
export function inflateRawSync(src) {
  let pos = 0, bitbuf = 0, bitcnt = 0
  let out = new Uint8Array(Math.max(1024, src.length * 4)), o = 0
  const need = (n) => { if (o + n > out.length) { const b = new Uint8Array(Math.max(out.length * 2, o + n)); b.set(out.subarray(0, o)); out = b } }
  const bits = (n) => { while (bitcnt < n) { if (pos >= src.length) throw new Error('압축 데이터가 끝났습니다.'); bitbuf |= src[pos++] << bitcnt; bitcnt += 8 } const v = bitbuf & ((1 << n) - 1); bitbuf >>>= n; bitcnt -= n; return v }
  const decode = (t) => { let code = 0, first = 0, index = 0; for (let len = 1; len < 16; len++) { code |= bits(1); const c = t.count[len]; if (code - c < first) return t.sym[index + (code - first)]; index += c; first += c; first <<= 1; code <<= 1 } throw new Error('압축 데이터가 손상되었습니다.') }
  const codes = (lt, dt) => {
    for (;;) {
      const s = decode(lt)
      if (s < 256) { need(1); out[o++] = s } else if (s === 256) return
      else {
        const si = s - 257; if (si >= 29) throw new Error('압축 데이터가 손상되었습니다.')
        const len = LBASE[si] + bits(LEXT[si]); const ds = decode(dt); if (ds >= 30) throw new Error('압축 데이터가 손상되었습니다.')
        const dist = DBASE[ds] + bits(DEXT[ds]); if (dist > o) throw new Error('압축 데이터가 손상되었습니다.')
        need(len); for (let i = 0; i < len; i++) { out[o] = out[o - dist]; o++ }
      }
    }
  }
  let last = 0
  while (!last) {
    last = bits(1); const type = bits(2)
    if (type === 0) {
      bitbuf = 0; bitcnt = 0
      const len = src[pos] | (src[pos + 1] << 8); pos += 4
      need(len); out.set(src.subarray(pos, pos + len), o); o += len; pos += len
    } else if (type === 1) {
      if (!FIXED) { const l = new Array(288).fill(8); for (let i = 144; i < 256; i++) l[i] = 9; for (let i = 256; i < 280; i++) l[i] = 7; FIXED = [mkTree(l), mkTree(new Array(30).fill(5))] }
      codes(FIXED[0], FIXED[1])
    } else if (type === 2) {
      const hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4
      const cl = new Array(19).fill(0); for (let i = 0; i < hclen; i++) cl[CLORD[i]] = bits(3)
      const ct = mkTree(cl); const lens = []
      while (lens.length < hlit + hdist) {
        const s = decode(ct)
        if (s < 16) lens.push(s)
        else { let prev = 0, rep; if (s === 16) { prev = lens[lens.length - 1]; rep = 3 + bits(2) } else if (s === 17) rep = 3 + bits(3); else rep = 11 + bits(7); for (let i = 0; i < rep; i++) lens.push(prev) }
      }
      codes(mkTree(lens.slice(0, hlit)), mkTree(lens.slice(hlit)))
    } else throw new Error('압축 데이터가 손상되었습니다.')
  }
  return out.subarray(0, o)
}
async function inflateRaw(u8) {
  try { return inflateRawSync(u8) } catch (e) {
    if (typeof DecompressionStream === 'undefined') throw e
    try {
      const ds = new DecompressionStream('deflate-raw'); const w = ds.writable.getWriter(); w.write(u8).catch(() => {}); w.close().catch(() => {})
      return new Uint8Array(await new Response(ds.readable).arrayBuffer())
    } catch { throw new Error('한글 파일의 압축을 풀지 못했습니다. 파일이 손상되었거나 지원하지 않는 형식입니다.') }
  }
}

const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s) }
const sniffImage = (u8) => {
  if (u8[0] === 0xff && u8[1] === 0xd8) return 'image/jpeg'
  if (u8[0] === 0x89 && u8[1] === 0x50) return 'image/png'
  if (u8[0] === 0x47 && u8[1] === 0x49) return 'image/gif'
  if (u8[0] === 0x42 && u8[1] === 0x4d) return 'image/bmp'
  return ''
}
const imgTag = (u8) => { const t = sniffImage(u8); return t && t !== 'image/bmp' ? `<p><img src="data:${t};base64,${b64(u8)}"></p>` : '<p><i>[그림]</i></p>' }

// ───────────────────────── OLE(CFB) 최소 리더 ─────────────────────────
function readCfb(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const sig = [0xd0, 0xcf, 0x11, 0xe0]
  if (!sig.every((b, i) => buf[i] === b)) throw new Error('한글(.hwp) 형식이 아닙니다.')
  const secSize = 1 << dv.getUint16(30, true), miniSize = 1 << dv.getUint16(32, true)
  const nFat = dv.getUint32(44, true), dirStart = dv.getUint32(48, true), miniCutoff = dv.getUint32(56, true)
  const miniFatStart = dv.getUint32(60, true), nMiniFat = dv.getUint32(64, true), difStart = dv.getUint32(68, true), nDif = dv.getUint32(72, true)
  const sec = (n) => buf.subarray((n + 1) * secSize, (n + 2) * secSize)
  const difat = []
  for (let i = 0; i < 109; i++) { const v = dv.getUint32(76 + i * 4, true); if (v < 0xfffffffa) difat.push(v) }
  let d = difStart
  for (let k = 0; k < nDif && d < 0xfffffffa; k++) {
    const s = sec(d), sdv = new DataView(s.buffer, s.byteOffset, s.byteLength)
    for (let i = 0; i < secSize / 4 - 1; i++) { const v = sdv.getUint32(i * 4, true); if (v < 0xfffffffa) difat.push(v) }
    d = sdv.getUint32(secSize - 4, true)
  }
  const fat = []
  difat.slice(0, nFat).forEach((n) => { const s = sec(n), sdv = new DataView(s.buffer, s.byteOffset, s.byteLength); for (let i = 0; i < secSize / 4; i++) fat.push(sdv.getUint32(i * 4, true)) })
  const chain = (start, table) => { const out = []; let n = start; const seen = new Set(); while (n < 0xfffffffa && !seen.has(n)) { seen.add(n); out.push(n); n = table[n] } return out }
  const readChain = (start, size) => { const ch = chain(start, fat); const out = new Uint8Array(ch.length * secSize); ch.forEach((n, i) => out.set(sec(n), i * secSize)); return size != null ? out.subarray(0, size) : out }
  const dir = readChain(dirStart)
  const entries = []
  for (let i = 0; i + 128 <= dir.length; i += 128) {
    const ddv = new DataView(dir.buffer, dir.byteOffset + i, 128)
    const nl = ddv.getUint16(64, true); if (!nl) { entries.push(null); continue }
    let name = ''; for (let k = 0; k < nl / 2 - 1; k++) name += String.fromCharCode(ddv.getUint16(k * 2, true))
    entries.push({ name, type: dir[i + 66], left: ddv.getUint32(68, true), right: ddv.getUint32(72, true), child: ddv.getUint32(76, true), start: ddv.getUint32(116, true), size: ddv.getUint32(120, true) })
  }
  const root = entries[0]
  const miniFat = []
  if (nMiniFat) { const m = readChain(miniFatStart); const mdv = new DataView(m.buffer, m.byteOffset, m.byteLength); for (let i = 0; i < m.length / 4; i++) miniFat.push(mdv.getUint32(i * 4, true)) }
  const miniStream = root && root.size ? readChain(root.start, root.size) : new Uint8Array(0)
  const stream = (e) => {
    if (e.size < miniCutoff) { const ch = chain(e.start, miniFat); const out = new Uint8Array(ch.length * miniSize); ch.forEach((n, i) => out.set(miniStream.subarray(n * miniSize, (n + 1) * miniSize), i * miniSize)); return out.subarray(0, e.size) }
    return readChain(e.start, e.size)
  }
  // 경로 → 엔트리 (디렉터리 트리 순회)
  const files = {}
  const walk = (idx, prefix) => {
    if (idx >= entries.length || idx === 0xffffffff || !entries[idx]) return
    const e = entries[idx]
    walk(e.left, prefix); walk(e.right, prefix)
    const path = prefix + e.name
    if (e.type === 2) files[path] = e
    else if (e.type === 1) walk(e.child, path + '/')
  }
  walk(root.child, '')
  return { files, read: (path) => (files[path] ? stream(files[path]) : null) }
}

// ───────────────────────── HWP 5 레코드 ─────────────────────────
function parseRecords(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  const recs = []; let p = 0
  while (p + 4 <= u8.length) {
    const h = dv.getUint32(p, true); p += 4
    const tag = h & 0x3ff, level = (h >> 10) & 0x3ff; let size = h >>> 20
    if (size === 0xfff) { size = dv.getUint32(p, true); p += 4 }
    recs.push({ tag, level, data: u8.subarray(p, p + size) }); p += size
  }
  return recs
}
const TAG = { PARA_HEADER: 66, PARA_TEXT: 67, CTRL_HEADER: 71, LIST_HEADER: 72, TABLE: 77, SHAPE_PICTURE: 85 }
const EXT_CTRL = new Set([1, 2, 3, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23]), INLINE_CTRL = new Set([4, 5, 6, 7, 8, 9, 19, 20])

function paraText(data) {
  let s = ''
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
  for (let i = 0; i + 2 <= data.length;) {
    const c = dv.getUint16(i, true)
    if (c === 9) { s += ' '; i += 16; continue }
    if (EXT_CTRL.has(c) || INLINE_CTRL.has(c)) { i += 16; continue }
    i += 2
    if (c === 10) s += '\n'
    else if (c === 13 || c === 0) { /* 문단 끝 */ }
    else if (c === 24) s += '-'
    else if (c === 30 || c === 31) s += ' '
    else if (c < 32) { /* 기타 제어문자 */ }
    else s += String.fromCharCode(c)
  }
  return s
}
const ctrlId = (d) => String.fromCharCode(d[3], d[2], d[1], d[0])

// 하위 레코드 구간 [i, end)에서 level == lvl 인 문단들을 읽는다
function readParas(recs, i, end, lvl, ctx) {
  const blocks = []
  while (i < end) {
    if (recs[i].tag !== TAG.PARA_HEADER || recs[i].level !== lvl) { i++; continue }
    let j = i + 1
    while (j < end && recs[j].level > lvl) j++
    let text = ''
    const sub = []
    for (let k = i + 1; k < j; k++) {
      const r = recs[k]
      if (r.level === lvl + 1 && r.tag === TAG.PARA_TEXT) text += paraText(r.data)
      else if (r.level === lvl + 1 && r.tag === TAG.CTRL_HEADER) {
        let e = k + 1; while (e < j && recs[e].level > lvl + 1) e++
        sub.push({ id: ctrlId(r.data), from: k + 1, to: e }); k = e - 1
      }
    }
    const tx = text.replace(/ /g, ' ').trim()
    if (tx) blocks.push({ type: 'p', text })
    sub.forEach((c) => {
      if (c.id === 'tbl ') { const t = readTable(recs, c.from, c.to, lvl + 2, ctx); if (t) blocks.push(t) }
      else if (c.id === 'gso ') { for (let k = c.from; k < c.to; k++) if (recs[k].tag === TAG.SHAPE_PICTURE) blocks.push({ type: 'img', rec: recs[k] }) }
    })
    i = j
  }
  return blocks
}

function readTable(recs, from, to, lvl, ctx) {
  let rows = 0, cols = 0
  const heads = []
  for (let k = from; k < to; k++) {
    if (recs[k].level !== lvl) continue
    if (recs[k].tag === TAG.TABLE) { const dv = new DataView(recs[k].data.buffer, recs[k].data.byteOffset, recs[k].data.byteLength); rows = dv.getUint16(4, true); cols = dv.getUint16(6, true) }
    else if (recs[k].tag === TAG.LIST_HEADER) heads.push(k)
  }
  if (!rows || !cols || !heads.length) return null
  const cells = heads.map((h, n) => {
    const d = recs[h].data, dv = new DataView(d.buffer, d.byteOffset, d.byteLength)
    const col = dv.getUint16(8, true), row = dv.getUint16(10, true), cs = dv.getUint16(12, true) || 1, rs = dv.getUint16(14, true) || 1
    const next = n + 1 < heads.length ? heads[n + 1] : to
    return { col, row, cs, rs, blocks: readParas(recs, h + 1, next, lvl, ctx) }
  })
  return { type: 'table', rows, cols, cells }
}

const blocksHtml = (blocks, ctx) => blocks.map((b) => {
  if (b.type === 'p') return `<p>${esc(b.text).replace(/\n/g, '<br>')}</p>`
  if (b.type === 'img') return ctx.picture(b.rec)
  if (b.type === 'table') {
    const grid = Array.from({ length: b.rows }, () => [])
    b.cells.slice().sort((x, y) => x.row - y.row || x.col - y.col).forEach((c) => { if (grid[c.row]) grid[c.row].push(c) })
    return `<table border="1"><tbody>${grid.map((r) => `<tr>${r.map((c) => {
      const inner = c.blocks.map((q) => (q.type === 'p' ? esc(q.text).replace(/\n/g, '<br>') : blocksHtml([q], ctx))).join('<br>')
      return `<td${c.cs > 1 ? ` colspan="${c.cs}"` : ''}${c.rs > 1 ? ` rowspan="${c.rs}"` : ''}>${inner}</td>`
    }).join('')}</tr>`).join('')}</tbody></table>`
  }
  return ''
}).join('')

async function hwp5ToHtml(buf, opts) {
  const cfb = readCfb(buf)
  const fh = cfb.read('FileHeader')
  if (!fh) throw new Error('한글 문서 정보를 찾지 못했습니다.')
  const flags = new DataView(fh.buffer, fh.byteOffset, fh.byteLength).getUint32(36, true)
  if (flags & 2) throw new Error('암호가 설정된 한글 문서는 읽을 수 없습니다. 한글에서 암호를 해제한 뒤 다시 올려 주세요.')
  if (flags & 4) throw new Error('배포용 문서는 읽을 수 없습니다. 한글에서 "배포용 문서 해제" 또는 .docx로 저장해 올려 주세요.')
  const compressed = !!(flags & 1)
  const secNames = Object.keys(cfb.files).filter((n) => /^BodyText\/Section\d+$/.test(n)).sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')))
  if (!secNames.length) throw new Error('본문을 찾지 못했습니다.')
  // 그림: BinData 스트림(이름 순) — 그림 컨트롤이 가리키는 번호로 연결
  const binNames = Object.keys(cfb.files).filter((n) => /^BinData\//.test(n)).sort()
  const binCache = {}
  const getBin = async (id) => {
    const key = String(id)
    if (key in binCache) return binCache[key]
    const name = binNames.find((n) => new RegExp('^BinData/BIN0*' + id.toString(16).toUpperCase() + '\\.', 'i').test(n)) || binNames.find((n) => new RegExp('^BinData/BIN0*' + id + '\\.', 'i').test(n))
    let out = null
    if (name) {
      let u8 = cfb.read(name)
      if (!sniffImage(u8)) { try { u8 = await inflateRaw(u8) } catch { /* 그대로 */ } }
      out = u8
    }
    binCache[key] = out; return out
  }
  let html = ''
  let imgCount = 0, imgFail = 0
  for (const name of secNames) {
    let u8 = cfb.read(name)
    if (compressed) u8 = await inflateRaw(u8)
    const recs = parseRecords(u8)
    const pending = []
    const ctx = { picture: (rec) => { const idx = pending.length; pending.push(rec); return `@@PIC${idx}@@` } }
    const blocks = readParas(recs, 0, recs.length, 0, ctx)
    let part = blocksHtml(blocks, ctx)
    for (let i = 0; i < pending.length; i++) {
      const d = pending[i].data, dv = new DataView(d.buffer, d.byteOffset, d.byteLength)
      let id = d.length >= 73 ? dv.getUint16(71, true) : 0
      let u = id ? await getBin(id) : null
      imgCount++
      if (!u) { imgFail++; part = part.replace(`@@PIC${i}@@`, '<p><i>[그림]</i></p>') } else part = part.replace(`@@PIC${i}@@`, imgTag(u))
    }
    html += part
    opts && opts.onProgress && opts.onProgress(secNames.indexOf(name) + 1, secNames.length)
  }
  return { html, images: imgCount, imagesMissed: imgFail }
}

// ───────────────────────── HWPX (ZIP + XML) ─────────────────────────
async function readZip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) throw new Error('올바른 한글(.hwpx) 파일이 아닙니다.')
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true)
  const files = {}
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true)
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl))
    files[name] = { method, csize, off }
    p += 46 + nl + el + cl
  }
  return { files, read: async (name) => {
    const f = files[name]; if (!f) return null
    const ln = dv.getUint16(f.off + 26, true), le = dv.getUint16(f.off + 28, true)
    const data = buf.subarray(f.off + 30 + ln + le, f.off + 30 + ln + le + f.csize)
    return f.method === 0 ? data : inflateRaw(data)
  } }
}

async function hwpxToHtml(buf) {
  const zip = await readZip(buf)
  const secs = Object.keys(zip.files).filter((n) => /^Contents\/section\d+\.xml$/i.test(n)).sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')))
  if (!secs.length) throw new Error('본문을 찾지 못했습니다.')
  const binMap = {}
  const imgOf = async (ref) => {
    if (ref in binMap) return binMap[ref]
    const name = Object.keys(zip.files).find((n) => new RegExp('^BinData/' + ref.replace(/[^\w.-]/g, '') + '(\\.|$)', 'i').test(n))
    binMap[ref] = name ? await zip.read(name) : null
    return binMap[ref]
  }
  const local = (el) => el.localName || el.nodeName.replace(/^.*:/, '')
  const walkP = async (p) => {
    // 문단 안의 글자·표·그림을 순서대로 모은다
    let text = ''; const after = []
    const visit = async (el) => {
      for (const ch of Array.from(el.childNodes)) {
        if (ch.nodeType !== 1) continue
        const n = local(ch)
        if (n === 't') text += ch.textContent
        else if (n === 'lineBreak') text += '\n'
        else if (n === 'tab') text += ' '
        else if (n === 'tbl') after.push(await tableHtml(ch))
        else if (n === 'pic') { const im = ch.getElementsByTagName('*'); let ref = ''; for (const x of Array.from(im)) if (local(x) === 'img') ref = x.getAttribute('binaryItemIDRef') || ref; const u = ref ? await imgOf(ref) : null; after.push(u ? imgTag(u) : '<p><i>[그림]</i></p>') }
        else if (n === 'p') { /* 중첩 문단은 표 셀에서 처리 */ }
        else await visit(ch)
      }
    }
    await visit(p)
    return (text.trim() ? `<p>${esc(text).replace(/\n/g, '<br>')}</p>` : '') + after.join('')
  }
  const tableHtml = async (tbl) => {
    const rows = []
    for (const tr of Array.from(tbl.childNodes).filter((x) => x.nodeType === 1 && local(x) === 'tr')) {
      const cells = []
      for (const tc of Array.from(tr.childNodes).filter((x) => x.nodeType === 1 && local(x) === 'tc')) {
        let cs = 1, rs = 1
        for (const x of Array.from(tc.getElementsByTagName('*'))) if (local(x) === 'cellSpan') { cs = Number(x.getAttribute('colSpan')) || 1; rs = Number(x.getAttribute('rowSpan')) || 1; break }
        const sub = Array.from(tc.getElementsByTagName('*')).find((x) => local(x) === 'subList')
        let inner = ''
        if (sub) for (const p of Array.from(sub.childNodes).filter((x) => x.nodeType === 1 && local(x) === 'p')) inner += (await walkP(p)).replace(/^<p>|<\/p>$/g, '').replace(/<\/p><p>/g, '<br>') + '<br>'
        cells.push(`<td${cs > 1 ? ` colspan="${cs}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''}>${inner.replace(/(<br>)+$/, '')}</td>`)
      }
      rows.push(`<tr>${cells.join('')}</tr>`)
    }
    return `<table border="1"><tbody>${rows.join('')}</tbody></table>`
  }
  let html = ''
  for (const name of secs) {
    const xml = new TextDecoder().decode(await zip.read(name))
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    const root = doc.documentElement
    for (const p of Array.from(root.childNodes).filter((x) => x.nodeType === 1 && local(x) === 'p')) html += await walkP(p)
  }
  return { html, images: Object.keys(binMap).length, imagesMissed: 0 }
}

/** 한글 파일 → { html, images, imagesMissed } */
export async function hwpFileToHtml(file, opts = {}) {
  const buf = new Uint8Array(await file.arrayBuffer())
  if (buf[0] === 0x50 && buf[1] === 0x4b) return hwpxToHtml(buf)
  return hwp5ToHtml(buf, opts)
}
