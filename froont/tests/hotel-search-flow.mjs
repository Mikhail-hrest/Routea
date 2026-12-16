import assert from 'node:assert/strict'
import {
  addUtcDays, hotelSearchOfferToSavedPayload, initialHotelDates,
  suggestedHotelCity, validateHotelSearch,
} from '../src/hotelSearchAdapters.ts'

assert.equal(suggestedHotelCity('Нижний Новгород, Россия'), 'Нижний Новгород')
assert.equal(suggestedHotelCity('  Казань  '), 'Казань')
assert.equal(addUtcDays('2099-01-31', 1), '2099-02-01')
assert.deepEqual(initialHotelDates('2099-01-10', '2099-01-16', '2099-01-01'), {
  check_in: '2099-01-10', check_out: '2099-01-16',
})

const params = {
  city: ' Казань ', check_in: '2099-01-10', check_out: '2099-01-16',
  guests: 2, rooms: 1, max_results: 10, mock_currency: 'RUB',
}
const validated = validateHotelSearch(params, '2099-01-10', '2099-01-16', '2099-01-01')
assert.equal(validated.city, 'Казань')
for (const bad of [
  { ...params, city: ' ' }, { ...params, guests: 0 },
  { ...params, guests: 5 }, { ...params, rooms: 0 },
  { ...params, check_in: '2098-12-30' },
  { ...params, check_out: '2099-01-10' },
  { ...params, check_out: '2099-01-19' },
]) {
  assert.throws(() => validateHotelSearch(bad, '2099-01-10', '2099-01-16', '2099-01-01'))
}

const offer = {
  provider: 'mock', provider_hotel_id: 'mock_hotel_kazan_0',
  provider_offer_id: 'mock_stay_kazan_0', name: 'Routea Demo Garden — Казань',
  address: 'Вымышленный адрес, Казань', check_in: '2099-01-10', check_out: '2099-01-16',
  guests: 2, rooms: 1, nightly_price: '4500.00', total_price: '27000.00',
  currency: 'RUB', booking_url: null, amenities: ['Wi-Fi'], demo_rating: 4.7,
  is_test_data: true,
}
const payload = hotelSearchOfferToSavedPayload(offer)
assert.deepEqual(Object.keys(payload).sort(), [
  'provider', 'provider_hotel_id', 'provider_offer_id', 'name', 'address',
  'check_in', 'check_out', 'guests', 'rooms', 'nightly_price',
  'total_price', 'currency', 'booking_url',
].sort())
assert.equal(payload.total_price, '27000.00')
assert.equal(payload.booking_url, null)

const storage = new Map([['routea_access_token', 'hotel-search-test-token']])
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
}
const requests = []
const rows = new Map()
let searchDown = false
const respond = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})
globalThis.fetch = async (rawUrl, opts = {}) => {
  const url = new URL(rawUrl)
  const method = opts.method ?? 'GET'
  requests.push(`${method} ${url.pathname}`)
  assert.equal(new Headers(opts.headers).get('Authorization'), 'Bearer hotel-search-test-token')
  if (url.pathname === '/api/v1/search/hotels') {
    assert.equal(method, 'GET')
    assert.equal(url.searchParams.get('city'), 'Казань')
    assert.equal(url.searchParams.get('check_in'), '2099-01-10')
    assert.equal(url.searchParams.get('check_out'), '2099-01-16')
    assert.equal(url.searchParams.get('guests'), '2')
    assert.equal(url.searchParams.get('rooms'), '1')
    assert.equal(url.searchParams.get('mock_currency'), 'RUB')
    if (searchDown) return respond({ detail: 'Тестовый поиск недоступен' }, 503)
    return respond({ mode: 'mock', warning: 'Тестовые варианты', is_test_data: true, offers: [offer] })
  }
  if (url.pathname === '/api/v1/trips/one/hotels') {
    if (method === 'POST') {
      assert.deepEqual(JSON.parse(opts.body), payload)
      const saved = { ...payload, id: 'hotel-row-1', trip_id: 'one' }
      rows.set(saved.id, saved)
      return respond(saved, 201)
    }
    if (method === 'GET') return respond([...rows.values()])
  }
  if (url.pathname === '/api/v1/trips/one/hotels/hotel-row-1' && method === 'DELETE') {
    rows.delete('hotel-row-1')
    return new Response(null, { status: 204 })
  }
  throw Error(`Unexpected request: ${method} ${url.pathname}`)
}
const { frontendApi, ApiError } = await import('../src/services/frontendApi.ts')
const found = await frontendApi.searchHotels(validated)
assert.equal(found.offers.length, 1)
const saved = await frontendApi.createSavedHotel('one', hotelSearchOfferToSavedPayload(found.offers[0]))
assert.equal(saved.id, 'hotel-row-1')
assert.equal((await frontendApi.listSavedHotels('one')).length, 1)
await frontendApi.deleteSavedHotel('one', saved.id)
assert.equal((await frontendApi.listSavedHotels('one')).length, 0)
searchDown = true
await assert.rejects(() => frontendApi.searchHotels(validated), (error) => {
  assert(error instanceof ApiError)
  assert.equal(error.status, 503)
  return true
})
assert.deepEqual(requests.filter((r) => r === 'GET /api/v1/search/hotels').length, 2)
console.log('Hotel search: validation, GET, payload filtering, saved POST/GET/DELETE, errors — OK')
