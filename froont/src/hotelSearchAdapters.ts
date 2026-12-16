import type { CreateHotelPayload, HotelSearchOffer, HotelSearchParams } from './services/frontendApi'
function utcToday(): string {
  return new Date().toISOString().slice(0, 10)
}

export function suggestedHotelCity(destination: string): string {
  return destination.split(',')[0]?.trim() || ''
}

export function addUtcDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return ''
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}

export function initialHotelDates(tripStart: string, tripEnd: string, today = utcToday()) {
  const check_in = tripStart && tripStart > today ? tripStart : today
  const check_out = tripEnd && tripEnd > check_in ? tripEnd : addUtcDays(check_in, 1)
  return { check_in, check_out }
}

export function validateHotelSearch(
  params: HotelSearchParams,
  tripStart?: string,
  tripEnd?: string,
  today = utcToday(),
): HotelSearchParams {
  const query = { ...params, city: params.city.trim() }
  if (query.city.length < 2 || query.city.length > 120) throw new Error('Укажите город проживания (от 2 до 120 символов).')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(query.check_in) || !/^\d{4}-\d{2}-\d{2}$/.test(query.check_out)) {
    throw new Error('Укажите корректные даты заселения и выезда.')
  }
  if (query.check_in < today) throw new Error('Дата заселения должна быть сегодня или позже.')
  const nights = Math.round((Date.parse(`${query.check_out}T00:00:00Z`) - Date.parse(`${query.check_in}T00:00:00Z`)) / 86400000)
  if (!Number.isFinite(nights) || nights < 1 || nights > 60) throw new Error('Выберите проживание от 1 до 60 ночей.')
  if (tripStart && query.check_in < tripStart || tripEnd && query.check_out > addUtcDays(tripEnd, 1)) {
    throw new Error('Проживание должно входить в даты поездки (выезд возможен на следующий день после окончания).')
  }
  if (!Number.isInteger(query.guests) || query.guests < 1 || query.guests > 8 ||
      !Number.isInteger(query.rooms) || query.rooms < 1 || query.rooms > 4 || query.guests > query.rooms * 4) {
    throw new Error('Укажите 1–8 гостей, 1–4 номера и не более четырёх гостей на номер.')
  }
  if (!Number.isInteger(query.max_results) || query.max_results < 1 || query.max_results > 20) {
    throw new Error('Количество результатов должно быть от 1 до 20.')
  }
  return query
}

// Search metadata (amenities, demo_rating, is_test_data) is not accepted by
// strict Pydantic CreateHotelPayload and is intentionally stripped.
export function hotelSearchOfferToSavedPayload(offer: HotelSearchOffer): CreateHotelPayload {
  return {
    provider: offer.provider,
    provider_hotel_id: offer.provider_hotel_id,
    provider_offer_id: offer.provider_offer_id,
    name: offer.name,
    address: offer.address,
    check_in: offer.check_in,
    check_out: offer.check_out,
    guests: offer.guests,
    rooms: offer.rooms,
    nightly_price: offer.nightly_price,
    total_price: offer.total_price,
    currency: offer.currency,
    booking_url: offer.booking_url,
  }
}
