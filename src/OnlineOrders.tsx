import { useEffect, useState } from 'react'
import { Bike, Check, Send, X } from 'lucide-react'
import { api } from './api'
import { fmt, som, time } from './data'
import type { OnlineOrderInfo, Order, Payment } from './data'
import { t, tCatalogName } from './i18n'
import { PaymentModal, ReceiptModal } from './Kassa'
import { sync, useAppState } from './store'

const KIND = { pickup: 'Olib ketish', delivery: 'Yetkazib berish', table: 'Stolga' } as const
const STATUS = { new: 'Yangi', accepted: 'Qabul qilindi', delivering: 'Yo‘lda', done: 'Yakunlandi', rejected: 'Rad etildi' } as const
const input = 'rounded-lg border border-stone-200 px-2.5 py-2 outline-none focus:border-amber-500'

/** Header button with a live counter of new online orders. */
export function OnlineButton({ onClick }: { onClick: () => void }) {
  const { onlineOrders } = useAppState()
  const fresh = onlineOrders.filter((o) => o.status === 'new').length
  if (onlineOrders.length === 0) return null
  return <button onClick={onClick} className={`rounded-xl px-3 text-sm font-semibold ${fresh ? 'animate-pulse bg-red-600 text-white' : 'border border-stone-200 text-stone-700'}`}>
    {t('Onlayn')} ({fresh || onlineOrders.length})
  </button>
}

export function OnlinePanel({ onClose }: { onClose: () => void }) {
  const { onlineOrders, checks, session } = useAppState()
  const role = session?.staff.role
  const canPay = role === 'owner' || role === 'admin' || role === 'kassir'
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [paying, setPaying] = useState<OnlineOrderInfo | null>(null)
  const [receipt, setReceipt] = useState<Order | null>(null)
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await fn(); await sync() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const reject = (o: OnlineOrderInfo) => {
    const reason = window.prompt(t('Rad etish sababi (mijozga ko‘rinadi):'))
    if (reason && reason.trim().length >= 3) void run(() => api(`/api/online-orders/${o.id}/reject`, { body: { reason: reason.trim() } }))
  }
  const courier = (o: OnlineOrderInfo) => {
    const name = window.prompt(t('Kuryer ismi'))
    if (name && name.trim()) void run(() => api(`/api/online-orders/${o.id}/deliver`, { body: { courier: name.trim() } }))
  }
  const complete = async (payment: Payment, cashGiven?: number) => {
    if (!paying) return
    const r = await api<{ order: Order }>(`/api/online-orders/${paying.id}/complete`, { body: { payment, cashGiven, clientKey: `online-${paying.id}-${crypto.randomUUID().slice(0, 8)}` } })
    setPaying(null); setReceipt(r.order)
    await sync()
  }
  if (receipt) return <ReceiptModal order={receipt} onClose={() => setReceipt(null)} />
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl bg-white text-stone-900 shadow-xl">
        <div className="flex items-center justify-between border-b p-4"><h2 className="text-lg font-bold">{t('Onlayn buyurtmalar')}</h2><button onClick={onClose} aria-label={t('Yopish')}><X className="size-6" /></button></div>
        {error && <p role="alert" className="mx-4 mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        <div className="space-y-3 overflow-y-auto p-4">
          {onlineOrders.length === 0 && <p className="py-10 text-center text-stone-500">{t('Faol onlayn buyurtma yo‘q.')}</p>}
          {onlineOrders.map((o) => {
            const chk = checks.find((c) => c.id === o.checkId)
            return <article key={o.id} className={`rounded-xl border-2 p-3 ${o.status === 'new' ? 'border-red-400 bg-red-50' : 'border-stone-200'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-lg">#{o.id}</b><span className="rounded bg-stone-900 px-2 py-0.5 text-xs text-white">{t(KIND[o.kind])}{o.tableName && `: ${o.tableName}`}</span>
                <span className="rounded bg-amber-100 px-2 py-0.5 text-xs">{t(STATUS[o.status])}{o.courier && ` · ${o.courier}`}</span>
                <span className="ml-auto text-sm text-stone-500">{time(o.createdAt)}</span>
              </div>
              <div className="mt-1 text-sm"><b>{o.name}</b> · <a className="font-mono text-amber-700" href={`tel:${o.phone}`}>{o.phone}</a>{o.address && <div>{o.address}</div>}{o.comment && <div className="text-stone-600">«{o.comment}»</div>}</div>
              <ul className="my-2 text-sm">{o.items.map((i) => <li key={i.key}>{i.qty}× {tCatalogName(i.name)} {i.size}{i.mods.length > 0 && <span className="text-stone-500"> · {i.mods.join(', ')}</span>}</li>)}</ul>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <b className="mr-auto">{som(o.total)}{o.deliveryFee > 0 && <span className="font-normal text-stone-500"> ({t('yetkazish')} {fmt(o.deliveryFee)})</span>}</b>
                {o.status === 'new' && <>
                  <button disabled={busy} onClick={() => void run(() => api(`/api/online-orders/${o.id}/accept`, { body: {} }))} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white"><Check className="size-4" />{t('Qabul qilish')}</button>
                  <button disabled={busy} onClick={() => reject(o)} className="rounded-lg border border-red-300 px-3 py-2 text-red-700">{t('Rad etish')}</button>
                </>}
                {o.status !== 'new' && chk && chk.unsent > 0 && <button disabled={busy} onClick={() => void run(() => api(`/api/checks/${chk.id}/send`, { body: {} }))} className="flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-2 font-semibold text-white"><Send className="size-4" />{t('Oshxonaga')}</button>}
                {o.status === 'accepted' && o.kind === 'delivery' && <button disabled={busy} onClick={() => courier(o)} className="flex items-center gap-1 rounded-lg border px-3 py-2"><Bike className="size-4" />{t('Kuryerga berish')}</button>}
                {(o.status === 'accepted' || o.status === 'delivering') && canPay && <button disabled={busy} onClick={() => setPaying(o)} className="rounded-lg bg-stone-900 px-3 py-2 font-semibold text-white">{t('Topshirildi va to‘landi')}</button>}
              </div>
            </article>
          })}
        </div>
      </div>
      {paying && <PaymentModal total={paying.total} onClose={() => setPaying(null)} onConfirm={complete} />}
    </div>
  )
}

type Config = { enabled: boolean; pickup: boolean; delivery: boolean; tableOrders: boolean; deliveryFee: number; minOrder: number; telegramChat: string; note: string }

/** Admin: online ordering settings, links for QR codes and the day's history. */
export default function OnlineSettings() {
  const { session } = useAppState()
  const [cfg, setCfg] = useState<Config | null>(null)
  const [history, setHistory] = useState<OnlineOrderInfo[]>([])
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    api<Config>('/api/online/config').then(setCfg).catch((e) => setError((e as Error).message))
    api<OnlineOrderInfo[]>('/api/online-orders?days=7').then(setHistory).catch(() => setHistory([]))
  }, [])
  const save = async () => {
    if (!cfg) return
    setError(''); setSaved(false)
    try { setCfg(await api<Config>('/api/online/config', { method: 'PUT', body: cfg })); setSaved(true) } catch (e) { setError((e as Error).message) }
  }
  const url = `${window.location.origin}/m/${session?.company.slug ?? ''}`
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <h2 className="mb-3 text-lg font-semibold">{t('Onlayn buyurtmalar')}</h2>
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        {cfg && <div className="max-w-xl space-y-3 text-sm">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-4" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />{t('Onlayn buyurtma qabul qilish')}</label>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2"><input type="checkbox" checked={cfg.pickup} onChange={(e) => setCfg({ ...cfg, pickup: e.target.checked })} />{t('Olib ketish')}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={cfg.delivery} onChange={(e) => setCfg({ ...cfg, delivery: e.target.checked })} />{t('Yetkazib berish')}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={cfg.tableOrders} onChange={(e) => setCfg({ ...cfg, tableOrders: e.target.checked })} />{t('Stoldan QR orqali')}</label>
          </div>
          <div className="flex flex-wrap gap-3">
            <label>{t('Yetkazish narxi')}<input value={cfg.deliveryFee} onChange={(e) => setCfg({ ...cfg, deliveryFee: Number(e.target.value.replace(/\D/g, '')) || 0 })} inputMode="numeric" className={`${input} mt-1 block w-36`} /></label>
            <label>{t('Minimal summa')}<input value={cfg.minOrder} onChange={(e) => setCfg({ ...cfg, minOrder: Number(e.target.value.replace(/\D/g, '')) || 0 })} inputMode="numeric" className={`${input} mt-1 block w-36`} /></label>
            <label>{t('Telegram guruh (buyurtma xabari)')}<input value={cfg.telegramChat} onChange={(e) => setCfg({ ...cfg, telegramChat: e.target.value })} placeholder="-1001234567890" className={`${input} mt-1 block w-48`} /></label>
          </div>
          <label className="block">{t('Mijozlar uchun izoh (ish vaqti, yetkazish hududi)')}<input value={cfg.note} maxLength={300} onChange={(e) => setCfg({ ...cfg, note: e.target.value })} className={`${input} mt-1 w-full`} /></label>
          <button onClick={() => void save()} className="rounded-lg bg-stone-900 px-3 py-2 font-semibold text-white">{t('Saqlash')}</button>
          {saved && <span className="ml-2 text-emerald-700">{t('Saqlandi')}</span>}
          <div className="rounded-xl bg-stone-50 p-3">
            <div>{t('Menyu havolasi (sayt, Instagram, Telegram uchun)')}: <a href={url} target="_blank" rel="noreferrer" className="font-mono text-amber-700 underline">{url}</a></div>
            <div className="mt-1 text-xs text-stone-500">{t('Stol QR kodi uchun havola oxiriga ?t=STOL_ID qo‘shing; stol ID raqamlari «Zal va sexlar» bo‘limida. QR kodni istalgan QR generatorda shu havoladan yarating.')}</div>
          </div>
        </div>}
      </section>
      {history.length > 0 && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <h3 className="mb-3 font-semibold">{t('Oxirgi 7 kun')}</h3>
        <div className="divide-y divide-stone-100 text-sm">{history.map((o) => <div key={o.id} className="flex flex-wrap gap-x-3 py-2">
          <span className="w-36 text-stone-500">{new Date(o.createdAt).toLocaleString()}</span><b>#{o.id}</b><span>{t(KIND[o.kind])}</span>
          <span className="flex-1">{o.name} {o.phone}</span><span>{fmt(o.total)}</span><span>{t(STATUS[o.status])}</span>
        </div>)}</div>
      </section>}
    </div>
  )
}
