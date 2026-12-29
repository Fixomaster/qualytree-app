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
import { buildKgmpSections } from './kgmpProgress'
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

const KO = { name: '이름', title: '제목', date: '일자', status: '상태', result: '결과', type: '구분', category: '분류', no: '번호', code: '코드', owner: '담당', assignee: '담당', dueDate: '기한', createdAt: '등록일', cause: '원인', action: '조치', description: '내용', supplier: '공급업체', item: '품목', lot: 'LOT', qty: '수량', location: '위치', nextDate: '다음 일자', lastDate: '최근 일자', grade: '등급', score: '점수', scope: '범위', inspector: '점검자', auditor: '심사자', trainer: '강사', topic: '주제' }
// 구조를 모르는 기록도 표로 보여준다: 배열(또는 배열을 가진 객체)에서 흔한 글자·숫자 필드를 골라 열로 쓴다
function genericRecords(v) {
  const arrays = []
  if (Array.isArray(v)) arrays.push(['', v])
  else if (v && typeof v === 'object') Object.keys(v).forEach((k) => { if (Array.isArray(v[k]) && v[k].length && typeof v[k][0] === 'object') arrays.push([k, v[k]]) })
  let count = 0; const out = []
  arrays.forEach(([label, arr]) => {
    const rows = arr.filter((r) => r && typeof r === 'object')
    if (!rows.length) return
    count += rows.length
    const freq = {}
    rows.forEach((r) => Object.keys(r).forEach((k) => { const x = r[k]; if (/(^id$|Id$|^_|image|file|html|body|content)/i.test(k)) return; if ((typeof x === 'string' && x.length <= 90 && x.trim()) || typeof x === 'number') freq[k] = (freq[k] || 0) + 1 }))
    const cols = Object.keys(freq).sort((a, b) => freq[b] - freq[a]).slice(0, 7)
    if (!cols.length) return
    out.push((label ? `<h4 style="font-size:10.5pt;margin:8px 0 2px;color:#444">${esc(label)}</h4>` : '') + table(cols.map((c) => KO[c] || c), rows.slice(0, 300).map((r) => cols.map((c) => esc(r[c] == null ? '' : r[c])))) + (rows.length > 300 ? `<div style="font-size:9pt;color:#777">… 외 ${rows.length - 300}건</div>` : ''))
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
  // 회사 기본정보 — 화면 "기본정보"(qualytree.company_master)가 최신 원본. 온보딩 값은 비어 있을 때만 보완한다.
  const cm = (() => { try { return JSON.parse(localStorage.getItem('qualytree.company_master') || '{}') || {} } catch { return {} } })()
  const pick = (a, b) => (a != null && String(a).trim() !== '' ? a : b)
  const cmPairs = [
    ['회사명(상호)', pick(cm.companyName, co.name)], ['영문 회사명', cm.companyNameEn], ['법인 유형', cm.companyType], ['설립일', cm.foundedDate],
    ['대표자', pick(cm.ceoName, co.ceo)], ['사업자등록번호', pick(cm.bizNumber, co.bizNumber)],
    ['본사 주소', pick(cm.address, co.address)], ['영문 주소', cm.addressEn], ['제조소 주소', co.site],
    ['대표 전화', pick(cm.phone, co.phone)], ['팩스', cm.fax], ['대표 이메일', pick(cm.email, co.email)], ['홈페이지', cm.website],
    ['의료기기 제조업 허가번호', pick(cm.mdLicenseNumber, co.licenseNo)], ['허가일', cm.mdLicenseDate],
    ['GMP 인증번호', cm.gmpCertNumber], ['GMP 인증 만료일', cm.gmpExpiry], ['ISO 13485 인증번호', cm.iso13485Number], ['ISO 13485 만료일', cm.iso13485Expiry], ['인증기관', cm.certBody],
    ['인허가 증빙 첨부', (() => { const lf = cm.licenseFiles || {}; const n = { md: '허가증', gmp: 'GMP', iso: 'ISO', etc: '기타' }; return Object.keys(n).filter((k) => (lf[k] || []).length).map((k) => n[k] + ': ' + lf[k].map((m) => m.name).join(', ')).join(' / ') })()],
    ['품질관리자(품질책임자)', pick(cm.qmgr, co.qmRep)], ['품질관리자 연락처', cm.qmgrPhone], ['인허가 담당자', cm.raManager], ['제품 범위(품목류)', cm.productScope], ['전체 임직원 수', pick(cm.employeeCount, co.employeeCount)],
  ]
  add('company', '1. 회사·조직', '회사 기본정보', pick(cm.companyName, co.name) ? 1 : 0, kv(cmPairs))
  const org = (() => { try { const o = loadOrgChartImage(); return (o && o.dataUrl) || '' } catch { return '' } })()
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
  const dm = reportDocHtml(key, 'dmr')
  parts.push({ id: 'dmrdoc', group: '3. 공정·작업표준', title: `DMR(의료기기 파일) 문서 ${dm.count}건`, count: dm.count, html: dm.html })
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

  // 7. GMP 심사 준비 현황 (필수 문서·절차서·기록의 구비 여부)
  const KST = { done: '완료', partial: '부분', missing: '미비' }
  const KCOL = { done: '#15803d', partial: '#b45309', missing: '#b91c1c' }
  const readiness = (profile, label, off) => {
    let secs = []
    try { secs = buildKgmpSections({ autoHeal: false, profile }) } catch { secs = [] }
    const items = secs.reduce((m, x) => m + x.items.length, 0)
    const done = secs.reduce((m, x) => m + x.items.filter((i) => i.status === 'done').length, 0)
    const html = secs.map((sec) => `<h4 style="font-size:11pt;margin:10px 0 3px">${esc(sec.title)}</h4>` + table(['항목', '상태', '세부내용'], sec.items.map((i) => [esc(i.label), `<b style="color:${KCOL[i.status] || '#555'}">${KST[i.status] || esc(i.status)}</b>`, esc(i.detail || '')]), ['38%', '10%', '52%'])).join('')
    parts.push({ id: 'kgmp_' + profile, group: '7. GMP 심사 준비', title: `${label} 필수 문서·기록 구비 현황 (${done}/${items} 완료)`, count: items, html, defaultOff: off })
  }
  readiness('manufacturer', '제조 KGMP', false)
  readiness('importer', '수입 GMP', true)

  // 8. 운영 기록(심사 시 제시하는 증빙) — 입력된 것만 표로 모은다
  const jr = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } }
  const RECORDS = [
    ['rec_cal', '교정 장비·교정 기록', 'qualytree.calibration'], ['rec_equip', '설비·장비 대장', 'qualytree.equipment'],
    ['rec_supplier', '공급업체 평가·관리', 'qualytree.suppliers'], ['rec_iqc', '수입검사 기록', 'qms_pur_iqc'],
    ['rec_inspect', '검사 수행 기록', 'qualytree.inspectionExecutions'], ['rec_ncr', '부적합품(NCR) 기록', 'qualytree.ncrs'],
    ['rec_capa', '시정·예방조치(CAPA)', 'qualytree.capas'], ['rec_change', '변경관리 기록', 'qualytree.changeRecords'],
    ['rec_train', '교육훈련 계획·기록', 'qualytree.training'], ['rec_audit', '내부심사 기록', 'qualytree.internalAudits'],
    ['rec_review', '경영검토 기록', 'qualytree.managementReview'], ['rec_dist', '출고·제품추적성 기록', 'qualytree.distributions'],
    ['rec_docs', '문서관리 대장', 'qualytree.doc_register'],
  ]
  // 인적자원(역량) 현황 — 직무별 요구 역량 · 직원별 보유 역량 평가
  {
    const roles = (() => { const l = jr('qualytree.comp_roles'); return Array.isArray(l) ? l : [] })()
    const emps = (() => { const l = jr('qualytree.comp_employees'); return Array.isArray(l) ? l : [] })()
    const LV = { 0: '미평가', 1: '기초', 2: '실무', 3: '숙련', 4: '전문' }
    const roleOf = (e) => roles.find((r) => r.title && r.title === e.jobTitle)
    const summary = emps.map((e) => {
      const r = roleOf(e), req = (r && r.competencies) || [], have = e.competencies || []
      const met = req.filter((q) => { const h = have.find((x) => x.name === q.name); return h && Number(h.actualLevel) >= Number(q.requiredLevel) }).length
      const last = have.map((h) => h.evaluatedAt || '').sort().pop() || ''
      return [esc(e.name), esc(e.dept), esc(e.jobTitle), esc(e.hireDate), req.length ? `${met}/${req.length}` : '-', String(have.length), esc(last)]
    })
    const detail = emps.filter((e) => (e.competencies || []).length).map((e) => `<h4 style="font-size:10.5pt;margin:8px 0 2px">${esc(e.name)} (${esc(e.jobTitle || e.dept || '')})</h4>` +
      table(['역량', '수준', '평가일', '평가자', '효과성', '비고'], e.competencies.map((c) => [esc(c.name), esc(LV[c.actualLevel] || c.actualLevel), esc(c.evaluatedAt), esc(c.evaluatedBy), esc(c.effectiveness), esc(c.notes)]))).join('')
    const roleTbl = roles.map((r) => `<h4 style="font-size:10.5pt;margin:8px 0 2px">${esc(r.title)} <span style="font-weight:400;color:#666">(${esc(r.dept)})</span></h4>` +
      table(['요구 역량', '분류', '요구 수준'], (r.competencies || []).map((c) => [esc(c.name), esc(c.category), esc(LV[c.requiredLevel] || c.requiredLevel)]))).join('')
    const html = (summary.length ? `<h4 style="font-size:11pt;margin:6px 0 3px">직원 현황</h4>` + table(['성명', '부서', '직위', '입사일', '직무 요구역량 충족', '평가 항목 수', '최근 평가일'], summary) : '') +
      (roleTbl ? `<h4 style="font-size:11pt;margin:12px 0 3px">직무별 요구 역량</h4>${roleTbl}` : '') +
      (detail ? `<h4 style="font-size:11pt;margin:12px 0 3px">직원별 역량 평가</h4>${detail}` : '')
    parts.push({ id: 'rec_hr', group: '8. 운영 기록(심사 증빙)', title: `인적자원(역량) 현황 — 직원 ${emps.length}명`, count: emps.length + roles.length, html })
  }
  RECORDS.forEach(([id, title, k]) => {
    const g = genericRecords(jr(k))
    parts.push({ id, group: '8. 운영 기록(심사 증빙)', title: `${title} ${g.count}건`, count: g.count, html: g.html })
  })

  return { company: { ...co, name: pick(cm.companyName, co.name) }, product, parts }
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

/** GMP 자가점검(공식 심사기준표) 결과 — 항목별 등급·메모 */
export async function loadSelfInspectionPart() {
  const { SELF_INSPECTION_SECTIONS: SECS, SELF_INSPECTION_KEY: K } = await import('../pages/kgmp/GmpSelfInspectionHub')
  let d = {}; try { d = JSON.parse(localStorage.getItem(K) || '{}') || {} } catch { /* */ }
  const grades = d.grades || {}, notes = d.notes || {}
  const LAB = { A: '적절함', B: '보완필요', C: '부적절함', D: '해당없음' }
  const COL = { A: '#15803d', B: '#b45309', C: '#b91c1c', D: '#6b7280' }
  const all = SECS.flatMap((x) => x.items)
  const graded = all.filter((i) => grades[i.id]).length
  const cnt = (g) => all.filter((i) => grades[i.id] === g).length
  const html = `<div style="font-size:10pt;margin-bottom:6px">전체 ${all.length}항목 중 평가 ${graded}항목 · 적절 ${cnt('A')} · 보완필요 ${cnt('B')} · 부적절 ${cnt('C')} · 해당없음 ${cnt('D')} · 미평가 ${all.length - graded}</div>` +
    SECS.map((sec) => `<h4 style="font-size:11pt;margin:10px 0 3px">${esc(sec.clause)}. ${esc(sec.label)}</h4>` + table(['번호', '심사 항목', '평가', '메모'], sec.items.map((i) => [esc(i.id), esc(i.label), grades[i.id] ? `<b style="color:${COL[grades[i.id]]}">${grades[i.id]} ${LAB[grades[i.id]]}</b>` : '<span style="color:#999">미평가</span>', esc(notes[i.id] || '')]), ['9%', '53%', '16%', '22%'])).join('')
  return { id: 'selfinspect', group: '7. GMP 심사 준비', title: `GMP 자가점검 결과 (평가 ${graded}/${all.length}항목)`, count: graded, html }
}
