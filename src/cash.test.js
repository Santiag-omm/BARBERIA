import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cashPeriod } from './cash.js'

test('periodos diarios, semanas de lunes a domingo y meses', () => {
  assert.deepEqual(cashPeriod('2026-12-01', 'day'), { start: '2026-12-01', end: '2026-12-01' })
  assert.deepEqual(cashPeriod('2026-01-04', 'week'), { start: '2025-12-29', end: '2026-01-04' })
  assert.deepEqual(cashPeriod('2026-01-05', 'week'), { start: '2026-01-05', end: '2026-01-11' })
  assert.deepEqual(cashPeriod('2028-02-29', 'month'), { start: '2028-02-01', end: '2028-02-29' })
  assert.throws(() => cashPeriod('2026-12-01', 'year'))
})
