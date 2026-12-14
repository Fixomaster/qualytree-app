import React, { useState, useMemo, useEffect } from 'react'
import { Printer, Eye, CheckCircle, Circle } from 'lucide-react'
import AppLayout from '../../components/AppLayout'
import { onboarding, productKeyOf } from '../../lib/onboardingState'
import { buildBinderParts, buildBinderHtml, printBinder, loadManualPart, loadSelfInspectionPart } from '../../lib/gmpBinder'

export default function GmpBinderHub() {
  const ob = onboarding.load()
  const products = ob.products || []
  const [pk, setPk] = useState(() => (products[0] ? productKeyOf(products[0]) : 'main'))
  const [tick, setTick] = useState(0)
  const [manual, setManual] = useState(null)
  useEffect(() => { let on = true; setManual(null); loadManualPart().then((m) => { if (on) setManual(m) }).catch((e) => { if (on) setManual({ count: 0, html: '', error: String(e.message || e) }) }); return () => { on = false } }, [tick])
  const [selfIns, setSelfIns] = useState(null)
  useEffect(() => { let on = true; loadSelfInspectionPart().then((x) => { if (on) setSelfIns(x) }).catch(() => {}); return () => { on = false } }, [tick])
  const model = useMemo(() => {
    const m = buildBinderParts(pk)
    if (selfIns) { const i = m.parts.findIndex((p) => p.id === 'kgmp_importer'); m.parts.splice(i < 0 ? m.parts.length : i, 0, selfIns) }
    if (manual) m.parts = m.parts.map((p) => (p.id === 'manual' ? { ...p, title: `품질매뉴얼 ${manual.count}개 섹션`, count: manual.count, html: manual.html } : p))
    return m
  }, [pk, tick, manual, selfIns]) // eslint-disable-line
  const [sel, setSel] = useState(null)
  const [showPreview, setShowPreview] = useState(false)
  useEffect(() => { setSel(model.parts.filter((p) => p.count > 0 && !p.defaultOff).map((p) => p.id)) }, [pk, tick, manual, selfIns]) // eslint-disable-line
  const ids = sel || []
  const toggle = (id) => setSel((s) => (s || []).includes(id) ? s.filter((x) => x !== id) : [...(s || []), id])
  const groups = []
  model.parts.forEach((p) => { let g = groups.find((x) => x.name === p.group); if (!g) groups.push(g = { name: p.group, items: [] }); g.items.push(p) })
  const ready = model.parts.filter((p) => p.count > 0).length
  const built = useMemo(() => (showPreview ? buildBinderHtml(model, ids) : null), [showPreview, model, sel]) // eslint-disable-line
  const srcDoc = built ? `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${built.css}body{padding:18px 26px;max-width:900px;margin:0 auto}.sec{page-break-before:auto;margin-top:34px;padding-top:18px;border-top:3px solid #1a4731}.cover{padding:40px 0}</style></head><body>${built.html}</body></html>` : ''

  return (
    <AppLayout title="GMP 통합 문서집" subtitle="입력한 모든 GMP 문서를 한눈에 보고 한 번에 인쇄·PDF 저장">
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '20px' }}>
        <div className="card-base p-4 mb-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <div className="text-[11px]" style={{ color: 'var(--ink-faint)' }}>제품 선택</div>
              <select className="input-base text-[13px]" value={pk} onChange={(e) => { setPk(e.target.value); setShowPreview(false) }}>
                {products.length === 0 && <option value="main">(등록된 제품 없음)</option>}
                {products.map((p) => <option key={productKeyOf(p)} value={productKeyOf(p)}>{p.name || '(제품명 없음)'}</option>)}
              </select>
            </div>
            <div className="text-[12.5px]" style={{ color: 'var(--ink-mute)' }}>작성된 문서 {ready} / {model.parts.length}개 항목 · 선택 {ids.length}개</div>
            <div className="ml-auto flex gap-2 flex-wrap">
              <button className="btn-ghost text-[12.5px]" onClick={() => setTick((t) => t + 1)}>↻ 새로고침</button>
              <button className="btn-ghost text-[12.5px]" onClick={() => setShowPreview((v) => !v)}><Eye size={14} className="inline mr-1" />{showPreview ? '미리보기 닫기' : '한눈에 보기'}</button>
              <button className="btn-primary text-[12.5px]" onClick={() => printBinder(model, ids)}><Printer size={14} className="inline mr-1" />인쇄 / PDF 저장</button>
            </div>
          </div>
          {manual && manual.error && <div className="text-[11.5px] mt-2" style={{ color: '#b91c1c' }}>품질매뉴얼을 불러오지 못했습니다: {manual.error}</div>}
          <div className="text-[11.5px] mt-2" style={{ color: 'var(--ink-faint)' }}>인쇄 창에서 "대상: PDF로 저장"을 선택하면 표지·목차가 포함된 한 권의 PDF가 됩니다. 비어 있는 항목은 자동으로 제외됩니다.</div>
        </div>

        <div className="grid gap-4" style={{ gridTemplateColumns: showPreview ? '300px 1fr' : '1fr' }}>
          <div className="card-base p-4">
            <div className="flex gap-2 mb-2">
              <button className="btn-ghost text-[11.5px]" onClick={() => setSel(model.parts.filter((p) => p.count > 0 && !p.defaultOff).map((p) => p.id))}>작성된 것 모두 선택</button>
              <button className="btn-ghost text-[11.5px]" onClick={() => setSel([])}>선택 해제</button>
            </div>
            {groups.map((g) => (
              <div key={g.name} className="mb-3">
                <div className="text-[12px] font-semibold mb-1" style={{ color: 'var(--moss)' }}>{g.name}</div>
                {g.items.map((p) => {
                  const empty = p.count === 0
                  return (
                    <label key={p.id} className="flex items-center gap-2 py-1 text-[12.5px]" style={{ opacity: empty ? 0.55 : 1, cursor: empty ? 'default' : 'pointer' }}>
                      <input type="checkbox" disabled={empty} checked={!empty && ids.includes(p.id)} onChange={() => toggle(p.id)} />
                      {empty ? <Circle size={13} color="#b91c1c" /> : <CheckCircle size={13} color="#15803d" />}
                      <span>{p.title}</span>
                      {empty && <span className="text-[10.5px]" style={{ color: '#b91c1c' }}>미작성</span>}
                    </label>
                  )
                })}
              </div>
            ))}
          </div>
          {showPreview && (
            <div className="card-base p-0 overflow-hidden">
              {built && built.count ? <iframe title="GMP 통합 문서집 미리보기" srcDoc={srcDoc} style={{ width: '100%', height: '78vh', border: 0, background: '#fff' }} />
                : <div className="p-8 text-center text-[13px]" style={{ color: 'var(--ink-faint)' }}>선택한 항목 중 작성된 내용이 없습니다.</div>}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  )
}
