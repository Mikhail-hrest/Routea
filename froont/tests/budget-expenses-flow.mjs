import assert from 'node:assert/strict'
import { applyTripExpenses, tripBudgetTotals } from '../src/budgetAdapters.ts'

const storage = new Map([['routea_access_token', 'budget-test-token']])
globalThis.localStorage = {
  getItem: (id) => storage.get(id) ?? null,
  setItem: (id, value) => storage.set(id, String(value)),
  removeItem: (id) => storage.delete(id),
}
const rows = new Map([['trip-1', []], ['trip-2', []]])
const calls = []
let next = 0
const response = (data, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), {
  status, headers: status === 204 ? {} : { 'Content-Type': 'application/json' },
})
globalThis.fetch = async (rawUrl, opts = {}) => {
  const method = opts.method ?? 'GET'
  const path = new URL(rawUrl).pathname
  calls.push(`${method} ${path}`)
  assert.equal(new Headers(opts.headers).get('Authorization'), 'Bearer budget-test-token')
  const dayMatch = path.match(/^\/api\/v1\/trips\/(trip-[12])\/days\/([\w-]+)\/places(?:\/([\w-]+))?$/)
  if (dayMatch) {
    const [, trip, day, placeId] = dayMatch
    if (method === 'POST' && !placeId) {
      return response({ id: `moved-place-${++next}`, trip_day_id: day, ...JSON.parse(opts.body) }, 201)
    }
    if (method === 'DELETE' && placeId) {
      // PostgreSQL fk_expenses_place ON DELETE CASCADE.
      rows.set(trip, rows.get(trip).filter((row) => row.place_id !== placeId))
      return response(null, 204)
    }
    throw Error(`Unrecognized place action ${method}`)
  }
  const match = path.match(/^\/api\/v1\/trips\/(trip-[12])\/(expenses(?:\/([\w-]+))?|places\/([\w-]+)\/expense)$/)
  assert(match, `Unsupported request: ${path}`)
  const [, trip, , expenseId, placeId] = match
  const items = rows.get(trip)
  if (method === 'GET') return response(items)
  if (method === 'DELETE') {
    if (!items.some((row) => row.id === expenseId)) return response({ detail: 'Not found' }, 404)
    rows.set(trip, items.filter((row) => row.id !== expenseId))
    return response(null, 204)
  }
  const data = JSON.parse(opts.body)
  if (method === 'POST' || method === 'PUT') {
    const item = {
      id: `expense-${++next}`, trip_id: trip, place_id: placeId ?? null,
      category_code: placeId ? 'ENTERTAINMENT' : data.category_code,
      description: data.note || data.description || `Посещение: Музей`,
      amount: data.amount, currency: 'RUB', expense_date: data.expense_date ?? null,
      created_at: '2027-06-01T10:00:00Z', updated_at: '2027-06-01T10:00:00Z',
    }
    if (placeId) {
      const existing = items.find((row) => row.place_id === placeId)
      if (existing) { Object.assign(existing, item, { id: existing.id }); return response(existing) }
    }
    items.push(item)
    return response(item, method === 'POST' ? 201 : 200)
  }
  if (method === 'PATCH') {
    const found = items.find((item) => item.id === expenseId)
    if (!found) return response({ detail: 'Not found' }, 404)
    Object.assign(found, data)
    return response(found)
  }
  throw Error(`${method} not implemented`)
}
const { frontendApi } = await import('../src/services/frontendApi.ts')
assert.deepEqual(await frontendApi.listTripExpenses('trip-1'), [])
const food = await frontendApi.createTripExpense('trip-1', { category_code: 'FOOD', description: 'Обед', amount: '320.00' })
assert.equal(food.id, 'expense-1')
const museum = await frontendApi.savePlaceExpense('trip-1', 'place-a', '500.00', 'Билеты')
assert.equal(museum.place_id, 'place-a')
const revised = await frontendApi.updateTripExpense('trip-1', food.id, { amount: '400.00' })
assert.equal(revised.amount, '400.00')
assert.equal((await frontendApi.listTripExpenses('trip-1')).length, 2)
assert.equal((await frontendApi.listTripExpenses('trip-2')).length, 0)

const booking = {
  tripName: '', destination: '', origin: '', startDate: '2027-06-01', endDate: '2027-06-07',
  budget: 2000, currency: 'RUB',
  flight: { id: 1, airline: '', logo: '', departure: '', arrival: '', duration: '', price: 600, currency: 'EUR', stops: '' },
  hotel: { id: 1, name: '', rating: 0, reviews: 0, price: 0, total: 700, currency: 'RUB', address: '', imagePosition: '', district: '', amenities: [] },
  places: [{ id: 'place-a', savedId: 'place-a', title: 'Музей', category: 'Достопримечательности', note: '', distance: '' }],
  otherExpenses: 22000,
}
const merged = applyTripExpenses(booking, await frontendApi.listTripExpenses('trip-1'))
assert.equal(merged.otherExpenses, 400)
assert.equal(merged.places[0].plannedCost, 500)
assert.equal(merged.places[0].expenseNote, 'Билеты')
const totals = tripBudgetTotals(merged)
assert.equal(totals.planned, 1600)
assert.equal(totals.flight, 0)  // no invented EUR -> RUB exchange rate
assert.equal(totals.hasUnconvertedOffers, true)
assert.equal(totals.remaining, 400)
const transferred = await frontendApi.moveDayPlace('trip-1', 'day-old', 'day-new', 'place-a',
  { name: 'Музей', address: null, note: null }, { amount: museum.amount, note: 'Билеты' })
const afterTransfer = await frontendApi.listTripExpenses('trip-1')
assert.equal(afterTransfer.filter((row) => row.place_id).length, 1)
assert.equal(afterTransfer.find((row) => row.place_id === transferred.id).amount, '500.00')
const transferOps = calls.slice(-5)
assert(transferOps.some((op) => op.startsWith('PUT /api/v1/trips/trip-1/places/')))
assert(transferOps.some((op) => op.startsWith('DELETE /api/v1/trips/trip-1/days/day-old/places/place-a')))
await frontendApi.deleteTripExpense('trip-1', afterTransfer.find((row) => row.place_id === transferred.id).id)
await frontendApi.deleteTripExpense('trip-1', food.id)
assert.deepEqual(await frontendApi.listTripExpenses('trip-1'), [])
const empty = applyTripExpenses(booking, [])
assert.equal(empty.otherExpenses, 0)
assert.equal(empty.places[0].plannedCost, undefined)
assert(calls.some((call) => call.startsWith('PUT /api/v1/trips/trip-1/places/place-a/expense')))
console.log('Budget: GET/POST/PATCH/PUT/DELETE, trip isolation, place transfer, no fake FX, reload — OK')
