import assert from 'node:assert/strict'
import {
  demoFlightPayload,
  demoHotelPayload,
  flightFromSaved,
  hotelFromSaved,
  stayNights,
} from '../src/offerAdapters.ts'

const trip = {
  id: 'trip-one', name: 'Поездка в Нижний Новгород', destination: 'Нижний Новгород, Россия',
  startDate: '2026-11-20', endDate: '2026-12-04', currency: 'RUB', budget: 200000,
}
const flight = { id: 1, airline: 'Demo Air', departure: '23:30', arrival: '01:05', price: 5200 }
const hotel = { id: 2, name: 'Demo Hotel', address: 'Via Cavour, 2', price: 1200 }

const flightBody = demoFlightPayload(flight, trip, 'Москва')
assert.equal(flightBody.provider_offer_id, 'demo-flight-1')
assert.equal(flightBody.departure_at, '2026-11-20T23:30:00.000Z')
assert.equal(flightBody.arrival_at, '2026-11-21T01:05:00.000Z')
assert.equal(flightBody.booking_url, null)
assert.equal(stayNights(trip.startDate, trip.endDate), 14)
const hotelBody = demoHotelPayload(hotel, trip)
assert.equal(hotelBody.total_price, '16800.00')
assert.equal(hotelBody.check_out, '2026-12-04')
assert.equal(demoHotelPayload(hotel, { ...trip, endDate: trip.startDate }).check_out, '2026-11-21')

// Run the actual HTTP client against an in-memory FastAPI-compatible mock.
const storage = new Map([['routea_access_token', 'test-access-token']])
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
}

globalThis.window = globalThis
const records = { flights: new Map(), hotels: new Map() }
let sequence = 0
const requests = []
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
globalThis.fetch = async (url, options = {}) => {
  const method = options.method ?? 'GET'
  const path = new URL(url).pathname
  requests.push(`${method} ${path}`)
  assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer test-access-token')
  const match = path.match(/^\/api\/v1\/trips\/([^/]+)\/(flights|hotels)(?:\/([^/]+))?$/)
  assert(match, `Unknown endpoint: ${path}`)
  const [, tripId, kind, offerId] = match
  const collection = records[kind]
  const key = `${tripId}:`
  if (method === 'GET') return json([...collection.entries()].filter(([id]) => id.startsWith(key)).map(([, value]) => value))
  if (method === 'POST') {
    const body = JSON.parse(options.body)
    assert(!('trip_id' in body))
    const id = `saved-${++sequence}`
    const offer = {
      id, trip_id: tripId, ...body,
      quoted_at: '2026-12-03T00:00:00Z', created_at: '2026-12-03T00:00:00Z', updated_at: '2026-12-03T00:00:00Z',
    }
    collection.set(`${tripId}:${id}`, offer)
    return json(offer, 201)
  }
  if (method === 'DELETE') {
    if (!collection.delete(`${tripId}:${offerId}`)) return json({ detail: 'Not found' }, 404)
    return new Response(null, { status: 204 })
  }
  throw Error(`Unexpected method ${method}`)
}

const { frontendApi, ApiError } = await import('../src/services/frontendApi.ts')
assert.deepEqual(await frontendApi.listSavedFlights(trip.id), [])
const createdFlight = await frontendApi.createSavedFlight(trip.id, flightBody)
const createdHotel = await frontendApi.createSavedHotel(trip.id, hotelBody)
assert.equal((await frontendApi.listSavedFlights(trip.id))[0].id, createdFlight.id)
assert.equal((await frontendApi.listSavedHotels(trip.id))[0].id, createdHotel.id)
assert.deepEqual(await frontendApi.listSavedFlights('another-trip'), [])
assert.equal(flightFromSaved(createdFlight).savedId, createdFlight.id)
assert.equal(hotelFromSaved(createdHotel).total, 16800)
await frontendApi.deleteSavedFlight(trip.id, createdFlight.id)
await frontendApi.deleteSavedHotel(trip.id, createdHotel.id)
assert.deepEqual(await frontendApi.listSavedFlights(trip.id), [])
assert.deepEqual(await frontendApi.listSavedHotels(trip.id), [])
let protectedNotFound = false
try { await frontendApi.deleteSavedFlight('another-trip', createdFlight.id) }
catch (caught) { protectedNotFound = caught instanceof ApiError && caught.status === 404 }
assert(protectedNotFound)
assert(requests.some((value) => value.startsWith('POST /api/v1/trips/trip-one/flights')))
console.log('Saved offers: payloads, price/date calculation, GET/POST/DELETE, trip isolation — OK')
