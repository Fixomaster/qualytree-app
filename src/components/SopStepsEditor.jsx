// src/components/SopStepsEditor.jsx
// SOP 작업 단계(작업내용·사용 치공구·비고) 순서 입력 — 제품·공정 마스터와 작업표준서 메뉴가 함께 쓴다.
import React, { useState } from 'react'

const uid = () => 's' + Date.now() + Math.random().toString(36).slice(2, 6)
export const mkStep = (o = {}) => ({ id: uid(), work: '', tooling: '', note: '', ...o })

export default function SopStepsEditor({ steps, onChange }) {
  const [bulk, setBulk] = useState('')
  const [bulkOpen, setBulkOpen] = useState(false)
  const lab = { fontSize: 10.5, color: '#9ca3af', marginBottom: 2 }
  const inp = 'input-base text-[12.5px] w-full'
  const list = steps || []
  const focusStep = (id, field) => setTimeout(() => { const el = document.querySelector(`[data-step="${id}-${field}"]`); if (el) el.focus() }, 30)
  const setStep = (id, k, v) => onChange(list.map((x) => (x.id === id ? { ...x, [k]: v } : x)))
  const addAfter = (idx) => { const ns = mkStep(); const n = list.slice(); n.splice(idx + 1, 0, ns); onChange(n); focusStep(ns.id, 'work') }
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= list.length) return; const n = list.slice(); [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  const applyBulk = () => {
    const parsed = bulk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const parts = l.replace(/^\s*\d{1,3}\s*[.)\-:]\s*/, '').split(/\t|\s\|\s|\|/).map((t) => t.trim())
      return mkStep({ work: parts[0] || '', tooling: parts[1] || '', note: parts[2] || '' })
    }).filter((x) => x.work)
    if (!parsed.length) { alert('붙여넣은 내용에서 작업 단계를 찾지 못했습니다.'); return }
    onChange([...list, ...parsed]); setBulk(''); setBulkOpen(false)
  }
  return (
    <div>
      {list.length === 0 && <div className="text-[12px] py-3 text-center" style={{ color: '#9ca3af' }}>입력된 작업 단계가 없습니다. 아래 "+ 단계 추가"로 시작하세요.</div>}
      <div className="space-y-2">
        {list.map((x, i) => (
          <div key={x.id} className="rounded-lg p-2.5 flex gap-2 items-start" style={{ background: '#f3f2ee' }}>
            <span className="font-mono text-[12px] w-7 text-center pt-6" style={{ color: '#b45309' }}>{i + 1}</span>
            <div className="flex-1 grid md:grid-cols-[2fr_1.2fr_1fr] gap-2">
              <div><div style={lab}>작업내용</div><textarea rows={2} data-step={`${x.id}-work`} className={inp} value={x.work} onChange={(e) => setStep(x.id, 'work', e.target.value)} placeholder="예: 납품서와 발주서의 품명·수량을 대조한다" /></div>
              <div><div style={lab}>사용 치공구</div><textarea rows={2} data-step={`${x.id}-tooling`} className={inp} value={x.tooling} onChange={(e) => setStep(x.id, 'tooling', e.target.value)} placeholder="예: 버니어캘리퍼스, 검사 지그 J-01" /></div>
              <div><div style={lab}>비고·주의사항 (Enter = 다음 단계)</div><input data-step={`${x.id}-note`} className={inp} value={x.note} onChange={(e) => setStep(x.id, 'note', e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAfter(i) } }} placeholder="예: 장갑 착용" /></div>
            </div>
            <div className="flex flex-col gap-1 pt-4">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="px-1.5 rounded text-[11px] disabled:opacity-30" style={{ border: '1px solid #e5e7eb', background: '#fff' }}>▲</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === list.length - 1} className="px-1.5 rounded text-[11px] disabled:opacity-30" style={{ border: '1px solid #e5e7eb', background: '#fff' }}>▼</button>
              <button type="button" onClick={() => onChange(list.filter((y) => y.id !== x.id))} className="px-1.5 rounded text-[11px]" style={{ color: '#b91c1c', border: '1px solid #e5e7eb', background: '#fff' }}>삭제</button>
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-3 flex-wrap">
        <button type="button" onClick={() => { const ns = mkStep(); onChange([...list, ns]); focusStep(ns.id, 'work') }} className="btn-ghost text-[12px]">+ 단계 추가</button>
        <button type="button" onClick={() => setBulkOpen((v) => !v)} className="btn-ghost text-[12px]">📋 여러 단계 한 번에 붙여넣기</button>
      </div>
      {bulkOpen && (
        <div className="mt-2">
          <div className="text-[11.5px] mb-1" style={{ color: '#6b7280' }}>한 줄에 한 단계씩 붙여넣으세요. "작업내용 | 사용 치공구 | 비고" 순서로 | (세로선) 또는 탭으로 구분하면 칸이 나뉘어 입력됩니다. 앞의 번호(1. 2) 등)는 자동으로 지워집니다.</div>
          <textarea rows={6} value={bulk} onChange={(e) => setBulk(e.target.value)} className="input-base text-[12.5px] w-full" style={{ fontFamily: 'monospace' }} placeholder={'1. 납품서와 발주서 대조 | 없음 | 수량·품명\n2. 외관 육안 검사 | 확대경 | 장갑 착용\n3. 외경 측정 | 마이크로미터, 검사 지그 J-01'} />
          <button type="button" onClick={applyBulk} className="btn-primary text-[12px] mt-2">단계로 변환</button>
        </div>
      )}
    </div>
  )
}
