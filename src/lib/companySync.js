// src/lib/companySync.js
// 회사 정보는 두 곳에 있다: 기본정보 메뉴(qualytree.company_master, 최신 원본)와 온보딩(onboarding.company, 가입 때 입력).
// 두 값이 달라지지 않도록 기본정보 → 온보딩 방향으로 맞추고, 남은 오래된 값을 확인·정리하는 도구를 제공한다.
import { onboarding } from './onboardingState'
import { COMPANY_MASTER_KEY } from './companyState'

// [온보딩 필드, 기본정보 필드, 표시 이름]
export const COMPANY_FIELD_MAP = [
  ['name', 'companyName', '회사명'], ['ceo', 'ceoName', '대표자'], ['bizNumber', 'bizNumber', '사업자등록번호'],
  ['licenseNo', 'mdLicenseNumber', '제조업 허가번호'], ['address', 'address', '주소'], ['phone', 'phone', '전화'],
  ['email', 'email', '이메일'], ['qmRep', 'qmgr', '품질책임자'], ['employeeCount', 'employeeCount', '종업원 수'],
]
const has = (v) => v != null && String(v).trim() !== ''
const master = () => { try { return JSON.parse(localStorage.getItem(COMPANY_MASTER_KEY) || '{}') || {} } catch { return {} } }

/** 항목별 비교 → [{ label, master, onboarding, state }]  state: same | diff | obOnly(기본정보 없음) | masterOnly | empty */
export function compareCompany() {
  const m = master(), c = (onboarding.load().company) || {}
  return COMPANY_FIELD_MAP.map(([ok, mk, label]) => {
    const a = m[mk], b = c[ok]
    const state = has(a) && has(b) ? (String(a).trim() === String(b).trim() ? 'same' : 'diff') : has(b) ? 'obOnly' : has(a) ? 'masterOnly' : 'empty'
    return { ok, mk, label, master: has(a) ? String(a) : '', onboarding: has(b) ? String(b) : '', state }
  })
}

/** 기본정보 값을 온보딩에 반영. clearOrphans=true 이면 기본정보에 없는 온보딩 값(오래된 샘플값)을 비운다. */
export function syncMasterToOnboarding({ clearOrphans = false } = {}) {
  const m = master(); const ob = onboarding.load(); const c = { ...(ob.company || {}) }
  let changed = 0
  COMPANY_FIELD_MAP.forEach(([ok, mk]) => {
    if (has(m[mk])) { if (String(c[ok] || '') !== String(m[mk])) { c[ok] = m[mk]; changed++ } }
    else if (clearOrphans && has(c[ok])) { c[ok] = ''; changed++ }
  })
  if (changed) onboarding.save({ ...ob, company: c })
  return changed
}
