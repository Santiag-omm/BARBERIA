export function cashPeriod(date, type) {
  const selected = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(selected.getTime())) throw new Error('Fecha inválida')
  const start = new Date(selected)
  const end = new Date(selected)
  if (type === 'week') {
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7))
    end.setTime(start.getTime())
    end.setUTCDate(end.getUTCDate() + 6)
  } else if (type === 'month') {
    start.setUTCDate(1)
    end.setUTCMonth(end.getUTCMonth() + 1, 0)
  } else if (type !== 'day') {
    throw new Error('Periodo inválido')
  }
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) }
}

export function shiftPeriodDate(date, type, direction) {
  const current = new Date(`${date}T12:00:00Z`)
  if (type === 'day') current.setUTCDate(current.getUTCDate() + direction)
  else if (type === 'week') current.setUTCDate(current.getUTCDate() + direction * 7)
  else if (type === 'month') {
    const day = current.getUTCDate()
    current.setUTCDate(1)
    current.setUTCMonth(current.getUTCMonth() + direction)
    const maxDay = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0)).getUTCDate()
    current.setUTCDate(Math.min(day, maxDay))
  }
  return current.toISOString().slice(0, 10)
}

export function buildCashReport(appointments, period) {
  const inPeriod = appointments.filter((item) => item.date >= period.start && item.date <= period.end)
  const completed = inPeriod.filter((item) => item.status === 'completada')
  const pendingOrConfirmed = inPeriod.filter((item) => item.status === 'pendiente' || item.status === 'confirmada')
  const cancelled = inPeriod.filter((item) => item.status === 'cancelada')

  const income = completed.reduce((sum, item) => sum + (Number(item.price) || 0), 0)
  const pendingAmount = pendingOrConfirmed.reduce((sum, item) => sum + (Number(item.price) || 0), 0)

  const barberMap = new Map()
  const serviceMap = new Map()

  for (const item of completed) {
    const barberName = item.barber || 'Sin asignar'
    const currentBarber = barberMap.get(barberName) || { name: barberName, count: 0, total: 0 }
    currentBarber.count += 1
    currentBarber.total += Number(item.price) || 0
    barberMap.set(barberName, currentBarber)

    const serviceName = item.service || 'Otro servicio'
    const currentService = serviceMap.get(serviceName) || { name: serviceName, count: 0, total: 0 }
    currentService.count += 1
    currentService.total += Number(item.price) || 0
    serviceMap.set(serviceName, currentService)
  }

  const byBarber = [...barberMap.values()].sort((a, b) => b.total - a.total || b.count - a.count)
  const byService = [...serviceMap.values()].sort((a, b) => b.total - a.total || b.count - a.count)

  return {
    completed,
    pendingOrConfirmed,
    cancelledCount: cancelled.length,
    income,
    pendingAmount,
    byBarber,
    byService,
  }
}
