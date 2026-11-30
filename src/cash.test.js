import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCashReport, cashPeriod, shiftPeriodDate } from './cash.js'

test('periodos diarios, semanas de lunes a domingo y meses', () => {
  assert.deepEqual(cashPeriod('2026-12-01', 'day'), { start: '2026-12-01', end: '2026-12-01' })
  assert.deepEqual(cashPeriod('2026-01-04', 'week'), { start: '2025-12-29', end: '2026-01-04' })
  assert.deepEqual(cashPeriod('2026-01-05', 'week'), { start: '2026-01-05', end: '2026-01-11' })
  assert.deepEqual(cashPeriod('2028-02-29', 'month'), { start: '2028-02-01', end: '2028-02-29' })
  assert.equal(shiftPeriodDate('2026-11-29', 'day', 1), '2026-11-30')
  assert.equal(shiftPeriodDate('2026-11-29', 'month', 1), '2026-12-29')
  assert.throws(() => cashPeriod('2026-12-01', 'year'))
})

test('reporte detallado agrupa por barbero y servicio', () => {
  const sample = [
    { id: 1, client: 'Ana', service: 'Corte Natural', barber: 'Jackie Ramos', date: '2026-12-02', time: '10:30', status: 'completada', price: 120 },
    { id: 2, client: 'Luis', service: 'Corte y Barba', barber: 'Jackie Ramos', date: '2026-12-02', time: '5:30', status: 'completada', price: 180 },
    { id: 3, client: 'Pedro', service: 'Corte Natural', barber: 'Carlos', date: '2026-12-02', time: '6:00', status: 'confirmada', price: 120 },
    { id: 4, client: 'Juan', service: 'Corte Natural', barber: 'Carlos', date: '2026-12-03', time: '11:00', status: 'completada', price: 120 },
  ]
  const report = buildCashReport(sample, { start: '2026-12-02', end: '2026-12-02' })
  assert.equal(report.income, 300)
  assert.equal(report.pendingAmount, 120)
  assert.equal(report.completed.length, 2)
  assert.deepEqual(report.byBarber, [{ name: 'Jackie Ramos', count: 2, total: 300 }])
  assert.deepEqual(report.byService, [
    { name: 'Corte y Barba', count: 1, total: 180 },
    { name: 'Corte Natural', count: 1, total: 120 },
  ])
})
