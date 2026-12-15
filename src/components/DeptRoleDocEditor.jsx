import React, { useState, useEffect } from 'react'
import { onboarding } from '../lib/onboardingState'
import { companyDocs } from '../lib/companyState'

// 부서별 직무기술서·권한책임서 — 기본정보 › 조직도·직무기술서(companyDocs.roleDocs)와 같은 데이터를 읽고 쓴다.
// 조직·책임 화면에서 고쳐도, 기본정보 화면에서 고쳐도 같은 값이다.
export function deptByName(name) {
  const ob = onboarding.load()
  return (ob.departments || []).find((d) => d.name === name) || null
}

export default function DeptRoleDocEditor({ deptName, canEdit = true }) {
  const dept = deptByName(deptName)
  const read = () => (dept ? companyDocs.getRoleDoc(dept.id) : null) || { jobDescription: '', authorityResponsibility: '' }
  const [jd, setJd] = useState(() => read().jobDescription || '')
  const [ar, setAr] = useState(() => read().authorityResponsibility || '')
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState(false)
  useEffect(() => { const r = read(); setJd(r.jobDescription || ''); setAr(r.authorityResponsibility || ''); setMsg('') }, [deptName]) // eslint-disable-line
  if (!dept) return (
    <div className="text-[11.5px] mb-3" style={{ color: 'var(--ink-faint)' }}>
      이 부서("{deptName || '미지정'}")는 기본정보의 조직도에 등록되어 있지 않아 직무기술서·권한책임서와 연동되지 않습니다. 기본정보 › 조직도에서 부서를 먼저 등록하세요.
    </div>
  )
  const saved = read()
  const dirty = jd !== (saved.jobDescription || '') || ar !== (saved.authorityResponsibility || '')
  const save = () => { companyDocs.upsertRoleDoc(dept.id, dept.name, { jobDescription: jd, authorityResponsibility: ar }); setMsg('저장되었습니다. 기본정보의 직무기술서·권한책임서에도 같은 내용이 반영됩니다.') }
  return (
    <div className="mb-3 rounded-xl p-3" style={{ border: '1px solid var(--line)', background: 'var(--bg-soft)' }}>
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full text-left text-[12.5px] font-semibold" style={{ color: 'var(--moss)' }}>
        {open ? '▾' : '▸'} {dept.name} 부서 직무기술서 · 권한책임서 <span style={{ fontWeight: 400, color: 'var(--ink-faint)' }}>(기본정보와 연동 — 어디서 고쳐도 함께 바뀝니다){(jd || ar) ? ' · 작성됨' : ' · 미작성'}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <div>
            <div className="text-[11px]" style={{ color: 'var(--ink-faint)' }}>직무기술서</div>
            <textarea className="input-base text-[12.5px] w-full" rows={4} value={jd} onChange={(e) => { setJd(e.target.value); setMsg('') }} disabled={!canEdit} placeholder="담당 업무·필요 자격·보고체계 등" />
          </div>
          <div>
            <div className="text-[11px]" style={{ color: 'var(--ink-faint)' }}>권한 및 책임서</div>
            <textarea className="input-base text-[12.5px] w-full" rows={4} value={ar} onChange={(e) => { setAr(e.target.value); setMsg('') }} disabled={!canEdit} placeholder="의사결정 권한 범위·품질 관련 책임 사항" />
          </div>
          <div className="flex items-center gap-2">
            {canEdit && <button type="button" className="btn-primary text-[12px]" disabled={!dirty} onClick={save}>부서 문서 저장</button>}
            <button type="button" className="btn-ghost text-[12px]" onClick={() => { setJd((v) => v || ''); }} style={{ display: 'none' }} />
            {msg && <span className="text-[11.5px]" style={{ color: '#15803d' }}>{msg}</span>}
          </div>
        </div>
      )}
    </div>
  )
}
