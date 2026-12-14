import React, { useState } from 'react'
import { compareCompany, syncMasterToOnboarding } from '../lib/companySync'

const BADGE = { same: ['일치', '#15803d'], diff: ['다름', '#b45309'], obOnly: ['온보딩에만 있음', '#b91c1c'], masterOnly: ['기본정보에만 있음', '#1d4ed8'], empty: ['비어 있음', '#9ca3af'] }

export default function OnboardingCompanyCleanup() {
  const [rows, setRows] = useState(() => compareCompany())
  const [msg, setMsg] = useState('')
  const issues = rows.filter((r) => r.state === 'diff' || r.state === 'obOnly')
  if (!issues.length && !msg) return null
  const run = (clear) => {
    const msgTxt = clear ? '기본정보에 없는 온보딩 값(오래된 샘플값 포함)을 비우고, 다른 값은 기본정보 값으로 맞춥니다. 진행할까요?' : '온보딩의 회사 정보를 기본정보 값으로 맞춥니다. 진행할까요?'
    if (!window.confirm(msgTxt)) return
    const n = syncMasterToOnboarding({ clearOrphans: clear })
    setRows(compareCompany()); setMsg(`${n}개 항목을 정리했습니다.`)
  }
  return (
    <div style={{ border: '1px solid #FCD34D', background: '#FFFBEB', borderRadius: 10, padding: '12px 16px', marginBottom: 18 }}>
      <div style={{ fontWeight: 700, fontSize: 13, color: '#92400E', marginBottom: 6 }}>가입(온보딩) 때 입력한 회사 정보가 이 화면과 다릅니다</div>
      {issues.length > 0 && (
        <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse', marginBottom: 8 }}>
          <thead><tr>{['항목', '기본정보(최신)', '온보딩(예전 값)', '상태'].map((h) => <th key={h} style={{ textAlign: 'left', padding: '3px 6px', borderBottom: '1px solid #FDE68A' }}>{h}</th>)}</tr></thead>
          <tbody>{issues.map((r) => (
            <tr key={r.ok}><td style={{ padding: '3px 6px' }}>{r.label}</td><td style={{ padding: '3px 6px' }}>{r.master || '—'}</td><td style={{ padding: '3px 6px' }}>{r.onboarding || '—'}</td><td style={{ padding: '3px 6px', color: BADGE[r.state][1], fontWeight: 600 }}>{BADGE[r.state][0]}</td></tr>
          ))}</tbody>
        </table>
      )}
      {issues.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn-primary text-[12px]" onClick={() => run(true)}>기본정보 기준으로 정리 (없는 값은 비움)</button>
          <button type="button" className="btn-ghost text-[12px]" onClick={() => run(false)}>다른 값만 기본정보로 맞춤</button>
        </div>
      )}
      {msg && <div style={{ fontSize: 12, color: '#15803d', marginTop: 6 }}>{msg}</div>}
    </div>
  )
}
