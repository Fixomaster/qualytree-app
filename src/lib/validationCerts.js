// src/lib/validationCerts.js
// 밸리데이션 성적서(시험·검증 성적서) 목록 + 첨부파일 보관.
// - 목록(메타데이터)은 localStorage 'qualytree.validation_certs'(회사 데이터와 자동 동기화)
// - 파일 본체는 용량이 커서 company_data(data_type='attachment')에 파일 한 개당 한 행으로 저장 → 다른 PC·사용자도 열람
//   (회사 계정이 없는 데모 사용자는 이 브라우저에만 소규모 저장)
import { supabase } from './supabaseClient'
import { auth } from './auth'
import { imageFileToDataUrl } from './richText'
import { getActiveCompanyId } from './cloudSync'

const KEY = 'qualytree.validation_certs'
export const MAX_FILE_BYTES = 3 * 1024 * 1024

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

/** 파일 저장 → { id, name, size, type, store } */
export async function putFile(file) {
  if (file.size > MAX_FILE_BYTES * (/^image\//.test(file.type) ? 4 : 1)) throw new Error(`"${file.name}" 파일이 너무 큽니다. 파일당 ${Math.round(MAX_FILE_BYTES / 1048576)}MB 이하(사진은 자동으로 줄여 저장)만 첨부할 수 있습니다.`)
  const data = /^image\/(png|jpe?g|webp|bmp)/.test(file.type) ? await imageFileToDataUrl(file, 1600, 0.85) : await readAsDataUrl(file)
  const meta = { id: uid(), name: file.name, size: file.size, type: /^image\/(png|jpe?g|webp|bmp)/.test(file.type) ? 'image/jpeg' : (file.type || 'application/octet-stream') }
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
