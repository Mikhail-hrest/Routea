import type { CreateFlightPayload, FlightSearchOffer, FlightSearchParams } from './services/frontendApi'

const cityAirportCodes: Record<string, string> = {
  'москва': 'SVO',
  'санкт-петербург': 'LED',
  'нижний новгород': 'GOJ',
  'казань': 'KZN',
  'сочи': 'AER',
  'калининград': 'KGD',
  'владивосток': 'VVO',
  'рим': 'FCO',
  'милан': 'MXP',
  'париж': 'CDG',
  'барселона': 'BCN',
  'мадрид': 'MAD',
  'лиссабон': 'LIS',
  'стамбул': 'IST',
  'дубай': 'DXB',
  'тбилиси': 'TBS',
  'ереван': 'EVN',
  'токио': 'HND',
  'сеул': 'ICN',
  'берлин': 'BER',
  'прага': 'PRG',
  'вена': 'VIE',
  'амстердам': 'AMS',
  'лондон': 'LHR',
}

// A suggestion, never a geocoder. The user can freely correct both IATA codes.
export function suggestAirport(city: string, fallback: string): string {
  const normalized = city.trim().toLowerCase().split(',')[0].trim()
  if (/^[a-z]{3}$/i.test(normalized)) return normalized.toUpperCase()
  return cityAirportCodes[normalized] ?? fallback
}

export function utcToday(): string {
  return new Date().toISOString().slice(0, 10)
}

export function initialDepartureDate(tripStart: string): string {
  const today = utcToday()
  return tripStart && tripStart > today ? tripStart : today
}

export function validateFlightSearch(
  params: FlightSearchParams,
  tripStart?: string,
  tripEnd?: string,
  today = utcToday(),
): FlightSearchParams {
  const query = {
    ...params,
    origin: params.origin.trim().toUpperCase(),
    destination: params.destination.trim().toUpperCase(),
  }
  if (!/^[A-Z]{3}$/.test(query.origin) || !/^[A-Z]{3}$/.test(query.destination)) {
    throw new Error('Введите трёхбуквенные коды IATA, например SVO и LED.')
  }
  if (query.origin === query.destination) throw new Error('Аэропорты отправления и прибытия должны различаться.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(query.departure_date) || query.departure_date < today) {
    throw new Error('Дата вылета должна быть сегодня или позже.')
  }
  if (tripStart && query.departure_date < tripStart || tripEnd && query.departure_date > tripEnd) {
    throw new Error('Дата вылета должна попадать в даты выбранной поездки. Для прошедшей поездки создайте новую.')
  }
  if (!Number.isInteger(query.passengers) || query.passengers < 1 || query.passengers > 6) {
    throw new Error('Количество пассажиров должно быть от 1 до 6.')
  }
  return query
}

// Search-only fields (stops, operating_carriers, is_test_data) must NOT be sent
// to the strict POST /trips/{trip_id}/flights Pydantic schema.
export function searchOfferToSavedPayload(offer: FlightSearchOffer): CreateFlightPayload {
  return {
    provider: offer.provider,
    provider_offer_id: offer.provider_offer_id,
    airline: offer.airline,
    flight_number: offer.flight_number,
    origin: offer.origin,
    destination: offer.destination,
    departure_at: offer.departure_at,
    arrival_at: offer.arrival_at,
    passengers: offer.passengers,
    total_price: offer.total_price,
    currency: offer.currency,
    booking_url: offer.booking_url,
  }
}

export function flightDuration(departure: string, arrival: string): string {
  const minutes = Math.max(0, Math.round((Date.parse(arrival) - Date.parse(departure)) / 60000))
  return `${Math.floor(minutes / 60)} ч ${String(minutes % 60).padStart(2, '0')} мин`
}

export function utcClock(iso: string): string {
  return new Date(iso).toISOString().slice(11, 16)
}
