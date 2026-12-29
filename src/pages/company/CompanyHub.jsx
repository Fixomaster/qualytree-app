import React, { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Building2,
  IdCard,
  Users,
  BadgeCheck,
  Plus,
  Trash2,
  Paperclip,
  Download,
  X,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Printer,
} from 'lucide-react'
import AppLayout from '../../components/AppLayout'
import HubBanner from '../../components/HubBanner'
import { auth } from '../../lib/auth'
import { permissions, requirePermission } from '../../lib/permissions'
import { companyDocs, DOC_CATEGORY, QM_STATUS, QM_REQUIREMENTS, getCompanyProfile } from '../../lib/companyState'
import { onboarding } from '../../lib/onboardingState'
import { fileStore } from '../../lib/fileStore'
import OrgChartDiagram from '../../components/OrgChartDiagram'
import { saveOrgChartImage, loadOrgChartImage } from '../../lib/orgChartImage'
import { syncMasterToOnboarding } from '../../lib/companySync'
import OnboardingCompanyCleanup from '../../components/OnboardingCompanyCleanup'
import LicenseEvidence from '../../components/LicenseEvidence'
import { printQmAppointmentLetter } from '../../lib/pdfPrint'

export default function CompanyHub() {
  const user = auth.current()
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState(() => searchParams.get('tab') || 'profile') // profile | docs | org | qm
  const [tick, setTick] = useState(0)
  const refresh = () => setTick((x) => x + 1)
  const [toast, setToast] = useState(null)
  const showToast = (t) => { setToast(t); setTimeout(() => setToast(null), 2400) }

  const s = companyDocs.load()
  const ob = onboarding.load()
  const departments = ob?.departments || []
  const company = ob?.company || {}
  const qm = s.qualityManager
  // 기업정보 완료 여부 — 기업정보 탭이 저장하는 company_master를 우선, 온보딩 값으로 보완
  const profile = getCompanyProfile(company)
  const profileDone = !!(profile.name && profile.bizNumber && profile.ceo)

  return (
    <AppLayout user={user} title="기본정보" subtitle="기업정보 / 회사문서함 / 조직도(직무기술서·권한책임서) / 품질책임자 지정">
      <HubBanner icon={Building2} title="회사 정보" subtitle="기본정보 설정" color="#475569" />
      <div className="px-6 lg:px-8 py-6 max-w-[1280px] mx-auto fade-in">
        {toast && (
          <div className="fixed top-20 right-6 z-50 px-4 py-2.5 rounded-lg text-[13px] flex items-center gap-2 fade-in"
            style={{ background: 'var(--moss)', color: 'var(--bg)', boxShadow: '0 6px 20px rgba(15,26,20,0.18)', fontWeight: 500 }}>
            ✓ {toast}
          </div>
        )}

        <div className="mb-5">
          <span className="font-mono text-[10px] tracking-[0.18em] uppercase" style={{ color: 'var(--moss)' }}>ORG · BASIC INFO</span>
          <div className="font-display text-[26px] mt-1" style={{ color: 'var(--ink)', fontWeight: 500 }}>기본정보</div>
          <div className="text-[12.5px] mt-0.5" style={{ color: 'var(--ink-mute)' }}>
            의료기기 제조업체 정보, 사업자등록증·대리인계약서·제조소등록자료·수입업허가증·제조소GMP인증서·ISO 13485 인증서, 조직도, 품질책임자 지정을 한 곳에서 관리합니다.
            여기 입력한 정보는 품질문서·인허가 대시보드 등 관련 화면에 자동으로 반영됩니다.
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
          <StatCard label="기업정보" value={profileDone ? '입력완료' : '미입력'} hint="회사명·사업자번호·대표자" icon={IdCard} tone={profileDone ? undefined : 'amber'} />
          <StatCard label="회사 문서" value={`${Object.values(DOC_CATEGORY).filter((cat) => s.documents.some((d) => d.category === cat) || (s.naCategories || []).includes(cat)).length} / ${Object.values(DOC_CATEGORY).length}`} hint="필수 항목 등록 현황 (해당없음 포함)" icon={Building2} tone={Object.values(DOC_CATEGORY).every((cat) => s.documents.some((d) => d.category === cat) || (s.naCategories || []).includes(cat)) ? undefined : 'amber'} />
          <StatCard label="부서" value={departments.length} hint="직무기술서 대상" icon={Users} />
          <StatCard label="품질책임자" value={qm?.status === QM_STATUS.APPROVED ? '승인완료' : qm ? '지정대기' : '미지정'} hint="제조관리자 지정 상태" icon={BadgeCheck} tone={qm?.status === QM_STATUS.APPROVED ? undefined : 'amber'} />
        </div>

        <div className="flex gap-1 mb-5 overflow-x-auto" style={{ borderBottom: '1px solid var(--line)' }}>
          <TabButton active={tab === 'profile'} onClick={() => setTab('profile')} icon={IdCard} label="기업정보" en="COMPANY PROFILE" count={null} />
          <TabButton active={tab === 'docs'} onClick={() => setTab('docs')} icon={Building2} label="회사문서함" en="COMPANY DOCS" count={s.documents.length} />
          <TabButton active={tab === 'org'} onClick={() => setTab('org')} icon={Users} label="조직도 · 직무기술서" en="ORG & JOB DESC" count={departments.length} />
          <TabButton active={tab === 'qm'} onClick={() => setTab('qm')} icon={BadgeCheck} label="품질책임자 지정" en="QM APPOINTMENT" count={null} />
        </div>

        {tab === 'profile' && <ProfileTab key="profile" company={company} members={ob?.members || []} onAction={showToast} refresh={refresh} />}
        {tab === 'docs' && <CompanyDocsTab key={tick} onAction={showToast} refresh={refresh} />}
        {tab === 'org' && <OrgTab key={'org' + tick} departments={departments} onAction={showToast} refresh={refresh} />}
        {tab === 'qm' && <QmTab key={'qm' + tick} qm={qm} onAction={showToast} refresh={refresh} />}
      </div>
    </AppLayout>
  )
}

/* ================================================================
   공통 UI
   ================================================================ */
function StatCard({ label, value, hint, icon: Icon, tone }) {
  return (
    <div className="card-base p-4 flex items-center gap-3">
      <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" style={{ background: tone === 'amber' ? 'var(--amber-soft)' : 'var(--leaf-soft)', color: tone === 'amber' ? 'var(--amber)' : 'var(--moss)' }}>
        <Icon size={18} />
      </div>
      <div className="min-w-0">
        <div className="text-[11.5px]" style={{ color: 'var(--ink-mute)' }}>{label}</div>
        <div className="text-[20px] font-bold tabular-nums" style={{ color: 'var(--ink)' }}>{value}</div>
        <div className="text-[10.5px]" style={{ color: 'var(--ink-faint)' }}>{hint}</div>
      </div>
    </div>
  )
}
function TabButton({ active, onClick, icon: Icon, label, en, count }) {
  return (
    <button onClick={onClick} className="px-4 py-2.5 rounded-t-lg flex items-center gap-2 text-[13px] transition shrink-0"
      style={{ background: active ? 'var(--bg-card)' : 'transparent', borderBottom: active ? '2px solid var(--moss)' : '2px solid transparent', color: active ? 'var(--ink)' : 'var(--ink-mute)', fontWeight: active ? 500 : 400 }}>
      <Icon size={14} />
      <span>{label}</span>
      {count != null && <span className="font-mono text-[10px] px-1.5 py-0.5 rounded" style={{ background: active ? 'var(--leaf-soft)' : 'var(--bg-soft)', color: active ? 'var(--moss)' : 'var(--ink-faint)' }}>{count}</span>}
      <span className="font-mono text-[9.5px] tracking-wider" style={{ color: 'var(--ink-faint)' }}>{en}</span>
    </button>
  )
}
function Field({ label, value, onChange, placeholder, type = 'text', className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[11.5px] font-medium mb-1" style={{ color: 'var(--ink-mute)' }}>{label}</span>
      <input type={type} className="input-base" style={{ padding: '0.5rem 0.7rem', fontSize: 13 }} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
function SelectField({ label, value, onChange, options, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[11.5px] font-medium mb-1" style={{ color: 'var(--ink-mute)' }}>{label}</span>
      <select className="input-base" style={{ padding: '0.5rem 0.7rem', fontSize: 13 }} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
      </select>
    </label>
  )
}
function ChipMultiField({ label, value, onChange, options, className = '' }) {
  const list = Array.isArray(value) ? value : []
  const toggle = (opt) => onChange(list.includes(opt) ? list.filter((v) => v !== opt) : [...list, opt])
  return (
    <div className={className}>
      <span className="block text-[11.5px] font-medium mb-1" style={{ color: 'var(--ink-mute)' }}>{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const on = list.includes(opt)
          return (
            <button key={opt} type="button" onClick={() => toggle(opt)}
              className="text-[11.5px] px-2.5 py-1 rounded-full"
              style={{ border: '1px solid ' + (on ? 'var(--moss)' : 'var(--line-strong)'), background: on ? 'var(--leaf-soft)' : 'var(--bg-card)', color: on ? 'var(--moss)' : 'var(--ink-mute)', cursor: 'pointer' }}>
              {opt}
            </button>
          )
        })}
      </div>
    </div>
  )
}
function TextAreaField({ label, value, onChange, placeholder, minHeight = 70, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[11.5px] font-medium mb-1" style={{ color: 'var(--ink-mute)' }}>{label}</span>
      <textarea className="input-base" style={{ padding: '0.5rem 0.7rem', fontSize: 13, minHeight }} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
function EmptyState({ icon: Icon, text }) {
  return (
    <div className="card-base p-8 text-center" style={{ borderStyle: 'dashed' }}>
      <Icon size={28} style={{ color: 'var(--ink-faint)', margin: '0 auto' }} strokeWidth={1.4} />
      <div className="mt-2 text-[13px]" style={{ color: 'var(--ink-mute)' }}>{text}</div>
    </div>
  )
}
function Badge({ text, tone = 'slate' }) {
  const map = {
    emerald: { bg: 'var(--leaf-soft)', fg: 'var(--moss)' },
    amber: { bg: 'var(--amber-soft)', fg: 'var(--amber)' },
    rose: { bg: '#fdecec', fg: '#c0392b' },
    slate: { bg: 'var(--bg-soft)', fg: 'var(--ink-mute)' },
  }
  const c = map[tone] || map.slate
  return <span className="text-[10.5px] px-1.5 py-0.5 rounded font-semibold" style={{ background: c.bg, color: c.fg }}>{text}</span>
}
function SingleFileAttach({ fileId, fileName, onAttach, onRemove, canEdit, label }) {
  const ref = useRef(null)
  const [busy, setBusy] = useState(false)
  const openFile = async () => {
    const url = await fileStore.getObjectURL(fileId)
    if (!url) { window.alert('파일을 찾을 수 없습니다.'); return }
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!f) return
    setBusy(true)
    try {
      await onAttach(f)
    } catch (err) {
      window.alert((err && err.message) || String(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <span className="block text-[11.5px] font-medium mb-1" style={{ color: 'var(--ink-mute)' }}>{label}</span>
      {fileId ? (
        <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11.5px]" style={{ background: 'var(--bg-soft)', color: 'var(--ink-soft)' }}>
          <button type="button" onClick={openFile} className="inline-flex items-center gap-1 hover:underline"><Download size={11} /> {fileName || '첨부파일'}</button>
          {canEdit && <button type="button" onClick={onRemove} className="opacity-50 hover:opacity-100"><X size={11} /></button>}
        </span>
      ) : canEdit ? (
        <>
          <input ref={ref} type="file" className="hidden" onChange={pick} />
          <button type="button" onClick={() => ref.current && ref.current.click()} disabled={busy} className="inline-flex items-center gap-1 text-[11.5px] font-medium" style={{ color: 'var(--moss)' }}>
            <Paperclip size={12} /> {busy ? '업로드 중…' : '파일 첨부 (5MB 이하)'}
          </button>
        </>
      ) : (
        <span className="text-[11.5px]" style={{ color: 'var(--ink-faint)' }}>첨부 파일 없음</span>
      )}
    </div>
  )
}

/* ================================================================
   기업정보 — 의료기기 제조업체 기본정보 (onboarding.company 와 연동)
   ================================================================ */
function ProfileTab({ company, members, onAction, refresh }) {
  const LS_KEY = 'qualytree.company_master'
  const [form, setForm] = useState(() => {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') } catch { return {} }
  })
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState(null)
  const canEdit = permissions.can('onb.company.edit')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const save = () => {
    if (!form.companyName || !form.bizNumber || !form.ceoName) {
      setError('필수 항목(회사명, 사업자등록번호, 대표이사)을 입력하세요.')
      return
    }
    setError(null)
    localStorage.setItem(LS_KEY, JSON.stringify(form))
    try { syncMasterToOnboarding({ clearOrphans: false }) } catch { /* ignore */ }
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
    if (onAction) onAction('기업정보가 저장되었습니다.')
    if (refresh) refresh()
  }

  const SectionHdr = ({ title, icon: Icon }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 28, marginBottom: 14, paddingBottom: 8, borderBottom: '2px solid var(--line)' }}>
      {Icon && <Icon size={16} style={{ color: 'var(--moss)' }} />}
      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>{title}</span>
    </div>
  )

  return (
    <div style={{ padding: '4px 0 48px' }}>
      <OnboardingCompanyCleanup />
      {/* 기본 정보 */}
      <SectionHdr title="기본 정보" icon={Building2} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <Field label="회사명 (국문) *" value={form.companyName || ''} onChange={v => set('companyName', v)} placeholder="퀄리트리 (주)" />
        <Field label="영문 회사명" value={form.companyNameEn || ''} onChange={v => set('companyNameEn', v)} placeholder="Qualytree Co., Ltd." />
        <Field label="사업자등록번호 *" value={form.bizNumber || ''} onChange={v => set('bizNumber', v)} placeholder="000-00-00000" />
        <Field label="대표이사 *" value={form.ceoName || ''} onChange={v => set('ceoName', v)} placeholder="홍길동" />
        <Field label="설립일" type="date" value={form.foundedDate || ''} onChange={v => set('foundedDate', v)} />
        <SelectField label="회사 유형" value={form.companyType || ''} onChange={v => set('companyType', v)} options={['', '제조업체', '수입업체', '위탁제조업체', '기타']} />
               <SelectField label="OEM 위탁 방식" value={form.oemMode || ''} onChange={v => set('oemMode', v)} options={['', '전공정위탁', '일부공정위탁']} className="col-span-2" />
      </div>

      {/* 연락 및 소재지 */}
      <SectionHdr title="연락 및 소재지" icon={Building2} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <Field label="국내 주소" value={form.address || ''} onChange={v => set('address', v)} placeholder="서울특별시 강남구 ..." />
        <Field label="영문 주소" value={form.addressEn || ''} onChange={v => set('addressEn', v)} placeholder="Seoul, Korea" />
        <Field label="대표 전화" value={form.phone || ''} onChange={v => set('phone', v)} placeholder="02-0000-0000" />
        <Field label="팩스" value={form.fax || ''} onChange={v => set('fax', v)} placeholder="02-0000-0001" />
        <Field label="이메일 주소" value={form.email || ''} onChange={v => set('email', v)} placeholder="info@company.com" />
        <Field label="웹사이트" value={form.website || ''} onChange={v => set('website', v)} placeholder="https://www.company.com" />
      </div>

      {/* 인허가·인증 현황 */}
      <SectionHdr title="인허가·인증 현황" icon={BadgeCheck} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <Field label="의료기기 제조업 허가번호" value={form.mdLicenseNumber || ''} onChange={v => set('mdLicenseNumber', v)} placeholder="제X-XXXX호" />
        <Field label="허가일자" type="date" value={form.mdLicenseDate || ''} onChange={v => set('mdLicenseDate', v)} />
        <Field label="GMP 적합인정서 번호" value={form.gmpCertNumber || ''} onChange={v => set('gmpCertNumber', v)} placeholder="GMP-XXXX-XXXX" />
        <Field label="GMP 유효기간" type="date" value={form.gmpExpiry || ''} onChange={v => set('gmpExpiry', v)} />
        <Field label="ISO 13485 인증번호" value={form.iso13485Number || ''} onChange={v => set('iso13485Number', v)} placeholder="XXXX-XXXX-XXXX" />
        <Field label="ISO 13485 유효기간" type="date" value={form.iso13485Expiry || ''} onChange={v => set('iso13485Expiry', v)} />
        <Field label="인증기관" value={form.certBody || ''} onChange={v => set('certBody', v)} placeholder="BSI, DNV 등" className="col-span-2" />
      </div>
      <LicenseEvidence files={form.licenseFiles} canEdit={canEdit} onChange={(lf) => {
        set('licenseFiles', lf)
        try { const cur = JSON.parse(localStorage.getItem(LS_KEY) || '{}'); localStorage.setItem(LS_KEY, JSON.stringify({ ...cur, licenseFiles: lf })) } catch { /* ignore */ }
      }} />

      {/* 품질 담당 */}
      <SectionHdr title="품질 담당" icon={Users} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <Field label="품질관리자" value={form.qmgr || ''} onChange={v => set('qmgr', v)} placeholder="홍길동" />
        <Field label="품질관리자 연락처" value={form.qmgrPhone || ''} onChange={v => set('qmgrPhone', v)} placeholder="010-0000-0000" />
        <Field label="인허가 담당자" value={form.raManager || ''} onChange={v => set('raManager', v)} placeholder="홍길동" />
        <Field label="임직원 수" value={form.employeeCount || ''} onChange={v => set('employeeCount', v)} placeholder="50명" />
        <Field label="제품 범위" value={form.productScope || ''} onChange={v => set('productScope', v)} placeholder="체외진단기기, 개인보호장비 등" className="col-span-2" />
      </div>

      {/* 저장 */}
      {error && (
        <div style={{ marginTop: 16, padding: '10px 14px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8, color: '#DC2626', fontSize: 13 }}>
          {error}
        </div>
      )}
      <div style={{ marginTop: 24, display: 'flex', gap: 10, alignItems: 'center' }}>
        {canEdit && (
          <button onClick={save} style={{ padding: '8px 22px', background: 'var(--moss)', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            저장
          </button>
        )}
        {saved && (
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#16A34A', fontSize: 13 }}>
            <CheckCircle2 size={15} /> 저장되었습니다
          </span>
        )}
      </div>
    </div>
  )
}
function CompanyDocsTab({ onAction, refresh }) {
  const CATEGORY_ORDER = Object.values(DOC_CATEGORY)
  const CATEGORY_HINT = {
    [DOC_CATEGORY.BIZ_REG]: '관할 세무서 발급 사업자등록증 사본',
    [DOC_CATEGORY.MFG_LICENSE]: '제조업허가증 (해당 시)',
    [DOC_CATEGORY.FACILITY_PLAN]: '제조소 평면도 (작업구역·보관구역 표시)',
    [DOC_CATEGORY.FACILITY_PHOTO]: '제조소 외관·내부 사진',
    [DOC_CATEGORY.FACILITY_REG]: '제조소 등록 확인 자료',
    [DOC_CATEGORY.IMPORT_LICENSE]: '수입업 허가증 (수입업자인 경우)',
    [DOC_CATEGORY.AGENT_CONTRACT]: '해외 제조사 대리인 지정 계약서 (Authorization Letter)',
    [DOC_CATEGORY.GMP_CERT]: '제조소 GMP 적합인정서/인증서',
    [DOC_CATEGORY.ISO13485_CERT]: 'ISO 13485 인증서',
  }
  const canEdit = permissions.can('company.docs.edit')
  const [list, setList] = useState(() => companyDocs.getDocuments())
  const [naList, setNaList] = useState(() => companyDocs.load().naCategories || [])

  const toggleNA = (category) => {
    if (!requirePermission('company.docs.edit')) return
    companyDocs.toggleNA(category)
    setNaList(companyDocs.load().naCategories || [])
    refresh()
  }

  const save = (form) => {
    if (!requirePermission('company.docs.edit')) return false
    if (!form.title.trim()) { window.alert('문서명을 입력하세요.'); return false }
    companyDocs.addDocument(form)
    setList(companyDocs.getDocuments())
    onAction('문서가 등록되었습니다.')
    refresh()
    return true
  }
  const del = (id) => {
    if (!requirePermission('company.docs.edit')) return
    if (!window.confirm('이 문서를 삭제할까요?')) return
    companyDocs.deleteDocument(id)
    setList(companyDocs.getDocuments())
    onAction('문서가 삭제되었습니다.')
    refresh()
  }
  const attach = async (id, file) => {
    const fileId = await fileStore.saveFile(file)
    companyDocs.updateDocument(id, { fileId, fileName: file.name })
    setList(companyDocs.getDocuments())
  }
  const removeFile = (id) => {
    if (!requirePermission('company.docs.edit')) return
    companyDocs.updateDocument(id, { fileId: null, fileName: '' })
    setList(companyDocs.getDocuments())
    refresh()
  }

  const byCategory = {}
  list.forEach((d) => { (byCategory[d.category] = byCategory[d.category] || []).push(d) })
  const registeredCount = CATEGORY_ORDER.filter((cat) => (byCategory[cat] || []).length > 0 || naList.includes(cat)).length
  const customDocs = list.filter((d) => !CATEGORY_ORDER.includes(d.category))

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>
          아래 항목별로 문서를 등록·보관합니다. (ISO 13485 §4.1, §6.3)
        </div>
        <Badge text={`${registeredCount} / ${CATEGORY_ORDER.length} 항목 등록됨`} tone={registeredCount === CATEGORY_ORDER.length ? 'emerald' : 'amber'} />
      </div>
      {CATEGORY_ORDER.map((cat) => (
        <DocCategoryCard
          key={cat}
          category={cat}
          hint={CATEGORY_HINT[cat]}
          docs={byCategory[cat] || []}
          na={naList.includes(cat)}
          onToggleNA={() => toggleNA(cat)}
          canEdit={canEdit}
          onSave={save}
          onDelete={del}
          onAttach={attach}
          onRemoveFile={removeFile}
        />
      ))}
      <CustomDocsSection
        docs={customDocs}
        canEdit={canEdit}
        onSave={save}
        onDelete={del}
        onAttach={attach}
        onRemoveFile={removeFile}
      />
    </div>
  )
}

/* ── 추가 문서 — 고정 9개 항목 외 회사가 필요에 따라 자유롭게 등록하는 문서 ── */
const EMPTY_CUSTOM_DOC = { category: '', title: '', issuer: '', issueDate: '', expiryDate: '', notes: '' }

const EMPTY_DOC_FOR = (category) => ({ category, title: '', issuer: '', issueDate: '', expiryDate: '', notes: '' })
function CustomDocsSection({ docs, canEdit, onSave, onDelete, onAttach, onRemoveFile }) {
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState(EMPTY_CUSTOM_DOC)
  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const submit = () => {
    if (!form.category.trim()) { window.alert('문서 구분을 입력하세요.'); return }
    const ok = onSave(form)
    if (ok) { setForm(EMPTY_CUSTOM_DOC); setAdding(false) }
  }

  return (
    <div className="card-base p-4">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-1">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold" style={{ color: 'var(--ink)' }}>추가 문서</div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--ink-faint)' }}>위 9개 항목 외에 회사에 필요한 문서를 자유롭게 등록합니다. (예: 품질경영시스템 인증서, 환경인증서, 특허증 등)</div>
        </div>
        {docs.length > 0 && <Badge text={`${docs.length}건`} tone="emerald" />}
      </div>

      {docs.length > 0 && (
        <div className="space-y-2 mt-2">
          {docs.map((d) => (
            <div key={d.id} className="p-3 rounded-lg border flex items-start justify-between gap-3 flex-wrap" style={{ borderColor: 'var(--line)' }}>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Badge text={d.category} tone="slate" />
                  <span className="text-[12.5px] font-medium" style={{ color: 'var(--ink)' }}>{d.title}</span>
                </div>
                <div className="text-[11.5px] mt-0.5" style={{ color: 'var(--ink-mute)' }}>{d.issuer || '발급기관 미입력'} · 발급 {d.issueDate || '—'}{d.expiryDate ? ` · 만료 ${d.expiryDate}` : ''}</div>
                <div className="mt-1.5"><SingleFileAttach fileId={d.fileId} fileName={d.fileName} onAttach={(f) => onAttach(d.id, f)} onRemove={() => onRemoveFile(d.id)} canEdit={canEdit} label="" /></div>
              </div>
              {canEdit && <button onClick={() => onDelete(d.id)} className="text-slate-300 hover:text-rose-600 shrink-0"><Trash2 size={14} /></button>}
            </div>
          ))}
        </div>
      )}

      {canEdit && !adding && (
        <button onClick={() => setAdding(true)} className="btn-ghost text-[12px] mt-2"><Plus size={12} /> 문서 추가</button>
      )}
      {adding && (
        <div className="rounded-lg p-3 mt-2 space-y-3" style={{ background: 'var(--bg-soft)' }}>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="문서 구분 *" value={form.category} onChange={(v) => setF('category', v)} placeholder="예: 품질경영시스템 인증서" />
            <Field label="문서명" value={form.title} onChange={(v) => setF('title', v)} placeholder="예: QMS 인증서 (2026)" />
            <Field label="발급기관" value={form.issuer} onChange={(v) => setF('issuer', v)} />
            <Field label="발급일" type="date" value={form.issueDate} onChange={(v) => setF('issueDate', v)} />
            <Field label="유효기한" type="date" value={form.expiryDate} onChange={(v) => setF('expiryDate', v)} placeholder="해당 시" />
          </div>
          <TextAreaField label="비고" value={form.notes} onChange={(v) => setF('notes', v)} />
          <div className="flex gap-2">
            <button onClick={submit} className="btn-primary text-[12.5px]">저장</button>
            <button onClick={() => { setAdding(false); setForm(EMPTY_CUSTOM_DOC) }} className="btn-ghost text-[12.5px]">취소</button>
          </div>
        </div>
      )}
    </div>
  )
}

function DocCategoryCard({ category, hint, docs, na, onToggleNA, canEdit, onSave, onDelete, onAttach, onRemoveFile }) {
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState(() => EMPTY_DOC_FOR(category))
  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const registered = docs.length > 0

  const submit = () => {
    const ok = onSave(form)
    if (ok) { setForm(EMPTY_DOC_FOR(category)); setAdding(false) }
  }

  return (
    <div className="card-base p-4" style={{ borderColor: na ? 'var(--line)' : registered ? 'var(--line)' : 'var(--amber)', opacity: na ? 0.7 : 1 }}>
      <div className="flex items-start justify-between gap-3 flex-wrap mb-1">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold" style={{ color: 'var(--ink)' }}>{category}</div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--ink-faint)' }}>{hint}</div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <label className="flex items-center gap-1 text-[10.5px] cursor-pointer select-none" style={{ color: 'var(--ink-mute)' }}>
            <input type="checkbox" checked={!!na} onChange={onToggleNA} disabled={!canEdit} style={{ accentColor: 'var(--ink-mute)' }} />
            해당 없음
          </label>
          <Badge text={na ? '해당없음' : registered ? `등록됨 · ${docs.length}건` : '미등록'} tone={na ? 'slate' : registered ? 'emerald' : 'amber'} />
        </div>
      </div>

      {na && (
        <div className="text-[11.5px] mb-2" style={{ color: 'var(--ink-faint)' }}>
          우리 회사 업태(제조업/수입업 등)에 해당하지 않는 문서로 표시했습니다. 체크를 해제하면 다시 등록할 수 있습니다.
        </div>
      )}

      {!na && docs.length > 0 && (
        <div className="space-y-2 mt-2">
          {docs.map((d) => (
            <div key={d.id} className="p-3 rounded-lg border flex items-start justify-between gap-3 flex-wrap" style={{ borderColor: 'var(--line)' }}>
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium" style={{ color: 'var(--ink)' }}>{d.title}</div>
                <div className="text-[11.5px] mt-0.5" style={{ color: 'var(--ink-mute)' }}>{d.issuer || '발급기관 미입력'} · 발급 {d.issueDate || '—'}{d.expiryDate ? ` · 만료 ${d.expiryDate}` : ''}</div>
                <div className="mt-1.5"><SingleFileAttach fileId={d.fileId} fileName={d.fileName} onAttach={(f) => onAttach(d.id, f)} onRemove={() => onRemoveFile(d.id)} canEdit={canEdit} label="" /></div>
              </div>
              {canEdit && <button onClick={() => onDelete(d.id)} className="text-slate-300 hover:text-rose-600 shrink-0"><Trash2 size={14} /></button>}
            </div>
          ))}
        </div>
      )}

      {canEdit && !adding && !na && (
        <button onClick={() => setAdding(true)} className="btn-ghost text-[12px] mt-2"><Plus size={12} /> {registered ? '문서 추가' : '문서 등록'}</button>
      )}
      {adding && !na && (
        <div className="rounded-lg p-3 mt-2 space-y-3" style={{ background: 'var(--bg-soft)' }}>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="문서명" value={form.title} onChange={(v) => setF('title', v)} placeholder={`예: ${category}`} />
            <Field label="발급기관" value={form.issuer} onChange={(v) => setF('issuer', v)} />
            <Field label="발급일" type="date" value={form.issueDate} onChange={(v) => setF('issueDate', v)} />
            <Field label="유효기한" type="date" value={form.expiryDate} onChange={(v) => setF('expiryDate', v)} placeholder="해당 시" />
          </div>
          <TextAreaField label="비고" value={form.notes} onChange={(v) => setF('notes', v)} />
          <div className="flex gap-2">
            <button onClick={submit} className="btn-primary text-[12.5px]">저장</button>
            <button onClick={() => { setAdding(false); setForm(EMPTY_DOC_FOR(category)) }} className="btn-ghost text-[12.5px]">취소</button>
          </div>
        </div>
      )}
    </div>
  )
}

/* ================================================================
   조직도 · 직무기술서 · 권한책임서 — 부서별
   ================================================================ */
function OrgTab({ departments, onAction, refresh }) {
  const canEdit = permissions.can('company.roledoc.edit')
  const [selId, setSelId] = useState(departments[0]?.id || null)
  const sel = departments.find((d) => d.id === selId) || null
  const chartRef = useRef(null)
  const visibleDepts = React.useMemo(() => {
    const childIds = new Set(departments.map(x => x.parentId).filter(Boolean))
    return departments.filter(d => !childIds.has(d.id) || !d.parentId)
  }, [departments])
  const [capturing, setCapturing] = useState(false)
  const savedImg = loadOrgChartImage()
  const captureChart = async () => {
    setCapturing(true)
    try {
      const dataUrl = chartRef.current && (await chartRef.current.captureDataUrl())
      if (!dataUrl) throw new Error('캡처할 조직도가 없습니다.')
      saveOrgChartImage(dataUrl)
      onAction('조직도 이미지가 저장되었습니다. 품질문서의 "조직도" 챕터에 그대로 반영됩니다.')
      refresh()
    } catch (e) {
      window.alert('캡처 실패: ' + ((e && e.message) || e))
    }
    setCapturing(false)
  }

  if (departments.length === 0) {
    return <EmptyState icon={Users} text="등록된 부서가 없습니다. 온보딩의 조직도 단계에서 부서를 먼저 등록하세요." />
  }

  return (
    <div className="space-y-5">
      <div className="card-base p-3">
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="text-[12px] font-medium" style={{ color: 'var(--ink-mute)' }}>조직도</div>
          <div className="flex items-center gap-2">
            {savedImg && <span className="text-[10.5px]" style={{ color: 'var(--ink-mute)' }}>최근 저장 {new Date(savedImg.capturedAt).toLocaleString('ko-KR')}</span>}
            <button onClick={captureChart} disabled={capturing} className="btn-primary text-[12px] px-3 py-1.5 disabled:opacity-50">
              {capturing ? '캡처 중…' : '조직도 이미지로 저장 → 품질문서 반영'}
            </button>
          </div>
        </div>
        <OrgChartDiagram ref={chartRef} departments={departments} />
      </div>
      <div className="grid lg:grid-cols-[280px_1fr] gap-5">
      <div className="space-y-1.5">
        {visibleDepts.map((d) => {
          const rd = companyDocs.getRoleDoc(d.id)
          const filled = rd && (rd.jobDescription || rd.authorityResponsibility)
          return (
            <button key={d.id} onClick={() => setSelId(d.id)} className="w-full text-left px-3 py-2.5 rounded-lg border flex items-center justify-between gap-2 transition"
              style={{ borderColor: d.id === selId ? 'var(--moss)' : 'var(--line)', background: d.id === selId ? 'var(--leaf-soft)' : 'var(--bg-card)' }}>
              <span className="text-[13px]" style={{ color: 'var(--ink)' }}>{d.name}</span>
              {filled ? <Badge text="작성됨" tone="emerald" /> : <Badge text="미작성" tone="slate" />}
            </button>
          )
        })}
      </div>
      <div>
        {sel ? <RoleDocForm key={sel.id} dept={sel} departments={departments} canEdit={canEdit} onAction={onAction} refresh={refresh} /> : <EmptyState icon={Users} text="왼쪽에서 부서를 선택하세요." />}
      </div>
      </div>
    </div>
  )
}

function RoleDocForm({ dept, departments = [], canEdit, onAction, refresh }) {
  const existing = companyDocs.getRoleDoc(dept.id) || { jobDescription: '', authorityResponsibility: '' }
  const [jobDescription, setJobDescription] = useState(existing.jobDescription)
  const [authorityResponsibility, setAuthorityResponsibility] = useState(existing.authorityResponsibility)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiMeta, setAiMeta] = useState(null)
  const dirty = jobDescription !== existing.jobDescription || authorityResponsibility !== existing.authorityResponsibility

  const save = () => {
    if (!requirePermission('company.roledoc.edit')) return
    companyDocs.upsertRoleDoc(dept.id, dept.name, { jobDescription, authorityResponsibility })
    onAction('직무기술서·권한책임서가 저장되었습니다.')
    refresh()
  }

  // AI 초안 — 서버 함수(/api/ai-draft) 경유. API 키는 서버 환경변수에만 있다 (§11.3 / §22).
  const aiDraft = async () => {
    if (!requirePermission('company.roledoc.edit')) return
    if ((jobDescription || authorityResponsibility) &&
        !window.confirm('이미 작성된 내용이 있습니다. AI 초안으로 덮어쓸까요?')) return
    setAiLoading(true)
    try {
      const ob = onboarding.load() || {}
      const profile = getCompanyProfile(ob.company || {})
      const products = ob.products || []
      const res = await fetch('/api/ai-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docType: 'roledoc',
          fields: {
            dept: dept.name,
            company: profile.name || '',
            productType: products.map((p) => p.name || p.itemName).filter(Boolean).slice(0, 3).join(', ') || '의료기기',
            orgTree: departments.map((d) => d.name).filter(Boolean).slice(0, 20).join(', '),
            qmRep: (ob.company && ob.company.qmRep) || '',
          },
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) throw new Error(json.message || 'AI 초안 생성에 실패했습니다.')
      if (json.jobDescription) setJobDescription(json.jobDescription)
      if (json.authorityResponsibility) setAuthorityResponsibility(json.authorityResponsibility)
      setAiMeta(json.meta || null)
      onAction('AI 초안을 채웠습니다. 내용을 검토·수정한 뒤 저장하세요.')
    } catch (e) {
      window.alert((e && e.message) || 'AI 초안 생성에 실패했습니다.')
    } finally {
      setAiLoading(false)
    }
  }

  return (
    <div className="card-base p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-[13.5px] font-semibold" style={{ color: 'var(--ink)' }}>{dept.name} — 직무기술서 · 권한책임서</div>
        {canEdit && (
          <button type="button" onClick={aiDraft} disabled={aiLoading}
            title="부서명·조직 구성·회사 정보를 바탕으로 초안을 생성합니다. 저장 전 검토가 필요합니다."
            className="inline-flex items-center gap-1.5 text-[11.5px] px-2.5 py-1.5 rounded-lg disabled:opacity-60"
            style={{ border: '1px solid var(--leaf)', background: 'var(--leaf-soft)', color: 'var(--moss)', fontWeight: 600 }}>
            <Sparkles size={12} /> {aiLoading ? 'AI 초안 생성 중…' : 'AI 초안 작성'}
          </button>
        )}
      </div>
      {(() => {
        let roles = []; try { roles = (JSON.parse(localStorage.getItem('qualytree.org_roles') || '[]') || []).filter((r) => r.dept === dept.name) } catch { /* */ }
        return (
          <div className="text-[11.5px] rounded-lg p-2" style={{ background: 'var(--bg-soft)', color: 'var(--ink-mute)' }}>
            교육·인력 › 조직·책임과 <b>같은 데이터</b>입니다. 그 화면의 역할 등록 안 “부서 직무기술서·권한책임서”에서 고쳐도 여기에 반영됩니다.
            {roles.length > 0 && <div style={{ marginTop: 4 }}>이 부서에 등록된 역할: {roles.map((r) => `${r.name || '(이름없음)'}${r.title ? '(' + r.title + ')' : ''}`).join(', ')} — <a href="/org-responsibility" style={{ color: 'var(--moss)', textDecoration: 'underline' }}>조직·책임에서 보기</a></div>}
          </div>
        )
      })()}
      <TextAreaField label="직무기술서" value={jobDescription} onChange={setJobDescription} minHeight={120} placeholder="담당 업무·필요 자격·보고체계 등을 기술하세요." />
      <TextAreaField label="권한 및 책임서" value={authorityResponsibility} onChange={setAuthorityResponsibility} minHeight={120} placeholder="의사결정 권한 범위·품질 관련 책임 사항을 기술하세요. (ISO 13485 §5.5.1)" />
      {aiMeta && (
        <div className="text-[11.5px]" style={{ color: 'var(--ink-faint)' }}>
          AI 초안입니다 — 검토·수정 후 저장해야 기록으로 유효합니다. 모델 {aiMeta.model} · 생성 {new Date(aiMeta.generatedAt).toLocaleString('ko-KR')}
        </div>
      )}
      {canEdit && (
        <div className="flex justify-end"><button onClick={save} disabled={!dirty} className="btn-primary text-[12.5px]">저장</button></div>
      )}
    </div>
  )
}

/* ================================================================
   품질책임자 지정 — 제조관리자 자격증 + 임명장, 승인 절차
   ================================================================ */
function QmTab({ qm, onAction, refresh }) {
  const canEdit = permissions.can('company.qm.edit')
  const canApprove = permissions.can('company.qm.approve')
  const cur = qm || { name: '', title: '', appointedDate: '', requirements: [], status: QM_STATUS.DRAFT, authorityScope: '', signatureName: '', signatureDate: '' }
  const [form, setForm] = useState(cur)
  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const reqSet = new Set(form.requirements || [])
  const toggleReq = (id) => {
    const next = new Set(form.requirements || [])
    if (next.has(id)) next.delete(id); else next.add(id)
    setF('requirements', [...next])
  }
  const allReqChecked = QM_REQUIREMENTS.every((r) => reqSet.has(r.id))

  const save = () => {
    if (!requirePermission('company.qm.edit')) return
    companyDocs.setQualityManager(form)
    if (form.name) onboarding.updateCompany({ qmRep: form.name }) // 문서 생성 시 참조하는 품질책임자명과 동기화
    onAction('품질책임자 지정 정보가 저장되었습니다.')
    refresh()
  }

  const approve = () => {
    if (!requirePermission('company.qm.approve')) return
    // 승인 전에 화면에 입력된 최신 값(성명·요건 체크)을 먼저 저장해 승인 로직이 참조하도록 한다.
    companyDocs.setQualityManager(form)
    const approver = auth.current()
    try {
      const saved = companyDocs.approveQualityManager(approver?.name || '승인자')
      if (form.name) onboarding.updateCompany({ qmRep: form.name })
      onAction('품질책임자 지정이 승인되었습니다. 임명장을 자동 생성합니다.')
      refresh()
      // #19 승인 후 임명장 자동 발급 — 별도 파일 첨부 없이 지정·승인 정보로 즉시 인쇄용 임명장을 생성한다.
      if (saved?.qualityManager) printQmAppointmentLetter(saved.qualityManager)
    } catch (e) {
      window.alert((e && e.message) || String(e))
    }
  }

  const reissueLetter = () => {
    if (qm) printQmAppointmentLetter(qm)
  }

  return (
    <div className="card-base p-4 space-y-3">
      <div className="text-[13.5px] font-semibold" style={{ color: 'var(--ink)' }}>품질책임자(제조관리자) 지정</div>
      <div className="text-[11.5px]" style={{ color: 'var(--ink-mute)' }}>KGMP 제6조 / ISO 13485 §5.5.2 — 자격 요건 4개 항목을 모두 확인·체크해야 승인할 수 있습니다.</div>

      {qm?.status === QM_STATUS.APPROVED && (
        <div className="text-[12px] p-2.5 rounded-lg flex items-center justify-between gap-2 flex-wrap" style={{ background: 'var(--leaf-soft)', color: 'var(--moss)' }}>
          <span><CheckCircle2 size={13} className="inline mr-1" /> {qm.approvedBy} 승인 · {qm.approvedAt ? new Date(qm.approvedAt).toLocaleString('ko-KR') : ''}</span>
          <button onClick={reissueLetter} className="inline-flex items-center gap-1 text-[11.5px] font-medium px-2 py-1 rounded-md" style={{ background: '#fff', border: '1px solid var(--moss)', color: 'var(--moss)' }}>
            <Printer size={12} /> 임명장 다시 보기
          </button>
        </div>
      )}
      {qm && qm.status !== QM_STATUS.APPROVED && (
        <div className="text-[12px] p-2.5 rounded-lg flex items-center gap-1.5" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>
          <AlertCircle size={13} /> 승인 대기 중입니다.
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="성명" value={form.name} onChange={(v) => setF('name', v)} />
        <Field label="직위" value={form.title} onChange={(v) => setF('title', v)} placeholder="예: 품질경영팀장" />
        <Field label="지정일" type="date" value={form.appointedDate} onChange={(v) => setF('appointedDate', v)} />
      </div>

      <div className="rounded-lg p-3" style={{ background: 'var(--bg-soft)' }}>
        <div className="text-[12px] font-semibold mb-2" style={{ color: 'var(--ink)' }}>품질책임자 자격 요건 확인 (의료기기법 시행규칙 [별표9])</div>
        <div className="space-y-2">
          {QM_REQUIREMENTS.map((r) => (
            <label key={r.id} className="flex items-start gap-2 cursor-pointer select-none">
              <input type="checkbox" className="mt-0.5" checked={reqSet.has(r.id)} onChange={() => toggleReq(r.id)} disabled={!canEdit} />
              <span className="text-[12px]" style={{ color: 'var(--ink-soft)' }}>{r.label}</span>
            </label>
          ))}
        </div>
        {!allReqChecked && (
          <div className="text-[11px] mt-2" style={{ color: 'var(--ink-faint)' }}>4개 항목을 모두 체크해야 지정 승인이 가능합니다.</div>
        )}
      </div>

      <div className="space-y-1">
        <div className="text-[12px] font-semibold mb-1" style={{ color: 'var(--ink)' }}>권한 범위</div>
        <textarea className="w-full border rounded p-2 text-[12px] resize-none" rows={3} value={form.authorityScope || ''} onChange={(e) => setF('authorityScope', e.target.value)} disabled={!canEdit} placeholder="예: QMS 수립·실행·유지·개선 전권, 최고경영자 보고 권한 등" style={{ background: 'var(--bg-card)', color: 'var(--ink)', borderColor: 'var(--line)' }} />
      </div>

      <div className="rounded-lg p-3" style={{ background: 'var(--bg-soft)' }}>
        <div className="text-[12px] font-semibold mb-2" style={{ color: 'var(--ink)' }}>서명란</div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="서명자 성명" value={form.signatureName || ''} onChange={(v) => setF('signatureName', v)} />
          <Field label="서명일" type="date" value={form.signatureDate || ''} onChange={(v) => setF('signatureDate', v)} />
        </div>
        <div className="mt-2 border rounded p-3 min-h-[48px] flex items-end" style={{ borderColor: 'var(--line)', background: 'var(--bg-card)' }}>
          <span className="text-[11px] italic" style={{ color: 'var(--ink-faint)' }}>{form.signatureName || '(서명란)'}</span>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2" style={{ borderTop: '1px solid var(--line)' }}>
        {canEdit && <button onClick={save} className="btn-ghost text-[12.5px]">정보 저장</button>}
        {canApprove && <button onClick={approve} disabled={!form.name?.trim() || !allReqChecked} className="btn-primary text-[12.5px] disabled:opacity-40"><CheckCircle2 size={14} /> 지정 승인 · 임명장 발급</button>}
      </div>
    </div>
  )
}
