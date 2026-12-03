import { useEffect, useMemo, useState } from 'react'
import { Minus, Plus, ShoppingBag, X } from 'lucide-react'
import { api } from './api'
import { fmt } from './data'
import { t, tCatalogName } from './i18n'

type PSize = { code: string; label: string; volume: string; price: number }
type PProduct = { id: string; cat: string; name: string; imageUrl: string; mods: string[]; available: boolean; sizes: PSize[] }
type PMod = { id: string; group: string; name: string; price: number }
type PMenu = {
  company: { name: string; slug: string }
  online: { enabled: boolean; pickup: boolean; delivery: boolean; tableOrders: boolean; deliveryFee: number; minOrder: number; note: string }
  categories: { id: string; name: string }[]; products: PProduct[]; modifiers: PMod[]; tables: { id: number; name: string }[]
}
type Line = { key: string; productId: string; name: string; size: string; sizeLabel: string; modIds: string[]; mods: string[]; qty: number; price: number }
type Status = { id: number; status: string; total: number; rejectReason: string; items: { name: string; size: string; qty: number }[] }
const STATUS = { new: 'Yuborildi, tasdiq kutilmoqda', accepted: 'Qabul qilindi, tayyorlanmoqda', delivering: 'Kuryer yo‘lda', done: 'Yakunlandi. Yoqimli ishtaha!', rejected: 'Rad etildi' } as const
const input = 'w-full rounded-xl border border-stone-200 px-3 py-2.5 outline-none focus:border-amber-500'
const DEFAULT_MILK = 'milk-regular'

/** Public page /m/<slug>?t=<tableId>: guests browse the menu and order without logging in. */
export default function PublicMenu({ slug }: { slug: string }) {
  const tableFromQr = Number(new URLSearchParams(window.location.search).get('t')) || null
  const storeKey = `coffeepos-online-${slug}`
  const [menu, setMenu] = useState<PMenu | null>(null)
  const [cat, setCat] = useState('')
  const [cart, setCart] = useState<Line[]>([])
  const [picking, setPicking] = useState<PProduct | null>(null)
  const [checkout, setCheckout] = useState(false)
  const [kind, setKind] = useState<'pickup' | 'delivery' | 'table'>(tableFromQr ? 'table' : 'pickup')
  const [form, setForm] = useState({ name: '', phone: '+998', address: '', comment: '', tableId: tableFromQr ?? 0 })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [placed, setPlaced] = useState<{ id: number; token: string } | null>(() => {
    try { return JSON.parse(localStorage.getItem(storeKey) ?? 'null') } catch { return null }
  })
  const [status, setStatus] = useState<Status | null>(null)

  useEffect(() => {
    api<PMenu>(`/api/public/${encodeURIComponent(slug)}/menu`).then((m) => { setMenu(m); setCat(m.categories[0]?.id ?? '') }).catch((e) => setError((e as Error).message))
  }, [slug])
  useEffect(() => {
    if (!placed) return
    let stop = false
    const poll = () => api<Status>(`/api/public/${encodeURIComponent(slug)}/orders/${placed.id}?token=${encodeURIComponent(placed.token)}`)
      .then((s) => { if (!stop) setStatus(s) }).catch(() => undefined)
    void poll()
    const id = setInterval(poll, 10000)
    return () => { stop = true; clearInterval(id) }
  }, [placed, slug])

  const products = useMemo(() => (menu?.products ?? []).filter((p) => p.cat === cat), [menu, cat])
  const subtotal = cart.reduce((s, l) => s + l.price * l.qty, 0)
  const count = cart.reduce((s, l) => s + l.qty, 0)
  const fee = kind === 'delivery' ? menu?.online.deliveryFee ?? 0 : 0
  const add = (l: Line) => setCart((c) => {
    const same = c.find((x) => x.key === l.key)
    return same ? c.map((x) => (x.key === l.key ? { ...x, qty: Math.min(99, x.qty + l.qty) } : x)) : [...c, l]
  })
  const change = (key: string, d: number) => setCart((c) => c.map((x) => (x.key === key ? { ...x, qty: x.qty + d } : x)).filter((x) => x.qty > 0))

  const submit = async () => {
    setBusy(true); setError('')
    try {
      const r = await api<{ id: number; token: string }>(`/api/public/${encodeURIComponent(slug)}/orders`, { body: {
        kind, name: form.name.trim(), phone: form.phone.trim(), address: form.address.trim(), comment: form.comment.trim(),
        tableId: kind === 'table' ? form.tableId : null, items: cart.map((l) => ({ productId: l.productId, size: l.size, modIds: l.modIds, qty: l.qty })),
      } })
      try { localStorage.setItem(storeKey, JSON.stringify(r)) } catch { /* private mode */ }
      setPlaced(r); setCart([]); setCheckout(false)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  if (!menu) return <div className="grid min-h-screen place-items-center bg-stone-100 p-6 text-stone-600">{error || t('Yuklanmoqda...')}</div>

  if (placed && status) return (
    <div className="flex min-h-screen items-center justify-center bg-stone-100 p-4 text-stone-900">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow">
        <h1 className="text-xl font-bold">{menu.company.name}</h1>
        <p className="mt-1 text-stone-500">{t('Buyurtma')} #{status.id}</p>
        <p className={`mt-4 rounded-xl p-3 text-lg font-semibold ${status.status === 'rejected' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>{t(STATUS[status.status as keyof typeof STATUS] ?? status.status)}</p>
        {status.rejectReason && <p className="mt-2 text-sm text-stone-600">{status.rejectReason}</p>}
        <ul className="mt-4 text-sm">{status.items.map((i, k) => <li key={k}>{i.qty}× {tCatalogName(i.name)} {i.size}</li>)}</ul>
        <p className="mt-2 font-bold">{t('Jami')}: {fmt(status.total)} {t("so'm")}</p>
        {(status.status === 'done' || status.status === 'rejected') && <button onClick={() => { setPlaced(null); setStatus(null); try { localStorage.removeItem(storeKey) } catch { /* ignore */ } }} className="mt-5 w-full rounded-xl bg-amber-600 py-3 font-bold text-white">{t('Yangi buyurtma')}</button>}
      </div>
    </div>
  )

  const kinds = ([['pickup', menu.online.pickup], ['delivery', menu.online.delivery], ['table', menu.online.tableOrders]] as const).filter(([, ok]) => ok).map(([k]) => k)
  return (
    <div className="min-h-screen bg-stone-50 pb-24 text-stone-900">
      <header className="sticky top-0 z-10 border-b bg-white/95 p-4 backdrop-blur">
        <h1 className="text-xl font-bold">{menu.company.name}</h1>
        {menu.online.note && <p className="text-sm text-stone-500">{menu.online.note}</p>}
        {!menu.online.enabled && <p className="mt-1 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{t('Hozir onlayn buyurtma qabul qilinmaydi — menyuni ko‘rishingiz mumkin.')}</p>}
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
          {menu.categories.map((c) => <button key={c.id} onClick={() => setCat(c.id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium ${cat === c.id ? 'bg-stone-900 text-white' : 'bg-stone-100'}`}>{tCatalogName(c.name)}</button>)}
        </div>
      </header>
      <main className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((p) => <button key={p.id} disabled={!p.available || !menu.online.enabled} onClick={() => setPicking(p)} className="flex gap-3 rounded-2xl bg-white p-3 text-left shadow-sm disabled:opacity-50">
          {p.imageUrl && <img src={p.imageUrl} alt="" className="size-20 shrink-0 rounded-xl object-cover" />}
          <div><div className="font-semibold">{tCatalogName(p.name)}</div><div className="mt-1 text-amber-700">{t('dan')} {fmt(Math.min(...p.sizes.map((s) => s.price)))} {t("so'm")}</div>{!p.available && <div className="text-xs font-bold uppercase text-red-600">{t('Tugadi')}</div>}</div>
        </button>)}
      </main>
      {count > 0 && <button onClick={() => setCheckout(true)} className="fixed inset-x-4 bottom-4 flex items-center justify-between rounded-2xl bg-amber-600 px-5 py-4 font-bold text-white shadow-lg">
        <span className="flex items-center gap-2"><ShoppingBag className="size-5" />{count}</span><span>{fmt(subtotal)} {t("so'm")}</span>
      </button>}

      {picking && <PickModal product={picking} mods={menu.modifiers} onClose={() => setPicking(null)} onAdd={(l) => { add(l); setPicking(null) }} />}

      {checkout && <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
        <div className="max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 sm:max-w-lg sm:rounded-3xl">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">{t('Buyurtma')}</h2><button onClick={() => setCheckout(false)} aria-label={t('Yopish')}><X className="size-6" /></button></div>
          <div className="space-y-2">{cart.map((l) => <div key={l.key} className="flex items-center gap-2 text-sm">
            <div className="min-w-0 flex-1"><div className="font-medium">{tCatalogName(l.name)} {l.sizeLabel}</div>{l.mods.length > 0 && <div className="text-xs text-stone-500">{l.mods.join(', ')}</div>}</div>
            <button onClick={() => change(l.key, -1)} className="grid size-8 place-items-center rounded-lg bg-stone-100" aria-label="-"><Minus className="size-4" /></button>
            <span className="w-5 text-center">{l.qty}</span>
            <button onClick={() => change(l.key, 1)} className="grid size-8 place-items-center rounded-lg bg-stone-100" aria-label="+"><Plus className="size-4" /></button>
            <span className="w-20 text-right">{fmt(l.price * l.qty)}</span>
          </div>)}</div>
          <div className="mt-4 flex gap-2">{kinds.map((k) => <button key={k} onClick={() => setKind(k)} className={`flex-1 rounded-xl border px-2 py-2 text-sm font-medium ${kind === k ? 'border-amber-600 bg-amber-50' : 'border-stone-200'}`}>{t(k === 'pickup' ? 'Olib ketish' : k === 'delivery' ? 'Yetkazib berish' : 'Stolga')}</button>)}</div>
          <div className="mt-3 space-y-2">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('Ismingiz')} className={input} />
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[^\d+]/g, '').slice(0, 16) })} inputMode="tel" placeholder="+998901234567" className={input} />
            {kind === 'delivery' && <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder={t('Manzil (ko‘cha, uy, mo‘ljal)')} className={input} />}
            {kind === 'table' && <select value={form.tableId} onChange={(e) => setForm({ ...form, tableId: Number(e.target.value) })} className={input}>
              <option value={0}>{t('Stolni tanlang')}</option>{menu.tables.map((tb) => <option key={tb.id} value={tb.id}>{tb.name}</option>)}</select>}
            <input value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} maxLength={300} placeholder={t('Izoh (ixtiyoriy)')} className={input} />
          </div>
          <div className="mt-4 space-y-1 text-sm">
            <div className="flex justify-between"><span>{t('Taomlar')}</span><span>{fmt(subtotal)}</span></div>
            {fee > 0 && <div className="flex justify-between"><span>{t('Yetkazib berish')}</span><span>{fmt(fee)}</span></div>}
            <div className="flex justify-between text-lg font-bold"><span>{t('Jami')}</span><span>{fmt(subtotal + fee)} {t("so'm")}</span></div>
            <p className="text-xs text-stone-500">{t('Aksiyalar buyurtma yuborilganda hisoblanadi. To‘lov qabul qilishda amalga oshiriladi.')}</p>
            {menu.online.minOrder > 0 && subtotal < menu.online.minOrder && <p className="text-xs text-red-600">{t('Minimal buyurtma')}: {fmt(menu.online.minOrder)}</p>}
          </div>
          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
          <button disabled={busy || !form.name.trim() || !/^\+?[0-9]{9,15}$/.test(form.phone) || (kind === 'delivery' && form.address.trim().length < 5) || (kind === 'table' && !form.tableId)}
            onClick={() => void submit()} className="mt-4 w-full rounded-xl bg-emerald-600 py-3 font-bold text-white disabled:bg-stone-300">{t('Buyurtma berish')}</button>
        </div>
      </div>}
    </div>
  )
}

function PickModal({ product, mods, onClose, onAdd }: { product: PProduct; mods: PMod[]; onClose: () => void; onAdd: (l: Line) => void }) {
  const [sizeIdx, setSizeIdx] = useState(Math.max(0, product.sizes.findIndex((s) => s.code === 'M')))
  const [milk, setMilk] = useState(DEFAULT_MILK)
  const [syrups, setSyrups] = useState<string[]>([])
  const [shot, setShot] = useState('')
  const [qty, setQty] = useState(1)
  const has = (g: string) => product.mods.includes(g)
  const group = (g: string) => mods.filter((m) => m.group === g)
  const modIds = [...(has('milk') ? [milk] : []), ...syrups, ...(shot ? [shot] : [])]
  const chosen = modIds.filter((id) => id !== DEFAULT_MILK).map((id) => mods.find((m) => m.id === id)).filter((m): m is PMod => Boolean(m))
  const size = product.sizes[sizeIdx]
  const price = size.price + chosen.reduce((s, m) => s + m.price, 0)
  const key = [product.id, size.code, ...chosen.map((m) => m.id).sort()].join('|')
  const pill = (on: boolean) => `rounded-xl border px-3 py-2 text-sm ${on ? 'border-amber-600 bg-amber-50 font-semibold' : 'border-stone-200'}`
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 sm:max-w-lg sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">{tCatalogName(product.name)}</h2><button onClick={onClose} aria-label={t('Yopish')}><X className="size-6" /></button></div>
        {product.sizes.length > 1 && <div className="mb-3 flex flex-wrap gap-2">{product.sizes.map((s, i) => <button key={s.code} onClick={() => setSizeIdx(i)} className={pill(i === sizeIdx)}>{s.label} {s.volume} · {fmt(s.price)}</button>)}</div>}
        {has('milk') && <div className="mb-3 flex flex-wrap gap-2">{group('milk').map((m) => <button key={m.id} onClick={() => setMilk(m.id)} className={pill(milk === m.id)}>{tCatalogName(m.name)}{m.price ? ` +${fmt(m.price)}` : ''}</button>)}</div>}
        {has('syrup') && <div className="mb-3 flex flex-wrap gap-2">{group('syrup').map((m) => <button key={m.id} onClick={() => setSyrups(syrups.includes(m.id) ? syrups.filter((x) => x !== m.id) : [...syrups, m.id])} className={pill(syrups.includes(m.id))}>{tCatalogName(m.name)} +{fmt(m.price)}</button>)}</div>}
        {has('shot') && <div className="mb-3 flex flex-wrap gap-2">{group('shot').map((m) => <button key={m.id} onClick={() => setShot(shot === m.id ? '' : m.id)} className={pill(shot === m.id)}>{tCatalogName(m.name)} +{fmt(m.price)}</button>)}</div>}
        <div className="mt-4 flex items-center gap-3">
          <button onClick={() => setQty(Math.max(1, qty - 1))} className="grid size-10 place-items-center rounded-xl bg-stone-100" aria-label="-"><Minus className="size-4" /></button>
          <span className="w-6 text-center text-lg font-bold">{qty}</span>
          <button onClick={() => setQty(Math.min(99, qty + 1))} className="grid size-10 place-items-center rounded-xl bg-stone-100" aria-label="+"><Plus className="size-4" /></button>
          <button onClick={() => onAdd({ key, productId: product.id, name: product.name, size: size.code, sizeLabel: size.label, modIds, mods: chosen.map((m) => tCatalogName(m.name)), qty, price })}
            className="ml-auto rounded-xl bg-amber-600 px-5 py-3 font-bold text-white">{t("Qo'shish")} · {fmt(price * qty)}</button>
        </div>
      </div>
    </div>
  )
}
