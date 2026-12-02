import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Trash2 } from 'lucide-react'
import { api } from './api'
import { fmt, som } from './data'
import { exportExcel } from './exportExcel'
import { t } from './i18n'

type Kind = 'cash' | 'card' | 'bank'
type Account = { id: number; name: string; kind: Kind; isDefault: boolean; openingBalance: number; active: boolean; balance: number; createdAt: number }
type Row = { at: number; accountId: number | null; amount: number; type: string; category: string; description: string; id?: number }
type Txns = { rows: Row[]; cashflow: { day: number; inflow: number; outflow: number; net: number }[] }
type PnlRow = { month: string; revenue: number; refunds: number; netRevenue: number; cogs: number; grossProfit: number; expenses: Record<string, number>; expensesTotal: number; salaries: number; writeoffs: number; otherIncome: number; otherExpense: number; netProfit: number }
type Pnl = { months: PnlRow[]; total: Omit<PnlRow, 'month'> }
type Tab = 'accounts' | 'txns' | 'cashflow' | 'pnl'

const KIND_LABEL: Record<Kind, string> = { cash: 'Naqd', card: 'Karta', bank: 'Bank' }
const TYPE_LABEL: Record<string, string> = {
  sales: 'Savdo', refund: 'Qaytarish', expense: 'Xarajat', supplier: 'Yetkazib beruvchi', salary: 'Oylik',
  transfer: "O'tkazma", income: 'Boshqa kirim', other_expense: 'Boshqa chiqim',
}
const input = 'rounded-lg border border-stone-200 px-2.5 py-2 outline-none focus:border-amber-500'
const btn = 'rounded-lg bg-stone-900 px-3 py-2 text-sm font-semibold text-white disabled:bg-stone-300'
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const money = (n: string) => Number(n.replace(/[^\d-]/g, '')) || 0

export default function Money() {
  const [tab, setTab] = useState<Tab>('accounts')
  const [accounts, setAccounts] = useState<Account[]>([])
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 29 * 86400000)))
  const [to, setTo] = useState(() => iso(new Date()))
  const [txns, setTxns] = useState<Txns | null>(null)
  const [pnl, setPnl] = useState<Pnl | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // forms
  const [tr, setTr] = useState({ fromId: 0, toId: 0, amount: '', description: '' })
  const [other, setOther] = useState({ accountId: 0, sign: 1, amount: '', category: '', description: '' })
  const [newAcc, setNewAcc] = useState({ name: '', kind: 'bank' as Kind, opening: '' })

  const loadAccounts = () => api<Account[]>('/api/finance/accounts').then((a) => {
    setAccounts(a)
    const first = a.find((x) => x.active)?.id ?? 0
    setTr((v) => (v.fromId ? v : { ...v, fromId: first, toId: a.find((x) => x.active && x.id !== first)?.id ?? 0 }))
    setOther((v) => (v.accountId ? v : { ...v, accountId: first }))
  })
  const loadRange = useCallback(() => {
    const q = `?date_from=${from}&date_to=${to}`
    return Promise.all([api<Txns>('/api/finance/txns' + q).then(setTxns), api<Pnl>('/api/finance/pnl' + q).then(setPnl)])
  }, [from, to])
  useEffect(() => { loadAccounts().catch((e) => setError((e as Error).message)) }, [])
  useEffect(() => { loadRange().catch((e) => setError((e as Error).message)) }, [loadRange])

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await fn(); await Promise.all([loadAccounts(), loadRange()]); return true }
    catch (e) { setError((e as Error).message); return false } finally { setBusy(false) }
  }
  const accName = (id: number | null) => accounts.find((a) => a.id === id)?.name ?? '—'
  const total = accounts.filter((a) => a.active).reduce((s, a) => s + a.balance, 0)
  const editOpening = (a: Account) => {
    const raw = window.prompt(t('Hisob ochilgan paytdagi qoldiq'), String(a.openingBalance))
    if (raw === null) return
    void run(() => api(`/api/finance/accounts/${a.id}`, { method: 'PUT', body: { name: a.name, kind: a.kind, openingBalance: money(raw), active: a.active } }))
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-semibold">{t('Moliya')}</h2>
          {tab !== 'accounts' && <><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />—<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} /></>}
        </div>
        <div className="mt-3 flex gap-1 overflow-x-auto">
          {([['accounts', 'Hisoblar'], ['txns', 'Tranzaksiyalar'], ['cashflow', 'Cash flow'], ['pnl', 'Foyda va zarar (P&L)']] as [Tab, string][]).map(([id, label]) =>
            <button key={id} onClick={() => setTab(id)} className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium ${tab === id ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700'}`}>{t(label)}</button>)}
        </div>
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      </section>

      {tab === 'accounts' && <>
        <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">{t('Hisoblar')}</h3><b>{t('Jami')}: {som(total)}</b></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{accounts.map((a) => <div key={a.id} className={`rounded-xl border p-3 ${a.active ? 'border-stone-200' : 'border-dashed opacity-50'}`}>
            <div className="flex items-center justify-between text-sm"><b>{a.name}</b><span className="rounded bg-stone-100 px-2 py-0.5 text-xs">{t(KIND_LABEL[a.kind])}{a.isDefault ? ' · ' + t('asosiy') : ''}</span></div>
            <div className={`mt-2 text-2xl font-bold ${a.balance < 0 ? 'text-red-600' : ''}`}>{som(a.balance)}</div>
            <button onClick={() => editOpening(a)} className="mt-1 text-xs text-stone-500 underline">{t('Boshlang‘ich qoldiq')}: {fmt(a.openingBalance)}</button>
          </div>)}</div>
          <p className="mt-3 text-xs text-stone-500">{t('Savdo, qaytarish, xarajat, yetkazib beruvchi to‘lovlari va oylik asosiy hisoblarga avtomatik tushadi: naqd → Kassa, karta → Karta terminali, Payme/Click va bank o‘tkazmasi → Bank.')}</p>
          <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => api('/api/finance/accounts', { body: { name: newAcc.name.trim(), kind: newAcc.kind, openingBalance: money(newAcc.opening) } })).then((ok) => ok && setNewAcc({ name: '', kind: 'bank', opening: '' })) }}>
            <input required value={newAcc.name} onChange={(e) => setNewAcc({ ...newAcc, name: e.target.value })} placeholder={t('Yangi hisob nomi')} className={input} />
            <select value={newAcc.kind} onChange={(e) => setNewAcc({ ...newAcc, kind: e.target.value as Kind })} className={input}>{(Object.keys(KIND_LABEL) as Kind[]).map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}</select>
            <input value={newAcc.opening} onChange={(e) => setNewAcc({ ...newAcc, opening: e.target.value })} placeholder={t('Boshlang‘ich qoldiq')} inputMode="numeric" className={`${input} w-40`} />
            <button className={btn}>{t("Qo'shish")}</button>
          </form>
        </section>

        <section className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
            <h3 className="mb-3 font-semibold">{t("Hisoblar orasida o'tkazma")}</h3>
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <select value={tr.fromId} onChange={(e) => setTr({ ...tr, fromId: Number(e.target.value) })} className={`${input} flex-1`}>{accounts.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                <ArrowRight className="size-4 shrink-0" />
                <select value={tr.toId} onChange={(e) => setTr({ ...tr, toId: Number(e.target.value) })} className={`${input} flex-1`}>{accounts.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
              </div>
              <input value={tr.amount} onChange={(e) => setTr({ ...tr, amount: e.target.value.replace(/\D/g, '') })} placeholder={t('Summa')} inputMode="numeric" className={`${input} w-full`} />
              <input value={tr.description} onChange={(e) => setTr({ ...tr, description: e.target.value })} placeholder={t('Izoh (masalan inkassatsiya)')} className={`${input} w-full`} />
              <button disabled={busy || !Number(tr.amount) || tr.fromId === tr.toId} onClick={() => void run(() => api('/api/finance/transfer', { body: { ...tr, amount: Number(tr.amount) } })).then((ok) => ok && setTr({ ...tr, amount: '', description: '' }))} className={btn}>{t("O'tkazish")}</button>
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
            <h3 className="mb-3 font-semibold">{t('Boshqa kirim yoki chiqim')}</h3>
            <div className="space-y-2 text-sm">
              <div className="flex gap-2">
                <select value={other.sign} onChange={(e) => setOther({ ...other, sign: Number(e.target.value) })} className={input}><option value={1}>{t('Kirim')}</option><option value={-1}>{t('Chiqim')}</option></select>
                <select value={other.accountId} onChange={(e) => setOther({ ...other, accountId: Number(e.target.value) })} className={`${input} flex-1`}>{accounts.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
              </div>
              <input value={other.amount} onChange={(e) => setOther({ ...other, amount: e.target.value.replace(/\D/g, '') })} placeholder={t('Summa')} inputMode="numeric" className={`${input} w-full`} />
              <input value={other.category} onChange={(e) => setOther({ ...other, category: e.target.value })} placeholder={t('Kategoriya (masalan Investitsiya, Bank foizi)')} className={`${input} w-full`} />
              <input value={other.description} onChange={(e) => setOther({ ...other, description: e.target.value })} placeholder={t('Izoh')} className={`${input} w-full`} />
              <button disabled={busy || !Number(other.amount) || !other.category.trim()} onClick={() => void run(() => api('/api/finance/txns', { body: { accountId: other.accountId, amount: other.sign * Number(other.amount), category: other.category.trim(), description: other.description.trim() } })).then((ok) => ok && setOther({ ...other, amount: '', description: '' }))} className={btn}>{t('Saqlash')}</button>
            </div>
          </div>
        </section>
      </>}

      {tab === 'txns' && txns && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="mb-3 flex justify-end"><button className="rounded-lg border px-3 py-2 text-sm" onClick={() => exportExcel('coffeepos-tranzaksiyalar', ['Sana', 'Hisob', 'Turi', 'Kategoriya', 'Izoh', 'Summa'], txns.rows.map((r) => [new Date(r.at).toLocaleString(), accName(r.accountId), t(TYPE_LABEL[r.type] ?? r.type), r.category, r.description, r.amount]))}>{t('Excelga eksport')}</button></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
          <thead><tr className="text-left text-stone-500"><th className="p-2">{t('Sana')}</th><th className="p-2">{t('Hisob')}</th><th className="p-2">{t('Turi')}</th><th className="p-2">{t('Kategoriya')}</th><th className="p-2 text-right">{t('Summa')}</th><th /></tr></thead>
          <tbody>{txns.rows.map((r, i) => <tr key={i} className="border-t">
            <td className="p-2 text-stone-500">{r.type === 'sales' ? new Date(r.at).toLocaleDateString() : new Date(r.at).toLocaleString()}</td>
            <td className="p-2">{accName(r.accountId)}</td><td className="p-2">{t(TYPE_LABEL[r.type] ?? r.type)}</td>
            <td className="p-2">{t(r.category)}{r.description && <span className="block text-xs text-stone-500">{r.description}</span>}</td>
            <td className={`p-2 text-right font-semibold tabular-nums ${r.amount < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{r.amount > 0 ? '+' : ''}{fmt(r.amount)}</td>
            <td className="p-2 text-right">{r.id && <button aria-label={t("O'chirish")} onClick={() => window.confirm(t('O‘chirilsinmi?')) && void run(() => api(`/api/finance/txns/${r.id}`, { method: 'DELETE' }))} className="text-stone-400 hover:text-red-600"><Trash2 className="size-4" /></button>}</td>
          </tr>)}</tbody>
        </table>{txns.rows.length === 0 && <p className="p-5 text-center text-sm text-stone-500">{t('Tanlangan davrda harakat yo‘q.')}</p>}</div>
      </section>}

      {tab === 'cashflow' && txns && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm">
          <thead><tr className="text-left text-stone-500"><th className="p-2">{t('Sana')}</th><th className="p-2 text-right">{t('Kirim')}</th><th className="p-2 text-right">{t('Chiqim')}</th><th className="p-2 text-right">{t('Sof oqim')}</th></tr></thead>
          <tbody>{[...txns.cashflow].reverse().map((d) => <tr key={d.day} className="border-t tabular-nums">
            <td className="p-2">{new Date(d.day).toLocaleDateString()}</td><td className="p-2 text-right text-emerald-700">{fmt(d.inflow)}</td>
            <td className="p-2 text-right text-red-700">{fmt(d.outflow)}</td><td className={`p-2 text-right font-semibold ${d.net < 0 ? 'text-red-700' : ''}`}>{fmt(d.net)}</td>
          </tr>)}</tbody>
          <tfoot><tr className="border-t-2 font-bold tabular-nums"><td className="p-2">{t('Jami')}</td>
            <td className="p-2 text-right">{fmt(txns.cashflow.reduce((s, d) => s + d.inflow, 0))}</td><td className="p-2 text-right">{fmt(txns.cashflow.reduce((s, d) => s + d.outflow, 0))}</td>
            <td className="p-2 text-right">{fmt(txns.cashflow.reduce((s, d) => s + d.net, 0))}</td></tr></tfoot>
        </table></div>
        <p className="mt-2 text-xs text-stone-500">{t('Hisoblar orasidagi o‘tkazmalar cash flow’ga kirmaydi.')}</p>
      </section>}

      {tab === 'pnl' && pnl && <section className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm tabular-nums">
          <thead><tr className="text-left text-stone-500"><th className="p-2" />{pnl.months.map((m) => <th key={m.month} className="p-2 text-right">{m.month}</th>)}<th className="p-2 text-right">{t('Jami')}</th></tr></thead>
          <tbody>
            {([['revenue', 'Tushum'], ['refunds', 'Qaytarishlar', -1], ['netRevenue', 'Sof tushum', 0, true], ['cogs', 'Tannarx', -1], ['grossProfit', 'Yalpi foyda', 0, true]] as [keyof PnlRow, string, number?, boolean?][]).map(([key, label, sign, bold]) =>
              <tr key={key} className={`border-t ${bold ? 'font-bold' : ''}`}><td className="p-2">{t(label)}</td>{pnl.months.map((m) => <td key={m.month} className="p-2 text-right">{sign === -1 ? '−' : ''}{fmt(m[key] as number)}</td>)}<td className="p-2 text-right">{sign === -1 ? '−' : ''}{fmt(pnl.total[key as keyof Pnl['total']] as number)}</td></tr>)}
            {Object.keys(pnl.total.expenses).map((cat) => <tr key={cat} className="border-t text-stone-600"><td className="p-2 pl-5">{t(cat)}</td>{pnl.months.map((m) => <td key={m.month} className="p-2 text-right">−{fmt(m.expenses[cat] ?? 0)}</td>)}<td className="p-2 text-right">−{fmt(pnl.total.expenses[cat])}</td></tr>)}
            {([['salaries', 'Oylik', -1], ['writeoffs', 'Hisobdan chiqarish', -1], ['otherIncome', 'Boshqa kirim', 1], ['otherExpense', 'Boshqa chiqim', -1]] as [keyof PnlRow, string, number][]).map(([key, label, sign]) =>
              <tr key={key} className="border-t"><td className="p-2">{t(label)}</td>{pnl.months.map((m) => <td key={m.month} className="p-2 text-right">{sign === -1 ? '−' : '+'}{fmt(m[key] as number)}</td>)}<td className="p-2 text-right">{sign === -1 ? '−' : '+'}{fmt(pnl.total[key as keyof Pnl['total']] as number)}</td></tr>)}
            <tr className="border-t-2 text-base font-bold"><td className="p-2">{t('Sof foyda')}</td>{pnl.months.map((m) => <td key={m.month} className={`p-2 text-right ${m.netProfit < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{fmt(m.netProfit)}</td>)}<td className={`p-2 text-right ${pnl.total.netProfit < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{fmt(pnl.total.netProfit)}</td></tr>
          </tbody>
        </table></div>
        <p className="mt-2 text-xs text-stone-500">{t('Tannarx texkarta bo‘yicha; hisobdan chiqarish joriy tannarx bilan baholanadi. Yetkazib beruvchiga to‘lov xarajat emas — u tannarx orqali hisobga olinadi.')}</p>
      </section>}
    </div>
  )
}
