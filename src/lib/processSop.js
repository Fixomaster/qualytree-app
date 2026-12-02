// src/lib/processSop.js
// 제품·공정 마스터(공정별 SOP·작업내용·사용 치공구) ↔ 작업표준서(SOP) 메뉴 연동.
// 단일 원본: 제품·공정 마스터의 공정(process.sop = { no, title, steps:[{work,tooling,note}] }).
// 작업표준서 메뉴(qualytree.sop)에는 연동 레코드(processLink)를 만들어 보여주고,
// 그 레코드의 본문(작업 단계)을 고치면 다시 공정 마스터의 원본에 저장한다 — 어느 쪽에서 고쳐도 동시에 반영된다.
import { onboarding, getProductProcesses, setProductProcesses, productKeyOf } from './onboardingState'
import { getBlock } from './processBlocks'

const SOP_KEY = 'qualytree.sop'
const CUSTOM_BLOCK_KEY = 'qualytree.customBlocks'

const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')

function customBlocks() {
  try { const l = JSON.parse(localStorage.getItem(CUSTOM_BLOCK_KEY) || '[]'); return Array.isArray(l) ? l : [] } catch { return [] }
}
function processName(p) {
  const b = getBlock(p.blockId) || customBlocks().find((x) => x.id === p.blockId)
  return p.customName || (b && b.name) || p.blockId || '공정'
}

// images:true 이면 작업 단계 사진까지 포함(화면·인쇄용). 저장 레코드에는 글만 넣어 용량 중복을 막는다.
export function stepsToBody(steps, opt) {
  const withImg = !!(opt && opt.images)
  const rows = (steps || []).filter((s) => s.work || s.tooling || s.note || (withImg && (s.images || []).length))
  if (!rows.length) return ''
  const imgs = (s) => (withImg && (s.images || []).length)
    ? '<div style="margin-top:6px">' + s.images.map((src) => `<img src="${src}" style="max-width:260px;max-height:200px;margin:3px;border:1px solid #ccc"/>`).join('') + '</div>' : ''
  return '<table style="width:100%;border-collapse:collapse" border="1" cellpadding="6"><thead><tr><th style="width:50px">순서</th><th>작업내용</th><th style="width:25%">사용 치공구</th><th style="width:20%">비고·주의사항</th></tr></thead><tbody>' +
    rows.map((s, i) => `<tr><td style="text-align:center">${i + 1}</td><td>${esc(s.work)}${imgs(s)}</td><td>${esc(s.tooling)}</td><td>${esc(s.note)}</td></tr>`).join('') +
    '</tbody></table>'
}

/** 공정 마스터에 SOP가 있는 모든 (제품, 공정) 목록 */
export function listProcessSops() {
  const ob = onboarding.load()
  const map = (ob && ob.productProcesses) || {}
  const products = (ob && ob.products) || []
  const out = []
  Object.keys(map).forEach((productKey) => {
    const prod = products.find((p) => productKeyOf(p) === productKey)
    ;(map[productKey] || []).forEach((p) => {
      const s = p.sop
      if (s && (s.title || s.no || (s.steps || []).length)) {
        out.push({ productKey, processId: p.id, processName: processName(p), productName: (prod && prod.name) || '', sop: s })
      }
    })
  })
  return out
}

export function getProcessSop(link) {
  if (!link) return null
  const ob = onboarding.load()
  const p = getProductProcesses(ob, link.productKey).find((x) => x.id === link.processId)
  return p ? (p.sop || { no: '', title: '', steps: [] }) : null
}

const today = () => new Date().toISOString().slice(0, 10)

/** 작업표준서 목록에 연동 레코드를 만들거나(없으면) 갱신(있으면). 원본은 공정 마스터. */
export function mergeLinkedSops(list) {
  const base = Array.isArray(list) ? list : []
  let changed = false
  const created = []
  const next = base.map((r) => r)
  listProcessSops().forEach((it, idx) => {
    const i = next.findIndex((r) => r.processLink && r.processLink.productKey === it.productKey && r.processLink.processId === it.processId)
    const body = stepsToBody(it.sop.steps)
    if (i < 0) {
      created.push({
        id: Date.now() + idx, title: it.sop.title || (it.processName + ' 작업 표준'), docNumber: it.sop.no || '', version: '1.0', status: 'draft',
        category: 'production', department: '', purpose: '', scope: it.productName ? `${it.productName} · ${it.processName}` : it.processName,
        body, responsibilities: '', references: '', approvals: [], history: [], relatedDocs: [], distribution: [],
        createdAt: today(), updatedAt: today(),
        processLink: { productKey: it.productKey, processId: it.processId }, productName: it.productName, processName: it.processName,
      })
      changed = true
    } else {
      const r = next[i]
      const nt = it.sop.title != null ? it.sop.title : r.title
      const nd = it.sop.no != null ? it.sop.no : r.docNumber
      if (r.title !== nt || r.docNumber !== nd || r.body !== body || r.processName !== it.processName || r.productName !== it.productName) {
        next[i] = { ...r, title: nt, docNumber: nd, body, processName: it.processName, productName: it.productName, updatedAt: today() }
        changed = true
      }
    }
  })
  return { list: created.length ? [...created, ...next] : next, changed }
}

/** localStorage의 작업표준서 목록을 공정 마스터와 맞춘다(작업표준서 메뉴를 열지 않았어도 최신 상태 유지). */
export function syncProcessSopsToHub() {
  try {
    const cur = JSON.parse(localStorage.getItem(SOP_KEY) || '[]')
    const { list, changed } = mergeLinkedSops(cur)
    if (changed) localStorage.setItem(SOP_KEY, JSON.stringify(list))
    return list
  } catch { return null }
}

/** 공정 원본의 SOP 일부 필드를 수정 저장하고 작업표준서 목록도 동기화한다. */
export function saveProcessSop(link, patch) {
  if (!link) return
  const ob = onboarding.load()
  const list = getProductProcesses(ob, link.productKey).map((p) => (p.id === link.processId ? { ...p, sop: { no: '', title: '', steps: [], ...(p.sop || {}), ...patch } } : p))
  try { onboarding.save(setProductProcesses(ob, link.productKey, list)) } catch (e) { alert('저장 공간이 부족해 저장하지 못했습니다. 사진 수를 줄이거나 크기를 줄여 주세요.'); return null }
  return syncProcessSopsToHub()
}
