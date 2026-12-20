import assert from 'node:assert/strict'
import { normalizePartyReport } from '../utils/party-report.ts'

const years = [
  { year: 2025, source: 'revexp', income: 100, expense: 150, net_profit: 900, profit: 900 },
  { year: 2024, source: 'revexp', income: 0, expense: 0 },
  { year: 2023, source: 'revexp', income: 5, expense: ' ', net_profit: 10 },
  { year: 2022, source: 'bdboo', net_profit: 50, available: false },
  { year: 2021, source: 'bdboo', net_profit: 50, currency: 'USD' },
  { year: 2020, source: 'bdboo', net_profit: '1 500 000 000,25' },
]
const report = normalizePartyReport({ sections: { finance: { available: true, data: { years } } } })
assert.deepEqual(report.sections.finance.data.years.map(y => [y.year, y.profit]), [
  [2025, -50], [2024, 0], [2023, null], [2020, 1500000000.25],
])
console.log('PASS: revexp loss, zero, missing input, unavailable year, currency, large amount')
