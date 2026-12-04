// src/lib/validationCerts.js
// 밸리데이션 성적서(시험·검증 성적서) 목록 + 첨부파일 보관.
// - 목록(메타데이터)은 localStorage 'qualytree.validation_certs'(회사 데이터와 자동 동기화)
// - 파일 본체는 용량이 커서 company_data(data_type='attachment')에 파일 한 개당 한 행으로 저장 → 다른 PC·사용자도 열람
//   (회사 계정이 없는 데모 사용자는 이 브라우저에만 소규모 저장)
import { supabase } from './supabaseClient'
import { auth } from './auth'
import { imageFileToDataUrl } from './richText'

const KEY = 'qualytree.validation_certs'
export const MAX_FILE_BYTES = 3 * 1024 * 1024
const MAX_LOCAL_BYTES = 1.5 * 1024 * 1024
const uid = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

function loadAll() { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} } }
export function listCerts(productKey) { const l = loadAll()[productKey || 'main']; return Array.isArray(l) ? l : [] }
export function saveCerts(productKey, list) {
  const all = loadAll(); all[productKey || 'main'] = list
  try { localStorage.setItem(KEY, JSON.stringify(all)); return true } catch { return false }
}
export function newCertId() { return uid() }
export function actor() { try { const u = auth.current(); return { name: (u && u.name) || '', email: (u && u.email) || '' } } catch { return { name: '', email: '' } } }
const companyId = () => { try { const u = auth.current(); return (u && u.company && u.company.id) || null } catch { return null } }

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
  if (data.length > MAX_LOCAL_BYTES) throw new Error('로그인한 회사 계정이 아니라 이 브라우저에는 1.5MB 이하만 저장할 수 있습니다.')
  try { localStorage.setItem('attach.local.' + meta.id, JSON.stringify({ name: meta.name, type: meta.type, data })) } catch { throw new Error('브라우저 저장 공간이 부족합니다.') }
  return { ...meta, store: 'local' }
}
/** 파일 본체 읽기 → { name, type, data(dataURL) } */
export async function getFile(meta) {
  if (meta.store === 'local') { try { return JSON.parse(localStorage.getItem('attach.local.' + meta.id) || 'null') } catch { return null } }
  const cid = companyId(); if (!cid) return null
  const { data, error } = await supabase.from('company_data').select('payload').eq('company_id', cid).eq('data_type', 'attachment').eq('data_key', 'file:' + meta.id).maybeSingle()
  if (error || !data) return null
  return data.payload
}
export async function delFile(meta) {
  if (meta.store === 'local') { try { localStorage.removeItem('attach.local.' + meta.id) } catch { /* ignore */ } return }
  const cid = companyId(); if (!cid) return
  await supabase.from('company_data').delete().eq('company_id', cid).eq('data_type', 'attachment').eq('data_key', 'file:' + meta.id)
}
