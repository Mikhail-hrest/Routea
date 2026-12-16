import assert from 'node:assert/strict'
import {
  flightDuration, initialDepartureDate, searchOfferToSavedPayload,
  suggestAirport, utcClock, validateFlightSearch,
} from '../src/flightSearchAdapters.ts'

assert.equal(suggestAirport('Москва', 'LED'), 'SVO')
assert.equal(suggestAirport('Нижний Новгород, Россия', 'LED'), 'GOJ')
assert.equal(suggestAirport('CDG', 'SVO'), 'CDG')
assert.equal(suggestAirport('Неизвестный город', 'LED'), 'LED')
assert.equal(initialDepartureDate('2099-01-02'), '2099-01-02')

const params = {
  origin: ' svo ', destination: 'led', departure_date: '2099-01-15',
  passengers: 2, cabin_class: 'economy', max_results: 10, mock_currency: 'RUB',
}
assert.deepEqual(validateFlightSearch(params, '2099-01-01', '2099-01-30', '2099-01-01'), {
  ...params, origin: 'SVO', destination: 'LED',
})
for (const bad of [
  { ...params, origin: 'москва' },
  { ...params, destination: 'SVO' },
  { ...params, departure_date: '2025-01-01' },
  { ...params, departure_date: '2099-02-01' },
  { ...params, passengers: 7 },
]) {
  assert.throws(() => validateFlightSearch(bad, '2099-01-01', '2099-01-30', '2099-01-01'))
}

const offer = {
  provider: 'mock', provider_offer_id: 'mock-offer-1', airline: 'Routea Demo Air',
  flight_number: 'RD101', origin: 'SVO', destination: 'LED',
  departure_at: '2099-01-15T07:40:00Z', arrival_at: '2099-01-15T09:50:00Z',
  passengers: 2, total_price: '11600.00', currency: 'RUB', booking_url: null,
  stops: 0, operating_carriers: ['Routea Demo Air'], is_test_data: true,
}
const savePayload = searchOfferToSavedPayload(offer)
assert.equal(savePayload.provider_offer_id, 'mock-offer-1')
assert.equal(savePayload.passengers, 2)
assert.equal(savePayload.booking_url, null)
assert.deepEqual(Object.keys(savePayload).sort(), [
  'provider', 'provider_offer_id', 'airline', 'flight_number', 'origin', 'destination',
  'departure_at', 'arrival_at', 'passengers', 'total_price', 'currency', 'booking_url',
].sort())
assert.equal(flightDuration(offer.departure_at, offer.arrival_at), '2 ч 10 мин')
assert.equal(utcClock(offer.departure_at), '07:40')

// Exercise the real frontend API client against a controlled HTTP implementation.
const storage = new Map([['routea_access_token', 'flight-search-test-token']])
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
}
const calls = []
const rows = new Map()
const respond = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})
let testServiceDown = false
let recordCounter = 0
globalThis.fetch = async (rawUrl, opts = {}) => {
  const url = new URL(rawUrl)
  const method = opts.method ?? 'GET'
  calls.push({ path: url.pathname, method, params: url.searchParams, body: opts.body })
  assert.equal(new Headers(opts.headers).get('Authorization'), 'Bearer flight-search-test-token')
  if (url.pathname === '/api/v1/search/flights') {
    assert.equal(method, 'GET')
    assert.equal(url.searchParams.get('origin'), 'SVO')
    assert.equal(url.searchParams.get('destination'), 'LED')
    assert.equal(url.searchParams.get('departure_date'), '2099-01-15')
    assert.equal(url.searchParams.get('passengers'), '2')
    assert.equal(url.searchParams.get('mock_currency'), 'RUB')
    if (testServiceDown) return respond({ detail: 'Внешний тестовый API недоступен' }, 502)
    return respond({ mode: 'mock', is_test_data: true, warning: 'Тестовые предложения', offers: [offer] })
  }
  if (/^\/api\/v1\/trips\/trip-one\/flights$/.test(url.pathname)) {
    if (method === 'POST') {
      const payload = JSON.parse(opts.body)
      assert.deepEqual(payload, savePayload)
      const row = { ...payload, id: `row-${++recordCounter}`, trip_id: 'trip-one' }
      rows.set(row.id, row)
      return respond(row, 201)
    }
    if (method === 'GET') return respond([...rows.values()])
  }
  throw Error(`Unexpected request: ${method} ${url.pathname}`)
}

const { frontendApi, ApiError } = await import('../src/services/frontendApi.ts')
const found = await frontendApi.searchFlights(validateFlightSearch(params, '2099-01-01', '2099-01-30', '2099-01-01'))
assert.equal(found.mode, 'mock')
assert.equal(found.offers.length, 1)
const saved = await frontendApi.createSavedFlight('trip-one', searchOfferToSavedPayload(found.offers[0]))
assert.equal(saved.id, 'row-1')
assert.equal((await frontendApi.listSavedFlights('trip-one'))[0].provider_offer_id, offer.provider_offer_id)
testServiceDown = true
await assert.rejects(() => frontendApi.searchFlights(validateFlightSearch(params, '2099-01-01', '2099-01-30', '2099-01-01')), (error) => {
  assert(error instanceof ApiError)
  assert.equal(error.status, 502)
  assert.match(error.message, /недоступен/)
  return true
})
assert.equal(calls.filter((call) => call.path === '/api/v1/search/flights').length, 2)
console.log('Flight search: IATA, dates, timezones, API GET, payload filtering, saved POST/GET, provider errors — OK')
