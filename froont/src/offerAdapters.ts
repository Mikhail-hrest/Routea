import type { Flight, HotelOption } from './TripPlanner'
import type {
  CreateFlightPayload,
  CreateHotelPayload,
  SavedFlight,
  SavedHotel,
  TripRecord,
} from './services/frontendApi'

export function formatOfferPrice(amount: number | string, currency: string): string {
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(amount))
}

// UTC is explicit here: the demo catalogue does not provide airport time zones.
// Real flight-search providers must return time-zone-aware timestamps instead.
export function demoFlightPayload(flight: Flight, trip: TripRecord, origin: string): CreateFlightPayload {
  const departure = new Date(`${trip.startDate}T${flight.departure}:00Z`)
  const arrival = new Date(`${trip.startDate}T${flight.arrival}:00Z`)
  if (arrival <= departure) arrival.setUTCDate(arrival.getUTCDate() + 1)

  return {
    provider: 'demo',
    provider_offer_id: `demo-flight-${flight.id}`,
    airline: flight.airline,
    flight_number: null,
    origin: origin.trim() || 'Не указан',
    destination: trip.destination,
    departure_at: departure.toISOString(),
    arrival_at: arrival.toISOString(),
    passengers: 1,
    total_price: flight.price.toFixed(2),
    currency: 'RUB',
    booking_url: null,
  }
}

export function stayNights(start: string, end: string): number {
  const difference = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)
  return Math.max(1, Math.round(difference / 86400000))
}

export function demoHotelPayload(hotel: HotelOption, trip: TripRecord): CreateHotelPayload {
  const nights = stayNights(trip.startDate, trip.endDate)
  const checkout = new Date(`${trip.startDate}T00:00:00Z`)
  checkout.setUTCDate(checkout.getUTCDate() + nights)

  return {
    provider: 'demo',
    provider_hotel_id: `demo-hotel-${hotel.id}`,
    provider_offer_id: `demo-hotel-${hotel.id}`,
    name: hotel.name,
    address: hotel.address,
    check_in: trip.startDate,
    check_out: checkout.toISOString().slice(0, 10),
    guests: 1,
    rooms: 1,
    nightly_price: hotel.price.toFixed(2),
    total_price: (hotel.price * nights).toFixed(2),
    currency: 'RUB',
    booking_url: null,
  }
}

export function flightFromSaved(saved: SavedFlight): Flight {
  const minutes = Math.max(0, Math.round((Date.parse(saved.arrival_at) - Date.parse(saved.departure_at)) / 60000))
  return {
    id: saved.id,
    savedId: saved.id,
    airline: saved.airline,
    logo: saved.airline.slice(0, 2).toUpperCase(),
    // These are UTC clock values, not the airports' local times.
    departure: new Date(saved.departure_at).toISOString().slice(11, 16),
    arrival: new Date(saved.arrival_at).toISOString().slice(11, 16),
    duration: `${Math.floor(minutes / 60)} ч ${String(minutes % 60).padStart(2, '0')} мин`,
    price: Number(saved.total_price),
    currency: saved.currency,
    stops: 'Сохранённый рейс',
  }
}

export function hotelFromSaved(saved: SavedHotel): HotelOption {
  return {
    id: saved.id,
    savedId: saved.id,
    name: saved.name,
    rating: 0,
    reviews: 0,
    price: Number(saved.nightly_price ?? (Number(saved.total_price) / stayNights(saved.check_in, saved.check_out))),
    total: Number(saved.total_price),
    currency: saved.currency,
    address: saved.address || saved.name,
    imagePosition: 'center',
    district: '',
    amenities: [],
  }
}
