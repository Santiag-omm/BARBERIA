export function cashPeriod(date, type) {
  const selected = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(selected.getTime())) throw new Error('Fecha inválida')
  const start = new Date(selected)
  const end = new Date(selected)
  if (type === 'week') {
    start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7)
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
