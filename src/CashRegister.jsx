import { useEffect, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Plus, Scissors, Trash2, Users, Wallet } from 'lucide-react'
import { buildCashReport, cashPeriod, shiftPeriodDate } from './cash'
import { supabase } from './supabase'

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 })
const periodLabels = { day: 'Día', week: 'Semana', month: 'Mes' }
const formatDate = (date) => new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))
const formatMonth = (date) => new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))
const isMissingTableError = (error) => Boolean(error && ['PGRST202', 'PGRST205', '42P01', '42883'].includes(error.code))

const EXPENSES_STORAGE_KEY = 'barbershop-cash-expenses'
const CLOSURES_STORAGE_KEY = 'barbershop-cash-closures'
const makeId = () => `${Date.now()}`
const nowIso = () => new Date().toISOString()

const readLocalList = (key) => {
  try {
    const raw = window.localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const writeLocalList = (key, items) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(items))
  } catch {
    // Ignore storage quota errors
  }
}

export default function CashRegister({ appointments, today }) {
  const [type, setType] = useState('day')
  const [date, setDate] = useState(today)
  const [expenses, setExpenses] = useState([])
  const [closures, setClosures] = useState([])
  const [useLocalFallback, setUseLocalFallback] = useState(!supabase)
  const [expenseDesc, setExpenseDesc] = useState('')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseDate, setExpenseDate] = useState(today)
  const [openingCash, setOpeningCash] = useState('0')
  const [countedCash, setCountedCash] = useState('')
  const [busy, setBusy] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)

  const period = cashPeriod(date, type)
  const report = buildCashReport(appointments, period)
  const effectiveExpenseDate =
    expenseDate >= period.start && expenseDate <= period.end
      ? expenseDate
      : date >= period.start && date <= period.end
        ? date
        : period.start

  useEffect(() => {
    let active = true
    async function loadCashRecords() {
      if (!supabase || useLocalFallback) {
        if (!active) return
        const allExpenses = readLocalList(EXPENSES_STORAGE_KEY)
        const allClosures = readLocalList(CLOSURES_STORAGE_KEY)
        setExpenses(
          allExpenses
            .filter((item) => item.expense_date >= period.start && item.expense_date <= period.end)
            .sort((a, b) => b.expense_date.localeCompare(a.expense_date))
        )
        setClosures(
          allClosures
            .filter((item) => item.period_type === type && item.period_start === period.start && item.period_end === period.end)
            .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        )
        return
      }

      const [expensesRes, closuresRes] = await Promise.all([
        supabase
          .from('cash_expenses')
          .select('id,expense_date,description,amount,cancelled_at')
          .gte('expense_date', period.start)
          .lte('expense_date', period.end)
          .order('expense_date', { ascending: false }),
        supabase
          .from('cash_closures')
          .select('*')
          .eq('period_type', type)
          .eq('period_start', period.start)
          .eq('period_end', period.end)
          .order('created_at', { ascending: false }),
      ])

      if (!active) return
      const err = expensesRes.error || closuresRes.error
      if (err) {
        if (isMissingTableError(err)) {
          setUseLocalFallback(true)
          return
        }
        console.error('Error al cargar registros de caja:', err)
        return
      }
      setExpenses(expensesRes.data || [])
      setClosures(closuresRes.data || [])
    }
    loadCashRecords()
    return () => { active = false }
  }, [type, period.start, period.end, useLocalFallback, reloadTick])

  const activeExpenses = expenses.filter((item) => !item.cancelled_at)
  const totalExpenses = activeExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const netBalance = report.income - totalExpenses
  const parsedOpening = Number(openingCash) || 0
  const expectedCash = parsedOpening + report.income - totalExpenses
  const hasCounted = countedCash !== '' && !Number.isNaN(Number(countedCash))
  const difference = hasCounted ? Number(countedCash) - expectedCash : null

  const handleAddExpense = async (event) => {
    event.preventDefault()
    const cleanDesc = expenseDesc.trim()
    const numAmount = Number(expenseAmount)
    if (!cleanDesc || !Number.isFinite(numAmount) || numAmount <= 0) return

    setBusy(true)
    if (!supabase || useLocalFallback) {
      const nextItem = {
        id: makeId(),
        expense_date: effectiveExpenseDate,
        description: cleanDesc,
        amount: Math.round(numAmount * 100) / 100,
        cancelled_at: null,
      }
      writeLocalList(EXPENSES_STORAGE_KEY, [nextItem, ...readLocalList(EXPENSES_STORAGE_KEY)])
      setExpenseDesc('')
      setExpenseAmount('')
      setBusy(false)
      setReloadTick((v) => v + 1)
      return
    }

    const { error } = await supabase.from('cash_expenses').insert({
      expense_date: effectiveExpenseDate,
      description: cleanDesc,
      amount: Math.round(numAmount * 100) / 100,
    })
    setBusy(false)
    if (error) {
      if (isMissingTableError(error)) {
        setUseLocalFallback(true)
        const nextItem = {
          id: makeId(),
          expense_date: effectiveExpenseDate,
          description: cleanDesc,
          amount: Math.round(numAmount * 100) / 100,
          cancelled_at: null,
        }
        writeLocalList(EXPENSES_STORAGE_KEY, [nextItem, ...readLocalList(EXPENSES_STORAGE_KEY)])
        setExpenseDesc('')
        setExpenseAmount('')
        setReloadTick((v) => v + 1)
        return
      }
      window.alert(`No fue posible registrar el gasto. ${error.message}`)
      return
    }
    setExpenseDesc('')
    setExpenseAmount('')
    setReloadTick((v) => v + 1)
  }

  const handleCancelExpense = async (id) => {
    if (!window.confirm('¿Anular este gasto del corte?')) return
    setBusy(true)
    const cancelledIso = nowIso()

    if (!supabase || useLocalFallback) {
      const updated = readLocalList(EXPENSES_STORAGE_KEY).map((item) =>
        item.id === id ? { ...item, cancelled_at: cancelledIso } : item
      )
      writeLocalList(EXPENSES_STORAGE_KEY, updated)
      setBusy(false)
      setReloadTick((v) => v + 1)
      return
    }

    const { error } = await supabase
      .from('cash_expenses')
      .update({ cancelled_at: cancelledIso })
      .eq('id', id)
      .is('cancelled_at', null)
    setBusy(false)
    if (error) {
      window.alert(`No fue posible anular el gasto. ${error.message}`)
      return
    }
    setReloadTick((v) => v + 1)
  }

  const handleSaveClosure = async (event) => {
    event.preventDefault()
    const cleanOpening = Math.round((Number(openingCash) || 0) * 100) / 100
    const cleanCounted = Math.round((hasCounted ? Number(countedCash) : expectedCash) * 100) / 100
    if (cleanOpening < 0 || cleanCounted < 0) return

    setBusy(true)
    const localSnapshot = {
      id: makeId(),
      period_type: type,
      period_start: period.start,
      period_end: period.end,
      appointment_count: report.completed.length,
      income: report.income,
      expenses: totalExpenses,
      opening_cash: cleanOpening,
      counted_cash: cleanCounted,
      expected_cash: cleanOpening + report.income - totalExpenses,
      difference: cleanCounted - (cleanOpening + report.income - totalExpenses),
      created_at: nowIso(),
    }

    if (!supabase || useLocalFallback) {
      writeLocalList(CLOSURES_STORAGE_KEY, [localSnapshot, ...readLocalList(CLOSURES_STORAGE_KEY)])
      setCountedCash('')
      setBusy(false)
      setReloadTick((v) => v + 1)
      window.alert('Corte de caja guardado correctamente.')
      return
    }

    const { error } = await supabase.rpc('save_cash_closure', {
      selected_type: type,
      selected_start: period.start,
      selected_end: period.end,
      opening: cleanOpening,
      counted: cleanCounted,
    })
    setBusy(false)
    if (error) {
      if (isMissingTableError(error)) {
        setUseLocalFallback(true)
        writeLocalList(CLOSURES_STORAGE_KEY, [localSnapshot, ...readLocalList(CLOSURES_STORAGE_KEY)])
        setCountedCash('')
        setReloadTick((v) => v + 1)
        window.alert('Corte de caja guardado en este dispositivo.')
        return
      }
      window.alert(`No fue posible guardar el corte. ${error.message}`)
      return
    }
    setCountedCash('')
    setReloadTick((v) => v + 1)
    window.alert('Corte de caja guardado correctamente.')
  }

  const periodDescription =
    type === 'day'
      ? formatDate(period.start)
      : type === 'month'
        ? formatMonth(period.start)
        : `${formatDate(period.start)} — ${formatDate(period.end)}`

  return (
    <section>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#c9a84c]">Administración</p>
          <h1 className="mt-2 font-serif text-3xl">Corte de caja</h1>
          <p className="mt-1 text-sm text-[#a0a0a0]">Resumen detallado de servicios completados, gastos y arqueo de efectivo.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(periodLabels).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setType(key)}
              className={`filter ${type === key ? 'active' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Barra de navegación de fecha / periodo */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded border border-[#c9a84c]/20 bg-[#1a1916] p-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setDate((current) => shiftPeriodDate(current, type, -1))}
            className="calendar-nav"
            title="Periodo anterior"
          >
            <ChevronLeft size={17} />
          </button>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#a0a0a0]">Periodo seleccionado ({periodLabels[type]})</p>
            <strong className="font-serif text-xl capitalize text-[#f5f5f5]">{periodDescription}</strong>
          </div>
          <button
            type="button"
            onClick={() => setDate((current) => shiftPeriodDate(current, type, 1))}
            className="calendar-nav"
            title="Periodo siguiente"
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            aria-label="Seleccionar fecha de corte"
            className="border border-[#c9a84c]/25 bg-[#0f0e0c] px-3 py-2 text-xs text-[#f5f5f5] outline-none focus:border-[#c9a84c]"
          />
          {date !== today && (
            <button
              type="button"
              onClick={() => setDate(today)}
              className="border border-[#c9a84c]/25 px-3 py-2 text-xs font-medium text-[#c9a84c] transition hover:border-[#c9a84c] hover:bg-[#c9a84c]/10"
            >
              Ir a hoy
            </button>
          )}
        </div>
      </div>

      {/* Tarjetas de resumen principal */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="stat-card">
          <Scissors className="text-[#c9a84c]" size={19} />
          <p className="mt-4 text-xs uppercase tracking-wider text-[#a0a0a0]">Ingresos completados</p>
          <strong className="mt-1 block font-serif text-3xl text-[#75b88b]">{money.format(report.income)}</strong>
          <span className="mt-1 block text-xs text-[#a0a0a0]">{report.completed.length} {report.completed.length === 1 ? 'cita completada' : 'citas completadas'}</span>
        </div>
        <div className="stat-card">
          <Wallet className="text-[#c9a84c]" size={19} />
          <p className="mt-4 text-xs uppercase tracking-wider text-[#a0a0a0]">Gastos / salidas</p>
          <strong className="mt-1 block font-serif text-3xl text-[#e77b71]">{money.format(totalExpenses)}</strong>
          <span className="mt-1 block text-xs text-[#a0a0a0]">{activeExpenses.length} {activeExpenses.length === 1 ? 'gasto activo' : 'gastos activos'}</span>
        </div>
        <div className="stat-card">
          <Check className="text-[#c9a84c]" size={19} />
          <p className="mt-4 text-xs uppercase tracking-wider text-[#a0a0a0]">Neto del periodo</p>
          <strong className="mt-1 block font-serif text-3xl text-[#c9a84c]">{money.format(netBalance)}</strong>
          <span className="mt-1 block text-xs text-[#a0a0a0]">Ingresos menos gastos</span>
        </div>
        <div className="stat-card">
          <Users className="text-[#c9a84c]" size={19} />
          <p className="mt-4 text-xs uppercase tracking-wider text-[#a0a0a0]">Por cobrar (agenda)</p>
          <strong className="mt-1 block font-serif text-3xl">{money.format(report.pendingAmount)}</strong>
          <span className="mt-1 block text-xs text-[#a0a0a0]">{report.pendingOrConfirmed.length} pendientes / confirmadas</span>
        </div>
      </div>

      {report.pendingOrConfirmed.length > 0 && (
        <p className="mt-4 rounded border border-[#c9a84c]/25 bg-[#c9a84c]/10 px-4 py-3 text-xs text-[#dfb95d]">
          Hay {report.pendingOrConfirmed.length} {report.pendingOrConfirmed.length === 1 ? 'cita agendada' : 'citas agendadas'} en este periodo aún sin marcar como <strong>completada</strong> en la pestaña Citas ({money.format(report.pendingAmount)}).
        </p>
      )}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        {/* Columna izquierda: Desgloses detallados */}
        <div className="grid gap-6">
          <div className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
            <h2 className="font-serif text-2xl">Desglose por barbero</h2>
            <p className="mt-1 text-xs text-[#a0a0a0]">Servicios completados e ingresos generados por integrante.</p>
            {report.byBarber.length === 0 ? (
              <p className="mt-4 text-sm text-[#a0a0a0]">Sin servicios completados en este periodo.</p>
            ) : (
              <div className="mt-4 divide-y divide-[#c9a84c]/10">
                {report.byBarber.map((barber) => (
                  <div key={barber.name} className="flex items-center justify-between gap-4 py-3 text-sm">
                    <div>
                      <strong>{barber.name}</strong>
                      <p className="mt-0.5 text-xs text-[#a0a0a0]">
                        {barber.count} {barber.count === 1 ? 'corte completado' : 'cortes completados'}
                      </p>
                    </div>
                    <strong className="text-base text-[#c9a84c]">{money.format(barber.total)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
            <h2 className="font-serif text-2xl">Desglose por servicio</h2>
            <p className="mt-1 text-xs text-[#a0a0a0]">Cantidad realizada por tipo de servicio.</p>
            {report.byService.length === 0 ? (
              <p className="mt-4 text-sm text-[#a0a0a0]">Sin servicios registrados en este periodo.</p>
            ) : (
              <div className="mt-4 divide-y divide-[#c9a84c]/10">
                {report.byService.map((svc) => (
                  <div key={svc.name} className="flex items-center justify-between gap-4 py-3 text-sm">
                    <div>
                      <strong>{svc.name}</strong>
                      <p className="mt-0.5 text-xs text-[#a0a0a0]">Cantidad: {svc.count}</p>
                    </div>
                    <strong className="text-[#f5f5f5]">{money.format(svc.total)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-serif text-2xl">Detalle de citas cobradas</h2>
              <span className="text-xs text-[#a0a0a0]">{report.completed.length} registros</span>
            </div>
            {report.completed.length === 0 ? (
              <p className="mt-4 text-sm text-[#a0a0a0]">No hay citas completadas en este periodo.</p>
            ) : (
              <div className="mt-4 max-h-80 divide-y divide-[#c9a84c]/10 overflow-y-auto pr-1">
                {report.completed.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                    <div>
                      <strong>{item.client}</strong>
                      <p className="mt-0.5 text-xs text-[#a0a0a0]">
                        {item.service} · {item.barber} · {type !== 'day' ? `${formatDate(item.date)} · ` : ''}{item.time}
                      </p>
                    </div>
                    <strong className="shrink-0 text-[#75b88b]">{money.format(item.price)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Columna derecha: Cuadre de efectivo, gastos e historial */}
        <div className="grid gap-6">
          <form onSubmit={handleSaveClosure} className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
            <h2 className="font-serif text-2xl">Cuadre de efectivo</h2>
            <p className="mt-1 text-xs text-[#a0a0a0]">Calcula el efectivo esperado en caja y guarda el corte del periodo.</p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="form-label">
                Fondo inicial en caja (MXN)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value)}
                  className="dark-input"
                />
              </label>
              <label className="form-label">
                Efectivo contado físico (MXN)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder={String(expectedCash)}
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                  className="dark-input"
                />
              </label>
            </div>

            <div className="mt-5 divide-y divide-[#c9a84c]/15 rounded border border-[#c9a84c]/20 bg-[#0f0e0c]/50 px-4 text-sm">
              <div className="flex justify-between py-2.5">
                <span className="text-[#a0a0a0]">+ Fondo inicial</span>
                <span>{money.format(parsedOpening)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-[#a0a0a0]">+ Ingresos completados</span>
                <span className="text-[#75b88b]">{money.format(report.income)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-[#a0a0a0]">- Gastos en efectivo</span>
                <span className="text-[#e77b71]">{money.format(totalExpenses)}</span>
              </div>
              <div className="flex justify-between py-3 font-semibold">
                <span>Efectivo esperado en caja</span>
                <strong className="text-base text-[#c9a84c]">{money.format(expectedCash)}</strong>
              </div>
              {difference !== null && (
                <div className="flex justify-between py-3">
                  <span className="text-[#a0a0a0]">Diferencia (contado - esperado)</span>
                  <strong className={difference === 0 ? 'text-[#75b88b]' : difference > 0 ? 'text-[#7db6e6]' : 'text-[#e77b71]'}>
                    {difference > 0 ? `+${money.format(difference)} (Sobrante)` : difference < 0 ? `${money.format(difference)} (Faltante)` : `${money.format(0)} (Exacto)`}
                  </strong>
                </div>
              )}
            </div>

            <button disabled={busy} className="gold-button mt-5 w-full disabled:opacity-50">
              Guardar corte de caja <Check size={16} />
            </button>
          </form>

          <div className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
            <h2 className="font-serif text-2xl">Gastos / salidas de caja</h2>
            <p className="mt-1 text-xs text-[#a0a0a0]">Registra insumos, pagos o retiros en efectivo del periodo.</p>

            <form onSubmit={handleAddExpense} className="mt-4 grid gap-3 sm:grid-cols-3">
              <label className="form-label sm:col-span-2">
                Concepto
                <input
                  value={expenseDesc}
                  onChange={(e) => setExpenseDesc(e.target.value)}
                  placeholder="Ej. Navajas, productos, cambio..."
                  maxLength={200}
                  required
                  className="dark-input"
                />
              </label>
              <label className="form-label">
                Monto (MXN)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder="0"
                  required
                  className="dark-input"
                />
              </label>
              {type !== 'day' && (
                <label className="form-label sm:col-span-3">
                  Fecha del gasto
                  <input
                    type="date"
                    min={period.start}
                    max={period.end}
                    value={effectiveExpenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    required
                    className="dark-input"
                  />
                </label>
              )}
              <div className="sm:col-span-3">
                <button
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 border border-[#c9a84c]/35 bg-[#c9a84c]/10 px-3.5 py-2 text-xs font-semibold text-[#c9a84c] transition hover:border-[#c9a84c] hover:bg-[#c9a84c] hover:text-[#0f0e0c] disabled:opacity-50"
                >
                  <Plus size={15} /> Registrar gasto
                </button>
              </div>
            </form>

            <div className="mt-4 divide-y divide-[#c9a84c]/10">
              {expenses.length === 0 ? (
                <p className="py-3 text-sm text-[#a0a0a0]">Sin gastos registrados en este periodo.</p>
              ) : (
                expenses.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div className={item.cancelled_at ? 'line-through opacity-50' : ''}>
                      <strong>{item.description}</strong>
                      <p className="mt-0.5 text-xs text-[#a0a0a0]">
                        {formatDate(item.expense_date)} · {money.format(item.amount)}
                        {item.cancelled_at ? ' · Anulado' : ''}
                      </p>
                    </div>
                    {!item.cancelled_at && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCancelExpense(item.id)}
                        className="icon-button danger shrink-0"
                        title="Anular gasto"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
            <h2 className="font-serif text-2xl">Cortes guardados</h2>
            <p className="mt-1 text-xs text-[#a0a0a0]">Historial de arqueos guardados para este periodo.</p>
            {closures.length === 0 ? (
              <p className="mt-4 text-sm text-[#a0a0a0]">Aún no hay cortes guardados para este periodo.</p>
            ) : (
              <div className="mt-4 grid gap-3">
                {closures.map((item) => (
                  <div key={item.id} className="rounded border border-[#c9a84c]/15 bg-[#0f0e0c]/40 p-4 text-xs leading-5">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[#c9a84c]">{new Date(item.created_at).toLocaleString('es-MX')}</strong>
                      <span className="uppercase tracking-wider text-[#a0a0a0]">{periodLabels[item.period_type] || type}</span>
                    </div>
                    <p className="mt-1.5 text-[#f5f5f5]">
                      Citas: <strong>{item.appointment_count}</strong> · Ingresos: <strong className="text-[#75b88b]">{money.format(item.income)}</strong> · Gastos: <strong className="text-[#e77b71]">{money.format(item.expenses)}</strong>
                    </p>
                    <p className="mt-1 text-[#a0a0a0]">
                      Fondo: {money.format(item.opening_cash)} · Esperado: {money.format(item.expected_cash)} · Contado: {money.format(item.counted_cash)} · Dif:{' '}
                      <strong className={Number(item.difference) < 0 ? 'text-[#e77b71]' : 'text-[#75b88b]'}>
                        {money.format(item.difference)}
                      </strong>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
