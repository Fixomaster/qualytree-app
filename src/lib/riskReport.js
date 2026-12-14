// src/lib/riskReport.js
// 제품별 위험관리 보고서(ISO 14971) — 목차별 본문(표·그림 포함) 저장, 전체 붙여넣기 자동 분리, 변경 이력(계정·일시·사유) 기록.
// 저장: localStorage 'qualytree.risk_reports' = { [productKey]: { meta, sections, history } } (qualytree.* 키는 서버와 자동 동기화)
import { auth } from './auth'

const KEYS = { report: 'qualytree.risk_reports', plan: 'qualytree.risk_plans', valplan: 'qualytree.validation_plans', valreport: 'qualytree.validation_reports', dmr: 'qualytree.dmr_docs' }
const keyOf = (kind) => KEYS[kind] || KEYS.report
export const KIND_LABEL = { report: '위험관리 보고서', plan: '위험관리 계획서', valplan: '밸리데이션 계획서', valreport: '밸리데이션 보고서', dmr: 'DMR(의료기기 파일)' }
const uid = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

// 표준 목차 — 보고서(12개 장) / 계획서(ISO 14971 §4.4 위험관리 계획 항목 기준 초안)
export const STANDARD_TOCS = {
  report: ['개요', '목적 및 적용범위', '용어의 정의', '적용규격 및 관련문서', '일반적 제품 설명', '검증계획',
    '위험분석', '위험산정결과', '위험통제', '전체 잔여위험에 대한 허용가능평가', '위험관리 보고', '생산 및 생산후 정보'],
  plan: ['개요', '목적 및 적용범위', '용어의 정의', '적용규격 및 관련문서', '일반적 제품 설명', '위험관리 책임과 권한',
    '인원의 자격', '위험관리 활동 계획', '위험허용 기준', '위험통제 수단의 검증 계획', '전체 잔여위험 평가 기준', '생산 및 생산후 정보 수집'],
  // 밸리데이션 계획서·보고서 — ISO 13485 §7.5.6·§7.5.7 기준 초안(실제 사용 문서가 있으면 전체 붙여넣기로 대체)
  valplan: ['목적', '적용범위', '용어 및 약어', '관련 문서 및 규격', '책임과 권한', '밸리데이션 대상 공정·제품',
    '밸리데이션 전략 (IQ/OQ/PQ)', '설비·장비·계측기', '시험 방법 및 샘플링 계획', '판정 기준', '추진 일정', '변경관리 및 재밸리데이션'],
  valreport: ['목적', '적용범위', '관련 문서', '밸리데이션 개요 (대상·기간)', '설비 설치 적격성 (IQ)', '운전 적격성 (OQ)',
    '성능 적격성 (PQ)', '시험 결과 및 데이터', '이탈 사항 및 조치', '결론 및 판정', '첨부 (시험·검증 성적서)', '재밸리데이션 계획'],
}
STANDARD_TOCS.dmr = ['일반사항 및 제품 개요', '제품 사양 및 성능', '도면 및 자재명세(BOM)', '제조공정 및 작업표준', '공정관리 및 검사·시험 기준',
  '포장 사양', '표시 및 라벨링', '설치·서비스·유지보수', '위험관리 참조', '밸리데이션 참조', '적용 규격 및 법규', '변경관리 및 개정이력']
export const STANDARD_TOC = STANDARD_TOCS.report

const emptyReport = (kind) => ({ meta: { docNo: '', title: KIND_LABEL[kind] || KIND_LABEL.report, rev: '0', effectiveDate: '' }, sections: [], history: [] })

function loadAll(kind) { try { const v = JSON.parse(localStorage.getItem(keyOf(kind)) || '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} } }
export function loadReport(productKey, kind = 'report') {
  const r = loadAll(kind)[productKey || 'main']
  return r ? { ...emptyReport(kind), ...r, meta: { ...emptyReport(kind).meta, ...(r.meta || {}) } } : emptyReport(kind)
}
export function saveReport(productKey, report, kind = 'report') {
  const all = loadAll(kind); all[productKey || 'main'] = report
  try { localStorage.setItem(keyOf(kind), JSON.stringify(all)); return true } catch { return false }
}
// ── 같은 제품·종류의 문서를 여러 개 두기: 'main'(기본, 기존 데이터) + 추가 문서 ──
export const docKeyOf = (baseKey, docId) => (!docId || docId === 'main' ? (baseKey || 'main') : `${baseKey || 'main'}#${docId}`)
const idxKey = (baseKey) => `${baseKey || 'main'}::docs`
export function listDocs(baseKey, kind = 'report') {
  const all = loadAll(kind); const extra = Array.isArray(all[idxKey(baseKey)]) ? all[idxKey(baseKey)] : []
  const main = all[baseKey || 'main']
  return [{ id: 'main', name: (main && main.meta && main.meta.title) || KIND_LABEL[kind] }, ...extra.map((d) => { const r = all[docKeyOf(baseKey, d.id)]; return { id: d.id, name: (r && r.meta && r.meta.title) || d.name } })]
}
export function addDoc(baseKey, kind, name) {
  const all = loadAll(kind); const id = uid(); const k = idxKey(baseKey)
  all[k] = [...(Array.isArray(all[k]) ? all[k] : []), { id, name }]
  const r = emptyReport(kind); r.meta.title = name; all[docKeyOf(baseKey, id)] = r
  try { localStorage.setItem(keyOf(kind), JSON.stringify(all)); return id } catch { return null }
}
export function removeDoc(baseKey, kind, id) {
  if (id === 'main') return false
  const all = loadAll(kind); const k = idxKey(baseKey)
  all[k] = (Array.isArray(all[k]) ? all[k] : []).filter((d) => d.id !== id); delete all[docKeyOf(baseKey, id)]
  try { localStorage.setItem(keyOf(kind), JSON.stringify(all)); return true } catch { return false }
}
export const newSection = (no, title, html = '') => ({ id: uid(), no, title, html })
export function standardSections(kind = 'report') { return (STANDARD_TOCS[kind] || STANDARD_TOCS.report).map((t, i) => newSection(i + 1, t, '')) }

export function actor() {
  try { const u = auth.current(); return { name: (u && u.name) || '', email: (u && u.email) || '' } } catch { return { name: '', email: '' } }
}
// 변경 전 내용 보관용 — 그림은 용량 때문에 표시만 남긴다
export const stripImages = (html) => String(html || '').replace(/<img[^>]*>/gi, '[그림]')

/** 이력 한 건 추가 후 저장. entry: { action, note, rev, titles, before } */
export function commit(productKey, report, entry, kind = 'report') {
  const h = { id: uid(), at: new Date().toISOString(), by: actor(), ...entry }
  const next = { ...report, history: [...(report.history || []), h].slice(-80) }
  const ok = saveReport(productKey, next, kind)
  return { ok, report: next }
}

const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim()
const HEAD_RE = /^(\d{1,2})\s*[.)]\s*(?!\d)(\S.{0,40})$/
// 본문 속 번호 문항(예: "8. 의료기기가 …는가?")을 제목으로 오인하지 않도록 문장형(물음표·마침표로 끝남)은 제외
const isTitleLike = (t) => !/[?？.。]$/.test(t) && !/(다|까)$/.test(t.replace(/\s+/g, ''))
const WRAP = new Set(['DIV', 'SECTION', 'ARTICLE', 'MAIN', 'FONT', 'BODY'])

/**
 * 붙여넣은 보고서 전체(HTML)를 최상위 번호 제목("1. 개요", "2. 목적…")으로 나눠 목차별 섹션으로 만든다.
 * - 번호는 1부터 순서대로 이어질 때만 제목으로 인정(본문 속 번호 목록 오인 방지)
 * - 표·그림·서식은 그대로 유지. 제목 앞의 표지·목차 내용은 '표지·목차' 섹션(0)으로 보관
 */
export function splitReportHtml(html) {
  const doc = new DOMParser().parseFromString('<body>' + (html || '') + '</body>', 'text/html')
  const blocks = []
  const flat = (node) => {
    Array.from(node.childNodes).forEach((ch) => {
      if (ch.nodeType === 3) { if (norm(ch.textContent)) { const p = doc.createElement('p'); p.textContent = ch.textContent; blocks.push(p) } return }
      if (ch.nodeType !== 1) return
      if (WRAP.has(ch.tagName) && !Array.from(ch.childNodes).some((c) => c.nodeType === 3 && norm(c.textContent)) && ch.querySelector('p,table,div,h1,h2,h3,h4,h5,h6,img,ul,ol')) flat(ch)
      else blocks.push(ch)
    })
  }
  flat(doc.body)
  // 일반 텍스트로 붙여넣어 줄바꿈(<br>)으로만 이어진 덩어리는 줄 단위 문단으로 나눈다
  for (let i = blocks.length - 1; i >= 0; i--) {
    const el = blocks[i]
    if (['P', 'DIV'].includes(el.tagName) && el.querySelectorAll('br').length >= 3 && !el.querySelector('table,p,div,ul,ol,img')) {
      const parts = el.innerHTML.split(/<br\s*\/?>/i).map((h) => h.trim()).filter(Boolean).map((h) => { const p = doc.createElement('p'); p.innerHTML = h; return p })
      blocks.splice(i, 1, ...parts)
    }
  }
  const ROMAN = { 'Ⅰ': 1, 'Ⅱ': 2, 'Ⅲ': 3, 'Ⅳ': 4, 'Ⅴ': 5, 'Ⅵ': 6, 'Ⅶ': 7, 'Ⅷ': 8, 'Ⅸ': 9, 'Ⅹ': 10 }
  // 제목 인식 단계: 1) "1. 개요" 2) 느슨한 형식("1 개요", "1)개요", "제1장 …", "Ⅰ. …") 3) 제목 태그(H1~H3)·굵은 한 줄
  const matchers = [
    (el) => { const t = norm(el.textContent); const m = HEAD_RE.exec(t); return m && isTitleLike(m[2]) ? { n: Number(m[1]), title: norm(m[2]) } : null },
    (el) => {
      const t = norm(el.textContent)
      let m = HEAD_RE.exec(t); if (m && isTitleLike(m[2])) return { n: Number(m[1]), title: norm(m[2]) }
      m = /^(\d{1,2})\s+([가-힣A-Za-z][^.]{0,38})$/.exec(t); if (m && isTitleLike(m[2]) && m[2].length <= 30) return { n: Number(m[1]), title: norm(m[2]) }
      m = /^제\s*(\d{1,2})\s*[장절조항]\s*[.:)]?\s*(\S.{0,40})$/.exec(t); if (m) return { n: Number(m[1]), title: norm(m[2]) }
      m = /^([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ])\s*[.)]?\s*(\S.{0,40})$/.exec(t); if (m) return { n: ROMAN[m[1]], title: norm(m[2]) }
      m = /^(I{1,3}|IV|V|VI{0,3}|IX|X)\s*[.)]\s*(\S.{0,40})$/.exec(t)
      if (m) { const R = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 }; return { n: R[m[1]], title: norm(m[2]) } }
      return null
    },
  ]
  const run = (match, sequential) => {
    const cover = { no: 0, title: '표지·목차', parts: [] }
    let sections = [], cur = cover, last = 0
    blocks.forEach((el) => {
      let m = null
      if (!['TABLE', 'UL', 'OL', 'IMG'].includes(el.tagName)) m = match(el)
      const take = (n, title) => { last = sequential ? n : last + 1; cur = { no: last, title, parts: [] }; sections.push(cur) }
      if (m && (!sequential || m.n === last + 1)) take(m.n, m.title)
      else if (m && sequential && m.n === 1 && last > 1 && sections.slice(0, -1).every((s) => !s.parts.length)) {
        cover.parts.push(...sections[sections.length - 1].parts)
        sections = []; last = 0; take(1, m.title)
      } else cur.parts.push(el.outerHTML)
    })
    const out = sections.map((s) => ({ no: s.no, title: s.title, html: s.parts.join('') }))
    const coverHtml = cover.parts.join('')
    if (coverHtml.replace(/<[^>]*>/g, '').trim() || /<img|<table/i.test(coverHtml)) out.unshift({ no: 0, title: cover.title, html: coverHtml })
    return out
  }
  const count = (o) => o.filter((x) => x.no > 0).length
  let res = run(matchers[0], true)
  if (count(res) < 2) { const r2 = run(matchers[1], true); if (count(r2) > count(res)) res = r2 }
  if (count(res) < 2) {
    // 번호가 없거나 규칙이 다른 문서 — 제목 태그/굵은 짧은 한 줄을 그대로 목차로 사용
    const isH = (el) => /^H[1-4]$/.test(el.tagName) && norm(el.textContent).length > 0 && norm(el.textContent).length <= 60
    const r3 = run((el) => (isH(el) ? { n: 0, title: norm(el.textContent).replace(/^\d{1,2}\s*[.)]?\s*/, '') || norm(el.textContent) } : null), false)
    if (count(r3) > count(res)) res = r3
  }
  return res
}
