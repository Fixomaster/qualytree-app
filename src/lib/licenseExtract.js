// 허가증 PDF 업로드 → AI 자동 추출 (기허가 제품 등록)
//
// 1) 클라이언트에서 pdf.js(CDN)로 PDF의 텍스트만 추출한다(파일 자체는 서버로 전송하지 않음 — 텍스트만 전송).
// 2) 추출한 텍스트를 /api/extract-license 로 보내 Claude가 품목명/분류번호/등급/허가번호/허가일/모델목록을
//    구조화하여 반환한다. 실패해도 UI는 막지 않고 null을 반환해 사용자가 수동 입력을 계속할 수 있게 한다.
// - mammoth(Documents.jsx) / html2canvas(orgChartImage.js)와 동일한 lazy CDN 로드 패턴을 따른다.

const PDFJS_VERSION = '3.11.174'

export function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib)
  return new Promise((resolve, reject) => {
    const sc = document.createElement('script')
    sc.src = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.js`
    sc.onload = () => {
      const lib = window.pdfjsLib
      if (lib) lib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.js`
      resolve(lib)
    }
    sc.onerror = () => reject(new Error('PDF 분석 모듈(pdf.js) 로드 실패 — 네트워크를 확인하세요.'))
    document.head.appendChild(sc)
  })
}

/** PDF 파일에서 모든 페이지의 텍스트를 추출한다. */
export async function extractPdfText(file) {
  const pdfjsLib = await loadPdfJs()
  const ab = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: ab }).promise
  const parts = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const content = await page.getTextContent()
    parts.push(content.items.map((it) => it.str).join(' '))
  }
  return parts.join('\n')
}

/**
 * 허가증 PDF 파일을 받아 텍스트를 추출하고 AI 분석 API를 호출한다.
 * 성공 시 { itemName, classNo, grade, licenseNo, issueDate, models:[{code,name}] } 반환.
 * 실패(네트워크 오류, 텍스트 없음, API 오류 등) 시 절대 예외를 던지지 않고 null을 반환한다 — UI는 계속 수동 입력 가능해야 한다.
 */
export async function extractLicenseFromPdf(file) {
  try {
    const text = await extractPdfText(file)
    if (!text || !text.trim()) return null
    const r = await fetch('/api/extract-license', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    const j = await r.json()
    if (!j || !j.ok) return null
    return {
      itemName: j.itemName || '',
      classNo: j.classNo || '',
      grade: j.grade || '',
      licenseNo: j.licenseNo || '',
      issueDate: j.issueDate || '',
      models: Array.isArray(j.models) ? j.models : [],
    }
  } catch {
    return null
  }
}

export const MARKET_LABEL = { domestic: '내수용', export: '수출용', both: '내수·수출' }


const MAX_PDF_BYTES = 3 * 1024 * 1024 // Vercel 요청 본문 한도(4.5MB) 안에서 base64 변환 여유

function toBase64(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '')
    fr.onerror = () => reject(new Error('파일을 읽을 수 없습니다.'))
    fr.readAsDataURL(file)
  })
}

async function callExtract(payload) {
  const r = await fetch('/api/extract-license', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  let j = null
  try { j = await r.json() } catch { /* ignore */ }
  if (!j) return { ok: false, reason: `서버 응답 오류 (HTTP ${r.status})` }
  if (!j.ok) return { ok: false, reason: j.message || j.error || `HTTP ${r.status}` }
  return {
    ok: true,
    data: {
      itemName: j.itemName || '', classNo: j.classNo || '', grade: j.grade || '', licenseNo: j.licenseNo || '', issueDate: j.issueDate || '',
      models: Array.isArray(j.models) ? j.models : [],
    },
  }
}

/**
 * 상세 결과 버전 — { ok, data, reason, via }.
 * 1) 글자 추출(pdf.js) → AI. 글자가 거의 없거나(스캔본) 모델을 못 찾으면
 * 2) PDF 원본을 AI에 직접 전달(이미지로 읽음, 3MB 이하). 실패 사유는 reason에 담아 화면에 표시한다.
 */
export async function extractLicenseDetailed(file) {
  let text = ''
  let textErr = ''
  try { text = await extractPdfText(file) } catch (e) { textErr = String((e && e.message) || e) }
  const hasText = text && text.replace(/\s/g, '').length >= 50

  let first = null
  if (hasText) {
    try { first = await callExtract({ text }) } catch (e) { first = { ok: false, reason: '서버에 연결할 수 없습니다: ' + String((e && e.message) || e) } }
    if (first.ok && first.data.models.length) return { ...first, via: 'text' }
  }

  // 스캔본이거나 글자 추출만으로 모델을 못 찾은 경우 → 원본 PDF를 AI가 직접 읽게 한다
  if (file.size > MAX_PDF_BYTES) {
    if (first && first.ok) return { ...first, via: 'text', reason: '' }
    return { ok: false, reason: `글자를 읽지 못했고 파일이 커서(${(file.size / 1048576).toFixed(1)}MB) 이미지 분석을 할 수 없습니다. 3MB 이하로 줄이거나 모델을 직접 입력해 주세요.${textErr ? ' (' + textErr + ')' : ''}` }
  }
  try {
    const b64 = await toBase64(file)
    const second = await callExtract({ pdf: b64 })
    if (second.ok) return { ...second, via: 'image' }
    return { ok: false, reason: second.reason + (hasText ? '' : ' — 글자 없는 스캔본으로 보입니다') }
  } catch (e) {
    if (first && first.ok) return { ...first, via: 'text' }
    return { ok: false, reason: String((e && e.message) || e) }
  }
}
