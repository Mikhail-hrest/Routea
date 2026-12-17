import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Building2,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Coffee,
  ExternalLink,
  GripVertical,
  Hotel,
  Landmark,
  MapPin,
  Navigation,
  Plane,
  Plus,
  Search,
  Star,
  Utensils,
  WalletCards,
} from 'lucide-react'
import type { TripDayRecord, SavedFlight, SavedHotel, ExpenseRecord, CreateExpensePayload, UpdateExpensePayload, FlightSearchOffer, FlightSearchParams, FlightSearchResult, HotelSearchOffer, HotelSearchParams, HotelSearchResult } from './services/frontendApi'
import { enrichSavedPlace, sameCatalogPlace } from './placeAdapters'
import { ManualExpensesPanel, PlaceExpenseEditor } from './BudgetExpenses'
import { tripBudgetTotals } from './budgetAdapters'
import { formatOfferPrice, stayNights } from './offerAdapters'
import { flightDuration, initialDepartureDate, suggestAirport, utcClock, utcToday, validateFlightSearch } from './flightSearchAdapters'
import { frontendApi } from './services/frontendApi'
import { initialHotelDates, suggestedHotelCity, validateHotelSearch } from './hotelSearchAdapters'

export type Flight = {
  id: number | string
  savedId?: string
  currency?: string
  airline: string
  logo: string
  departure: string
  arrival: string
  duration: string
  price: number
  stops: string
}

export type HotelOption = {
  id: number | string
  savedId?: string
  currency?: string
  name: string
  rating: number
  reviews: number
  price: number
  total: number
  address: string
  imagePosition: string
  district: string
  amenities: string[]
}

export type NearbyPlace = {
  id: number | string
  savedId?: string
  dayId?: string
  title: string
  category: 'Достопримечательности' | 'Кафе' | 'Рестораны' | 'Сохранённое место'
  distance: string
  note: string
  address?: string
  lat?: number
  lon?: number
  plannedCost?: number
  expenseNote?: string
  day?: number
}

export type BookingState = {
  tripName: string
  destination: string
  origin: string
  startDate: string
  endDate: string
  budget: number
  currency: string
  flight: Flight | null
  hotel: HotelOption | null
  places: NearbyPlace[]
  otherExpenses: number
}

export const defaultBooking: BookingState = {
  tripName: 'Итальянские каникулы',
  destination: 'Рим, Италия',
  origin: 'Москва',
  startDate: '2026-10-12',
  endDate: '2026-10-19',
  budget: 180000,
  currency: 'RUB',
  flight: null,
  hotel: null,
  places: [],
  otherExpenses: 0,
}

type SharedProps = {
  booking: BookingState
  setBooking: Dispatch<SetStateAction<BookingState>>
  notify: (message: string) => void
}

const nearby: NearbyPlace[] = [
  { id: 1, title: 'Пантеон', category: 'Достопримечательности', distance: '450 м', note: 'Античный храм с крупнейшим неармированным куполом в мире.', lat: 41.8986, lon: 12.4769 },
  { id: 2, title: 'Фонтан Треви', category: 'Достопримечательности', distance: '700 м', note: 'Знаменитый фонтан XVIII века в стиле барокко.', lat: 41.9009, lon: 12.4833 },
  { id: 3, title: 'Sant’Eustachio Il Caffè', category: 'Кафе', distance: '320 м', note: 'Историческая кофейня с фирменным римским эспрессо.', lat: 41.8982, lon: 12.4751 },
  { id: 4, title: 'Roscioli', category: 'Рестораны', distance: '600 м', note: 'Римская кухня, паста carbonara и небольшая энотека.', lat: 41.8959, lon: 12.4723 },
  { id: 5, title: 'Giolitti', category: 'Кафе', distance: '520 м', note: 'Старейшая джелатерия рядом с площадью Монтечиторио.', lat: 41.9004, lon: 12.4806 },
  { id: 6, title: 'Armando al Pantheon', category: 'Рестораны', distance: '480 м', note: 'Семейный ресторан с классической cucina romana.', lat: 41.8982, lon: 12.4769 },
]

type Coordinates = [number, number]
type OSMElement = { id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }

function distanceInMeters(from: Coordinates, to: Coordinates) {
  const radians = (degrees: number) => degrees * Math.PI / 180
  const [lat1, lon1] = from.map(radians)
  const [lat2, lon2] = to.map(radians)
  const a = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2
  return Math.round(6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))
}

function formatDistance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} км` : `${meters} м`
}

function osmCategory(tags: Record<string, string>): NearbyPlace['category'] | null {
  if (tags.amenity === 'cafe') return 'Кафе'
  if (tags.amenity === 'restaurant' || tags.amenity === 'fast_food') return 'Рестораны'
  if (tags.tourism || tags.historic || tags.leisure === 'park' || tags.leisure === 'garden' || tags.amenity === 'place_of_worship') return 'Достопримечательности'
  return null
}

async function geocode(query: string, signal: AbortSignal): Promise<Coordinates | null> {
  const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`, { signal, headers: { 'Accept-Language': 'ru,en' } })
  if (!response.ok) throw new Error('Не удалось найти город на карте')
  const results = await response.json() as Array<{ lat: string; lon: string }>
  return results[0] ? [Number(results[0].lat), Number(results[0].lon)] : null
}

async function fetchNearbyElements(query: string, signal: AbortSignal): Promise<{ elements: OSMElement[] }> {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  const requestController = new AbortController()
  const abortRequest = () => requestController.abort()
  signal.addEventListener('abort', abortRequest, { once: true })
  // Do not keep the places panel waiting on a stalled public Overpass server.
  const timeout = window.setTimeout(abortRequest, 5_000)
  try {
    const response = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: query, signal: requestController.signal })
    if (!response.ok) throw new Error(`Overpass returned ${response.status}`)
    return await response.json() as { elements: OSMElement[] }
  } finally {
    window.clearTimeout(timeout)
    signal.removeEventListener('abort', abortRequest)
  }
}

function MapCenterUpdater({ center }: { center: Coordinates }) {
  const map = useMap()
  useEffect(() => { map.setView(center, map.getZoom() < 13 ? 15 : map.getZoom()) }, [center, map])
  return null
}

function MapViewportReporter({ onMove }: { onMove: (center: Coordinates) => void }) {
  const map = useMap()
  useMapEvents({ moveend() { const center = map.getCenter(); onMove([center.lat, center.lng]) } })
  return null
}

function mapPinIcon(kind: 'hotel' | 'place', selected = false) {
  const className = kind === 'hotel' ? 'leaflet-hotel-pin' : `leaflet-place-pin${selected ? ' selected' : ''}`
  const html = kind === 'hotel' ? '<span>⌂</span>' : ''
  return L.divIcon({ className: 'routea-leaflet-icon', html: `<div class="${className}">${html}</div>`, iconSize: kind === 'hotel' ? [38, 38] : [42, 42], iconAnchor: kind === 'hotel' ? [19, 19] : [21, 21] })
}

function formatDate(value: string) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(new Date(`${value}T12:00:00`))
}

function FlowHeader({ current, booking }: { current: number; booking: BookingState }) {
  const steps = ['Город', 'Авиабилеты', 'Отель', 'Маршрут', 'Бюджет']
  return (
    <div className="flow-header">
      <div className="flow-heading">
        <div><p className="eyebrow coral-text">{booking.tripName}</p><h1>{booking.destination}</h1></div>
        <div className="flow-dates"><CalendarDays size={17} /><span>{formatDate(booking.startDate)} — {formatDate(booking.endDate)}</span></div>
      </div>
      <div className="flow-steps">
        {steps.map((step, index) => <div key={step} className={index < current ? 'done' : index === current ? 'current' : ''}><i>{index < current ? <Check size={12} /> : index + 1}</i><span>{step}</span>{index < steps.length - 1 && <b />}</div>)}
      </div>
    </div>
  )
}

type SavedFlightActions = {
  tripId?: string
  savedFlights: SavedFlight[]
  offersLoading: boolean
  offersError: string
  offerBusy: boolean
  onSaveFlight: (flight: FlightSearchOffer) => void
  onSelectSavedFlight: (flight: SavedFlight) => void
  onDeleteSavedFlight: (flightId: string) => void
  onContinue: () => void
}

type SavedHotelActions = {
  tripId?: string
  savedHotels: SavedHotel[]
  offersLoading: boolean
  offersError: string
  offerBusy: boolean
  onSaveHotel: (hotel: HotelSearchOffer) => void
  onSelectSavedHotel: (hotel: SavedHotel) => void
  onDeleteSavedHotel: (hotelId: string) => void
  onBack: () => void
  onContinue: () => void
}

export function FlightsView({ booking, onContinue, notify, tripId, savedFlights, offersLoading, offersError, offerBusy, onSaveFlight, onSelectSavedFlight, onDeleteSavedFlight }: SharedProps & SavedFlightActions) {
  const [origin, setOrigin] = useState(() => suggestAirport(booking.origin, 'SVO'))
  const [destination, setDestination] = useState(() => suggestAirport(booking.destination, 'LED'))
  const [departureDate, setDepartureDate] = useState(() => initialDepartureDate(booking.startDate))
  const [passengers, setPassengers] = useState(1)
  const [cabinClass, setCabinClass] = useState<FlightSearchParams['cabin_class']>('economy')
  const [sort, setSort] = useState<'recommended' | 'price' | 'departure'>('recommended')
  const [searchResult, setSearchResult] = useState<FlightSearchResult | null>(null)
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const requestId = useRef(0)

  // Search results are ephemeral and must not spill over into another trip.
  useEffect(() => {
    requestId.current += 1
    setSearchResult(null)
    setSearchError('')
    setSearchLoading(false)
    setOrigin(suggestAirport(booking.origin, 'SVO'))
    setDestination(suggestAirport(booking.destination, 'LED'))
    setDepartureDate(initialDepartureDate(booking.startDate))
  }, [tripId, booking.origin, booking.destination, booking.startDate])

  useEffect(() => () => { requestId.current += 1 }, [])

  const invalidateSearch = () => {
    requestId.current += 1
    setSearchResult(null)
    setSearchError('')
    setSearchLoading(false)
  }

  const results = [...(searchResult?.offers ?? [])].sort((a, b) => {
    if (sort === 'price') return Number(a.total_price) - Number(b.total_price)
    if (sort === 'departure') return Date.parse(a.departure_at) - Date.parse(b.departure_at)
    return 0
  })

  const runSearch = async () => {
    if (searchLoading) return
    let query: FlightSearchParams
    try {
      query = validateFlightSearch({
        origin,
        destination,
        departure_date: departureDate,
        passengers,
        cabin_class: cabinClass,
        max_results: 10,
        mock_currency: booking.currency === 'EUR' || booking.currency === 'USD' ? booking.currency : 'RUB',
      }, tripId ? booking.startDate : undefined, tripId ? booking.endDate : undefined)
    } catch (caught) {
      setSearchResult(null)
      setSearchError(caught instanceof Error ? caught.message : 'Проверьте параметры поиска.')
      return
    }

    const currentRequestId = ++requestId.current
    setSearchLoading(true)
    setSearchError('')
    setSearchResult(null)
    try {
      const found = await frontendApi.searchFlights(query)
      if (currentRequestId !== requestId.current) return
      setSearchResult(found)
      if (found.offers.length === 0) notify('По вашему запросу тестовых вариантов не найдено.')
    } catch (caught) {
      if (currentRequestId !== requestId.current) return
      setSearchError(caught instanceof Error ? caught.message : 'Не удалось найти рейсы.')
    } finally {
      if (currentRequestId === requestId.current) setSearchLoading(false)
    }
  }

  return (
    <>
      <FlowHeader current={1} booking={booking} />
      <section className="booking-search panel flight-search-panel">
        <div className="section-title">
          <div><p className="eyebrow">Поиск через FastAPI</p><h3>Авиабилеты</h3></div>
          <span className="powered-note">MOCK / Duffel Sandbox · только тестовые данные</span>
        </div>
        <div className="flight-form api-flight-form">
          <label><span>Откуда (IATA)</span><div><Navigation size={16} /><input aria-label="Аэропорт отправления" maxLength={3} value={origin} onChange={(e) => { invalidateSearch(); setOrigin(e.target.value.toUpperCase()) }} placeholder="SVO" /></div></label>
          <button type="button" className="swap-button" aria-label="Поменять аэропорты местами" onClick={() => { invalidateSearch(); setOrigin(destination); setDestination(origin) }}>⇄</button>
          <label><span>Куда (IATA)</span><div><MapPin size={16} /><input aria-label="Аэропорт прибытия" maxLength={3} value={destination} onChange={(e) => { invalidateSearch(); setDestination(e.target.value.toUpperCase()) }} placeholder="LED" /></div></label>
          <label><span>Дата вылета</span><div><CalendarDays size={16} /><input type="date" min={utcToday()} value={departureDate} onChange={(e) => { invalidateSearch(); setDepartureDate(e.target.value) }} /></div></label>
          <label><span>Пассажиры</span><div><select aria-label="Количество пассажиров" value={passengers} onChange={(e) => { invalidateSearch(); setPassengers(Number(e.target.value)) }}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select></div></label>
          <label><span>Класс</span><div><select aria-label="Класс обслуживания" value={cabinClass} onChange={(e) => { invalidateSearch(); setCabinClass(e.target.value as FlightSearchParams['cabin_class']) }}><option value="economy">Эконом</option><option value="premium_economy">Премиум</option><option value="business">Бизнес</option><option value="first">Первый</option></select></div></label>
          <button type="button" className="primary-action" disabled={searchLoading} onClick={runSearch}><Search size={17} />{searchLoading ? 'Ищем…' : 'Найти'}</button>
        </div>
        <p className="flight-search-footnote">Поиск в одну сторону. Используй трёхбуквенные коды аэропортов: SVO — Москва, LED — Санкт-Петербург, GOJ — Нижний Новгород. Дата должна входить в период поездки.</p>
        {searchError && <p className="form-message error" role="alert">{searchError}</p>}
      </section>

      {searchResult && (
        <section className="results-section flight-results-section">
          <div className="results-heading">
            <div><p className="eyebrow">РЕЗУЛЬТАТЫ API · {searchResult.mode === 'mock' ? 'MOCK' : 'DUFFEL SANDBOX'}</p><h3>{origin} → {destination}</h3></div>
            <label className="flight-sort">Сортировка<select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="recommended">По умолчанию</option><option value="price">Сначала дешевле</option><option value="departure">По времени вылета</option></select></label>
          </div>
          <p className="flight-search-disclaimer">{searchResult.warning}</p>
          {results.length === 0 && <p className="saved-offer-hint">Тестовых вариантов для заданных параметров не найдено.</p>}
          <div className="flight-list">
            {results.map((offer) => {
              const existing = savedFlights.find((item) => item.provider === offer.provider && item.provider_offer_id === offer.provider_offer_id)
              const selected = Boolean(existing && booking.flight?.savedId === existing.id)
              return <article className={`flight-card ${selected ? 'selected' : ''}`} key={`${offer.provider}:${offer.provider_offer_id}`}>
                <div className="airline"><i>{offer.airline.slice(0, 2).toUpperCase()}</i><div><strong>{offer.airline}</strong><span>{offer.flight_number ?? 'Номер не указан'} · тестовый рейс</span></div></div>
                <div className="flight-time">
                  <div><strong>{utcClock(offer.departure_at)}</strong><span>{offer.origin} · UTC</span></div>
                  <div className="flight-line"><small>{flightDuration(offer.departure_at, offer.arrival_at)}</small><b><Plane size={14} /></b><small>{offer.stops === 0 ? 'Без пересадок' : `${offer.stops} пересад.`}</small></div>
                  <div><strong>{utcClock(offer.arrival_at)}</strong><span>{offer.destination} · UTC</span></div>
                </div>
                <div className="flight-price">
                  <small>Тестовая цена за {offer.passengers} пасс.</small>
                  <strong>{formatOfferPrice(offer.total_price, offer.currency)}</strong>
                  <div><button type="button" disabled={!tripId || offerBusy || offersLoading} onClick={() => existing ? onSelectSavedFlight(existing) : onSaveFlight(offer)}>{selected ? <><Check size={15} />В поездке</> : existing ? 'Использовать' : 'Сохранить в поездку'}</button></div>
                </div>
              </article>
            })}
          </div>
        </section>
      )}

      <section className="saved-offers panel" aria-label="Сохранённые авиабилеты">
        <div className="results-heading"><div><p className="eyebrow">ИЗ POSTGRESQL</p><h3>Сохранённые авиабилеты</h3></div><span>{savedFlights.length} шт.</span></div>
        {!tripId && <p className="saved-offer-hint">Сначала создайте или откройте поездку, чтобы сохранить рейс.</p>}
        {offersLoading && <p className="saved-offer-hint">Загружаем авиабилеты из базы…</p>}
        {offersError && <p className="form-message error" role="alert">{offersError}</p>}
        {!offersLoading && tripId && savedFlights.length === 0 && <p className="saved-offer-hint">В этой поездке ещё нет сохранённых рейсов.</p>}
        <div className="saved-offer-items">
          {savedFlights.map((saved) => <div className="saved-offer-item" key={saved.id}>
            <div><strong>{saved.airline}{saved.flight_number ? ` · ${saved.flight_number}` : ''}</strong><span>{saved.origin} → {saved.destination} · {new Date(saved.departure_at).toISOString().slice(0, 16).replace('T', ' ')} UTC</span><small>{formatOfferPrice(saved.total_price, saved.currency)} · источник: {saved.provider}</small></div>
            <div className="saved-offer-buttons"><button type="button" disabled={offerBusy} className={booking.flight?.savedId === saved.id ? 'chosen' : ''} onClick={() => onSelectSavedFlight(saved)}>{booking.flight?.savedId === saved.id ? 'В маршруте' : 'Использовать'}</button><button type="button" className="remove" disabled={offerBusy} onClick={() => onDeleteSavedFlight(saved.id)}>Удалить</button>{saved.booking_url && <a href={saved.booking_url} target="_blank" rel="noopener noreferrer">Сайт поставщика <ExternalLink size={12} /></a>}</div>
          </div>)}
        </div>
      </section>
      <div className="flow-actions"><button className="secondary-action" onClick={() => notify('Вернуться к созданию можно через «Новая поездка»')}><ArrowLeft size={17} />Назад</button><button className="primary-action" disabled={!booking.flight || offersLoading} onClick={onContinue}>Продолжить к отелям <ArrowRight size={17} /></button></div>
    </>
  )
}

export function HotelsView({ booking, onBack, onContinue, tripId, savedHotels, offersLoading, offersError, offerBusy, onSaveHotel, onSelectSavedHotel, onDeleteSavedHotel }: SharedProps & SavedHotelActions) {
  const [city, setCity] = useState(() => suggestedHotelCity(booking.destination))
  const [checkIn, setCheckIn] = useState(() => initialHotelDates(booking.startDate, booking.endDate).check_in)
  const [checkOut, setCheckOut] = useState(() => initialHotelDates(booking.startDate, booking.endDate).check_out)
  const [guests, setGuests] = useState(2)
  const [rooms, setRooms] = useState(1)
  const [sort, setSort] = useState<'recommended' | 'price' | 'rating'>('recommended')
  const [searchResult, setSearchResult] = useState<HotelSearchResult | null>(null)
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const requestId = useRef(0)

  // Search results are not persistent; saved hotels always come from PostgreSQL.
  useEffect(() => {
    requestId.current += 1
    setSearchResult(null)
    setSearchError('')
    setSearchLoading(false)
    setCity(suggestedHotelCity(booking.destination))
    const dates = initialHotelDates(booking.startDate, booking.endDate)
    setCheckIn(dates.check_in)
    setCheckOut(dates.check_out)
  }, [tripId, booking.destination, booking.startDate, booking.endDate])

  useEffect(() => () => { requestId.current += 1 }, [])

  const invalidateSearch = () => {
    requestId.current += 1
    setSearchResult(null)
    setSearchError('')
    setSearchLoading(false)
  }

  const runSearch = async () => {
    if (searchLoading) return
    let query: HotelSearchParams
    try {
      query = validateHotelSearch({
        city,
        check_in: checkIn,
        check_out: checkOut,
        guests,
        rooms,
        max_results: 10,
        mock_currency: booking.currency === 'EUR' || booking.currency === 'USD' ? booking.currency : 'RUB',
      }, tripId ? booking.startDate : undefined, tripId ? booking.endDate : undefined)
    } catch (caught) {
      setSearchResult(null)
      setSearchError(caught instanceof Error ? caught.message : 'Проверьте параметры проживания.')
      return
    }

    const currentRequestId = ++requestId.current
    setSearchLoading(true)
    setSearchError('')
    setSearchResult(null)
    try {
      const found = await frontendApi.searchHotels(query)
      if (currentRequestId !== requestId.current) return
      setSearchResult(found)
    } catch (caught) {
      if (currentRequestId !== requestId.current) return
      setSearchError(caught instanceof Error ? caught.message : 'Не удалось найти тестовые отели.')
    } finally {
      if (currentRequestId === requestId.current) setSearchLoading(false)
    }
  }

  const results = [...(searchResult?.offers ?? [])].sort((a, b) => {
    if (sort === 'price') return Number(a.total_price) - Number(b.total_price)
    if (sort === 'rating') return b.demo_rating - a.demo_rating
    return 0
  })
  const nights = searchResult?.offers[0]
    ? stayNights(searchResult.offers[0].check_in, searchResult.offers[0].check_out)
    : stayNights(checkIn, checkOut)

  return (
    <>
      <FlowHeader current={2} booking={booking} />
      <section className="booking-search panel hotel-search-panel">
        <div className="section-title">
          <div><p className="eyebrow">Поиск через FastAPI</p><h3>Отели</h3></div>
          <span className="powered-note">MOCK · бесплатно · только тестовые данные</span>
        </div>
        <form className="hotel-search-form" onSubmit={(event) => { event.preventDefault(); void runSearch() }}>
          <label><span>Город</span><div><MapPin size={16} /><input aria-label="Город размещения" maxLength={120} value={city} placeholder="Казань" onChange={(event) => { invalidateSearch(); setCity(event.target.value) }} /></div></label>
          <label><span>Заселение</span><div><CalendarDays size={16} /><input aria-label="Дата заселения" type="date" min={utcToday()} value={checkIn} onChange={(event) => { invalidateSearch(); setCheckIn(event.target.value) }} /></div></label>
          <label><span>Выезд</span><div><CalendarDays size={16} /><input aria-label="Дата выезда" type="date" min={checkIn} value={checkOut} onChange={(event) => { invalidateSearch(); setCheckOut(event.target.value) }} /></div></label>
          <label><span>Гости</span><div><select aria-label="Количество гостей" value={guests} onChange={(event) => { invalidateSearch(); setGuests(Number(event.target.value)) }}>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}</select></div></label>
          <label><span>Номера</span><div><select aria-label="Количество номеров" value={rooms} onChange={(event) => { invalidateSearch(); setRooms(Number(event.target.value)) }}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</select></div></label>
          <button type="submit" className="primary-action" disabled={searchLoading}><Search size={17} />{searchLoading ? 'Ищем…' : 'Найти отели'}</button>
        </form>
        <p className="flight-search-footnote">Тестовый поиск по названию города. Даты должны соответствовать поездке; выезд разрешён на следующий день после её окончания. До четырёх гостей на номер.</p>
        {searchError && <p className="form-message error" role="alert">{searchError}</p>}
      </section>

      {searchResult && (
        <section className="results-section hotel-section">
          <div className="results-heading">
            <div><p className="eyebrow">РЕЗУЛЬТАТЫ API · MOCK</p><h3>Тестовые отели: {city}</h3><span className="hotel-stay-dates">{formatDate(checkIn)} — {formatDate(checkOut)} · {nights} ночей</span></div>
            <label className="hotel-filter featured-filter">Сортировка<select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="recommended">По умолчанию</option><option value="price">Сначала дешевле</option><option value="rating">По демо-рейтингу</option></select></label>
          </div>
          <p className="flight-search-disclaimer">{searchResult.warning}</p>
          {results.length === 0 && <p className="saved-offer-hint">Тестовых вариантов для заданных параметров не найдено.</p>}
          <div className="hotel-grid">
            {results.map((offer, index) => {
              const existing = savedHotels.find((item) => item.provider === offer.provider && item.provider_offer_id === offer.provider_offer_id)
              const selected = Boolean(existing && booking.hotel?.savedId === existing.id)
              return <article className={`hotel-card ${selected ? 'selected' : ''}`} key={`${offer.provider}:${offer.provider_offer_id}`}>
                <div className={`hotel-photo hotel-demo-art hotel-demo-art-${index % 3}`} aria-label="Декоративная иллюстрация тестового отеля"><Building2 size={38} /><span>MOCK</span></div>
                <div className="hotel-body">
                  <div className="hotel-title-line"><div><h4>{offer.name}</h4><div className="hotel-stars" aria-label={`Условный рейтинг ${offer.demo_rating} из 5`}>{Array.from({ length: 5 }, (_, i) => <Star key={i} size={13} fill={i < Math.round(offer.demo_rating) ? 'currentColor' : 'none'} />)}</div></div><span className="hotel-score">{offer.demo_rating.toFixed(1)}</span></div>
                  <p className="hotel-reviews">Условный демо-рейтинг · не реальные отзывы</p>
                  <p className="hotel-address"><MapPin size={14} />{offer.address}</p>
                  <p className="hotel-description">Тестовое предложение на {nights} ночей · {offer.guests} гостей · {offer.rooms} ном.</p>
                  <div className="hotel-amenities">{offer.amenities.map((item) => <span key={item}>{item}</span>)}</div>
                </div>
                <div className="hotel-price"><div><strong>{formatOfferPrice(offer.total_price, offer.currency)}</strong><span>за всё проживание · {formatOfferPrice(offer.nightly_price, offer.currency)} за ночь за все номера</span></div><button type="button" disabled={!tripId || offerBusy || offersLoading} onClick={() => existing ? onSelectSavedHotel(existing) : onSaveHotel(offer)}>{selected ? <><Check size={14} />В поездке</> : existing ? 'Использовать' : 'Сохранить отель'}</button></div>
              </article>
            })}
          </div>
          <p className="external-disclaimer">Все названия, адреса, оценки, удобства и цены вымышлены. Routea не осуществляет бронирование.</p>
        </section>
      )}

      <section className="saved-offers panel" aria-label="Сохранённые отели">
        <div className="results-heading"><div><p className="eyebrow">ИЗ POSTGRESQL</p><h3>Сохранённые отели</h3></div><span>{savedHotels.length} шт.</span></div>
        {!tripId && <p className="saved-offer-hint">Сначала создайте или откройте поездку, чтобы сохранить отель.</p>}
        {offersLoading && <p className="saved-offer-hint">Загружаем отели из базы…</p>}
        {offersError && <p className="form-message error" role="alert">{offersError}</p>}
        {!offersLoading && tripId && savedHotels.length === 0 && <p className="saved-offer-hint">В этой поездке ещё нет сохранённых отелей.</p>}
        <div className="saved-offer-items">
          {savedHotels.map((saved) => <div className="saved-offer-item" key={saved.id}>
            <div><strong>{saved.name}</strong><span>{saved.address || 'Адрес не указан'} · {saved.check_in} — {saved.check_out}</span><small>{formatOfferPrice(saved.total_price, saved.currency)} · источник: {saved.provider}</small></div>
            <div className="saved-offer-buttons"><button type="button" disabled={offerBusy} className={booking.hotel?.savedId === saved.id ? 'chosen' : ''} onClick={() => onSelectSavedHotel(saved)}>{booking.hotel?.savedId === saved.id ? 'В маршруте' : 'Использовать'}</button><button type="button" className="remove" disabled={offerBusy} onClick={() => onDeleteSavedHotel(saved.id)}>Удалить</button>{saved.booking_url && <a href={saved.booking_url} target="_blank" rel="noopener noreferrer">Сайт поставщика <ExternalLink size={12} /></a>}</div>
          </div>)}
        </div>
      </section>
      <div className="flow-actions"><button className="secondary-action" onClick={onBack}><ArrowLeft size={17} />К билетам</button><button className="primary-action" disabled={!booking.hotel || offersLoading} onClick={onContinue}>К карте и маршруту <ArrowRight size={17} /></button></div>
    </>
  )
}

type RouteActions = {
  tripDays: TripDayRecord[]
  routeLoading: boolean
  routeError: string
  routeBusy: boolean
  onTogglePlace: (place: NearbyPlace) => Promise<void>
  onMovePlaceToDay: (place: NearbyPlace, day: number) => Promise<void>
  tripId?: string
  savedExpenses: ExpenseRecord[]
  expensesLoading: boolean
  expensesError: string
  expenseBusy: boolean
  onSavePlaceExpense: (placeId: string, amount: number, note: string) => Promise<void>
  onCreateExpense: (payload: CreateExpensePayload) => Promise<void>
  onUpdateExpense: (expenseId: string, payload: UpdateExpensePayload) => Promise<void>
  onDeleteExpense: (expenseId: string) => Promise<void>
}

export function TripWorkspace({ booking, setBooking, initialSection, onFindFlights, onFindHotels, notify, tripDays, routeLoading, routeError, routeBusy, onTogglePlace, onMovePlaceToDay, tripId, savedExpenses, expensesLoading, expensesError, expenseBusy, onSavePlaceExpense, onCreateExpense, onUpdateExpense, onDeleteExpense }: SharedProps & RouteActions & { initialSection: string; onFindFlights: () => void; onFindHotels: () => void }) {
  const [activeMarker, setActiveMarker] = useState<number | string | 'hotel'>(booking.hotel ? 'hotel' : 1)
  const [category, setCategory] = useState<'Все' | NearbyPlace['category']>('Все')
  const [workspaceTab, setWorkspaceTab] = useState(initialSection === 'budget' ? 'budget' : 'map')
  const [mapCenter, setMapCenter] = useState<Coordinates>([41.8986, 12.4769])
  const [searchCenter, setSearchCenter] = useState<Coordinates>([41.8986, 12.4769])
  const [tileProvider, setTileProvider] = useState<'osm' | 'osm-de'>('osm')
  const [hotelCoordinates, setHotelCoordinates] = useState<Coordinates | null>(null)
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlace[]>([])
  const [nearbyAreExamples, setNearbyAreExamples] = useState(false)
  const [placesLoading, setPlacesLoading] = useState(false)
  const [placesError, setPlacesError] = useState('')
  const [draggingPlaceId, setDraggingPlaceId] = useState<string | null>(null)
  const [dropTargetDay, setDropTargetDay] = useState<number | null>(null)
  const selectedPlace = activeMarker !== 'hotel' ? nearbyPlaces.find((place) => place.id === activeMarker) : null
  const { route: placeExpenses, planned, remaining, hasUnconvertedOffers } = tripBudgetTotals(booking)
  const displayedPlaces = useMemo(() => booking.places.map((place) => enrichSavedPlace(place, nearbyPlaces)), [booking.places, nearbyPlaces])
  const filtered = category === 'Все' ? nearbyPlaces : nearbyPlaces.filter((place) => place.category === category)
  const routePoints: Coordinates[] = booking.hotel
    ? [hotelCoordinates ?? mapCenter, ...displayedPlaces.filter((place) => place.lat !== undefined && place.lon !== undefined).map((place) => [place.lat!, place.lon!] as Coordinates)]
    : []

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false
    async function locateTrip() {
      try {
        const cityCenter = await geocode(booking.destination, controller.signal)
        if (!cityCenter) throw new Error('Город не найден. Уточните название назначения.')
        let hotelCenter: Coordinates | null = null
        if (booking.hotel) {
          try { hotelCenter = await geocode(`${booking.hotel.address}, ${booking.destination}`, controller.signal) } catch { /* Если адрес отеля не найден, используем центр города. */ }
        }
        if (cancelled) return
        const center = hotelCenter ?? cityCenter
        setNearbyPlaces([])
        setNearbyAreExamples(false)
        setMapCenter(center)
        setSearchCenter(center)
        setHotelCoordinates(hotelCenter)
        setActiveMarker(booking.hotel ? 'hotel' : 1)
        setPlacesError('')
      } catch (error) {
        if (!cancelled && !controller.signal.aborted) setPlacesError(error instanceof Error ? error.message : 'Не удалось найти город на карте.')
      }
    }
    locateTrip()
    return () => { cancelled = true; controller.abort() }
  }, [booking.destination, booking.hotel?.id, booking.hotel?.address])

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setPlacesLoading(true)
      setPlacesError('')
      const [lat, lon] = searchCenter
      const query = `[out:json][timeout:20];(nwr(around:2500,${lat},${lon})[tourism~"attraction|museum|gallery|viewpoint|artwork|zoo|theme_park"][name];nwr(around:2500,${lat},${lon})[historic][name];nwr(around:2500,${lat},${lon})[amenity~"cafe|restaurant|fast_food|place_of_worship"][name];nwr(around:2500,${lat},${lon})[leisure~"park|garden"][name]);out center tags;`
      try {
        const data = await fetchNearbyElements(query, controller.signal)
        const center: Coordinates = hotelCoordinates ?? searchCenter
        const unique = new Map<string, NearbyPlace>()
        for (const element of data.elements) {
          const tags = element.tags ?? {}
          const title = tags.name?.trim()
          const kind = osmCategory(tags)
          const latValue = element.lat ?? element.center?.lat
          const lonValue = element.lon ?? element.center?.lon
          if (!title || !kind || latValue === undefined || lonValue === undefined) continue
          const key = `${title.toLocaleLowerCase()}-${kind}`
          if (unique.has(key)) continue
          const meters = distanceInMeters(center, [latValue, lonValue])
          unique.set(key, {
            id: element.id,
            title,
            category: kind,
            distance: formatDistance(meters),
            address: [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(', ') || undefined,
            note: tags.description ?? tags.cuisine ?? tags.historic ?? tags.tourism ?? 'Место отмечено на OpenStreetMap.',
            lat: latValue,
            lon: lonValue,
          })
        }
        const places = [...unique.values()].sort((a, b) => distanceInMeters(center, [a.lat!, a.lon!]) - distanceInMeters(center, [b.lat!, b.lon!]))
        setNearbyPlaces(places)
        setNearbyAreExamples(false)
        if (!booking.hotel) setActiveMarker(places[0]?.id ?? 1)
      } catch (error) {
        if (!controller.signal.aborted) {
          // Real POI lookup uses Overpass only; the public Nominatim server must not
          // be used for systematic POI searches around a map viewport.
          const isRome = Math.abs(searchCenter[0] - 41.8986) < 0.2 && Math.abs(searchCenter[1] - 12.4769) < 0.2
          setPlacesError(error instanceof Error && error.name !== 'AbortError' ? error.message : 'Сервис поиска мест временно недоступен')
          setNearbyPlaces(isRome ? nearby : [])
          setNearbyAreExamples(isRome)
          if (!booking.hotel) setActiveMarker(isRome ? nearby[0]?.id ?? 1 : 1)
        }
      } finally {
        if (!controller.signal.aborted) setPlacesLoading(false)
      }
    }, 650)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [searchCenter, hotelCoordinates, booking.hotel?.id])

  const addPlace = (place: NearbyPlace) => {
    if (routeBusy || routeLoading) return
    void onTogglePlace(place)
  }

  const movePlaceToDay = (placeId: string, day: number) => {
    setDraggingPlaceId(null)
    setDropTargetDay(null)
    if (routeBusy || routeLoading) return
    const place = booking.places.find((item) => item.savedId === placeId)
    if (!place || place.day === day) return
    void onMovePlaceToDay(place, day)
  }

  const groupedPlaces = useMemo(
    () => tripDays.map((tripDay, index) => {
      const day = index + 1

      return {
        day,
        dayId: tripDay.id,
        dayDate: tripDay.day_date,
        items: displayedPlaces.filter(
          (place) => place.day === day
        ),
      }
    }),
    [tripDays, displayedPlaces]
  )

  return (
    <>
      <FlowHeader current={workspaceTab === 'budget' ? 4 : 3} booking={booking} />
      <div className="workspace-tabs"><button className={workspaceTab === 'map' ? 'active' : ''} onClick={() => setWorkspaceTab('map')}><MapPin size={17} />Карта и места</button><button className={workspaceTab === 'route' ? 'active' : ''} onClick={() => setWorkspaceTab('route')}><Navigation size={17} />Маршрут по дням</button><button className={workspaceTab === 'budget' ? 'active' : ''} onClick={() => setWorkspaceTab('budget')}><WalletCards size={17} />Бюджет</button></div>

      {workspaceTab === 'map' && <>
        {routeLoading && <p className="route-draft-notice" role="status">Загружаем сохранённые места из PostgreSQL…</p>}
        {routeError && <p className="map-load-error" role="alert">{routeError}</p>}
        {!booking.hotel && <div className="setup-alert"><Hotel /><div><strong>Сначала выберите отель</strong><span>Он станет центром карты, а мы покажем интересные места поблизости.</span></div><button onClick={onFindHotels}>Выбрать отель</button></div>}
        <div className="map-explorer-layout">
        <section className="city-map panel">
          <div className="map-toolbar"><div><p className="eyebrow">Интерактивная карта</p><h3>{booking.destination.split(',')[0]} рядом с отелем</h3></div><span><Navigation size={14} />Места в радиусе 2,5 км · OpenStreetMap</span></div>
          <div className="map-canvas">
            <MapContainer center={mapCenter} zoom={15} scrollWheelZoom attributionControl={false} className="leaflet-map">
              <TileLayer
                key={tileProvider}
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
                url={tileProvider === 'osm' ? 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png' : 'https://tile.openstreetmap.de/{z}/{x}/{y}.png'}
                eventHandlers={{ tileerror: () => { if (tileProvider === 'osm') setTileProvider('osm-de') } }}
              />
              <MapCenterUpdater center={mapCenter} />
              <MapViewportReporter onMove={setSearchCenter} />
              {routePoints.length > 1 && <Polyline positions={routePoints} pathOptions={{ color: '#df5539', weight: 4, opacity: 0.9 }} />}
              {booking.hotel && <Marker position={hotelCoordinates ?? mapCenter} icon={mapPinIcon('hotel')} eventHandlers={{ click: () => setActiveMarker('hotel') }}>
                <Popup><strong>{booking.hotel.name}</strong><br />Выбранный отель · точка старта маршрута</Popup>
              </Marker>}
              {nearbyPlaces.map((place) => {
                const isSelected = booking.places.some((item) => sameCatalogPlace(item, place))
                return <Marker key={place.id} position={[place.lat!, place.lon!]} icon={mapPinIcon('place', isSelected)} eventHandlers={{ click: () => setActiveMarker(place.id) }}>
                  <Popup><div className="osm-popup"><small>{place.category} · {place.distance} от отеля</small><strong>{place.title}</strong><p>{place.note}</p><button disabled={routeBusy || routeLoading || !tripDays.length} onClick={() => addPlace(place)}>{isSelected ? 'Удалить из маршрута' : 'Добавить в маршрут'}</button></div></Popup>
                </Marker>
              })}
            </MapContainer>
            <div className="map-osm-attribution">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></div>
            {(activeMarker === 'hotel' ? Boolean(booking.hotel) : Boolean(selectedPlace)) && <div className="map-info-card">
              {activeMarker === 'hotel' && booking.hotel ? <><span className="map-info-icon hotel"><BedDouble /></span><div><small>Выбранный отель</small><strong>{booking.hotel.name}</strong><p>{booking.hotel.address}</p></div></> : selectedPlace ? <><span className="map-info-icon"><MapPin /></span><div><small>{selectedPlace.category} · {selectedPlace.distance} от отеля</small><strong>{selectedPlace.title}</strong><p>{selectedPlace.note}</p><button disabled={routeBusy || routeLoading || !tripDays.length} onClick={() => addPlace(selectedPlace)}>{booking.places.some((item) => sameCatalogPlace(item, selectedPlace)) ? 'Удалить из маршрута' : 'Добавить в маршрут'} {booking.places.some((item) => sameCatalogPlace(item, selectedPlace)) ? <Check size={13} /> : <Plus size={13} />}</button></div></> : null}
            </div>}
          </div>
        </section>

        <section className="nearby-section">
          <div className="results-heading"><div><p className="eyebrow">Исследуйте район</p><h3>Рядом с отелем</h3></div><span>{placesLoading ? 'Ищем места на карте…' : nearbyAreExamples ? 'Демонстрационные примеры для Рима' : `Найдено ${nearbyPlaces.length} мест в радиусе 2,5 км`}</span></div>
          {placesError && <p className="map-load-error">{placesError}. Проверьте подключение к интернету и попробуйте снова. Сохранённые места доступны в разделе «Маршрут по дням».</p>}
          <div className="category-tabs">{(['Все', 'Достопримечательности', 'Кафе', 'Рестораны'] as const).map((item) => <button className={category === item ? 'active' : ''} onClick={() => setCategory(item)} key={item}>{item}</button>)}</div>
          <div className="nearby-grid">{filtered.map((place) => {
            const added = booking.places.some((item) => sameCatalogPlace(item, place))
            return <article key={place.id}><span className={`nearby-icon category-${place.category === 'Кафе' ? 'cafe' : place.category === 'Рестораны' ? 'food' : 'sight'}`}>{place.category === 'Кафе' ? <Coffee /> : place.category === 'Рестораны' ? <Utensils /> : <Landmark />}</span><div><small>{place.category}</small><h4>{place.title}</h4><p><Navigation size={12} />{place.distance} от отеля</p></div><button className={added ? 'added' : ''} aria-label={added ? `Удалить ${place.title} из маршрута` : `Добавить ${place.title} в маршрут`} title={added ? 'Удалить из маршрута' : 'Добавить в маршрут'} disabled={routeBusy || routeLoading || !tripDays.length} onClick={() => addPlace(place)}>{added ? <Check /> : <Plus />}</button></article>
          })}</div>
          <div className="flow-actions"><button className="secondary-action" onClick={onFindHotels}><ArrowLeft size={17} />К отелям</button><button className="primary-action" onClick={() => setWorkspaceTab('route')}>Составить маршрут <ArrowRight size={17} /></button></div>
        </section>
        </div>
      </>}

      {workspaceTab === 'route' && <section className="route-builder panel">
        <div className="results-heading"><div><p className="eyebrow">План поездки</p><h3>Распределите места по дням</h3></div><span>{booking.places.length} мест добавлено</span></div>
        {routeLoading && <p>Загружаем маршрут из PostgreSQL…</p>}
        {routeError && <p role="alert">{routeError}</p>}
        {routeBusy && <p role="status">Сохраняем изменения маршрута…</p>}
        {!routeLoading && !routeError && tripDays.length === 0 && <p>Сначала откройте сохранённую поездку.</p>}
        <div className="route-days"> {groupedPlaces.map(({ day, dayDate, items }) => {
          const dayExpenses = items.reduce((sum, place) => sum + (place.plannedCost ?? 0), 0)
          return <article key={day}>
            <header>
              <span>{String(day).padStart(2, '0')}</span>
              <div><strong>День {day}</strong><small>{formatDate(dayDate)}</small></div>
              <b>{items.length} мест · {formatOfferPrice(dayExpenses, booking.currency)}</b>
            </header>
            <div
              className={`route-day-body ${dropTargetDay === day ? 'drag-over' : ''} ${draggingPlaceId !== null ? 'drop-ready' : ''}`}
              onDragOver={(event) => {
                if (routeBusy || routeLoading) return
                event.preventDefault()
                if (draggingPlaceId !== null) setDropTargetDay(day)
              }}
              onDragLeave={(event) => {
                const related = event.relatedTarget as Node | null
                if (dropTargetDay === day && (!related || !event.currentTarget.contains(related))) setDropTargetDay(null)
              }}
              onDrop={(event) => {
                event.preventDefault()
                const placeId = event.dataTransfer.getData('text/plain') || draggingPlaceId
                if (placeId) movePlaceToDay(placeId, day)
              }}
            >
              {day === 1 && booking.hotel && <div className="route-place hotel"><BedDouble /><div><strong>{booking.hotel.name}</strong><span>Ваш отель · точка старта</span></div></div>}
              {items.map((place) => <div className={`route-place ${draggingPlaceId === place.savedId ? 'is-dragging' : ''}`} key={place.id}>
                <button
                  type="button"
                  className="place-drag-handle"
                  draggable={!routeBusy && !routeLoading && Boolean(place.savedId)}
                  aria-label={`Перетащить ${place.title} в другой день`}
                  title="Перетащите в карточку другого дня"
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move'
                    if (!place.savedId || routeBusy || routeLoading) { event.preventDefault(); return }
                    event.dataTransfer.setData('text/plain', place.savedId)
                    setDraggingPlaceId(place.savedId)
                  }}
                  onDragEnd={() => { setDraggingPlaceId(null); setDropTargetDay(null) }}
                ><GripVertical size={15} /><MapPin size={13} /></button>
                <div className="route-place-details">
                  <strong>{place.title}</strong><span>{place.category} · {place.distance}</span>
                  {place.savedId && <PlaceExpenseEditor key={place.savedId} placeId={place.savedId} title={place.title} amount={place.plannedCost ?? 0} note={place.expenseNote ?? ''} expenseId={savedExpenses.find((item) => item.place_id === place.savedId)?.id} currency={booking.currency} busy={expenseBusy || expensesLoading || routeBusy} onSave={onSavePlaceExpense} onDelete={onDeleteExpense} />}
                </div>
              </div>)}
              {items.length === 0 && !(day === 1 && booking.hotel) && <button onClick={() => setWorkspaceTab('map')}><Plus />Добавить место</button>}
            </div>
          </article>
        })}</div>
        <p className="route-draft-notice">Места, суммы и заметки к расходам сохраняются в PostgreSQL. После изменения суммы нажмите «Сохранить сумму».</p>
        <div className="flow-actions"><button className="secondary-action" onClick={() => setWorkspaceTab('map')}><ArrowLeft size={17} />К карте</button><button className="primary-action" onClick={() => setWorkspaceTab('budget')}>Посмотреть бюджет <ArrowRight size={17} /></button></div>
      </section>}

      {workspaceTab === 'budget' && <section className="trip-budget-layout">
        {(routeLoading || expensesLoading) && <p className="route-draft-notice" role="status">Загружаем расходы из PostgreSQL…</p>}
        {expensesError && <p className="map-load-error" role="alert">{expensesError}</p>}
        {routeError && <p className="map-load-error" role="alert">{routeError}</p>}
        {hasUnconvertedOffers && <p className="saved-currency-notice">Варианты в другой валюте не включены в бюджет {booking.currency}: курсы валют пока не подключены.</p>}
        <div className="panel budget-summary-large"><p className="eyebrow">Финансы поездки</p><h3>Бюджет путешествия</h3><div className="budget-big-number"><small>Запланировано</small><strong>{formatOfferPrice(planned, booking.currency)}</strong><span>из {formatOfferPrice(booking.budget, booking.currency)}</span></div><div className="budget-progress"><i style={{ width: `${booking.budget > 0 ? Math.min(100, planned / booking.budget * 100) : 0}%` }} /></div><div className={`budget-remain ${remaining < 0 ? 'negative' : ''}`}><span>{remaining >= 0 ? 'Осталось' : 'Превышение бюджета'}</span><strong>{formatOfferPrice(Math.abs(remaining), booking.currency)}</strong></div></div>
        <div className="panel cost-breakdown"><div className="section-title"><div><p className="eyebrow">Структура расходов</p><h3>Запланировано</h3></div></div><div className="cost-list"><button onClick={onFindFlights}><span className="cost-icon flight"><Plane /></span><div><strong>Авиабилеты</strong><small>{booking.flight ? booking.flight.airline : 'Не выбраны'}</small></div><b>{booking.flight ? formatOfferPrice(booking.flight.price, booking.flight.currency ?? 'RUB') : 'Выбрать'} </b><ChevronRight /></button><button onClick={onFindHotels}><span className="cost-icon stay"><Building2 /></span><div><strong>Проживание</strong><small>{booking.hotel ? booking.hotel.name : 'Не выбрано'}</small></div><b>{booking.hotel ? formatOfferPrice(booking.hotel.total, booking.hotel.currency ?? 'RUB') : 'Выбрать'}</b><ChevronRight /></button><div><span className="cost-icon places"><MapPin /></span><div><strong>Расходы по маршруту</strong><small>{booking.places.filter((place) => (place.plannedCost ?? 0) > 0).length} мест с указанной суммой</small></div><b>{formatOfferPrice(placeExpenses, booking.currency)}</b></div><div><span className="cost-icon other"><Utensils /></span><div><strong>Дополнительные расходы</strong><small>Сохранены в PostgreSQL</small></div><b>{formatOfferPrice(booking.otherExpenses, booking.currency)}</b></div></div></div>
        <ManualExpensesPanel tripId={tripId} currency={booking.currency} expenses={savedExpenses} busy={expenseBusy || expensesLoading} onCreate={onCreateExpense} onUpdate={onUpdateExpense} onDelete={onDeleteExpense} />
        <div className="completion-card"><span><Check /></span><div><strong>Маршрут сохранён</strong><p>Рейсы, отели, маршрут и расходы сохраняются в PostgreSQL. Для сумм по местам используйте кнопку сохранения.</p></div><button onClick={() => notify('Данные поездки и добавленные расходы сохраняются в PostgreSQL.')}>Готово</button></div>
      </section>}
    </>
  )
}
