import React, { useRef, useState } from 'react'
import { putFile, getFile, delFile } from '../lib/validationCerts'

const SLOTS = [
  { k: 'md', label: '제조업 허가증 사본' },
  { k: 'gmp', label: 'GMP 적합인정서 사본' },
  { k: 'iso', label: 'ISO 13485 인증서 사본' },
  { k: 'etc', label: '기타 인허가·인증 증빙' },
]

/** 인허가·인증 증빙 첨부. files = { md:[meta], gmp:[], iso:[], etc:[] } — 업로드 즉시 onChange로 전달 */
export default function LicenseEvidence({ files, onChange, canEdit }) {
  const [busy, setBusy] = useState('')
  const refs = useRef({})
  const cur = files || {}

  const add = async (k, list) => {
    if (!list.length) return
    const metas = []
    try {
      for (const f of list) { setBusy(`${f.name} 저장 중…`); metas.push(await putFile(f, setBusy)) }
      onChange({ ...cur, [k]: [...(cur[k] || []), ...metas] })
    } catch (e) { alert(e.message || '첨부하지 못했습니다.') }
    setBusy('')
  }
  const open = async (m) => {
    setBusy('파일 불러오는 중…')
    try {
      const d = await getFile(m)
      if (!d || !d.data) { alert('파일을 찾을 수 없습니다.'); setBusy(''); return }
      const blob = await (await fetch(d.data)).blob(); const url = URL.createObjectURL(blob)
      if (/pdf|image\//.test(d.type || '')) window.open(url, '_blank')
      else { const a = document.createElement('a'); a.href = url; a.download = d.name || m.name; a.click() }
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) { alert(e.message || '열 수 없습니다.') }
    setBusy('')
  }
  const del = async (k, m) => {
    if (!window.confirm(`"${m.name}" 파일을 삭제할까요?`)) return
    await delFile(m)
    onChange({ ...cur, [k]: (cur[k] || []).filter((x) => x.id !== m.id) })
  }

  return (
    <div style={{ marginTop: 16, padding: 14, border: '1px solid var(--line)', borderRadius: 10, background: '#fff' }}>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>증빙자료 첨부</div>
      <div style={{ fontSize: 12, color: 'var(--ink-faint)', marginBottom: 10 }}>PDF·사진·문서 파일. 3MB를 넘는 PDF는 자동으로 용량을 줄입니다. 업로드 즉시 서버에 저장됩니다.</div>
      {SLOTS.map((s) => (
        <div key={s.k} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line)' }}>
          <div style={{ width: 170, fontSize: 12.5, fontWeight: 600, paddingTop: 4 }}>{s.label}</div>
          <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(cur[s.k] || []).length === 0 && <span style={{ fontSize: 12, color: 'var(--ink-faint)', paddingTop: 4 }}>첨부 없음</span>}
            {(cur[s.k] || []).map((m) => (
              <span key={m.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '3px 8px', background: '#f3f4f6', borderRadius: 6 }}>
                <a href="#" onClick={(e) => { e.preventDefault(); open(m) }} style={{ color: '#2563EB' }}>{m.name}</a>
                <span style={{ color: '#888' }}>{(m.size / 1024 < 1024 ? Math.round(m.size / 1024) + 'KB' : (m.size / 1048576).toFixed(1) + 'MB')}</span>
                {canEdit && <button type="button" onClick={() => del(s.k, m)} style={{ border: 'none', background: 'none', color: '#b91c1c', cursor: 'pointer' }}>✕</button>}
              </span>
            ))}
          </div>
          {canEdit && (
            <>
              <input ref={(el) => { refs.current[s.k] = el }} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.hwp,.hwpx" style={{ display: 'none' }}
                onChange={(e) => { add(s.k, Array.from(e.target.files || [])); e.target.value = '' }} />
              <button type="button" className="btn-ghost text-[12.5px]" disabled={!!busy} onClick={() => refs.current[s.k] && refs.current[s.k].click()}>+ 파일 첨부</button>
            </>
          )}
        </div>
      ))}
      {busy && <div style={{ fontSize: 12, color: 'var(--moss)', marginTop: 6 }}>{busy}</div>}
    </div>
  )
}
