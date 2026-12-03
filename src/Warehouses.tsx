import { useEffect, useState } from 'react'
import { ArrowRight, Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { api } from './api'
import { INGREDIENTS, ING, UNIT_LABEL, fmt, som } from './data'
import { t, tCatalogName } from './i18n'
import { sync } from './store'

export type WarehouseInfo = { id: number; name: string; active: boolean; main: boolean; stock: Record<string, number> }
type Transfer = { id: number; fromWh: number; toWh: number; lines: { ing: string; name: string; unit: string; qty: number }[]; status: 'requested' | 'done' | 'rejected'; note: string; requestedBy: string; staff: string; createdAt: number; doneAt: number | null }
type Line = { ing: string; qty: string }

const input = 'rounded-lg border border-stone-200 px-2.5 py-2 outline-none focus:border-amber-500'
const btn = 'rounded-lg bg-stone-900 px-3 py-2 text-sm font-semibold text-white disabled:bg-stone-300'
const whName = (list: WarehouseInfo[], id: number) => (id === 0 ? t('Asosiy (savdo)') : list.find((w) => w.id === id)?.name ?? `#${id}`)
const STATUS = { requested: 'Kutilmoqda', done: 'Bajarildi', rejected: 'Rad etildi' } as const

function TransferForm({ warehouses, mode, onDone }: { warehouses: WarehouseInfo[]; mode: 'transfer' | 'request'; onDone: () => void }) {
  const active = warehouses.filter((w) => w.active)
  const [from, setFrom] = useState(active.find((w) => !w.main)?.id ?? 0)
  const [to, setTo] = useState(0)
  const [lines, setLines] = useState<Line[]>([{ ing: '', qty: '' }])
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const source = warehouses.find((w) => w.id === from)
  const valid = from !== to && lines.some((l) => l.ing && Number(l.qty) > 0)
  const submit = async () => {
    setBusy(true); setError('')
    try {
      await api(mode === 'transfer' ? '/api/transfers' : '/api/transfers/request', { body: {
        fromWh: from, toWh: to, note: note.trim(),
        lines: lines.filter((l) => l.ing && Number(l.qty) > 0).map((l) => ({ ing: l.ing, qty: Number(l.qty.replace(',', '.')) })),
      } })
      setLines([{ ing: '', qty: '' }]); setNote('')
      onDone()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <select value={from} onChange={(e) => setFrom(Number(e.target.value))} className={input}>{active.map((w) => <option key={w.id} value={w.id}>{whName(warehouses, w.id)}</option>)}</select>
        <ArrowRight className="size-4" />
        <select value={to} onChange={(e) => setTo(Number(e.target.value))} className={input}>{active.map((w) => <option key={w.id} value={w.id}>{whName(warehouses, w.id)}</option>)}</select>
      </div>
      {lines.map((l, i) => <div key={i} className="flex gap-2">
        <select value={l.ing} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, ing: e.target.value } : x)))} className={`${input} min-w-0 flex-1`}>
          <option value="">{t('Xomashyo tanlang')}</option>
          {INGREDIENTS.map((x) => <option key={x.id} value={x.id}>{tCatalogName(x.name)} ({fmt(source?.stock[x.id] ?? 0)} {t(UNIT_LABEL[x.unit])})</option>)}
        </select>
        <input value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value.replace(/[^\d.,]/g, '') } : x)))} placeholder={t('Miqdor')} inputMode="decimal" className={`${input} w-28`} />
        {lines.length > 1 && <button aria-label={t("O'chirish")} onClick={() => setLines(lines.filter((_, j) => j !== i))} className="px-1 text-stone-400 hover:text-red-600"><X className="size-4" /></button>}
      </div>)}
      <button onClick={() => setLines([...lines, { ing: '', qty: '' }])} className="font-medium text-amber-700">{t("+ Xomashyo qo'shish")}</button>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Izoh (ixtiyoriy)')} className={`${input} w-full`} />
      {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-red-700">{error}</p>}
      <button disabled={busy || !valid} onClick={() => void submit()} className={btn}>{mode === 'transfer' ? t("O'tkazish") : t("So'rov yuborish")}</button>
    </div>
  )
}

/** Staff dialog (kassa / barista): ask a manager for goods from another warehouse. */
export function TransferRequestDialog({ onClose }: { onClose: () => void }) {
  const [warehouses, setWarehouses] = useState<WarehouseInfo[] | null>(null)
  const [mine, setMine] = useState<Transfer[]>([])
  const [error, setError] = useState('')
  const load = () => Promise.all([api<WarehouseInfo[]>('/api/warehouses').then(setWarehouses), api<Transfer[]>('/api/transfers').then(setMine)])
    .catch((e) => setError((e as Error).message))
  useEffect(() => { void load() }, [])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-stone-900 shadow-xl">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">{t("Ombordan so'rash")}</h2><button onClick={onClose} aria-label={t('Yopish')}><X className="size-6" /></button></div>
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        {warehouses && (warehouses.length < 2 ? <p className="text-sm text-stone-500">{t('Rahbar hali qo‘shimcha ombor qo‘shmagan.')}</p>
          : <TransferForm warehouses={warehouses} mode="request" onDone={() => void load()} />)}
        {mine.length > 0 && warehouses && <div className="mt-5 space-y-1 border-t pt-3 text-sm">
          {mine.slice(0, 10).map((x) => <div key={x.id} className="flex justify-between gap-2">
            <span>{new Date(x.createdAt).toLocaleString()} · {x.lines.map((l) => `${tCatalogName(l.name)} ${fmt(l.qty)}`).join(', ')}</span>
            <span className={x.status === 'done' ? 'text-emerald-700' : x.status === 'rejected' ? 'text-red-700' : 'text-amber-700'}>{t(STATUS[x.status])}</span>
          </div>)}
        </div>}
      </div>
    </div>
  )
}

export default function Warehouses() {
  const [warehouses, setWarehouses] = useState<WarehouseInfo[]>([])
  const [transfers, setTransfers] = useState<Transfer[]>([])
  const [selected, setSelected] = useState(0)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const load = () => Promise.all([api<WarehouseInfo[]>('/api/warehouses').then(setWarehouses), api<Transfer[]>('/api/transfers').then(setTransfers)])
    .catch((e) => setError((e as Error).message))
  useEffect(() => { void load() }, [])
  const run = async (fn: () => Promise<unknown>) => {
    setError('')
    try { await fn(); await Promise.all([load(), sync()]) } catch (e) { setError((e as Error).message) }
  }
  const current = warehouses.find((w) => w.id === selected) ?? warehouses[0]
  const pending = transfers.filter((x) => x.status === 'requested')
  const adjust = (ing: string, reason: 'writeoff' | 'count') => {
    if (!current || current.main) return
    const raw = window.prompt(reason === 'count' ? t('Haqiqiy qoldiq') : t('Hisobdan chiqariladigan miqdor'))
    if (raw === null) return
    const qty = Number(raw.replace(',', '.'))
    if (!Number.isFinite(qty)) return
    void run(() => api(`/api/warehouses/${current.id}/adjust`, { body: { ing, qty, reason, note: reason === 'writeoff' ? 'other' : null } }))
  }
  return (
    <div className="space-y-5">
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {pending.length > 0 && <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5">
        <h2 className="mb-3 font-semibold">{t("Ko'chirish so'rovlari")} ({pending.length})</h2>
        <div className="space-y-2">{pending.map((x) => <div key={x.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-3 text-sm">
          <div className="min-w-48 flex-1"><b>{x.requestedBy}</b> · {whName(warehouses, x.fromWh)} → {whName(warehouses, x.toWh)}
            <div className="text-stone-600">{x.lines.map((l) => `${tCatalogName(l.name)} ${fmt(l.qty)} ${t(UNIT_LABEL[l.unit as keyof typeof UNIT_LABEL] ?? l.unit)}`).join(', ')}{x.note && ` · ${x.note}`}</div></div>
          <button onClick={() => void run(() => api(`/api/transfers/${x.id}/approve`, { body: {} }))} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"><Check className="size-4" />{t('Tasdiqlash')}</button>
          <button onClick={() => void run(() => api(`/api/transfers/${x.id}/reject`, { body: {} }))} className="rounded-lg border px-3 py-1.5">{t('Rad etish')}</button>
        </div>)}</div>
      </section>}

      <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-semibold">{t('Omborlar')}</h2>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => api('/api/warehouses', { body: { name: name.trim() } })).then(() => setName('')) }}>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Yangi ombor nomi')} className={input} />
            <button className={`${btn} flex items-center gap-1`}><Plus className="size-4" />{t("Qo'shish")}</button>
          </form>
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          {warehouses.map((w) => <span key={w.id} className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm ${current?.id === w.id ? 'bg-stone-900 text-white' : 'bg-stone-100'} ${w.active ? '' : 'opacity-50'}`}>
            <button onClick={() => setSelected(w.id)} className="font-medium">{whName(warehouses, w.id)}</button>
            {!w.main && current?.id === w.id && <>
              <button aria-label={t('Nomini o‘zgartirish')} className="p-1" onClick={() => { const n = window.prompt(t('Yangi nom'), w.name); if (n && n.trim()) void run(() => api(`/api/warehouses/${w.id}`, { method: 'PUT', body: { name: n.trim(), active: w.active } })) }}><Pencil className="size-3.5" /></button>
              <button aria-label={t("O'chirish")} className="p-1" onClick={() => window.confirm(t('Ombor o‘chirilsinmi?') + ' ' + w.name) && void run(async () => { await api(`/api/warehouses/${w.id}`, { method: 'DELETE' }); setSelected(0) })}><Trash2 className="size-3.5" /></button>
            </>}
          </span>)}
        </div>
        {current && <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm">
          <thead><tr className="text-left text-stone-500"><th className="p-2">{t('Xomashyo')}</th><th className="p-2">{t('Qoldiq')}</th><th className="p-2">{t('Summa')}</th>{!current.main && <th />}</tr></thead>
          <tbody>{INGREDIENTS.filter((i) => current.main || (current.stock[i.id] ?? 0) !== 0).map((i) => {
            const q = current.stock[i.id] ?? 0
            return <tr key={i.id} className="border-t">
              <td className="p-2 font-medium">{tCatalogName(i.name)}</td>
              <td className={`p-2 ${q < 0 ? 'text-red-600' : ''}`}>{fmt(q)} {t(UNIT_LABEL[i.unit])}</td>
              <td className="p-2">{som(Math.max(0, q) * (ING[i.id]?.cost ?? 0))}</td>
              {!current.main && <td className="whitespace-nowrap p-2 text-right">
                <button onClick={() => adjust(i.id, 'count')} className="mr-1 rounded border px-2 py-1 text-xs">{t('Sanash')}</button>
                <button onClick={() => adjust(i.id, 'writeoff')} className="rounded border border-red-200 px-2 py-1 text-xs text-red-700">{t('Spisaniya')}</button>
              </td>}
            </tr>
          })}</tbody>
        </table>
          {!current.main && Object.keys(current.stock).length === 0 && <p className="p-4 text-center text-sm text-stone-500">{t('Ombor bo‘sh. Nakladnoyda shu omborni tanlang yoki transfer qiling.')}</p>}
        </div>}
      </section>

      {warehouses.length > 1 && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <h2 className="mb-3 text-lg font-semibold">{t("Ko'chirish (transfer)")}</h2>
        <TransferForm warehouses={warehouses} mode="transfer" onDone={() => void Promise.all([load(), sync()])} />
      </section>}

      {transfers.length > 0 && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <h2 className="mb-3 font-semibold">{t('Transferlar tarixi')}</h2>
        <div className="divide-y divide-stone-100 text-sm">{transfers.map((x) => <div key={x.id} className="flex flex-wrap gap-x-3 py-2">
          <span className="w-36 text-stone-500">{new Date(x.createdAt).toLocaleString()}</span>
          <span className="flex-1">{whName(warehouses, x.fromWh)} → {whName(warehouses, x.toWh)}: {x.lines.map((l) => `${tCatalogName(l.name)} ${fmt(l.qty)}`).join(', ')}</span>
          <span>{x.staff || x.requestedBy}</span>
          <span className={x.status === 'done' ? 'text-emerald-700' : x.status === 'rejected' ? 'text-red-700' : 'text-amber-700'}>{t(STATUS[x.status])}</span>
        </div>)}</div>
      </section>}
    </div>
  )
}

type Debts = {
  totalDebt: number
  suppliers: { supplier: string; total: number; paid: number; debt: number; invoices: { id: number; number: string; receivedAt: number; total: number; paid: number; debt: number }[] }[]
  payments: { id: number; supplier: string; amount: number; payment: string; note: string; staff: string; createdAt: number }[]
}
const PAY = { cash: 'Naqd (kassadan)', card: 'Karta', bank: "Bank o'tkazmasi" } as const

export function SupplierDebts() {
  const [data, setData] = useState<Debts | null>(null)
  const [paying, setPaying] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<keyof typeof PAY>('bank')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = () => api<Debts>('/api/suppliers/debts').then(setData).catch((e) => setError((e as Error).message))
  useEffect(() => { void load() }, [])
  const pay = async () => {
    if (!paying) return
    setBusy(true); setError('')
    try { await api('/api/suppliers/pay', { body: { supplier: paying, amount: Number(amount), payment: method } }); setPaying(null); setAmount(''); await load() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t('Yetkazib beruvchilar')}</h2>
          {data && <span className="rounded-lg bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-800">{t('Jami qarz')}: {som(data.totalDebt)}</span>}
        </div>
        <p className="mb-4 text-sm text-stone-600">{t('Qarz nakladnoylardan hisoblanadi. To‘lov eng eski to‘lanmagan nakladnoydan boshlab yopiladi. Naqd to‘lov ochiq smena kassasidan ayriladi.')}</p>
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        {data && data.suppliers.length === 0 && <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-500">{t('Hali nakladnoy yo‘q.')}</p>}
        <div className="space-y-3">{data?.suppliers.map((s) => <div key={s.supplier} className="rounded-xl border border-stone-200 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <b className="flex-1">{s.supplier}</b>
            <span>{t('Jami')}: {fmt(s.total)}</span><span>{t("To'langan")}: {fmt(s.paid)}</span>
            <span className={s.debt > 0 ? 'font-bold text-red-700' : 'text-emerald-700'}>{t('Qarz')}: {fmt(s.debt)}</span>
            {s.debt > 0 && <button onClick={() => { setPaying(s.supplier); setAmount(String(s.debt)); setError('') }} className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white">{t("To'lash")}</button>}
          </div>
          {s.invoices.length > 0 && <div className="mt-2 text-xs text-stone-500">{s.invoices.map((i) => `№${i.number} (${new Date(i.receivedAt).toLocaleDateString()}): ${fmt(i.debt)}`).join(' · ')}</div>}
          {paying === s.supplier && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2">
            <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} inputMode="numeric" className={`${input} w-36`} />
            <select value={method} onChange={(e) => setMethod(e.target.value as keyof typeof PAY)} className={input}>{(Object.keys(PAY) as (keyof typeof PAY)[]).map((k) => <option key={k} value={k}>{t(PAY[k])}</option>)}</select>
            <button disabled={busy || !Number(amount)} onClick={() => void pay()} className={btn}>{t('Tasdiqlash')}</button>
            <button onClick={() => setPaying(null)} className="rounded-lg border px-3 py-2">{t('Bekor qilish')}</button>
          </div>}
        </div>)}</div>
      </section>
      {data && data.payments.length > 0 && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <h2 className="mb-3 font-semibold">{t("To'lovlar tarixi")}</h2>
        <div className="divide-y divide-stone-100 text-sm">{data.payments.map((p) => <div key={p.id} className="flex flex-wrap gap-x-3 py-2">
          <span className="w-36 text-stone-500">{new Date(p.createdAt).toLocaleString()}</span><span className="flex-1 font-medium">{p.supplier}</span>
          <span>{t(PAY[p.payment as keyof typeof PAY] ?? p.payment)}</span><span>{p.staff}</span><b>{som(p.amount)}</b>
        </div>)}</div>
      </section>}
    </div>
  )
}
