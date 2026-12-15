// src/pages/risk/RiskReportPanel.jsx
// 위험관리 보고서 — 제품별 목차·본문(표·그림 포함) 작성, 보고서 전체 붙여넣기/파일 불러오기, 수정 이력(계정) 기록
import React, { useState, useMemo, useEffect } from 'react'
import RichTextEditor from '../../components/RichTextEditor'
import RichView from '../../components/RichView'
import { pdfFileToHtml } from '../../lib/pdfImport'
import { hwpFileToHtml } from '../../lib/hwpImport'
import { RICH_CSS, sanitizeHtml, imageFileToDataUrl, escapeHtml } from '../../lib/richText'
import { loadReport, listDocs, addDoc, removeDoc, docKeyOf, commit, newSection, standardSections, splitReportHtml, stripImages, actor, KIND_LABEL } from '../../lib/riskReport'

const fmt = (iso) => { const d = new Date(iso); if (isNaN(d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` }
const who = (b) => (b && (b.name ? `${b.name} (${b.email || ''})` : b.email)) || '—'
const ACTION = { import: '전체 붙여넣기', edit: '내용 수정', add: '목차 추가', remove: '목차 삭제', reorder: '순서 변경', rename: '제목 변경', meta: '문서정보 변경', template: '표준 목차 생성' }

function loadMammoth() {
  if (window.mammoth) return Promise.resolve(window.mammoth)
  return new Promise((resolve, reject) => {
    const sc = document.createElement('script')
    sc.src = 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js'
    sc.onload = () => resolve(window.mammoth)
    sc.onerror = () => reject(new Error('문서 변환 모듈(mammoth) 로드 실패 — 네트워크를 확인하세요.'))
    document.head.appendChild(sc)
  })
}
// 큰 그림은 저장 용량을 위해 줄인다
async function shrinkImages(html, { minLen = 40000, maxW = 900, q = 0.68 } = {}) {
  const doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html')
  for (const img of Array.from(doc.querySelectorAll('img'))) {
    const src = img.getAttribute('src') || ''
    if (!/^data:image\//.test(src) || src.length < minLen || /gif|svg/.test(src.slice(0, 20))) continue
    try { const blob = await (await fetch(src)).blob(); const out = await imageFileToDataUrl(new File([blob], 'x.png', { type: blob.type }), maxW, q); if (out.length < src.length) img.setAttribute('src', out) } catch { /* 원본 유지 */ }
  }
  return doc.body.innerHTML
}

export default function RiskReportPanel({ productKey: baseKey, productLabel, kind = 'report' }) {
  const docName = KIND_LABEL[kind] || KIND_LABEL.report
  const [docId, setDocId] = useState('main')
  const [docs, setDocs] = useState(() => listDocs(baseKey, kind))
  const productKey = docKeyOf(baseKey, docId)
  useEffect(() => { setDocId('main'); setDocs(listDocs(baseKey, kind)) }, [baseKey, kind])
  const refreshDocs = () => setDocs(listDocs(baseKey, kind))
  const onAddDoc = () => {
    const name = window.prompt(`추가할 ${docName}의 이름을 입력하세요.\n(예: 세척 밸리데이션, 포장 밸리데이션, 추가 위험관리 보고서 등)`, '')
    if (!name || !name.trim()) return
    const id = addDoc(baseKey, kind, name.trim()); if (!id) { alert('저장 공간이 부족해 추가하지 못했습니다.'); return }
    setDocId(id); refreshDocs()
  }
  const onRemoveDoc = () => {
    if (docId === 'main') return
    if (!window.confirm('이 문서를 삭제할까요? 내용과 변경 이력이 모두 삭제되며 되돌릴 수 없습니다.')) return
    removeDoc(baseKey, kind, docId); setDocId('main'); refreshDocs()
  }
  const [report, setReport] = useState(() => loadReport(productKey, kind))
  const [selId, setSelId] = useState(null)
  const [mode, setMode] = useState('edit') // edit | full | history
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ title: '', html: '' })
  const [importOpen, setImportOpen] = useState(false)
  const [importHtml, setImportHtml] = useState('')
  const [importMode, setImportMode] = useState('replace')
  const [parsed, setParsed] = useState(null)
  const [busy, setBusy] = useState('')
  const [openHist, setOpenHist] = useState(null)
  useEffect(() => { setReport(loadReport(productKey, kind)); setSelId(null); setEditing(false); setMode('edit') }, [productKey, kind])

  const sections = report.sections
  const sel = sections.find((s) => s.id === selId) || sections[0] || null
  useEffect(() => { if (!selId && sections[0]) setSelId(sections[0].id) }, [sections.length]) // eslint-disable-line

  const persist = (next, entry) => {
    const r = commit(productKey, next, entry, kind)
    if (!r.ok) { alert('저장 공간이 부족해 저장하지 못했습니다. 큰 그림을 줄이거나 불필요한 내용을 정리해 주세요.'); return false }
    setReport(r.report); return true
  }
  const askNote = (def) => { const n = window.prompt('변경 사유를 입력하세요. (변경 이력에 내 계정·일시와 함께 기록됩니다)', def || ''); return n === null ? null : (n.trim() || def || '') }

  // ───── 문서정보
  const setMeta = (k, v) => setReport((r) => ({ ...r, meta: { ...r.meta, [k]: v } }))
  const saveMeta = () => { const note = askNote('문서정보(문서번호·개정번호·시행일) 변경'); if (note === null) return; if (persist(report, { action: 'meta', note, rev: report.meta.rev, titles: [] })) refreshDocs() }

  // ───── 섹션 편집
  const startEdit = () => { if (!sel) return; setDraft({ title: sel.title, html: sel.html }); setEditing(true) }
  const saveEdit = () => {
    const note = askNote('내용 수정'); if (note === null) return
    const changedTitle = draft.title.trim() !== sel.title
    const next = { ...report, sections: sections.map((s) => (s.id === sel.id ? { ...s, title: draft.title.trim() || s.title, html: draft.html } : s)) }
    if (persist(next, { action: changedTitle && draft.html === sel.html ? 'rename' : 'edit', note, rev: report.meta.rev, titles: [`${sel.no}. ${draft.title.trim() || sel.title}`], before: { [sel.id]: stripImages(sel.html) } })) setEditing(false)
  }
  const addSection = () => {
    const title = window.prompt('추가할 목차 제목'); if (!title || !title.trim()) return
    const s = newSection(sections.filter((x) => x.no > 0).length + 1, title.trim(), '')
    if (persist({ ...report, sections: [...sections, s] }, { action: 'add', note: `목차 추가: ${title.trim()}`, rev: report.meta.rev, titles: [title.trim()] })) { setSelId(s.id); setEditing(false) }
  }
  const removeSection = () => {
    if (!sel || !window.confirm(`"${sel.title}" 목차와 내용을 삭제할까요? (삭제 전 내용은 변경 이력에 남습니다)`)) return
    const note = askNote('목차 삭제'); if (note === null) return
    const rest = sections.filter((s) => s.id !== sel.id)
    if (persist({ ...report, sections: rest }, { action: 'remove', note, rev: report.meta.rev, titles: [sel.title], before: { [sel.id]: stripImages(sel.html) } })) { setSelId(rest[0] ? rest[0].id : null); setEditing(false) }
  }
  const move = (d) => {
    const i = sections.findIndex((s) => s.id === sel.id), j = i + d
    if (j < 0 || j >= sections.length) return
    const n = sections.slice(); [n[i], n[j]] = [n[j], n[i]]
    persist({ ...report, sections: n }, { action: 'reorder', note: `순서 변경: ${sel.title}`, rev: report.meta.rev, titles: [sel.title] })
  }
  const useTemplate = () => {
    if (sections.length && !window.confirm('현재 목차가 있습니다. 표준 목차 12개를 뒤에 추가할까요? (실제 사용 중인 문서가 있으면 "전체 붙여넣기"로 대체하세요)')) return
    const add = standardSections(kind)
    persist({ ...report, sections: [...sections, ...add] }, { action: 'template', note: `${docName} 표준 목차(12개 장) 생성`, rev: report.meta.rev, titles: add.map((s) => s.title) })
  }

  // ───── 전체 붙여넣기 / 파일 불러오기
  const analyze = async () => {
    const html = sanitizeHtml(importHtml)
    if (!html.replace(/<[^>]*>/g, '').trim() && !/<img|<table/i.test(html)) { alert('붙여넣은 내용이 없습니다.'); return }
    setBusy('분석 중…')
    const shrunk = await shrinkImages(html)
    const secs = splitReportHtml(shrunk)
    setParsed(secs.length ? secs : [{ no: 1, title: '붙여넣은 내용', html: shrunk }])
    setBusy('')
  }
  const kb = (n) => Math.round(n / 1024).toLocaleString() + 'KB'
  const docBytes = sections.reduce((m, x) => m + (x.html || '').length, 0)
  const slimAll = async () => {
    if (!sections.length) return
    if (!window.confirm(`이 문서의 그림을 줄여 저장 용량을 낮춥니다. (현재 약 ${kb(docBytes)})\n그림 화질이 약간 낮아질 수 있으며, 변경 이력에 기록됩니다. 진행할까요?`)) return
    setBusy('그림 용량 줄이는 중…')
    try {
      const next = []
      for (const x of sections) next.push({ ...x, html: await shrinkImages(x.html || '', { minLen: 20000, maxW: 800, q: 0.62 }) })
      const after = next.reduce((m, x) => m + (x.html || '').length, 0)
      if (after >= docBytes) { alert('줄일 수 있는 그림이 없습니다.'); setBusy(''); return }
      persist({ ...report, sections: next }, { action: 'edit', note: `그림 용량 줄이기 (${kb(docBytes)} → ${kb(after)})`, rev: report.meta.rev, titles: [] })
    } catch (err) { alert(err.message || '그림을 줄이지 못했습니다.') }
    setBusy('')
  }
  const onFile = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''
    if (!f) return
    setBusy('파일 읽는 중…')
    try {
      let html = ''
      if (/\.docx$/i.test(f.name)) { const m = await loadMammoth(); html = (await m.convertToHtml({ arrayBuffer: await f.arrayBuffer() })).value }
      else if (/\.html?$/i.test(f.name)) { html = await f.text() }
      else if (/\.hwpx?$/i.test(f.name)) {
        setBusy('한글 파일 분석 중…')
        const res = await hwpFileToHtml(f, { onProgress: (n, t) => setBusy(`한글 파일 분석 중… ${n}/${t}`) })
        html = res.html
        if (res.imagesMissed) alert(`그림 ${res.imagesMissed}개는 가져오지 못해 [그림]으로 표시했습니다. 필요하면 해당 위치에 그림을 직접 넣어 주세요.`)
      }
      else if (/\.pdf$/i.test(f.name)) {
        const res = await pdfFileToHtml(f, { imagePages: 'auto', onProgress: (n, t) => setBusy(`PDF 분석 중… ${n}/${t}쪽`) })
        html = res.html
        if (res.scanned) alert('글자가 없는 스캔본 PDF로 보여 쪽 이미지로 불러왔습니다. 글자 인식(OCR)은 되지 않으니 .docx 원본이 있으면 그것을 권장합니다.')
      }
      else { alert('.hwp, .hwpx, .docx, .pdf, .html 파일만 불러올 수 있습니다.'); setBusy(''); return }
      setImportHtml(sanitizeHtml(html)); setParsed(null)
    } catch (err) {
      const m = String((err && err.message) || '')
      console.error('[파일 불러오기 실패]', f.name, err)
      alert(/failed to fetch|networkerror|load failed/i.test(m) ? `"${f.name}" 파일을 읽는 중 오류가 났습니다(${m}). 파일이 손상되었거나 외부 모듈을 불러오지 못한 경우입니다. 다시 시도해도 같으면 .docx 또는 PDF로 저장해 올리거나, 내용을 복사해 아래 입력칸에 붙여넣어 주세요.` : (m || '파일을 읽지 못했습니다.'))
    }
    setBusy('')
  }
  const applyImport = () => {
    if (!parsed || !parsed.length) return
    const note = askNote(docName + ' 전체 붙여넣기'); if (note === null) return
    const made = parsed.map((p) => newSection(p.no, p.title, p.html))
    const next = importMode === 'replace' ? { ...report, sections: made } : { ...report, sections: [...sections, ...made] }
    const before = importMode === 'replace' ? Object.fromEntries(sections.map((s) => [s.id, stripImages(s.html)])) : undefined
    if (persist(next, { action: 'import', note: `${note} (${importMode === 'replace' ? '기존 내용 대체' : '뒤에 추가'}, ${made.length}개 목차)`, rev: report.meta.rev, titles: made.map((s) => (s.no ? `${s.no}. ` : '') + s.title), before })) {
      setImportOpen(false); setImportHtml(''); setParsed(null); setSelId(made[0] ? made[0].id : null); setMode('edit')
    }
  }

  // ───── 인쇄
  const print = () => {
    const toc = sections.map((s) => `<div>${s.no ? s.no + '. ' : ''}${escapeHtml(s.title)}</div>`).join('')
    const body = sections.map((s) => `<h2>${s.no ? s.no + '. ' : ''}${escapeHtml(s.title)}</h2><div>${sanitizeHtml(s.html)}</div>`).join('')
    const rows = report.history.filter((h) => h.action !== 'reorder').map((h) => `<tr><td>${escapeHtml(h.rev || '')}</td><td>${fmt(h.at).slice(0, 10)}</td><td>${escapeHtml(h.note || '')}</td><td>${escapeHtml(who(h.by))}</td></tr>`).join('')
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(report.meta.title)}</title><style>body{font-family:sans-serif;padding:24px;max-width:900px;margin:auto;font-size:12.5px}h1{text-align:center}h2{border-bottom:2px solid #1a4731;padding-bottom:4px;margin-top:28px}.m{text-align:center;color:#555;margin-bottom:18px}${RICH_CSS}table.h td,table.h th{border:1px solid #9aa5a0;padding:4px 6px;font-size:11.5px}</style></head><body><h1>${escapeHtml(report.meta.title)}${productLabel ? ' — ' + escapeHtml(productLabel) : ''}</h1><div class="m">문서번호: ${escapeHtml(report.meta.docNo || '')} | 개정번호: ${escapeHtml(report.meta.rev || '')} | 시행일: ${escapeHtml(report.meta.effectiveDate || '')}</div><h3>개정이력</h3><table class="h" style="width:100%"><tr><th>개정번호</th><th>일자</th><th>사유·내용</th><th>작성 계정</th></tr>${rows || '<tr><td colspan=4>-</td></tr>'}</table><h3>목차</h3>${toc}${body}</body></html>`
    const w = window.open('', '_blank', 'width=900,height=700'); if (!w) { alert('팝업이 차단되었습니다.'); return }
    w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 600)
  }

  const tab = (id, label) => (
    <button onClick={() => { setMode(id); setEditing(false) }} className="px-3 py-1.5 rounded-lg text-[12.5px]" style={{ background: mode === id ? 'var(--moss)' : 'var(--bg-soft)', color: mode === id ? '#fff' : 'var(--ink-mute)', fontWeight: 600 }}>{label}</button>
  )
  const inp = 'input-base text-[12.5px] w-full'
  const secLabel = (s) => (s.no ? s.no + '. ' : '') + s.title

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {docs.map((d) => (
          <button key={d.id} onClick={() => setDocId(d.id)} className="px-3 py-1.5 rounded-lg text-[12.5px]" style={{ background: docId === d.id ? 'var(--moss)' : 'var(--bg-soft)', color: docId === d.id ? '#fff' : 'var(--ink-mute)', fontWeight: 600 }}>{d.name}</button>
        ))}
        <button onClick={onAddDoc} className="btn-ghost text-[12.5px]">＋ {docName} 추가</button>
        {docId !== 'main' && <button onClick={onRemoveDoc} className="text-[12px] px-2 py-1" style={{ color: 'var(--rust)' }}>이 문서 삭제</button>}
      </div>
      <div className="card-base p-3">
        <div className="grid md:grid-cols-[1.3fr_1.6fr_110px_150px_auto] gap-2 items-end">
          <div><div className="text-[10.5px]" style={{ color: 'var(--ink-faint)' }}>문서번호</div><input className={inp} value={report.meta.docNo} onChange={(e) => setMeta('docNo', e.target.value)} placeholder="예: MR-RM-701" /></div>
          <div><div className="text-[10.5px]" style={{ color: 'var(--ink-faint)' }}>문서 제목</div><input className={inp} value={report.meta.title} onChange={(e) => setMeta('title', e.target.value)} /></div>
          <div><div className="text-[10.5px]" style={{ color: 'var(--ink-faint)' }}>개정번호</div><input className={inp} value={report.meta.rev} onChange={(e) => setMeta('rev', e.target.value)} /></div>
          <div><div className="text-[10.5px]" style={{ color: 'var(--ink-faint)' }}>시행일</div><input type="date" className={inp} value={report.meta.effectiveDate} onChange={(e) => setMeta('effectiveDate', e.target.value)} /></div>
          <button onClick={saveMeta} className="btn-ghost text-[12px]">문서정보 저장</button>
        </div>
        <div className="flex gap-2 mt-3 flex-wrap items-center">
          {tab('edit', '목차별 작성·수정')}{tab('full', '전체 보기')}{tab('history', `수정 이력 (${report.history.length})`)}
          <span className="flex-1" />
          <button onClick={() => { setImportOpen((v) => !v); setParsed(null) }} className="btn-primary text-[12.5px]">📋 {docName} 전체 붙여넣기·불러오기</button>
          <button onClick={slimAll} className="btn-ghost text-[12.5px]" disabled={!!busy}>🗜 그림 용량 줄이기</button>
          <span className="text-[11.5px]" style={{ color: docBytes > 1500000 ? 'var(--rust)' : 'var(--ink-faint)' }}>문서 용량 {kb(docBytes)}{docBytes > 1500000 ? ' — 큽니다. "그림 용량 줄이기"를 눌러 주세요' : ''}</span>
          <button onClick={print} className="btn-ghost text-[12px]">인쇄/PDF</button>
        </div>
      </div>

      {importOpen && (
        <div className="card-base p-4" style={{ border: '2px solid var(--moss)' }}>
          <div className="text-[13px] font-semibold mb-1" style={{ color: 'var(--moss)' }}>{docName} 전체 붙여넣기</div>
          <div className="text-[12px] mb-2" style={{ color: 'var(--ink-mute)' }}>
            한글(HWP)·Word 문서에서 <b>전체 선택(Ctrl+A) → 복사(Ctrl+C)</b> 후 아래 칸에 <b>붙여넣기(Ctrl+V)</b> 하세요. 표·서식이 유지되고, "1. 개요", "2. 목적 및 적용범위"처럼 번호 제목을 기준으로 목차별로 자동 나뉩니다. 붙여넣기에서 그림이 빠지면 나뉜 뒤 해당 목차에서 그림을 추가하세요. 또는 .docx / .html 파일을 올릴 수도 있습니다.
          </div>
          <div className="flex gap-2 items-center mb-2 flex-wrap">
            <label className="btn-ghost text-[12px] cursor-pointer">📄 파일 불러오기 (.hwp / .docx / .pdf / .html)<input type="file" accept=".hwp,.hwpx,.docx,.pdf,.html,.htm" className="hidden" onChange={onFile} /></label>
            <label className="text-[12px] flex items-center gap-1"><input type="radio" checked={importMode === 'replace'} onChange={() => setImportMode('replace')} /> 기존 내용 대체</label>
            <label className="text-[12px] flex items-center gap-1"><input type="radio" checked={importMode === 'append'} onChange={() => setImportMode('append')} /> 기존 뒤에 추가</label>
            {busy && <span className="text-[12px]" style={{ color: 'var(--rust)' }}>{busy}</span>}
          </div>
          <RichTextEditor value={importHtml} onChange={(v) => { setImportHtml(v); setParsed(null) }} minHeight={220} placeholder={`여기에 ${docName} 전체를 붙여넣으세요`} />
          <div className="flex gap-2 mt-2">
            <button onClick={analyze} className="btn-primary text-[12.5px]">목차별로 자동 분리</button>
            <button onClick={() => { setImportOpen(false); setImportHtml(''); setParsed(null) }} className="btn-ghost text-[12.5px]">닫기</button>
          </div>
          {parsed && (
            <div className="mt-3 rounded-lg p-3" style={{ background: 'var(--leaf-soft)' }}>
              <div className="text-[12.5px] font-semibold mb-1">{parsed.length}개 목차로 나뉘었습니다. 확인 후 적용하세요.</div>
              <div className="space-y-0.5 max-h-52 overflow-auto">
                {parsed.map((p, i) => (
                  <div key={i} className="text-[12px] flex gap-2"><span style={{ width: 150 }}>{p.no ? p.no + '. ' : ''}{p.title}</span><span style={{ color: 'var(--ink-faint)' }}>표 {(p.html.match(/<table/gi) || []).length} · 그림 {(p.html.match(/<img/gi) || []).length} · {Math.round(p.html.replace(/<[^>]*>/g, '').length)}자</span></div>
                ))}
              </div>
              <button onClick={applyImport} className="btn-primary text-[12.5px] mt-2">이 내용으로 적용 (이력 기록)</button>
            </div>
          )}
        </div>
      )}

      {mode === 'edit' && (
        <div className="grid md:grid-cols-[230px_1fr] gap-3">
          <div className="card-base p-2">
            <div className="flex items-center justify-between px-1 mb-1">
              <span className="font-mono text-[10px] tracking-[0.15em] uppercase" style={{ color: 'var(--moss)' }}>목차</span>
              <button onClick={addSection} className="text-[11.5px]" style={{ color: 'var(--moss)', fontWeight: 600 }}>+ 추가</button>
            </div>
            {sections.length === 0 && (
              <div className="p-2 text-[12px]" style={{ color: 'var(--ink-faint)' }}>
                목차가 없습니다.<br />위의 "{docName} 전체 붙여넣기" 또는 아래 버튼으로 시작하세요.
                <button onClick={useTemplate} className="btn-ghost text-[11.5px] mt-2 w-full">표준 목차 만들기</button>
              </div>
            )}
            <div className="space-y-0.5 max-h-[60vh] overflow-auto">
              {sections.map((s) => {
                const has = s.html && (s.html.replace(/<[^>]*>/g, '').trim() || /<img|<table/i.test(s.html))
                return (
                  <button key={s.id} onClick={() => { setSelId(s.id); setEditing(false) }} className="w-full text-left px-2 py-1.5 rounded-md text-[12.5px] flex items-center gap-1.5" style={{ background: sel && sel.id === s.id ? 'var(--leaf-soft)' : 'transparent', color: 'var(--ink)', fontWeight: sel && sel.id === s.id ? 600 : 400 }}>
                    <span className="flex-1 min-w-0 truncate">{secLabel(s)}</span>
                    <span style={{ fontSize: 10, color: has ? '#2f8f4e' : '#b8b6ae' }}>{has ? '●' : '○'}</span>
                  </button>
                )
              })}
            </div>
            {sections.length > 0 && <button onClick={useTemplate} className="text-[11px] mt-2 px-1" style={{ color: 'var(--ink-faint)' }}>+ 표준 목차 추가</button>}
          </div>

          <div className="card-base p-4">
            {!sel ? <div className="text-[12.5px] py-10 text-center" style={{ color: 'var(--ink-faint)' }}>왼쪽 목차를 선택하세요.</div> : (
              <>
                <div className="flex items-center gap-2 mb-3 flex-wrap">
                  {editing
                    ? <input className="input-base text-[14px] font-semibold flex-1" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                    : <div className="text-[15px] font-semibold flex-1" style={{ color: 'var(--ink)' }}>{secLabel(sel)}</div>}
                  {!editing && (<>
                    <button onClick={() => move(-1)} className="px-2 py-1 rounded text-[12px]" style={{ border: '1px solid var(--line)' }}>▲</button>
                    <button onClick={() => move(1)} className="px-2 py-1 rounded text-[12px]" style={{ border: '1px solid var(--line)' }}>▼</button>
                    <button onClick={startEdit} className="btn-primary text-[12px]">편집</button>
                    <button onClick={removeSection} className="px-2 py-1 rounded text-[12px]" style={{ color: 'var(--rust)', border: '1px solid var(--line)' }}>삭제</button>
                  </>)}
                </div>
                {editing ? (
                  <>
                    <div className="text-[11.5px] mb-1" style={{ color: 'var(--ink-faint)' }}>표 만들기(▦ 버튼), 그림 넣기(🖼 버튼 / Ctrl+V / 끌어놓기)가 가능합니다. 저장하면 변경 사유와 함께 내 계정으로 이력이 남습니다.</div>
                    <RichTextEditor value={draft.html} onChange={(v) => setDraft((d) => ({ ...d, html: v }))} minHeight={380} />
                    <div className="flex gap-2 mt-3">
                      <button onClick={saveEdit} className="btn-primary text-[12.5px]">저장 (변경 사유 입력)</button>
                      <button onClick={() => setEditing(false)} className="btn-ghost text-[12.5px]">취소</button>
                    </div>
                  </>
                ) : (
                  <RichView value={sel.html} className="text-[12.5px]" empty={<div className="text-[12.5px] py-8 text-center" style={{ color: 'var(--ink-faint)' }}>내용이 없습니다. "편집"을 눌러 입력하거나 {docName} 전체를 붙여넣으세요.</div>} />
                )}
              </>
            )}
          </div>
        </div>
      )}

      {mode === 'full' && (
        <div className="card-base p-5">
          <div className="text-center mb-4">
            <div className="text-[18px] font-bold">{report.meta.title}{productLabel ? ` — ${productLabel}` : ''}</div>
            <div className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>문서번호 {report.meta.docNo || '—'} · 개정 {report.meta.rev || '—'} · 시행일 {report.meta.effectiveDate || '—'}</div>
          </div>
          <div className="text-[13px] font-semibold mb-1">개정이력</div>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 18 }}>
            <thead><tr>{['개정번호', '일자', '사유·내용', '작성 계정'].map((h) => <th key={h} style={{ border: '1px solid #9aa5a0', padding: '5px 8px', background: '#f3f4f6', fontSize: 12 }}>{h}</th>)}</tr></thead>
            <tbody>
              {report.history.filter((h) => h.action !== 'reorder').length === 0 && <tr><td colSpan={4} style={{ border: '1px solid #9aa5a0', padding: 8, fontSize: 12, textAlign: 'center', color: '#9ca3af' }}>이력이 없습니다.</td></tr>}
              {report.history.filter((h) => h.action !== 'reorder').map((h) => (
                <tr key={h.id}>{[h.rev, fmt(h.at).slice(0, 10), h.note, who(h.by)].map((v, i) => <td key={i} style={{ border: '1px solid #9aa5a0', padding: '4px 8px', fontSize: 12 }}>{v}</td>)}</tr>
              ))}
            </tbody>
          </table>
          <div className="text-[13px] font-semibold mb-1">목차</div>
          <div className="mb-5 text-[12.5px] space-y-0.5">{sections.map((s) => <div key={s.id}><a href={'#rr-' + s.id} style={{ color: 'var(--moss)' }}>{secLabel(s)}</a></div>)}</div>
          {sections.map((s) => (
            <div key={s.id} id={'rr-' + s.id} className="mb-6">
              <div className="text-[15px] font-bold pb-1 mb-2" style={{ borderBottom: '2px solid #1a4731' }}>{secLabel(s)}</div>
              <RichView value={s.html} className="text-[12.5px]" empty={<div className="text-[12px]" style={{ color: 'var(--ink-faint)' }}>(내용 없음)</div>} />
            </div>
          ))}
        </div>
      )}

      {mode === 'history' && (
        <div className="card-base p-4">
          <div className="text-[12px] mb-2" style={{ color: 'var(--ink-mute)' }}>모든 저장·변경은 누가(계정)·언제·왜(사유) 했는지 기록됩니다. "변경 전 내용"은 그림을 제외한 글·표 기준으로 보관됩니다. 현재 로그인: {who(actor())}</div>
          {report.history.length === 0 && <div className="text-[12.5px] py-8 text-center" style={{ color: 'var(--ink-faint)' }}>아직 이력이 없습니다.</div>}
          <div className="space-y-1.5">
            {report.history.slice().reverse().map((h) => (
              <div key={h.id} className="rounded-lg p-2.5" style={{ background: 'var(--bg-soft)' }}>
                <div className="flex gap-2 flex-wrap items-center text-[12px]">
                  <span className="font-mono">{fmt(h.at)}</span>
                  <span style={{ background: 'var(--leaf-soft)', color: 'var(--moss)', borderRadius: 8, padding: '0 8px' }}>{ACTION[h.action] || h.action}</span>
                  <span style={{ color: 'var(--ink-mute)' }}>개정 {h.rev || '—'}</span>
                  <span className="flex-1" style={{ color: 'var(--ink)' }}>{h.note}</span>
                  <span style={{ color: 'var(--ink-mute)' }}>{who(h.by)}</span>
                </div>
                {(h.titles || []).length > 0 && <div className="text-[11.5px] mt-1" style={{ color: 'var(--ink-faint)' }}>대상: {h.titles.slice(0, 6).join(', ')}{h.titles.length > 6 ? ` 외 ${h.titles.length - 6}개` : ''}</div>}
                {h.before && Object.keys(h.before).length > 0 && (
                  <>
                    <button onClick={() => setOpenHist(openHist === h.id ? null : h.id)} className="text-[11.5px] mt-1" style={{ color: 'var(--moss)', fontWeight: 600 }}>{openHist === h.id ? '변경 전 내용 접기 ▲' : '변경 전 내용 보기 ▼'}</button>
                    {openHist === h.id && Object.entries(h.before).map(([k, v]) => (
                      <div key={k} className="mt-1 p-2 rounded" style={{ background: '#fff', maxHeight: 260, overflow: 'auto' }}><RichView value={v} className="text-[12px]" empty={<span style={{ color: 'var(--ink-faint)' }}>(내용 없음)</span>} /></div>
                    ))}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
