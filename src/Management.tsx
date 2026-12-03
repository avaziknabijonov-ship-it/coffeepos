import { useEffect, useState } from 'react'
import { LogOut, MonitorSmartphone, Store } from 'lucide-react'
import { api } from './api'
import { RECEIPT, fmt, som } from './data'
import type { ReceiptTemplate } from './data'
import { t } from './i18n'
import type { Session } from './store'
import { adoptSession, refreshMenu, useAppState } from './store'

type Stats = { orders: number; revenue: number; profit: number; avg?: number }
type Branches = { days: number; today: Stats; period: Stats; branches: { slug: string; name: string; current: boolean; today: Stats; period: Stats; shiftOpen: boolean; lowStock: number; openChecks: number }[] }
type DeviceSession = { id: number; staff: string; role: string; userAgent: string; ip: string; createdAt: number; lastSeen: number; current: boolean }
type Tab = 'branches' | 'devices' | 'receipt'

const input = 'rounded-lg border border-stone-200 px-2.5 py-2 outline-none focus:border-amber-500'
const btn = 'rounded-lg bg-stone-900 px-3 py-2 text-sm font-semibold text-white disabled:bg-stone-300'

function device(ua: string): string {
  if (!ua) return '—'
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : ''
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return [os, browser].filter(Boolean).join(' · ') || ua.slice(0, 40)
}

export default function Management() {
  const { session } = useAppState()
  const isOwner = session?.staff.role === 'owner'
  const [tab, setTab] = useState<Tab>(isOwner ? 'branches' : 'devices')
  const [branches, setBranches] = useState<Branches | null>(null)
  const [days, setDays] = useState(30)
  const [devices, setDevices] = useState<DeviceSession[]>([])
  const [receipt, setReceipt] = useState<ReceiptTemplate>(RECEIPT)
  const [form, setForm] = useState({ companyName: '', slug: '', ownerPin: '' })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const loadBranches = () => isOwner ? api<Branches>(`/api/branches?days=${days}`).then(setBranches) : Promise.resolve()
  const loadDevices = () => api<DeviceSession[]>('/api/sessions').then(setDevices)
  useEffect(() => { loadBranches().catch((e) => setError((e as Error).message)) }, [days]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadDevices().catch((e) => setError((e as Error).message)) }, [])
  const run = async (fn: () => Promise<unknown>, ok = '') => {
    setError(''); setNotice('')
    try { await fn(); if (ok) setNotice(ok); return true } catch (e) { setError((e as Error).message); return false }
  }
  const switchTo = (slug: string) => void run(async () => adoptSession(await api<Session & { token: string }>(`/api/branches/${slug}/switch`, { body: {} })))

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <h2 className="mb-3 text-lg font-semibold">{t('Boshqaruv')}</h2>
        <div className="flex gap-1 overflow-x-auto">
          {(([['branches', 'Filiallar va rahbar paneli'], ['devices', 'Qurilmalar va sessiyalar'], ['receipt', 'Chek shabloni']] as [Tab, string][]).filter(([id]) => id !== 'branches' || isOwner)).map(([id, label]) =>
            <button key={id} onClick={() => setTab(id)} className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium ${tab === id ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700'}`}>{t(label)}</button>)}
        </div>
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        {notice && <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">{notice}</p>}
      </section>

      {tab === 'branches' && branches && <>
        <section className="grid gap-3 sm:grid-cols-3">
          {[[t('Bugun tushum'), som(branches.today.revenue)], [t('Bugun cheklar'), fmt(branches.today.orders)], [t('{d} kunlik foyda', { d: branches.days }), som(branches.period.profit)]].map(([label, value]) =>
            <div key={label} className="rounded-2xl border border-stone-200 bg-white p-4"><div className="text-sm text-stone-500">{label}</div><div className="mt-1 text-2xl font-bold">{value}</div></div>)}
        </section>
        <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">{t('Filiallar')}</h3>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={input}>{[7, 30, 90].map((d) => <option key={d} value={d}>{t('{d} kun', { d })}</option>)}</select></div>
          <div className="space-y-3">{branches.branches.map((b) => <div key={b.slug} className={`rounded-xl border p-3 ${b.current ? 'border-amber-500 bg-amber-50/50' : 'border-stone-200'}`}>
            <div className="flex flex-wrap items-center gap-2">
              <Store className="size-4" /><b>{b.name}</b><span className="font-mono text-xs text-stone-500">{b.slug}</span>
              <span className={`rounded px-2 py-0.5 text-xs ${b.shiftOpen ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-100 text-stone-600'}`}>{b.shiftOpen ? t('Smena ochiq') : t('Smena yopiq')}</span>
              {b.lowStock > 0 && <span className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-800">{t('{n} ta xomashyo kam', { n: b.lowStock })}</span>}
              {b.openChecks > 0 && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs">{t('{n} ochiq hisob', { n: b.openChecks })}</span>}
              {b.current ? <span className="ml-auto text-xs font-semibold text-amber-800">{t('Siz shu yerdasiz')}</span>
                : <button onClick={() => switchTo(b.slug)} className="ml-auto rounded-lg border px-3 py-1.5 text-sm font-semibold">{t("O'tish")}</button>}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div>{t('Bugun')}: <b>{fmt(b.today.revenue)}</b></div><div>{t('Cheklar')}: <b>{b.today.orders}</b></div>
              <div>{t('Davr tushumi')}: <b>{fmt(b.period.revenue)}</b></div><div>{t('Davr foydasi')}: <b>{fmt(b.period.profit)}</b></div>
            </div>
          </div>)}</div>
          <form className="mt-5 flex flex-wrap gap-2 rounded-xl bg-stone-50 p-3" onSubmit={(e) => { e.preventDefault(); void run(() => api('/api/branches', { body: { companyName: form.companyName.trim(), slug: form.slug.trim().toLowerCase(), ownerPin: form.ownerPin } }), t('Filial ochildi')).then((ok) => { if (ok) { setForm({ companyName: '', slug: '', ownerPin: '' }); void loadBranches() } }) }}>
            <input required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} placeholder={t('Filial nomi')} className={input} />
            <input required value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} placeholder={t('Login (masalan kofe-chilonzor)')} className={input} />
            <input required value={form.ownerPin} onChange={(e) => setForm({ ...form, ownerPin: e.target.value.replace(/\D/g, '').slice(0, 8) })} placeholder={t('Rahbar PIN (filial uchun)')} inputMode="numeric" className={`${input} w-44`} />
            <button className={btn}>{t('Filial ochish')}</button>
            <p className="w-full text-xs text-stone-500">{t('Filialning menyusi, ombori, xodimlari va kassasi alohida. Boshlang‘ich menyu namunadan yaratiladi.')}</p>
          </form>
        </section>
      </>}

      {tab === 'devices' && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <p className="mb-3 text-sm text-stone-600">{t('Oxirgi 16 soatdagi kirishlar. Planshet yo‘qolsa yoki xodim ishdan ketsa, uni shu yerdan chiqarib yuboring.')}</p>
        <div className="divide-y divide-stone-100 text-sm">{devices.map((d) => <div key={d.id} className="flex flex-wrap items-center gap-3 py-2.5">
          <MonitorSmartphone className="size-5 text-stone-400" />
          <div className="min-w-48 flex-1"><b>{d.staff}</b> <span className="text-stone-500">· {d.role}</span>{d.current && <span className="ml-2 rounded bg-emerald-100 px-1.5 text-xs text-emerald-800">{t('bu qurilma')}</span>}
            <div className="text-xs text-stone-500">{device(d.userAgent)} · {d.ip} · {t('faol')}: {new Date(d.lastSeen).toLocaleString()}</div></div>
          {!d.current && <button onClick={() => void run(async () => { await api(`/api/sessions/${d.id}/revoke`, { body: {} }); await loadDevices() }, t('Qurilma chiqarildi'))} className="flex items-center gap-1 rounded-lg border border-red-300 px-3 py-1.5 text-red-700"><LogOut className="size-4" />{t('Chiqarish')}</button>}
        </div>)}</div>
        {devices.length === 0 && <p className="text-sm text-stone-500">{t('Faol sessiya yo‘q.')}</p>}
      </section>}

      {tab === 'receipt' && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-3 text-sm">
            <label className="block">{t('Sarlavha (manzil, telefon, INN)')}<textarea value={receipt.header} maxLength={300} rows={3} onChange={(e) => setReceipt({ ...receipt, header: e.target.value })} className={`${input} mt-1 w-full`} /></label>
            <label className="block">{t('Pastki matn')}<textarea value={receipt.footer} maxLength={300} rows={3} onChange={(e) => setReceipt({ ...receipt, footer: e.target.value })} placeholder={t('Rahmat! Yana keling.')} className={`${input} mt-1 w-full`} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={receipt.showFeedback} onChange={(e) => setReceipt({ ...receipt, showFeedback: e.target.checked })} />{t('Chekda sharh havolasini ko‘rsatish')}</label>
            <button className={btn} onClick={() => void run(async () => { await api('/api/receipt/config', { method: 'PUT', body: receipt }); await refreshMenu() }, t('Saqlandi'))}>{t('Saqlash')}</button>
          </div>
          <div className="mx-auto w-full max-w-xs rounded-xl border border-dashed border-stone-300 bg-stone-50 p-4 font-mono text-xs">
            <div className="text-center font-bold">{session?.company.name}</div>
            {receipt.header && <div className="whitespace-pre-line text-center text-stone-600">{receipt.header}</div>}
            <div className="my-2 border-t border-dashed border-stone-300" />
            <div className="flex justify-between"><span>1× Latte M</span><span>30 000</span></div>
            <div className="my-2 border-t border-dashed border-stone-300" />
            <div className="flex justify-between font-bold"><span>{t('JAMI')}</span><span>30 000</span></div>
            <div className="mt-2 whitespace-pre-line text-center text-stone-500">{receipt.footer || t('Rahmat! Yana keling.')}</div>
            {receipt.showFeedback && <div className="mt-1 text-center text-[10px] text-stone-500">{t('Fikringiz')}: {window.location.host}/f/{session?.company.slug}?n=1</div>}
          </div>
        </div>
      </section>}
    </div>
  )
}
