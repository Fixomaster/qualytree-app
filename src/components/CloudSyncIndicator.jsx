// src/components/CloudSyncIndicator.jsx
// 개선과제 #6 — "cloudSync 초기화 시점 UI 표시": 로그인 후 Supabase와 동기화하는
// 동안 화면 우하단에 작은 로딩 표시를 띄운다. 동기화가 끝나면 잠깐 완료 표시 후
// 자동으로 사라진다. 실패해도 화면을 막지 않으므로 에러 표시도 조용히(자동 사라짐).
import React, { useEffect, useState, useRef } from 'react'
import { Loader2, CheckCircle2, AlertTriangle } from 'lucide-react'
import { getSyncStatus, subscribeSyncStatus, getSyncErrors, retrySyncNow } from '../lib/cloudSync'

export default function CloudSyncIndicator() {
  const [status, setStatus] = useState(() => getSyncStatus())
  const [visible, setVisible] = useState(false)
  const hideTimer = useRef(null)
  const [errs, setErrs] = useState([])
  const [open, setOpen] = useState(false)
  useEffect(() => { if (status !== 'error') { setErrs([]); setOpen(false); return }
    const read = () => setErrs(getSyncErrors()); read(); const t = setInterval(read, 2000); return () => clearInterval(t) }, [status])

  useEffect(() => {
    const unsub = subscribeSyncStatus((s) => {
      setStatus(s)
      if (s === 'syncing') {
        setVisible(true)
        if (hideTimer.current) clearTimeout(hideTimer.current)
      } else if (s === 'done') {
        setVisible(true)
        if (hideTimer.current) clearTimeout(hideTimer.current)
        hideTimer.current = setTimeout(() => setVisible(false), 1800)
      } else if (s === 'error') {
        // 서버 저장이 계속 실패 중이면 사라지지 않게 표시(자동 재시도 중)
        setVisible(true)
        if (hideTimer.current) clearTimeout(hideTimer.current)
      } else if (s === 'idle') {
        setVisible(false)
      }
    })
    return () => { unsub(); if (hideTimer.current) clearTimeout(hideTimer.current) }
  }, [])

  if (!visible) return null

  const cfg = {
    syncing: { icon: Loader2, spin: true,  bg: '#EFF6FF', border: '#BFDBFE', color: '#1D4ED8', text: '회사 데이터 동기화 중...' },
    done:    { icon: CheckCircle2, spin: false, bg: '#ECFDF5', border: '#A7F3D0', color: '#047857', text: '동기화 완료' },
    error:   { icon: AlertTriangle, spin: false, bg: '#FEF2F2', border: '#FECACA', color: '#B91C1C', text: '서버 저장 지연 — 자동 재시도 중 (입력 내용은 이 기기에 보관됨)' },
  }[status] || null
  if (!cfg) return null
  const Icon = cfg.icon

  return (
    <div
      style={{
        position: 'fixed', right: 18, bottom: 18, zIndex: 9999,
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '9px 14px', borderRadius: 999,
        background: cfg.bg, border: `1px solid ${cfg.border}`,
        boxShadow: '0 4px 14px rgba(0,0,0,0.08)',
        fontSize: 12.5, fontWeight: 600, color: cfg.color,
        transition: 'opacity 0.2s',
      }}
    >
      <Icon size={14} style={cfg.spin ? { animation: 'qt-spin 1s linear infinite' } : undefined} />
      <span>{cfg.text}</span>
      {status === 'error' && <button onClick={() => retrySyncNow()} style={{ border: '1px solid currentColor', borderRadius: 999, padding: '1px 9px', fontSize: 11.5, background: '#fff', color: 'inherit', cursor: 'pointer' }}>지금 다시 저장</button>}
      {status === 'error' && errs.length > 0 && <button onClick={() => setOpen((v) => !v)} style={{ border: 0, background: 'transparent', color: 'inherit', textDecoration: 'underline', fontSize: 11.5, cursor: 'pointer' }}>{open ? '닫기' : '원인 보기'}</button>}
      {open && (
        <div style={{ position: 'absolute', right: 0, bottom: 'calc(100% + 8px)', width: 360, maxHeight: 240, overflow: 'auto', background: '#fff', color: '#333', border: '1px solid #FECACA', borderRadius: 12, padding: 10, fontWeight: 400, fontSize: 11.5, boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
          <div style={{ fontWeight: 700, marginBottom: 6, color: '#B91C1C' }}>서버에 올라가지 않은 항목 {errs.length}개</div>
          {errs.map((e) => (<div key={e.key} style={{ marginBottom: 6, wordBreak: 'break-all' }}><b>{e.key.replace(/^qualytree\./, '')}</b> · {e.kb.toLocaleString()}KB<br />{e.msg}{e.kb > 2000 ? ' — 용량이 큽니다(그림 용량 줄이기를 사용하세요)' : ''}</div>))}
        </div>
      )}
      <style>{'@keyframes qt-spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }'}</style>
    </div>
  )
}
