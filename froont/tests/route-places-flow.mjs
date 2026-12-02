import assert from 'node:assert/strict'
import { flattenSavedPlaces, sameCatalogPlace, enrichSavedPlace } from '../src/placeAdapters.ts'

const trips = new Map([
  ['trip-one', ['day-one', 'day-two']],
  ['trip-two', ['day-other']],
])
const records = new Map()
const requests = []
let nextId = 0
let failSourceDelete = false
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const key = (trip, day) => `${trip}:${day}`
const getRows = (trip, day) => records.get(key(trip, day)) ?? []
const storeRows = (trip, day, value) => records.set(key(trip, day), value)
const storage = new Map([['routea_access_token', 'test-access-token']])
globalThis.localStorage = {
  getItem: (id) => storage.get(id) ?? null,
  setItem: (id, value) => storage.set(id, String(value)),
  removeItem: (id) => storage.delete(id),
}

globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method ?? 'GET'
  const path = new URL(url).pathname
  requests.push(`${method} ${path}`)
  assert.equal(new Headers(opts.headers).get('Authorization'), 'Bearer test-access-token')
  const match = path.match(/^\/api\/v1\/trips\/([^/]+)\/days(?:\/([^/]+)\/places(?:\/([^/]+))?)?$/)
  assert(match, `Unexpected URL: ${path}`)
  const [, trip, day, place] = match
  if (!trips.has(trip)) return json({ detail: 'Not found' }, 404)
  if (!day && method === 'GET') return json(trips.get(trip).map((id, i) => ({ id, trip_id: trip, day_date: `2027-06-0${i + 1}` })))
  if (!trips.get(trip).includes(day)) return json({ detail: 'Not found' }, 404)
  if (method === 'GET' && !place) return json(getRows(trip, day))
  if (method === 'POST' && !place) {
    const body = JSON.parse(opts.body)
    assert.deepEqual(Object.keys(body).sort(), ['address', 'name', 'note'])
    const result = {
      id: `place-${++nextId}`, trip_day_id: day, position: getRows(trip, day).length + 1,
      planned_time: null, created_at: '2027-06-01T10:00:00Z', updated_at: '2027-06-01T10:00:00Z',
      ...body,
    }
    storeRows(trip, day, [...getRows(trip, day), result])
    return json(result, 201)
  }
  if (method === 'DELETE' && place) {
    if (failSourceDelete && day === 'day-one') return json({ detail: 'blocked' }, 500)
    const before = getRows(trip, day)
    if (!before.some((row) => row.id === place)) return json({ detail: 'Not found' }, 404)
    storeRows(trip, day, before.filter((row) => row.id !== place))
    return new Response(null, { status: 204 })
  }
  throw Error(`Unexpected operation ${method} ${path}`)
}

const { frontendApi, ApiError } = await import('../src/services/frontendApi.ts')
const days = await frontendApi.listTripDays('trip-one')
assert.equal(days.length, 2)
const first = await frontendApi.createDayPlace('trip-one', days[0].id, {
  name: 'Парк', address: 'Лесная улица, 4', note: 'Прогуляться',
})
const second = await frontendApi.createDayPlace('trip-one', days[0].id, {
  name: 'Музей', address: null, note: 'Купить билет',
})
const rows = await Promise.all(days.map((day) => frontendApi.listDayPlaces('trip-one', day.id)))
const mapped = flattenSavedPlaces(days, rows)
assert.equal(mapped.length, 2)
assert.equal(mapped[0].savedId, first.id)
assert.equal(mapped[0].day, 1)
assert.equal(mapped[0].title, 'Парк')
assert.equal(mapped[0].lat, undefined)
assert.equal(sameCatalogPlace(mapped[0], { id: 123, title: 'Парк', category: 'Достопримечательности', distance: '500 м', note: '', lat: 50, lon: 30, address: 'Лесная улица, 4' }), true)
assert.deepEqual([enrichSavedPlace(mapped[0], [{ id: 123, title: 'Парк', category: 'Достопримечательности', distance: '500 м', note: '', lat: 50, lon: 30, address: 'Лесная улица, 4' }]).lat], [50])
assert.equal(enrichSavedPlace(mapped[0], []).lat, undefined)
assert.deepEqual(await frontendApi.listDayPlaces('trip-two', 'day-other'), [])

// Move to another day is persisted as create + delete in the existing API.
const transferred = await frontendApi.moveDayPlace('trip-one', 'day-one', 'day-two', first.id, {
  name: first.name, address: first.address, note: first.note,
})
assert.equal(transferred.trip_day_id, 'day-two')
assert.deepEqual(getRows('trip-one', 'day-one').map((p) => p.name), ['Музей'])
assert.deepEqual(getRows('trip-one', 'day-two').map((p) => p.name), ['Парк'])

// Failed source DELETE should roll back the new target copy.
failSourceDelete = true
let failed = false
try {
  await frontendApi.moveDayPlace('trip-one', 'day-one', 'day-two', second.id, {
    name: second.name, address: second.address, note: second.note,
  })
} catch (error) { failed = error instanceof ApiError && error.status === 500 }
assert(failed)
assert.deepEqual(getRows('trip-one', 'day-one').map((p) => p.name), ['Музей'])
assert.deepEqual(getRows('trip-one', 'day-two').map((p) => p.name), ['Парк'])
failSourceDelete = false
await frontendApi.deleteDayPlace('trip-one', 'day-one', second.id)
assert.equal((await frontendApi.listDayPlaces('trip-one', 'day-one')).length, 0)
assert(requests.some((str) => str.startsWith('POST /api/v1/trips/trip-one/days/day-one/places')))
console.log('Route places: GET/POST/DELETE, day transfer + rollback, trip isolation, restored list — OK')
