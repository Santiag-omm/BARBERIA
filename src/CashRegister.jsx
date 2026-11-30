import { useEffect, useState } from 'react'
import { cashPeriod } from './cash.js'
import { supabase } from './supabase'

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const labels = { day: 'Diario', week: 'Semanal', month: 'Mensual' }
const dateLabel = (date) => new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))
const nowIso = () => new Date().toISOString()
const errorMessage = (error) => ['PGRST202', 'PGRST205', '42P01', '42883'].includes(error.code)
  ? 'Falta instalar el cierre de caja. Ejecuta supabase/migrations/20261129_cash_closures.sql en Supabase SQL Editor.'
  : `No fue posible acceder a caja: ${error.message}`

export default function CashRegister({ today }) {
  const [type, setType] = useState('day')
  const [date, setDate] = useState(today)
  const period = cashPeriod(date, type)
  return <section>
    <p className="text-xs font-bold uppercase tracking-[.2em] text-[#c9a84c]">Administración</p>
    <h1 className="mt-2 font-serif text-3xl">Cierre de caja</h1>
    <p className="mt-2 text-sm text-[#a0a0a0]">Las citas completadas cuentan como ingresos en efectivo según la fecha de la cita. Los cierres son fotografías independientes y no bloquean cambios posteriores.</p>
    <div className="mt-6 flex flex-wrap items-end gap-4">
      <label className="form-label">Periodo<select value={type} onChange={(event) => setType(event.target.value)} className="dark-input">{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="form-label">Fecha<input type="date" required value={date} onChange={(event) => { if (event.target.value) setDate(event.target.value) }} className="dark-input" /></label>
    </div>
    <p className="mt-4 text-sm text-[#c9a84c]">{dateLabel(period.start)}{period.start !== period.end && ` — ${dateLabel(period.end)}`}</p>
    <CashPeriod key={`${type}-${period.start}`} type={type} period={period} selectedDate={date} />
  </section>
}

function CashPeriod({ type, period, selectedDate }) {
  const [summary, setSummary] = useState(null)
  const [closures, setClosures] = useState([])
  const [expenses, setExpenses] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [opening, setOpening] = useState('')
  const [counted, setCounted] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      const [totalsResult, closuresResult, expensesResult] = await Promise.all([
        supabase.rpc('cash_summary', { period_start: period.start, period_end: period.end }).single(),
        supabase.from('cash_closures').select('*').eq('period_type', type).eq('period_start', period.start).eq('period_end', period.end).order('created_at', { ascending: false }),
        supabase.from('cash_expenses').select('id,expense_date,description,amount,cancelled_at').gte('expense_date', period.start).lte('expense_date', period.end).order('expense_date', { ascending: false }),
      ])
      if (!active) return
      const loadError = totalsResult.error || closuresResult.error || expensesResult.error
      if (loadError) { setError(errorMessage(loadError)); setSummary(null) }
      else { setSummary(totalsResult.data); setClosures(closuresResult.data); setExpenses(expensesResult.data); setError('') }
      setLoading(false)
    }
    load()
    return () => { active = false }
  }, [type, period.start, period.end, revision])

  const addExpense = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const description = String(values.get('description')).trim()
    if (!description) { setError('Escribe una descripción para el gasto.'); return }
    setBusy(true); setError('')
    const { error: saveError } = await supabase.from('cash_expenses').insert({ expense_date: values.get('expense_date'), description, amount: values.get('amount') })
    setBusy(false)
    if (saveError) { setError(errorMessage(saveError)); return }
    form.reset()
    setLoading(true)
    setRevision((value) => value + 1)
  }
  const cancelExpense = async (id) => {
    if (!window.confirm('¿Anular este gasto? Los cierres guardados anteriormente no cambiarán.')) return
    setBusy(true); setError('')
    const { error: saveError } = await supabase.from('cash_expenses').update({ cancelled_at: nowIso() }).eq('id', id).is('cancelled_at', null).select('id').single()
    setBusy(false)
    if (saveError) { setError(errorMessage(saveError)); return }
    setLoading(true)
    setRevision((value) => value + 1)
  }
  const closeCash = async (event) => {
    event.preventDefault()
    if (!window.confirm('Se guardará una fotografía de este periodo. Los cambios posteriores no modificarán este cierre. ¿Continuar?')) return
    setBusy(true); setError('')
    const { error: saveError } = await supabase.rpc('save_cash_closure', { selected_type: type, selected_start: period.start, selected_end: period.end, opening, counted })
    setBusy(false)
    if (saveError) { setError(errorMessage(saveError)); return }
    setOpening(''); setCounted('')
    setLoading(true)
    setRevision((value) => value + 1)
    window.alert('Cierre guardado correctamente.')
  }

  const expected = summary && opening !== '' ? Number(opening) + Number(summary.income) - Number(summary.expenses) : null
  const difference = expected !== null && counted !== '' ? Number(counted) - expected : null

  return <>
    {error && <p role="alert" className="mt-5 border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-300">{error}</p>}
    {loading ? <p className="mt-5 text-sm text-[#a0a0a0]">Cargando caja...</p> : summary && <>
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[['Citas completadas', summary.appointment_count], ['Ingresos en efectivo', money.format(summary.income)], ['Gastos en efectivo', money.format(summary.expenses)]].map(([label, value]) => <div key={label} className="stat-card"><p className="text-sm text-[#a0a0a0]">{label}</p><strong className="mt-2 block font-serif text-2xl">{value}</strong></div>)}
      </div>
      <form key={selectedDate} onSubmit={addExpense} className="mt-6 rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
        <h2 className="font-serif text-2xl">Registrar gasto en efectivo</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <label className="form-label">Fecha<input name="expense_date" type="date" min={period.start} max={period.end} defaultValue={selectedDate} required className="dark-input" /></label>
          <label className="form-label">Descripción<input name="description" maxLength="200" required className="dark-input" /></label>
          <label className="form-label">Importe (MXN)<input name="amount" type="number" min="0.01" max="99999999.99" step="0.01" required className="dark-input" /></label>
        </div>
        <button disabled={busy} className="gold-button mt-5 disabled:opacity-50">Registrar gasto</button>
      </form>
      <div className="mt-6 rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
        <h2 className="font-serif text-2xl">Gastos del periodo</h2>
        {expenses.length === 0 ? <p className="mt-4 text-sm text-[#a0a0a0]">No hay gastos registrados.</p> : <div className="mt-4 divide-y divide-[#c9a84c]/10">{expenses.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><div><strong>{item.description}</strong><p className="mt-1 text-[#a0a0a0]">{dateLabel(item.expense_date)} · {money.format(item.amount)}{item.cancelled_at && ' · Anulado'}</p></div>{!item.cancelled_at && <button type="button" disabled={busy} onClick={() => cancelExpense(item.id)} className="plain-button disabled:opacity-50">Anular gasto</button>}</div>)}</div>}
      </div>
      <form onSubmit={closeCash} className="mt-6 rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
        <h2 className="font-serif text-2xl">Guardar cierre</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="form-label">Fondo inicial (MXN)<input type="number" min="0" max="99999999.99" step="0.01" value={opening} onChange={(event) => setOpening(event.target.value)} required className="dark-input" /></label>
          <label className="form-label">Efectivo contado (MXN)<input type="number" min="0" max="99999999.99" step="0.01" value={counted} onChange={(event) => setCounted(event.target.value)} required className="dark-input" /></label>
        </div>
        <p className="mt-4 text-sm">Efectivo esperado: <strong>{expected === null ? '—' : money.format(expected)}</strong></p>
        <p className="mt-2 text-sm">Diferencia: <strong>{difference === null ? '—' : money.format(difference)}</strong></p>
        <button disabled={busy} className="gold-button mt-5 disabled:opacity-50">Guardar cierre</button>
      </form>
      <div className="mt-6 rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
        <h2 className="font-serif text-2xl">Cierres guardados</h2>
        {closures.length === 0 ? <p className="mt-4 text-sm text-[#a0a0a0]">No hay cierres guardados para este periodo.</p> : <div className="mt-4 grid gap-3">{closures.map((item) => <div key={item.id} className="border border-[#c9a84c]/15 p-4 text-sm">
          <p className="text-[#c9a84c]">{new Date(item.created_at).toLocaleString('es-MX')}</p>
          <p className="mt-2">Citas: {item.appointment_count} · Ingresos: {money.format(item.income)} · Gastos: {money.format(item.expenses)}</p>
          <p className="mt-2">Fondo: {money.format(item.opening_cash)} · Esperado: {money.format(item.expected_cash)} · Contado: {money.format(item.counted_cash)} · Diferencia: {money.format(item.difference)}</p>
        </div>)}</div>}
      </div>
    </>}
  </>
}
