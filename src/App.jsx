import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Edit3, LayoutDashboard, LockKeyhole, Plus, RotateCcw, Scissors, Settings2, Trash2, Users, Wallet, X } from 'lucide-react'
import { isSupabaseConfigured, supabase } from './supabase'
import CashRegister from './CashRegister'

const initialServices = [
  { id: 1, name: 'Corte Natural', price: 120, duration: 30, active: true },
  { id: 2, name: 'Corte y Barba', price: 180, duration: 45, active: true },
  { id: 3, name: 'Corte, Barba y Ceja', price: 200, duration: 60, active: true },
  { id: 4, name: 'Arreglo de Barba', price: 90, duration: 30, active: true },
]
const initialBarbers = [
  { id: 1, name: 'Jackie Ramos', specialty: 'Estilista', initials: 'JR', color: 'bg-amber-700', isApprentice: false },
]
const initialAppointments = [
  { id: 1, client: 'Carlos Mendoza', service: 'Corte y Barba', barber: 'Mateo Cruz', date: '2026-09-29', time: '10:30', status: 'confirmada', price: 180 },
  { id: 2, client: 'Jorge Salas', service: 'Corte Natural', barber: 'Damián Reyes', date: '2026-09-29', time: '12:00', status: 'pendiente', price: 120 },
  { id: 3, client: 'Andrés Gil', service: 'Corte, Barba y Ceja', barber: 'Santiago León', date: '2026-09-28', time: '17:00', status: 'completada', price: 200 },
  { id: 4, client: 'Raúl Vega', service: 'Arreglo de Barba', barber: 'Mateo Cruz', date: '2026-09-30', time: '18:30', status: 'cancelada', price: 90 },
]
const times = ['10:30', '11:00', '11:30', '12:00', '1:00', '2:00', '5:00', '5:30', '6:00', '6:30', '7:00', '7:30']
const decemberTimes = ['10:30', '11:00', '11:30', '5:30', '6:00', '6:30', '7:00', '7:30']
const morningSlotOptions = ['8:00', '8:30', '9:00', '9:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30']
const afternoonSlotOptions = ['1:00', '1:30', '2:00', '2:30', '3:00', '3:30', '4:00', '4:30', '5:00', '5:30', '6:00', '6:30', '7:00', '7:30']
const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 })
const dateLabel = (date) => new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T12:00:00`))
const isSunday = (date) => new Date(`${date}T12:00:00`).getDay() === 0
const isSaturday = (date) => new Date(`${date}T12:00:00`).getDay() === 6
const walkInLabel = 'Por orden de llegada'
// Los horarios de la lista van en orden cronológico (10:30 a 19:30); las horas 1-7 son de la tarde.
const toMinutes = (time) => { const [hourPart, minutePart] = time.split(':'); let hour = Number(hourPart); const minute = Number(minutePart); if (hour >= 1 && hour <= 7) hour += 12; return hour * 60 + minute }
const sortTimes = (list) => [...new Set((list || []).filter((t) => /^(?:[1-9]|1[0-2]):(?:00|30)$/.test(t)))].sort((a, b) => toMinutes(a) - toMinutes(b))
const defaultTimesForMonth = (month) => (month && month.endsWith('-12') ? decemberTimes : times)
const getMonthTimes = (month, schedules) => (schedules && schedules[month]?.length ? schedules[month] : defaultTimesForMonth(month))
// Solo se bloquean los turnos que comienzan dentro de la duración de la cita.
const requiredSlots = (time, duration, slotList = times) => {
  const start = toMinutes(time)
  if (!Number.isFinite(start)) return [time]
  return [time, ...slotList.filter((slot) => slot !== time && toMinutes(slot) > start && toMinutes(slot) < start + duration)]
}
const dateValue = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const todayValue = dateValue(new Date())
const bookingDates = Array.from({ length: 14 }, (_, index) => { const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() + index); return dateValue(date) })
const addMonths = (date, months) => {
  const result = new Date(date.getFullYear(), date.getMonth() + months, 1)
  result.setDate(Math.min(date.getDate(), new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()))
  return result
}
const calendarWeekdays = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const monthLabel = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' })
const shiftMonthKey = (monthKey, delta) => {
  const [year, month] = monthKey.split('-').map(Number)
  const next = new Date(year, month - 1 + delta, 1)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
}
const formatMonthKey = (monthKey) => {
  const [year, month] = monthKey.split('-').map(Number)
  return monthLabel.format(new Date(year, month - 1, 1))
}
const MONTHLY_SCHEDULES_KEY = 'barbershop-monthly-schedules'
const readLocalSchedules = () => {
  try {
    const raw = window.localStorage.getItem(MONTHLY_SCHEDULES_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const result = {}
    for (const [key, val] of Object.entries(parsed)) {
      const cleaned = sortTimes(val)
      if (/^\d{4}-\d{2}$/.test(key) && cleaned.length > 0) result[key] = cleaned
    }
    return result
  } catch {
    return {}
  }
}
const writeLocalSchedules = (schedules) => {
  try {
    window.localStorage.setItem(MONTHLY_SCHEDULES_KEY, JSON.stringify(schedules))
  } catch {
    // Ignore storage errors
  }
}
const monthDates = (year, month) => {
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  return [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => dateValue(new Date(year, month, index + 1)))]
}
const toAppointment = (row) => ({ id: row.id, client: row.client_name, phone: row.phone, service: row.service, barber: row.barber, date: row.appointment_date, time: row.appointment_time, status: row.status, price: Number(row.price) })
const toService = (row) => ({ id: row.id, name: row.name, price: Number(row.price), duration: row.duration, active: row.active })
const toBarber = (row) => ({ id: row.id, name: row.name, specialty: row.specialty, initials: row.initials, color: row.color, isApprentice: row.is_apprentice ?? false })

function Brand() {
  return <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center border border-[#c9a84c] text-[#c9a84c]"><Scissors size={20} /></div><p className="font-serif text-2xl italic leading-none text-[#f5f5f5] drop-shadow-[0_1px_10px_rgba(201,168,76,0.25)]">BarberShop</p></div>
}
function StepTitle({ eyebrow, title, description }) {
  return <div className="mb-7"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#c9a84c]">{eyebrow}</p><h2 className="mt-2 font-serif text-3xl">{title}</h2><p className="mt-2 text-sm text-[#a0a0a0]">{description}</p></div>
}
function PublicBooking({ services, barbers, step, setStep, booking, setBooking, success, setSuccess, saveAppointment, occupiedTimes, availabilityLoading, availabilityError, bookingSettings, closedDates, activeTimes = times, onAdminOpen }) {
  const selectedService = services.find((item) => item.id === booking.service)
  const needsBarberChoice = barbers.length > 1
  const selectedBarber = needsBarberChoice ? barbers.find((item) => item.id === booking.barber) : barbers[0]
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const selectedDate = booking.date ? new Date(`${booking.date}T12:00:00`) : new Date()
    return new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1)
  })
  const steps = ['Servicio', 'Fecha y hora', 'Contacto', 'Confirmar']
  const occupied = occupiedTimes
  const isWalkInDay = booking.date && isSaturday(booking.date)
  const isTodaySelected = booking.date === todayValue
  const maxBookingDate = dateValue(addMonths(new Date(`${todayValue}T12:00:00`), bookingSettings.limitMonths ? bookingSettings.maxMonths : 12))
  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes()
  const pastTimes = isTodaySelected ? activeTimes.filter((time) => toMinutes(time) <= nowMinutes) : []
  const serviceDuration = selectedService?.duration || 30
  const isTimeDisabled = (time) => pastTimes.includes(time) || requiredSlots(time, serviceDuration, activeTimes).some((slot) => occupied.includes(slot))
  const availableTimes = activeTimes.filter((time) => !isTimeDisabled(time))
  const noTimesLeftToday = isTodaySelected && !isWalkInDay && !availabilityLoading && !availabilityError && availableTimes.length === 0
  const canContinue = step === 1 ? booking.service && (!needsBarberChoice || booking.barber) : step === 2 ? booking.date && !isSunday(booking.date) && !closedDates.includes(booking.date) && (isWalkInDay || (!availabilityLoading && !availabilityError && booking.time && activeTimes.includes(booking.time) && !isTimeDisabled(booking.time))) : step === 3 ? booking.name.trim() && /^\d{10}$/.test(booking.phone) : true
  const calendarDates = monthDates(visibleMonth.getFullYear(), visibleMonth.getMonth())
  const isCurrentMonth = visibleMonth.getFullYear() === new Date().getFullYear() && visibleMonth.getMonth() === new Date().getMonth()
  const isLastMonth = visibleMonth.getFullYear() === new Date(`${maxBookingDate}T12:00:00`).getFullYear() && visibleMonth.getMonth() === new Date(`${maxBookingDate}T12:00:00`).getMonth()
  const changeMonth = (amount) => setVisibleMonth((currentMonth) => new Date(currentMonth.getFullYear(), currentMonth.getMonth() + amount, 1))
  const confirm = async () => {
    const appointmentBarber = selectedBarber || barbers[0]
    const appointment = { id: Date.now(), client: booking.name, phone: booking.phone, service: selectedService.name, barber: appointmentBarber?.name || '', date: booking.date, time: isWalkInDay ? walkInLabel : booking.time, status: 'pendiente', price: selectedService.price }
    const savedAppointment = await saveAppointment(appointment)
    if (savedAppointment) setSuccess(savedAppointment)
  }
  return <div className="mx-auto max-w-6xl px-5 pb-20"><header className="flex items-center justify-between border-b border-[#c9a84c]/20 py-5 sm:py-6"><Brand /><button onClick={onAdminOpen} className="header-action"><LayoutDashboard size={16} /> Panel admin</button></header>
    <section className="py-10"><p className="mb-2 text-center text-xs font-bold uppercase tracking-[.2em] text-[#c9a84c]">Agenda en línea</p><h1 className="text-center font-serif text-4xl sm:text-5xl">Tu próximo corte empieza aquí.</h1><div className="mx-auto mt-10 flex max-w-3xl items-start justify-between">{steps.map((label, index) => <button key={label} onClick={() => index + 1 < step && setStep(index + 1)} className="relative flex flex-1 flex-col items-center gap-2"><span className={`grid h-8 w-8 place-items-center rounded-full border text-xs ${step >= index + 1 ? 'border-[#c9a84c] bg-[#c9a84c] text-[#0f0e0c]' : 'border-[#c9a84c]/25 text-[#a0a0a0]'}`}>{step > index + 1 ? <Check size={15} /> : index + 1}</span>{index < 4 && <i className={`absolute left-[60%] top-4 h-px w-[80%] ${step > index + 1 ? 'bg-[#c9a84c]' : 'bg-[#c9a84c]/20'}`} />}<span className="hidden text-[10px] uppercase tracking-wider text-[#a0a0a0] sm:block">{label}</span></button>)}</div></section>
    <section className="mx-auto max-w-4xl rounded-lg border border-[#c9a84c]/20 bg-[#1a1916] p-6 shadow-2xl sm:p-10">
      {step === 1 && <><StepTitle eyebrow="Paso 01" title="Elige tu servicio" description="Cada detalle cuenta. Selecciona tu experiencia." /><div className="grid gap-3 sm:grid-cols-2">{services.filter((item) => item.active).map((item) => <button key={item.id} onClick={() => setBooking({ ...booking, service: item.id })} className={`service-card text-left ${booking.service === item.id ? 'selected' : ''}`}><div><h3 className="font-serif text-xl">{item.name}</h3><p className="mt-2 flex items-center gap-1 text-xs text-[#a0a0a0]"><Clock3 size={13} /> {item.duration} min.</p></div><strong className="text-lg text-[#c9a84c]">{currency.format(item.price)}</strong></button>)}</div>{needsBarberChoice && <><p className="mb-3 mt-7 text-sm font-semibold">Elige tu barbero</p><div className="grid gap-3 sm:grid-cols-2">{barbers.map((item) => <button key={item.id} onClick={() => setBooking({ ...booking, barber: item.id })} className={`service-card text-left ${booking.barber === item.id ? 'selected' : ''}`}><div className="flex items-center gap-3"><div className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${item.color} font-serif text-sm`}>{item.initials}</div><div><h3 className="font-serif text-lg">{item.name}</h3><p className="text-xs text-[#a0a0a0]">{item.specialty}</p></div></div>{item.isApprentice && <span className="mt-3 inline-block rounded-full border border-[#c9a84c]/40 px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#c9a84c]">Aprendiz</span>}</button>)}</div></>}</>}
      {step === 2 && <><StepTitle eyebrow="Paso 02" title="Elige fecha y hora" description="Disponibilidad actualizada al momento. Los domingos permanecemos cerrados y los sábados se atiende por orden de llegada." /><div className="mb-7"><div className="calendar-header mb-4 flex items-center justify-between"><p className="text-sm font-semibold">Fecha</p><div className="calendar-controls flex items-center gap-3"><button disabled={isCurrentMonth} onClick={() => changeMonth(-1)} className="calendar-nav" title="Mes anterior"><ChevronLeft size={17} /></button><h3 className="min-w-40 text-center font-serif text-xl capitalize">{monthLabel.format(visibleMonth)}</h3><button disabled={isLastMonth} onClick={() => changeMonth(1)} className="calendar-nav" title="Mes siguiente"><ChevronRight size={17} /></button></div></div><div className="calendar-weekdays">{calendarWeekdays.map((weekday) => <span key={weekday}>{weekday}</span>)}</div><div key={`${visibleMonth.getFullYear()}-${visibleMonth.getMonth()}`} className="calendar-grid">{calendarDates.map((date, index) => { if (!date) return <span key={`empty-${index}`} aria-hidden="true" />; const closed = isSunday(date); const walkIn = isSaturday(date); const past = date < todayValue; const beyondLimit = date > maxBookingDate; const isClosedDate = closedDates.includes(date); const disabled = closed || past || beyondLimit || isClosedDate; return <button disabled={disabled} key={date} onClick={() => setBooking({ ...booking, date, time: null })} className={`calendar-day ${booking.date === date ? 'selected' : ''} ${disabled ? 'disabled' : ''} ${walkIn ? 'walk-in' : ''}`}><strong>{new Date(`${date}T12:00:00`).getDate()}</strong>{closed || isClosedDate ? <span>Cerrado</span> : walkIn ? <span>Sin cita</span> : null}</button> })}</div><p className="mt-4 text-xs text-[#a0a0a0]">Los sábados se atiende sin cita y los domingos permanecemos cerrados.{bookingSettings.limitMonths ? ` Puedes reservar hasta ${bookingSettings.maxMonths} ${bookingSettings.maxMonths === 1 ? 'mes' : 'meses'} de anticipación.` : ''}</p></div><p className="mb-3 text-sm font-semibold">Horarios disponibles</p>{isWalkInDay ? <div className="rounded border border-[#c9a84c]/30 bg-[#c9a84c]/10 p-4 text-sm text-[#c9a84c]">Los sábados no es necesario reservar hora: te atendemos por orden de llegada. Preséntate directamente en la barbería.</div> : <><div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{activeTimes.map((time) => { const disabled = availabilityLoading || Boolean(availabilityError) || isTimeDisabled(time); return <button disabled={disabled} key={time} onClick={() => setBooking({ ...booking, time })} className={`time-slot ${booking.time === time ? 'selected' : ''} ${disabled ? 'disabled' : ''}`}>{time}</button> })}</div>{availabilityLoading && <p className="mt-3 text-xs text-[#a0a0a0]">Consultando disponibilidad...</p>}{availabilityError && <p className="mt-3 text-xs text-red-400">{availabilityError}</p>}{serviceDuration > 30 && <p className="mt-3 text-xs text-[#a0a0a0]">Este servicio dura más de 30 min, por lo que también ocupa el turno siguiente.</p>}{noTimesLeftToday && <p className="mt-3 text-xs text-[#a0a0a0]">Ya no quedan horarios disponibles por hoy. Elige otra fecha.</p>}</>}</>}
      {step === 3 && <><StepTitle eyebrow="Paso 03" title="Tus datos" description="Usaremos esta información solo para tu reserva." /><div className="grid gap-5"><label className="form-label">Nombre completo<input value={booking.name} onChange={(event) => setBooking({ ...booking, name: event.target.value })} placeholder="Tu nombre" className="dark-input" /></label><label className="form-label">Teléfono (10 dígitos)<input value={booking.phone} onChange={(event) => setBooking({ ...booking, phone: event.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="55 0000 0000" inputMode="numeric" className="dark-input" />{booking.phone && booking.phone.length < 10 && <span className="text-xs text-red-400">Ingresa exactamente 10 dígitos.</span>}</label></div></>}
      {step === 4 && <><StepTitle eyebrow="Paso 04" title="Revisa tu cita" description="Todo listo para que disfrutes la experiencia." /><div className="divide-y divide-[#c9a84c]/15 rounded border border-[#c9a84c]/20 bg-[#0f0e0c]/40 px-5">{[['Servicio', selectedService?.name], ['Barbero', selectedBarber ? `${selectedBarber.name}${selectedBarber.isApprentice ? ' (Aprendiz)' : ''}` : ''], ['Fecha', dateLabel(booking.date)], ['Hora', isWalkInDay ? walkInLabel : booking.time], ['Cliente', booking.name], ['Total', currency.format(selectedService?.price || 0)]].map(([label, value]) => <div key={label} className="flex justify-between gap-6 py-4 text-sm"><span className="text-[#a0a0a0]">{label}</span><strong className={label === 'Total' ? 'text-[#c9a84c]' : ''}>{value}</strong></div>)}</div></>}
      <div className="mt-10 flex items-center justify-between border-t border-[#c9a84c]/15 pt-6"><button onClick={() => setStep(Math.max(1, step - 1))} className={`flex items-center gap-1 text-sm text-[#a0a0a0] ${step === 1 ? 'invisible' : ''}`}><ChevronLeft size={16} /> Volver</button>{step === 4 ? <button onClick={confirm} className="gold-button">Confirmar cita <Check size={17} /></button> : <button disabled={!canContinue} onClick={() => canContinue && setStep(step + 1)} className="gold-button disabled:cursor-not-allowed disabled:opacity-30">Continuar <ChevronRight size={17} /></button>}</div>
    </section>{success && <SuccessModal appointment={success} onClose={() => { setSuccess(false); setStep(1); setBooking({ service: null, barber: null, date: bookingDates.find((date) => !isSunday(date)), time: null, name: '', phone: '' }) }} />}</div>
}
function SectionHeader({ title, text, action }) { return <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-[#c9a84c]">Administración</p><h1 className="mt-2 font-serif text-3xl">{title}</h1><p className="mt-1 text-sm text-[#a0a0a0]">{text}</p></div>{action}</div> }
function StatusBadge({ status }) { return <span className={`status ${status}`}>{status}</span> }
function MonthlyScheduleSection({ monthlySchedules, saveMonthlySchedule }) {
  const currentMonthKey = todayValue.slice(0, 7)
  const initialMonthKey = Number(todayValue.slice(8, 10)) >= 20 ? shiftMonthKey(currentMonthKey, 1) : currentMonthKey
  const [selectedMonth, setSelectedMonth] = useState(initialMonthKey)
  const savedForMonth = getMonthTimes(selectedMonth, monthlySchedules)
  return (
    <MonthlyScheduleEditor
      key={`${selectedMonth}-${savedForMonth.join(',')}`}
      selectedMonth={selectedMonth}
      setSelectedMonth={setSelectedMonth}
      initialTimes={savedForMonth}
      currentMonthKey={currentMonthKey}
      saveMonthlySchedule={saveMonthlySchedule}
    />
  )
}
function MonthlyScheduleEditor({ selectedMonth, setSelectedMonth, initialTimes, currentMonthKey, saveMonthlySchedule }) {
  const [draftTimes, setDraftTimes] = useState(initialTimes)
  const [saving, setSaving] = useState(false)

  const quickMonths = [currentMonthKey, shiftMonthKey(currentMonthKey, 1), shiftMonthKey(currentMonthKey, 2)]
  const toggleTime = (slot) => {
    setDraftTimes((current) =>
      current.includes(slot) ? current.filter((item) => item !== slot) : sortTimes([...current, slot])
    )
  }

  const morningActive = draftTimes.filter((slot) => toMinutes(slot) < 780)
  const afternoonActive = draftTimes.filter((slot) => toMinutes(slot) >= 780)

  const handleSave = async () => {
    if (draftTimes.length === 0) {
      window.alert('Selecciona al menos un horario disponible para el mes.')
      return
    }
    setSaving(true)
    await saveMonthlySchedule(selectedMonth, draftTimes)
    setSaving(false)
  }

  return (
    <section className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6">
      <h2 className="font-serif text-2xl">Horarios por mes</h2>
      <p className="mt-2 text-sm text-[#a0a0a0]">
        Modifica manualmente los turnos de cada mes (por ejemplo diciembre) sin alterar los demás meses.
      </p>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded border border-[#c9a84c]/20 bg-[#0f0e0c]/60 p-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
            className="calendar-nav"
            title="Mes anterior"
          >
            <ChevronLeft size={16} />
          </button>
          <strong className="min-w-40 text-center font-serif text-lg capitalize text-[#f5f5f5]">
            {formatMonthKey(selectedMonth)}
          </strong>
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
            className="calendar-nav"
            title="Mes siguiente"
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {quickMonths.map((monthKey) => (
            <button
              key={monthKey}
              type="button"
              onClick={() => setSelectedMonth(monthKey)}
              className={`filter ${selectedMonth === monthKey ? 'active' : ''}`}
            >
              {formatMonthKey(monthKey)}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6">
        <p className="mb-2.5 text-xs font-bold uppercase tracking-[.15em] text-[#c9a84c]">Por la mañana</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {morningSlotOptions.map((slot) => {
            const active = draftTimes.includes(slot)
            return (
              <button
                key={slot}
                type="button"
                onClick={() => toggleTime(slot)}
                className={`time-slot ${active ? 'selected' : ''}`}
              >
                {slot}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-6">
        <p className="mb-2.5 text-xs font-bold uppercase tracking-[.15em] text-[#c9a84c]">Por la tarde</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {afternoonSlotOptions.map((slot) => {
            const active = draftTimes.includes(slot)
            return (
              <button
                key={slot}
                type="button"
                onClick={() => toggleTime(slot)}
                className={`time-slot ${active ? 'selected' : ''}`}
              >
                {slot}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-5 rounded border border-[#c9a84c]/15 bg-[#0f0e0c]/50 p-4 text-xs leading-6">
        <p className="text-[#a0a0a0]">
          <strong className="text-[#f5f5f5]">Mañana:</strong>{' '}
          {morningActive.length > 0 ? morningActive.join(' · ') : 'Sin horarios seleccionados'}
        </p>
        <p className="mt-1 text-[#a0a0a0]">
          <strong className="text-[#f5f5f5]">Por la tarde:</strong>{' '}
          {afternoonActive.length > 0 ? afternoonActive.join(' · ') : 'Sin horarios seleccionados'}
        </p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <button type="button" disabled={saving} onClick={handleSave} className="gold-button disabled:opacity-50">
          {saving ? 'Guardando...' : 'Guardar horarios del mes'} <Check size={16} />
        </button>
        <button type="button" onClick={() => setDraftTimes(times)} className="plain-button py-2.5">
          Usar horario habitual
        </button>
        <button type="button" onClick={() => setDraftTimes(decemberTimes)} className="plain-button py-2.5">
          Horario diciembre
        </button>
      </div>
    </section>
  )
}
const appointmentSortMinutes = (time) => {
  if (!time || time === walkInLabel) return 9999
  const mins = toMinutes(time)
  return Number.isFinite(mins) ? mins : 9999
}

function AppointmentsSection({ appointments, clearCancelledAppointments, setModal }) {
  const [panel, setPanel] = useState('activas')

  const activeItems = appointments
    .filter((item) => item.status === 'pendiente' || item.status === 'confirmada')
    .sort((a, b) => a.date.localeCompare(b.date) || appointmentSortMinutes(a.time) - appointmentSortMinutes(b.time))

  const completedItems = appointments
    .filter((item) => item.status === 'completada')
    .sort((a, b) => b.date.localeCompare(a.date) || appointmentSortMinutes(b.time) - appointmentSortMinutes(a.time))

  const cancelledItems = appointments
    .filter((item) => item.status === 'cancelada')
    .sort((a, b) => b.date.localeCompare(a.date) || appointmentSortMinutes(b.time) - appointmentSortMinutes(a.time))

  const pendingCount = activeItems.filter((item) => item.status === 'pendiente').length
  const confirmedCount = activeItems.length - pendingCount

  const panels = [
    { id: 'activas', label: 'Activas', count: activeItems.length },
    { id: 'completadas', label: 'Completadas', count: completedItems.length },
    { id: 'canceladas', label: 'Canceladas', count: cancelledItems.length },
  ]

  const currentItems = panel === 'activas' ? activeItems : panel === 'completadas' ? completedItems : cancelledItems
  const panelMeta =
    panel === 'activas'
      ? {
          title: 'Pendientes y confirmadas',
          subtitle: `${pendingCount} ${pendingCount === 1 ? 'pendiente' : 'pendientes'} · ${confirmedCount} ${confirmedCount === 1 ? 'confirmada' : 'confirmadas'}`,
          empty: 'No hay citas pendientes ni confirmadas en este momento.',
        }
      : panel === 'completadas'
        ? {
            title: 'Historial de citas completadas',
            subtitle: 'Ordenadas de la más reciente a la más antigua.',
            empty: 'Aún no hay citas marcadas como completadas.',
          }
        : {
            title: 'Citas canceladas',
            subtitle: 'Reservas canceladas que ya liberaron su horario.',
            empty: 'No hay citas canceladas.',
          }

  return (
    <>
      <SectionHeader
        title="Citas"
        text="Gestiona tus reservas activas sin mezclar el historial."
        action={
          cancelledItems.length > 0 && (
            <button
              type="button"
              onClick={clearCancelledAppointments}
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded border border-[#e77b71]/45 bg-[#e77b71]/10 px-3.5 py-2 text-xs font-semibold text-[#e77b71] transition hover:border-[#e77b71] hover:bg-[#e77b71] hover:text-[#1a1916]"
            >
              <Trash2 size={15} className="shrink-0" />
              <span>Limpiar canceladas</span>
            </button>
          )
        }
      />

      <div className="mb-5 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
        {panels.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPanel(item.id)}
            className={`flex items-center justify-center gap-2 border px-3 py-2.5 text-xs font-semibold transition sm:px-4 ${
              panel === item.id
                ? 'border-[#c9a84c] bg-[#c9a84c] text-[#0f0e0c]'
                : 'border-[#c9a84c]/25 bg-[#1a1916] text-[#a0a0a0] hover:border-[#c9a84c] hover:text-[#f5f5f5]'
            }`}
          >
            <span>{item.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                panel === item.id ? 'bg-[#0f0e0c]/20 text-[#0f0e0c]' : 'bg-[#0f0e0c] text-[#c9a84c]'
              }`}
            >
              {item.count}
            </span>
          </button>
        ))}
      </div>

      <section className="rounded border border-[#c9a84c]/20 bg-[#1a1916]">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#c9a84c]/15 px-4 py-3.5 sm:px-5">
          <h2 className="font-serif text-xl text-[#f5f5f5]">{panelMeta.title}</h2>
          <span className="text-xs text-[#a0a0a0]">{panelMeta.subtitle}</span>
        </div>

        {currentItems.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#a0a0a0]">{panelMeta.empty}</p>
        ) : (
          <div className="divide-y divide-[#c9a84c]/15">
            {currentItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
                    <strong className="truncate text-sm text-[#f5f5f5] sm:text-base">{item.client}</strong>
                    <div className="flex items-center gap-1.5">
                      {item.date === todayValue && panel === 'activas' && (
                        <span className="border border-[#c9a84c]/40 bg-[#c9a84c]/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#c9a84c]">
                          Hoy
                        </span>
                      )}
                      <StatusBadge status={item.status} />
                    </div>
                  </div>

                  <p className="mt-1 text-xs text-[#a0a0a0]">
                    <span className="text-[#f5f5f5]">{item.service}</span> · {item.barber} ·{' '}
                    <strong className="font-semibold text-[#c9a84c]">{currency.format(item.price)}</strong>
                  </p>

                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#a0a0a0]">
                    <span className="font-medium text-[#c9a84c]">
                      {dateLabel(item.date)} · {item.time === walkInLabel ? walkInLabel : `${item.time} h`}
                    </span>
                    <span>{item.phone || 'Sin teléfono'}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[#c9a84c]/10 pt-2.5 sm:shrink-0 sm:border-t-0 sm:pt-0">
                  {item.status === 'pendiente' && (
                    <button
                      type="button"
                      onClick={() =>
                        setModal({
                          type: 'status-appointment',
                          item,
                          nextStatus: 'confirmada',
                          title: '¿Confirmar cita?',
                          description: `Pasar la cita de ${item.client} (${dateLabel(item.date)} · ${item.time === walkInLabel ? walkInLabel : `${item.time} h`}) a confirmada.`,
                          confirmLabel: 'Sí, confirmar',
                        })
                      }
                      className="flex flex-1 items-center justify-center gap-1.5 border border-[#7db6e6]/50 bg-[#7db6e6]/10 px-3 py-2 text-xs font-semibold text-[#7db6e6] transition hover:bg-[#7db6e6] hover:text-[#0f0e0c] sm:flex-initial"
                    >
                      <Check size={14} /> Confirmar
                    </button>
                  )}
                  {item.status === 'confirmada' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setModal({
                            type: 'status-appointment',
                            item,
                            nextStatus: 'completada',
                            title: '¿Marcar como completada?',
                            description: `La cita de ${item.client} (${item.service} · ${currency.format(item.price)}) pasará a Completadas y se sumará al corte de caja.`,
                            confirmLabel: 'Sí, completar',
                          })
                        }
                        className="flex flex-1 items-center justify-center gap-1.5 border border-[#75b88b]/50 bg-[#75b88b]/10 px-3 py-2 text-xs font-semibold text-[#75b88b] transition hover:bg-[#75b88b] hover:text-[#0f0e0c] sm:flex-initial"
                      >
                        <Check size={14} /> Completar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setModal({
                            type: 'status-appointment',
                            item,
                            nextStatus: 'pendiente',
                            title: '¿Regresar a pendiente?',
                            description: `La cita de ${item.client} volverá al estado pendiente.`,
                            confirmLabel: 'Sí, regresar',
                          })
                        }
                        className="flex items-center justify-center gap-1.5 border border-[#c9a84c]/35 px-3 py-2 text-xs font-medium text-[#c9a84c] transition hover:bg-[#c9a84c] hover:text-[#0f0e0c]"
                        title="Regresar a pendiente"
                      >
                        <RotateCcw size={13} /> A pendiente
                      </button>
                    </>
                  )}
                  {(item.status === 'pendiente' || item.status === 'confirmada') && (
                    <button
                      type="button"
                      onClick={() => setModal({ type: 'appointment', item })}
                      className="flex items-center justify-center gap-1.5 border border-[#e77b71]/40 px-3 py-2 text-xs font-medium text-[#e77b71] transition hover:bg-[#e77b71] hover:text-[#1a1916]"
                    >
                      <X size={14} /> Cancelar
                    </button>
                  )}
                  {item.status === 'completada' && (
                    <button
                      type="button"
                      onClick={() =>
                        setModal({
                          type: 'status-appointment',
                          item,
                          nextStatus: 'confirmada',
                          title: '¿Regresar a confirmada?',
                          description: `La cita de ${item.client} volverá al panel de Activas como confirmada y dejará de contarse en el corte de caja hasta que se vuelva a completar.`,
                          confirmLabel: 'Sí, regresar',
                        })
                      }
                      className="flex flex-1 items-center justify-center gap-1.5 border border-[#c9a84c]/45 bg-[#c9a84c]/10 px-3 py-2 text-xs font-semibold text-[#c9a84c] transition hover:bg-[#c9a84c] hover:text-[#0f0e0c] sm:flex-initial"
                    >
                      <RotateCcw size={14} /> Regresar a confirmada
                    </button>
                  )}
                  {item.status === 'cancelada' && (
                    <button
                      type="button"
                      onClick={() =>
                        setModal({
                          type: 'status-appointment',
                          item,
                          nextStatus: 'confirmada',
                          title: '¿Restaurar cita?',
                          description: `La cita cancelada de ${item.client} (${dateLabel(item.date)} · ${item.time === walkInLabel ? walkInLabel : `${item.time} h`}) volverá al panel de Activas como confirmada.`,
                          confirmLabel: 'Sí, restaurar',
                        })
                      }
                      className="flex flex-1 items-center justify-center gap-1.5 border border-[#c9a84c]/45 bg-[#c9a84c]/10 px-3 py-2 text-xs font-semibold text-[#c9a84c] transition hover:bg-[#c9a84c] hover:text-[#0f0e0c] sm:flex-initial"
                    >
                      <RotateCcw size={14} /> Restaurar
                    </button>
                  )}
                  {(item.status === 'completada' || item.status === 'cancelada') && (
                    <button
                      type="button"
                      onClick={() => setModal({ type: 'delete-appointment', item })}
                      className="flex items-center justify-center gap-1.5 border border-[#e77b71]/40 px-3 py-2 text-xs font-medium text-[#e77b71] transition hover:bg-[#e77b71] hover:text-[#1a1916]"
                    >
                      <Trash2 size={14} /> Eliminar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
function AdminPanel({ services, setServices, barbers, setBarbers, appointments, setAppointments, updateAppointment, saveCatalogItem, deleteCatalogItem, clearCancelledAppointments, deleteAppointment, bookingSettings, setBookingSettings, saveBookingSettings, closedDates, addClosedDate, removeClosedDate, monthlySchedules, saveMonthlySchedule, onExit }) {
  const [tab, setTab] = useState('Dashboard'); const [modal, setModal] = useState(null); const [schedule, setSchedule] = useState({ start: '10:00', end: '20:00', days: [true, true, true, true, true, true, false] }); const [closedDateDraft, setClosedDateDraft] = useState('')
  const tabs = [['Dashboard', LayoutDashboard], ['Citas', CalendarDays], ['Servicios', Scissors], ['Barberos', Users], ['Horarios', Settings2], ['Corte de caja', Wallet]]
  const save = async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const type = modal.type; const item = type === 'service' ? { id: modal.item?.id, name: form.get('name'), price: Number(form.get('price')), duration: Number(form.get('duration')), active: modal.item?.active ?? true } : { id: modal.item?.id, name: form.get('name'), specialty: form.get('specialty'), initials: form.get('name').split(' ').map((part) => part[0]).join('').slice(0, 2), color: modal.item?.color || 'bg-amber-700', isApprentice: form.get('isApprentice') === 'on' }; const savedItem = await saveCatalogItem(type, item); if (!savedItem) return; if (type === 'service') setServices((items) => modal.item ? items.map((current) => current.id === savedItem.id ? savedItem : current) : [...items, savedItem]); else setBarbers((items) => modal.item ? items.map((current) => current.id === savedItem.id ? savedItem : current) : [...items, savedItem]); setModal(null) }
  const remove = async () => { if (modal.type === 'status-appointment') await updateAppointment(modal.item.id, modal.nextStatus); if (modal.type === 'appointment') await updateAppointment(modal.item.id, 'cancelada'); if (modal.type === 'delete-appointment') await deleteAppointment(modal.item.id); if (modal.type === 'delete-service') { if (await deleteCatalogItem('service', modal.item.id)) setServices((items) => items.filter((item) => item.id !== modal.item.id)) } if (modal.type === 'delete-barber') { if (await deleteCatalogItem('barber', modal.item.id)) setBarbers((items) => items.filter((item) => item.id !== modal.item.id)) } setModal(null) }
  const submitBookingSettings = async (event) => { event.preventDefault(); await saveBookingSettings(bookingSettings) }
  const submitClosedDate = async (event) => { event.preventDefault(); if (!closedDateDraft || closedDates.includes(closedDateDraft)) return; if (await addClosedDate(closedDateDraft)) setClosedDateDraft('') }
  return <div className="min-h-screen"><header className="border-b border-[#c9a84c]/20 bg-[#1a1916]"><div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:gap-6 sm:py-5"><div className="flex items-center justify-between gap-3 sm:contents"><Brand /><button onClick={onExit} className="header-action sm:order-3"><Scissors size={16} /> Vista cliente</button></div><nav aria-label="Secciones administrativas" className="grid w-full grid-cols-2 gap-1 sm:order-2 sm:flex sm:w-auto sm:flex-1 sm:gap-1 sm:overflow-x-auto">{tabs.map(([name, Icon]) => <button key={name} onClick={() => setTab(name)} className={`admin-tab ${tab === name ? 'active' : ''}`}><Icon size={16} /> {name}</button>)}</nav></div></header><div className="mx-auto max-w-7xl px-4 py-6 sm:px-5 sm:py-9">
    {tab === 'Dashboard' && <Dashboard appointments={appointments} />}
    {tab === 'Citas' && <AppointmentsSection appointments={appointments} clearCancelledAppointments={clearCancelledAppointments} setModal={setModal} />}
    {tab === 'Servicios' && <><SectionHeader title="Servicios" text="Catálogo y disponibilidad de tus experiencias." action={<button onClick={() => setModal({ type: 'service' })} className="gold-button"><Plus size={16} /> Nuevo servicio</button>} /><div className="grid gap-3 md:grid-cols-2">{services.map((item) => <div className="list-card" key={item.id}><div><h3 className="font-serif text-xl">{item.name}</h3><p className="mt-1 text-sm text-[#a0a0a0]">{currency.format(item.price)} · {item.duration} min.</p></div><div className="flex items-center gap-2"><button onClick={async () => { const savedItem = await saveCatalogItem('service', { ...item, active: !item.active }); if (savedItem) setServices((items) => items.map((current) => current.id === savedItem.id ? savedItem : current)) }} className={`switch ${item.active ? 'on' : ''}`}><span /></button><button onClick={() => setModal({ type: 'service', item })} className="icon-button"><Edit3 size={15} /></button><button onClick={() => setModal({ type: 'delete-service', item })} className="icon-button danger"><Trash2 size={15} /></button></div></div>)}</div></>}
    {tab === 'Barberos' && <><SectionHeader title="Barberos" text="Administra el equipo y sus especialidades." action={<button onClick={() => setModal({ type: 'barber' })} className="gold-button"><Plus size={16} /> Nuevo barbero</button>} /><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{barbers.map((item) => <div className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-5" key={item.id}><div className="flex items-start justify-between"><div className={`grid h-14 w-14 place-items-center rounded-full ${item.color} font-serif text-lg`}>{item.initials}</div><div className="flex gap-2"><button onClick={() => setModal({ type: 'barber', item })} className="icon-button"><Edit3 size={15} /></button><button onClick={() => setModal({ type: 'delete-barber', item })} className="icon-button danger"><Trash2 size={15} /></button></div></div><h3 className="mt-5 font-serif text-2xl">{item.name}</h3><p className="mt-1 text-sm text-[#c9a84c]">{item.specialty}</p>{item.isApprentice && <span className="mt-2 inline-block rounded-full border border-[#c9a84c]/40 px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#c9a84c]">Aprendiz</span>}</div>)}</div></>}
    {tab === 'Horarios' && <><SectionHeader title="Horarios" text="Configura la disponibilidad general de la barbería." /><div className="grid max-w-2xl gap-5"><MonthlyScheduleSection monthlySchedules={monthlySchedules} saveMonthlySchedule={saveMonthlySchedule} /><div className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6"><h2 className="font-serif text-2xl">Días de atención</h2><div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day, index) => <button key={day} onClick={() => setSchedule({ ...schedule, days: schedule.days.map((x, n) => n === index ? !x : x) })} className={`day-button ${schedule.days[index] ? 'active' : ''}`}>{day}<span>{schedule.days[index] ? 'Abierto' : 'Cerrado'}</span></button>)}</div><div className="mt-8 grid gap-4 sm:grid-cols-2"><label className="form-label">Apertura<input type="time" value={schedule.start} onChange={(e) => setSchedule({ ...schedule, start: e.target.value })} className="dark-input" /></label><label className="form-label">Cierre<input type="time" value={schedule.end} onChange={(e) => setSchedule({ ...schedule, end: e.target.value })} className="dark-input" /></label></div><button className="gold-button mt-7">Guardar horarios <Check size={16} /></button></div><form onSubmit={submitBookingSettings} className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6"><h2 className="font-serif text-2xl">Anticipación para reservar</h2><p className="mt-2 text-sm text-[#a0a0a0]">Activa un límite de meses para definir hasta cuándo pueden agendar citas.</p><label className="mt-5 flex items-center justify-between gap-4 text-sm"><span>Limitar meses para agendar</span><input type="checkbox" checked={bookingSettings.limitMonths} onChange={(event) => setBookingSettings((current) => ({ ...current, limitMonths: event.target.checked }))} /></label>{bookingSettings.limitMonths && <label className="form-label mt-5">Máximo de meses<input type="number" min="1" max="12" value={bookingSettings.maxMonths} onChange={(event) => setBookingSettings((current) => ({ ...current, maxMonths: Math.min(12, Math.max(1, Number(event.target.value) || 1)) }))} className="dark-input" /></label>}<button className="gold-button mt-6">Guardar límite <Check size={16} /></button></form><section className="rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6"><h2 className="font-serif text-2xl">Fechas no laborables</h2><p className="mt-2 text-sm text-[#a0a0a0]">Cierra fechas específicas, por ejemplo durante las fiestas de diciembre.</p><form onSubmit={submitClosedDate} className="mt-5 flex flex-wrap gap-3"><input type="date" min={todayValue} value={closedDateDraft} onChange={(event) => setClosedDateDraft(event.target.value)} required className="dark-input min-w-48 flex-1" /><button className="gold-button"><Plus size={16} /> Agregar fecha</button></form><ul className="mt-5 divide-y divide-[#c9a84c]/10">{closedDates.map((date) => <li key={date} className="flex items-center justify-between gap-4 py-3 text-sm"><span>{dateLabel(date)}</span><button type="button" onClick={() => removeClosedDate(date)} className="icon-button danger" title="Volver a habilitar fecha"><Trash2 size={15} /></button></li>)}{closedDates.length === 0 && <li className="py-3 text-sm text-[#a0a0a0]">No hay fechas desactivadas.</li>}</ul></section></div></>}
    {tab === 'Corte de caja' && <CashRegister appointments={appointments} today={todayValue} />}
  </div>{modal && <EntityModal modal={modal} setModal={setModal} onSave={save} onDelete={remove} />}</div>
}
function Dashboard({ appointments }) { const done = appointments.filter((x) => x.status === 'completada'); const todayAppointments = appointments.filter((x) => x.date === todayValue && x.status !== 'cancelada'); const stats = [['Citas hoy', todayAppointments.length, CalendarDays], ['Citas pendientes', appointments.filter((x) => x.status === 'pendiente').length, Clock3], ['Ingresos completados', currency.format(done.reduce((sum, x) => sum + x.price, 0)), Scissors]]; return <><SectionHeader title="Buenos días, equipo." text={`Agenda de hoy: ${dateLabel(todayValue)}.`} /><div className="grid gap-4 md:grid-cols-3">{stats.map(([label, value, Icon]) => <div key={label} className="stat-card"><Icon className="text-[#c9a84c]" size={20} /><p className="mt-6 text-sm text-[#a0a0a0]">{label}</p><strong className="mt-1 block font-serif text-3xl">{value}</strong></div>)}</div><div className="mt-7 rounded border border-[#c9a84c]/20 bg-[#1a1916] p-6"><h2 className="font-serif text-2xl">Citas de hoy</h2><div className="mt-4 divide-y divide-[#c9a84c]/10">{todayAppointments.length ? todayAppointments.map((item) => <div key={item.id} className="flex items-center justify-between py-4 text-sm"><div><strong>{item.client}</strong><p className="mt-1 text-[#a0a0a0]">{item.service} con {item.barber}</p></div><span className="text-[#c9a84c]">{item.time}</span></div>) : <p className="py-5 text-sm text-[#a0a0a0]">No hay citas programadas para hoy.</p>}</div></div></> }
function EntityModal({ modal, setModal, onSave, onDelete }) {
  const statusMode = modal.type === 'status-appointment'
  const deleteMode = modal.type.startsWith('delete') || modal.type === 'appointment'
  const service = modal.type === 'service'
  return (
    <div className="modal-backdrop">
      <div className="modal">
        <button onClick={() => setModal(null)} className="absolute right-5 top-5 text-[#a0a0a0]">
          <X size={20} />
        </button>
        <h2 className="font-serif text-3xl">
          {statusMode ? modal.title : deleteMode ? '¿Confirmar acción?' : modal.item ? `Editar ${service ? 'servicio' : 'barbero'}` : `Nuevo ${service ? 'servicio' : 'barbero'}`}
        </h2>
        {statusMode ? (
          <>
            <p className="mt-3 text-sm leading-6 text-[#a0a0a0]">{modal.description}</p>
            <div className="mt-7 flex justify-end gap-3">
              <button onClick={() => setModal(null)} className="plain-button">
                Volver
              </button>
              <button onClick={onDelete} className="gold-button">
                {modal.confirmLabel} <Check size={16} />
              </button>
            </div>
          </>
        ) : deleteMode ? (
          <>
            <p className="mt-3 text-sm text-[#a0a0a0]">
              {modal.type === 'appointment'
                ? `¿Cancelar la cita de ${modal.item.client}?`
                : modal.type === 'delete-appointment'
                  ? `¿Eliminar la cita de ${modal.item.client}? Esta acción no se puede deshacer.`
                  : `¿Eliminar “${modal.item.name}”? Esta acción no se puede deshacer.`}
            </p>
            <div className="mt-7 flex justify-end gap-3">
              <button onClick={() => setModal(null)} className="plain-button">
                Volver
              </button>
              <button onClick={onDelete} className="danger-button">
                {modal.type === 'appointment' ? 'Cancelar cita' : 'Eliminar'}
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={onSave} className="mt-6 grid gap-4">
            <label className="form-label">
              {service ? 'Nombre del servicio' : 'Nombre completo'}
              <input name="name" defaultValue={modal.item?.name} required className="dark-input" />
            </label>
            {service ? (
              <div className="grid grid-cols-2 gap-4">
                <label className="form-label">
                  Precio (MXN)
                  <input name="price" type="number" min="0" defaultValue={modal.item?.price} required className="dark-input" />
                </label>
                <label className="form-label">
                  Duración (min.)
                  <input name="duration" type="number" min="5" defaultValue={modal.item?.duration} required className="dark-input" />
                </label>
              </div>
            ) : (
              <label className="form-label">
                Especialidad
                <input name="specialty" defaultValue={modal.item?.specialty} required className="dark-input" />
              </label>
            )}
            {!service && (
              <label className="flex items-center gap-2 text-sm text-[#f5f5f5]">
                <input type="checkbox" name="isApprentice" defaultChecked={modal.item?.isApprentice} className="h-4 w-4 accent-[#c9a84c]" /> Es aprendiz
              </label>
            )}
            <div className="mt-3 flex justify-end gap-3">
              <button type="button" onClick={() => setModal(null)} className="plain-button">
                Cancelar
              </button>
              <button className="gold-button">
                Guardar <Check size={16} />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
function SuccessModal({ appointment, onClose }) {
  const isWalkIn = appointment.time === walkInLabel
  return <div className="modal-backdrop"><div className="modal text-center"><div className="success-check mx-auto grid h-20 w-20 place-items-center rounded-full border-2 border-[#c9a84c] text-[#c9a84c]"><Check size={39} /></div><p className="mt-7 text-xs font-bold uppercase tracking-[.2em] text-[#c9a84c]">Reserva confirmada</p><h2 className="mt-2 font-serif text-4xl">Nos vemos pronto.</h2><p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#a0a0a0]">Tu cita ha sido registrada. Te esperamos para disfrutar una experiencia a tu medida.</p><div className="mt-6 grid gap-3 text-left"><div className="flex items-start gap-3 rounded border border-[#c9a84c]/30 bg-[#c9a84c]/10 p-4"><Clock3 className="mt-0.5 shrink-0 text-[#c9a84c]" size={18} /><p className="text-sm leading-6"><strong className="text-[#c9a84c]">{isWalkIn ? 'Atención por orden de llegada' : 'Llega 5 minutos antes de tu cita.'}</strong>{!isWalkIn && ' Si llegas tarde, tu horario pasará a estar disponible para otro cliente.'}</p></div><div className="flex items-start gap-3 rounded border border-[#c9a84c]/30 bg-[#c9a84c]/10 p-4"><CalendarDays className="mt-0.5 shrink-0 text-[#c9a84c]" size={18} /><p className="text-sm leading-6"><strong className="text-[#c9a84c]">Recuerda tu cita:</strong> {dateLabel(appointment.date)}{isWalkIn ? ', te esperamos en la barbería.' : ` a las ${appointment.time}.`}</p></div></div><button onClick={onClose} className="gold-button mx-auto mt-8">Listo</button></div></div>
}
function AdminLogin({ onAccess, onBack }) { const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [loading, setLoading] = useState(false); const submit = async (event) => { event.preventDefault(); if (!isSupabaseConfigured) return; setLoading(true); setError(''); const { error: signInError } = await supabase.auth.signInWithPassword({ email, password }); setLoading(false); if (signInError) setError('No fue posible iniciar sesión. Verifica tus datos.'); else onAccess() }; return <div className="min-h-screen px-5"><header className="mx-auto flex max-w-6xl items-center justify-between border-b border-[#c9a84c]/20 py-5 sm:py-6"><Brand /><button onClick={onBack} className="header-action"><ChevronLeft size={16} /> Volver a agenda</button></header><div className="grid min-h-[calc(100vh-89px)] place-items-center py-8"><form onSubmit={submit} className="w-full max-w-sm border border-[#c9a84c]/30 bg-[#1a1916] p-8 text-center shadow-2xl"><div className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-[#c9a84c] text-[#c9a84c]"><LockKeyhole size={24} /></div><p className="mt-6 font-serif text-3xl italic text-[#f5f5f5]">Acceso administrativo</p><p className="mt-2 text-sm text-[#a0a0a0]">Ingresa con tu cuenta autorizada.</p>{!isSupabaseConfigured ? <p className="mt-6 border border-amber-400/30 bg-amber-400/10 p-3 text-left text-xs leading-5 text-amber-200">Falta configurar Supabase. Consulta el README para añadir las variables de entorno.</p> : <><label className="form-label mt-6 text-left">Correo electrónico<input autoFocus type="email" value={email} onChange={(event) => setEmail(event.target.value)} required className="dark-input" /></label><label className="form-label mt-4 text-left">Contraseña<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required className="dark-input" /></label>{error && <p className="mt-2 text-left text-xs text-red-400">{error}</p>}<button disabled={loading} className="gold-button mt-6 w-full disabled:opacity-50">{loading ? 'Verificando...' : 'Ingresar'} <ChevronRight size={16} /></button></>}</form></div></div> }
export default function App() {
  const [view, setView] = useState('public')
  const [services, setServices] = useState(initialServices)
  const [barbers, setBarbers] = useState(initialBarbers)
  const [appointments, setAppointments] = useState(initialAppointments)
  const [step, setStep] = useState(1)
  const [booking, setBooking] = useState({ service: null, barber: null, date: bookingDates.find((date) => !isSunday(date)), time: null, name: '', phone: '' })
  const [success, setSuccess] = useState(false)
  const [session, setSession] = useState(null)
  const [occupiedTimes, setOccupiedTimes] = useState([])
  const [availabilityLoading, setAvailabilityLoading] = useState(false)
  const [availabilityError, setAvailabilityError] = useState('')
  const [bookingSettings, setBookingSettings] = useState({ limitMonths: false, maxMonths: 2 })
  const [closedDates, setClosedDates] = useState([])
  const [monthlySchedules, setMonthlySchedules] = useState(() => readLocalSchedules())
  const availabilityRequest = useRef(0)
  const activeBookingTimes = getMonthTimes((booking.date || todayValue).slice(0, 7), monthlySchedules)

  const loadCatalog = async () => {
    if (!supabase) return
    const [{ data: serviceRows }, { data: barberRows }] = await Promise.all([
      supabase.from('services').select('*').order('name'),
      supabase.from('barbers').select('*').order('name'),
    ])
    if (serviceRows) setServices(serviceRows.map(toService))
    if (barberRows) setBarbers(barberRows.map(toBarber))
  }
  const loadBookingData = async () => {
    if (!supabase) return
    const [{ data: settings, error: settingsError }, { data: dates, error: datesError }, { data: monthRows, error: monthError }] = await Promise.all([
      supabase.from('booking_settings').select('limit_months, max_months').eq('id', 1).maybeSingle(),
      supabase.from('closed_dates').select('date').order('date'),
      supabase.from('monthly_schedules').select('month_start, times'),
    ])
    if (settingsError) console.error('No fue posible cargar la configuración de citas.', settingsError)
    else if (settings) setBookingSettings({ limitMonths: settings.limit_months, maxMonths: settings.max_months })
    if (datesError) console.error('No fue posible cargar las fechas no laborables.', datesError)
    else setClosedDates((dates || []).map((item) => item.date))
    if (!monthError && Array.isArray(monthRows)) {
      const fromDb = {}
      for (const row of monthRows) {
        const key = String(row.month_start || '').slice(0, 7)
        const cleaned = sortTimes(row.times)
        if (/^\d{4}-\d{2}$/.test(key) && cleaned.length > 0) fromDb[key] = cleaned
      }
      setMonthlySchedules((prev) => {
        const merged = { ...prev, ...fromDb }
        writeLocalSchedules(merged)
        return merged
      })
    }
  }
  const saveMonthlySchedule = async (month, nextTimes) => {
    const cleaned = sortTimes(nextTimes)
    if (!/^\d{4}-\d{2}$/.test(month) || cleaned.length === 0) {
      window.alert('Selecciona al menos un horario válido.')
      return false
    }
    const updatedMap = { ...monthlySchedules, [month]: cleaned }
    setMonthlySchedules(updatedMap)
    writeLocalSchedules(updatedMap)
    if (!supabase) {
      window.alert('Se guardaron los horarios del mes.')
      return true
    }
    const { error } = await supabase.from('monthly_schedules').upsert({ month_start: `${month}-01`, times: cleaned }, { onConflict: 'month_start' })
    if (error) {
      if (['PGRST205', '42P01'].includes(error.code)) {
        window.alert('Horarios guardados en este dispositivo. Para que todos los clientes vean los cambios personalizados, ejecuta supabase/migrations/20261129_monthly_schedules.sql en el SQL Editor de Supabase.')
        return true
      }
      window.alert(`No fue posible guardar los horarios del mes. ${error.message}`)
      await loadBookingData()
      return false
    }
    window.alert('Se guardaron los horarios del mes.')
    return true
  }
  const saveBookingSettings = async (settings) => {
    const normalized = { limitMonths: settings.limitMonths, maxMonths: Math.min(12, Math.max(1, Number(settings.maxMonths) || 1)) }
    if (!supabase) { setBookingSettings(normalized); return true }
    const { error } = await supabase.from('booking_settings').upsert({ id: 1, limit_months: normalized.limitMonths, max_months: normalized.maxMonths })
    if (error) { window.alert(`No fue posible guardar el límite de citas. ${error.message}`); await loadBookingData(); return false }
    setBookingSettings(normalized)
    window.alert('Se guardó el límite de meses para agendar.')
    return true
  }
  const addClosedDate = async (date) => {
    if (!supabase) { setClosedDates((dates) => [...new Set([...dates, date])].sort()); return true }
    const { error } = await supabase.from('closed_dates').insert({ date })
    if (error) { window.alert(error.code === '23505' ? 'Esa fecha ya está desactivada.' : `No fue posible desactivar la fecha. ${error.message}`); return false }
    setClosedDates((dates) => [...new Set([...dates, date])].sort())
    return true
  }
  const removeClosedDate = async (date) => {
    if (!supabase) { setClosedDates((dates) => dates.filter((item) => item !== date)); return }
    const { error } = await supabase.from('closed_dates').delete().eq('date', date)
    if (error) { window.alert(`No fue posible volver a habilitar la fecha. ${error.message}`); return }
    setClosedDates((dates) => dates.filter((item) => item !== date))
  }
  const loadOccupiedTimes = async (date, barberId) => {
    const requestId = ++availabilityRequest.current
    setAvailabilityLoading(true)
    setAvailabilityError('')
    setOccupiedTimes([])
    const selectedBarber = barbers.find((item) => item.id === barberId) || (barbers.length === 1 ? barbers[0] : null)
    if (!selectedBarber) {
      setAvailabilityLoading(false)
      return
    }
    const slotList = getMonthTimes((date || todayValue).slice(0, 7), monthlySchedules)
    if (!supabase) {
      const dayAppointments = appointments.filter((item) => item.date === date && item.barber === selectedBarber.name && item.status !== 'cancelada' && item.time !== walkInLabel)
      setOccupiedTimes(dayAppointments.flatMap((item) => requiredSlots(item.time, services.find((service) => service.name === item.service)?.duration || 30, slotList)))
      setAvailabilityLoading(false)
      return
    }
    const { data, error } = await supabase.rpc('booked_appointment_times', { selected_date: date, selected_barber: selectedBarber.name })
    if (requestId !== availabilityRequest.current) return
    if (error) {
      console.error('No fue posible consultar los horarios reservados.', error)
      setAvailabilityError('No se pudo consultar la disponibilidad. Actualiza la base de datos y vuelve a intentarlo.')
      setAvailabilityLoading(false)
      return
    }
    setOccupiedTimes((data || []).flatMap((item) => requiredSlots(item.appointment_time, item.duration || 30, slotList)))
    setAvailabilityLoading(false)
  }

  const loadAppointments = async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('appointments').select('*').order('appointment_date').order('appointment_time')
    if (!error) setAppointments(data.map(toAppointment))
  }
  const saveAppointment = async (appointment) => {
    if (!supabase) {
      setAppointments((items) => [appointment, ...items])
      return appointment
    }
    const { error } = await supabase.from('appointments').insert({
      client_name: appointment.client, phone: appointment.phone, service: appointment.service,
      barber: appointment.barber, appointment_date: appointment.date, appointment_time: appointment.time,
      status: appointment.status, price: appointment.price,
    })
    if (error) {
      const message = error.code === '23505' || error.code === '23P01'
        ? 'Ese horario acaba de ocuparse con este barbero. Elige otro para continuar.'
        : error.code === '23514'
          ? 'La fecha ya no está disponible o quedó fuera del periodo permitido para reservar.'
          : `No fue posible guardar tu cita. ${error.message || 'Inténtalo de nuevo.'}`
      window.alert(message)
      await loadOccupiedTimes(appointment.date, barbers.find((item) => item.name === appointment.barber)?.id)
      return null
    }
    await loadOccupiedTimes(appointment.date, barbers.find((item) => item.name === appointment.barber)?.id)
    return appointment
  }
  const updateAppointment = async (id, status) => {
    if (!supabase) { setAppointments((items) => items.map((item) => item.id === id ? { ...item, status } : item)); return }
    const { data, error } = await supabase.from('appointments').update({ status }).eq('id', id).select().single()
    if (error) {
      window.alert(
        error.code === '23505' || error.code === '23P01'
          ? 'No fue posible restaurar la cita porque otro cliente ya reservó ese mismo horario.'
          : `No fue posible actualizar el estado de la cita. ${error.message || ''}`
      )
      return
    }
    setAppointments((items) => items.map((item) => item.id === id ? toAppointment(data) : item))
  }
  const saveCatalogItem = async (type, item) => {
    if (!supabase) return { ...item, id: item.id || Date.now() }
    const table = type === 'service' ? 'services' : 'barbers'
    const payload = type === 'service' ? { name: item.name, price: item.price, duration: item.duration, active: item.active } : { name: item.name, specialty: item.specialty, initials: item.initials, color: item.color, is_apprentice: item.isApprentice }
    const run = (body) => item.id ? supabase.from(table).update(body).eq('id', item.id).select().single() : supabase.from(table).insert(body).select().single()
    let { data, error } = await run(payload)
    if (error && type === 'barber' && (error.code === '42703' || /is_apprentice/i.test(error.message || ''))) {
      const { is_apprentice, ...fallbackPayload } = payload
      ;({ data, error } = await run(fallbackPayload))
      if (!error) window.alert('El barbero se guardó, pero falta actualizar la base de datos para soportar la etiqueta de "Aprendiz". Ejecuta de nuevo supabase/schema.sql en tu proyecto de Supabase.')
    }
    if (error) { window.alert(`No fue posible guardar los cambios. ${error.message || ''}`); return null }
    return type === 'service' ? toService(data) : toBarber({ ...data, is_apprentice: data.is_apprentice ?? item.isApprentice })
  }
  const deleteCatalogItem = async (type, id) => {
    if (!supabase) return true
    const { error } = await supabase.from(type === 'service' ? 'services' : 'barbers').delete().eq('id', id)
    if (error) { window.alert('No fue posible eliminar el registro.'); return false }
    return true
  }
  const clearCancelledAppointments = async () => {
    if (!window.confirm('¿Eliminar todas las citas canceladas? Esta acción no se puede deshacer.')) return
    if (!supabase) { setAppointments((items) => items.filter((item) => item.status !== 'cancelada')); return }
    const { error } = await supabase.from('appointments').delete().eq('status', 'cancelada')
    if (error) { window.alert('No fue posible eliminar las citas canceladas.'); return }
    setAppointments((items) => items.filter((item) => item.status !== 'cancelada'))
  }
  const deleteAppointment = async (id) => {
    if (!supabase) { setAppointments((items) => items.filter((item) => item.id !== id)); return true }
    const { error } = await supabase.from('appointments').delete().eq('id', id)
    if (error) { window.alert('No fue posible eliminar la cita.'); return false }
    setAppointments((items) => items.filter((item) => item.id !== id))
    return true
  }

  useEffect(() => {
    if (!supabase) return undefined
    loadCatalog()
    loadBookingData()
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession))
    return () => listener.subscription.unsubscribe()
  }, [])
  useEffect(() => { if (session) loadAppointments() }, [session])
  useEffect(() => { loadOccupiedTimes(booking.date, booking.barber) }, [booking.date, booking.barber, barbers, services, appointments, monthlySchedules])

  const leaveAdmin = async () => { if (supabase) await supabase.auth.signOut(); setView('public') }
  return <main className="min-h-screen bg-[#0f0e0c] text-[#f5f5f5] antialiased">{view === 'public' ? <PublicBooking {...{ services, barbers, step, setStep, booking, setBooking, success, setSuccess, saveAppointment, occupiedTimes, availabilityLoading, availabilityError, bookingSettings, closedDates, activeTimes: activeBookingTimes }} onAdminOpen={() => setView('admin-login')} /> : session ? <AdminPanel {...{ services, setServices, barbers, setBarbers, appointments, setAppointments, updateAppointment, saveCatalogItem, deleteCatalogItem, clearCancelledAppointments, deleteAppointment, bookingSettings, setBookingSettings, saveBookingSettings, closedDates, addClosedDate, removeClosedDate, monthlySchedules, saveMonthlySchedule }} onExit={leaveAdmin} /> : <AdminLogin onAccess={() => setView('admin')} onBack={() => setView('public')} />}</main>
}
