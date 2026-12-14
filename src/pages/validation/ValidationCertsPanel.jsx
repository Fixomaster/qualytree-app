// src/pages/validation/ValidationCertsPanel.jsx — 밸리데이션 성적서(시험·검증 성적서) 첨부·관리
import React, { useState } from 'react'
import { listCerts, saveCerts, newCertId, actor, putFile, getFile, delFile, MAX_FILE_BYTES } from '../../lib/validationCerts'

const TARGETS = ['IQ (설치적격성)', 'OQ (운전적격성)', 'PQ (성능적격성)', '공정 밸리데이션', '세척 밸리데이션', '멸균 밸리데이션', '포장 밸리데이션', '소프트웨어(CSV)', '기타']
const RESULTS = ['적합', '부적합', '해당없음']
const who = (b) => (b && (b.name ? `${b.name} (${b.email || ''})` : b.email)) || '—'
const fmt = (iso) => { const d = new Date(iso); if (isNaN(d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` }
const size = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB')
const EMPTY = { title: '', no: '', org: '', date: '', target: TARGETS[0], result: '적합', note: '' }

export default function ValidationCertsPanel({ productKey, productLabel }) {
  const [list, setList] = useState(() => listCerts(productKey))
  const [form, setForm] = useState(EMPTY)
  const [editId, setEditId] = useState(null)
  const [files, setFiles] = useState([]) // 새로 고른 파일(File[])
  const [busy, setBusy] = useState('')
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const inp = 'input-base text-[12.5px] w-full'
  const lab = { fontSize: 10.5, color: 'var(--ink-faint)', marginBottom: 2 }

  const persist = (next) => { if (!saveCerts(productKey, next)) { alert('저장 공간이 부족해 목록을 저장하지 못했습니다.'); return false } setList(next); return true }
  const startNew = () => { setForm(EMPTY); setEditId(null); setFiles([]); setOpen(true) }
  const startEdit = (c) => { setForm({ title: c.title, no: c.no, org: c.org, date: c.date, target: c.target, result: c.result, note: c.note }); setEditId(c.id); setFiles([]); setOpen(true) }

  const save = async () => {
    if (!form.title.trim()) { alert('성적서 이름을 입력하세요.'); return }
    setBusy('저장 중…')
    try {
      const metas = []
      for (const f of files) metas.push(await putFile(f, setBusy))
      const me = actor(); const now = new Date().toISOString()
      if (editId) {
        persist(list.map((c) => (c.id === editId ? { ...c, ...form, files: [...(c.files || []), ...metas], log: [...(c.log || []), { at: now, by: me, action: metas.length ? `수정·파일 ${metas.length}건 추가` : '수정' }] } : c)))
      } else {
        persist([{ id: newCertId(), ...form, files: metas, log: [{ at: now, by: me, action: `등록${metas.length ? ` (파일 ${metas.length}건)` : ''}` }] }, ...list])
      }
      setOpen(false); setFiles([]); setEditId(null)
    } catch (e) { alert(e.message || '저장하지 못했습니다.') }
    setBusy('')
  }
  const removeFile = async (c, f) => {
    if (!window.confirm(`"${f.name}" 파일을 삭제할까요?`)) return
    await delFile(f)
    persist(list.map((x) => (x.id === c.id ? { ...x, files: x.files.filter((y) => y.id !== f.id), log: [...(x.log || []), { at: new Date().toISOString(), by: actor(), action: `파일 삭제: ${f.name}` }] } : x)))
  }
  const removeCert = async (c) => {
    if (!window.confirm(`성적서 "${c.title}"와 첨부 파일 ${(c.files || []).length}건을 모두 삭제할까요?`)) return
    for (const f of c.files || []) await delFile(f)
    persist(list.filter((x) => x.id !== c.id))
  }
  const openFile = async (f) => {
    setBusy('파일 불러오는 중…')
    try {
      const d = await getFile(f)
      if (!d || !d.data) { alert('파일을 찾을 수 없습니다. (다른 계정/브라우저에서 올린 로컬 파일이거나 삭제되었을 수 있습니다)'); setBusy(''); return }
      const blob = await (await fetch(d.data)).blob()
      const url = URL.createObjectURL(blob)
      if (/pdf|image\//.test(d.type || '')) window.open(url, '_blank')
      else { const a = document.createElement('a'); a.href = url; a.download = d.name || f.name; a.click() }
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) { alert(e.message || '열 수 없습니다.') }
    setBusy('')
  }

  const shown = list.filter((c) => { const q = filter.trim().toLowerCase(); return !q || [c.title, c.no, c.org, c.target, c.note].some((v) => (v || '').toLowerCase().includes(q)) })
  const badge = (r) => ({ background: r === '적합' ? '#e6f4ea' : r === '부적합' ? '#fde8e8' : '#f3f4f6', color: r === '적합' ? '#166534' : r === '부적합' ? '#b91c1c' : '#4b5563' })

  return (
    <div className="space-y-3">
      <div className="card-base p-3 flex items-center gap-2 flex-wrap">
        <div className="text-[13px] font-semibold flex-1" style={{ color: 'var(--ink)' }}>밸리데이션 성적서 {productLabel ? `· ${productLabel}` : ''} <span className="font-normal text-[12px]" style={{ color: 'var(--ink-faint)' }}>({list.length}건)</span></div>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="성적서명·번호·기관 검색" className="input-base text-[12.5px]" style={{ width: 210 }} />
        <button onClick={startNew} className="btn-primary text-[12.5px]">+ 성적서 등록</button>
        {busy && <span className="text-[12px]" style={{ color: 'var(--rust)' }}>{busy}</span>}
      </div>

      {open && (
        <div className="card-base p-4" style={{ border: '2px solid var(--moss)' }}>
          <div className="text-[13px] font-semibold mb-2" style={{ color: 'var(--moss)' }}>{editId ? '성적서 수정' : '성적서 등록'}</div>
          <div className="grid md:grid-cols-3 gap-2">
            <div className="md:col-span-2"><div style={lab}>성적서 이름 *</div><input className={inp} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="예: 멸균 밸리데이션 시험성적서 (EO)" /></div>
            <div><div style={lab}>성적서 번호</div><input className={inp} value={form.no} onChange={(e) => setForm({ ...form, no: e.target.value })} /></div>
            <div><div style={lab}>발급·시험 기관</div><input className={inp} value={form.org} onChange={(e) => setForm({ ...form, org: e.target.value })} placeholder="예: KTR, KTL, 사내" /></div>
            <div><div style={lab}>발급·시험일</div><input type="date" className={inp} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
            <div><div style={lab}>대상</div><select className={inp} value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })}>{TARGETS.map((t) => <option key={t}>{t}</option>)}</select></div>
            <div><div style={lab}>결과</div><select className={inp} value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })}>{RESULTS.map((t) => <option key={t}>{t}</option>)}</select></div>
            <div className="md:col-span-2"><div style={lab}>비고</div><input className={inp} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
          </div>
          <div className="mt-3">
            <div style={lab}>성적서 파일 (PDF·사진·Word·Excel 등, 큰 PDF·사진은 자동으로 용량을 줄여 저장(PDF는 글자 선택 불가) · 여러 개 선택 가능)</div>
            <input type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files || []))} className="text-[12px]" />
            {files.length > 0 && <div className="text-[11.5px] mt-1" style={{ color: 'var(--ink-mute)' }}>{files.map((f) => `${f.name} (${size(f.size)})`).join(' · ')}</div>}
          </div>
          <div className="flex gap-2 mt-3">
            <button onClick={save} disabled={!!busy} className="btn-primary text-[12.5px]">저장</button>
            <button onClick={() => { setOpen(false); setEditId(null) }} className="btn-ghost text-[12.5px]">취소</button>
          </div>
        </div>
      )}

      {shown.length === 0 && <div className="card-base p-8 text-center text-[12.5px]" style={{ color: 'var(--ink-faint)' }}>등록된 성적서가 없습니다. "+ 성적서 등록"으로 시험·검증 성적서 파일을 첨부하세요.</div>}
      <div className="space-y-2">
        {shown.map((c) => (
          <div key={c.id} className="card-base p-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13.5px] font-semibold flex-1 min-w-0" style={{ color: 'var(--ink)' }}>{c.title}</span>
              <span className="text-[11px] px-2 py-0.5 rounded-full" style={badge(c.result)}>{c.result}</span>
              <button onClick={() => startEdit(c)} className="text-[12px]" style={{ color: 'var(--moss)', fontWeight: 600 }}>수정/파일 추가</button>
              <button onClick={() => removeCert(c)} className="text-[12px]" style={{ color: 'var(--rust)' }}>삭제</button>
            </div>
            <div className="text-[11.5px] mt-1" style={{ color: 'var(--ink-mute)' }}>
              {[c.target, c.no && `번호 ${c.no}`, c.org, c.date].filter(Boolean).join(' · ')}{c.note ? ` — ${c.note}` : ''}
            </div>
            <div className="flex gap-1.5 flex-wrap mt-2">
              {(c.files || []).length === 0 && <span className="text-[11.5px]" style={{ color: 'var(--ink-faint)' }}>첨부 파일 없음</span>}
              {(c.files || []).map((f) => (
                <span key={f.id} className="inline-flex items-center gap-1 text-[12px] px-2 py-1 rounded-lg" style={{ background: 'var(--bg-soft)' }}>
                  <button onClick={() => openFile(f)} style={{ color: 'var(--moss)', fontWeight: 600 }}>📎 {f.name}</button>
                  <span style={{ color: 'var(--ink-faint)' }}>{size(f.size)}</span>
                  <button onClick={() => removeFile(c, f)} title="파일 삭제" style={{ color: 'var(--ink-faint)' }}>×</button>
                </span>
              ))}
            </div>
            {(c.log || []).length > 0 && (
              <div className="text-[10.5px] mt-1.5" style={{ color: 'var(--ink-faint)' }}>
                {c.log.slice(-3).reverse().map((l, i) => <div key={i}>{fmt(l.at)} · {l.action} · {who(l.by)}</div>)}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
