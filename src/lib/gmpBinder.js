// src/lib/gmpBinder.js
// GMP 통합 문서집 — 제품 하나에 대해 입력한 모든 GMP 관련 문서를 한 권으로 모아 한눈에 보고 인쇄/PDF로 출력한다.
// 각 파트는 { id, title, group, count, html } — count=0 이면 "미작성"으로 표시한다.
import { onboarding, getProductProcesses, productKeyOf } from './onboardingState'
import { productModels } from './productLifecycleState'
import { MARKET_LABEL } from './licenseExtract'
import { getBlock } from './processBlocks'
import { stepsToBody } from './processSop'
import { loadReport, listDocs, docKeyOf, KIND_LABEL } from './riskReport'
import { listCerts } from './validationCerts'
import { loadOrgChartImage } from './orgChartImage'
import { sanitizeHtml, isHtml, RICH_CSS } from './richText'
import { loadProcedures, resolveTokens, isFilled } from './qualityProcedureState'
import { supabase } from './supabase'
import { auth } from './auth'
import { getActiveCompanyId } from './cloudSync'

const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const nl = (t) => esc(t).replace(/\n/g, '<br>')
const TH = 'background:#f3f4f6;border:1px solid #999;padding:4px 6px;text-align:left;font-size:9.5pt'
const TD = 'border:1px solid #999;padding:4px 6px;vertical-align:top;font-size:9.5pt'
const table = (head, rows, widths = []) => rows.length
  ? `<table style="width:100%;border-collapse:collapse;margin:6px 0"><thead><tr>${head.map((h, i) => `<th style="${TH}${widths[i] ? `;width:${widths[i]}` : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td style="${TD}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''
const kv = (pairs) => table(['항목', '내용'], pairs.filter(([, v]) => v).map(([k, v]) => [`<b>${esc(k)}</b>`, nl(v)]), ['26%', '74%'])

function customBlocks() { try { const l = JSON.parse(localStorage.getItem('qualytree.customBlocks') || '[]'); return Array.isArray(l) ? l : [] } catch { return [] } }
const procName = (p) => { const b = getBlock(p.blockId) || customBlocks().find((x) => x.id === p.blockId); return p.customName || (b && b.name) || p.blockId || '공정' }

function reportDocHtml(baseKey, kind) {
  const docs = listDocs(baseKey, kind)
  const out = []; let count = 0
  docs.forEach((d) => {
    const r = loadReport(docKeyOf(baseKey, d.id), kind)
    if (!r.sections.length) return
    count++
    const m = r.meta || {}
    const hist = (r.history || []).slice().reverse().slice(0, 8)
    out.push(
      `<div class="doc"><h3 style="font-size:13pt;margin:14px 0 4px">${esc(m.title || KIND_LABEL[kind])}</h3>` +
      `<div style="font-size:9.5pt;color:#555;margin-bottom:8px">문서번호 ${esc(m.docNo || '-')} · 개정 ${esc(m.rev || '-')} · 시행일 ${esc(m.effectiveDate || '-')}</div>` +
      r.sections.map((s) => `<div style="margin:10px 0"><h4 style="font-size:11pt;margin:8px 0 3px;border-bottom:1px solid #ccc">${s.no ? esc(s.no) + '. ' : ''}${esc(s.title)}</h4><div class="rich">${sanitizeHtml(s.html || '') || '<i style="color:#999">(내용 없음)</i>'}</div></div>`).join('') +
      (hist.length ? `<div style="margin-top:10px;font-size:9pt;color:#555"><b>변경 이력(최근 ${hist.length}건)</b>${table(['일시', '작성 계정', '내용'], hist.map((h) => [esc((h.at || '').slice(0, 16).replace('T', ' ')), esc((h.by && (h.by.name || h.by.email)) || '-'), esc(h.note || h.action || '')]), ['22%', '22%', '56%'])}</div>` : '') +
      '</div>')
  })
  return { count, html: out.join('') }
}

/** 제품 하나의 통합 문서집 파트 목록을 만든다. */
export function buildBinderParts(productKey) {
  const ob = onboarding.load()
  const co = ob.company || {}
  const product = (ob.products || []).find((p) => productKeyOf(p) === productKey) || (ob.products || [])[0] || {}
  const key = productKeyOf(product)
  const procs = getProductProcesses(ob, key)
  const models = productModels.getForProduct(key)
  const docsState = (() => { try { return JSON.parse(localStorage.getItem('qualytree.documents') || '{}') } catch { return {} } })()
  const parts = []
  const add = (id, group, title, count, html) => parts.push({ id, group, title, count, html: html || '' })

  // 1. 회사·조직
  add('company', '1. 회사·조직', '회사 기본정보', co.name ? 1 : 0,
    kv([['회사명', co.name], ['대표자', co.ceo], ['사업자등록번호', co.bizNumber], ['제조업 허가번호', co.licenseNo], ['주소', co.address], ['제조소 주소', co.site], ['전화', co.phone], ['이메일', co.email], ['품질책임자', co.qmRep], ['종업원 수', co.employeeCount]]))
  const org = (() => { try { return loadOrgChartImage() } catch { return '' } })()
  add('org', '1. 회사·조직', '조직도', org ? 1 : 0, org ? `<img src="${org}" style="max-width:100%"/>` : '')

  // 2. 제품
  add('product', '2. 제품 정보', '제품 기본정보', product.name ? 1 : 0,
    kv([['제품명', product.name], ['품목명', product.itemName], ['등급', product.grade ? product.grade + '등급' : ''], ['분류번호', product.classNo], ['모델명', product.modelNumber], ['허가(인증)번호', product.licenseNo], ['허가일', product.issueDate], ['사용목적', product.intendedUse]]))
  add('models', '2. 제품 정보', `모델 목록 (${models.length}개)`, models.length,
    table(['No', '모델(제품코드)', '규격', '구분'], models.map((m, i) => [String(i + 1), esc(m.code), esc(m.spec || m.name || ''), esc(MARKET_LABEL[m.market] || m.market || '')]), ['8%', '34%', '40%', '18%']))

  // 3. 공정·SOP
  add('process', '3. 공정·작업표준', `공정 목록 (${procs.length}개)`, procs.length,
    table(['순서', '공정', '비고'], procs.map((p, i) => [String(i + 1), esc(procName(p)), esc(p.note || '')]), ['10%', '50%', '40%']))
  const ctl = procs.filter((p) => (p.controls || []).length)
  add('controls', '3. 공정·작업표준', '공정관리 항목 (기준·검사방법·계측기·기록시트)', ctl.length,
    ctl.map((p) => `<h4 style="font-size:11pt;margin:10px 0 3px">${esc(procName(p))}</h4>` + table(['관리 항목', '기준', '검사방법', '사용 계측기', '기록시트', '주기'], p.controls.map((c) => [esc(c.item), esc(c.criteria), esc(c.method), esc(c.instrument), esc(c.sheet), esc(c.freq)]))).join(''))
  const sopP = procs.filter((p) => p.sop && ((p.sop.steps || []).length || p.sop.title))
  add('sop', '3. 공정·작업표준', `작업표준서(SOP) ${sopP.length}건`, sopP.length,
    sopP.map((p) => `<div class="doc"><h4 style="font-size:11.5pt;margin:12px 0 3px">${esc(p.sop.no ? p.sop.no + ' · ' : '')}${esc(p.sop.title || procName(p))} <span style="font-weight:400;color:#666;font-size:9.5pt">(${esc(procName(p))})</span></h4>${stepsToBody(p.sop.steps, { images: true })}</div>`).join(''))
  const kpP = procs.filter((p) => (p.keyPoints || []).length)
  add('keypoints', '3. 공정·작업표준', 'KEY POINT (핵심 관리 포인트)', kpP.length,
    kpP.map((p) => `<h4 style="font-size:11pt;margin:10px 0 3px">${esc(procName(p))}</h4>` + table(['구분', '관리 포인트', '이유·불량 시 영향'], p.keyPoints.map((k) => [k.level === 'key' ? '<b style="color:#c2410c">핵심</b>' : '주의', esc(k.point), esc(k.reason)]), ['10%', '45%', '45%'])).join(''))

  // 4. 위험관리·밸리데이션
  const rp = reportDocHtml(key, 'plan'), rr = reportDocHtml(key, 'report')
  add('riskplan', '4. 위험관리', `위험관리 계획서 ${rp.count}건`, rp.count, rp.html)
  add('riskreport', '4. 위험관리', `위험관리 보고서 ${rr.count}건`, rr.count, rr.html)
  const vp = reportDocHtml(key, 'valplan'), vr = reportDocHtml(key, 'valreport')
  add('valplan', '5. 밸리데이션', `밸리데이션 계획서 ${vp.count}건`, vp.count, vp.html)
  add('valreport', '5. 밸리데이션', `밸리데이션 보고서 ${vr.count}건`, vr.count, vr.html)
  const certs = listCerts(key)
  add('certs', '5. 밸리데이션', `성적서 목록 ${certs.length}건`, certs.length,
    table(['성적서', '번호', '발급·시험 기관', '일자', '대상', '결과', '첨부 파일'], certs.map((c) => [esc(c.title), esc(c.no), esc(c.org), esc(c.date), esc(c.target), esc(c.result), esc((c.files || []).map((f) => f.name).join(', '))])) +
    (certs.length ? '<div style="font-size:9pt;color:#666">※ 성적서 원본 파일은 시스템에서 별도로 열어 출력합니다.</div>' : ''))

  // 6. 품질시스템 문서 — 품질매뉴얼은 서버에서 불러온다(loadManualPart), 품질절차서·작업표준서는 이 브라우저(동기화) 데이터
  add('manual', '6. 품질시스템 문서', '품질매뉴얼', 0, '')
  const procs2 = (() => { try { return loadProcedures() } catch { return [] } })().filter((pr) => (pr.items || []).some((it) => isFilled(it.content)))
  add('procedures', '6. 품질시스템 문서', `품질절차서 ${procs2.length}건`, procs2.length,
    procs2.map((pr) => `<div class="doc"><h3 style="font-size:12.5pt;margin:16px 0 4px;border-bottom:1px solid #999">${esc(pr.title)}</h3>${(pr.items || []).filter((it) => isFilled(it.content) || it.topic).map((it) => `<div style="margin:6px 0"><div style="font-weight:700;font-size:10.5pt">${esc(it.no)} ${esc(it.topic)}</div><div class="rich">${sanitizeHtml(resolveTokens(it.content || ''))}</div></div>`).join('')}</div>`).join(''))
  const sopMenu = (() => { try { const l = JSON.parse(localStorage.getItem('qualytree.sop') || '[]'); return Array.isArray(l) ? l : [] } catch { return [] } })().filter((r) => !r.processLink && (r.title || r.body))
  const ST = { draft: '초안', review: '검토중', approved: '승인', obsolete: '폐기' }
  add('sopmenu', '6. 품질시스템 문서', `작업표준서(SOP) 메뉴 문서 ${sopMenu.length}건 (공정 연동 SOP 제외)`, sopMenu.length,
    sopMenu.map((r) => `<div class="doc"><h3 style="font-size:12pt;margin:14px 0 3px">${esc(r.docNumber || r.no || '')} ${esc(r.title || '')} <span style="font-weight:400;font-size:9.5pt;color:#666">(${esc(ST[r.status] || r.status || '')}${r.version ? ' · Rev.' + esc(r.version) : ''})</span></h3><div class="rich">${isHtml(r.body) ? sanitizeHtml(r.body) : nl(r.body || '')}</div></div>`).join(''))

  return { company: co, product, parts }
}

/** 선택한 파트들로 인쇄용 전체 HTML(표지·목차·본문)을 만든다. */
export function buildBinderHtml({ company, product, parts }, selectedIds, { forPrint = false } = {}) {
  const sel = parts.filter((p) => selectedIds.includes(p.id) && p.count > 0)
  const today = new Date().toISOString().slice(0, 10)
  const groups = []
  sel.forEach((p) => { let g = groups.find((x) => x.name === p.group); if (!g) groups.push(g = { name: p.group, items: [] }); g.items.push(p) })
  const cover = `<div class="cover"><div style="font-size:11pt;color:#888;letter-spacing:2px">QUALYTREE</div><h1 style="font-size:24pt;margin:16px 0 6px">GMP 통합 문서집</h1><div style="font-size:14pt;margin:6px 0">${esc(product.name || '')}</div><div style="font-size:11pt;color:#555">${esc((company && company.name) || '')} · 출력일 ${today}</div></div>`
  const toc = `<div class="toc"><h2 style="font-size:14pt;border-bottom:2px solid #222;padding-bottom:4px">목 차</h2>${groups.map((g) => `<div style="margin:8px 0 2px;font-weight:700">${esc(g.name)}</div>${g.items.map((p) => `<div style="margin-left:14px;font-size:10.5pt"><a href="#b-${p.id}" style="color:#111;text-decoration:none">${esc(p.title)}</a></div>`).join('')}`).join('')}</div>`
  const body = groups.map((g) => `<div class="grp">${g.items.map((p) => `<section id="b-${p.id}" class="sec"><div style="font-size:9.5pt;color:#777">${esc(g.name)}</div><h2 style="font-size:15pt;margin:2px 0 8px;border-bottom:2px solid #1a4731;padding-bottom:4px">${esc(p.title)}</h2>${p.html}</section>`).join('')}</div>`).join('')
  const css = `${RICH_CSS}body{font-family:'Malgun Gothic','Noto Sans KR',sans-serif;color:#1a1a1a;line-height:1.55;font-size:10pt}.cover{text-align:center;padding:90px 0 70px;page-break-after:always}.toc{page-break-after:always}.sec{page-break-before:always}.rich table{width:100%}.rich td,.rich th{font-size:9.5pt}@page{size:A4;margin:16mm 16mm}@media print{.noprint{display:none}}`
  return { css, html: `${cover}${toc}${body}`, count: sel.length }
}

export function printBinder(model, selectedIds) {
  const { css, html, count } = buildBinderHtml(model, selectedIds, { forPrint: true })
  if (!count) { window.alert('출력할 내용이 있는 항목을 선택하세요.'); return }
  const w = window.open('', '_blank')
  if (!w) { window.alert('팝업이 차단되었습니다. 팝업을 허용한 뒤 다시 시도하세요.'); return }
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>GMP 통합 문서집 - ${esc(model.product.name || '')}</title><style>${css}body{padding:0}</style></head><body>${html}<script>window.onload=function(){setTimeout(function(){window.print()},600)}<\/script></body></html>`)
  w.document.close()
}

const natKey = (k) => String(k).split('.').map((x) => x.padStart(3, '0')).join('.')
/** 품질매뉴얼(서버 company_data 'quality_manual_content') 불러오기 → { count, html } */
export async function loadManualPart() {
  let cid = getActiveCompanyId()
  if (!cid) { try { const u = auth.current(); cid = (u && u.company && u.company.id) || null } catch { /* */ } }
  if (!cid) return { count: 0, html: '', error: '회사 계정으로 로그인해야 품질매뉴얼을 불러올 수 있습니다.' }
  const { data, error } = await supabase.from('company_data').select('data_key, payload').eq('company_id', cid).eq('data_type', 'quality_manual_content')
  if (error) return { count: 0, html: '', error: error.message }
  const rows = (data || []).filter((r) => r.payload && r.payload.content && String(r.payload.content).replace(/<[^>]*>/g, '').trim()).sort((a, b) => natKey(a.data_key).localeCompare(natKey(b.data_key)))
  return {
    count: rows.length,
    html: rows.map((r) => `<div style="margin:10px 0"><h4 style="font-size:11.5pt;margin:8px 0 3px;border-bottom:1px solid #ccc">${esc(r.payload.section_title || r.data_key)}</h4><div class="rich">${isHtml(r.payload.content) ? sanitizeHtml(r.payload.content) : nl(r.payload.content)}</div></div>`).join(''),
  }
}
