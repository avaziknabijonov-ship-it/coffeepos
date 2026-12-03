import { useEffect, useState } from 'react'
import { Pencil, Star, Trash2 } from 'lucide-react'
import { api } from './api'
import { fmt } from './data'
import { exportExcel } from './exportExcel'
import { t } from './i18n'
import { useAppState } from './store'

type Group = { id: number; name: string; discountPct: number; members: number }
type Guest = { id: number; phone: string; name: string; bonus: number; groupId: number | null; orders: number; spent: number; lastAt: number | null }
type Feedbacks = { average: number; count: number; distribution: Record<string, number>; items: { id: number; rating: number; text: string; phone: string; orderNumber: string; createdAt: number }[] }
type Config = { telegramChannel: string; feedbackEnabled: boolean; botConfigured: boolean }
type Tab = 'guests' | 'groups' | 'feedback' | 'broadcast'

const input = 'rounded-lg border border-stone-200 px-2.5 py-2 outline-none focus:border-amber-500'
const btn = 'rounded-lg bg-stone-900 px-3 py-2 text-sm font-semibold text-white disabled:bg-stone-300'
const Stars = ({ n }: { n: number }) => <span className="text-amber-500">{'★'.repeat(n)}<span className="text-stone-300">{'★'.repeat(5 - n)}</span></span>

export default function Marketing() {
  const { session } = useAppState()
  const [tab, setTab] = useState<Tab>('guests')
  const [groups, setGroups] = useState<Group[]>([])
  const [guests, setGuests] = useState<Guest[]>([])
  const [q, setQ] = useState('')
  const [fb, setFb] = useState<Feedbacks | null>(null)
  const [cfg, setCfg] = useState<Config | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [newGuest, setNewGuest] = useState({ phone: '', name: '', groupId: '' })
  const [newGroup, setNewGroup] = useState({ name: '', pct: '' })
  const [text, setText] = useState('')
  const load = () => Promise.all([
    api<Group[]>('/api/customer-groups').then(setGroups), api<Guest[]>('/api/customers').then(setGuests),
    api<Feedbacks>('/api/feedbacks').then(setFb), api<Config>('/api/marketing/config').then(setCfg),
  ]).catch((e) => setError((e as Error).message))
  useEffect(() => { void load() }, [])
  const run = async (fn: () => Promise<unknown>, ok = '') => {
    setError(''); setNotice('')
    try { await fn(); await load(); if (ok) setNotice(ok); return true } catch (e) { setError((e as Error).message); return false }
  }
  const groupName = (id: number | null) => groups.find((g) => g.id === id)?.name ?? ''
  const shown = guests.filter((g) => !q.trim() || g.phone.includes(q.trim()) || g.name.toLowerCase().includes(q.trim().toLowerCase()))
  const slug = session?.company.slug ?? ''
  const feedbackUrl = `${window.location.origin}/f/${slug}`

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <h2 className="mb-3 text-lg font-semibold">{t('Marketing')}</h2>
        <div className="flex gap-1 overflow-x-auto">
          {([['guests', 'Mijozlar'], ['groups', 'Mijoz guruhlari'], ['feedback', 'Sharhlar'], ['broadcast', "E'lon (Telegram)"]] as [Tab, string][]).map(([id, label]) =>
            <button key={id} onClick={() => setTab(id)} className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium ${tab === id ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700'}`}>{t(label)}</button>)}
        </div>
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        {notice && <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">{notice}</p>}
      </section>

      {tab === 'guests' && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Telefon yoki ism bo‘yicha qidirish')} className={`${input} min-w-48 flex-1`} />
          <button className="rounded-lg border px-3 py-2 text-sm" onClick={() => exportExcel('coffeepos-mijozlar', ['Telefon', 'Ism', 'Guruh', 'Xaridlar', 'Summa', 'Bonus'], shown.map((g) => [g.phone, g.name, groupName(g.groupId), g.orders, g.spent, g.bonus]))}>{t('Excelga eksport')}</button>
        </div>
        <form className="mb-4 flex flex-wrap gap-2 rounded-xl bg-stone-50 p-3" onSubmit={(e) => { e.preventDefault(); void run(() => api('/api/customers', { body: { phone: newGuest.phone.trim(), name: newGuest.name.trim(), groupId: newGuest.groupId ? Number(newGuest.groupId) : null } })).then((ok) => ok && setNewGuest({ phone: '', name: '', groupId: '' })) }}>
          <input required value={newGuest.phone} onChange={(e) => setNewGuest({ ...newGuest, phone: e.target.value.replace(/[^\d+]/g, '') })} placeholder="+998901234567" className={`${input} w-44`} />
          <input value={newGuest.name} onChange={(e) => setNewGuest({ ...newGuest, name: e.target.value })} placeholder={t('Ism')} className={input} />
          <select value={newGuest.groupId} onChange={(e) => setNewGuest({ ...newGuest, groupId: e.target.value })} className={input}><option value="">{t('Guruhsiz')}</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.discountPct}%)</option>)}</select>
          <button className={btn}>{t("Mijoz qo'shish")}</button>
        </form>
        <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm">
          <thead><tr className="text-left text-stone-500"><th className="p-2">{t('Telefon')}</th><th className="p-2">{t('Ism')}</th><th className="p-2">{t('Guruh')}</th><th className="p-2">{t('Xaridlar')}</th><th className="p-2">{t('Summa')}</th><th className="p-2">{t('Bonus')}</th><th className="p-2">{t('Oxirgi xarid')}</th></tr></thead>
          <tbody>{shown.map((g) => <tr key={g.id} className="border-t">
            <td className="p-2 font-mono">{g.phone}</td><td className="p-2">{g.name}</td>
            <td className="p-2"><select value={g.groupId ?? ''} onChange={(e) => void run(() => api(`/api/customers/${g.id}`, { method: 'PUT', body: { phone: g.phone, name: g.name, groupId: e.target.value ? Number(e.target.value) : null } }))} className="rounded border px-1 py-0.5">
              <option value="">—</option>{groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
            <td className="p-2">{g.orders}</td><td className="p-2">{fmt(g.spent)}</td><td className="p-2">{fmt(g.bonus)}</td>
            <td className="p-2 text-stone-500">{g.lastAt ? new Date(g.lastAt).toLocaleDateString() : '—'}</td>
          </tr>)}</tbody>
        </table>{shown.length === 0 && <p className="p-5 text-center text-sm text-stone-500">{t('Mijoz topilmadi.')}</p>}</div>
      </section>}

      {tab === 'groups' && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <p className="mb-4 text-sm text-stone-600">{t('Guruhdagi mijoz telefoni kassada kiritilib «Tekshirish» bosilganda guruh chegirmasi avtomatik qo‘llanadi (qo‘lda chegirmadan kattasi olinadi).')}</p>
        <div className="mb-4 divide-y divide-stone-100 rounded-xl border border-stone-200">{groups.map((g) => <div key={g.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
          <b className="flex-1">{g.name}</b><span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">−{g.discountPct}%</span><span className="text-stone-500">{g.members} {t('mijoz')}</span>
          <button aria-label={t('Tahrirlash')} className="rounded-lg p-2 hover:bg-stone-100" onClick={() => { const pct = window.prompt(t('Chegirma foizi (0–50)'), String(g.discountPct)); if (pct !== null) void run(() => api(`/api/customer-groups/${g.id}`, { method: 'PUT', body: { name: g.name, discountPct: Math.max(0, Math.min(50, Number(pct) || 0)) } })) }}><Pencil className="size-4" /></button>
          <button aria-label={t("O'chirish")} className="rounded-lg p-2 text-stone-400 hover:text-red-600" onClick={() => window.confirm(t('Guruh o‘chirilsinmi?') + ' ' + g.name) && void run(() => api(`/api/customer-groups/${g.id}`, { method: 'DELETE' }))}><Trash2 className="size-4" /></button>
        </div>)}{groups.length === 0 && <p className="p-4 text-sm text-stone-500">{t('Hali guruh yo‘q.')}</p>}</div>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => api('/api/customer-groups', { body: { name: newGroup.name.trim(), discountPct: Math.max(0, Math.min(50, Number(newGroup.pct) || 0)) } })).then((ok) => ok && setNewGroup({ name: '', pct: '' })) }}>
          <input required value={newGroup.name} onChange={(e) => setNewGroup({ ...newGroup, name: e.target.value })} placeholder={t('Guruh nomi (VIP, Xodimlar)')} className={input} />
          <input value={newGroup.pct} onChange={(e) => setNewGroup({ ...newGroup, pct: e.target.value.replace(/\D/g, '') })} placeholder="%" inputMode="numeric" className={`${input} w-20`} />
          <button className={btn}>{t("Qo'shish")}</button>
        </form>
      </section>}

      {tab === 'feedback' && fb && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center gap-4">
          <div className="text-4xl font-bold">{fb.average || '—'}</div><div><Stars n={Math.round(fb.average)} /><div className="text-sm text-stone-500">{fb.count} {t('ta sharh (90 kun)')}</div></div>
          <div className="ml-auto text-sm">{t('Mijozlar uchun havola')}: <a href={feedbackUrl} target="_blank" rel="noreferrer" className="font-mono text-amber-700 underline">{feedbackUrl}</a></div>
        </div>
        <div className="mb-4 space-y-1">{[5, 4, 3, 2, 1].map((r) => <div key={r} className="flex items-center gap-2 text-sm">
          <span className="w-6">{r}★</span><div className="h-3 flex-1 rounded bg-stone-100"><div className="h-3 rounded bg-amber-500" style={{ width: `${fb.count ? (fb.distribution[String(r)] / fb.count) * 100 : 0}%` }} /></div><span className="w-8 text-right">{fb.distribution[String(r)]}</span>
        </div>)}</div>
        <div className="divide-y divide-stone-100 text-sm">{fb.items.map((f) => <div key={f.id} className="py-2">
          <div className="flex flex-wrap items-center gap-2"><Stars n={f.rating} /><span className="text-stone-500">{new Date(f.createdAt).toLocaleString()}</span>{f.orderNumber && <span>№{f.orderNumber}</span>}{f.phone && <span className="font-mono">{f.phone}</span>}</div>
          {f.text && <p className="mt-1">{f.text}</p>}
        </div>)}</div>
      </section>}

      {tab === 'broadcast' && cfg && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="max-w-xl space-y-3 text-sm">
          {!cfg.botConfigured && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">{t('Avval Ombor bo‘limida Telegram bot tokenini kiriting. Botni kanalga administrator qilib qo‘shing.')}</p>}
          <label className="block">{t('Telegram kanal')} <input value={cfg.telegramChannel} onChange={(e) => setCfg({ ...cfg, telegramChannel: e.target.value })} placeholder="@kanal_nomi" className={`${input} mt-1 w-full`} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={cfg.feedbackEnabled} onChange={(e) => setCfg({ ...cfg, feedbackEnabled: e.target.checked })} />{t('Sharhlar sahifasi yoqilgan')}</label>
          <button className={btn} onClick={() => void run(() => api('/api/marketing/config', { method: 'PUT', body: { telegramChannel: cfg.telegramChannel.trim(), feedbackEnabled: cfg.feedbackEnabled } }), t('Saqlandi'))}>{t('Saqlash')}</button>
          <hr />
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={3500} placeholder={t('E’lon matni: yangi menyu, aksiya, tadbir...')} className={`${input} w-full`} />
          <button disabled={text.trim().length < 3} className={btn} onClick={() => window.confirm(t('Kanalga yuborilsinmi?')) && void run(() => api('/api/marketing/broadcast', { body: { text: text.trim() } }), t('Yuborildi')).then((ok) => ok && setText(''))}>{t('Kanalga yuborish')}</button>
          <p className="text-xs text-stone-500">{t('SMS rassilka uchun SMS provayder (Eskiz, Playmobile) bilan shartnoma kerak; hozircha mijozlar ro‘yxatini Excelga eksport qilib provayder kabinetiga yuklash mumkin.')}</p>
        </div>
      </section>}
    </div>
  )
}

/** Public page /f/<slug>: guests rate their visit without logging in. */
export function PublicFeedback({ slug }: { slug: string }) {
  const [name, setName] = useState('')
  const [enabled, setEnabled] = useState(true)
  const [rating, setRating] = useState(0)
  const [text, setText] = useState('')
  const [phone, setPhone] = useState('')
  const [orderNumber, setOrderNumber] = useState(() => new URLSearchParams(window.location.search).get('n')?.replace(/\D/g, '').slice(0, 16) ?? '')
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { api<{ name: string; feedback: boolean }>(`/api/public/${encodeURIComponent(slug)}/info`).then((i) => { setName(i.name); setEnabled(i.feedback) }).catch((e) => setError((e as Error).message)) }, [slug])
  const send = async () => {
    setError('')
    try { await api(`/api/public/${encodeURIComponent(slug)}/feedback`, { body: { rating, text: text.trim(), phone: phone.trim(), orderNumber } }); setDone(true) }
    catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-100 p-4 text-stone-900">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow">
        <h1 className="text-xl font-bold">{name || '…'}</h1>
        {done ? <p className="mt-4 text-lg">{t('Rahmat! Fikringiz biz uchun muhim.')}</p> : !enabled ? <p className="mt-4 text-stone-500">{t('Sharhlar hozircha qabul qilinmaydi.')}</p> : <>
          <p className="mt-1 text-stone-600">{t('Tashrifingizni baholang')}</p>
          <div className="my-4 flex gap-2">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setRating(n)} aria-label={`${n}`}><Star className={`size-10 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'}`} /></button>)}</div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={4} placeholder={t('Izohingiz (ixtiyoriy)')} className={`${input} w-full`} />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, '').slice(0, 16))} placeholder={t('Telefon (ixtiyoriy)')} className={input} />
            <input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value.replace(/\D/g, '').slice(0, 16))} placeholder={t('Chek raqami')} className={input} />
          </div>
          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
          <button disabled={!rating} onClick={() => void send()} className="mt-4 w-full rounded-xl bg-amber-600 py-3 font-bold text-white disabled:bg-stone-300">{t('Yuborish')}</button>
        </>}
      </div>
    </div>
  )
}
