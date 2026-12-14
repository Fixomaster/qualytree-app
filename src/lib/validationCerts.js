// src/lib/validationCerts.js
// 밸리데이션 성적서(시험·검증 성적서) 목록 + 첨부파일 보관.
// - 목록(메타데이터)은 localStorage 'qualytree.validation_certs'(회사 데이터와 자동 동기화)
// - 파일 본체는 용량이 커서 company_data(data_type='attachment')에 파일 한 개당 한 행으로 저장 → 다른 PC·사용자도 열람
//   (회사 계정이 없는 데모 사용자는 이 브라우저에만 소규모 저장)
import { supabase } from './supabaseClient'
import { auth } from './auth'
import { imageFileToDataUrl } from './richText'
import { getActiveCompanyId } from './cloudSync'
import { loadPdfJs } from './licenseExtract'

const KEY = 'qualytree.validation_certs'
export const MAX_FILE_BYTES = 3 * 1024 * 1024 // 저장 목표 크기(이보다 크면 자동으로 줄임)
export const MAX_INPUT_BYTES = 40 * 1024 * 1024 // 줄이기 전 원본 최대

const uid = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

function loadAll() { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} } }
export function listCerts(productKey) { const l = loadAll()[productKey || 'main']; return Array.isArray(l) ? l : [] }
export function saveCerts(productKey, list) {
  const all = loadAll(); all[productKey || 'main'] = list
  try { localStorage.setItem(KEY, JSON.stringify(all)); return true } catch { return false }
}
export function newCertId() { return uid() }
export function actor() { try { const u = auth.current(); return { name: (u && u.name) || '', email: (u && u.email) || '' } } catch { return { name: '', email: '' } } }
const companyId = () => { try { const u = auth.current(); return getActiveCompanyId() || (u && u.company && u.company.id) || null } catch { return null } }

// 로그인 회사가 없을 때 쓰는 브라우저 내부 저장소(IndexedDB) — localStorage(약 5MB)와 달리 용량이 넉넉하다
const idb = () => new Promise((resolve, reject) => {
  const rq = indexedDB.open('qualytree_files', 1)
  rq.onupgradeneeded = () => rq.result.createObjectStore('f')
  rq.onsuccess = () => resolve(rq.result); rq.onerror = () => reject(rq.error)
})
const idbRun = async (mode, fn) => { const db = await idb(); return new Promise((resolve, reject) => { const tx = db.transaction('f', mode); const r = fn(tx.objectStore('f')); tx.oncomplete = () => resolve(r && r.result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error) }) }

const readAsDataUrl = (file) => new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(String(fr.result)); fr.onerror = () => reject(new Error('파일을 읽을 수 없습니다.')); fr.readAsDataURL(file) })

/** 큰 PDF를 쪽 이미지(JPEG)로 다시 만들어 용량을 줄인다. 글자 선택·검색은 되지 않는다. */
export async function compressPdf(file, targetBytes = MAX_FILE_BYTES - 200 * 1024, onStatus) {
  const lib = await loadPdfJs()
  const { jsPDF } = await import('jspdf')
  const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise
  const steps = [[1100, 0.62], [900, 0.55], [720, 0.5], [600, 0.42]]
  let best = null
  for (const [width, q] of steps) {
    let doc = null
    for (let i = 1; i <= pdf.numPages; i++) {
      onStatus && onStatus(`용량 줄이는 중… ${i}/${pdf.numPages}쪽`)
      const page = await pdf.getPage(i)
      const base = page.getViewport({ scale: 1 })
      const vp = page.getViewport({ scale: width / base.width })
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height)
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
      await page.render({ canvasContext: ctx, viewport: vp }).promise
      const img = c.toDataURL('image/jpeg', q)
      const orient = base.width > base.height ? 'l' : 'p'
      if (!doc) doc = new jsPDF({ unit: 'pt', format: [base.width, base.height], orientation: orient, compress: true })
      else doc.addPage([base.width, base.height], orient)
      doc.addImage(img, 'JPEG', 0, 0, base.width, base.height, undefined, 'FAST')
      c.width = c.height = 0
    }
    const blob = doc.output('blob')
    best = blob
    if (blob.size <= targetBytes) break
  }
  if (!best || best.size >= file.size) return file
  return new File([best], file.name, { type: 'application/pdf' })
}

/** 파일 저장 → { id, name, size, type, store } */
export async function putFile(file, onStatus) {
  const isPdf = /pdf/i.test(file.type) || /\.pdf$/i.test(file.name)
  const isImg = /^image\//.test(file.type)
  if (file.size > MAX_INPUT_BYTES) throw new Error(`"${file.name}" 파일이 너무 큽니다(${(file.size / 1048576).toFixed(1)}MB). ${Math.round(MAX_INPUT_BYTES / 1048576)}MB 이하로 나누어 올려 주세요.`)
  const originalSize = file.size
  if (isPdf && file.size > MAX_FILE_BYTES) {
    try { file = await compressPdf(file, undefined, onStatus) } catch (e) { throw new Error(`"${file.name}" 용량을 줄이지 못했습니다: ${e.message || e}`) }
  }
  if (!isImg && file.size > MAX_FILE_BYTES * 1.4) throw new Error(`"${file.name}" 파일이 너무 큽니다(${(file.size / 1048576).toFixed(1)}MB). ${isPdf ? 'PDF 쪽수를 나누어' : 'PDF로 변환하거나 파일을 나누어'} 올려 주세요.`)
  if (isImg && file.size > MAX_FILE_BYTES * 4) throw new Error(`"${file.name}" 사진이 너무 큽니다. 사진은 자동으로 줄이지만 ${Math.round(MAX_FILE_BYTES * 4 / 1048576)}MB를 넘으면 올릴 수 없습니다.`)
  const data = /^image\/(png|jpe?g|webp|bmp)/.test(file.type) ? await imageFileToDataUrl(file, 1600, 0.85) : await readAsDataUrl(file)
  const meta = { id: uid(), name: file.name, size: file.size, ...(file.size < originalSize ? { originalSize } : {}), type: /^image\/(png|jpe?g|webp|bmp)/.test(file.type) ? 'image/jpeg' : (file.type || 'application/octet-stream') }
  const cid = companyId()
  if (cid) {
    const { error } = await supabase.from('company_data').upsert({ company_id: cid, data_type: 'attachment', data_key: 'file:' + meta.id, payload: { name: meta.name, type: meta.type, data } }, { onConflict: 'company_id,data_type,data_key' })
    if (error) throw new Error('서버에 저장하지 못했습니다: ' + (error.message || error))
    return { ...meta, store: 'cloud' }
  }
  try { await idbRun('readwrite', (st) => st.put({ name: meta.name, type: meta.type, data }, meta.id)) } catch { throw new Error('이 브라우저에 파일을 저장하지 못했습니다. 회사 계정으로 로그인한 상태에서 다시 시도해 주세요.') }
  return { ...meta, store: 'idb' }
}
/** 파일 본체 읽기 → { name, type, data(dataURL) } */
export async function getFile(meta) {
  if (meta.store === 'idb') { try { return (await idbRun('readonly', (st) => st.get(meta.id))) || null } catch { return null } }
  if (meta.store === 'local') { try { return JSON.parse(localStorage.getItem('attach.local.' + meta.id) || 'null') } catch { return null } }
  const cid = companyId(); if (!cid) return null
  const { data, error } = await supabase.from('company_data').select('payload').eq('company_id', cid).eq('data_type', 'attachment').eq('data_key', 'file:' + meta.id).maybeSingle()
  if (error || !data) return null
  return data.payload
}
export async function delFile(meta) {
  if (meta.store === 'idb') { try { await idbRun('readwrite', (st) => st.delete(meta.id)) } catch { /* ignore */ } return }
  if (meta.store === 'local') { try { localStorage.removeItem('attach.local.' + meta.id) } catch { /* ignore */ } return }
  const cid = companyId(); if (!cid) return
  await supabase.from('company_data').delete().eq('company_id', cid).eq('data_type', 'attachment').eq('data_key', 'file:' + meta.id)
}
